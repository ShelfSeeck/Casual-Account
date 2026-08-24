import { describe, expect, it } from 'vitest'
import type { CustomerEntityUi, WorkOrderUi } from '../types/ui'
import {
  resolveLedgerDateRange,
  buildCustomerMatchIndex,
  runLedgerQuery,
  type LedgerQuery,
} from './ledgerQuery'

// 被测缝：ledgerQuery 统一查询引擎（查账本高自由度筛选的底层逻辑）
// 验证：
// 1. resolveLedgerDateRange：各日期预设 → 闭区间 [start, end]（含端点，天级字符串比较）。
// 2. buildCustomerMatchIndex：客户实体多选 → 穿透名下所有历史编号/简称/全称的匹配键集合。
// 3. matchesLedgerQuery / runLedgerQuery：时间 ∩ 客户 ∩ 品类（大类+小类层级）∩ 关键词/状态/定价
//    多条件交集计算，runLedgerQuery 输出排序后的结果与汇总指标。
// 为什么测这里：抽屉筛选此前只在前端做死板 filter，客户穿透比对断裂、品类无小类维度、
// 区间边界有 bug；本引擎是唯一权威过滤实现。

const ENTITIES: CustomerEntityUi[] = [
  {
    customerId: 1,
    syncId: 'cus-1',
    canonicalName: '张三服装厂',
    archivedAt: null,
    activeCodes: ['001'],
    mappings: [
      { syncId: 'm1', customerId: 1, customerCode: '001', customerName: '张三', canonicalName: '张三服装厂', validFrom: '2025-01-01', validTo: '2026-05-31' },
      { syncId: 'm2', customerId: 1, customerCode: '010', customerName: '张老板', canonicalName: '张三服装厂', validFrom: '2026-06-01', validTo: null },
    ],
  },
  {
    customerId: 2,
    syncId: 'cus-2',
    canonicalName: '李四',
    archivedAt: null,
    activeCodes: ['002'],
    mappings: [
      { syncId: 'm3', customerId: 2, customerCode: '002', customerName: '李四', canonicalName: '李四', validFrom: '2025-01-01', validTo: null },
    ],
  },
]

function makeOrder(overrides: Partial<WorkOrderUi>): WorkOrderUi {
  return {
    orderId: overrides.syncId ?? 'o',
    orderDate: '2026-08-10',
    customerId: -1,
    customerCode: '',
    customerDisplayName: '',
    customerOfficialName: '',
    categoryName: '',
    subcategoryName: '',
    quantity: 1,
    unit: '件',
    unitPriceCents: null,
    syncStatus: 'synced',
    createdAt: '2026-08-10T00:00:00.000Z',
    updatedAt: '2026-08-10T00:00:00.000Z',
    ...overrides,
  }
}

describe('resolveLedgerDateRange（闭区间天级比较）', () => {
  it('today 返回今天到今天', () => {
    expect(resolveLedgerDateRange({ datePreset: 'today' }, '2026-08-22')).toEqual({
      start: '2026-08-22',
      end: '2026-08-22',
    })
  })

  it('yesterday 返回昨天', () => {
    expect(resolveLedgerDateRange({ datePreset: 'yesterday' }, '2026-08-01')).toEqual({
      start: '2026-07-31',
      end: '2026-07-31',
    })
  })

  it('this_week 周一起到今天；周一当天区间为同日（边界）', () => {
    // 2026-08-22 是周六；2026-08-17 是周一
    expect(resolveLedgerDateRange({ datePreset: 'this_week' }, '2026-08-22')).toEqual({
      start: '2026-08-17',
      end: '2026-08-22',
    })
    expect(resolveLedgerDateRange({ datePreset: 'this_week' }, '2026-08-17')).toEqual({
      start: '2026-08-17',
      end: '2026-08-17',
    })
  })

  it('this_month 覆盖整月含月末（跨月边界）', () => {
    expect(resolveLedgerDateRange({ datePreset: 'this_month' }, '2026-02-15')).toEqual({
      start: '2026-02-01',
      end: '2026-02-28',
    })
  })

  it('custom 使用用户输入起止（含端点）；all 与空预设返回 null', () => {
    const q = { datePreset: 'custom' as const, customStartDate: '2026-08-01', customEndDate: '2026-08-31' }
    expect(resolveLedgerDateRange(q)).toEqual({ start: '2026-08-01', end: '2026-08-31' })
    expect(resolveLedgerDateRange({ datePreset: 'all' })).toBeNull()
  })

  it('custom 缺一端时只约束另一端（开半区间）', () => {
    expect(
      resolveLedgerDateRange({ datePreset: 'custom', customStartDate: '', customEndDate: '2026-08-31' }),
    ).toEqual({ start: null, end: '2026-08-31' })
  })

  it('起止颠倒时自动交换，不再静默丢结果', () => {
    expect(
      resolveLedgerDateRange({ datePreset: 'custom', customStartDate: '2026-08-20', customEndDate: '2026-08-01' }),
    ).toEqual({ start: '2026-08-01', end: '2026-08-20' })
  })
})

describe('buildCustomerMatchIndex（客户实体穿透历史映射）', () => {
  it('选中实体 → 该实体 id + 全称 + 所有历史编号/简称 全部成为匹配键', () => {
    const idx = buildCustomerMatchIndex([1], ENTITIES)
    expect(idx).not.toBeNull()
    // 工单快照命中任一键即匹配：customerId、全称、旧编号 001、现编号 010、简称 张三/张老板
    expect(idx!.customerIds.has(1)).toBe(true)
    expect(idx!.names.has('张三服装厂')).toBe(true)
    expect(idx!.codes.has('001')).toBe(true)
    expect(idx!.codes.has('010')).toBe(true)
    expect(idx!.names.has('张三')).toBe(true)
    expect(idx!.names.has('张老板')).toBe(true)
    expect(idx!.codes.has('002')).toBe(false)
  })

  it('未选客户返回 null 表示不过滤', () => {
    expect(buildCustomerMatchIndex([], ENTITIES)).toBeNull()
  })

  it('选中的 id 不存在对应实体时仍按 id 匹配（离线新建负数 id 场景）', () => {
    const idx = buildCustomerMatchIndex([-7], ENTITIES)
    expect(idx!.customerIds.has(-7)).toBe(true)
    expect(idx!.codes.size).toBe(0)
  })
})

const ORDERS: WorkOrderUi[] = [
  makeOrder({ syncId: 'a', customerCode: '010', customerDisplayName: '张老板', customerOfficialName: '张三服装厂', categoryName: '洗水', subcategoryName: '单洗', quantity: 4, unitPriceCents: 1000 }),
  makeOrder({ syncId: 'b', orderDate: '2026-07-05', customerCode: '001', customerDisplayName: '张三', customerOfficialName: '张三服装厂', categoryName: '洗水', subcategoryName: '干洗', quantity: 2, unitPriceCents: null }),
  makeOrder({ syncId: 'c', customerId: 2, customerCode: '002', customerDisplayName: '李四', customerOfficialName: '李四', categoryName: '刷毛', subcategoryName: '', quantity: 3, unitPriceCents: 500, isCompleted: true }),
  makeOrder({ syncId: 'd', categoryName: '烘干', subcategoryName: '普通烘', quantity: 1, unitPriceCents: 200 }),
]

describe('matchesLedgerQuery / runLedgerQuery（多条件交集）', () => {
  const baseQ: LedgerQuery = { datePreset: 'all' }

  it('客户多选穿透历史编号：选实体 1 能同时命中 010 新单和 001 旧单', () => {
    const res = runLedgerQuery(ORDERS, { ...baseQ, customerIds: [1] }, ENTITIES)
    expect(res.orders.map((o) => o.syncId).sort()).toEqual(['a', 'b'])
  })

  it('品类大类整选（subcategories 空）匹配该大类全部小类', () => {
    const res = runLedgerQuery(ORDERS, {
      ...baseQ,
      categorySelections: [{ categoryName: '洗水', subcategoryNames: [] }],
    }, ENTITIES)
    expect(res.orders.map((o) => o.syncId).sort()).toEqual(['a', 'b'])
  })

  it('品类指定小类：只命中所选小类的工单，不放大到大类全部', () => {
    const res = runLedgerQuery(ORDERS, {
      ...baseQ,
      categorySelections: [{ categoryName: '洗水', subcategoryNames: ['干洗'] }],
    }, ENTITIES)
    expect(res.orders.map((o) => o.syncId)).toEqual(['b'])
  })

  it('品类多个选项之间是并集，与其他维度是交集', () => {
    const res = runLedgerQuery(ORDERS, {
      ...baseQ,
      categorySelections: [
        { categoryName: '洗水', subcategoryNames: ['干洗'] },
        { categoryName: '刷毛', subcategoryNames: [] },
      ],
      isCompleted: true,
    }, ENTITIES)
    expect(res.orders.map((o) => o.syncId)).toEqual(['c'])
  })

  it('subcategoryNames 含空串可命中小类为空的工单', () => {
    const res = runLedgerQuery(ORDERS, {
      ...baseQ,
      categorySelections: [{ categoryName: '刷毛', subcategoryNames: [''] }],
    }, ENTITIES)
    expect(res.orders.map((o) => o.syncId)).toEqual(['c'])
  })

  it('时间 ∩ 客户 ∩ 品类同时生效（闭区间端点命中）', () => {
    const res = runLedgerQuery(ORDERS, {
      datePreset: 'custom',
      customStartDate: '2026-07-05',
      customEndDate: '2026-07-05',
      customerIds: [1],
      categorySelections: [{ categoryName: '洗水', subcategoryNames: [] }],
    }, ENTITIES)
    expect(res.orders.map((o) => o.syncId)).toEqual(['b'])
  })

  it('searchKeyword 匹配编号/显示名/全称/大类/小类任一', () => {
    expect(runLedgerQuery(ORDERS, { ...baseQ, searchKeyword: '李四' }, ENTITIES).orders.map((o) => o.syncId)).toEqual(['c'])
    expect(runLedgerQuery(ORDERS, { ...baseQ, searchKeyword: '张三服装厂' }, ENTITIES).orders.length).toBe(2)
    expect(runLedgerQuery(ORDERS, { ...baseQ, searchKeyword: '普通烘' }, ENTITIES).orders.map((o) => o.syncId)).toEqual(['d'])  })

  it('isCompleted / unpricedOnly 状态定价过滤', () => {
    expect(runLedgerQuery(ORDERS, { ...baseQ, unpricedOnly: true }, ENTITIES).orders.map((o) => o.syncId)).toEqual(['b'])
    expect(runLedgerQuery(ORDERS, { ...baseQ, isCompleted: false }, ENTITIES).orders.length).toBe(3)
  })

  it('结果按 orderDate DESC、createdAt DESC 排序', () => {
    const res = runLedgerQuery(ORDERS, baseQ, ENTITIES)
    expect(res.orders.map((o) => o.syncId)).toEqual(['a', 'c', 'd', 'b'])
  })

  it('汇总指标：笔数、总件数、按单位分组、金额分转元、未定价数', () => {
    const res = runLedgerQuery(ORDERS, baseQ, ENTITIES)
    expect(res.summary.totalCount).toBe(4)
    expect(res.summary.totalPieces).toBe(10)
    expect(res.summary.unitList).toContainEqual({ unit: '件', totalQty: 10 })
    expect(res.summary.unpricedCount).toBe(1)
    expect(res.summary.totalAmountYuan).toBe(((4000 + 1500 + 200) / 100).toFixed(2))
  })
})

import type { CustomerEntityUi, WorkOrderUi } from '../types/ui'
import { shiftLocalDate, localDateToday } from '../utils/localDate'

// ledgerQuery：查账本高自由度筛选的统一查询引擎。
// 所有过滤逻辑（时间区间 / 客户实体穿透历史映射 / 品类大类+小类层级多选 /
// 关键词 / 状态与定价）只在这里实现一次，appState 与 WorkOrdersRepository 复用，
// 避免抽屉 UI 与数据层各写一套死板 filter 导致行为不一致。

export type LedgerDatePreset =
  | 'all'
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'this_month'
  | 'custom'

/** 品类层级选择：subcategoryNames 为空 = 整选该大类全部小类。 */
export interface LedgerCategorySelection {
  categoryName: string
  subcategoryNames: string[]
}

export interface LedgerQuery {
  datePreset: LedgerDatePreset
  customStartDate?: string
  customEndDate?: string
  /** 客户实体多选；空/缺省 = 不过滤 */
  customerIds?: number[]
  /** 品类层级多选；空/缺省 = 不过滤 */
  categorySelections?: LedgerCategorySelection[]
  searchKeyword?: string
  isCompleted?: boolean | null
  unpricedOnly?: boolean
}

export interface LedgerDateRange {
  start: string | null
  end: string | null
}

export interface LedgerSummary {
  totalCount: number
  totalPieces: number
  unitList: Array<{ unit: string; totalQty: number }>
  totalAmountYuan: string
  unpricedCount: number
}

function pad(d: number): string {
  return String(d).padStart(2, '0')
}

/**
 * 日期预设 → 天级闭区间（含端点）。返回 null 表示不过滤时间。
 * custom 缺一端时另一端为 null（半开区间）；起止颠倒自动交换。
 */
export function resolveLedgerDateRange(q: LedgerQuery, todayStr?: string): LedgerDateRange | null {
  const today = todayStr ?? localDateToday()
  switch (q.datePreset) {
    case 'today':
      return { start: today, end: today }
    case 'yesterday':
      return { start: shiftLocalDate(today, -1), end: shiftLocalDate(today, -1) }
    case 'this_week': {
      // 从 todayStr 解析星期（不用 new Date() 的本地星期，避免与传入基准日不一致）
      const [y, mo, da] = today.split('-').map(Number)
      const day = new Date(y, mo - 1, da).getDay() || 7 // 周日=0 → 7，周一起始
      return { start: shiftLocalDate(today, -(day - 1)), end: today }
    }
    case 'this_month': {
      const [y, m] = today.split('-').map(Number)
      const lastDay = new Date(y, m, 0).getDate()
      return { start: `${today.slice(0, 7)}-01`, end: `${today.slice(0, 7)}-${pad(lastDay)}` }
    }
    case 'custom': {
      let start = q.customStartDate?.trim() || null
      let end = q.customEndDate?.trim() || null
      if (start && end && start > end) [start, end] = [end, start]
      return { start, end }
    }
    default:
      return null
  }
}

export interface CustomerMatchIndex {
  customerIds: Set<number>
  codes: Set<string>
  names: Set<string>
}

/**
 * 客户实体多选 → 匹配索引：实体 id + 全称 + 名下所有历史编号与简称。
 * 工单快照命中任一键即视为该客户；返回 null 表示未选客户、不过滤。
 */
export function buildCustomerMatchIndex(
  customerIds: number[],
  entities: CustomerEntityUi[],
): CustomerMatchIndex | null {
  if (!customerIds.length) return null
  const idx: CustomerMatchIndex = {
    customerIds: new Set(customerIds),
    codes: new Set(),
    names: new Set(),
  }
  for (const id of customerIds) {
    const entity = entities.find((e) => e.customerId === id)
    if (!entity) continue
    idx.names.add(entity.canonicalName)
    for (const m of entity.mappings) {
      idx.codes.add(m.customerCode)
      idx.names.add(m.customerName)
    }
  }
  return idx
}

function matchesCustomer(
  order: WorkOrderUi,
  idx: CustomerMatchIndex,
): boolean {
  if (idx.customerIds.has(order.customerId)) return true
  if (idx.names.has(order.customerOfficialName)) return true
  if (idx.names.has(order.customerDisplayName)) return true
  if (order.customerCode && idx.codes.has(order.customerCode)) return true
  return false
}

/** 品类层级匹配：任一选项命中即可（选项之间并集）。 */
function matchesCategories(
  order: WorkOrderUi,
  selections: LedgerCategorySelection[],
): boolean {
  for (const sel of selections) {
    if (order.categoryName !== sel.categoryName) continue
    if (!sel.subcategoryNames.length) return true
    if (sel.subcategoryNames.includes(order.subcategoryName)) return true
  }
  return false
}

function matchesKeyword(order: WorkOrderUi, keywordRaw: string): boolean {
  const kw = keywordRaw.trim().toLowerCase()
  if (!kw) return true
  return (
    order.customerCode.toLowerCase().includes(kw) ||
    order.customerDisplayName.toLowerCase().includes(kw) ||
    order.customerOfficialName.toLowerCase().includes(kw) ||
    order.categoryName.toLowerCase().includes(kw) ||
    order.subcategoryName.toLowerCase().includes(kw)
  )
}

/** 单条工单是否满足完整查询（各维度交集）。不排除软删——调用方决定软删语义。 */
export function matchesLedgerQuery(
  order: WorkOrderUi,
  query: LedgerQuery,
  entities: CustomerEntityUi[],
  rangeCache?: LedgerDateRange | null,
  customerCache?: CustomerMatchIndex | null,
): boolean {
  const range = rangeCache !== undefined ? rangeCache : resolveLedgerDateRange(query)
  if (range) {
    if (range.start && order.orderDate < range.start) return false
    if (range.end && order.orderDate > range.end) return false
  }
  const customerIdx =
    customerCache !== undefined ? customerCache : buildCustomerMatchIndex(query.customerIds ?? [], entities)
  if (customerIdx && !matchesCustomer(order, customerIdx)) return false
  if (query.categorySelections?.length && !matchesCategories(order, query.categorySelections)) {
    return false
  }
  if (query.isCompleted === true && order.isCompleted !== true) return false
  if (query.isCompleted === false && order.isCompleted === true) return false
  if (query.unpricedOnly && order.unitPriceCents !== null) return false
  if (query.searchKeyword?.trim() && !matchesKeyword(order, query.searchKeyword)) return false
  return true
}

export function summarizeLedgerOrders(orders: WorkOrderUi[]): LedgerSummary {
  let totalPieces = 0
  let totalAmountCents = 0
  let unpricedCount = 0
  const unitMap = new Map<string, number>()
  for (const o of orders) {
    totalPieces += o.quantity
    const u = o.unit?.trim() || '件'
    unitMap.set(u, (unitMap.get(u) ?? 0) + o.quantity)
    if (o.unitPriceCents != null) {
      totalAmountCents += Math.round(o.quantity * o.unitPriceCents)
    } else {
      unpricedCount++
    }
  }
  return {
    totalCount: orders.length,
    totalPieces,
    unitList: Array.from(unitMap.entries()).map(([unit, totalQty]) => ({ unit, totalQty })),
    totalAmountYuan: (totalAmountCents / 100).toFixed(2),
    unpricedCount,
  }
}

export interface LedgerQueryResult {
  orders: WorkOrderUi[]
  summary: LedgerSummary
}

/** 完整查询：过滤 → 排序（orderDate DESC, createdAt DESC）→ 汇总。 */
export function runLedgerQuery(
  orders: WorkOrderUi[],
  query: LedgerQuery,
  entities: CustomerEntityUi[],
): LedgerQueryResult {
  const range = resolveLedgerDateRange(query)
  const customerIdx = buildCustomerMatchIndex(query.customerIds ?? [], entities)
  const filtered = orders.filter(
    (o) => o.syncStatus !== undefined && matchesLedgerQuery(o, query, entities, range, customerIdx),
  )
  filtered.sort((a, b) => {
    const dateCompare = b.orderDate.localeCompare(a.orderDate)
    if (dateCompare !== 0) return dateCompare
    return (b.createdAt || b.orderId).localeCompare(a.createdAt || a.orderId)
  })
  return { orders: filtered, summary: summarizeLedgerOrders(filtered) }
}

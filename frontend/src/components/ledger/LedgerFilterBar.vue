<script setup lang="ts">
import { ref, computed } from 'vue'
import { appState } from '../../state/appState'
import { localDateToday, shiftLocalDate } from '../../utils/localDate'

const showDateRangeDrawer = ref(false)
const showCustomerDrawer = ref(false)
const showCategoryDrawer = ref(false)

const today = computed(() => localDateToday())
const tempStartDate = ref(today.value)
const tempEndDate = ref(today.value)

const startDateInputRef = ref<HTMLInputElement | null>(null)
const endDateInputRef = ref<HTMLInputElement | null>(null)

const tempCustomerIds = ref<number[]>([])
const customerDrawerSearch = ref('')
const tempCategorySelections = ref<CategoryTempSelection[]>([])
const expandedCategoryName = ref<string | null>(null)

function triggerDatePicker(input: HTMLInputElement | null) {
  if (!input) return
  if ('showPicker' in HTMLInputElement.prototype && typeof input.showPicker === 'function') {
    try {
      input.showPicker()
    } catch {
      input.focus()
    }
  } else {
    input.focus()
  }
}

const datePresets = [
  { key: 'all', label: '全部' },
  { key: 'today', label: '今天' },
  { key: 'yesterday', label: '昨天' },
  { key: 'this_week', label: '本周' },
  { key: 'this_month', label: '本月' },
] as const

function getLastMonthRange(currentDateStr: string): { start: string; end: string } {
  const [yearStr, monthStr] = currentDateStr.split('-')
  let year = parseInt(yearStr, 10)
  let month = parseInt(monthStr, 10) - 1
  if (month === 0) {
    month = 12
    year -= 1
  }
  const lastDay = new Date(year, month, 0).getDate()
  const mStr = String(month).padStart(2, '0')
  return {
    start: `${year}-${mStr}-01`,
    end: `${year}-${mStr}-${String(lastDay).padStart(2, '0')}`,
  }
}

const quickRanges = computed(() => {
  const lm = getLastMonthRange(today.value)
  return [
    { label: '近一周', start: shiftLocalDate(today.value, -6), end: today.value },
    { label: '近一月', start: shiftLocalDate(today.value, -29), end: today.value },
    { label: '上月', start: lm.start, end: lm.end },
    { label: '近半年', start: shiftLocalDate(today.value, -182), end: today.value },
    { label: '近一年', start: shiftLocalDate(today.value, -365), end: today.value },
  ]
})

const customDateLabel = computed(() => {
  if (appState.ledgerFilters.datePreset === 'custom') {
    const s = appState.ledgerFilters.customStartDate.slice(5).replace('-', '/')
    const e = appState.ledgerFilters.customEndDate.slice(5).replace('-', '/')
    return `${s}~${e}`
  }
  return '区间'
})

function selectDate(key: typeof datePresets[number]['key']) {
  appState.ledgerFilters.datePreset = key
}

function openDateRangeDrawer() {
  if (appState.ledgerFilters.datePreset === 'custom') {
    tempStartDate.value = appState.ledgerFilters.customStartDate
    tempEndDate.value = appState.ledgerFilters.customEndDate
  } else {
    tempStartDate.value = today.value
    tempEndDate.value = today.value
  }
  showDateRangeDrawer.value = true
}

function applyQuickRange(start: string, end: string) {
  tempStartDate.value = start
  tempEndDate.value = end
}

function confirmDateRange() {
  if (tempStartDate.value > tempEndDate.value) {
    alert('起始日期不能大于截止日期')
    return
  }
  appState.ledgerFilters.customStartDate = tempStartDate.value
  appState.ledgerFilters.customEndDate = tempEndDate.value
  appState.ledgerFilters.datePreset = 'custom'
  showDateRangeDrawer.value = false
}

// ---------- 客户实体抽屉逻辑（按当前日期解析有效编号+简称） ----------
const activeDateRef = computed(() => {
  const p = appState.ledgerFilters.datePreset
  if (p === 'today') return today.value
  if (p === 'yesterday') return shiftLocalDate(today.value, -1)
  if (p === 'custom' && appState.ledgerFilters.customEndDate) {
    return appState.ledgerFilters.customEndDate
  }
  return today.value
})

interface CustomerDrawerItem {
  customerId: number
  canonicalName: string
  hasValidMapping: boolean
  effectiveCode: string
  effectiveDisplayName: string
}

const customerDrawerItems = computed<CustomerDrawerItem[]>(() => {
  const refDate = activeDateRef.value
  const entities = appState.customerEntities

  return entities.map((entity) => {
    // 找到在 refDate 下有效的映射
    let matchedMapping = entity.mappings.find(
      (m) => m.validFrom <= refDate && (m.validTo === null || m.validTo >= refDate)
    )
    // 若在“全部日期”或未找到，尝试取当前无截止日期的有效映射，或最新一条映射
    if (!matchedMapping) {
      matchedMapping = entity.mappings.find((m) => m.validTo === null) || entity.mappings[entity.mappings.length - 1]
    }

    if (matchedMapping) {
      return {
        customerId: entity.customerId,
        canonicalName: entity.canonicalName,
        hasValidMapping: true,
        effectiveCode: matchedMapping.customerCode,
        effectiveDisplayName: matchedMapping.customerName,
      }
    }

    return {
      customerId: entity.customerId,
      canonicalName: entity.canonicalName,
      hasValidMapping: false,
      effectiveCode: '',
      effectiveDisplayName: entity.canonicalName,
    }
  })
})

const filteredDrawerCustomers = computed(() => {
  const q = customerDrawerSearch.value.trim().toLowerCase()
  if (!q) return customerDrawerItems.value
  return customerDrawerItems.value.filter((item) => {
    if (item.canonicalName.toLowerCase().includes(q)) return true
    if (item.effectiveCode.toLowerCase().includes(q)) return true
    if (item.effectiveDisplayName.toLowerCase().includes(q)) return true
    // 也可以比对该客户实体的任意历史编号与简称
    const entity = appState.customerEntities.find((e) => e.customerId === item.customerId)
    if (entity) {
      return entity.mappings.some(
        (m) => m.customerCode.toLowerCase().includes(q) || m.customerName.toLowerCase().includes(q)
      )
    }
    return false
  })
})

function openCustomerDrawer() {
  tempCustomerIds.value = [...appState.ledgerFilters.customerIds]
  customerDrawerSearch.value = ''
  showCustomerDrawer.value = true
}

function toggleCustomerInTemp(id: number) {
  if (tempCustomerIds.value.includes(id)) {
    tempCustomerIds.value = tempCustomerIds.value.filter((i) => i !== id)
  } else {
    tempCustomerIds.value = [...tempCustomerIds.value, id]
  }
}

function selectAllCustomers() {
  tempCustomerIds.value = customerDrawerItems.value.map((c) => c.customerId)
}

function clearTempCustomers() {
  tempCustomerIds.value = []
}

function confirmCustomerFilter() {
  appState.ledgerFilters.customerIds = [...tempCustomerIds.value]
  appState.ledgerFilters.customerId = null
  showCustomerDrawer.value = false
}

// ---------- 品类抽屉逻辑（大类+小类层级多选；subcategoryNames 空 = 整选大类） ----------
interface CategoryTempSelection {
  categoryName: string
  subcategoryNames: string[]
}

function openCategoryDrawer() {
  tempCategorySelections.value = appState.ledgerFilters.categorySelections.map((s) => ({
    categoryName: s.categoryName,
    subcategoryNames: [...s.subcategoryNames],
  }))
  expandedCategoryName.value = null
  showCategoryDrawer.value = true
}

function isCategorySelected(name: string): boolean {
  return tempCategorySelections.value.some((s) => s.categoryName === name)
}

function toggleCategoryInTemp(name: string) {
  if (isCategorySelected(name)) {
    tempCategorySelections.value = tempCategorySelections.value.filter((s) => s.categoryName !== name)
  } else {
    tempCategorySelections.value = [...tempCategorySelections.value, { categoryName: name, subcategoryNames: [] }]
  }
}

function toggleSubcategoryInTemp(categoryName: string, subName: string) {
  const sel = tempCategorySelections.value.find((s) => s.categoryName === categoryName)
  if (!sel) return
  if (sel.subcategoryNames.includes(subName)) {
    sel.subcategoryNames = sel.subcategoryNames.filter((n) => n !== subName)
  } else {
    sel.subcategoryNames = [...sel.subcategoryNames, subName]
  }
}

function isSubcategorySelected(categoryName: string, subName: string): boolean {
  const sel = tempCategorySelections.value.find((s) => s.categoryName === categoryName)
  return sel ? sel.subcategoryNames.includes(subName) : false
}

function expandCategory(name: string) {
  expandedCategoryName.value = expandedCategoryName.value === name ? null : name
}

function selectAllCategories() {
  tempCategorySelections.value = appState.activeCategories.map((c) => ({
    categoryName: c.name,
    subcategoryNames: [],
  }))
}

function clearTempCategories() {
  tempCategorySelections.value = []
}

function confirmCategoryFilter() {
  appState.ledgerFilters.categorySelections = tempCategorySelections.value.map((s) => ({
    categoryName: s.categoryName,
    subcategoryNames: [...s.subcategoryNames],
  }))
  appState.ledgerFilters.categoryName = null
  showCategoryDrawer.value = false
}
</script>

<template>
  <div class="cb-filter-bar">
    <!-- 第 1 行：【常用日期胶囊通栏】+【右侧查区间按钮】 -->
    <div class="cb-filter-row-top">
      <div class="cb-date-scroll-row" role="tablist" aria-label="常用日期筛选">
        <button
          v-for="d in datePresets"
          :key="d.key"
          type="button"
          class="cb-date-pill cb-pressable"
          :class="{ 'cb-date-pill--active': appState.ledgerFilters.datePreset === d.key }"
          role="tab"
          :aria-selected="appState.ledgerFilters.datePreset === d.key"
          @click="selectDate(d.key)"
        >
          {{ d.label }}
        </button>
      </div>

      <button
        type="button"
        class="cb-range-trigger-btn cb-pressable"
        :class="{ 'cb-range-trigger-btn--active': appState.ledgerFilters.datePreset === 'custom' }"
        role="tab"
        :aria-selected="appState.ledgerFilters.datePreset === 'custom'"
        aria-label="自定义日期区间查询"
        @click="openDateRangeDrawer"
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
          <line x1="16" y1="2" x2="16" y2="6"></line>
          <line x1="8" y1="2" x2="8" y2="6"></line>
          <line x1="3" y1="10" x2="21" y2="10"></line>
        </svg>
        <span class="cb-tabular-nums cb-range-btn-text">{{ customDateLabel }}</span>
        <span class="cb-range-arrow" aria-hidden="true">▾</span>
      </button>
    </div>

    <!-- 第 2 行：【客户多选入口】+【品类多选入口】（MD3 Filter Chips） -->
    <div class="cb-filter-row-actions">
      <button
        type="button"
        class="cb-filter-action-chip cb-pressable"
        :class="{ 'cb-filter-action-chip--active': appState.ledgerFilters.customerIds.length > 0 }"
        aria-label="选择客户筛选"
        @click="openCustomerDrawer"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"></path>
          <circle cx="12" cy="7" r="4"></circle>
        </svg>
        <span class="cb-action-chip-label">
          {{ appState.ledgerFilters.customerIds.length === 0 ? '客户筛选 (全部)' : `客户 (已选 ${appState.ledgerFilters.customerIds.length} 位)` }}
        </span>
        <span class="cb-chip-arrow" aria-hidden="true">▾</span>
      </button>

      <button
        type="button"
        class="cb-filter-action-chip cb-pressable"
        :class="{ 'cb-filter-action-chip--active': appState.ledgerFilters.categorySelections.length > 0 }"
        aria-label="选择品类筛选"
        @click="openCategoryDrawer"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path>
          <line x1="7" y1="7" x2="7.01" y2="7"></line>
        </svg>
        <span class="cb-action-chip-label">
          {{ appState.ledgerFilters.categorySelections.length === 0 ? '品类筛选 (全部)' : `品类 (已选 ${appState.ledgerFilters.categorySelections.length} 种)` }}
        </span>
        <span class="cb-chip-arrow" aria-hidden="true">▾</span>
      </button>
    </div>

    <!-- 1. 自定义日期区间抽屉 (M3 Bottom Sheet) -->
    <Transition name="cb-sheet">
      <div
        v-if="showDateRangeDrawer"
        class="cb-sheet-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label="选择自定义日期区间"
        @click.self="showDateRangeDrawer = false"
      >
        <div class="cb-sheet-drawer">
          <div class="m3-sheet-handle-pill" aria-hidden="true"></div>
          <div class="cb-sheet-drawer-header">
            <h2 class="cb-sheet-drawer-title">自定义日期区间</h2>
            <button
              type="button"
              class="cb-sheet-drawer-close"
              aria-label="关闭日期区间选择"
              @click="showDateRangeDrawer = false"
            >✕</button>
          </div>

          <div class="cb-quick-ranges-wrap">
            <span class="cb-quick-ranges-label">常用区间：</span>
            <div class="cb-quick-ranges-scroll">
              <button
                v-for="r in quickRanges"
                :key="r.label"
                type="button"
                class="cb-quick-range-chip cb-pressable"
                :class="{ 'cb-quick-range-chip--active': tempStartDate === r.start && tempEndDate === r.end }"
                @click="applyQuickRange(r.start, r.end)"
              >
                {{ r.label }}
              </button>
            </div>
          </div>

          <div class="cb-range-pickers-grid">
            <div
              class="cb-picker-card cb-pressable"
              role="button"
              tabindex="0"
              aria-label="选择起始日期"
              @click="triggerDatePicker(startDateInputRef)"
              @keydown.enter="triggerDatePicker(startDateInputRef)"
            >
              <label class="cb-picker-label">起始日期</label>
              <input
                ref="startDateInputRef"
                v-model="tempStartDate"
                type="date"
                class="cb-native-date-input cb-tabular-nums"
                aria-label="筛选起始日期"
              />
            </div>

            <div class="cb-picker-arrow" aria-hidden="true">➔</div>

            <div
              class="cb-picker-card cb-pressable"
              role="button"
              tabindex="0"
              aria-label="选择截止日期"
              @click="triggerDatePicker(endDateInputRef)"
              @keydown.enter="triggerDatePicker(endDateInputRef)"
            >
              <label class="cb-picker-label">截止日期</label>
              <input
                ref="endDateInputRef"
                v-model="tempEndDate"
                type="date"
                class="cb-native-date-input cb-tabular-nums"
                aria-label="筛选截止日期"
              />
            </div>
          </div>

          <div class="cb-sheet-actions">
            <button
              type="button"
              class="cb-sheet-btn-secondary cb-pressable"
              aria-label="重置为今天"
              @click="applyQuickRange(today, today)"
            >
              设为今日
            </button>
            <button
              type="button"
              class="cb-sheet-btn-primary cb-pressable"
              aria-label="确认筛选该日期区间"
              @click="confirmDateRange"
            >
              确认查询该区间
            </button>
          </div>
        </div>
      </div>
    </Transition>

    <!-- 2. 客户多选抽屉 (M3 Bottom Sheet) -->
    <Transition name="cb-sheet">
      <div
        v-if="showCustomerDrawer"
        class="cb-sheet-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label="按客户多选筛选"
        @click.self="showCustomerDrawer = false"
      >
        <div class="cb-sheet-drawer">
          <div class="m3-sheet-handle-pill" aria-hidden="true"></div>
          <div class="cb-sheet-drawer-header">
            <div class="cb-drawer-header-left">
              <h2 class="cb-sheet-drawer-title">按客户筛选 (可多选)</h2>
              <span class="cb-drawer-subtitle">已选 {{ tempCustomerIds.length }} 位客户</span>
            </div>
            <button
              type="button"
              class="cb-sheet-drawer-close"
              aria-label="关闭"
              @click="showCustomerDrawer = false"
            >✕</button>
          </div>

          <div class="cb-sheet-search-wrap">
            <input
              v-model="customerDrawerSearch"
              type="text"
              placeholder="搜索编号、简称或全称…"
              class="cb-sheet-search-field"
              autocomplete="off"
              spellcheck="false"
            />
          </div>

          <div class="cb-drawer-quick-row">
            <button type="button" class="cb-drawer-text-btn cb-pressable" @click="selectAllCustomers">全选</button>
            <button type="button" class="cb-drawer-text-btn cb-pressable" @click="clearTempCustomers">清空选择</button>
          </div>

          <div class="cb-sheet-options-list" role="listbox">
            <button
              v-for="c in filteredDrawerCustomers"
              :key="c.customerId"
              type="button"
              class="cb-sheet-option-item cb-pressable"
              :class="{ 'cb-sheet-option-item--active': tempCustomerIds.includes(c.customerId) }"
              role="option"
              :aria-selected="tempCustomerIds.includes(c.customerId)"
              @click="toggleCustomerInTemp(c.customerId)"
            >
              <div class="cb-option-left-group">
                <span class="cb-checkbox-box" aria-hidden="true">
                  <svg v-if="tempCustomerIds.includes(c.customerId)" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
                    <polyline points="20 6 9 17 4 12"></polyline>
                  </svg>
                </span>
                <span v-if="c.hasValidMapping" class="cb-option-code-pill">{{ c.effectiveCode }}</span>
                <span class="cb-option-name-title">{{ c.effectiveDisplayName }}</span>
              </div>
              <span v-if="c.canonicalName && c.canonicalName !== c.effectiveDisplayName" class="cb-option-fullname">
                {{ c.canonicalName }}
              </span>
            </button>
          </div>

          <div class="cb-sheet-actions">
            <button
              type="button"
              class="cb-sheet-btn-secondary cb-pressable"
              @click="clearTempCustomers"
            >
              清空
            </button>
            <button
              type="button"
              class="cb-sheet-btn-primary cb-pressable"
              @click="confirmCustomerFilter"
            >
              {{ tempCustomerIds.length === 0 ? '查看全部客户' : `确定 (${tempCustomerIds.length})` }}
            </button>
          </div>
        </div>
      </div>
    </Transition>

    <Transition name="cb-sheet">
      <div
        v-if="showCategoryDrawer"
        class="cb-sheet-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label="按品类多选筛选"
        @click.self="showCategoryDrawer = false"
      >
        <div class="cb-sheet-drawer">
          <div class="m3-sheet-handle-pill" aria-hidden="true"></div>
          <div class="cb-sheet-drawer-header">
            <div class="cb-drawer-header-left">
              <h2 class="cb-sheet-drawer-title">按服务品类筛选 (可多选)</h2>
              <span class="cb-drawer-subtitle">已选 {{ tempCategorySelections.length }} 种品类</span>
            </div>
            <button
              type="button"
              class="cb-sheet-drawer-close"
              aria-label="关闭"
              @click="showCategoryDrawer = false"
            >✕</button>
          </div>

          <div class="cb-drawer-quick-row">
            <button type="button" class="cb-drawer-text-btn cb-pressable" @click="selectAllCategories">全选</button>
            <button type="button" class="cb-drawer-text-btn cb-pressable" @click="clearTempCategories">清空选择</button>
          </div>

          <div class="cb-sheet-options-list" role="listbox">
            <template v-for="cat in appState.activeCategories" :key="cat.name">
              <div
                class="cb-sheet-option-item cb-pressable"
                :class="{ 'cb-sheet-option-item--active': isCategorySelected(cat.name) }"
                role="option"
                tabindex="0"
                :aria-selected="isCategorySelected(cat.name)"
                :aria-expanded="expandedCategoryName === cat.name"
                @click="toggleCategoryInTemp(cat.name)"
                @keydown.enter="toggleCategoryInTemp(cat.name)"
              >
                <div class="cb-option-left-group">
                  <span class="cb-checkbox-box" aria-hidden="true">
                    <svg v-if="isCategorySelected(cat.name)" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
                      <polyline points="20 6 9 17 4 12"></polyline>
                    </svg>
                  </span>
                  <span class="cb-option-name-title">{{ cat.name }}</span>
                </div>
                <button
                  v-if="cat.subcategories.length > 0"
                  type="button"
                  class="cb-option-sub-toggle cb-pressable"
                  @click.stop="expandCategory(cat.name)"
                >
                  {{ expandedCategoryName === cat.name ? '收起小类 ▴' : `选小类 (${cat.subcategories.length}) ▾` }}
                </button>
              </div>
              <div
                v-if="expandedCategoryName === cat.name && isCategorySelected(cat.name)"
                class="cb-subcategory-grid"
              >
                <button
                  v-for="sub in cat.subcategories"
                  :key="sub.name"
                  type="button"
                  class="cb-subcategory-chip cb-pressable"
                  :class="{ 'cb-subcategory-chip--active': isSubcategorySelected(cat.name, sub.name) }"
                  @click="toggleSubcategoryInTemp(cat.name, sub.name)"
                >
                  {{ sub.name }}
                </button>
                <span class="cb-subcategory-hint">勾选小类 = 只查这些小类；全不勾 = 整个品类</span>
              </div>
            </template>
          </div>

          <div class="cb-sheet-actions">
            <button
              type="button"
              class="cb-sheet-btn-secondary cb-pressable"
              @click="clearTempCategories"
            >
              清空
            </button>
            <button
              type="button"
              class="cb-sheet-btn-primary cb-pressable"
              @click="confirmCategoryFilter"
            >
              {{ tempCategorySelections.length === 0 ? '查看全部品类' : `确定 (${tempCategorySelections.length})` }}
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.cb-filter-bar {
  background: var(--md-sys-color-surface);
  border-bottom: 1px solid var(--md-sys-color-outline-variant);
  padding: 12px 16px 10px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.cb-filter-row-top {
  display: flex;
  align-items: center;
  gap: 8px;
}

.cb-date-scroll-row {
  flex: 1;
  display: flex;
  gap: 8px;
  overflow-x: auto;
  scrollbar-width: none;
}
.cb-date-scroll-row::-webkit-scrollbar {
  display: none;
}

.cb-date-pill {
  min-height: 40px;
  padding: 0 16px;
  background: var(--md-sys-color-surface-container);
  border: none;
  border-radius: var(--md-sys-shape-corner-medium);
  font-size: 15px;
  font-weight: 700;
  color: var(--md-sys-color-on-surface-variant);
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all var(--md-sys-motion-duration-short) var(--md-sys-motion-easing-standard);
}

.cb-date-pill--active {
  background: var(--md-sys-color-primary-container);
  color: var(--md-sys-color-on-primary-container);
  box-shadow: var(--md-sys-elevation-1);
}

.cb-range-trigger-btn {
  min-height: 40px;
  padding: 0 14px;
  background: var(--md-sys-color-surface-container);
  border: 1px solid var(--md-sys-color-outline-variant);
  border-radius: var(--md-sys-shape-corner-medium);
  font-size: 14px;
  font-weight: 700;
  color: var(--md-sys-color-on-surface-variant);
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
  flex-shrink: 0;
  cursor: pointer;
  transition: all var(--md-sys-motion-duration-short) var(--md-sys-motion-easing-standard);
}

.cb-range-trigger-btn--active {
  background: var(--md-sys-color-primary-container);
  color: var(--md-sys-color-on-primary-container);
  border-color: var(--md-sys-color-primary);
  box-shadow: var(--md-sys-elevation-1);
}

.cb-range-btn-text {
  font-size: 13px;
  letter-spacing: 0.2px;
}

.cb-range-arrow {
  font-size: 11px;
  opacity: 0.7;
}

.cb-filter-row-actions {
  display: flex;
  gap: 10px;
  width: 100%;
}

.cb-filter-action-chip {
  flex: 1;
  min-height: 42px;
  padding: 0 14px;
  background: var(--md-sys-color-surface-container-low);
  border: 1px solid var(--md-sys-color-outline-variant);
  border-radius: var(--md-sys-shape-corner-medium);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 14px;
  font-weight: 700;
  color: var(--md-sys-color-on-surface);
  cursor: pointer;
  transition: all var(--md-sys-motion-duration-short) var(--md-sys-motion-easing-standard);
}

.cb-filter-action-chip--active {
  background: var(--md-sys-color-primary-container);
  border-color: var(--md-sys-color-primary);
  color: var(--md-sys-color-on-primary-container);
  box-shadow: var(--md-sys-elevation-1);
}

.cb-action-chip-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cb-chip-arrow {
  opacity: 0.6;
  font-size: 12px;
}

.cb-sheet-backdrop {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: calc(var(--cb-tabbar-height) + env(safe-area-inset-bottom, 0px));
  background: var(--cb-overlay);
  backdrop-filter: blur(2px);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  z-index: 1100;
}

.cb-sheet-drawer {
  width: 100%;
  max-width: 500px;
  max-height: 75vh;
  max-height: 75dvh;
  background: var(--md-sys-color-surface);
  border-radius: var(--md-sys-shape-corner-extra-large) var(--md-sys-shape-corner-extra-large) 0 0;
  padding: 12px 18px 16px;
  display: flex;
  flex-direction: column;
  box-shadow: 0 -4px 16px rgba(0, 0, 0, 0.12);
  box-sizing: border-box;
}

.m3-sheet-handle-pill {
  width: 36px;
  height: 4px;
  border-radius: var(--md-sys-shape-corner-full);
  background: var(--md-sys-color-outline-variant);
  margin: 0 auto 12px;
}

.cb-sheet-drawer-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}

.cb-drawer-header-left {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.cb-sheet-drawer-title {
  margin: 0;
  font-size: 18px;
  font-weight: 800;
  color: var(--md-sys-color-on-surface);
}

.cb-drawer-subtitle {
  font-size: 12px;
  color: var(--md-sys-color-on-surface-variant);
}

.cb-sheet-drawer-close {
  background: var(--md-sys-color-surface-container);
  border: none;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  font-size: 13px;
  font-weight: 700;
  color: var(--md-sys-color-on-surface-variant);
  cursor: pointer;
}

.cb-sheet-search-wrap {
  margin-bottom: 10px;
}

.cb-sheet-search-field {
  width: 100%;
  height: 44px;
  background: var(--md-sys-color-surface-container-low);
  border: 1px solid var(--md-sys-color-outline-variant);
  border-radius: var(--md-sys-shape-corner-medium);
  padding: 0 14px;
  font-size: 16px;
  box-sizing: border-box;
  outline: none;
  color: var(--md-sys-color-on-surface);
}

.cb-drawer-quick-row {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  margin-bottom: 8px;
}

.cb-drawer-text-btn {
  background: none;
  border: none;
  font-size: 13px;
  font-weight: 700;
  color: var(--md-sys-color-primary);
  cursor: pointer;
  padding: 4px 8px;
}

.cb-sheet-options-list {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 12px;
}

.cb-sheet-option-item {
  flex-shrink: 0;
  width: 100%;
  height: 52px;
  min-height: 52px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 14px;
  background: var(--md-sys-color-surface);
  border: 1px solid var(--md-sys-color-outline-variant);
  box-shadow: var(--md-sys-elevation-1);
  border-radius: var(--md-sys-shape-corner-medium);
  text-align: left;
  cursor: pointer;
  transition: all var(--md-sys-motion-duration-short) var(--md-sys-motion-easing-standard);
  box-sizing: border-box;
}

.cb-sheet-option-item--active {
  background: var(--md-sys-color-primary-container);
  border-color: var(--md-sys-color-primary);
  color: var(--md-sys-color-on-primary-container);
}

.cb-option-left-group {
  display: flex;
  align-items: center;
  gap: 10px;
}

.cb-checkbox-box {
  width: 20px;
  height: 20px;
  border-radius: 4px;
  border: 2px solid var(--md-sys-color-outline);
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--md-sys-color-surface);
  flex-shrink: 0;
}

.cb-sheet-option-item--active .cb-checkbox-box {
  background: var(--md-sys-color-primary);
  border-color: var(--md-sys-color-primary);
  color: var(--md-sys-color-on-primary);
}

.cb-option-code-pill {
  color: var(--cb-accent);
  font-family: var(--cb-font-numeric);
  font-size: 16px;
  font-weight: 800;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.cb-option-name-title {
  font-size: 15px;
  font-weight: 700;
  color: var(--md-sys-color-on-surface);
}

.cb-option-fullname,
.cb-option-sub-count {
  font-size: 12px;
  color: var(--md-sys-color-on-surface-variant);
}

.cb-option-sub-toggle {
  background: none;
  border: none;
  font-size: 12px;
  font-weight: 700;
  color: var(--md-sys-color-primary);
  cursor: pointer;
  padding: 4px 6px;
  white-space: nowrap;
}

.cb-subcategory-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 4px 14px 8px 44px;
}

.cb-subcategory-chip {
  padding: 6px 12px;
  background: var(--md-sys-color-surface-container);
  border: 1px solid var(--md-sys-color-outline-variant);
  border-radius: var(--md-sys-shape-corner-small);
  font-size: 13px;
  font-weight: 700;
  color: var(--md-sys-color-on-surface-variant);
  cursor: pointer;
  transition: all var(--md-sys-motion-duration-short) var(--md-sys-motion-easing-standard);
}

.cb-subcategory-chip--active {
  background: var(--md-sys-color-secondary-container);
  border-color: var(--md-sys-color-secondary);
  color: var(--md-sys-color-on-secondary-container);
}

.cb-subcategory-hint {
  width: 100%;
  font-size: 11px;
  color: var(--md-sys-color-outline);
}

.cb-sheet-actions {
  display: flex;
  gap: 10px;
  padding-top: 8px;
  border-top: 1px solid var(--md-sys-color-outline-variant);
}

.cb-sheet-btn-secondary,
.cb-sheet-btn-primary {
  height: 46px;
  border-radius: var(--md-sys-shape-corner-medium);
  font-size: 15px;
  font-weight: 700;
  cursor: pointer;
  transition: all var(--md-sys-motion-duration-short) var(--md-sys-motion-easing-standard);
  display: flex;
  align-items: center;
  justify-content: center;
}

.cb-sheet-btn-secondary {
  width: 100px;
  background: var(--md-sys-color-surface-container);
  border: none;
  color: var(--md-sys-color-on-surface-variant);
}

.cb-sheet-btn-primary {
  flex: 1;
  background: var(--md-sys-color-primary);
  border: none;
  color: var(--md-sys-color-on-primary);
  box-shadow: var(--md-sys-elevation-1);
}

/* 自定义日期区间组件 */
.cb-quick-ranges-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 14px;
}

.cb-quick-ranges-label {
  font-size: 13px;
  font-weight: 700;
  color: var(--md-sys-color-on-surface-variant);
  white-space: nowrap;
}

.cb-quick-ranges-scroll {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  scrollbar-width: none;
}
.cb-quick-ranges-scroll::-webkit-scrollbar {
  display: none;
}

.cb-quick-range-chip {
  padding: 6px 12px;
  background: var(--md-sys-color-surface-container);
  border: none;
  border-radius: var(--md-sys-shape-corner-small);
  font-size: 13px;
  font-weight: 700;
  color: var(--md-sys-color-on-surface-variant);
  white-space: nowrap;
  cursor: pointer;
  transition: all var(--md-sys-motion-duration-short) var(--md-sys-motion-easing-standard);
}

.cb-quick-range-chip--active {
  background: var(--md-sys-color-primary-container);
  color: var(--md-sys-color-on-primary-container);
}

.cb-range-pickers-grid {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 16px;
}

.cb-picker-card {
  flex: 1;
  background: var(--md-sys-color-surface-container-low);
  border: 1.5px solid var(--md-sys-color-outline-variant);
  border-radius: var(--md-sys-shape-corner-medium);
  padding: 10px 14px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  cursor: pointer;
  transition: border-color var(--md-sys-motion-duration-short) var(--md-sys-motion-easing-standard);
}
.cb-picker-card:focus-within,
.cb-picker-card:hover {
  border-color: var(--md-sys-color-primary);
  box-shadow: 0 0 0 2px var(--md-sys-color-primary-container);
}

.cb-picker-label {
  font-size: 12px;
  font-weight: 700;
  color: var(--md-sys-color-outline);
}

.cb-native-date-input {
  width: 100%;
  border: none;
  outline: none;
  background: transparent;
  font-family: var(--cb-font-numeric);
  font-size: 16px;
  font-weight: 800;
  color: var(--md-sys-color-on-surface);
  box-sizing: border-box;
  cursor: pointer;
}

.cb-picker-arrow {
  color: var(--md-sys-color-outline);
  font-size: 16px;
  font-weight: 800;
}
</style>

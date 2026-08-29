// 安装引导（Add to Home Screen）服务：
// - Safari（iOS/macOS）没有任何编程式安装 API，只能引导用户手动操作；
//   Chromium 平台可捕获 beforeinstallprompt 实现一键安装。
// - 因此本服务不做 UA 系统识别：优先走 Chromium 原生安装；
//   其余平台由 InstallGuideSheet 弹窗展示各浏览器手动步骤。
// - 已安装检测用标准 display-mode 媒体查询 + Safari 特有 navigator.standalone 兜底；
//   用户关闭过引导（cb_install_dismissed）后不再自动弹出。

import { ref } from 'vue'

export const INSTALL_DISMISS_KEY = 'cb_install_dismissed'

/** Chromium 私有的 beforeinstallprompt 事件形状（Safari 不派发）。 */
export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferredPrompt: BeforeInstallPromptEvent | null = null

/** 测试钩子：绕过事件监听直接注入/清空捕获到的安装事件。 */
export function setDeferredPromptForTest(event: BeforeInstallPromptEvent | null): void {
  deferredPrompt = event
  canNativeInstall.value = event !== null
}

function readNavigatorStandalone(): boolean {
  try {
    return (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  } catch {
    return false
  }
}

/** 是否已安装（从主屏幕/独立窗口运行）：标准媒体查询优先，iOS Safari 用 navigator.standalone 兜底。 */
export function isStandalone(): boolean {
  try {
    if (window.matchMedia?.('(display-mode: standalone)').matches) return true
    if (window.matchMedia?.('(display-mode: minimal-ui)').matches) return true
  } catch {
    // matchMedia 不可用时继续走 navigator.standalone 兜底
  }
  return readNavigatorStandalone()
}

/** 是否捕获到了原生安装能力（仅 Chromium 平台为 true）。 */
export const canNativeInstall = ref(false)

let removeListener: (() => void) | null = null

/**
 * 安装 beforeinstallprompt 监听。拦截后不再弹 Chromium 自带的迷你横幅，
 * 改由应用内的引导弹窗统一呈现。返回清理函数。
 */
export function installInstallPromptListener(): () => void {
  const handler = (event: Event) => {
    event.preventDefault()
    deferredPrompt = event as BeforeInstallPromptEvent
    canNativeInstall.value = true
  }
  window.addEventListener('beforeinstallprompt', handler)
  removeListener = () => window.removeEventListener('beforeinstallprompt', handler)
  return removeListener
}

/** 触发 Chromium 原生安装对话框；无捕获事件（Safari 等）或用户取消时返回 false。 */
export async function promptNativeInstall(): Promise<boolean> {
  if (!deferredPrompt) return false
  const prompt = deferredPrompt
  deferredPrompt = null
  canNativeInstall.value = false
  try {
    await prompt.prompt()
    const choice = await prompt.userChoice
    return choice.outcome === 'accepted'
  } catch {
    return false
  }
}

export function isInstallGuideDismissed(): boolean {
  try {
    return localStorage.getItem(INSTALL_DISMISS_KEY) === '1'
  } catch {
    return false
  }
}

export function dismissInstallGuide(): void {
  try {
    localStorage.setItem(INSTALL_DISMISS_KEY, '1')
  } catch {
    // 隐私模式等场景下 localStorage 不可写：仅本次会话生效，不阻断页面。
  }
}

/** 是否允许自动弹出引导：未安装且用户没有关闭过。 */
export function shouldAutoShowInstallGuide(): boolean {
  return !isStandalone() && !isInstallGuideDismissed()
}

/** 全局弹窗状态：AppShell 挂载弹窗组件，设置页入口与自动引导共用。 */
export const isInstallGuideVisible = ref(false)

export function openInstallGuide(): void {
  isInstallGuideVisible.value = true
}

export function closeInstallGuide(options?: { remember?: boolean }): void {
  isInstallGuideVisible.value = false
  if (options?.remember) dismissInstallGuide()
}

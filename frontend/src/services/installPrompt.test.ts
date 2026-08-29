import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  INSTALL_DISMISS_KEY,
  canNativeInstall,
  isInstallGuideVisible,
  installInstallPromptListener,
  isStandalone,
  closeInstallGuide,
  dismissInstallGuide,
  isInstallGuideDismissed,
  openInstallGuide,
  promptNativeInstall,
  shouldAutoShowInstallGuide,
  setDeferredPromptForTest,
  type BeforeInstallPromptEvent,
} from './installPrompt'

// 被测缝：安装引导服务的公共接口——
// 1. isStandalone（已安装检测：display-mode: standalone / iOS navigator.standalone）
// 2. beforeinstallprompt 捕获与 promptNativeInstall（Chromium 原生一键安装）
// 3. isInstallGuideDismissed / dismissInstallGuide（关闭记忆，localStorage）
// 4. shouldAutoShowInstallGuide / isInstallGuideVisible / openInstallGuide / closeInstallGuide（弹窗状态）

function stubWindow(options: { standaloneMode?: boolean; iosStandalone?: boolean } = {}) {
  const standalone = options.standaloneMode === true
  const listeners = new Map<string, Set<(event: Event) => void>>()
  vi.stubGlobal('window', {
    matchMedia: (query: string) => ({
      matches: standalone && query === '(display-mode: standalone)',
    }),
    navigator: { standalone: options.iosStandalone === true },
    addEventListener: (type: string, handler: (event: Event) => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type)!.add(handler)
    },
    removeEventListener: (type: string, handler: (event: Event) => void) => {
      listeners.get(type)?.delete(handler)
    },
    dispatchEvent: (event: Event) => {
      for (const handler of listeners.get(event.type) ?? []) handler(event)
      return true
    },
  })
}

function stubLocalStorage() {
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value)
    },
    removeItem: (key: string) => {
      store.delete(key)
    },
  })
  return store
}

function makeDeferredEvent(outcome: 'accepted' | 'dismissed') {
  return {
    prompt: vi.fn().mockResolvedValue(undefined),
    userChoice: Promise.resolve({ outcome }),
  } as unknown as BeforeInstallPromptEvent
}

describe('installPrompt service with standalone detection and native install capture', () => {
  beforeEach(() => {
    setDeferredPromptForTest(null)
    canNativeInstall.value = false
    isInstallGuideVisible.value = false
  })

  afterEach(() => {
    setDeferredPromptForTest(null)
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('isStandalone returns true when display-mode: standalone matches', () => {
    stubWindow({ standaloneMode: true })
    expect(isStandalone()).toBe(true)
  })

  it('isStandalone falls back to iOS navigator.standalone without matchMedia', () => {
    // iOS Safari 无 display-mode 媒体查询时代（旧版本）只能靠 navigator.standalone 识别
    stubWindow({ iosStandalone: true })
    expect(isStandalone()).toBe(true)
  })

  it('isStandalone returns false in a normal browser tab', () => {
    stubWindow()
    expect(isStandalone()).toBe(false)
  })

  it('isStandalone returns false without window (SSR/test node env)', () => {
    expect(isStandalone()).toBe(false)
  })

  it('installInstallPromptListener captures beforeinstallprompt and marks native install available', () => {
    stubWindow()
    installInstallPromptListener()
    const event = new Event('beforeinstallprompt')
    const preventDefault = vi.spyOn(event, 'preventDefault')
    window.dispatchEvent(event)
    expect(preventDefault).toHaveBeenCalled()
    expect(canNativeInstall.value).toBe(true)
  })

  it('promptNativeInstall triggers prompt and returns accepted outcome', async () => {
    setDeferredPromptForTest(makeDeferredEvent('accepted'))
    canNativeInstall.value = true
    await expect(promptNativeInstall()).resolves.toBe(true)
    expect(canNativeInstall.value).toBe(false)
  })

  it('promptNativeInstall returns false when outcome is dismissed', async () => {
    setDeferredPromptForTest(makeDeferredEvent('dismissed'))
    await expect(promptNativeInstall()).resolves.toBe(false)
  })

  it('promptNativeInstall returns false without a captured event (Safari etc.)', async () => {
    await expect(promptNativeInstall()).resolves.toBe(false)
  })

  it('dismissInstallGuide persists the dismissal flag', () => {
    const store = stubLocalStorage()
    dismissInstallGuide()
    expect(store.get(INSTALL_DISMISS_KEY)).toBe('1')
    expect(isInstallGuideDismissed()).toBe(true)
  })

  it('isInstallGuideDismissed returns false before any dismissal', () => {
    stubLocalStorage()
    expect(isInstallGuideDismissed()).toBe(false)
  })

  it('shouldAutoShowInstallGuide requires not installed and not dismissed', () => {
    // 已安装（standalone）时不再引导
    stubWindow({ standaloneMode: true })
    stubLocalStorage()
    expect(shouldAutoShowInstallGuide()).toBe(false)

    // 未安装但用户已关闭过引导，也不再打扰
    stubWindow()
    dismissInstallGuide()
    expect(shouldAutoShowInstallGuide()).toBe(false)

    // 未安装且未关闭过：允许自动引导一次
    stubLocalStorage()
    stubWindow()
    expect(shouldAutoShowInstallGuide()).toBe(true)
  })

  it('openInstallGuide and closeInstallGuide control the shared sheet state', () => {
    stubLocalStorage()
    openInstallGuide()
    expect(isInstallGuideVisible.value).toBe(true)

    // 带记忆关闭：写入 localStorage，下次不再自动弹
    closeInstallGuide({ remember: true })
    expect(isInstallGuideVisible.value).toBe(false)
    expect(isInstallGuideDismissed()).toBe(true)

    // 普通关闭：只收起弹窗，不写记忆（设置页入口仍可再次打开）
    openInstallGuide()
    stubLocalStorage()
    closeInstallGuide()
    expect(isInstallGuideVisible.value).toBe(false)
    expect(isInstallGuideDismissed()).toBe(false)
  })
})

import { registerSW } from 'virtual:pwa-register'
import { ref } from 'vue'
import { buildTime } from './buildInfo'

export const isCheckingUpdate = ref(false)
export const hasUpdateReady = ref(false)

let swRegistration: ServiceWorkerRegistration | null = null
let updateSwFn: ((reloadPage?: boolean) => Promise<void>) | null = null

export function setSwRegistrationForTest(reg: ServiceWorkerRegistration | null) {
  swRegistration = reg
}

export function setUpdateSwFnForTest(fn: ((reloadPage?: boolean) => Promise<void>) | null) {
  updateSwFn = fn
}

export function initPwaUpdater(): (reloadPage?: boolean) => Promise<void> {
  const updateSW = registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return
      swRegistration = registration

      // 1. 启动时立即主动检查一次
      void checkForAppUpdates()

      // 2. 从后台切回前台（激活）时检查更新
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          void checkForAppUpdates()
        }
      })

      // 3. 网络断开后恢复时检查
      window.addEventListener('online', () => {
        void checkForAppUpdates()
      })

      // 4. 定时后台轮询（每 15 分钟一次）
      setInterval(() => {
        void checkForAppUpdates()
      }, 15 * 60 * 1000)
    },
    onNeedRefresh() {
      hasUpdateReady.value = true
    },
  })

  updateSwFn = updateSW

  // 新 SW 接管控制权后自动平滑刷新页面
  navigator.serviceWorker?.addEventListener('controllerchange', () => {
    window.location.reload()
  })

  return updateSW
}

/**
 * 手动/自动检查新版本
 * 机制：直接拉取 /version.json 带时间戳参数（彻底绕过 SW 与浏览器磁盘缓存），比对构建版本号
 * 若发现新版本，主动调用 updateSW(true) 或 registration.update() 并执行页面平滑刷新
 */
export async function checkForAppUpdates(options?: { autoReloadOnUpdate?: boolean }): Promise<'updated' | 'up_to_date' | 'offline_or_failed'> {
  const autoReload = options?.autoReloadOnUpdate ?? true
  if (!navigator.onLine) {
    return 'offline_or_failed'
  }

  isCheckingUpdate.value = true
  try {
    const url = `/version.json?_t=${Date.now()}`
    const response = await fetch(url, {
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache',
        Pragma: 'no-cache',
      },
    })

    if (!response.ok) {
      // 若静态文件不存在（如非常规开发环境），兜底走 SW registration.update()
      if (swRegistration) {
        await swRegistration.update()
      }
      return 'up_to_date'
    }

    const data = (await response.json()) as { version?: string }
    const remoteVersion = data?.version
    const localVersion = buildTime()

    if (remoteVersion && remoteVersion !== localVersion) {
      hasUpdateReady.value = true
      // 1. 触发 Service Worker 重新下载与激活
      if (updateSwFn) {
        try {
          await updateSwFn(true)
        } catch {
          // ignore
        }
      } else if (swRegistration) {
        try {
          await swRegistration.update()
        } catch {
          // ignore
        }
      }

      // 2. 若配置了自动刷新，在延迟给 SW 启动更新后直接重载页面
      if (autoReload) {
        setTimeout(() => {
          window.location.reload()
        }, 500)
      }

      return 'updated'
    }

    return 'up_to_date'
  } catch {
    return 'offline_or_failed'
  } finally {
    isCheckingUpdate.value = false
  }
}

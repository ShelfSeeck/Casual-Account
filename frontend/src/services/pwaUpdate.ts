import { registerSW } from 'virtual:pwa-register'
import { ref } from 'vue'

export const isCheckingUpdate = ref(false)
export const hasUpdateReady = ref(false)

let swRegistration: ServiceWorkerRegistration | null = null

export function setSwRegistrationForTest(reg: ServiceWorkerRegistration | null) {
  swRegistration = reg
}

export function initPwaUpdater(): () => Promise<void> {
  const updateSW = registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return
      swRegistration = registration

      // 1. 启动时立即主动触发一次检查
      void registration.update()

      // 2. 从后台切回前台（激活）时检查更新
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          void registration.update()
        }
      })

      // 3. 网络断开后恢复时检查
      window.addEventListener('online', () => {
        void registration.update()
      })

      // 4. 定时后台轮询（每 30 分钟一次）
      setInterval(() => {
        void registration.update()
      }, 30 * 60 * 1000)
    },
    onNeedRefresh() {
      hasUpdateReady.value = true
    },
  })

  // 新 SW 接管控制权后自动平滑刷新页面
  navigator.serviceWorker?.addEventListener('controllerchange', () => {
    window.location.reload()
  })

  return updateSW
}

/**
 * 手动检查新版本（用于设置页按钮调用）
 */
export async function checkForAppUpdates(): Promise<'updated' | 'up_to_date' | 'offline_or_failed'> {
  if (!navigator.onLine) {
    return 'offline_or_failed'
  }
  let reg = swRegistration
  if (!reg) {
    try {
      reg = (await navigator.serviceWorker?.getRegistration()) ?? null
      if (reg) {
        swRegistration = reg
      }
    } catch {
      // ignore
    }
  }
  if (!reg) {
    return 'offline_or_failed'
  }

  isCheckingUpdate.value = true
  try {
    const updatedReg = await reg.update()
    // 如果发现了 waiting 或 installing 的 SW，说明有新版本正在下载/等待
    if (updatedReg?.installing || updatedReg?.waiting || reg.installing || reg.waiting) {
      hasUpdateReady.value = true
      return 'updated'
    }
    return 'up_to_date'
  } catch {
    return 'offline_or_failed'
  } finally {
    isCheckingUpdate.value = false
  }
}

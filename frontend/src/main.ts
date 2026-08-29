import { createApp } from 'vue'
import Vant from 'vant'
import 'vant/lib/index.css'
import { initPwaUpdater } from './services/pwaUpdate'
import { installInstallPromptListener } from './services/installPrompt'
import './styles/design-tokens.css'
import './style.css'
import { initTheme } from './utils/theme'
import { installTouchGuards } from './utils/touchGuards'
import App from './App.vue'

// 主题：与 index.html 引导脚本同步，保证 DOM 状态与持久化偏好一致。
initTheme()

// 移动端/PWA 手势与视口防线：阻止二指捏合缩放、多点触控放大、双击放大误触及原生拖拽
installTouchGuards()

// PWA：注册 Service Worker 并启用启动即查、切前台检查、在线恢复检查与后台轮询
initPwaUpdater()

// 安装引导：启动即捕获 Chromium 的 beforeinstallprompt（Safari 不派发此事件，
// 由 InstallGuideSheet 手动步骤兜底）。SPA 生命周期内常驻，无需清理。
installInstallPromptListener()

// 申请持久化存储（persistent）：降低 IndexedDB 业务数据被浏览器在
// 磁盘空间不足时自动清除的风险。best-effort 兜底，失败不阻塞启动；
// 最终兜底仍是同步到后端（本地库不是唯一一份）。
requestPersistentStorage()

createApp(App).use(Vant).mount('#app')

function requestPersistentStorage(): void {
  if (!navigator.storage?.persist) return
  void navigator.storage.persist().then((granted) => {
    if (granted) return
    // 未授予：仍处 best-effort 档。iOS Safari 基本不会授予，属已知限制（见 AGENTS.md 未定事项）。
  })
}

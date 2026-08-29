<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  canNativeInstall,
  closeInstallGuide,
  isInstallGuideVisible,
  promptNativeInstall,
} from '../../services/installPrompt'

// 遮罩下滑等被动关闭：不写关闭记忆，设置页入口仍可再次打开；
// 只有「下次再说」才记住，避免自动弹出打扰。
const visible = computed({
  get: () => isInstallGuideVisible.value,
  set: (value: boolean) => {
    if (!value) closeInstallGuide()
  },
})

// 以手机浏览器为中心（暂不做电脑端）：三类目标各配一段仿浏览器 UI 的
// 循环演示动画（demo 字段），操作步骤与动画一一对应：
// - ios        Safari 底部工具栏分享按钮 → 分享面板 → 确认卡 → 主屏幕
// - ios_chrome Chrome iOS 顶栏分享按钮 → 分享面板 → 确认卡 → 主屏幕
// - android    ⋮ 更多菜单 → 添加到主屏幕 → 成功提示
type GuideTargetKey = 'safari' | 'ios_chrome' | 'android_chrome'
type GuideDemo = 'ios' | 'ios_chrome' | 'android'

interface GuideTarget {
  key: GuideTargetKey
  label: string
  demo: GuideDemo
  steps: string[]
}

const guideTargets: GuideTarget[] = [
  {
    key: 'safari',
    label: 'iPhone · Safari',
    demo: 'ios',
    steps: [
      '点击浏览器底部工具栏中央的「分享」按钮（方框加向上箭头）',
      '在菜单中找到并点击「添加到主屏幕」',
      '点击右上角「添加」完成',
    ],
  },
  {
    key: 'ios_chrome',
    label: 'iPhone · Chrome 等',
    demo: 'ios_chrome',
    steps: [
      '点击地址栏右侧的「分享」按钮（方框加向上箭头）',
      '在菜单中找到并点击「添加到主屏幕」',
      '点击「添加」完成',
    ],
  },
  {
    key: 'android_chrome',
    label: 'Android · Chrome 等',
    demo: 'android',
    steps: [
      '点击地址栏右侧的「⋮」更多按钮',
      '在菜单中点击「添加到主屏幕」或「安装应用」',
      '在确认弹窗中点击「添加」完成',
    ],
  },
]

const activeTargetKey = ref<GuideTargetKey>('safari')
const activeTarget = computed(
  () => guideTargets.find((target) => target.key === activeTargetKey.value) ?? guideTargets[0],
)

const nativeInstalling = ref(false)

async function handleNativeInstall() {
  if (nativeInstalling.value) return
  nativeInstalling.value = true
  try {
    // 接受后通常伴随安装重载；取消也一并收尾，避免反复打扰
    await promptNativeInstall()
    closeInstallGuide({ remember: true })
  } finally {
    nativeInstalling.value = false
  }
}

function handleLater() {
  closeInstallGuide({ remember: true })
}
</script>

<template>
  <van-popup
    v-model:show="visible"
    position="bottom"
    round
    class="cb-install-popup"
    :duration="0.35"
  >
    <div class="cb-install-sheet" role="dialog" aria-label="安装到主屏幕引导">
      <div class="cb-install-grabber" aria-hidden="true"></div>

      <header class="cb-install-head">
        <h2 class="cb-install-title">安装到主屏幕</h2>
        <p class="cb-install-subtitle">全屏独立窗口打开，离线也能记单查账。</p>
      </header>

      <!-- Chromium 平台：已捕获原生安装事件，直接唤起系统安装对话框 -->
      <button
        v-if="canNativeInstall"
        type="button"
        class="cb-install-primary cb-pressable"
        :disabled="nativeInstalling"
        aria-label="立即安装应用"
        @click="handleNativeInstall"
      >
        {{ nativeInstalling ? '正在打开安装…' : '立即安装' }}
      </button>

      <!-- 其余手机浏览器：手动步骤指引 + 仿界面循环演示 -->
      <template v-else>
        <div class="cb-install-chip-row" role="group" aria-label="选择你的浏览器">
          <button
            v-for="target in guideTargets"
            :key="target.key"
            type="button"
            class="cb-install-chip cb-pressable"
            :class="{ 'cb-install-chip--active': activeTargetKey === target.key }"
            :aria-pressed="activeTargetKey === target.key"
            @click="activeTargetKey = target.key"
          >
            {{ target.label }}
          </button>
        </div>

        <!-- 动作演示（纯装饰循环动画，操作以下方文字步骤为准） -->
        <div class="cb-demo" :class="`cb-demo--${activeTarget.demo}`" aria-hidden="true">
          <div class="cb-demo-stage">
            <!-- 页面内容骨架（衬底） -->
            <div class="cb-demo-content">
              <span class="cb-demo-block cb-demo-block--title"></span>
              <span class="cb-demo-block"></span>
              <span class="cb-demo-block cb-demo-block--short"></span>
            </div>

            <!-- 顶栏（Chrome iOS 分享按钮版 / Android ⋮ 版） -->
            <div v-if="activeTarget.demo !== 'ios'" class="cb-demo-topbar">
              <svg class="cb-demo-lock" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="5" y="11" width="14" height="10" rx="2"></rect>
                <path d="M8 11V7a4 4 0 0 1 8 0v4"></path>
              </svg>
              <span class="cb-demo-url">软记</span>
              <span v-if="activeTarget.demo === 'android'" class="cb-demo-more">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                  <circle cx="12" cy="5" r="1.7"></circle>
                  <circle cx="12" cy="12" r="1.7"></circle>
                  <circle cx="12" cy="19" r="1.7"></circle>
                </svg>
              </span>
              <span v-else class="cb-demo-share cb-demo-share--top">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M8 8H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2h-2"></path>
                  <path d="M12 2v13"></path>
                  <path d="m8 6 4-4 4 4"></path>
                </svg>
              </span>
            </div>

            <!-- Safari 底部工具栏（地址胶囊 + 五键图标排，分享居中） -->
            <div v-if="activeTarget.demo === 'ios'" class="cb-demo-toolbar">
              <div class="cb-demo-urlpill">
                <span class="cb-demo-aa">aA</span>
                <span class="cb-demo-url">软记</span>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M21 12a9 9 0 1 1-2.6-6.3"></path>
                  <polyline points="21 3 21 8 16 8"></polyline>
                </svg>
              </div>
              <div class="cb-demo-icons">
                <span class="cb-demo-ic">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"></path></svg>
                </span>
                <span class="cb-demo-ic cb-demo-ic--dim">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"></path></svg>
                </span>
                <span class="cb-demo-ic cb-demo-share">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M8 8H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2h-2"></path>
                    <path d="M12 2v13"></path>
                    <path d="m8 6 4-4 4 4"></path>
                  </svg>
                </span>
                <span class="cb-demo-ic cb-demo-ic--dim">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path>
                    <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path>
                  </svg>
                </span>
                <span class="cb-demo-ic cb-demo-ic--dim">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="3" y="3" width="7" height="7" rx="1.5"></rect>
                    <rect x="14" y="3" width="7" height="7" rx="1.5"></rect>
                    <rect x="3" y="14" width="7" height="7" rx="1.5"></rect>
                    <rect x="14" y="14" width="7" height="7" rx="1.5"></rect>
                  </svg>
                </span>
              </div>
            </div>

            <!-- 仿 iOS 分享面板（Safari / Chrome iOS 共用时间轴） -->
            <div v-if="activeTarget.demo !== 'android'" class="cb-demo-sheet">
              <div class="cb-demo-grab"></div>
              <div class="cb-demo-row">
                <span class="cb-demo-row-icon">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="3" y="3" width="18" height="18" rx="3"></rect>
                    <circle cx="9" cy="9" r="2"></circle>
                    <path d="m21 15-4-4-8 8"></path>
                  </svg>
                </span>
                <span class="cb-demo-row-text">存储图像</span>
              </div>
              <div class="cb-demo-row cb-demo-row--target">
                <span class="cb-demo-row-icon cb-demo-row-icon--add">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M12 5v14M5 12h14"></path>
                  </svg>
                </span>
                <span class="cb-demo-row-text">添加到主屏幕</span>
              </div>
              <div class="cb-demo-row">
                <span class="cb-demo-row-icon">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="9" y="9" width="12" height="12" rx="2"></rect>
                    <path d="M5 15V5a2 2 0 0 1 2-2h10"></path>
                  </svg>
                </span>
                <span class="cb-demo-row-text">拷贝</span>
              </div>
            </div>

            <!-- 仿「添加到主屏幕」确认卡（iOS 两族共用） -->
            <div v-if="activeTarget.demo !== 'android'" class="cb-demo-confirm">
              <div class="cb-demo-confirm-head">
                <span class="cb-demo-confirm-cancel">取消</span>
                <span class="cb-demo-confirm-title">添加到主屏幕</span>
                <span class="cb-demo-confirm-add">添加</span>
              </div>
              <div class="cb-demo-confirm-body">
                <img class="cb-demo-confirm-icon" src="/pwa-192x192.png" alt="" />
                <div class="cb-demo-confirm-meta">
                  <span class="cb-demo-confirm-name">软记</span>
                  <span class="cb-demo-confirm-url">记账 · 离线可用</span>
                </div>
              </div>
            </div>

            <!-- 仿主屏幕（应用图标弹出收尾） -->
            <div v-if="activeTarget.demo !== 'android'" class="cb-demo-home">
              <div class="cb-demo-grid">
                <span class="cb-demo-app"></span>
                <span class="cb-demo-app"></span>
                <span class="cb-demo-app"></span>
                <span class="cb-demo-app"></span>
                <span class="cb-demo-app"></span>
                <span class="cb-demo-app cb-demo-app--mine">
                  <img src="/pwa-192x192.png" alt="" />
                  <i>记账</i>
                </span>
                <span class="cb-demo-app"></span>
                <span class="cb-demo-app"></span>
              </div>
            </div>

            <!-- 仿 Android ⋮ 下拉菜单 -->
            <div v-if="activeTarget.demo === 'android'" class="cb-demo-menu">
              <div class="cb-demo-mrow">
                <span class="cb-demo-mrow-icon">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="3" y="3" width="18" height="18" rx="3"></rect>
                    <path d="M12 8v8M8 12h8"></path>
                  </svg>
                </span>
                <span class="cb-demo-row-text">新标签页</span>
              </div>
              <div class="cb-demo-mrow">
                <span class="cb-demo-mrow-icon">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <circle cx="12" cy="12" r="9"></circle>
                    <path d="M12 7v5l3 3"></path>
                  </svg>
                </span>
                <span class="cb-demo-row-text">历史记录</span>
              </div>
              <div class="cb-demo-mrow cb-demo-mrow--target">
                <span class="cb-demo-row-icon cb-demo-row-icon--add">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M12 5v14M5 12h14"></path>
                  </svg>
                </span>
                <span class="cb-demo-row-text">添加到主屏幕</span>
              </div>
              <div class="cb-demo-mrow">
                <span class="cb-demo-mrow-icon">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <line x1="4" y1="7" x2="20" y2="7"></line>
                    <circle cx="9" cy="7" r="2.2" fill="currentColor" stroke="none"></circle>
                    <line x1="4" y1="17" x2="20" y2="17"></line>
                    <circle cx="15" cy="17" r="2.2" fill="currentColor" stroke="none"></circle>
                  </svg>
                </span>
                <span class="cb-demo-row-text">设置</span>
              </div>
            </div>

            <!-- 仿 Android 添加成功提示 -->
            <div v-if="activeTarget.demo === 'android'" class="cb-demo-success">
              <img src="/pwa-192x192.png" alt="" />
              <span>已添加到主屏幕</span>
            </div>

            <span class="cb-demo-finger"></span>
          </div>
        </div>

        <ol class="cb-install-steps" aria-label="安装步骤">
          <li v-for="(step, index) in activeTarget.steps" :key="step" class="cb-install-step">
            <span class="cb-install-step-index cb-tabular-nums" aria-hidden="true">{{
              index + 1
            }}</span>
            <span class="cb-install-step-text">{{ step }}</span>
          </li>
        </ol>
      </template>

      <button
        type="button"
        class="cb-install-later cb-pressable"
        aria-label="暂不安装"
        @click="handleLater"
      >
        下次再说
      </button>
    </div>
  </van-popup>
</template>

<style scoped>
/* 底部弹层与主内容同宽居中：left/right 归零 + margin auto，不占用 transform（留给 Vant 弹出动画） */
.cb-install-popup {
  left: 0;
  right: 0;
  max-width: 540px;
  margin: 0 auto;
}

.cb-install-sheet {
  padding: 4px 20px calc(16px + env(safe-area-inset-bottom, 0px));
  background: var(--cb-surface);
  max-height: calc(100vh - 64px);
  overflow-y: auto;
}

.cb-install-grabber {
  width: 36px;
  height: 4px;
  border-radius: var(--cb-radius-full);
  background: var(--cb-hairline);
  margin: 8px auto 12px;
}

.cb-install-head {
  margin-bottom: 16px;
}

.cb-install-title {
  margin: 0 0 4px;
  font-size: 20px;
  font-weight: 700;
  color: var(--cb-text-main);
}

.cb-install-subtitle {
  margin: 0;
  font-size: 14px;
  line-height: 1.5;
  color: var(--cb-text-sub);
}

.cb-install-primary {
  width: 100%;
  height: 48px;
  border: none;
  border-radius: var(--cb-radius-full);
  background: var(--cb-accent);
  color: var(--cb-text-inverse);
  font-size: 16px;
  font-weight: 700;
  cursor: pointer;
  transition: background-color var(--md-sys-motion-duration-short) var(--md-sys-motion-easing-standard);
}

.cb-install-primary:disabled {
  opacity: 0.6;
}

.cb-install-chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 14px;
}

.cb-install-chip {
  min-height: 36px;
  padding: 0 14px;
  border: 1px solid var(--cb-border);
  border-radius: var(--cb-radius-full);
  background: var(--cb-surface-subtle);
  color: var(--cb-text-sub);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition:
    background-color var(--md-sys-motion-duration-short) var(--md-sys-motion-easing-standard),
    color var(--md-sys-motion-duration-short) var(--md-sys-motion-easing-standard);
}

.cb-install-chip--active {
  border-color: var(--cb-accent);
  background: var(--cb-accent-subtle);
  color: var(--cb-accent-text);
  font-weight: 700;
}

.cb-install-steps {
  margin: 0;
  padding: 16px;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 12px;
  border-radius: var(--cb-radius-md);
  background: var(--cb-surface-subtle);
}

.cb-install-step {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.cb-install-step-index {
  flex-shrink: 0;
  width: 24px;
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--cb-radius-full);
  background: var(--cb-accent);
  color: var(--cb-text-inverse);
  font-size: 13px;
  font-weight: 700;
}

.cb-install-step-text {
  font-size: 14px;
  line-height: 24px;
  color: var(--cb-text-main);
}

.cb-install-later {
  width: 100%;
  height: 44px;
  margin-top: 8px;
  border: none;
  border-radius: var(--cb-radius-full);
  background: transparent;
  color: var(--cb-text-muted);
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color var(--md-sys-motion-duration-short) var(--md-sys-motion-easing-standard);
}

.cb-install-later:hover {
  background: var(--cb-surface-active);
}

/* ==================== 动作演示（仿浏览器 UI 的循环动画） ====================
   舞台模拟手机浏览器窗口。mock 元素恒用浅色（不随应用深浅主题翻转），
   与真实 iOS / Android 系统界面一致。所有动画同一时间轴（ios 族 9s、
   android 7s），手指用 left/top 定位（translate 居中），各元素的关键帧
   百分比互相对齐：高亮 → 手指点按 → 面板弹出 → 目标行点按 → 确认 →
   主屏幕图标弹出 → 复位循环。 */

.cb-demo {
  margin-bottom: 14px;
}

.cb-demo-stage {
  position: relative;
  overflow: hidden;
  border-radius: 16px;
  border: 1px solid rgba(0, 0, 0, 0.08);
  background: #f2f2f7;
}

.cb-demo--ios .cb-demo-stage,
.cb-demo--ios-chrome .cb-demo-stage {
  height: 264px;
}

.cb-demo--android .cb-demo-stage {
  height: 196px;
}

/* —— 页面内容骨架（衬底） —— */

.cb-demo-content {
  position: absolute;
  left: 14px;
  right: 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.cb-demo--ios .cb-demo-content {
  top: 14px;
}

.cb-demo--ios-chrome .cb-demo-content,
.cb-demo--android .cb-demo-content {
  top: 62px;
}

.cb-demo-block {
  height: 12px;
  border-radius: 6px;
  background: #e2e2e8;
}

.cb-demo-block--title {
  height: 16px;
  width: 45%;
}

.cb-demo-block--short {
  width: 68%;
}

/* —— 顶栏（Chrome iOS / Android） —— */

.cb-demo-topbar {
  position: absolute;
  top: 10px;
  left: 10px;
  right: 10px;
  height: 40px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 8px 0 12px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.96);
  box-shadow: 0 3px 12px rgba(0, 0, 0, 0.18);
}

.cb-demo-lock {
  color: #6b6b70;
  flex-shrink: 0;
}

.cb-demo-url {
  flex: 1;
  font-size: 13px;
  font-weight: 600;
  color: #1c1c1e;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cb-demo-share,
.cb-demo-more {
  width: 30px;
  height: 30px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 9px;
  color: #4a4a4f;
  flex-shrink: 0;
}

/* —— Safari 底部工具栏 —— */

.cb-demo-toolbar {
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: 10px;
  padding: 6px 8px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.96);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.22);
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.cb-demo-urlpill {
  height: 30px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 10px;
  border-radius: 15px;
  background: #f0f0f4;
  color: #1c1c1e;
}

.cb-demo-aa {
  font-size: 11px;
  font-weight: 600;
  color: #6b6b70;
}

.cb-demo-urlpill .cb-demo-url {
  flex: none;
}

.cb-demo-urlpill svg {
  color: #6b6b70;
}

.cb-demo-icons {
  height: 38px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 6px;
}

.cb-demo-ic {
  width: 34px;
  height: 30px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #3a3a3f;
}

.cb-demo-ic--dim {
  color: #c7c7cc;
}

.cb-demo-toolbar .cb-demo-share {
  width: 34px;
  height: 30px;
  border-radius: 8px;
  color: var(--cb-accent);
  animation: cb-demo-share-hl 9s infinite;
}

.cb-demo-share--top {
  animation: cb-demo-share-top-hl 9s infinite;
}

.cb-demo-more {
  animation: cb-demo-more-hl 7s infinite;
}

/* —— 分享面板 / 菜单通用行 —— */

.cb-demo-sheet {
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: 96px;
  padding: 5px;
  border-radius: 14px;
  background: #ebebF2;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3);
  display: flex;
  flex-direction: column;
  gap: 3px;
  transform: translateY(115%);
  opacity: 0;
  z-index: 3;
}

.cb-demo--ios .cb-demo-sheet,
.cb-demo--ios-chrome .cb-demo-sheet {
  animation: cb-demo-sheet-in 9s infinite;
}

.cb-demo-grab {
  width: 34px;
  height: 4px;
  border-radius: 2px;
  background: #c7c7cc;
  margin: 4px auto 5px;
}

.cb-demo-row {
  height: 36px;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 8px;
  border-radius: 10px;
  background: #ffffff;
}

.cb-demo-row--target {
  animation: cb-demo-row-hl 9s infinite;
}

.cb-demo-row-icon,
.cb-demo-mrow-icon {
  width: 26px;
  height: 26px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 7px;
  background: #e5e5ea;
  color: #6b6b70;
  flex-shrink: 0;
}

.cb-demo-row-icon--add {
  background: var(--cb-accent);
  color: #ffffff;
}

.cb-demo-row-text {
  font-size: 13px;
  font-weight: 500;
  color: #1c1c1e;
}

/* —— 「添加到主屏幕」确认卡 —— */

.cb-demo-confirm {
  position: absolute;
  top: 36px;
  left: 12%;
  right: 12%;
  border-radius: 14px;
  background: #f5f5f7;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35);
  overflow: hidden;
  opacity: 0;
  transform: translateY(8px) scale(0.97);
  z-index: 4;
  animation: cb-demo-confirm-in 9s infinite;
}

.cb-demo-confirm-head {
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 12px;
  background: #ffffff;
  border-bottom: 1px solid #e8e8ed;
}

.cb-demo-confirm-cancel {
  font-size: 12px;
  color: #6b6b70;
}

.cb-demo-confirm-title {
  font-size: 12px;
  font-weight: 600;
  color: #1c1c1e;
}

.cb-demo-confirm-add {
  min-width: 34px;
  height: 22px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 8px;
  border-radius: 11px;
  background: var(--cb-accent);
  color: #ffffff;
  font-size: 12px;
  font-weight: 600;
  animation: cb-demo-add-hl 9s infinite;
}

.cb-demo-confirm-body {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
}

.cb-demo-confirm-icon {
  width: 38px;
  height: 38px;
  border-radius: 9px;
  display: block;
}

.cb-demo-confirm-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.cb-demo-confirm-name {
  font-size: 13px;
  font-weight: 600;
  color: #1c1c1e;
}

.cb-demo-confirm-url {
  font-size: 11px;
  color: #8e8e93;
}

/* —— 主屏幕 —— */

.cb-demo-home {
  position: absolute;
  inset: 0;
  background: linear-gradient(160deg, #9dbef5 0%, #dfe9fb 60%, #f2f0ec 100%);
  opacity: 0;
  z-index: 5;
  animation: cb-demo-home-in 9s infinite;
}

.cb-demo-grid {
  position: absolute;
  top: 22px;
  left: 18px;
  right: 18px;
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px 10px;
}

.cb-demo-app {
  width: 44px;
  height: 44px;
  justify-self: center;
  border-radius: 11px;
  background: rgba(255, 255, 255, 0.55);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.6);
}

.cb-demo-app--mine {
  position: relative;
  background: transparent;
  box-shadow: none;
  transform: scale(0);
  animation: cb-demo-mine-pop 9s infinite;
}

.cb-demo-app--mine img {
  width: 44px;
  height: 44px;
  border-radius: 11px;
  display: block;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.25);
}

.cb-demo-app--mine i {
  position: absolute;
  top: 48px;
  left: 50%;
  transform: translateX(-50%);
  font-style: normal;
  font-size: 10px;
  font-weight: 600;
  color: #ffffff;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
  white-space: nowrap;
}

/* —— Android ⋮ 菜单 —— */

.cb-demo-menu {
  position: absolute;
  top: 56px;
  right: 10px;
  width: 62%;
  padding: 6px;
  border-radius: 12px;
  background: #ffffff;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);
  display: flex;
  flex-direction: column;
  gap: 2px;
  opacity: 0;
  transform: scale(0.96) translateY(-4px);
  transform-origin: top right;
  z-index: 3;
  animation: cb-demo-menu-in 7s infinite;
}

.cb-demo-mrow {
  height: 28px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 8px;
  border-radius: 8px;
}

.cb-demo-mrow--target {
  animation: cb-demo-mrow-hl 7s infinite;
}

.cb-demo-mrow .cb-demo-row-text {
  font-size: 12px;
}

.cb-demo-success {
  position: absolute;
  bottom: 20px;
  left: 50%;
  display: flex;
  align-items: center;
  gap: 7px;
  height: 32px;
  padding: 0 14px 0 8px;
  border-radius: 16px;
  background: rgba(48, 209, 88, 0.14);
  border: 1px solid rgba(48, 209, 88, 0.5);
  transform: translateX(-50%) translateY(6px);
  opacity: 0;
  z-index: 4;
  animation: cb-demo-success-in 7s infinite;
}

.cb-demo-success img {
  width: 20px;
  height: 20px;
  border-radius: 5px;
  display: block;
}

.cb-demo-success span {
  font-size: 12px;
  font-weight: 600;
  color: #1d9a4a;
}

/* —— 手指（left/top 定位圆点 + 点击波纹） —— */

.cb-demo-finger {
  position: absolute;
  left: 50%;
  top: 87%;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.92);
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.4);
  transform: translate(-50%, -50%) scale(1);
  opacity: 0;
  z-index: 6;
}

.cb-demo--ios .cb-demo-finger {
  animation: cb-demo-finger-ios 9s infinite;
}

.cb-demo--ios-chrome .cb-demo-finger {
  animation: cb-demo-finger-iosch 9s infinite;
}

.cb-demo--android .cb-demo-finger {
  animation: cb-demo-finger-and 7s infinite;
}

.cb-demo-finger::after {
  content: '';
  position: absolute;
  inset: -5px;
  border-radius: 50%;
  border: 2px solid rgba(37, 99, 235, 0.75);
  transform: scale(0.5);
  opacity: 0;
}

.cb-demo--ios .cb-demo-finger::after {
  animation: cb-demo-ripple-ios 9s infinite;
}

.cb-demo--ios-chrome .cb-demo-finger::after {
  animation: cb-demo-ripple-iosch 9s infinite;
}

.cb-demo--android .cb-demo-finger::after {
  animation: cb-demo-ripple-and 7s infinite;
}

/* —— iOS 族时间轴（9s，Safari 与 Chrome iOS 仅手指起点不同） ——
   0-10% 点分享；10-16% 面板弹出、手指移向目标行；17-20% 点目标行；
   24-32% 面板收起、确认卡滑入；30-39% 手指点「添加」；42-50% 主屏幕
   淡入、图标弹出；90-97% 复位。 */

@keyframes cb-demo-finger-ios {
  0% {
    left: 50%;
    top: 87%;
    opacity: 0;
    transform: translate(-50%, -50%) scale(1);
  }
  3% {
    opacity: 1;
  }
  5% {
    transform: translate(-50%, -50%) scale(0.82);
  }
  8% {
    transform: translate(-50%, -50%) scale(1);
  }
  11% {
    left: 50%;
    top: 87%;
  }
  16% {
    left: 30%;
    top: 41%;
  }
  17% {
    transform: translate(-50%, -50%) scale(0.82);
  }
  20% {
    transform: translate(-50%, -50%) scale(1);
  }
  30% {
    left: 30%;
    top: 41%;
  }
  35% {
    left: 79%;
    top: 20%;
  }
  36% {
    transform: translate(-50%, -50%) scale(0.82);
  }
  39% {
    transform: translate(-50%, -50%) scale(1);
  }
  41% {
    opacity: 1;
  }
  45%,
  96% {
    opacity: 0;
  }
  100% {
    left: 50%;
    top: 87%;
    opacity: 0;
  }
}

@keyframes cb-demo-finger-iosch {
  0% {
    left: 91%;
    top: 11%;
    opacity: 0;
    transform: translate(-50%, -50%) scale(1);
  }
  3% {
    opacity: 1;
  }
  5% {
    transform: translate(-50%, -50%) scale(0.82);
  }
  8% {
    transform: translate(-50%, -50%) scale(1);
  }
  11% {
    left: 91%;
    top: 11%;
  }
  16% {
    left: 30%;
    top: 41%;
  }
  17% {
    transform: translate(-50%, -50%) scale(0.82);
  }
  20% {
    transform: translate(-50%, -50%) scale(1);
  }
  30% {
    left: 30%;
    top: 41%;
  }
  35% {
    left: 79%;
    top: 20%;
  }
  36% {
    transform: translate(-50%, -50%) scale(0.82);
  }
  39% {
    transform: translate(-50%, -50%) scale(1);
  }
  41% {
    opacity: 1;
  }
  45%,
  96% {
    opacity: 0;
  }
  100% {
    left: 91%;
    top: 11%;
    opacity: 0;
  }
}

@keyframes cb-demo-ripple-ios {
  0%,
  4% {
    transform: scale(0.5);
    opacity: 0;
  }
  6% {
    transform: scale(1.1);
    opacity: 0.9;
  }
  10% {
    transform: scale(2);
    opacity: 0;
  }
  17% {
    transform: scale(0.5);
    opacity: 0;
  }
  19% {
    transform: scale(1.1);
    opacity: 0.9;
  }
  23% {
    transform: scale(2);
    opacity: 0;
  }
  36% {
    transform: scale(0.5);
    opacity: 0;
  }
  38% {
    transform: scale(1.1);
    opacity: 0.9;
  }
  42%,
  100% {
    transform: scale(2);
    opacity: 0;
  }
}

@keyframes cb-demo-ripple-iosch {
  0%,
  4% {
    transform: scale(0.5);
    opacity: 0;
  }
  6% {
    transform: scale(1.1);
    opacity: 0.9;
  }
  10% {
    transform: scale(2);
    opacity: 0;
  }
  17% {
    transform: scale(0.5);
    opacity: 0;
  }
  19% {
    transform: scale(1.1);
    opacity: 0.9;
  }
  23% {
    transform: scale(2);
    opacity: 0;
  }
  36% {
    transform: scale(0.5);
    opacity: 0;
  }
  38% {
    transform: scale(1.1);
    opacity: 0.9;
  }
  42%,
  100% {
    transform: scale(2);
    opacity: 0;
  }
}

@keyframes cb-demo-share-hl {
  0%,
  3% {
    box-shadow: 0 0 0 0 rgba(37, 99, 235, 0);
  }
  6%,
  12% {
    box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.45);
  }
  16%,
  100% {
    box-shadow: 0 0 0 0 rgba(37, 99, 235, 0);
  }
}

@keyframes cb-demo-share-top-hl {
  0%,
  3% {
    box-shadow: 0 0 0 0 rgba(37, 99, 235, 0);
  }
  6%,
  12% {
    box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.45);
  }
  16%,
  100% {
    box-shadow: 0 0 0 0 rgba(37, 99, 235, 0);
  }
}

@keyframes cb-demo-sheet-in {
  0%,
  10% {
    transform: translateY(115%);
    opacity: 0;
  }
  13% {
    opacity: 1;
  }
  16%,
  24% {
    transform: translateY(0);
    opacity: 1;
  }
  30%,
  100% {
    transform: translateY(60%);
    opacity: 0;
  }
}

@keyframes cb-demo-row-hl {
  0%,
  14% {
    background-color: #ffffff;
    box-shadow: 0 0 0 0 rgba(37, 99, 235, 0);
  }
  17%,
  40% {
    background-color: rgba(37, 99, 235, 0.12);
    box-shadow: inset 0 0 0 2px rgba(37, 99, 235, 0.65);
  }
  45%,
  100% {
    background-color: #ffffff;
    box-shadow: 0 0 0 0 rgba(37, 99, 235, 0);
  }
}

@keyframes cb-demo-confirm-in {
  0%,
  24% {
    opacity: 0;
    transform: translateY(8px) scale(0.97);
  }
  32%,
  42% {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
  48%,
  100% {
    opacity: 0;
    transform: translateY(6px) scale(0.98);
  }
}

@keyframes cb-demo-add-hl {
  0%,
  28% {
    box-shadow: 0 0 0 0 rgba(37, 99, 235, 0);
  }
  31%,
  42% {
    box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.5);
  }
  46%,
  100% {
    box-shadow: 0 0 0 0 rgba(37, 99, 235, 0);
  }
}

@keyframes cb-demo-home-in {
  0%,
  42% {
    opacity: 0;
  }
  50%,
  90% {
    opacity: 1;
  }
  97%,
  100% {
    opacity: 0;
  }
}

@keyframes cb-demo-mine-pop {
  0%,
  44% {
    transform: scale(0);
  }
  52% {
    transform: scale(1.18);
  }
  56%,
  90% {
    transform: scale(1);
  }
  97%,
  100% {
    transform: scale(0);
  }
}

/* —— Android 时间轴（7s）——
   0-8% 点 ⋮；10-15% 菜单弹出、手指移向目标行；17-20% 点目标行；
   30-38% 菜单收起、成功提示淡入；88-94% 复位。 */

@keyframes cb-demo-finger-and {
  0% {
    left: 91%;
    top: 15%;
    opacity: 0;
    transform: translate(-50%, -50%) scale(1);
  }
  3% {
    opacity: 1;
  }
  5% {
    transform: translate(-50%, -50%) scale(0.82);
  }
  8% {
    transform: translate(-50%, -50%) scale(1);
  }
  10% {
    left: 91%;
    top: 15%;
  }
  15% {
    left: 52%;
    top: 68%;
  }
  17% {
    transform: translate(-50%, -50%) scale(0.82);
  }
  20% {
    transform: translate(-50%, -50%) scale(1);
  }
  26% {
    opacity: 1;
  }
  31%,
  96% {
    opacity: 0;
  }
  100% {
    left: 91%;
    top: 15%;
    opacity: 0;
  }
}

@keyframes cb-demo-ripple-and {
  0%,
  3% {
    transform: scale(0.5);
    opacity: 0;
  }
  5% {
    transform: scale(1.1);
    opacity: 0.9;
  }
  9% {
    transform: scale(2);
    opacity: 0;
  }
  17% {
    transform: scale(0.5);
    opacity: 0;
  }
  19% {
    transform: scale(1.1);
    opacity: 0.9;
  }
  23%,
  100% {
    transform: scale(2);
    opacity: 0;
  }
}

@keyframes cb-demo-more-hl {
  0%,
  2% {
    box-shadow: 0 0 0 0 rgba(37, 99, 235, 0);
  }
  5%,
  11% {
    box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.45);
  }
  15%,
  100% {
    box-shadow: 0 0 0 0 rgba(37, 99, 235, 0);
  }
}

@keyframes cb-demo-menu-in {
  0%,
  10% {
    opacity: 0;
    transform: scale(0.96) translateY(-4px);
  }
  15%,
  30% {
    opacity: 1;
    transform: scale(1) translateY(0);
  }
  36%,
  100% {
    opacity: 0;
    transform: scale(0.96) translateY(-4px);
  }
}

@keyframes cb-demo-mrow-hl {
  0%,
  13% {
    background-color: transparent;
    box-shadow: 0 0 0 0 rgba(37, 99, 235, 0);
  }
  16%,
  32% {
    background-color: rgba(37, 99, 235, 0.12);
    box-shadow: inset 0 0 0 2px rgba(37, 99, 235, 0.65);
  }
  37%,
  100% {
    background-color: transparent;
    box-shadow: 0 0 0 0 rgba(37, 99, 235, 0);
  }
}

@keyframes cb-demo-success-in {
  0%,
  32% {
    opacity: 0;
    transform: translateX(-50%) translateY(6px);
  }
  38%,
  86% {
    opacity: 1;
    transform: translateX(-50%) translateY(0);
  }
  94%,
  100% {
    opacity: 0;
    transform: translateX(-50%) translateY(6px);
  }
}

/* 减少动态效果：停掉循环动画，直接呈现各演示的中间态（面板/菜单打开、目标行高亮） */
@media (prefers-reduced-motion: reduce) {
  .cb-demo-finger,
  .cb-demo-finger::after {
    animation: none;
    opacity: 0;
  }
  .cb-demo-share,
  .cb-demo-share--top,
  .cb-demo-more,
  .cb-demo-confirm-add {
    animation: none;
  }
  .cb-demo-sheet {
    animation: none;
    transform: none;
    opacity: 1;
  }
  .cb-demo-row--target {
    animation: none;
    background-color: rgba(37, 99, 235, 0.12);
    box-shadow: inset 0 0 0 2px rgba(37, 99, 235, 0.65);
  }
  .cb-demo-confirm,
  .cb-demo-home,
  .cb-demo-app--mine {
    animation: none;
    opacity: 0;
    transform: translateY(8px) scale(0.97);
  }
  .cb-demo-app--mine {
    transform: scale(0);
  }
  .cb-demo-menu {
    animation: none;
    opacity: 1;
    transform: none;
  }
  .cb-demo-mrow--target {
    animation: none;
    background-color: rgba(37, 99, 235, 0.12);
    box-shadow: inset 0 0 0 2px rgba(37, 99, 235, 0.65);
  }
  .cb-demo-success {
    animation: none;
    opacity: 1;
    transform: translateX(-50%) translateY(0);
  }
}
</style>

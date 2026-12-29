<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { NAV } from './router/index.js'
import { useAppStore } from './stores/app.js'
import { api, theme, toggleTheme, fmtTime, fmtNum, toast, VERSION } from './lib/core.js'
import ToastHost from './components/ToastHost.vue'
import ModalHost from './components/ModalHost.vue'
import { currentUser, isAdmin, logout } from './lib/auth.js'

const route = useRoute()
const store = isAdmin ? useAppStore() : null
async function signOut() {
  try { await logout() } catch { toast('退出失败，请检查网络并重试', 'bad') }
}

const clock = ref(fmtTime())
const isDark = computed(() => theme.value === 'dark')
const running = computed(() => store.runtime.running && !store.runtime.paused)
const runState = computed(function () {
  if (running.value) return 'running'
  if (store.runtime.running && store.runtime.paused) return 'paused'
  return 'stopped'
})
const powerBusy = ref(false)
const exportingRecords = ref(false)
const powerAction = ref('')
const powerLabel = computed(function () {
  if (powerBusy.value) return powerAction.value === 'stop' ? '停止中…' : '启动中…'
  return running.value ? '■ 一键停止' : '▶ 一键启动'
})
const needWarm = computed(function () {
  const lanes = Array.isArray(store.runtime.raceLanes) ? store.runtime.raceLanes : []
  const ready = Number(store.runtime.slots) || 0
  const target = Math.max(1, Number(store.config && store.config.race && store.config.race.pool_size) || 1)
  return !store.warmRunning && (!lanes.length || ready < target)
})
function raceWarmPayload() {
  const race = store.config && store.config.race ? JSON.parse(JSON.stringify(store.config.race)) : {}
  const op = (store.config && store.config.order_proxy) || {}
  return {
    race: race,
    order_proxy: { enabled: op.enabled !== false, api: op.api || '' }
  }
}
async function togglePower() {
  if (powerBusy.value) return
  const stopping = running.value
  powerAction.value = stopping ? 'stop' : 'start'
  powerBusy.value = true
  try {
    if (stopping) {
      const r = await store.runAction('stop_monitor')
      store.afterAction(r)
      await store.tick()
      return
    }
    // 对齐 GUI toggle_monitor：启动监控前先把当前页面配置保存到服务器
    await store.saveConfig()
    const start = await store.runAction('start_monitor')
    store.afterAction(start)
    if (!start || start.ok === false) {
      await store.tick()
      return
    }
    if (needWarm.value) {
      const warm = await store.runAction('warm_pool', raceWarmPayload())
      store.afterAction(warm)
    }
    await store.tick()
  } finally {
    powerBusy.value = false
  }
}

const current = computed(() => {
  for (let i = 0; i < NAV.length; i++) if (NAV[i].name === route.name) return NAV[i]
  return NAV[0]
})

function onToggleTheme() {
  const t = toggleTheme()
  toast('已切换为' + (t === 'dark' ? '深色' : '浅色') + '主题', 'ok', 1600)
}

async function exportRecords() {
  if (exportingRecords.value) return
  if (!api.online) {
    toast('后端未连接，无法导出记录', 'warn')
    return
  }
  exportingRecords.value = true
  try {
    const r = await fetch('/api/records/export?days=1', { cache: 'no-store' })
    if (!r.ok) {
      let msg = 'HTTP ' + r.status
      try {
        const j = await r.json()
        if (j && (j.detail || j.msg)) msg = String(j.detail || j.msg)
      } catch (e) { /* keep status */ }
      throw new Error(msg)
    }
    const blob = await r.blob()
    const d = new Date()
    const p = function (n) { return String(n).padStart(2, '0') }
    const stamp = '' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' +
      p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds())
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = '抢号记录-' + stamp + '.xlsx'
    document.body.appendChild(a)
    a.click()
    setTimeout(function () {
      URL.revokeObjectURL(url)
      a.remove()
    }, 500)
    toast('记录已导出', 'ok')
  } catch (e) {
    toast('导出记录失败：' + String((e && e.message) || e), 'bad', 3500)
  } finally {
    exportingRecords.value = false
  }
}

let tickTimer = null
let clockTimer = null
onMounted(function () {
  if (!isAdmin) return
  tickTimer = setInterval(function () { store.tick() }, 2000)
  clockTimer = setInterval(function () { clock.value = fmtTime() }, 1000)
})
onBeforeUnmount(function () {
  clearInterval(tickTimer)
  clearInterval(clockTimer)
})

// 换页回到内容区顶部（滚动容器是 .content，不是 window）
watch(
  function () { return route.fullPath },
  function () {
    const sc = document.querySelector('.content')
    if (sc) sc.scrollTop = 0
    window.scrollTo(0, 0)
  }
)
</script>

<template>
  <router-view v-if="!currentUser" />
  <div v-else class="app" :class="{ reader: !isAdmin }">
    <aside v-if="isAdmin" class="sidebar">
      <div class="brand">
        <div class="brand-logo">蟹</div>
        <div>
          <div class="brand-name">px_catch_account</div>
          <div class="brand-sub">Admin Console</div>
        </div>
      </div>
      <nav class="nav">
        <router-link
          v-for="r in NAV"
          :key="r.name"
          :to="r.path"
          class="nav-item"
          :class="{ active: route.name === r.name, 'nav-bottom': r.meta.bottom }"
        >
          <span class="ico">{{ r.meta.icon }}</span>
          <span class="lbl">{{ r.meta.label }}</span>
          <span v-if="r.name === 'overview'" class="dot"></span>
        </router-link>
      </nav>
      <div class="sidebar-foot">
        <div class="row" style="margin-bottom: 6px">
          <span>px_catch · 管理台</span><span class="v">v{{ VERSION }}</span>
        </div>
        <div class="row"><span>轮询</span><span class="v">{{ fmtNum(store.runtime.rounds) }}</span></div>
        <div class="row"><span>命中</span><span class="v">{{ fmtNum(store.runtime.hits) }}</span></div>
        <div class="row"><span>已支付</span><span class="v">{{ fmtNum(store.runtime.paid) }}</span></div>
      </div>
    </aside>

    <div class="main">
      <header class="topbar">
        <h1>{{ current?.meta.label }}</h1>
        <span class="crumb">{{ current?.meta.desc }}</span>
        <div class="spacer"></div>
        <template v-if="isAdmin">
          <button
            class="btn ghost sm"
            :disabled="exportingRecords || !api.online"
            title="导出命中记录与完整爬取表格（Excel）"
            @click="exportRecords"
          >{{ exportingRecords ? '导出中…' : '导出记录' }}</button>
          <button
            class="btn sm"
            :class="running ? 'danger' : 'primary'"
            :disabled="powerBusy"
            title="启动：启动监控并按需预热赛马池；停止：停止监控并暂停赛马池续期"
            @click="togglePower"
          >{{ powerLabel }}</button>
          <span class="pill" :class="runState === 'running' ? 'ok live' : runState === 'paused' ? 'warn' : 'bad'">
            <span class="led"></span>{{ runState === 'running' ? '运行中' : runState === 'paused' ? '已暂停' : '已停止' }}
          </span>
          <span class="pill" :class="api.online ? 'acc' : ''">{{ api.online ? '后端已连接' : '离线演示' }}</span>
        </template>
        <span class="pill identity" :title="currentUser.username">{{ currentUser.username }} · {{ isAdmin ? '管理员' : '普通用户' }}</span>
        <button class="btn ghost sm" title="切换主题（浅色 / 深色）" @click="onToggleTheme">
          {{ isDark ? '☀️ 浅色' : '🌙 深色' }}
        </button>
        <span v-if="isAdmin" class="pill"><b>{{ clock }}</b></span>
        <button class="btn ghost sm" @click="signOut">退出登录</button>
      </header>

      <div class="content">
        <div class="content-inner">
          <router-view v-slot="{ Component }">
            <component :is="Component" :key="route.name" />
          </router-view>
        </div>
      </div>
    </div>
  </div>

  <ToastHost />
  <ModalHost />
</template>

<style scoped>
.app.reader { grid-template-columns: minmax(0, 1fr); grid-template-rows: 1fr; }
.topbar { height: auto; min-height: 54px; flex-wrap: wrap; padding-block: 8px; }
.identity { max-width: 190px; overflow: hidden; }
</style>

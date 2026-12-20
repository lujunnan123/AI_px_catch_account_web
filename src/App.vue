<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { NAV } from './router/index.js'
import { useAppStore } from './stores/app.js'
import { api, theme, toggleTheme, fmtTime, fmtNum, toast, VERSION } from './lib/core.js'
import ToastHost from './components/ToastHost.vue'
import ModalHost from './components/ModalHost.vue'

const route = useRoute()
const store = useAppStore()

const clock = ref(fmtTime())
const isDark = computed(() => theme.value === 'dark')
const running = computed(() => store.runtime.running && !store.runtime.paused)

const current = computed(() => {
  for (let i = 0; i < NAV.length; i++) if (NAV[i].name === route.name) return NAV[i]
  return NAV[0]
})

function onToggleTheme() {
  const t = toggleTheme()
  toast('已切换为' + (t === 'dark' ? '深色' : '浅色') + '主题', 'ok', 1600)
}

let tickTimer = null
let clockTimer = null
onMounted(function () {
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
  <div class="app">
    <aside class="sidebar">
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
        <span class="pill" :class="running ? 'ok live' : store.runtime.paused ? 'warn' : 'bad'">
          <span class="led"></span>{{ running ? '运行中' : store.runtime.paused ? '已暂停' : '已停止' }}
        </span>
        <span class="pill" :class="api.online ? 'acc' : ''">{{ api.online ? '后端已连接' : '离线演示' }}</span>
        <span class="pill">管理员</span>
        <button class="btn ghost sm" title="切换主题（浅色 / 深色）" @click="onToggleTheme">
          {{ isDark ? '☀️ 浅色' : '🌙 深色' }}
        </button>
        <span class="pill"><b>{{ clock }}</b></span>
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

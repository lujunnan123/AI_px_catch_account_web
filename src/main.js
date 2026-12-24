import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router/index.js'
import './style.css'
import { applyTheme, getTheme, apiBaseSet, probe } from './lib/core.js'
import { useAppStore } from './stores/app.js'

const app = createApp(App)
const pinia = createPinia()
app.use(pinia)
app.use(router)

// 启动前准备：后端基址 / 主题
try {
  const b = localStorage.getItem('pxb_api_base')
  if (b) apiBaseSet(b)
} catch (e) {
  /* ignore */
}
applyTheme(getTheme())

// 任何状态变化（含 v-model 直接改动）都触发节流持久化
const store = useAppStore(pinia)
store.$subscribe(
  function () {
    store.persist()
  },
  { deep: true }
)

app.mount('#app')

// 探测真实后端（失败自动降级离线 Mock）；连上后同步配置与运行日志
probe().then(function (ok) {
  if (ok) {
    store.loadConfig()
    store.syncLogs()
  }
})

import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router/index.js'
import './style.css'
import { applyTheme, getTheme, probe } from './lib/core.js'
import { isAdmin, restoreSession } from './lib/auth.js'
import { useAppStore } from './stores/app.js'

async function start() {
  applyTheme(getTheme())
  await restoreSession()
  const app = createApp(App)
  app.use(createPinia())
  app.use(router)
  await router.isReady()
  app.mount('#app')

  // 只在管理员会话内加载配置、日志及本地工作台状态。
  if (!isAdmin) return
  const store = useAppStore()
  store.$subscribe(() => store.persist(), { deep: true })
  if (await probe()) {
    store.loadConfig()
    store.syncLogs()
  }
}
start()

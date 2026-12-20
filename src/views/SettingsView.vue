<script setup>
import { ref } from 'vue'
import { useAppStore } from '../stores/app.js'
import { api, apiBaseGet, apiBaseSet, probe, resetStore, setTheme, getTheme, download, toast, confirmDialog } from '../lib/core.js'
import { defaultConfig } from '../lib/mock.js'
import PageHead from '../components/PageHead.vue'
import FormField from '../components/FormField.vue'

const store = useAppStore()
const apibase = ref(apiBaseGet())
const fileInput = ref(null)
const curTheme = ref(getTheme())

async function probeApi() {
  const ok = await probe()
  if (ok) await store.loadConfig()
  toast(ok ? '已连接后端' : '未发现后端，继续离线演示', ok ? 'ok' : 'warn')
}
async function saveApiBase() {
  const v = String(apibase.value || '').trim()
  apiBaseSet(v)
  try {
    localStorage.setItem('pxb_api_base', v)
  } catch (e) {
    /* ignore */
  }
  const ok = await probe()
  if (ok) await store.loadConfig()
  toast('接口基址已保存', 'ok')
}
function exportConfig() {
  download('pxb_config_' + Date.now() + '.json', JSON.stringify(store.config, null, 2), 'application/json')
  toast('配置已导出', 'ok')
}
function pickImportConfig() {
  if (fileInput.value) {
    fileInput.value.value = ''
    fileInput.value.click()
  }
}
function onImportConfig(e) {
  const f = e.target.files && e.target.files[0]
  if (!f) return
  const rd = new FileReader()
  rd.onload = function () {
    try {
      const j = JSON.parse(rd.result)
      store.config = Object.assign(defaultConfig(), j)
      store.persist()
      toast('配置已导入', 'ok')
    } catch (err) {
      toast('配置解析失败：' + (err.message || err), 'bad')
    }
  }
  rd.readAsText(f, 'utf-8')
}
async function resetAll() {
  const ok = await confirmDialog('重置本地数据', '会清空面板保存在浏览器里的所有状态，并回到种子演示数据。', true)
  if (!ok) return
  resetStore()
  location.reload()
}
function setAppTheme(t) {
  setTheme(t)
  curTheme.value = t
  toast('已切换为' + (t === 'dark' ? '深色' : '浅色') + '主题', 'ok', 1600)
}
</script>

<template>
  <div>
    <PageHead title="设置" desc="服务 / 数据目录 / 配置导入导出" />

    <div class="grid cols-2">
      <div class="card">
        <div class="card-head"><h3>核单台服务</h3></div>
        <div class="card-body">
          <div class="form-grid">
            <FormField label="监听 host">
              <input class="input mono" v-model="store.config.server.host" />
            </FormField>
            <FormField label="端口">
              <input class="input mono" type="number" v-model.number="store.config.server.port" />
            </FormField>
          </div>
          <div class="divider"></div>
          <div class="row">
            <span class="dim">面板连接：</span>
            <span class="badge" :class="api.online ? 'ok' : 'dim'">{{ api.online ? '已连接后端' : '离线演示（本地数据）' }}</span>
            <button class="btn ghost sm" @click="probeApi">重新探测</button>
          </div>
          <div class="field mt-2">
            <label>后端 API 基址（留空 = 同源）</label>
            <input class="input mono" id="apiBase" placeholder="例如 http://127.0.0.1:8770" v-model="apibase" />
          </div>
          <div class="row mt-2">
            <button class="btn" @click="saveApiBase">保存</button>
            <span class="dim2 small">后端 runner 内置了 /api/status、/api/pause、/api/resume、/api/order、/api/pay</span>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h3>数据与配置</h3></div>
        <div class="card-body">
          <div class="form-grid">
            <FormField label="数据目录">
              <input class="input mono" v-model="store.config.alipay.data_dir" />
            </FormField>
            <FormField label="支付宝 profile 目录">
              <input class="input mono" v-model="store.config.pay.user_data_dir" />
            </FormField>
          </div>
          <div class="divider"></div>
          <div class="row">
            <button class="btn" @click="exportConfig">⬇ 导出配置</button>
            <button class="btn" @click="pickImportConfig">⬆ 导入配置</button>
            <button class="btn ghost" @click="store.saveConfig()">💾 保存</button>
            <input ref="fileInput" type="file" accept=".json,application/json" style="display: none" @change="onImportConfig" />
          </div>
          <div class="divider"></div>
          <div class="row">
            <button class="btn danger" @click="resetAll">重置本地数据</button>
            <span class="dim2 small">清空 localStorage 里的面板状态（不影响真实 config.yaml）</span>
          </div>
        </div>
      </div>
    </div>

    <div class="card mt-2">
      <div class="card-head"><h3>外观</h3></div>
      <div class="card-body">
        <div class="switch-row">
          <div>
            <div class="t">主题</div>
            <div class="d">浅色工作台 / 深色控制台，也可点顶栏按钮快速切换</div>
          </div>
          <div class="seg">
            <button :class="{ active: curTheme === 'light' }" @click="setAppTheme('light')">☀️ 浅色</button>
            <button :class="{ active: curTheme === 'dark' }" @click="setAppTheme('dark')">🌙 深色</button>
          </div>
        </div>
      </div>
    </div>

    <div class="card mt-2">
      <div class="card-head"><h3>关于</h3></div>
      <div class="card-body small dim">
        px_catch_account 管理台 · 版本 2.0.0（Vue 3 + Vite）<br />
        对应桌面端 7 个模块：监控 / 估价 / 下单 / 支付宝 / 登录 / 钉钉 / 日志，外加工作台与设置。<br />
        离线状态使用本地种子数据；连接真实后端后同步 /api/status 等接口。
      </div>
    </div>
  </div>
</template>

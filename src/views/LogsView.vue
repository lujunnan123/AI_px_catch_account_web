<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useAppStore } from '../stores/app.js'
import { api, download, copyText, toast, fmtTime, fmtDateTime } from '../lib/core.js'
import { classifyEvent } from '../lib/eventClass.js'
import PageHead from '../components/PageHead.vue'
import LogLines from '../components/LogLines.vue'

const store = useAppStore()

const LEVELS = [
  { value: 'all', label: '全部' },
  { value: 'i', label: 'INFO' },
  { value: 'w', label: 'WARN' },
  { value: 'e', label: 'ERROR' },
  { value: 's', label: 'OK' }
]
const SCOPES = [
  { value: 'all', label: '全部功能' },
  { value: 'monitor', label: '监控' },
  { value: 'system', label: '系统' },
  { value: 'account', label: '账号' },
  { value: 'order', label: '下单' }
]
const level = ref('all')
const scopeFilter = ref('all')
const q = ref('')
const box = ref(null)

function levelCls(l) {
  const m = String(l || '').toLowerCase()
  if (m === 'error' || m === 'e' || m === 'bad') return 'e'
  if (m === 'warn' || m === 'w' || m === 'warning') return 'w'
  if (m === 'ok' || m === 'success' || m === 's') return 's'
  return 'i'
}

// 在线时显示 runner 的真实日志，离线时才回退到浏览器本地演示日志。
const sourceLogs = computed(function () {
  return api.online ? store.serverLogs : store.logs
})
const runningText = computed(function () {
  return store.running ? '运行中' : store.runtime.paused ? '已暂停' : '已停止'
})
const runningCls = computed(function () {
  return store.running ? 'ok live' : store.runtime.paused ? 'warn' : 'bad'
})
const syncText = computed(function () {
  if (!api.online) return '离线日志'
  return store.logSync && store.logSync.syncedAt
    ? '已同步 ' + fmtTime(store.logSync.syncedAt)
    : '同步中…'
})

const rows = computed(function () {
  return sourceLogs.value.filter(function (l) {
    if (level.value !== 'all' && levelCls(l.level) !== level.value) return false
    if (scopeFilter.value !== 'all') {
      const c = classifyEvent({ kind: l.kind || l.level, text: l.msg })
      if (c.scope !== scopeFilter.value) return false
    }
    if (q.value && String(l.msg).toLowerCase().indexOf(q.value.toLowerCase()) < 0) return false
    return true
  })
})

function scrollBottom() {
  nextTick(function () {
    if (box.value) box.value.scrollTop = box.value.scrollHeight
  })
}
onMounted(function () {
  scrollBottom()
  if (api.online) store.syncLogs()
})
watch(function () { return rows.value.length }, scrollBottom)
watch([level, scopeFilter], scrollBottom)

function exportLogs() {
  const lines = sourceLogs.value
  download(
    'pxb_logs_' + Date.now() + '.txt',
    lines
      .map(function (l) {
        return '[' + fmtDateTime(l.ts) + '] [' + String(l.level).toUpperCase() + '] ' + l.msg
      })
      .join('\n')
  )
  toast('日志已导出', 'ok')
}
function copyLogs() {
  copyText(sourceLogs.value.map(function (l) { return fmtTime(l.ts) + ' ' + l.msg }).join('\n'))
  toast('日志已复制', 'ok')
}
async function clearLogs() {
  await store.clearLogs()
}
</script>

<template>
  <div>
    <PageHead title="日志" desc="实时输出 / 级别与功能过滤 / 搜索 / 导出">
      <span class="pill" :class="runningCls">
        <span class="led"></span>{{ runningText }}
      </span>
      <span class="pill" :class="api.online ? 'acc' : ''">{{ syncText }}</span>
      <button class="btn ghost" @click="exportLogs">导出日志</button>
      <button class="btn ghost" @click="copyLogs">复制</button>
      <button class="btn danger" @click="clearLogs">清空</button>
    </PageHead>

    <div class="card">
      <div class="card-head">
        <div class="seg" id="logLevelSeg">
          <button
            v-for="o in LEVELS"
            :key="o.value"
            :class="{ active: level === o.value }"
            @click="level = o.value"
          >
            {{ o.label }}
          </button>
        </div>
        <select class="select" id="logScopeFilter" v-model="scopeFilter" aria-label="按功能筛选" style="width: 120px">
          <option v-for="o in SCOPES" :key="o.value" :value="o.value">{{ o.label }}</option>
        </select>
        <div class="spacer"></div>
        <input class="input mono" id="logSearch" placeholder="搜索日志…" style="max-width: 240px" v-model="q" />
        <span class="sub">{{ rows.length }} / {{ sourceLogs.length }} 条</span>
      </div>
      <div ref="box" class="logs" id="logsBox">
        <LogLines :rows="rows" />
      </div>
    </div>
  </div>
</template>

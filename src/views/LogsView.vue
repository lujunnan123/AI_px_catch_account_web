<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useAppStore } from '../stores/app.js'
import { download, copyText, toast, fmtTime, fmtDateTime } from '../lib/core.js'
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
const level = ref('all')
const q = ref('')
const box = ref(null)

function levelCls(l) {
  const m = String(l || '').toLowerCase()
  if (m === 'error' || m === 'e' || m === 'bad') return 'e'
  if (m === 'warn' || m === 'w' || m === 'warning') return 'w'
  if (m === 'ok' || m === 'success' || m === 's') return 's'
  return 'i'
}

const rows = computed(function () {
  return store.logs.filter(function (l) {
    if (level.value !== 'all' && levelCls(l.level) !== level.value) return false
    if (q.value && String(l.msg).toLowerCase().indexOf(q.value.toLowerCase()) < 0) return false
    return true
  })
})

function scrollBottom() {
  nextTick(function () {
    if (box.value) box.value.scrollTop = box.value.scrollHeight
  })
}
onMounted(scrollBottom)
watch(function () { return rows.value.length }, scrollBottom)
watch(level, scrollBottom)

function exportLogs() {
  download(
    'pxb_logs_' + Date.now() + '.txt',
    store.logs
      .map(function (l) {
        return '[' + fmtDateTime(l.ts) + '] [' + String(l.level).toUpperCase() + '] ' + l.msg
      })
      .join('\n')
  )
  toast('日志已导出', 'ok')
}
function copyLogs() {
  copyText(store.logs.map(function (l) { return fmtTime(l.ts) + ' ' + l.msg }).join('\n'))
  toast('日志已复制', 'ok')
}
function clearLogs() {
  store.logs.length = 0
  store.persist()
}
</script>

<template>
  <div>
    <PageHead title="日志" desc="实时输出 / 级别过滤 / 搜索 / 导出">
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
        <div class="spacer"></div>
        <input class="input mono" id="logSearch" placeholder="搜索日志…" style="max-width: 240px" v-model="q" />
        <span class="sub">{{ rows.length }} / {{ store.logs.length }} 条</span>
      </div>
      <div ref="box" class="logs" id="logsBox">
        <LogLines :rows="rows" />
      </div>
    </div>
  </div>
</template>

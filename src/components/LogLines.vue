<script setup>
import { fmtTime } from '../lib/core.js'
import { classifyLogRow } from '../lib/eventClass.js'

defineProps({ rows: { type: Array, default: () => [] } })

function catOf(row) {
  return classifyLogRow(row).category
}
function catKeyOf(row) {
  return classifyLogRow(row).key
}

function lvOf(level) {
  const m = String(level || '').toLowerCase()
  if (m === 'error' || m === 'e' || m === 'bad') return 'e'
  if (m === 'warn' || m === 'w' || m === 'warning') return 'w'
  if (m === 'ok' || m === 'success' || m === 's') return 's'
  return 'i'
}
function labelOf(level) {
  const lv = lvOf(level)
  return lv === 'e' ? 'ERR' : lv === 'w' ? 'WARN' : lv === 's' ? 'OK' : 'INFO'
}
</script>

<template>
  <template v-if="rows && rows.length">
    <div v-for="(r, i) in rows" :key="i" class="log-line" :class="lvOf(r.level)">
      <span class="tm">{{ fmtTime(r.ts) }}</span>
      <span class="lv" :class="lvOf(r.level)">{{ labelOf(r.level) }}</span>
      <span class="cat" :class="catKeyOf(r)">{{ catOf(r) }}</span>
      <span class="tx">{{ r.msg }}</span>
    </div>
  </template>
  <div v-else class="empty"><span class="big">◌</span>暂无日志</div>
</template>

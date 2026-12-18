<script setup>
import { toasts } from '../lib/core.js'

function iconOf(kind) {
  if (kind === 'ok') return '✓'
  if (kind === 'bad') return '✕'
  if (kind === 'warn') return '!'
  return 'i'
}
</script>

<template>
  <div class="toasts" id="toasts">
    <div v-for="t in toasts" :key="t.id" class="toast" :class="[t.kind, { out: t.out }]">
      <span class="ic">{{ iconOf(t.kind) }}</span>
      <span class="msg">{{ t.msg }}</span>
    </div>
  </div>
</template>

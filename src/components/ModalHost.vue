<script setup>
import { onBeforeUnmount, onMounted } from 'vue'
import { dialog, closeDialog } from '../lib/core.js'

function onKey(e) {
  if (dialog.open && e.key === 'Escape') closeDialog(false)
}

onMounted(function () {
  document.addEventListener('keydown', onKey)
})
onBeforeUnmount(function () {
  document.removeEventListener('keydown', onKey)
})
</script>

<template>
  <div v-if="dialog.open" class="modal-mask" @click.self="closeDialog(false)">
    <div class="modal" role="dialog" aria-modal="true">
      <div class="modal-head">
        <h3>{{ dialog.title }}</h3>
        <button class="btn ghost sm icon-btn" @click="closeDialog(false)">✕</button>
      </div>
      <div class="modal-body">
        <div class="dim">{{ dialog.text }}</div>
      </div>
      <div class="modal-foot">
        <button class="btn ghost" @click="closeDialog(false)">{{ dialog.cancelText }}</button>
        <button class="btn" :class="dialog.danger ? 'danger' : 'primary'" @click="closeDialog(true)">
          {{ dialog.okText }}
        </button>
      </div>
    </div>
  </div>
</template>

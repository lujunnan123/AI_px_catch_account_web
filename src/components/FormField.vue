<script setup>
defineProps({
  label: { type: String, default: '' },
  hint: { type: String, default: '' },
  span: { type: Boolean, default: false }
})
</script>

<template>
  <div class="field" :class="{ 'span-2': span }">
    <label v-if="label">{{ label }}</label>
    <slot />
    <div v-if="hint" class="hint">{{ hint }}</div>
  </div>
</template>

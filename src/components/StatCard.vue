<script setup>
defineProps({
  label: { type: String, default: '' },
  value: { type: [String, Number], default: '' },
  sub: { type: String, default: '' },
  cls: { type: String, default: '' }
})
</script>

<template>
  <div class="stat" :class="cls">
    <div class="k">{{ label }}</div>
    <div class="v">{{ value }}</div>
    <div v-if="sub" class="s">{{ sub }}</div>
  </div>
</template>

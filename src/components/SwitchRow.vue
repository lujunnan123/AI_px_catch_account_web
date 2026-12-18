<script setup>
defineProps({
  modelValue: { type: Boolean, default: false },
  title: { type: String, default: '' },
  desc: { type: String, default: '' }
})
const emit = defineEmits(['update:modelValue'])
</script>

<template>
  <div class="switch-row">
    <div>
      <div class="t">{{ title }}</div>
      <div v-if="desc" class="d">{{ desc }}</div>
    </div>
    <label class="switch">
      <input type="checkbox" :checked="modelValue" @change="emit('update:modelValue', $event.target.checked)" />
      <i></i>
    </label>
  </div>
</template>

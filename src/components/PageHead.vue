<script setup>
defineProps({ title: { type: String, default: '' }, desc: { type: String, default: '' } })
</script>

<template>
  <div class="page-head">
    <h2>{{ title }}</h2>
    <div class="desc">{{ desc }}</div>
    <div class="spacer"></div>
    <slot />
  </div>
</template>

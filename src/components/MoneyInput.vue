<script setup>
const amount = defineModel({ type: [Number, String], required: true })

// 输入时保留小数点和末尾的零，完成编辑后再将金额以数值写回配置。
function commit(event) {
  const input = event.target
  if (!input.validity.valid) return
  amount.value = input.valueAsNumber
  input.value = input.valueAsNumber.toFixed(2)
}
</script>

<template>
  <input class="input mono" type="number" required min="0" max="10000000" step="0.01"
    :value="Number(amount).toFixed(2)" @change="commit" />
</template>

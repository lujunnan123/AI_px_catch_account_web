<script setup>
import { onBeforeUnmount, onMounted, ref, watch, nextTick } from 'vue'
import { theme } from '../lib/core.js'

const props = defineProps({
  data: { type: Array, default: () => [] }
})

const cv = ref(null)
let ro = null

function draw() {
  const el = cv.value
  if (!el) return
  const dpr = window.devicePixelRatio || 1
  const w = el.clientWidth || 600
  const h = el.clientHeight || 54
  el.width = Math.round(w * dpr)
  el.height = Math.round(h * dpr)
  const ctx = el.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)

  // 跟随主题取色
  const cs = getComputedStyle(document.documentElement)
  const COL_ACC = (cs.getPropertyValue('--acc') || '').trim() || '#2f6bf6'
  const COL_GRID = (cs.getPropertyValue('--chart-grid') || '').trim() || 'rgba(47,107,246,.10)'
  const COL_FILL = (cs.getPropertyValue('--chart-fill') || '').trim() || 'rgba(47,107,246,.18)'

  let arr = (props.data || []).slice(-60)
  if (arr.length < 2) arr = [1, 1]
  let min = Math.min.apply(null, arr)
  let max = Math.max.apply(null, arr)
  if (max === min) max = min + 1
  const pad = 6
  const step = (w - pad * 2) / (arr.length - 1)
  function xy(i, v) {
    return [pad + i * step, h - pad - ((v - min) / (max - min)) * (h - pad * 2)]
  }

  // 网格线
  ctx.strokeStyle = COL_GRID
  ctx.lineWidth = 1
  for (let g = 1; g < 4; g++) {
    const gy = pad + ((h - pad * 2) * g) / 4
    ctx.beginPath()
    ctx.moveTo(pad, gy)
    ctx.lineTo(w - pad, gy)
    ctx.stroke()
  }

  // 折线 + 面积
  const grad = ctx.createLinearGradient(0, 0, 0, h)
  grad.addColorStop(0, COL_FILL)
  grad.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.beginPath()
  ctx.moveTo(xy(0, arr[0])[0], xy(0, arr[0])[1])
  for (let i = 1; i < arr.length; i++) ctx.lineTo(xy(i, arr[i])[0], xy(i, arr[i])[1])
  ctx.lineTo(xy(arr.length - 1, arr[arr.length - 1])[0], h - pad)
  ctx.lineTo(xy(0, arr[0])[0], h - pad)
  ctx.closePath()
  ctx.fillStyle = grad
  ctx.fill()

  ctx.beginPath()
  ctx.moveTo(xy(0, arr[0])[0], xy(0, arr[0])[1])
  for (let j = 1; j < arr.length; j++) ctx.lineTo(xy(j, arr[j])[0], xy(j, arr[j])[1])
  ctx.strokeStyle = COL_ACC
  ctx.lineWidth = 1.6
  ctx.lineJoin = 'round'
  ctx.stroke()

  // 末点
  const last = xy(arr.length - 1, arr[arr.length - 1])
  ctx.beginPath()
  ctx.arc(last[0], last[1], 2.6, 0, Math.PI * 2)
  ctx.fillStyle = COL_ACC
  ctx.fill()
}

function scheduleDraw() {
  nextTick(function () {
    requestAnimationFrame(draw)
  })
}

onMounted(function () {
  scheduleDraw()
  if (typeof ResizeObserver !== 'undefined' && cv.value) {
    ro = new ResizeObserver(function () {
      draw()
    })
    ro.observe(cv.value)
  }
})
onBeforeUnmount(function () {
  if (ro) ro.disconnect()
})

watch(
  function () {
    return [props.data.length, props.data[props.data.length - 1], theme.value].join('|')
  },
  scheduleDraw
)
</script>

<template>
  <canvas ref="cv" class="spark big" id="sparkMain"></canvas>
</template>

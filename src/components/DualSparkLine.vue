<script setup>
import { onBeforeUnmount, onMounted, ref, watch, nextTick } from 'vue'
import { theme } from '../lib/core.js'

const props = defineProps({
  p50: { type: Array, default: () => [] },
  p90: { type: Array, default: () => [] }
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

  const cs = getComputedStyle(document.documentElement)
  const COL50 = (cs.getPropertyValue('--acc') || '').trim() || '#2f6bf6'
  const COL90 = (cs.getPropertyValue('--warn') || '').trim() || '#d97706'
  const COL_GRID = (cs.getPropertyValue('--chart-grid') || '').trim() || 'rgba(47,107,246,.10)'
  const COL_FILL = (cs.getPropertyValue('--chart-fill') || '').trim() || 'rgba(47,107,246,.18)'

  const series = [
    { data: (props.p50 || []).slice(-60).map(Number), color: COL50, fill: true },
    { data: (props.p90 || []).slice(-60).map(Number), color: COL90, fill: false }
  ]
  const n = Math.max(2, ...series.map(function (s) { return s.data.length }))
  const vals = []
  series.forEach(function (s) {
    s.data.forEach(function (v) { if (Number.isFinite(v)) vals.push(v) })
  })
  let min = vals.length ? Math.min.apply(null, vals) : 0
  let max = vals.length ? Math.max.apply(null, vals) : 1
  if (max === min) max = min + 1
  const pad = 6
  const step = (w - pad * 2) / (n - 1)
  function xy(i, v) {
    return [pad + i * step, h - pad - ((v - min) / (max - min)) * (h - pad * 2)]
  }

  // 网格线（与 SparkLine 一致）
  ctx.strokeStyle = COL_GRID
  ctx.lineWidth = 1
  for (let g = 1; g < 4; g++) {
    const gy = pad + ((h - pad * 2) * g) / 4
    ctx.beginPath()
    ctx.moveTo(pad, gy)
    ctx.lineTo(w - pad, gy)
    ctx.stroke()
  }

  series.forEach(function (s) {
    if (!s.data.length) return
    const offset = n - s.data.length
    const pts = s.data.map(function (v, i) {
      return Number.isFinite(v) ? xy(offset + i, v) : null
    }).filter(Boolean)
    if (!pts.length) return

    if (s.fill && pts.length > 1) {
      const grad = ctx.createLinearGradient(0, 0, 0, h)
      grad.addColorStop(0, COL_FILL)
      grad.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.beginPath()
      ctx.moveTo(pts[0][0], pts[0][1])
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1])
      ctx.lineTo(pts[pts.length - 1][0], h - pad)
      ctx.lineTo(pts[0][0], h - pad)
      ctx.closePath()
      ctx.fillStyle = grad
      ctx.fill()
    }

    ctx.beginPath()
    ctx.moveTo(pts[0][0], pts[0][1])
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1])
    ctx.strokeStyle = s.color
    ctx.lineWidth = 1.6
    ctx.lineJoin = 'round'
    ctx.stroke()

    const last = pts[pts.length - 1]
    ctx.beginPath()
    ctx.arc(last[0], last[1], 2.6, 0, Math.PI * 2)
    ctx.fillStyle = s.color
    ctx.fill()
  })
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
    const a = props.p50 || []
    const b = props.p90 || []
    return [
      a.length, a.length ? a[a.length - 1] : '',
      b.length, b.length ? b[b.length - 1] : '',
      theme.value
    ].join('|')
  },
  scheduleDraw
)
</script>

<template>
  <canvas ref="cv" class="spark big" id="sparkDetect"></canvas>
</template>

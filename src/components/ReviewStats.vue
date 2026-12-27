<script setup>
import { computed } from 'vue'
import { pad } from '../lib/core.js'
import { dayKey, statuses, summarize } from '../lib/review.js'

const props = defineProps({
  rows: { type: Array, required: true },
  summary: { type: Object, required: true },
  end: { type: String, required: true }
})

const byGame = computed(() => {
  const groups = new Map()
  for (const row of props.rows) {
    if (!groups.has(row.game)) groups.set(row.game, [])
    groups.get(row.game).push(row)
  }
  return Array.from(groups, ([game, rows]) => ({ game, ...summarize(rows) }))
})

const charts = computed(() => {
  const hours = Array(24).fill(0)
  const days = new Map()
  const last = new Date(props.end + 'T12:00:00')
  for (let i = 13; i >= 0; i--) {
    const date = new Date(last)
    date.setDate(last.getDate() - i)
    const key = dayKey(date)
    days.set(key, { key, total: 0, won: 0 })
  }
  for (const row of props.rows) {
    hours[new Date(row.time).getHours()]++
    const day = days.get(dayKey(row.time))
    if (day) {
      day.total++
      if (row.status === '已成交') day.won++
    }
  }
  const trend = [...days.values()]
  return { hours, trend, maxDay: Math.max(1, ...trend.map(d => d.total)), maxHour: Math.max(1, ...hours) }
})
</script>

<template>
  <aside class="card analysis">
    <div class="card-head"><h3>统计分析</h3></div>
    <div class="card-body">
      <dl>
        <dt>抢号区间抢到</dt><dd>{{ summary.total }}</dd>
        <template v-for="s in statuses" :key="s">
          <dt>{{ s }}</dt><dd>{{ summary.counts[s] }}</dd>
        </template>
        <dt title="已成交 ÷（已成交 + 未成交）">成交率</dt><dd>{{ summary.rate }}</dd>
        <dt title="已结束交易从抢号到核单的平均用时">平均时效</dt><dd>{{ summary.average }}</dd>
      </dl>
      <table aria-label="按游戏统计">
        <thead><tr><th>游戏</th><th>抢到</th><th>待</th><th>中</th><th>成交</th><th>未成</th><th>率</th></tr></thead>
        <tbody><tr v-for="group in byGame" :key="group.game">
          <td>{{ group.game }}</td><td>{{ group.total }}</td>
          <td v-for="s in statuses" :key="s">{{ group.counts[s] }}</td>
          <td>{{ group.rate }}</td>
        </tr></tbody>
      </table>
      <div class="row between">
        <h4>近 14 天趋势</h4>
        <span class="legend"><i></i>已成交<i></i>其他</span>
      </div>
      <div class="bars">
        <div v-for="day in charts.trend" :key="day.key" class="bar"
          :title="day.key + ' · 抢到 ' + day.total + '，已成交 ' + day.won">
          <div class="stack">
            <i :style="{ height: (day.total - day.won) / charts.maxDay * 100 + '%' }"></i>
            <i :style="{ height: day.won / charts.maxDay * 100 + '%' }"></i>
          </div>
          <span>{{ day.key.slice(-2) }}</span>
        </div>
      </div>
      <div class="divider"></div>
      <h4>分时抢号</h4>
      <div class="hours">
        <div v-for="(n, hour) in charts.hours" :key="hour" :title="pad(hour) + ':00 – ' + pad(hour) + ':59 · ' + n + ' 条'"
          :style="{ '--intensity': n / charts.maxHour * 15 + '%' }">
          <b>{{ n }}</b><span>{{ pad(hour) }} 时</span>
        </div>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.analysis { font-size: 12px; font-variant-numeric: tabular-nums; }
.card-body { padding: 12px 14px 14px; }
dl { display: grid; grid-template-columns: 1fr auto; gap: 7px; margin: 0; }
dt, th, span { color: var(--dim); font-weight: 400; }
dd { margin: 0; text-align: right; font-weight: 650; }
table { width: 100%; text-align: right; font-size: 11px; border-collapse: collapse; margin: 12px 0; }
th, td { padding: 5px 0; border-bottom: 1px solid var(--line); }
th:first-child, td:first-child { text-align: left; }
h4 { margin: 0; font-size: 12px; }
.legend { display: flex; align-items: center; gap: 4px; font-size: 10px; }
.legend i { width: 8px; height: 8px; border-radius: 2px; margin-left: 4px; }
.legend i:first-child, .stack i:last-child { background: var(--ok); }
.legend i:last-child, .stack i:first-child { background: var(--dim-2); }
.bars { display: grid; grid-template-columns: repeat(14, 1fr); gap: 4px; margin-top: 12px; }
.bar { text-align: center; font-size: 10px; }
.stack { height: 70px; display: flex; flex-direction: column; justify-content: end; border-bottom: 1px solid var(--line); }
.stack i:last-child { border-radius: 2px 2px 0 0; }
.bar:hover .stack { background: var(--nav-active-bg); }
.hours { display: grid; grid-template-columns: repeat(6, 1fr); gap: 4px; margin-top: 8px; }
.hours div { text-align: center; padding: 3px 0; border-radius: 5px; background: color-mix(in srgb, var(--acc) var(--intensity), var(--panel-3)); }
.hours span { display: block; font-size: 10px; }
</style>

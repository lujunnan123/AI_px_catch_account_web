<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app.js'
import { fmtMoney, fmtNum, fmtDur, fmtTime, api } from '../lib/core.js'
import { classifyEvent } from '../lib/eventClass.js'
import PageHead from '../components/PageHead.vue'
import StatCard from '../components/StatCard.vue'
import SparkLine from '../components/SparkLine.vue'
import DualSparkLine from '../components/DualSparkLine.vue'

const store = useAppStore()
const router = useRouter()
const rt = store.runtime

const nowTs = ref(Date.now())
let timer = null
onMounted(function () {
  timer = setInterval(function () { nowTs.value = Date.now() }, 1000)
})
onBeforeUnmount(function () {
  clearInterval(timer)
})

const running = computed(function () {
  return store.runtime.running && !store.runtime.paused
})
const runState = computed(function () {
  if (running.value) return 'running'
  if (store.runtime.running && store.runtime.paused) return 'paused'
  return 'stopped'
})
const statusText = computed(function () {
  return runState.value === 'running' ? '运行中' : runState.value === 'paused' ? '已暂停' : '已停止'
})
const statusCls = computed(function () {
  return runState.value === 'running' ? 'ok' : runState.value === 'paused' ? 'warn' : 'bad'
})
const uptime = computed(function () {
  if (!running.value) return 0
  const since = Number(store.runtime.since) || 0
  if (!since) return 0
  return Math.max(0, (nowTs.value - since) / 1000)
})
const crawlStats = computed(function () {
  const c = store.runtime.crawlStats
  if (c && typeof c === 'object') {
    return {
      scraped: Number(c.scraped) || 0,
      total: Number(c.total) || 0,
      cancelled: Number(c.cancelled) || 0,
      paid: Number(c.paid) || 0,
      other: Number(c.other) || 0
    }
  }
  const hits = Number(rt.hits) || 0
  const paid = Number(rt.paid) || 0
  return {
    scraped: Number(rt.seen) || 0,
    total: hits,
    cancelled: 0,
    paid: paid,
    other: Math.max(0, hits - paid)
  }
})
const al = computed(function () { return store.alipay || {} })

function agoText(ts) {
  if (!ts) return ''
  const m = Math.round((Date.now() - ts) / 60000)
  if (m < 1) return '刚刚'
  if (m < 60) return m + ' 分钟前'
  return Math.round(m / 60) + ' 小时前'
}
const cashierUrl = computed(function () {
  const cfgUrl = (store.config && store.config.alipay && store.config.alipay.cashier_url) || ''
  if (api.online) return cfgUrl
  return al.value.cashierUrl || cfgUrl
})
const linkSub = computed(function () {
  if (!cashierUrl.value) return '点「模拟下单取链接」获取'
  const sess = (String(cashierUrl.value).split('session=')[1] || '').slice(0, 14)
  return 'session ' + (sess || '—') + (al.value.cashierSavedAt ? ' · ' + agoText(al.value.cashierSavedAt) : '')
})
const monitorLanes = computed(function () {
  return Array.isArray(rt.lanes) ? rt.lanes : []
})
const monitorReady = computed(function () {
  return monitorLanes.value.filter(function (l) { return l && l.ready }).length
})
const raceLanes = computed(function () {
  return Array.isArray(rt.raceLanes) ? rt.raceLanes : []
})
const raceReady = computed(function () {
  if (raceLanes.value.length) {
    return raceLanes.value.filter(function (l) { return l && l.ready }).length
  }
  return Number(rt.slots) || 0
})
const raceTotal = computed(function () {
  return Math.max(0, Math.min(20, Number(store.config && store.config.race && store.config.race.pool_size) || 0))
})

const EVENT_LABEL = { hit: '命中', new: '上架', order: '锁单', pay: '支付', skip: '跳过', error: '错误', account: '账号', info: '信息', warm: '预热', monitor: '监控' }
function evLabel(k) {
  return EVENT_LABEL[k] || k
}
const recentEvents = computed(function () {
  const rows = Array.isArray(store.events) ? store.events : []
  return rows.filter(function (e) {
    return classifyEvent(e).level === 'info'
  })
})

const health = computed(function () {
  const cfg = store.config
  return [
    ['代理 API', cfg.proxy.enabled, '已启用 · ' + cfg.proxy.mode],
    ['下单代理', cfg.order_proxy.enabled, '已启用 · ' + cfg.order_proxy.ttl_sec + 's'],
    ['赛马会话池', cfg.session_pool.enabled, cfg.session_pool.size + ' 席位'],
    ['自动付款', cfg.alipay.auto_pay, cfg.pay.headless ? '无头模式' : '有头模式'],
    ['钉钉通知', cfg.notify.dingtalk.enabled, cfg.notify.dingtalk.webhook ? '已配置 webhook' : '未配置 webhook'],
    ['干跑模式', cfg.order.dry_run, cfg.order.dry_run ? '只监控不下单' : '正常下单']
  ]
})

</script>

<template>
  <div>
    <PageHead title="工作台" desc="运行与监控概况 · 数据每 2 秒刷新">
      <button class="btn primary" @click="router.push('/monitor')">进入监控</button>
    </PageHead>

    <!-- 运行概览 -->
    <div class="sec">
      <div class="sec-head">
        <h3>运行概览</h3>
        <span class="sub">当前运行状态与爬取命中统计</span>
        <div class="spacer"></div>
        <span class="badge" :class="statusCls">{{ statusText }}</span>
      </div>
      <div class="sec-body">
        <div class="grid metrics">
          <StatCard label="运行状态" :value="statusText" :sub="'已运行 ' + fmtDur(uptime)" :cls="statusCls" />
          <StatCard label="轮询次数" :value="fmtNum(rt.rounds)" :sub="'单轮 ' + (rt.roundMs || 0) + ' ms'" cls="acc" />
          <StatCard label="爬取总数" :value="fmtNum(crawlStats.scraped)" sub="按商品 ID 去重 · 不含启动存量" cls="acc" />
          <StatCard label="命中数" :value="fmtNum(crawlStats.total)" sub="写入的命中记录" cls="acc" />
          <StatCard label="取消数" :value="fmtNum(crawlStats.cancelled)" sub="平台交易状态已取消" :cls="crawlStats.cancelled ? 'warn' : ''" />
          <StatCard label="支付成功" :value="fmtNum(crawlStats.paid)" sub="已确认成交" cls="ok" />
          <StatCard label="其他未成交" :value="fmtNum(crawlStats.other)" sub="失败 / 已售 / 未确认支付" :cls="crawlStats.other ? 'warn' : ''" />
        </div>
      </div>
    </div>

    <!-- 健康状态 -->
    <div class="sec">
      <div class="sec-head">
        <h3>健康状态</h3>
        <span class="sub">轮询延迟 / 代理 / 支付宝资源</span>
      </div>
      <div class="sec-body">
        <div class="grid metrics">
          <StatCard
            label="轮询延迟"
            :value="(rt.p50 || 0) + ' ms'"
            :sub="'p95 ' + (rt.p95 || 0) + ' ms'"
            :cls="rt.p50 > 800 ? 'bad' : rt.p50 > 500 ? 'warn' : 'acc'"
          />
          <StatCard
            label="监测代理"
            :value="monitorReady + ' / ' + monitorLanes.length"
            sub="爬虫代理"
            :cls="monitorLanes.length && monitorReady === monitorLanes.length ? 'ok' : 'warn'"
          />
          <StatCard
            label="支付宝 CK"
            :value="al.ckCount ? al.ckCount + ' 条' : '未初始化'"
            :sub="al.ckCount ? '更新于 ' + (al.ckAgeMin || 0) + ' 分钟前' : '先点「初始化登录」'"
            :cls="al.ckCount ? 'acc' : 'warn'"
          />
          <StatCard
            label="收银台链接"
            :value="cashierUrl ? '已就绪' : '未获取'"
            :sub="linkSub"
            :cls="cashierUrl ? 'acc' : 'warn'"
          />
          <StatCard
            label="下单代理"
            :value="raceReady + ' / ' + raceTotal"
            sub="赛马会话池"
            :cls="raceTotal && raceReady === raceTotal ? 'ok' : 'warn'"
          />
        </div>
      </div>
    </div>

    <!-- 延迟趋势：轮询请求延迟 + 上架→发现检测延迟 -->
    <div class="grid cols-2" style="margin-bottom: 16px">
      <div class="sec" style="margin-bottom: 0">
        <div class="sec-head">
          <h3>轮询延迟趋势</h3>
          <span class="sub">p50 · 列表接口单次请求耗时（最近 60 次采样）</span>
          <div class="spacer"></div>
          <span class="badge" :class="rt.p50 > 800 ? 'bad' : rt.p50 > 500 ? 'warn' : 'ok'">{{ rt.p50 || 0 }} ms</span>
        </div>
        <div class="sec-body">
          <SparkLine :data="rt.latency" />
          <div class="row mt-2 dim small"><span>更早采样</span><div class="spacer"></div><span>现在</span></div>
          <div class="chart-note">
            注：p50 统计的是监控列表接口<strong>单次请求耗时</strong>的中位数（毫秒，后端 latency.p50），每 2 秒采样一次、最多展示 60 个点；不是整轮耗时，也不是「上架→发现」延迟。多会话模式下每个点取当前会话累计请求样本的中位数。
          </div>
        </div>
      </div>

      <div class="sec" style="margin-bottom: 0">
        <div class="sec-head">
          <h3>检测延迟趋势</h3>
          <span class="sub">P50 / P90 · 上架→发现（最近 60 次采样）</span>
          <div class="spacer"></div>
          <span class="badge acc">P50 {{ fmtNum(Math.round(rt.detectP50 || 0)) }} ms</span>
          <span class="badge warn">P90 {{ fmtNum(Math.round(rt.detectP90 || 0)) }} ms</span>
        </div>
        <div class="sec-body">
          <DualSparkLine :p50="rt.detectLatency || []" :p90="rt.detectP90Latency || []" />
          <div class="row mt-2 dim small"><span>更早采样</span><div class="spacer"></div><span>现在</span></div>
          <div class="chart-legend">
            <span><i class="legend-dot p50"></i>P50</span>
            <span><i class="legend-dot p90"></i>P90</span>
            <span class="dim">样本 {{ fmtNum(rt.detectN || 0) }}</span>
          </div>
          <div class="chart-note">
            注：检测延迟 = 商品真正上架 → 被监控发现（total_ms，毫秒）；只统计取得 shelveUpTime 的新货，排除老货和无上架时间的样本。每 2 秒采样一次、最多展示 60 个点。
          </div>
        </div>
      </div>
    </div>

    <!-- 关键配置 -->
    <div class="sec" style="margin-bottom: 16px">
      <div class="sec-head">
        <h3>关键配置</h3>
        <span class="sub">当前运行的参数快照</span>
        <div class="spacer"></div>
        <button class="btn ghost sm" @click="router.push('/monitor')">去修改</button>
      </div>
      <div class="sec-body" style="padding: 10px 0 6px">
        <div class="table-wrap" style="max-height: none">
          <table class="tbl">
            <thead><tr><th>项目</th><th>当前值</th><th>说明</th></tr></thead>
            <tbody>
              <tr>
                <td>目标游戏</td>
                <td>{{ store.config.target.game_name }} <span class="mono dim">#{{ store.config.target.game_id }}</span></td>
                <td class="dim">价格区间 {{ fmtMoney(store.config.target.price_min) }} ~ {{ fmtMoney(store.config.target.price_max) }}</td>
              </tr>
              <tr>
                <td>轮询</td>
                <td>{{ store.config.poll.interval_ms }} ms / 并发 {{ store.config.poll.tabs }}</td>
                <td class="dim">L3 深翻页 {{ (store.config.poll.unlimited && store.config.poll.unlimited.l3_every_n_rounds) || 10 }} 轮/次</td>
              </tr>
              <tr>
                <td>下单通道</td>
                <td>{{ store.config.order.channel }}</td>
                <td class="dim">{{ store.config.order.dry_run ? '干跑' : '真实下单' }}</td>
              </tr>
              <tr>
                <td>赛马会话池</td>
                <td>{{ store.config.race.pool_size }} 席位</td>
                <td class="dim">自动付款 {{ store.config.alipay.auto_pay ? '开启' : '关闭' }}</td>
              </tr>
              <tr>
                <td>钉钉通知</td>
                <td>{{ store.config.notify.dingtalk.enabled ? '开启' : '关闭' }}</td>
                <td class="dim">{{ store.config.notify.dingtalk.webhook ? '已配置 webhook' : '未配置' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <!-- 最近事件 + 系统状态 -->
    <div class="grid cols-2" style="margin-bottom: 16px">
      <div class="card">
        <div class="card-head">
          <h3>最近事件</h3>
          <span class="sub">仅 INFO</span>
          <div class="spacer"></div>
          <span class="sub">{{ recentEvents.length }} 条</span>
        </div>
        <div class="events" id="overviewEvents">
          <template v-if="recentEvents.length">
            <div v-for="(e, i) in recentEvents.slice(0, 9)" :key="i" class="ev" :class="e.kind">
              <span class="tm">{{ fmtTime(e.ts) }}</span>
              <span class="kd">{{ evLabel(e.kind) }}</span>
              <span class="tx">{{ e.text }}</span>
            </div>
          </template>
          <div v-else class="empty"><span class="big">◌</span>暂无事件</div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <h3>系统状态</h3>
          <div class="spacer"></div>
          <span class="badge" :class="api.online ? 'ok' : 'dim'">{{ api.online ? '已连接后端' : '离线演示' }}</span>
        </div>
        <div class="card-body" style="padding-top: 4px">
          <div v-for="h in health" :key="h[0]" class="switch-row">
            <div>
              <div class="t">{{ h[0] }}</div>
              <div class="d">{{ h[2] }}</div>
            </div>
            <span class="badge" :class="h[1] ? 'ok' : 'dim'">{{ h[1] ? '启用' : '关闭' }}</span>
          </div>
        </div>
      </div>
    </div>

  </div>
</template>

<style scoped>
.chart-note {
  margin-top: 8px;
  color: var(--dim-2);
  font-size: 11px;
  line-height: 1.65;
}
.chart-note strong { color: var(--dim); font-weight: 600; }
.chart-legend {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-top: 8px;
  color: var(--dim);
  font-size: 11px;
}
.legend-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 4px; vertical-align: 0; }
.legend-dot.p50 { background: var(--acc); }
.legend-dot.p90 { background: var(--warn); }
</style>

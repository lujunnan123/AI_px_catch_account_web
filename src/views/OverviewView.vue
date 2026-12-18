<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app.js'
import { fmtMoney, fmtNum, fmtDur, fmtTime, confirmDialog, api } from '../lib/core.js'
import PageHead from '../components/PageHead.vue'
import StatCard from '../components/StatCard.vue'
import SparkLine from '../components/SparkLine.vue'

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
const statusText = computed(function () {
  return running.value ? '运行中' : store.runtime.paused ? '已暂停' : '已停止'
})
const statusCls = computed(function () {
  return running.value ? 'ok' : store.runtime.paused ? 'warn' : 'bad'
})
const uptime = computed(function () {
  return store.runtime.running ? (nowTs.value - store.runtime.since) / 1000 : 0
})
const paidRate = computed(function () {
  return store.runtime.orders ? Math.round((store.runtime.paid / store.runtime.orders) * 100) : 0
})
const al = computed(function () { return store.alipay || {} })

const EVENT_LABEL = { hit: '命中', new: '上架', order: '锁单', pay: '支付', skip: '跳过', error: '错误' }
function evLabel(k) {
  return EVENT_LABEL[k] || k
}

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

function toggleMonitor() {
  if (store.runtime.paused) store.resumeMonitor()
  else store.pauseMonitor()
}

async function simOrder() {
  const ok = await confirmDialog(
    '模拟下单',
    '将用号池里一个可用账号真实下一单（不付款），约 10 分钟后平台自动取消。继续？'
  )
  if (!ok) return
  await store.simOrder()
}

async function doFullChain() {
  const r = await store.runAction('full_chain')
  store.afterAction(r)
}
</script>

<template>
  <div>
    <PageHead title="工作台" desc="运行与监控概况 · 数据每 2 秒刷新">
      <button class="btn" :class="rt.paused ? 'ok' : 'ghost'" @click="toggleMonitor">
        {{ rt.paused ? '▶ 恢复监控' : '⏸ 暂停监控' }}
      </button>
      <button class="btn primary" @click="router.push('/monitor')">进入监控</button>
    </PageHead>

    <!-- 运行概览 -->
    <div class="sec">
      <div class="sec-head">
        <h3>运行概览</h3>
        <span class="sub">当前运行状态与核心计数</span>
        <div class="spacer"></div>
        <span class="badge" :class="statusCls">{{ statusText }}</span>
      </div>
      <div class="sec-body">
        <div class="grid metrics">
          <StatCard label="运行状态" :value="statusText" :sub="'已运行 ' + fmtDur(uptime)" :cls="statusCls" />
          <StatCard label="轮询次数" :value="fmtNum(rt.rounds)" :sub="'单轮 ' + (rt.roundMs || 0) + ' ms'" cls="acc" />
          <StatCard label="命中" :value="fmtNum(rt.hits)" :sub="'新上架 ' + fmtNum(rt.seen)" cls="acc" />
          <StatCard label="锁单" :value="fmtNum(rt.orders)" :sub="'已支付 ' + fmtNum(rt.paid)" cls="acc" />
          <StatCard label="已支付" :value="fmtNum(rt.paid)" :sub="'支付率 ' + paidRate + '%'" cls="ok" />
          <StatCard label="错误" :value="fmtNum(rt.errors)" sub="累计错误计数" :cls="rt.errors ? 'bad' : ''" />
        </div>
      </div>
    </div>

    <!-- 实时概况 -->
    <div class="sec">
      <div class="sec-head">
        <h3>实时概况</h3>
        <span class="sub">延迟 / 会话 / 支付宝资源快照</span>
      </div>
      <div class="sec-body">
        <div class="grid metrics">
          <StatCard label="新上架" :value="fmtNum(rt.seen)" sub="累计看到" cls="acc" />
          <StatCard
            label="轮询延迟 p50"
            :value="(rt.p50 || 0) + ' ms'"
            :sub="'p95 ' + (rt.p95 || 0) + ' ms'"
            :cls="rt.p50 > 800 ? 'bad' : rt.p50 > 500 ? 'warn' : 'acc'"
          />
          <StatCard label="会话池" :value="(rt.slots || 0) + ' / ' + (rt.sessions || 0)" sub="席位就绪" cls="acc" />
          <StatCard
            label="代理池"
            :value="(rt.proxyPool ? rt.proxyPool.size : 0) + ' 个'"
            :sub="'最快 ' + (rt.proxyPool && rt.proxyPool.fastestMs ? rt.proxyPool.fastestMs + ' ms' : '-')"
          />
          <StatCard
            label="支付宝 CK"
            :value="al.ckCount ? al.ckCount + ' 条' : '未初始化'"
            :sub="al.ckCount ? '更新于 ' + (al.ckAgeMin || 0) + ' 分钟前' : '先点「初始化登录」'"
            :cls="al.ckCount ? 'acc' : 'warn'"
          />
          <StatCard
            label="设备指纹"
            :value="al.envBytes ? al.envBytes + ' B' : '未抓取'"
            :sub="al.envBytes ? (al.envAgeMin || 0) + ' 分钟前' : '需要真收银台页'"
            :cls="al.envBytes ? 'acc' : 'warn'"
          />
        </div>
      </div>
    </div>

    <!-- 趋势 + 关键配置 -->
    <div class="grid cols-2" style="margin-bottom: 16px">
      <div class="sec" style="margin-bottom: 0">
        <div class="sec-head">
          <h3>轮询延迟趋势</h3>
          <span class="sub">p50（最近 30 轮）</span>
          <div class="spacer"></div>
          <span class="badge" :class="rt.p50 > 800 ? 'bad' : rt.p50 > 500 ? 'warn' : 'ok'">{{ rt.p50 || 0 }} ms</span>
        </div>
        <div class="sec-body">
          <SparkLine :data="rt.latency" />
          <div class="row mt-2 dim small"><span>30 轮前</span><div class="spacer"></div><span>现在</span></div>
        </div>
      </div>

      <div class="sec" style="margin-bottom: 0">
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
                  <td class="dim">{{ store.config.poll.fetch_mode }}</td>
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
    </div>

    <!-- 最近事件 + 系统状态 -->
    <div class="grid cols-2" style="margin-bottom: 16px">
      <div class="card">
        <div class="card-head">
          <h3>最近事件</h3>
          <div class="spacer"></div>
          <span class="sub">{{ store.events.length }} 条</span>
        </div>
        <div class="events" id="overviewEvents">
          <template v-if="store.events.length">
            <div v-for="(e, i) in store.events.slice(0, 9)" :key="i" class="ev" :class="e.kind">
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

    <!-- 快捷操作 -->
    <div class="sec">
      <div class="sec-head">
        <h3>快捷操作</h3>
        <span class="sub">常用动作一键直达</span>
      </div>
      <div class="sec-body">
        <div class="row">
          <button class="btn primary" @click="store.startMonitor()">▶ 启动监控</button>
          <button class="btn" @click="store.pauseMonitor()">⏸ 暂停</button>
          <button class="btn" @click="store.resumeMonitor()">▶ 恢复</button>
          <button class="btn" @click="simOrder">🎲 模拟下单取链接</button>
          <button class="btn" @click="doFullChain">一键完整链路</button>
          <button class="btn" @click="store.exec('probe')">probe 验证</button>
          <button class="btn ghost" @click="store.exec('warm_pool')">预热会话池</button>
        </div>
      </div>
    </div>
  </div>
</template>

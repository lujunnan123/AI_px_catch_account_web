<script setup>
import { computed, ref, watchEffect } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app.js'
import { toast } from '../lib/core.js'
import PageHead from '../components/PageHead.vue'
import StatCard from '../components/StatCard.vue'

const store = useAppStore()
const router = useRouter()

const POOL_NAMES = ['A', 'B', 'C', 'D', 'E']
const pool = computed(function () {
  const p = { A: 0, B: 0, C: 0, D: 0, E: 0 }
  store.accounts.forEach(function (a, i) {
    p[POOL_NAMES[i % 5]]++
  })
  return p
})
const ready = computed(function () {
  return store.accounts.filter(function (a) { return a.status === 'ok' }).length
})

/* 登录/跳过开关：跳过已有登录态默认开启（与原 GUI 一致） */
const loginSkip = computed({
  get: function () {
    return store._ui.loginSkip !== false
  },
  set: function (v) {
    store._ui.loginSkip = v
  }
})

/* 账号表首列勾选 + 表头全选 */
const selected = ref([])
const selAllRef = ref(null)
const allChecked = computed({
  get: function () {
    return store.accounts.length > 0 && selected.value.length === store.accounts.length
  },
  set: function (v) {
    selected.value = v ? store.accounts.map(function (_, i) { return i }) : []
  }
})
watchEffect(function () {
  if (selAllRef.value) {
    selAllRef.value.indeterminate = selected.value.length > 0 && selected.value.length < store.accounts.length
  }
})
function toggleRow(i, on) {
  if (on) {
    if (selected.value.indexOf(i) < 0) selected.value.push(i)
  } else {
    selected.value = selected.value.filter(function (x) { return x !== i })
  }
}
const selectedIdx = computed(function () {
  return selected.value.slice().sort(function (a, b) { return a - b })
})
function needSel() {
  if (!selectedIdx.value.length) {
    toast('先在账号列表左侧勾选账号', 'warn')
    return null
  }
  return selectedIdx.value
}

/* 账户状态文案：对齐原程序 GUI::refresh_login_table */
function poolOf(i) {
  return POOL_NAMES[i % 5]
}
function statusCell(a) {
  const ph = a.phone || ''
  if (a.status === 'frozen') {
    const rc = typeof a.riskCount === 'number' ? a.riskCount : 0
    return {
      label: '已冻结',
      cls: 'bad',
      detail: '累计风控 ' + rc + ' 次，已永久冻结（手动解冻：py -m pxb7.auth.status unfreeze ' + ph + '）'
    }
  }
  if (a.status === 'need_login' || !a.storage_state) {
    return { label: '未登录', cls: 'warn', detail: '点「批量预登录」或「密码登录」' }
  }
  if (a.status === 'cooling' || a.cooldownMin > 0) {
    const cm = a.cooldownMin || 0
    const cmTxt = cm >= 1440 ? (cm / 1440).toFixed(1) + '天' : cm + '分钟'
    return { label: '冷却中 ' + cmTxt, cls: 'warn', detail: a.cooldownReason || '冷却中' }
  }
  const age = typeof a.loginAgeDays === 'number' ? a.loginAgeDays : null
  const rem = age == null ? null : Math.max(0, 10 - age)
  return {
    label: rem == null ? '就绪' : '就绪(剩余 ' + rem.toFixed(1) + '天)',
    cls: 'ok',
    detail: (a.storage_state || '') + (age == null ? '' : ' ｜ 登录态已用 ' + age.toFixed(1) + '/10 天')
  }
}

/* 动作 */
function doDelete() {
  const idx = needSel()
  if (!idx) return
  const n = idx.length
  store.deleteAccounts(idx)
  selected.value = []
  toast('已删除 ' + n + ' 个账号', 'ok')
}
function doUncooldown() {
  const idx = needSel()
  if (!idx) return
  store.uncooldownAccounts(idx)
  toast('已解除冷却（' + idx.length + ' 个）', 'ok')
}
function doFreeze() {
  const idx = needSel()
  if (!idx) return
  store.freezeAccounts(idx)
  toast('已冻结（' + idx.length + ' 个）', 'ok')
}
function doUnfreeze() {
  const idx = needSel()
  if (!idx) return
  store.unfreezeAccounts(idx)
  toast('已解冻（' + idx.length + ' 个）', 'ok')
}
function doRelogin() {
  const n = store.reloginExpired()
  if (!n) return toast('没有登录态过期的账号', 'warn')
  toast('已复活重登 ' + n + ' 个账号', 'ok')
}
function doPwdLogin() {
  const n = store.pwdLogin()
  if (!n) return toast('没有需要密码登录的账号（没有待登录的号）', 'warn')
  toast('密码登录完成：' + n + ' 个号', 'ok')
}
function doStop() {
  store.loginStop()
}
function doRefresh() {
  toast('登录状态已刷新', 'ok')
}
</script>

<template>
  <div>
    <PageHead title="账号与登录" desc="账号池 / 批量预登录 / 密码登录 / 状态管理">
      <button class="btn ghost" @click="router.push('/logs')">查看日志</button>
    </PageHead>

    <div class="grid cols-4">
      <StatCard label="账号总数" :value="store.accounts.length" sub="A~E 池" />
      <StatCard label="可用" :value="ready" sub="状态正常" cls="ok" />
      <StatCard label="冷却中" :value="store.accounts.filter((a) => a.status === 'cooling').length" sub="等待恢复" cls="warn" />
      <StatCard
        label="待登录/冻结"
        :value="store.accounts.filter((a) => a.status === 'need_login' || a.status === 'frozen').length"
        sub="需要处理"
        cls="bad"
      />
    </div>

    <div class="card mt-2">
      <div class="card-head"><h3>账号池 A ~ E</h3></div>
      <div class="card-body">
        <div class="row">
          <div v-for="k in POOL_NAMES" :key="k" class="stat" style="flex: 1; min-width: 120px">
            <div class="k">{{ k }} 池</div>
            <div class="v">{{ pool[k] }}</div>
            <div class="s">个号码</div>
          </div>
        </div>
      </div>
    </div>

    <!-- 批量预登录 + 账号列表（合并卡）—— 控件内容对齐原程序 GUI::_tab_login -->
    <div class="card mt-2">
      <div class="card-head">
        <h3>批量预登录</h3>
        <span class="sub">弹浏览器手动登录，自动保存登录态</span>
        <div class="spacer"></div>
        <span class="dim small" id="loginState">
          {{ store.loginRunning ? '登录进行中…' : '就绪：' + ready + ' / ' + store.accounts.length }}
        </span>
      </div>
      <div class="card-body" style="padding-bottom: 0">
        <div class="login-panel">
          <!-- 参数行：号池 / 超时 ＋ 分隔线 ＋ 两个开关 -->
          <div class="login-bar">
            <div class="lf" style="width: 150px">
              <span>号池</span>
              <select class="select" v-model="store._ui.loginPool">
                <option value="all">全部 A~E</option>
                <option v-for="k in POOL_NAMES" :key="k" :value="k">{{ k }}</option>
              </select>
            </div>
            <div class="lf" style="width: 120px">
              <span>超时（秒/账号）</span>
              <input class="input mono" type="number" min="30" max="600" v-model.number="store._ui.loginTimeout" />
            </div>
            <div class="lb-switches">
              <label class="lsw">
                <span class="switch"><input type="checkbox" v-model="loginSkip" /><i></i></span>跳过已有登录态
              </label>
              <label
                class="lsw"
                title="勾上 = 补位进来的新号要先养 warm_hours 小时才参与赛马（原行为，避开平台「新设备首单必判 tra10067」）。不勾 = 新号补位即刻可抢单（测试用）。"
              >
                <span class="switch"><input type="checkbox" v-model="store.config.session_pool.warm_enabled" /><i></i></span>启用养号期
              </label>
            </div>
          </div>

          <!-- 操作区：按「登录 / 选中账号」两组分行，标签对齐 -->
          <div class="login-cmds">
            <div class="lg-row">
              <span class="lg-label">登录</span>
              <button
                class="btn primary"
                title="playwright 打开 www.pxb7.com/login → 切「密码登录」→ 填手机号+密码 → 点「已阅读并同意」→ 存 data/pc_state/<手机号>.json。每号约 10~13 秒。"
                @click="doPwdLogin"
              >
                ⚡ 密码登录（批量·全自动）
              </button>
              <button class="btn" @click="doStop">■ 停止</button>
              <button class="btn ghost" @click="doRefresh">刷新状态</button>
            </div>
            <div class="lg-row">
              <span class="lg-label">选中账号</span>
              <button class="btn sm" @click="doDelete">－ 删除选中</button>
              <button class="btn sm" title="把选中账号的冷却清掉，立刻恢复可用（误判时用）" @click="doUncooldown">解除冷却</button>
              <button class="btn sm" title="把选中账号设为永久冻结：不再参与抢单，只能手动解冻。" @click="doFreeze">🔒 冻结选中</button>
              <button class="btn sm" title="把选中账号从永久冻结恢复为就绪（会清掉冻结标记）" @click="doUnfreeze">🔓 解冻选中</button>
              <button
                class="btn sm"
                title="自动找出登录态已过期的号，用 data/accounts.json 里已入库的密码批量重登。"
                @click="doRelogin"
              >
                ♻ 复活重登（登录态过期）
              </button>
            </div>
          </div>
        </div>
      </div>

      <div class="login-list-head">
        <b>账号列表</b><span class="dim2 small">{{ store.accounts.length }} 个</span>
      </div>
      <div class="table-wrap">
        <table class="tbl">
          <thead>
            <tr>
              <th style="width: 28px">
                <input ref="selAllRef" type="checkbox" id="accSelAll" title="全选 / 取消全选" v-model="allChecked" />
              </th>
              <th style="width: 60px">池</th>
              <th>手机号</th>
              <th>状态</th>
              <th>说明</th>
            </tr>
          </thead>
          <tbody>
            <template v-if="store.accounts.length">
              <tr v-for="(a, i) in store.accounts" :key="a.phone + '-' + i">
                <td>
                  <input
                    type="checkbox"
                    class="acc-sel"
                    :data-idx="i"
                    :checked="selected.indexOf(i) >= 0"
                    @change="toggleRow(i, $event.target.checked)"
                  />
                </td>
                <td>{{ poolOf(i) }}</td>
                <td class="mono">{{ a.phone }}</td>
                <td><span class="badge" :class="statusCell(a).cls">{{ statusCell(a).label }}</span></td>
                <td class="dim">{{ statusCell(a).detail }}</td>
              </tr>
            </template>
            <tr v-else><td colspan="5"><div class="empty"><span class="big">◌</span>还没有账号</div></td></tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>

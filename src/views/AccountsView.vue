<script setup>
import { computed, onMounted, onUnmounted, ref, watch, watchEffect } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app.js'
import { toast } from '../lib/core.js'
import PageHead from '../components/PageHead.vue'
import StatCard from '../components/StatCard.vue'
import LogLines from '../components/LogLines.vue'

const store = useAppStore()
const router = useRouter()
const pwdFileInput = ref(null)

const POOL_NAMES = ['A', 'B', 'C', 'D', 'E']
const allAccounts = computed(function () {
  return store.accounts.map(function (a, i) {
    if (a && a.pool) return a
    return Object.assign({}, a, { pool: POOL_NAMES[i % 5] })
  })
})
const poolFilter = computed(function () {
  const p = store._ui && store._ui.loginPool
  return (!p || p === 'all') ? 'all' : String(p)
})
const visibleAccounts = computed(function () {
  if (poolFilter.value === 'all') return allAccounts.value
  return allAccounts.value.filter(function (a) { return a && a.pool === poolFilter.value })
})
const pool = computed(function () {
  const p = { A: 0, B: 0, C: 0, D: 0, E: 0 }
  allAccounts.value.forEach(function (a) {
    const k = a && a.pool
    if (k in p) p[k]++
  })
  return p
})
const ready = computed(function () {
  return visibleAccounts.value.filter(function (a) { return a.status === 'ok' }).length
})
const coolingCount = computed(function () {
  return visibleAccounts.value.filter(function (a) { return a.status === 'cooling' }).length
})
const pendingCount = computed(function () {
  return visibleAccounts.value.filter(function (a) {
    return a.status === 'need_login' || a.status === 'expired' || a.status === 'frozen'
  }).length
})
const saving = ref(false)
const loginStateText = computed(function () {
  const st = store.loginStatus || {}
  if (store.loginRunning) {
    return '登录进行中 ' + (Number(st.done) || 0) + ' / ' + (Number(st.total) || 0) +
      (st.current ? ' · ' + st.current : '')
  }
  return '就绪：' + ready.value + ' / ' + visibleAccounts.value.length
})
function loginLevel(msg) {
  const m = String(msg || '')
  if (/✗|登录失败|登录超时|登录异常/.test(m)) return 'error'
  if (/✓|✅|登录成功|成功 \d+s/.test(m)) return 'ok'
  if (/已停止|取消/.test(m)) return 'warn'
  return 'info'
}
const loginRows = computed(function () {
  const logs = Array.isArray(store.loginStatus && store.loginStatus.logs)
    ? store.loginStatus.logs
    : []
  return logs.slice().reverse().map(function (l) {
    const sec = Number(l && l.ts)
    const msg = String((l && l.msg) || '')
    return {
      ts: Number.isFinite(sec) ? (sec > 1e12 ? sec : sec * 1000) : Date.now(),
      level: loginLevel(msg),
      msg: msg,
      category: '账号',
      key: 'account',
      scope: 'account'
    }
  })
})
async function saveAccountsConfig() {
  if (saving.value) return
  saving.value = true
  try {
    await store.saveConfig()
  } finally {
    saving.value = false
  }
}
let loginTimer = null
onMounted(async function () {
  await store.loadConfig()
  await store.syncAccounts()
  loginTimer = setInterval(function () { store.syncLoginStatus() }, 1500)
})
onUnmounted(function () {
  if (loginTimer) clearInterval(loginTimer)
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

/* 账号表首列勾选 + 表头全选（按手机号保存，号池筛选后不会串行） */
const selected = ref([])
const selAllRef = ref(null)
const allChecked = computed({
  get: function () {
    if (!visibleAccounts.value.length) return false
    return visibleAccounts.value.every(function (a) { return selected.value.indexOf(a.phone) >= 0 })
  },
  set: function (v) {
    const phones = visibleAccounts.value.map(function (a) { return a.phone }).filter(Boolean)
    if (!v) {
      selected.value = selected.value.filter(function (ph) { return phones.indexOf(ph) < 0 })
      return
    }
    const next = selected.value.slice()
    phones.forEach(function (ph) {
      if (next.indexOf(ph) < 0) next.push(ph)
    })
    selected.value = next
  }
})
watchEffect(function () {
  if (!selAllRef.value) return
  const phones = visibleAccounts.value.map(function (a) { return a.phone }).filter(Boolean)
  const n = phones.filter(function (ph) { return selected.value.indexOf(ph) >= 0 }).length
  selAllRef.value.indeterminate = n > 0 && n < phones.length
})
watch(function () { return store._ui.loginPool }, function () {
  selected.value = []
})
function toggleRow(phone, on) {
  if (on) {
    if (selected.value.indexOf(phone) < 0) selected.value.push(phone)
  } else {
    selected.value = selected.value.filter(function (x) { return x !== phone })
  }
}
const selectedPhones = computed(function () {
  return selected.value.slice()
})
function needSel() {
  if (!selectedPhones.value.length) {
    toast('先在账号列表左侧勾选账号', 'warn')
    return null
  }
  return selectedPhones.value
}

/* 账户状态文案：对齐原程序 GUI::refresh_login_table */
function statusCell(a) {
  if (a && a.label) {
    return { label: a.label, cls: a.cls || 'dim', detail: a.detail || '' }
  }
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
async function doDelete() {
  const idx = needSel()
  if (!idx) return
  const r = await store.deleteAccounts(idx)
  if (r && r.ok) {
    selected.value = []
    toast(r.msg || ('已删除 ' + idx.length + ' 个账号'), 'ok')
  } else if (r && r.msg) {
    toast(r.msg, 'bad', 3200)
  }
}
async function doUncooldown() {
  const idx = needSel()
  if (!idx) return
  const r = await store.uncooldownAccounts(idx)
  if (r && r.msg) toast(r.msg, r.ok === false ? 'bad' : 'ok', 3200)
}
async function doFreeze() {
  const idx = needSel()
  if (!idx) return
  const r = await store.freezeAccounts(idx)
  if (r && r.msg) toast(r.msg, r.ok === false ? 'bad' : 'ok', 3200)
}
async function doUnfreeze() {
  const idx = needSel()
  if (!idx) return
  const r = await store.unfreezeAccounts(idx)
  if (r && r.msg) toast(r.msg, r.ok === false ? 'bad' : 'ok', 3200)
}
async function doRelogin() {
  const phones = needSel()
  if (!phones) return
  const r = await store.reloginExpired({
    phones: phones,
    timeout: store._ui.loginTimeout
  })
  if (r && r.msg) toast(r.msg, r.ok === false ? 'warn' : 'ok', 3200)
}
function doPwdLogin() {
  if (store.loginRunning) return
  if (pwdFileInput.value) pwdFileInput.value.click()
}
async function onPwdFileChange(ev) {
  const input = ev && ev.target
  const file = input && input.files && input.files[0]
  if (input) input.value = ''
  if (!file) return
  if (store.loginRunning) return
  try {
    const dataUrl = await new Promise(function (resolve, reject) {
      const fr = new FileReader()
      fr.onload = function () { resolve(String(fr.result || '')) }
      fr.onerror = function () { reject(new Error('读取文件失败')) }
      fr.readAsDataURL(file)
    })
    const b64 = dataUrl.indexOf(',') >= 0 ? dataUrl.slice(dataUrl.indexOf(',') + 1) : ''
    if (!b64) {
      toast('账号文件为空', 'bad', 3000)
      return
    }
    const r = await store.pwdLogin({
      pool: store._ui.loginPool,
      skip: store._ui.loginSkip !== false,
      timeout: store._ui.loginTimeout,
      file_b64: b64,
      filename: file.name
    })
    if (r && r.msg) toast(r.msg, r.ok === false ? 'bad' : 'ok', 3200)
    if (r && r.ok) await store.syncLoginStatus()
  } catch (e) {
    toast('密码登录失败：' + String((e && e.message) || e), 'bad', 3500)
  }
}
async function doStop() {
  const r = await store.loginStop()
  if (r && r.msg) toast(r.msg, r.ok === false ? 'bad' : 'ok', 3000)
}
async function doRefresh() {
  const ok = await store.syncAccounts()
  toast(ok ? '登录状态已刷新' : '后端未连接，刷新失败', ok ? 'ok' : 'warn', 3000)
}
</script>

<template>
  <div>
    <PageHead title="账号与登录" desc="账号池 / 批量预登录 / 密码登录 / 状态管理">
      <button class="btn ghost" :disabled="saving" @click="saveAccountsConfig">{{ saving ? '保存中…' : '💾 保存配置' }}</button>
      <button class="btn ghost" @click="router.push('/logs')">查看日志</button>
    </PageHead>

    <div class="grid cols-4">
      <StatCard label="账号总数" :value="visibleAccounts.length" :sub="poolFilter === 'all' ? 'A~E 池' : poolFilter + ' 池'" />
      <StatCard label="可用" :value="ready" sub="状态正常" cls="ok" />
      <StatCard label="冷却中" :value="coolingCount" sub="等待恢复" cls="warn" />
      <StatCard
        label="待登录/冻结"
        :value="pendingCount"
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
        <span class="sub">账号池筛选 + 批量密码登录，自动保存登录态</span>
        <div class="spacer"></div>
        <span class="dim small" id="loginState">
          {{ loginStateText }}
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
                :disabled="store.loginRunning"
                title="选择 txt（每行：手机号----密码），自动导入 data/accounts.json 并按号池批量登录；每号约 10~13 秒。"
                @click="doPwdLogin"
              >
                ⚡ 密码登录（批量·全自动）
              </button>
              <button class="btn" :disabled="!store.loginRunning" @click="doStop">■ 停止</button>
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
                :disabled="store.loginRunning"
                title="重登选中的登录态过期号码；不是登录态过期的号码会跳过。"
                @click="doRelogin"
              >
                ♻ 复活重登
              </button>
            </div>
          </div>
        </div>
      </div>

      <div class="login-list-head">
        <b>账号列表</b><span class="dim2 small">{{ visibleAccounts.length }} 个{{ poolFilter === 'all' ? '' : ' · ' + poolFilter + ' 池' }}</span>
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
            <template v-if="visibleAccounts.length">
              <tr v-for="a in visibleAccounts" :key="(a.pool || '') + '-' + a.phone">
                <td>
                  <input
                    type="checkbox"
                    class="acc-sel"
                    :checked="selected.indexOf(a.phone) >= 0"
                    @change="toggleRow(a.phone, $event.target.checked)"
                  />
                </td>
                <td>{{ a.pool || '-' }}</td>
                <td class="mono">{{ a.phone }}</td>
                <td><span class="badge" :class="statusCell(a).cls">{{ statusCell(a).label }}</span></td>
                <td class="dim">{{ statusCell(a).detail }}</td>
              </tr>
            </template>
            <tr v-else><td colspan="5"><div class="empty"><span class="big">◌</span>{{ poolFilter === 'all' ? '还没有账号' : poolFilter + ' 池没有账号' }}</div></td></tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="card mt-2">
      <div class="card-head">
        <h3>事件流</h3>
        <span class="sub">账号登录</span>
        <div class="spacer"></div>
        <span class="dim2 small">{{ loginRows.length }} 条</span>
      </div>
      <div class="logs" style="max-height: 360px">
        <LogLines :rows="loginRows" />
      </div>
    </div>
  </div>
  <input
    ref="pwdFileInput"
    type="file"
    accept=".txt,text/plain"
    style="display: none"
    @change="onPwdFileChange"
  />
</template>

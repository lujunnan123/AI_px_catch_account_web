<script setup>
import { computed } from 'vue'
import { useAppStore } from '../stores/app.js'
import PageHead from '../components/PageHead.vue'
import FormField from '../components/FormField.vue'
import SwitchRow from '../components/SwitchRow.vue'

const store = useAppStore()
const cfg = store.config
const d = computed(function () {
  return (cfg.notify && cfg.notify.dingtalk) || {}
})
const df = computed(function () {
  return (cfg.notify && cfg.notify.dingtalk_fail) || {}
})

async function testSuccess() {
  const r = await store.runAction('ding_test', { notify: store.config.notify })
  store.dingLog.unshift({ ts: Date.now(), ok: r.ok !== false, text: '[成功推送测试] 这是一条来自管理台的测试消息' })
  store.afterAction(r)
}
async function testFail() {
  const r = await store.runAction('ding_test_fail', { notify: store.config.notify })
  store.dingLog.unshift({ ts: Date.now(), ok: r.ok !== false, text: '[失败推送测试] 这是一条来自管理台的失败推送测试消息' })
  store.afterAction(r)
}
</script>

<template>
  <div>
    <PageHead title="钉钉通知" desc="成功推送 / 失败推送" />

    <div class="grid cols-2" style="align-items: start">
      <!-- 成功推送（原程序 GUI「成功推送」组：Webhook / 加签密钥 / 启用推送 / 发送测试消息） -->
      <div class="card">
        <div class="card-head">
          <h3>成功推送</h3>
          <div class="spacer"></div>
          <span class="badge" :class="d.enabled ? 'ok' : 'dim'">{{ d.enabled ? '已启用' : '未启用' }}</span>
        </div>
        <div class="card-body">
          <div style="display: flex; flex-direction: column; gap: 12px">
            <FormField label="Webhook">
              <input
                class="input mono"
                v-model="store.config.notify.dingtalk.webhook"
                placeholder="https://oapi.dingtalk.com/robot/send?access_token=…"
              />
            </FormField>
            <FormField label="加签密钥">
              <input class="input mono" type="password" v-model="store.config.notify.dingtalk.secret" placeholder="SEC…" />
            </FormField>
          </div>
          <div class="divider"></div>
          <SwitchRow v-model="store.config.notify.dingtalk.enabled" title="启用推送" />
          <div class="row mt-2">
            <button class="btn primary" @click="testSuccess">发送测试消息</button>
          </div>
        </div>
      </div>

      <!-- 失败推送（原程序 GUI「失败推送」组：Webhook / 加签密钥 / 启用失败推送 / 发送失败推送测试） -->
      <div class="card">
        <div class="card-head">
          <h3>失败推送</h3>
          <div class="spacer"></div>
          <span class="badge" :class="df.enabled ? 'ok' : 'dim'">{{ df.enabled ? '已启用' : '未启用' }}</span>
        </div>
        <div class="card-body">
          <div style="display: flex; flex-direction: column; gap: 12px">
            <FormField label="Webhook">
              <input
                class="input mono"
                v-model="store.config.notify.dingtalk_fail.webhook"
                placeholder="https://oapi.dingtalk.com/robot/send?access_token=…"
              />
            </FormField>
            <FormField label="加签密钥">
              <input class="input mono" type="password" v-model="store.config.notify.dingtalk_fail.secret" placeholder="SEC…" />
            </FormField>
          </div>
          <div class="divider"></div>
          <SwitchRow v-model="store.config.notify.dingtalk_fail.enabled" title="启用失败推送" />
          <div class="row mt-2">
            <button class="btn primary" @click="testFail">发送失败推送测试</button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

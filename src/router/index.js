import { createRouter, createWebHashHistory } from 'vue-router'

/* 导航表（顺序即侧边栏顺序；也用于顶栏面包屑与描述） */
export const NAV = [
  { path: '/overview', name: 'overview', component: () => import('../views/OverviewView.vue'), meta: { label: '工作台', icon: '▦', desc: '运行概况与实时监控' } },
  { path: '/monitor', name: 'monitor', component: () => import('../views/MonitorView.vue'), meta: { label: '监控', icon: '◎', desc: '目标筛选与轮询' } },
  { path: '/estimate', name: 'estimate', component: () => import('../views/EstimateView.vue'), meta: { label: '估价', icon: '¥', desc: '价目表与试算' } },
  { path: '/order', name: 'order', component: () => import('../views/OrderPayView.vue'), meta: { label: '下单支付', icon: '⚡', desc: '赛马会话池 / 收银台与账号 / 订单流水' } },
  { path: '/accounts', name: 'accounts', component: () => import('../views/AccountsView.vue'), meta: { label: '账号与登录', icon: '☺', desc: '账号池与批量登录' } },
  { path: '/dingtalk', name: 'dingtalk', component: () => import('../views/DingtalkView.vue'), meta: { label: '钉钉', icon: '✉', desc: '通知机器人' } },
  { path: '/logs', name: 'logs', component: () => import('../views/LogsView.vue'), meta: { label: '日志', icon: '≡', desc: '实时输出' } },
  { path: '/settings', name: 'settings', component: () => import('../views/SettingsView.vue'), meta: { label: '设置', icon: '⚙', desc: '服务与数据' } },
  { path: '/review', name: 'review', component: () => import('../views/ReviewView.vue'), meta: { label: '抢号核单', icon: '☑', desc: '交易跟进与统计分析', bottom: true } }
]

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    ...NAV,
    // 旧版「支付宝」页已合并进「下单支付」
    { path: '/alipay', redirect: '/order' },
    { path: '/', redirect: '/overview' },
    { path: '/:pathMatch(.*)*', redirect: '/overview' }
  ]
})

export default router

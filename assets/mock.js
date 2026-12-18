/* ============================================================
   px_catch_account 管理台 · 默认数据 / 离线模拟
   首次打开没有后端时，用这里的种子数据把界面撑起来；
   任何操作都会真实改动本地 state 并落 localStorage。
   ============================================================ */
(function () {
  'use strict';
  var PXB = window.PXB;
  var U = PXB.util;

  function defaultConfig() {
    return {
      site: {
        web: 'https://www.pxb7.com',
        api: 'https://api-pc.pxb7.com',
        browser_channel: 'chrome',
        cdp_url: '',
        headers: { 'client_type': '0', 'os_type': '5' }
      },
      target: {
        game_id: '10371', game_name: '三角洲行动', biz_prod: 1, sort_type: '4',
        fresh_window_sec: 300, price_max: 800, price_min: 0, login_filter: 'QQ',
        keyword_include: [], keyword_exclude: ['租号', '共享', '代练', '找回']
      },
      poll: {
        timeout_ms: 6000, interval_ms: 1400, jitter_ms: 600, tabs: 2, page_size: 16,
        warm_pages: 1, cooldown_on_block_sec: 90, list_window_minutes: 5,
        pause_after_success_sec: 300, use_proxy: true, fetch_mode: 'browser',
        browser: { interval_ms: 1400, sessions: 2, page_size: 16, build_timeout_sec: 50, ttl_sec: 60 },
        interleave: { interval_ms: 1400, sessions: 1, page_size: 16, build_timeout_sec: 25, ttl_sec: 60 },
        unlimited: { l3_every_n_rounds: 10 }
      },
      order: {
        channel: 'api', race_accounts: 3, retry_per_account: 2, retry_delay_ms: 120,
        ui_timeout_ms: 25000, dry_run: false, confirm: true, indemnity: false,
        indemnity_free: true, sim_cooldown_days: 1, tra10067_lock_minutes: 45,
        retry_on_risk_ms: 5000, submit_burst: 1, submit_burst_ms: 1500,
        auto_from_hit: true, think_ms: [200, 500]
      },
      pay: {
        mode: 'profile_replay', user_data_dir: './data/alipay_profile',
        headless: true, auto_confirm: true, max_wait_ms: 45000,
        qr_fallback: true, capture_profile: true, capture_seconds: 20
      },
      proxy: {
        enabled: true, per_account: true, ttl_sec: 600, mode: 'api',
        template: '', check_url: 'https://ipinfo.io/json', max_latency_ms: 800,
        pool: { api: '', sessions: 2, target: 2, low_water: 1, max_latency_ms: 1500, ttl_sec: 60 }
      },
      identity: { bindings_path: 'data/account_bindings.json' },
      session_pool: {
        enabled: true, size: 3, warm_enabled: false, warm_timeout_sec: 120, heartbeat_sec: 60,
        max_rebuild_per_slot: 3, rotate_proxy_after_failures: 2,
        proxy_renew_before_sec: 60, renew_check_sec: 15, shadow_slots: true,
        shadow_lead_sec: 90, headless: true, renew_stagger_sec: 60, new_account_warm_sec: 300
      },
      notify: {
        dingtalk: { enabled: true, webhook: '', secret: '', at_mobiles: [] },
        dingtalk_fail: { enabled: false, webhook: '', secret: '', at_mobiles: [] }
      },
      accounts: [
        { name: 'acc_1', phone: '13210810372', enabled: true, storage_state: 'data/pc_state/13210810372.json' },
        { name: 'acc_2', phone: '13220896418', enabled: true, storage_state: 'data/pc_state/13220896418.json' },
        { name: 'acc_3', phone: '17515424761', enabled: true, storage_state: 'data/pc_state/17515424761.json' },
        { name: 'acc_4', phone: '18506577528', enabled: true, storage_state: 'data/pc_state/18506577528.json' }
      ],
      alipay: {
        enabled: true, api: 'https://mclient.alipay.com/wapcashier/api/',
        data_dir: './data/alipay', env_soft_age: 1200, timeout: 12,
        account: '', pin: '', auto_pay: true, test_max_price: 500, cashier_url: ''
      },
      server: { host: '127.0.0.1', port: 8770, db: './data/orders.db' },
      race: {
        enabled: true, pool: '全部 A~E', pool_size: 3, delays_ms: [0, 150, 300], warm_timeout_sec: 15,
        proxy_per_account: true, stop_on_first_success: true, heartbeat_sec: 60,
        max_retry_per_account: 1, total_timeout_ms: 45000
      },
      order_proxy: { enabled: true, verify: true, ttl_sec: 600, test_url: 'https://myip.ipip.net' },
      android: { enabled: false, serial: '', stagger_ms: 120, accounts: [] }
    };
  }

  function defaultPricebook() {
    return {
      "red": [
        {
          "name": "威龙凌霄戍卫",
          "bare": 100,
          "combo": 110
        },
        {
          "name": "红狼蚀金玫瑰",
          "bare": 100,
          "combo": 110
        },
        {
          "name": "露娜黑天际线",
          "bare": 180,
          "combo": 150
        },
        {
          "name": "乌鲁鲁狂怒",
          "bare": 100,
          "combo": 110
        },
        {
          "name": "蛊能天使午夜邮差",
          "bare": 80,
          "combo": 60
        },
        {
          "name": "骇爪水墨云图",
          "bare": 80,
          "combo": 60
        },
        {
          "name": "骇爪维什戴尔",
          "bare": 80,
          "combo": 60
        },
        {
          "name": "牧羊人安魂",
          "bare": 100,
          "combo": 110
        },
        {
          "name": "银翼雷霆之息",
          "bare": 200,
          "combo": 150
        }
      ],
      "gold": [
        {
          "name": "威龙蛟龙特战队",
          "single": 300,
          "combo": 200
        },
        {
          "name": "危险物质",
          "single": 400,
          "combo": 200
        }
      ],
      "knife": [
        {
          "name": "怜悯",
          "single": 200,
          "combo": 110
        },
        {
          "name": "赤枭",
          "single": 250,
          "combo": 150
        },
        {
          "name": "北极星",
          "single": 220,
          "combo": 130
        },
        {
          "name": "影锋",
          "single": 200,
          "combo": 110
        },
        {
          "name": "黑海",
          "single": 200,
          "combo": 110
        },
        {
          "name": "信条",
          "single": 200,
          "combo": 130
        },
        {
          "name": "重塑",
          "single": 120,
          "combo": 90
        },
        {
          "name": "电锯",
          "single": 150,
          "combo": 40
        },
        {
          "name": "龙牙",
          "single": 300,
          "combo": 200
        },
        {
          "name": "坠星者",
          "single": 180,
          "combo": 100
        },
        {
          "name": "暗星",
          "single": 180,
          "combo": 100
        },
        {
          "name": "挽歌",
          "single": 150,
          "combo": 100
        },
        {
          "name": "黑伤",
          "single": 180,
          "combo": 130
        }
      ],
      "weaponSkins": [
        {
          "name": "M250通用机枪-电玩高手S2",
          "price": 50
        },
        {
          "name": "AKM突击步枪-群星",
          "price": 50
        },
        {
          "name": "ASVal突击步枪-悬赏令",
          "price": 50
        },
        {
          "name": "AUG突击步枪-气象感应",
          "price": 20
        },
        {
          "name": "K416突击步枪-命运",
          "price": 20
        },
        {
          "name": "KC17突击步枪-造物纪元",
          "price": 50
        },
        {
          "name": "M4A1突击步枪-棱镜攻势",
          "price": 20
        },
        {
          "name": "M7战斗步枪-棱镜攻势S2",
          "price": 110
        },
        {
          "name": "MK4冲锋枪-疾光魅影",
          "price": 50
        },
        {
          "name": "MP7冲锋枪-电玩高手S2",
          "price": 50
        },
        {
          "name": "QBZ95-1突击步枪-王牌之剑",
          "price": 20
        },
        {
          "name": "SCAR-H战斗步枪-电玩高手",
          "price": 20
        },
        {
          "name": "Vector冲锋枪-美杜莎",
          "price": 20
        },
        {
          "name": "腾龙突击步枪-气象感应",
          "price": 50
        },
        {
          "name": "K437突击步枪-王者之剑",
          "price": 50
        }
      ],
      "liquid": [
        {
          "max": 499000000,
          "label": "0",
          "rate": 1.3
        },
        {
          "max": 799000000,
          "label": "500",
          "rate": 1.5
        },
        {
          "max": 99999000000,
          "label": "800",
          "rate": 1.7
        },
        {
          "max": 9007199254740991,
          "label": "1",
          "rate": 0
        }
      ],
      "discounts": {
        "cannotSecond": 0.9
      },
      "liquidBase": 1.3,
      "brickPremium": 200,
      "combos": []
    };
  }

  function seedAccounts() {
    var pool = { A: [], B: [], C: [], D: [], E: [] };
    var names = ['A', 'B', 'C', 'D', 'E'];
    var out = [];
    var phones = [
      '13210810372', '13220896418', '17515424761', '18506577528',
      '13800001111', '13900002222', '15000003333', '18600004444',
      '17700005555', '19900006666', '15600007777', '13100008888'
    ];
    var states = ['ok', 'ok', 'ok', 'cooling', 'ok', 'frozen', 'ok', 'need_login', 'ok', 'ok', 'ok', 'ok'];
    phones.forEach(function (p, i) {
      var name = 'acc_' + (i + 1);
      pool[names[i % 5]].push(p);
      out.push({
        name: name, phone: p, enabled: i < 4,
        status: states[i] || 'ok',
        cooldownMin: states[i] === 'cooling' ? 12 : 0,
        used: [3, 1, 0, 7, 2, 5, 0, 0, 4, 1, 0, 2][i] || 0,
        loginAgeDays: [3.2, 1.4, 0.9, 4.5, 6.2, 2.0, 8.5, 0, 0.6, 9.4, 1.1, 2.6][i] || 0,
        riskCount: states[i] === 'frozen' ? 3 : 0,
        storage_state: 'data/pc_state/' + p + '.json'
      });
    });
    return out;
  }

  function seedProducts() {
    var now = Date.now();
    var defs = [
      { no: 'SQBYR4444', name: '三角洲行动 满改 M4 账号', price: 380 },
      { no: 'WLXUE2251', name: '红狼全套 + 刀皮 信条', price: 520 },
      { no: 'SPGPN3962', name: '蜂医皮肤 小号 QQ 可换绑', price: 88 },
      { no: 'KJHD9812', name: '赛季通行证 已购 100 级', price: 66 },
      { no: 'ZXCV7712', name: '试玩号 1 小时体验', price: 18 }
    ];
    return defs.map(function (d, i) {
      return {
        id: 'p_' + i, no: d.no, name: d.name, price: d.price,
        time: now - i * 47000, estimate: Math.round(d.price * (1.05 - i * 0.03)),
        status: i === 0 ? 'hit' : 'new'
      };
    });
  }

  function seedEvents() {
    var now = Date.now();
    return [
      { ts: now - 3000, kind: 'hit', text: '命中 SQBYR4444 ¥380 → 估价 ¥410，利润 +¥30' },
      { ts: now - 8000, kind: 'new', text: '新上架 SPGPN3962 ¥88 蜂医皮肤 小号' },
      { ts: now - 15000, kind: 'order', text: '锁单成功 orderId=202612170001 账号 acc_2' },
      { ts: now - 19000, kind: 'pay', text: '协议付款成功 code=0 耗时 1.8s' },
      { ts: now - 26000, kind: 'skip', text: '跳过 WLXUE2251：超出价格上限 ¥800' },
      { ts: now - 31000, kind: 'error', text: '第 1 次列表拉取失败：WAF 挑战，换出口重试' },
      { ts: now - 39000, kind: 'new', text: '新上架 ZXCV7712 ¥18 试玩号' }
    ];
  }

  function seedLogs() {
    var now = Date.now();
    var rows = [
      ['info', '预检通过：代理 API / 账号池 / 支付密码 均就绪'],
      ['info', '监控启动：game 三角洲行动 区间 ¥0 ~ ¥800 间隔 1400ms'],
      ['info', '第 1 轮：拉到 8 条商品，新增 2 条'],
      ['warn', '第 2 轮：WAF 挑战，切换出口重试'],
      ['info', '第 3 轮：拉到 8 条商品，命中 1 条'],
      ['hit', '命中 SQBYR4444 ¥380 利润 +¥30 → 赛马下单'],
      ['info', '赛马池 3 席位起跑，acc_2 率先出单'],
      ['ok', '锁单成功 orderId=202612170001'],
      ['info', 'convert → 收银台链接已生成'],
      ['ok', '协议付款成功 code=0'],
      ['info', '命中已成交 → 监控暂停 5 分钟'],
      ['info', '恢复监控，继续轮询']
    ];
    return rows.map(function (r, i) {
      return { ts: now - (rows.length - i) * 3100, level: r[0], msg: r[1] };
    });
  }

  function defaultLanes() {
    return [
      { name: 'L1', proxy: '112.45.18.20:8000', ready: true, ms: 96 },
      { name: 'L2', proxy: '112.45.18.21:8000', ready: true, ms: 108 },
      { name: 'L3', proxy: '112.45.18.22:8000', ready: true, ms: 121 }
    ];
  }

  function defaultState() {
    return {
      runtime: {
        running: true, paused: false, dryRun: false, since: Date.now() - 42 * 60 * 1000,
        rounds: 1842, roundMs: 286, seen: 168, hits: 5, orders: 4, paid: 3, errors: 2,
        lanes: defaultLanes(),
        p50: 212, p95: 480, n: 1842, sessions: 3, slots: 3,
        latency: [220, 241, 198, 260, 235, 281, 248, 210, 305, 262, 231, 244, 288, 252, 236, 270, 259, 240, 232, 266, 250, 274, 238, 247, 261, 229, 283, 255, 243, 268],
        proxyPool: { size: 2, fastestMs: 96, stats: { ok: 18, fail: 1 } }
      },
      config: defaultConfig(),
      accounts: seedAccounts(),
      pool: { cooldown_minutes: 30, usage: {} },
      products: seedProducts(),
      events: seedEvents(),
      logs: seedLogs(),
      chainLog: [
        { ts: Date.now() - 42000, level: 'i', msg: 'grab_cashier_url() 拿到收银台链接' },
        { ts: Date.now() - 41000, level: 's', msg: '收银台到手：orderId=202612170001 ¥380.00' },
        { ts: Date.now() - 40000, level: 'i', msg: 'Probe：rsaPubKey 392 字符，combinationIndex=0' },
        { ts: Date.now() - 39000, level: 's', msg: '指纹 311 字节 → data/alipay/env_data.json' },
        { ts: Date.now() - 38000, level: 's', msg: 'CK 17 条 → data/alipay/cookies.json' }
      ],
      orders: [
        { orderId: '202612170001', product: 'SQBYR4444', amount: 380, account: 'acc_2', status: 'paid', time: Date.now() - 15000 },
        { orderId: '202612170002', product: 'WLXUE2251', amount: 520, account: 'acc_1', status: 'pending', time: Date.now() - 8000 }
      ],
      pricebook: defaultPricebook(),
      alipay: {
        ckCount: 17, ckAgeMin: 26, envBytes: 311, envAgeMin: 9,
        cashierUrl: 'https://mclient.alipay.com/cashierRoutePay.htm?route_pay_from=h5&init_from=SDKLite&session=DEMO1234567890',
        cashierSavedAt: Date.now() - 3600 * 1000,
        account: '', pin: ''
      },
      dingLog: [
        { ts: Date.now() - 120000, ok: true, text: '[命中] SQBYR4444 ¥380 利润 +¥30' },
        { ts: Date.now() - 100000, ok: true, text: '[付款成功] 202612170001 ¥380.00' }
      ],
      chainRunning: false,
      orderRunning: false,
      warmRunning: false,
      loginRunning: false,
      _ui: { loginPool: 'all', loginSkip: true, loginTimeout: 180, newCat: 'red', bookFilter: 'all' }
    };
  }

  /* ---------------- 初始化：优先 localStorage，否则种子 ---------------- */
  function deepMerge(base, over) {
    if (over === undefined) return base;
    if (base === null || typeof base !== 'object' || Array.isArray(base)) return over;
    if (over === null || typeof over !== 'object' || Array.isArray(over)) return over;
    var out = {};
    Object.keys(base).forEach(function (k) { out[k] = base[k]; });
    Object.keys(over).forEach(function (k) {
      if (over[k] === undefined) return;
      out[k] = Object.prototype.hasOwnProperty.call(base, k) ? deepMerge(base[k], over[k]) : over[k];
    });
    return out;
  }

  function hydrate() {
    var saved = PXB.store.load();
    var base = defaultState();
    if (saved && saved.savedAt && saved.state) {
      // 合并：以默认结构兜底，旧数据覆盖（深合并，保证新加的嵌套键也存在）
      try {
        var s = saved.state;
        base = Object.assign(base, s);
        base.config = deepMerge(defaultConfig(), base.config || {});
      } catch (e) {}
    }
    // 兼容旧值：抓取方式只认 browser / http / unlimited（与原程序 GUI 一致）
    try {
      var fm = base.config.poll.fetch_mode;
      if (fm === 'interleave') base.config.poll.fetch_mode = 'http';
      if (['browser', 'http', 'unlimited'].indexOf(base.config.poll.fetch_mode) < 0) {
        base.config.poll.fetch_mode = 'browser';
      }
      // 对齐桌面端 GUI 的读取优先级：poll[模式].sessions / ttl_sec → proxy.pool.* → 默认值
      var pc = base.config.poll, pp = base.config.proxy && base.config.proxy.pool;
      if (!pp) { pp = base.config.proxy.pool = {}; }
      var mk = (pc.fetch_mode === 'http' || pc.fetch_mode === 'interleave') ? 'interleave' : 'browser';
      if (!pc.browser) pc.browser = {};
      if (!pc.interleave) pc.interleave = {};
      if (!pc.unlimited) pc.unlimited = { l3_every_n_rounds: 10 };
      var ss = (pc[mk] && pc[mk].sessions) || pp.sessions || 3;
      var tt = (pc[mk] && pc[mk].ttl_sec) || pp.ttl_sec || 0;
      pp.sessions = ss; pc.browser.sessions = ss; pc.interleave.sessions = ss;
      pp.ttl_sec = tt; pc.browser.ttl_sec = tt; pc.interleave.ttl_sec = tt;
    } catch (e) {}
    // 旧存档没有 lanes（新增的爬虫就绪席位）：补一份默认值
    try {
      if (!base.runtime) base.runtime = defaultState().runtime;
      if (!Array.isArray(base.runtime.lanes) || !base.runtime.lanes.length) {
        base.runtime.lanes = defaultLanes();
      }
    } catch (e) {}
    // 价目表结构迁移：旧版是数组 [{name,price,keywords}], 现改为原程序 GUI 的结构
    // {red:[{name,bare,combo}], gold/knife/weaponSkins/liquid, discounts:{cannotSecond}}
    try {
      var pb = base.pricebook;
      var def = defaultPricebook();
      if (!pb || typeof pb !== 'object' || Array.isArray(pb)) pb = def;
      ['red', 'gold', 'knife', 'weaponSkins', 'liquid'].forEach(function (k) {
        if (!Array.isArray(pb[k])) pb[k] = def[k];
      });
      if (!pb.discounts || typeof pb.discounts !== 'object' || Array.isArray(pb.discounts)) pb.discounts = { cannotSecond: 0.9 };
      if (typeof pb.discounts.cannotSecond !== 'number') pb.discounts.cannotSecond = 0.9;
      if (typeof pb.liquidBase !== 'number') pb.liquidBase = def.liquidBase;
      if (typeof pb.brickPremium !== 'number') pb.brickPremium = def.brickPremium;
      if (!Array.isArray(pb.combos)) pb.combos = [];
      base.pricebook = pb;
      delete base.rules;
      delete base.blacklist;
      if (!base._ui) base._ui = {};
      if (['red', 'gold', 'knife', 'weaponSkins', 'liquid'].indexOf(base._ui.newCat) < 0) base._ui.newCat = 'red';
      if (!base._ui.bookFilter) base._ui.bookFilter = 'all';
      // 批量预登录页的界面参数（同原 GUI：跳过已有登录态默认勾选、超时默认 180 秒）
      if (typeof base._ui.loginSkip !== 'boolean') base._ui.loginSkip = true;
      if (typeof base._ui.loginTimeout !== 'number') base._ui.loginTimeout = 180;
    } catch (e) {}
    // 赛马默认参数（固定开启，界面不提供勾选框）：每号独立代理 / 包赔优先免费 / 首个成功即停
    try {
      var rc = base.config.race, oc = base.config.order;
      if (!rc.pool) rc.pool = '全部 A~E';
      rc.proxy_per_account = true;
      rc.stop_on_first_success = true;
      oc.indemnity_free = true;
    } catch (e) {}
    // 账号表（对齐 GUI 登录表）的展示字段兜底：登录态已用天数 / 累计风控次数
    try {
      (base.accounts || []).forEach(function (a) {
        if (typeof a.loginAgeDays !== 'number') {
          a.loginAgeDays = Math.min(9.9, Math.round(((a.used || 0) * 0.9 + 1.2) * 10) / 10);
        }
        if (typeof a.riskCount !== 'number') a.riskCount = a.status === 'frozen' ? 3 : 0;
      });
    } catch (e) {}
    PXB.state = base;
    return base;
  }

  /* ---------------- 离线动作：模拟响应 ---------------- */
  var actions = {
    pause: function () { PXB.state.runtime.paused = true; return { ok: true, msg: '监控已暂停' }; },
    resume: function () { PXB.state.runtime.paused = false; PXB.state.runtime.running = true; return { ok: true, msg: '监控已恢复' }; },
    start_monitor: function () {
      var r = PXB.state.runtime;
      r.running = true; r.paused = false;
      if (!r.since || r._stopped) { r.since = Date.now(); }
      r._stopped = false;
      return { ok: true, msg: '监控已启动' };
    },
    stop_monitor: function () {
      var r = PXB.state.runtime;
      r.running = false; r.paused = true; r._stopped = true;
      return { ok: true, msg: '监控已停止' };
    },
    save_config: function () { return { ok: true, msg: '配置已保存（本地）' }; },
    probe: function () {
      if (!PXB.state.alipay.ckCount) return { ok: false, msg: '没有 cookieToken，先跑一次初始化登录' };
      return { ok: true, msg: 'probe 健康：rsaPubKey 392 字符，combinationIndex=0（未提交密码）' };
    },
    fetch_env: function () {
      PXB.state.alipay.envBytes = 311; PXB.state.alipay.envAgeMin = 0;
      return { ok: true, msg: '指纹 311 字节 → data/alipay/env_data.json（CK 顺带刷新 17 条）' };
    },
    init_login: function () {
      PXB.state.alipay.ckCount = 17; PXB.state.alipay.ckAgeMin = 0;
      return { ok: true, msg: '登录成功（含收银台 cookie）CK 17 条已保存' };
    },
    sim_order: function () {
      var now = Date.now();
      PXB.state.alipay.cashierUrl = 'https://mclient.alipay.com/cashierRoutePay.htm?route_pay_from=h5&init_from=SDKLite&session=SIM' + Math.random().toString(36).slice(2, 14).toUpperCase();
      PXB.state.alipay.cashierSavedAt = now;
      PXB.state.alipay.envBytes = 311; PXB.state.alipay.envAgeMin = 0;
      PXB.state.alipay.ckCount = 17; PXB.state.alipay.ckAgeMin = 0;
      return { ok: true, msg: '模拟下单完成：链接已回填，CK 17 条，指纹 311 字节' };
    },
    full_chain: function (payload) {
      var autoPay = payload && payload.autoPay;
      if (autoPay) return { ok: true, msg: '完整链路完成：已生成收银台并自动付款（真扣钱需在真实环境）' };
      return { ok: true, msg: '完整链路完成：收银台链接已生成（未付款）' };
    },
    protocol_pay: function () { return { ok: true, msg: '协议付款成功 code=0' }; },
    warm_pool: function () {
      var n = (PXB.state.config.race && PXB.state.config.race.pool_size) || 3;
      return { ok: true, msg: '赛马会话池预热完成：' + n + ' 个席位就绪' };
    },
    ding_test: function () { return { ok: true, msg: '钉钉测试消息已发送' }; },
    ding_test_fail: function () { return { ok: true, msg: '失败推送测试消息已发送' }; },
    ding_send: function () { return { ok: true, msg: '钉钉消息已发送' }; },
    export_excel: function () { return { ok: true, msg: '已导出 Excel（真实环境）' }; },
    import_accounts: function (payload) {
      var text = String((payload && payload.text) || '');
      var phones = text.split(/[\s,;，；]+/).filter(function (x) { return /^1\d{10}$/.test(x); });
      var acc = PXB.state.accounts;
      var added = 0;
      phones.forEach(function (p) {
        if (acc.some(function (a) { return a.phone === p; })) return;
        acc.push({ name: 'acc_' + (acc.length + 1), phone: p, enabled: true, status: 'need_login', cooldownMin: 0, used: 0, storage_state: 'data/pc_state/' + p + '.json' });
        added++;
      });
      return { ok: added > 0, msg: added ? ('导入 ' + added + ' 个号码') : '没有新的有效号码' };
    },
    trial_quote: function (payload) {
      var title = String((payload && payload.title) || '').trim();
      if (!title) return { ok: false, msg: '先粘贴一段账号标题' };
      var book = PXB.state.pricebook || {};
      var cats = [
        { key: 'red', label: '红皮', price: 'bare' },
        { key: 'gold', label: '金皮', price: 'single' },
        { key: 'knife', label: '刀皮', price: 'single' },
        { key: 'weaponSkins', label: '砖皮', price: 'price' }
      ];
      var total = 0, hits = 0, lines = [];
      cats.forEach(function (c) {
        (book[c.key] || []).forEach(function (it) {
          if (!it || !it.name) return;
          if (title.indexOf(it.name) >= 0) {
            var p = Number(it[c.price] || 0);
            total += p; hits++;
            lines.push('· ' + c.label + '「' + it.name + '」 ¥' + p.toFixed(2));
          }
        });
      });
      if (title.indexOf('不可二次') >= 0) {
        var d = (book.discounts && Number(book.discounts.cannotSecond)) || 1;
        if (d !== 1) { total = total * d; lines.push('· 不可二次实名：×' + d.toFixed(2)); }
      }
      if (!hits) {
        lines.push('未命中价目表条目（该商品会被跳过）');
        return { ok: true, msg: '未命中价目表：无法估值', data: { hit: false, price: 0, detail: lines.join('\n') } };
      }
      lines.push('合计：¥' + total.toFixed(2));
      return { ok: true, msg: '试算完成', data: { hit: true, price: total, detail: lines.join('\n') } };
    }
  };

  /* 离线动作执行（带轻微延迟，模拟真实往返） */
  function run(action, payload) {
    return new Promise(function (resolve) {
      setTimeout(function () {
        var fn = actions[action];
        if (!fn) return resolve({ ok: true, msg: '已执行：' + action });
        try { resolve(fn(payload)); }
        catch (e) { resolve({ ok: false, msg: String(e && e.message || e) }); }
      }, 160 + Math.random() * 240);
    });
  }

  PXB.defaultConfig = defaultConfig;
  PXB.defaultPricebook = defaultPricebook;
  PXB.hydrate = hydrate;
  PXB.mock = { run: run, actions: actions };
})();

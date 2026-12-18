/* ============================================================
   px_catch_account 管理台 · 视图层（纯 HTML 字符串渲染）
   app.js 负责事件委托、数据绑定、画布绘制
   ============================================================ */
(function () {
  'use strict';
  var PXB = window.PXB;
  var U = PXB.util;
  var esc = U.esc, fmtMoney = U.fmtMoney, fmtNum = U.fmtNum, fmtDur = U.fmtDur, fmtTime = U.fmtTime;

  /* ---------------- 小组件 ---------------- */
  function stat(label, value, sub, cls) {
    return '<div class="stat ' + (cls || '') + '"><div class="k">' + esc(label) + '</div>' +
      '<div class="v">' + value + '</div>' +
      (sub ? '<div class="s">' + sub + '</div>' : '') + '</div>';
  }
  function badge(text, cls) { return '<span class="badge ' + (cls || '') + '">' + esc(text) + '</span>'; }
  function field(label, inner, hint, span) {
    return '<div class="field' + (span ? ' span-2' : '') + '"><label>' + esc(label) + '</label>' + inner +
      (hint ? '<div class="hint">' + esc(hint) + '</div>' : '') + '</div>';
  }
  function input(path, extra) {
    var st = PXB.state;
    var v = U.pick(st, path, '');
    return '<input class="input mono" data-bind="' + esc(path) + '" value="' + esc(v) + '" ' + (extra || '') + '>';
  }
  function numInput(path, extra) {
    var v = U.pick(PXB.state, path, 0);
    return '<input class="input mono" type="number" data-bind="' + esc(path) + '" data-num="1" value="' + esc(v) + '" ' + (extra || '') + '>';
  }
  function switchRow(title, desc, path) {
    var on = !!U.pick(PXB.state, path, false);
    return '<div class="switch-row"><div><div class="t">' + esc(title) + '</div>' +
      (desc ? '<div class="d">' + esc(desc) + '</div>' : '') + '</div>' +
      '<label class="switch"><input type="checkbox" data-bind="' + esc(path) + '" data-bool="1" ' + (on ? 'checked' : '') + '><i></i></label></div>';
  }
  function selectPath(path, options, extra) {
    var cur = String(U.pick(PXB.state, path, ''));
    var html = '<select class="select" data-bind="' + esc(path) + '" ' + (extra || '') + '>';
    options.forEach(function (o) {
      var v = Array.isArray(o) ? o[0] : o, l = Array.isArray(o) ? o[1] : o;
      html += '<option value="' + esc(v) + '"' + (String(v) === cur ? ' selected' : '') + '>' + esc(l) + '</option>';
    });
    return html + '</select>';
  }
  function empty(text) { return '<div class="empty"><span class="big">◌</span>' + esc(text || '暂无数据') + '</div>'; }

  /* 代理提取 URL → IP 时效（秒）。移植自 pxb7/net/proxypool.py::ttl_from_api：
     只有 time 参数按「分钟」解释（time=30 → 1800s），其它参数名按秒。 */
  function ttlFromApi(api) {
    try {
      var s = String(api || '');
      var qi = s.indexOf('?');
      if (qi < 0) return null;
      var qs = s.slice(qi + 1).split('#')[0].split('&');
      var q = {};
      qs.forEach(function (kv) {
        var i = kv.indexOf('=');
        if (i < 0) return;
        var k = decodeURIComponent(kv.slice(0, i));
        if (!(k in q)) q[k] = decodeURIComponent(kv.slice(i + 1));
      });
      var keys = ['time', 'ttl', 'expire', 'valid', 'life', 'minute', 'min', 'duration', 'alive'];
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        if (!(k in q) || q[k] === '') continue;
        var v = parseFloat(q[k]);
        if (!isFinite(v) || v <= 0) continue;
        if (k === 'time' && v < 1000) return v * 60;
        return v;
      }
    } catch (e) {}
    return null;
  }

  function logLevelCls(l) {
    var m = String(l || '').toLowerCase();
    if (m === 'error' || m === 'e' || m === 'bad') return 'e';
    if (m === 'warn' || m === 'w' || m === 'warning') return 'w';
    if (m === 'ok' || m === 'success' || m === 's') return 's';
    return 'i';
  }
  function renderLogs(rows, opts) {
    if (!rows || !rows.length) return empty('暂无日志');
    return rows.map(function (r) {
      var lv = logLevelCls(r.level);
      var label = lv === 'e' ? 'ERR' : lv === 'w' ? 'WARN' : lv === 's' ? 'OK' : 'INFO';
      return '<div class="log-line ' + lv + '"><span class="tm">' + fmtTime(r.ts) + '</span>' +
        '<span class="lv ' + lv + '">' + label + '</span><span class="tx">' + esc(r.msg) + '</span></div>';
    }).join('');
  }

  /* ============================================================
     1. 总览
     ============================================================ */
  function overview() {
    var st = PXB.state, rt = st.runtime, cfg = st.config;
    var running = rt.running && !rt.paused;
    var uptime = rt.running ? (Date.now() - rt.since) / 1000 : 0;
    var al = st.alipay || {};
    var paidRate = rt.orders ? Math.round((rt.paid / rt.orders) * 100) : 0;

    var html = '';
    // —— 工作台头部 ——
    html += '<div class="page-head"><h2>工作台</h2><div class="desc">运行与监控概况 · 数据每 2 秒刷新</div><div class="spacer"></div>' +
      '<button class="btn ' + (rt.paused ? 'ok' : 'ghost') + '" data-act="' + (rt.paused ? 'resume' : 'pause') + '">' +
      (rt.paused ? '▶ 恢复监控' : '⏸ 暂停监控') + '</button>' +
      '<button class="btn primary" data-act="open_monitor">进入监控</button></div>';

    // —— 运行概览 ——
    html += '<div class="sec"><div class="sec-head"><h3>运行概览</h3><span class="sub">当前运行状态与核心计数</span><div class="spacer"></div>' +
      badge(running ? '运行中' : (rt.paused ? '已暂停' : '已停止'), running ? 'ok' : (rt.paused ? 'warn' : 'bad')) + '</div>' +
      '<div class="sec-body"><div class="grid metrics">' +
      stat('运行状态', running ? '运行中' : (rt.paused ? '已暂停' : '已停止'), '已运行 ' + fmtDur(uptime), running ? 'ok' : (rt.paused ? 'warn' : 'bad')) +
      stat('轮询次数', fmtNum(rt.rounds), '单轮 ' + (rt.roundMs || 0) + ' ms', 'acc') +
      stat('命中', fmtNum(rt.hits), '新上架 ' + fmtNum(rt.seen), 'acc') +
      stat('锁单', fmtNum(rt.orders), '已支付 ' + fmtNum(rt.paid), 'acc') +
      stat('已支付', fmtNum(rt.paid), '支付率 ' + paidRate + '%', 'ok') +
      stat('错误', fmtNum(rt.errors), '累计错误计数', rt.errors ? 'bad' : '') +
      '</div></div></div>';

    // —— 实时概况 ——
    html += '<div class="sec"><div class="sec-head"><h3>实时概况</h3><span class="sub">延迟 / 会话 / 支付宝资源快照</span></div>' +
      '<div class="sec-body"><div class="grid metrics">' +
      stat('新上架', fmtNum(rt.seen), '累计看到', 'acc') +
      stat('轮询延迟 p50', (rt.p50 || 0) + ' ms', 'p95 ' + (rt.p95 || 0) + ' ms', rt.p50 > 800 ? 'bad' : rt.p50 > 500 ? 'warn' : 'acc') +
      stat('会话池', (rt.slots || 0) + ' / ' + (rt.sessions || 0), '席位就绪', 'acc') +
      stat('代理池', (rt.proxyPool ? rt.proxyPool.size : 0) + ' 个', '最快 ' + (rt.proxyPool && rt.proxyPool.fastestMs ? rt.proxyPool.fastestMs + ' ms' : '-'), '') +
      stat('支付宝 CK', al.ckCount ? (al.ckCount + ' 条') : '未初始化', al.ckCount ? ('更新于 ' + (al.ckAgeMin || 0) + ' 分钟前') : '先点「初始化登录」', al.ckCount ? 'acc' : 'warn') +
      stat('设备指纹', al.envBytes ? (al.envBytes + ' B') : '未抓取', al.envBytes ? ((al.envAgeMin || 0) + ' 分钟前') : '需要真收银台页', al.envBytes ? 'acc' : 'warn') +
      '</div></div></div>';

    // —— 趋势 + 关键配置 ——
    html += '<div class="grid cols-2" style="margin-bottom:16px">';
    html += '<div class="sec" style="margin-bottom:0"><div class="sec-head"><h3>轮询延迟趋势</h3><span class="sub">p50（最近 30 轮）</span><div class="spacer"></div>' +
      '<span class="badge ' + (rt.p50 > 800 ? 'bad' : rt.p50 > 500 ? 'warn' : 'ok') + '">' + (rt.p50 || 0) + ' ms</span></div>' +
      '<div class="sec-body"><canvas class="spark big" id="sparkMain"></canvas>' +
      '<div class="row mt-2 dim small"><span>30 轮前</span><div class="spacer"></div><span>现在</span></div></div></div>';

    html += '<div class="sec" style="margin-bottom:0"><div class="sec-head"><h3>关键配置</h3><span class="sub">当前运行的参数快照</span><div class="spacer"></div>' +
      '<button class="btn ghost sm" data-act="open_monitor">去修改</button></div><div class="sec-body" style="padding:10px 0 6px">' +
      '<div class="table-wrap" style="max-height:none"><table class="tbl"><thead><tr><th>项目</th><th>当前值</th><th>说明</th></tr></thead><tbody>' +
      '<tr><td>目标游戏</td><td>' + esc(cfg.target.game_name) + ' <span class="mono dim">#' + esc(cfg.target.game_id) + '</span></td><td class="dim">价格区间 ' + fmtMoney(cfg.target.price_min) + ' ~ ' + fmtMoney(cfg.target.price_max) + '</td></tr>' +
      '<tr><td>轮询</td><td>' + cfg.poll.interval_ms + ' ms / 并发 ' + cfg.poll.tabs + '</td><td class="dim">' + esc(cfg.poll.fetch_mode) + '</td></tr>' +
      '<tr><td>下单通道</td><td>' + esc(cfg.order.channel) + '</td><td class="dim">' + (cfg.order.dry_run ? '干跑' : '真实下单') + '</td></tr>' +
      '<tr><td>赛马会话池</td><td>' + cfg.race.pool_size + ' 席位</td><td class="dim">自动付款 ' + (cfg.alipay.auto_pay ? '开启' : '关闭') + '</td></tr>' +
      '<tr><td>钉钉通知</td><td>' + (cfg.notify.dingtalk.enabled ? '开启' : '关闭') + '</td><td class="dim">' + (cfg.notify.dingtalk.webhook ? '已配置 webhook' : '未配置') + '</td></tr>' +
      '</tbody></table></div></div></div>';
    html += '</div>';

    // —— 最近事件 + 系统状态 ——
    html += '<div class="grid cols-2" style="margin-bottom:16px">';
    html += '<div class="card"><div class="card-head"><h3>最近事件</h3><div class="spacer"></div>' +
      '<span class="sub">' + st.events.length + ' 条</span></div><div class="events" id="overviewEvents">' +
      (st.events.slice(0, 9).map(function (e) {
        return '<div class="ev ' + esc(e.kind) + '"><span class="tm">' + fmtTime(e.ts) + '</span>' +
          '<span class="kd">' + esc({ hit: '命中', new: '上架', order: '锁单', pay: '支付', skip: '跳过', error: '错误' }[e.kind] || e.kind) + '</span>' +
          '<span class="tx">' + esc(e.text) + '</span></div>';
      }).join('') || empty('暂无事件')) + '</div></div>';

    var health = [];
    health.push(['代理 API', cfg.proxy.enabled, '已启用 · ' + cfg.proxy.mode]);
    health.push(['下单代理', cfg.order_proxy.enabled, '已启用 · ' + cfg.order_proxy.ttl_sec + 's']);
    health.push(['赛马会话池', cfg.session_pool.enabled, cfg.session_pool.size + ' 席位']);
    health.push(['自动付款', cfg.alipay.auto_pay, cfg.pay.headless ? '无头模式' : '有头模式']);
    health.push(['钉钉通知', cfg.notify.dingtalk.enabled, cfg.notify.dingtalk.webhook ? '已配置 webhook' : '未配置 webhook']);
    health.push(['干跑模式', cfg.order.dry_run, cfg.order.dry_run ? '只监控不下单' : '正常下单']);

    html += '<div class="card"><div class="card-head"><h3>系统状态</h3><div class="spacer"></div>' +
      '<span class="badge ' + (PXB.api.state.online ? 'ok' : 'dim') + '">' + (PXB.api.state.online ? '已连接后端' : '离线演示') + '</span></div>' +
      '<div class="card-body" style="padding-top:4px">' +
      health.map(function (h) {
        return '<div class="switch-row"><div><div class="t">' + esc(h[0]) + '</div><div class="d">' + esc(h[2]) + '</div></div>' +
          badge(h[1] ? '启用' : '关闭', h[1] ? 'ok' : 'dim') + '</div>';
      }).join('') + '</div></div>';
    html += '</div>';

    // —— 快捷操作 ——
    html += '<div class="sec"><div class="sec-head"><h3>快捷操作</h3><span class="sub">常用动作一键直达</span></div>' +
      '<div class="sec-body"><div class="row">' +
      '<button class="btn primary" data-act="start_monitor">▶ 启动监控</button>' +
      '<button class="btn" data-act="pause">⏸ 暂停</button>' +
      '<button class="btn" data-act="resume">▶ 恢复</button>' +
      '<button class="btn" data-act="sim_order">🎲 模拟下单取链接</button>' +
      '<button class="btn" data-act="full_chain">一键完整链路</button>' +
      '<button class="btn" data-act="probe">probe 验证</button>' +
      '<button class="btn ghost" data-act="warm_pool">预热会话池</button>' +
      '</div></div></div>';
    return html;
  }

  /* ============================================================
     2. 监控
     ============================================================ */
  function monitor() {
    var st = PXB.state, cfg = st.config, rt = st.runtime;
    var html = '';
    html += '<div class="page-head"><h2>监控</h2><div class="desc">目标筛选 / 轮询参数 / 最新上架 / 实时事件</div><div class="spacer"></div>' +
      '<button class="btn primary" data-act="start_monitor">▶ 启动监控</button>' +
      '<button class="btn" data-act="pause">⏸ 暂停</button>' +
      '<button class="btn" data-act="resume">▶ 恢复</button>' +
      '<button class="btn danger" data-act="stop_monitor">■ 停止</button></div>';

    html += '<div class="grid cols-2">';
    // 监控参数 —— 字段照搬桌面端 studio.py::_tab_monitor 的「监控参数」组
    var lf = String(cfg.target.login_filter || '');
    var lfNorm = (lf === 'ANY' || lf === 'QQ' || lf === '微信' || lf === 'STEAM') ? lf : (lf === 'WX' ? 'QQ' : 'ANY');
    var lfSel = '<select class="select" data-bind="config.target.login_filter">' +
      ['ANY', 'QQ', '微信', 'STEAM'].map(function (o) {
        return '<option value="' + o + '"' + (lfNorm === o ? ' selected' : '') + '>' + o + '</option>';
      }).join('') + '</select>';
    var winMin = Math.max(1, Math.round((Number(cfg.target.fresh_window_sec) || 300) / 60));
    html += '<div class="card"><div class="card-head"><h3>监控参数</h3><div class="spacer"></div>' +
      '<button class="btn ghost sm" data-act="save_config">💾 保存配置</button></div><div class="card-body">' +
      '<div class="form-grid">' +
      field('gameId', numInput('config.target.game_id', 'min="1" max="999999"')) +
      field('价格上限 ¥', numInput('config.target.price_max', 'min="0" max="10000000"')) +
      field('时间窗口', '<input class="input mono" type="number" min="1" max="1440" step="1" data-bind="config.target.fresh_window_sec" data-scale="60" value="' + winMin + '">', '单位：分钟') +
      field('登录区', lfSel) +
      field('轮询间隔', numInput('config.poll.interval_ms', 'min="200" max="60000"'), '单位：ms') +
      field('每页条数', numInput('config.poll.page_size', 'min="1" max="30"')) +
      field('L3 每几轮翻一次', numInput('config.poll.unlimited.l3_every_n_rounds', 'min="1" max="100"'),
        '单位：轮（仅不限量套餐生效：1=每轮都翻；10=每 10 轮翻一次，省采样抓新货）') +
      field('只显示上架', numInput('config.poll.list_window_minutes', 'min="0" max="240"'),
        '单位：分钟（0 = 不限，调试用：只把最近 N 分钟内的号显示在下面）') +
      '</div>' +
      '<div class="divider"></div>' +
      switchRow('命中即自动下单（利润 > 0）', '利润为正就抢；赛马池必须已预热', 'config.order.auto_from_hit') +
      '<div class="hintline">注：保存时 轮询间隔 / 每页条数 / 会话数 / IP 有效期 会同步写入 browser 与 interleave 两段。</div>' +
      '</div></div>';

    // 代理池与统计 —— 字段与选项严格照搬桌面端 studio.py 的「代理池」组 + 「统计」组
    var fm = String(cfg.poll.fetch_mode || 'browser');
    var mk = (fm === 'http' || fm === 'interleave') ? 'interleave' : 'browser';
    var mSess = (cfg.poll[mk] && cfg.poll[mk].sessions) || (cfg.proxy.pool && cfg.proxy.pool.sessions) || 3;
    var mTtl = (cfg.poll[mk] && cfg.poll[mk].ttl_sec) || (cfg.proxy.pool && cfg.proxy.pool.ttl_sec) || 0;
    var apiText = (cfg.proxy.pool && cfg.proxy.pool.api) || '';
    var autoTtl = ttlFromApi(apiText);
    var ttlHint;
    if (mTtl) ttlHint = '手填 ' + mTtl + 's（' + Math.round(mTtl / 60) + ' 分钟）';
    else if (autoTtl) ttlHint = '自动：' + Math.round(autoTtl) + 's（' + Math.round(autoTtl / 60) + ' 分钟）';
    else ttlHint = 'URL 无时效参数 → 请手填';

    // 顶部「就绪席位」小卡片 + 每个 lane 的代理 IP（同下单页 赛马会话池 顶部的就绪席位样式）
    var lanes = Array.isArray(rt.lanes) ? rt.lanes : [];
    var lanesReady = lanes.filter(function (l) { return l && l.ready; }).length;
    var laneHtml = lanes.map(function (l) {
      l = l || {};
      var ready = !!l.ready;
      return '<div class="lane">' +
        '<span class="lane-name mono">' + esc(l.name || '-') + '</span>' +
        '<span class="lane-ip mono">' + esc(l.proxy || '直连') + '</span>' +
        (l.ms ? '<span class="lane-ms mono">' + Math.round(l.ms) + 'ms</span>' : '') +
        badge(ready ? '就绪' : '预热中', ready ? 'ok' : 'warn') + '</div>';
    }).join('') || '<div class="dim2 small">暂无 lane 数据</div>';

    html += '<div class="card"><div class="card-head"><h3>代理池与统计</h3><div class="spacer"></div>' +
      '<span class="head-stat">轮次 ' + fmtNum(rt.rounds) + ' ｜ 命中 ' + fmtNum(rt.hits) +
      ' ｜ 错误 ' + fmtNum(rt.errors) + ' ｜ 上次 ' + (rt.roundMs || 0) + 'ms ｜ 去重 ' + fmtNum(rt.seen || 0) + '</span></div>' +
      '<div class="card-body">' +
      '<div class="lanes-top">' +
      stat('就绪席位', lanesReady + ' / ' + lanes.length, '爬虫代理',
        lanes.length && lanesReady === lanes.length ? 'ok' : 'warn') +
      '<div class="lanes-list">' + laneHtml + '</div>' +
      '</div>' +
      '<div class="divider"></div>' +
      '<div class="form-grid">' +
      field('提取接口',
        '<input class="input mono" data-bind="config.proxy.pool.api" value="' + esc(apiText) + '" placeholder="代理提取 API 链接">', '', true) +
      field('会话数', numInput('config.proxy.pool.sessions', 'min="1" max="10"'), '范围 1 ~ 10') +
      field('IP 有效期', numInput('config.proxy.pool.ttl_sec', 'min="0" max="7200" step="60"'),
        '0 = 自动解析 · ' + ttlHint) +
      field('抓取方式', selectPath('config.poll.fetch_mode', [
        ['browser', '按量计算模式（浏览器）'],
        ['http', '多线程交错模式（3 会话轮转）'],
        ['unlimited', '不限量套餐（3 层 + 每 IP 24 次换）']
      ])) +
      '</div>' +
      switchRow('启用代理', '只影响监控爬虫是否走代理；下单席位（预热池）的代理由 order_proxy 段独立控制', 'config.poll.use_proxy') +
      '</div></div>';
    html += '</div>';

    // 最新上架
    html += '<div class="card mt-2"><div class="card-head"><h3>最新上架（实时）</h3><div class="spacer"></div>' +
      '<span class="sub">' + st.products.length + ' 条</span>' +
      '<button class="btn ghost sm" data-act="open_estimate">去估价 →</button></div>' +
      '<div class="table-wrap"><table class="tbl"><thead><tr>' +
      '<th>时间</th><th>编号</th><th>名称</th><th class="num">挂售价</th><th class="num">估价</th><th>状态</th></tr></thead><tbody>' +
      (st.products.length ? st.products.map(function (p) {
        var cls = p.status === 'hit' ? 'vio' : p.status === 'skip' ? 'dim' : 'acc';
        var label = p.status === 'hit' ? '命中' : p.status === 'skip' ? '跳过' : '新上架';
        return '<tr><td class="mono dim">' + fmtTime(p.time) + '</td><td class="mono">' + esc(p.no) + '</td>' +
          '<td class="grow">' + esc(p.name) + '</td><td class="num">' + fmtMoney(p.price) + '</td>' +
          '<td class="num">' + fmtMoney(p.estimate) + '</td><td>' + badge(label, cls) + '</td></tr>';
      }).join('') : '<tr><td colspan="6">' + empty('还没有上架数据') + '</td></tr>') +
      '</tbody></table></div></div>';

    // 事件流
    html += '<div class="card mt-2"><div class="card-head"><h3>事件流</h3><div class="spacer"></div>' +
      '<button class="btn ghost sm" data-act="clear_events">清空</button></div>' +
      '<div class="events" style="max-height:320px">' +
      (st.events.length ? st.events.map(function (e) {
        return '<div class="ev ' + esc(e.kind) + '"><span class="tm">' + fmtTime(e.ts) + '</span>' +
          '<span class="kd">' + esc({ hit: '命中', new: '上架', order: '锁单', pay: '支付', skip: '跳过', error: '错误' }[e.kind] || e.kind) + '</span>' +
          '<span class="tx">' + esc(e.text) + '</span></div>';
      }).join('') : empty('暂无事件')) + '</div></div>';
    return html;
  }

  /* ============================================================
     3. 估价
     ============================================================ */
  function estimate() {
    var st = PXB.state;
    var book = (st.pricebook && typeof st.pricebook === 'object' && !Array.isArray(st.pricebook)) ? st.pricebook : {};
    var cats = [
      { name: '红皮', key: 'red', field: 'bare', combo: true },
      { name: '金皮', key: 'gold', field: 'single', combo: true },
      { name: '刀皮', key: 'knife', field: 'single', combo: true },
      { name: '砖皮', key: 'weaponSkins', field: 'price', combo: false },
      { name: '流动资产', key: 'liquid', field: 'rate', combo: false }
    ];
    var ui = st._ui || {};
    var filter = ui.bookFilter || 'all';
    var disc = (book.discounts && typeof book.discounts.cannotSecond === 'number') ? book.discounts.cannotSecond : 0.9;

    var html = '';
    html += '<div class="page-head"><h2>估价</h2><div class="desc">手动试算 / 价目表</div></div>';

    // ── ① 手动试算（置于价目表上方，同原程序 GUI）──
    html += '<div class="card"><div class="card-head"><h3>手动试算</h3><span class="sub">粘贴螃蟹账号标题，验证价目表准不准</span></div><div class="card-body">' +
      '<textarea class="textarea" id="trialTitle" rows="4" placeholder="把螃蟹商品页的标题整段粘进来，例如：\n总资产：137.2M，哈夫币：707W，红皮1，刀皮3，传说武器36，史诗武器46，烽火60级…\n【干员皮肤7】威龙凌霄戍卫…【近战皮肤3】处刑者、坠星者、黑鹰…【QQ登录】【不可二次实名】"></textarea>' +
      '<div class="row mt-2">' +
      '<button class="btn primary" data-act="trial_quote">▶ 开始试算</button>' +
      '<button class="btn ghost" data-act="trial_sample">填入示例</button>' +
      '<button class="btn ghost" data-act="trial_clear">清空</button>' +
      '</div>' +
      '<div class="trial-res mt-3">' +
      '<div class="trial-price"><div class="v" id="trialPrice">—</div><div class="s" id="trialSub">点「开始试算」出价</div></div>' +
      '<pre class="trial-detail" id="trialDetail">明细：逐项计价、识别到的属性、未收录提醒</pre>' +
      '</div>' +
      '</div></div>';

    // ── ② 价目表 ──
    var rowsHtml = [];
    var shown = 0;
    cats.forEach(function (c) {
      if (filter !== 'all' && filter !== c.key) return;
      var arr = Array.isArray(book[c.key]) ? book[c.key] : [];
      arr.forEach(function (it, idx) {
        it = it || {};
        var nameVal = c.key === 'liquid' ? (it.label || '') : (it.name || '');
        var priceVal = it[c.field] == null ? '' : it[c.field];
        var comboCell = c.combo
          ? '<input class="input mono" type="number" data-bind="pricebook.' + c.key + '.' + idx + '.combo" data-num="1" value="' + esc(it.combo == null ? '' : it.combo) + '">'
          : '<span class="dim2">—</span>';
        rowsHtml.push('<tr>' +
          '<td style="width:28px"><input type="checkbox" class="book-sel" data-cat="' + c.key + '" data-idx="' + idx + '"></td>' +
          '<td>' + esc(c.name) + '</td>' +
          '<td><input class="input" data-bind="pricebook.' + c.key + '.' + idx + '.' + (c.key === 'liquid' ? 'label' : 'name') + '" value="' + esc(nameVal) + '"></td>' +
          '<td style="width:120px"><input class="input mono" type="number" data-bind="pricebook.' + c.key + '.' + idx + '.' + c.field + '" data-num="1" value="' + esc(priceVal) + '"></td>' +
          '<td style="width:120px">' + comboCell + '</td>' +
          '</tr>');
        shown++;
      });
    });

    html += '<div class="card mt-2"><div class="card-head"><h3>价目表</h3><span class="sub">单价 = 裸号价；组合价 = 多个同类道具打包时的价</span><div class="spacer"></div>' +
      '<span class="head-ctl"><span class="dim small">不可二次</span><span class="dim2">×</span>' +
      '<input class="input mono" style="width:74px;height:26px;padding:0 6px" type="number" min="0.30" max="1" step="0.01" data-bind="pricebook.discounts.cannotSecond" data-num="1" value="' + Number(disc).toFixed(2) + '" title="标「不可二次实名」的号按这个系数打折；1.00 = 不打折。改完立即生效，试算马上生效。">' +
      '</span>' +
      '<button class="btn sm" data-act="book_import" title="从外部 JSON 导入整张价目表（红皮 / 金皮 / 刀皮 / 砖皮 / 流动资产 + 折扣）">导入 JSON</button>' +
      '<button class="btn sm" data-act="book_export" title="把当前价目表存成 JSON，可直接改完再导入">导出 JSON</button>' +
      '</div>' +
      '<div class="card-body" style="padding-bottom:0"><div class="row" style="margin-bottom:10px">' +
      '<span class="dim small">新增分类</span>' +
      selectPath('_ui.newCat', [['red', '红皮'], ['gold', '金皮'], ['knife', '刀皮'], ['weaponSkins', '砖皮'], ['liquid', '流动资产']], 'style="width:110px"') +
      '<button class="btn sm" data-act="book_add">＋ 添加道具</button>' +
      '<button class="btn sm" data-act="book_del_selected">－ 删除选中</button>' +
      '<div class="spacer"></div>' +
      '<span class="dim small">筛选</span>' +
      selectPath('_ui.bookFilter', [['all', '全部'], ['red', '红皮'], ['gold', '金皮'], ['knife', '刀皮'], ['weaponSkins', '砖皮'], ['liquid', '流动资产']], 'style="width:110px" data-rerender="1"') +
      '<button class="btn sm" data-act="book_save">保存价目表</button>' +
      '<button class="btn sm" data-act="book_reset">恢复引擎默认</button>' +
      '</div></div>' +
      '<div class="table-wrap" style="max-height:460px"><table class="tbl"><thead><tr>' +
      '<th></th><th>分类</th><th>道具名</th><th class="num">单价 ¥</th><th class="num">组合价 ¥</th>' +
      '</tr></thead><tbody>' + (rowsHtml.join('') || '<tr><td colspan="5">' + empty('暂无道具') + '</td></tr>') +
      '</tbody></table></div>' +
      '<div class="dim small" style="padding:8px 16px">共 ' + shown + ' 项</div>' +
      '</div>';

    return html;
  }

  /* ============================================================
     4. 下单
     ============================================================ */
  /* ============================================================
     4. 下单支付（下单 + 支付宝合并，字段对齐原程序 GUI）
     ============================================================ */
  function orderPay() {
    var st = PXB.state, cfg = st.config, al = st.alipay;
    var agoText = function (ts) {
      if (!ts) return '';
      var m = Math.round((Date.now() - ts) / 60000);
      if (m < 1) return '刚刚';
      if (m < 60) return m + ' 分钟前';
      return Math.round(m / 60) + ' 小时前';
    };
    var sess = (String(al.cashierUrl || '').split('session=')[1] || '').slice(0, 14);
    var linkSub = al.cashierUrl
      ? ('session ' + (sess || '—') + (al.cashierSavedAt ? ' · ' + agoText(al.cashierSavedAt) : ''))
      : '点「模拟下单取链接」获取';

    var html = '';
    html += '<div class="page-head"><h2>下单支付</h2><div class="desc">赛马会话池 → 收银台与账号 → 链路日志 → 订单流水</div></div>';

    // 顶部状态：四张卡一行自适应
    html += '<div class="grid metrics">' +
      stat('CK 条数', al.ckCount ? (al.ckCount + ' 条') : '未初始化', al.ckCount ? ('最近更新 ' + (al.ckAgeMin || 0) + ' 分钟前') : '先点「初始化登录」', al.ckCount ? 'ok' : 'warn') +
      stat('设备指纹', al.envBytes ? (al.envBytes + ' B') : '未抓取', al.envBytes ? ((al.envAgeMin || 0) + ' 分钟前') : '需要真收银台页', al.envBytes ? 'ok' : 'warn') +
      stat('收银台链接', al.cashierUrl ? '已就绪' : '未获取', linkSub, al.cashierUrl ? 'acc' : 'warn') +
      stat('自动付款', cfg.alipay.auto_pay ? '开启' : '关闭', cfg.alipay.auto_pay ? '真扣钱，注意确认' : '仅手动付款', cfg.alipay.auto_pay ? 'warn' : '') +
      '</div>';

    // 赛马预热（多账号并发抢单）—— 控件对齐原程序 GUI；顶部恢复「就绪席位 / 预热状态」小卡
    var raceState = '状态：' + (st.warmRunning
      ? '预热中…'
      : ((st.runtime.slots || 0) + ' / ' + (cfg.race.pool_size || 3) + ' 就绪'));
    html += '<div class="card mt-2"><div class="card-head"><h3>赛马会话池</h3><span class="sub">赛马预热（多账号并发抢单）</span></div><div class="card-body">' +
      '<div class="race-top">' +
      stat('就绪席位', (st.runtime.slots || 0) + ' / ' + (cfg.race.pool_size || 3), '赛马池', 'ok') +
      stat('预热状态', st.warmRunning ? '预热中' : '空闲', st.warmRunning ? '请稍候…' : '可点「预热会话池」', st.warmRunning ? 'warn' : '') +
      '<div class="race-actions">' +
      '<button class="btn primary" data-act="warm_pool">预热会话池</button>' +
      '<div class="dim small" id="raceState">' + esc(raceState) + '</div>' +
      '</div>' +
      '</div>' +
      '<div class="divider"></div>' +
      '<div class="form-grid">' +
      field('池大小', numInput('config.race.pool_size', 'min="1" max="20"'), '1 ~ 20 个号') +
      field('预热超时', numInput('config.race.warm_timeout_sec', 'min="5" max="180"'), '5 ~ 180 秒') +
      field('风控重试', numInput('config.order.retry_on_risk_ms', 'min="0" max="30000" step="100"'), '0 = 关 · 单位 ms') +
      field('号池', selectPath('config.race.pool', [['全部 A~E', '全部 A~E'], ['A', 'A'], ['B', 'B'], ['C', 'C'], ['D', 'D'], ['E', 'E']])) +
      field('起跑延迟', '<input class="input mono" data-bind="config.race.delays_ms" value="' + esc(cfg.race.delays_ms) + '" placeholder="起跑延迟，逗号分隔毫秒，如 0,80,160">', '', true) +
      '</div>' +
      '<div class="divider"></div>' +
      switchRow('启用赛马', '', 'config.race.enabled') +
      '<div class="hintline mt-2">默认参数（固定开启，不提供勾选框）：每号独立代理 · 包赔优先免费 · 首个成功即停</div>' +
      '</div></div>';

    // 收银台与账号 | 链路日志 —— 两张卡片同行并排，高度拉齐
    html += '<div class="grid cols-2 mt-2" style="align-items:stretch">';
    html += '<div class="card"><div class="card-head"><h3>收银台与账号</h3><span class="sub">链接约 10 分钟有效</span><div class="spacer"></div>' +
      '<button class="btn ghost sm" data-act="save_config">💾 保存</button></div><div class="card-body">' +
      '<div class="form-grid">' +
      field('支付宝账号', input('config.alipay.account', 'placeholder="支付宝账号"')) +
      field('支付密码', '<input class="input" type="password" data-bind="config.alipay.pin" value="' + esc(cfg.alipay.pin || '') + '" placeholder="留空则用 ALIPAY_PIN 环境变量">') +
      '</div>' +
      '<div class="field mt-2"><label>收银台链接（点「模拟下单取链接」会自动回填）</label>' +
      '<textarea class="textarea" id="cashierUrl" rows="4" placeholder="把一笔待付款的支付宝收银台链接粘这里">' + esc(al.cashierUrl || cfg.alipay.cashier_url || '') + '</textarea></div>' +
      '<div class="row mt-2">' +
      '<button class="btn sm" data-act="copy_cashier">复制链接</button>' +
      '<button class="btn sm" data-act="save_cashier">保存链接</button>' +
      '<button class="btn primary sm" data-act="sim_order" title="从号池挑一个可用号真实下一单（不付款），拿到收银台后回填链接并刷新 CK + 指纹">🎲 模拟下单取链接（号池选号 · 不付款）</button>' +
      '</div></div></div>';

    // 链路日志（与收银台与账号同行；高度拉齐，日志区自适应填充）
    html += '<div class="card" style="display:flex;flex-direction:column"><div class="card-head"><h3>链路日志</h3><div class="spacer"></div>' +
      '<button class="btn ghost sm" data-act="copy_chain_log">复制</button></div>' +
      '<div class="logs" id="chainLog" style="flex:1;min-height:0;max-height:none">' + renderLogs(st.chainLog) + '</div></div>';
    html += '</div>';

    // 订单流水（所有卡片最后）
    var stMap = { paid: ['已支付', 'ok'], pending: ['待支付', 'warn'], failed: ['失败', 'bad'], cancelled: ['已取消', 'dim'] };
    html += '<div class="card mt-2"><div class="card-head"><h3>订单流水</h3><div class="spacer"></div>' +
      '<span class="sub">' + st.orders.length + ' 条</span>' +
      '<button class="btn ghost sm" data-act="export_orders">导出</button></div>' +
      '<div class="table-wrap"><table class="tbl"><thead><tr><th>订单号</th><th>商品</th><th class="num">金额</th><th>账号</th><th>状态</th><th>时间</th><th></th></tr></thead><tbody>' +
      (st.orders.length ? st.orders.map(function (o) {
        var m = stMap[o.status] || [o.status, 'dim'];
        return '<tr><td class="mono">' + esc(o.orderId) + '</td><td class="mono">' + esc(o.product) + '</td>' +
          '<td class="num">' + fmtMoney(o.amount) + '</td><td class="mono">' + esc(o.account) + '</td>' +
          '<td>' + badge(m[0], m[1]) + '</td><td class="mono dim">' + fmtTime(o.time) + '</td>' +
          '<td>' + (o.status === 'pending' ? '<button class="btn primary xs" data-act="manual_pay" data-oid="' + esc(o.orderId) + '">支付</button>' : '') + '</td></tr>';
      }).join('') : '<tr><td colspan="7">' + empty('还没有订单') + '</td></tr>') +
      '</tbody></table></div></div>';

    return html;
  }

  /* ============================================================
     6. 登录 / 账号池
     ============================================================ */
  function accountsView() {
    var st = PXB.state, cfg = st.config;
    var pool = { A: 0, B: 0, C: 0, D: 0, E: 0 };
    st.accounts.forEach(function (a, i) { pool[['A', 'B', 'C', 'D', 'E'][i % 5]]++; });
    var statusMap = {
      ok: ['可用', 'ok'], cooling: ['冷却中', 'warn'], frozen: ['冻结', 'bad'], need_login: ['待登录', 'acc']
    };
    var ready = st.accounts.filter(function (a) { return a.status === 'ok'; }).length;
    var ui = st._ui || {};
    var loginTimeout = Number(ui.loginTimeout || 180);

    var html = '';
    html += '<div class="page-head"><h2>账号与登录</h2><div class="desc">账号池 / 批量预登录 / 密码登录 / 状态管理</div><div class="spacer"></div>' +
      '<button class="btn ghost" data-act="view_logs">查看日志</button></div>';

    html += '<div class="grid cols-4">' +
      stat('账号总数', st.accounts.length, 'A~E 池', '') +
      stat('可用', st.accounts.filter(function (a) { return a.status === 'ok'; }).length, '状态正常', 'ok') +
      stat('冷却中', st.accounts.filter(function (a) { return a.status === 'cooling'; }).length, '等待恢复', 'warn') +
      stat('待登录/冻结', st.accounts.filter(function (a) { return a.status === 'need_login' || a.status === 'frozen'; }).length, '需要处理', 'bad') +
      '</div>';

    html += '<div class="card mt-2"><div class="card-head"><h3>账号池 A ~ E</h3></div><div class="card-body"><div class="row">' +
      ['A', 'B', 'C', 'D', 'E'].map(function (k) {
        return '<div class="stat" style="flex:1;min-width:120px"><div class="k">' + k + ' 池</div><div class="v">' + pool[k] + '</div><div class="s">个号码</div></div>';
      }).join('') + '</div></div></div>';

    // 批量预登录 + 账号列表（合并卡）—— 控件内容对齐原程序 GUI::_tab_login
    var poolOf = function (i) { return ['A', 'B', 'C', 'D', 'E'][i % 5]; };
    var statusCell = function (a) {
      var ph = a.phone || '';
      if (a.status === 'frozen') {
        var rc = (typeof a.riskCount === 'number') ? a.riskCount : 0;
        return { label: '已冻结', cls: 'bad', detail: '累计风控 ' + rc + ' 次，已永久冻结（手动解冻：py -m pxb7.auth.status unfreeze ' + ph + '）' };
      }
      if (a.status === 'need_login' || !a.storage_state) {
        return { label: '未登录', cls: 'warn', detail: '点「批量预登录」或「密码登录」' };
      }
      if (a.status === 'cooling' || a.cooldownMin > 0) {
        var cm = a.cooldownMin || 0;
        var cmTxt = cm >= 1440 ? ((cm / 1440).toFixed(1) + '天') : (cm + '分钟');
        return { label: '冷却中 ' + cmTxt, cls: 'warn', detail: a.cooldownReason || '冷却中' };
      }
      var age = (typeof a.loginAgeDays === 'number') ? a.loginAgeDays : null;
      var rem = age == null ? null : Math.max(0, 10 - age);
      return {
        label: rem == null ? '就绪' : ('就绪(剩余 ' + rem.toFixed(1) + '天)'),
        cls: 'ok',
        detail: (a.storage_state || '') + (age == null ? '' : ' ｜ 登录态已用 ' + age.toFixed(1) + '/10 天')
      };
    };
    var loginSkip = ui.loginSkip !== false;
    var warmEnabled = !!(cfg.session_pool && cfg.session_pool.warm_enabled);

    html += '<div class="card mt-2"><div class="card-head"><h3>批量预登录</h3><span class="sub">弹浏览器手动登录，自动保存登录态</span><div class="spacer"></div>' +
      '<span class="dim small" id="loginState">' + (st.loginRunning ? '登录进行中…' : '就绪：' + ready + ' / ' + st.accounts.length) + '</span></div>' +
      '<div class="card-body" style="padding-bottom:0">' +
      '<div class="login-panel">' +
      // 参数行：号池 / 超时 ＋ 分隔线 ＋ 两个开关
      '<div class="login-bar">' +
      '<div class="lf" style="width:150px"><span>号池</span>' + selectPath('_ui.loginPool', [['all', '全部 A~E'], ['A', 'A'], ['B', 'B'], ['C', 'C'], ['D', 'D'], ['E', 'E']]) + '</div>' +
      '<div class="lf" style="width:120px"><span>超时（秒/账号）</span>' +
      '<input class="input mono" type="number" min="30" max="600" data-bind="_ui.loginTimeout" data-num="1" value="' + loginTimeout + '"></div>' +
      '<div class="lb-switches">' +
      '<label class="lsw"><span class="switch"><input type="checkbox" data-bind="_ui.loginSkip" data-bool="1"' + (loginSkip ? ' checked' : '') + '><i></i></span>跳过已有登录态</label>' +
      '<label class="lsw" title="勾上 = 补位进来的新号要先养 warm_hours 小时才参与赛马（原行为，避开平台「新设备首单必判 tra10067」）。不勾 = 新号补位即刻可抢单（测试用）。"><span class="switch"><input type="checkbox" data-bind="config.session_pool.warm_enabled" data-bool="1"' + (warmEnabled ? ' checked' : '') + '><i></i></span>启用养号期</label>' +
      '</div>' +
      '</div>' +
      // 操作区：按「登录 / 选中账号」两组分行，标签对齐
      '<div class="login-cmds">' +
      '<div class="lg-row"><span class="lg-label">登录</span>' +
      '<button class="btn primary" data-act="pwd_login" title="playwright 打开 www.pxb7.com/login → 切「密码登录」→ 填手机号+密码 → 点「已阅读并同意」→ 存 data/pc_state/<手机号>.json。每号约 10~13 秒。">⚡ 密码登录（批量·全自动）</button>' +
      '<button class="btn" data-act="login_stop">■ 停止</button>' +
      '<button class="btn ghost" data-act="login_refresh">刷新状态</button>' +
      '</div>' +
      '<div class="lg-row"><span class="lg-label">选中账号</span>' +
      '<button class="btn sm" data-act="pool_del_selected">－ 删除选中</button>' +
      '<button class="btn sm" data-act="uncooldown_selected" title="把选中账号的冷却清掉，立刻恢复可用（误判时用）">解除冷却</button>' +
      '<button class="btn sm" data-act="freeze_selected" title="把选中账号设为永久冻结：不再参与抢单，只能手动解冻。">🔒 冻结选中</button>' +
      '<button class="btn sm" data-act="unfreeze_selected" title="把选中账号从永久冻结恢复为就绪（会清掉冻结标记）">🔓 解冻选中</button>' +
      '<button class="btn sm" data-act="relogin_expired" title="自动找出登录态已过期的号，用 data/accounts.json 里已入库的密码批量重登。">♻ 复活重登（登录态过期）</button>' +
      '</div>' +
      '</div>' +
      '</div>' +
      // 账号列表（同一张卡内，格式照 GUI 登录表）
      '<div class="login-list-head"><b>账号列表</b><span class="dim2 small">' + st.accounts.length + ' 个</span></div>' +
      '<div class="table-wrap"><table class="tbl"><thead><tr>' +
      '<th style="width:28px"><input type="checkbox" id="accSelAll" title="全选 / 取消全选"></th>' +
      '<th style="width:60px">池</th><th>手机号</th><th>状态</th><th>说明</th></tr></thead><tbody>' +
      (st.accounts.length ? st.accounts.map(function (a, i) {
        var c = statusCell(a);
        return '<tr>' +
          '<td><input type="checkbox" class="acc-sel" data-idx="' + i + '"></td>' +
          '<td>' + esc(poolOf(i)) + '</td>' +
          '<td class="mono">' + esc(a.phone) + '</td>' +
          '<td>' + badge(c.label, c.cls) + '</td>' +
          '<td class="dim">' + esc(c.detail) + '</td></tr>';
      }).join('') : '<tr><td colspan="5">' + empty('还没有账号') + '</td></tr>') +
      '</tbody></table></div></div>';
    return html;
  }

  /* ============================================================
     7. 钉钉
     ============================================================ */
  function dingtalk() {
    var st = PXB.state, cfg = st.config;
    var d = (cfg.notify && cfg.notify.dingtalk) || {};
    var df = (cfg.notify && cfg.notify.dingtalk_fail) || {};
    var html = '';
    html += '<div class="page-head"><h2>钉钉通知</h2><div class="desc">成功推送 / 失败推送</div></div>';
    html += '<div class="grid cols-2" style="align-items:start">';

    // 成功推送（原程序 GUI「成功推送」组：Webhook / 加签密钥 / 启用推送 / 发送测试消息）
    html += '<div class="card"><div class="card-head"><h3>成功推送</h3><div class="spacer"></div>' +
      (d.enabled ? badge('已启用', 'ok') : badge('未启用', 'dim')) + '</div><div class="card-body">' +
      '<div style="display:flex;flex-direction:column;gap:12px">' +
      field('Webhook', '<input class="input mono" data-bind="config.notify.dingtalk.webhook" value="' + esc(d.webhook || '') + '" placeholder="https://oapi.dingtalk.com/robot/send?access_token=…">') +
      field('加签密钥', '<input class="input mono" type="password" data-bind="config.notify.dingtalk.secret" value="' + esc(d.secret || '') + '" placeholder="SEC…">') +
      '</div>' +
      '<div class="divider"></div>' +
      switchRow('启用推送', '', 'config.notify.dingtalk.enabled') +
      '<div class="row mt-2">' +
      '<button class="btn primary" data-act="ding_test">发送测试消息</button>' +
      '</div></div></div>';

    // 失败推送（原程序 GUI「失败推送」组：Webhook / 加签密钥 / 启用失败推送 / 发送失败推送测试）
    html += '<div class="card"><div class="card-head"><h3>失败推送</h3><div class="spacer"></div>' +
      (df.enabled ? badge('已启用', 'ok') : badge('未启用', 'dim')) + '</div><div class="card-body">' +
      '<div style="display:flex;flex-direction:column;gap:12px">' +
      field('Webhook', '<input class="input mono" data-bind="config.notify.dingtalk_fail.webhook" value="' + esc(df.webhook || '') + '" placeholder="https://oapi.dingtalk.com/robot/send?access_token=…">') +
      field('加签密钥', '<input class="input mono" type="password" data-bind="config.notify.dingtalk_fail.secret" value="' + esc(df.secret || '') + '" placeholder="SEC…">') +
      '</div>' +
      '<div class="divider"></div>' +
      switchRow('启用失败推送', '', 'config.notify.dingtalk_fail.enabled') +
      '<div class="row mt-2">' +
      '<button class="btn primary" data-act="ding_test_fail">发送失败推送测试</button>' +
      '</div>' +
      '</div></div>';

    html += '</div>';
    return html;
  }

  /* ============================================================
     8. 日志
     ============================================================ */
  var logFilter = { level: 'all', q: '' };
  function logsView() {
    var st = PXB.state;
    var rows = st.logs.filter(function (l) {
      if (logFilter.level !== 'all' && logLevelCls(l.level) !== logFilter.level) return false;
      if (logFilter.q && String(l.msg).toLowerCase().indexOf(logFilter.q.toLowerCase()) < 0) return false;
      return true;
    });
    var html = '';
    html += '<div class="page-head"><h2>日志</h2><div class="desc">实时输出 / 级别过滤 / 搜索 / 导出</div><div class="spacer"></div>' +
      '<button class="btn ghost" data-act="export_logs">导出日志</button>' +
      '<button class="btn ghost" data-act="copy_logs">复制</button>' +
      '<button class="btn danger" data-act="clear_logs">清空</button></div>';
    html += '<div class="card"><div class="card-head">' +
      '<div class="seg" id="logLevelSeg">' +
      [['all', '全部'], ['i', 'INFO'], ['w', 'WARN'], ['e', 'ERROR'], ['s', 'OK']].map(function (o) {
        return '<button class="' + (logFilter.level === o[0] ? 'active' : '') + '" data-act="log_level" data-level="' + o[0] + '">' + o[1] + '</button>';
      }).join('') + '</div>' +
      '<div class="spacer"></div>' +
      '<input class="input mono" id="logSearch" placeholder="搜索日志…" style="max-width:240px" value="' + esc(logFilter.q) + '">' +
      '<span class="sub">' + rows.length + ' / ' + st.logs.length + ' 条</span></div>' +
      '<div class="logs" id="logsBox">' + renderLogs(rows) + '</div></div>';
    return html;
  }

  /* ============================================================
     9. 设置
     ============================================================ */
  function settings() {
    var st = PXB.state, cfg = st.config;
    var html = '';
    html += '<div class="page-head"><h2>设置</h2><div class="desc">服务 / 数据目录 / 配置导入导出</div></div>';
    html += '<div class="grid cols-2">';
    html += '<div class="card"><div class="card-head"><h3>核单台服务</h3></div><div class="card-body">' +
      '<div class="form-grid">' +
      field('监听 host', input('config.server.host')) +
      field('端口', numInput('config.server.port')) +
      '</div>' +
      '<div class="divider"></div>' +
      '<div class="row"><span class="dim">面板连接：</span>' + (PXB.api.state.online ? badge('已连接后端', 'ok') : badge('离线演示（本地数据）', 'dim')) +
      '<button class="btn ghost sm" data-act="probe_api">重新探测</button></div>' +
      '<div class="field mt-2"><label>后端 API 基址（留空 = 同源）</label>' +
      '<input class="input mono" id="apiBase" placeholder="例如 http://127.0.0.1:8770" value="' + esc(PXB.api.base()) + '"></div>' +
      '<div class="row mt-2"><button class="btn" data-act="save_api_base">保存</button>' +
      '<span class="dim2 small">后端 runner 内置了 /api/status、/api/pause、/api/resume、/api/order、/api/pay</span></div>' +
      '</div></div>';

    html += '<div class="card"><div class="card-head"><h3>数据与配置</h3></div><div class="card-body">' +
      '<div class="form-grid">' +
      field('数据目录', input('config.alipay.data_dir')) +
      field('支付宝 profile 目录', input('config.pay.user_data_dir')) +
      '</div>' +
      '<div class="divider"></div>' +
      '<div class="row">' +
      '<button class="btn" data-act="export_config">⬇ 导出配置</button>' +
      '<button class="btn" data-act="import_config">⬆ 导入配置</button>' +
      '<button class="btn ghost" data-act="save_config">💾 保存</button>' +
      '</div>' +
      '<div class="divider"></div>' +
      '<div class="row">' +
      '<button class="btn danger" data-act="reset_state">重置本地数据</button>' +
      '<span class="dim2 small">清空 localStorage 里的面板状态（不影响真实 config.yaml）</span>' +
      '</div>' +
      '</div></div>';
    html += '</div>';

    var curTheme = (PXB.theme && PXB.theme.get()) || 'light';
    html += '<div class="card mt-2"><div class="card-head"><h3>外观</h3></div><div class="card-body">' +
      '<div class="switch-row"><div><div class="t">主题</div><div class="d">浅色工作台 / 深色控制台，也可点顶栏按钮快速切换</div></div>' +
      '<div class="seg">' +
      '<button class="' + (curTheme === 'light' ? 'active' : '') + '" data-act="set_theme" data-theme="light">☀️ 浅色</button>' +
      '<button class="' + (curTheme === 'dark' ? 'active' : '') + '" data-act="set_theme" data-theme="dark">🌙 深色</button>' +
      '</div></div></div></div>';

    html += '<div class="card mt-2"><div class="card-head"><h3>关于</h3></div><div class="card-body small dim">' +
      'px_catch_account 管理台 · 版本 ' + PXB.version + '<br>' +
      '对应桌面端 7 个模块：监控 / 估价 / 下单 / 支付宝 / 登录 / 钉钉 / 日志，外加工作台与设置。<br>' +
      '离线状态使用本地种子数据；连接真实后端后同步 /api/status 等接口。' +
      '</div></div>';
    return html;
  }

  PXB.views = {
    overview: overview, monitor: monitor, estimate: estimate, order: orderPay,
    accounts: accountsView, dingtalk: dingtalk, logs: logsView, settings: settings
  };
  PXB.logFilter = logFilter;
  PXB.renderLogs = renderLogs;
  PXB.logLevelCls = logLevelCls;
})();

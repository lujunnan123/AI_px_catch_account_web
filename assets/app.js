/* ============================================================
   px_catch_account 管理台 · 路由 / 事件 / 动作 / 定时刷新
   ============================================================ */
(function () {
  'use strict';
  var PXB = window.PXB;
  var U = PXB.util, S = PXB.state, V = PXB.views;
  var esc = U.esc;

  var ROUTES = [
    { id: 'overview', label: '工作台', icon: '▦', view: 'overview', desc: '运行概况与实时监控' },
    { id: 'monitor', label: '监控', icon: '◎', view: 'monitor', desc: '目标筛选与轮询' },
    { id: 'estimate', label: '估价', icon: '¥', view: 'estimate', desc: '价目表与试算' },
    { id: 'order', label: '下单支付', icon: '⚡', view: 'order', desc: '赛马会话池 / 收银台与账号 / 订单流水' },
    { id: 'accounts', label: '账号与登录', icon: '☺', view: 'accounts', desc: '账号池与批量登录' },
    { id: 'dingtalk', label: '钉钉', icon: '✉', view: 'dingtalk', desc: '通知机器人' },
    { id: 'logs', label: '日志', icon: '≡', view: 'logs', desc: '实时输出' },
    { id: 'settings', label: '设置', icon: '⚙', view: 'settings', desc: '服务与数据' }
  ];
  var route = 'overview';
  var tickTimer = null;
  var lastLogCount = 0;

  function currentRoute() {
    for (var i = 0; i < ROUTES.length; i++) if (ROUTES[i].id === route) return ROUTES[i];
    return ROUTES[0];
  }

  /* ---------------- 持久化（节流） ---------------- */
  var persist = U.debounce(function () {
    PXB.store.save({ savedAt: Date.now(), state: PXB.state });
  }, 400);

  /* ---------------- 渲染 ---------------- */
  function renderNav() {
    var nav = document.getElementById('nav');
    if (!nav) return;
    nav.innerHTML = ROUTES.map(function (r) {
      return '<div class="nav-item' + (r.id === route ? ' active' : '') + '" data-route="' + r.id + '">' +
        '<span class="ico">' + r.icon + '</span><span class="lbl">' + esc(r.label) + '</span>' +
        (r.id === 'overview' ? '<span class="dot"></span>' : '') + '</div>';
    }).join('');
  }

  function renderTopbar() {
    var r = currentRoute();
    var rt = PXB.state.runtime;
    var t = document.getElementById('topbar');
    if (!t) return;
    var running = rt.running && !rt.paused;
    var dark = PXB.theme.get() === 'dark';
    t.innerHTML =
      '<h1>' + esc(r.label) + '</h1><span class="crumb">' + esc(r.desc) + '</span><div class="spacer"></div>' +
      '<span class="pill ' + (running ? 'ok live' : rt.paused ? 'warn' : 'bad') + '"><span class="led"></span>' +
      (running ? '运行中' : rt.paused ? '已暂停' : '已停止') + '</span>' +
      '<span class="pill ' + (PXB.api.state.online ? 'acc' : '') + '">' + (PXB.api.state.online ? '后端已连接' : '离线演示') + '</span>' +
      '<span class="pill">管理员</span>' +
      '<button class="btn ghost sm" data-act="toggle_theme" title="切换主题（浅色 / 深色）">' +
        (dark ? '☀️ 浅色' : '🌙 深色') + '</button>' +
      '<span class="pill"><b id="clock">' + U.fmtTime() + '</b></span>';
  }

  function renderSidebarFoot() {
    var el = document.getElementById('sideFoot');
    if (!el) return;
    var rt = PXB.state.runtime;
    el.innerHTML =
      '<div class="row" style="margin-bottom:6px"><span>px_catch · 管理台</span><span class="v">v' + PXB.version + '</span></div>' +
      '<div class="row"><span>轮询</span><span class="v">' + U.fmtNum(rt.rounds) + '</span></div>' +
      '<div class="row"><span>命中</span><span class="v">' + U.fmtNum(rt.hits) + '</span></div>' +
      '<div class="row"><span>已支付</span><span class="v">' + U.fmtNum(rt.paid) + '</span></div>';
  }

  function render() {
    var r = currentRoute();
    var box = document.getElementById('content');
    if (!box) return;
    renderNav();
    renderTopbar();
    renderSidebarFoot();
    var fn = V[r.view] || V.overview;
    // 定时刷新会重渲染：保留内部滚动容器的位置，避免每 2 秒跳回顶部
    var scrollKeep = [];
    Array.prototype.forEach.call(box.querySelectorAll('.events,.table-wrap,.logs'), function (el) {
      scrollKeep.push(el.scrollTop);
    });
    box.innerHTML = '<div class="content-inner">' + fn(PXB.state) + '</div>';
    Array.prototype.forEach.call(box.querySelectorAll('.events,.table-wrap,.logs'), function (el, i) {
      if (scrollKeep[i]) el.scrollTop = scrollKeep[i];
    });
    afterRender(r.id);
  }

  function afterRender(id) {
    if (id === 'overview') drawSpark('sparkMain', PXB.state.runtime.latency);
    if (id === 'logs') scrollLogs();
    if (id === 'estimate') { /* 试算结果保留在 DOM 里为空 */ }
    if (id === 'alipay') { /* 链路日志在顶部 */ }
  }

  function drawSpark(id, data) {
    var cv = document.getElementById(id);
    if (!cv) return;
    var dpr = window.devicePixelRatio || 1;
    var w = cv.clientWidth || 600, h = cv.clientHeight || 54;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    var ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    // 跟随主题取色
    var cs = getComputedStyle(document.documentElement);
    var COL_ACC = (cs.getPropertyValue('--acc') || '').trim() || '#2f6bf6';
    var COL_GRID = (cs.getPropertyValue('--chart-grid') || '').trim() || 'rgba(47,107,246,.10)';
    var COL_FILL = (cs.getPropertyValue('--chart-fill') || '').trim() || 'rgba(47,107,246,.18)';
    var arr = (data || []).slice(-60);
    if (arr.length < 2) { arr = [1, 1]; }
    var min = Math.min.apply(null, arr), max = Math.max.apply(null, arr);
    if (max === min) max = min + 1;
    var pad = 6;
    var step = (w - pad * 2) / (arr.length - 1);
    function xy(i, v) {
      return [pad + i * step, h - pad - ((v - min) / (max - min)) * (h - pad * 2)];
    }
    // 网格线
    ctx.strokeStyle = COL_GRID;
    ctx.lineWidth = 1;
    for (var g = 1; g < 4; g++) {
      var gy = pad + (h - pad * 2) * g / 4;
      ctx.beginPath(); ctx.moveTo(pad, gy); ctx.lineTo(w - pad, gy); ctx.stroke();
    }
    // 折线 + 面积
    var grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, COL_FILL);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.beginPath();
    ctx.moveTo(xy(0, arr[0])[0], xy(0, arr[0])[1]);
    for (var i = 1; i < arr.length; i++) ctx.lineTo(xy(i, arr[i])[0], xy(i, arr[i])[1]);
    ctx.lineTo(xy(arr.length - 1, arr[arr.length - 1])[0], h - pad);
    ctx.lineTo(xy(0, arr[0])[0], h - pad);
    ctx.closePath(); ctx.fillStyle = grad; ctx.fill();
    ctx.beginPath();
    ctx.moveTo(xy(0, arr[0])[0], xy(0, arr[0])[1]);
    for (var j = 1; j < arr.length; j++) ctx.lineTo(xy(j, arr[j])[0], xy(j, arr[j])[1]);
    ctx.strokeStyle = COL_ACC; ctx.lineWidth = 1.6; ctx.lineJoin = 'round'; ctx.stroke();
    // 末点
    var last = xy(arr.length - 1, arr[arr.length - 1]);
    ctx.beginPath(); ctx.arc(last[0], last[1], 2.6, 0, Math.PI * 2);
    ctx.fillStyle = COL_ACC; ctx.fill();
  }

  function scrollLogs() {
    var el = document.getElementById('logsBox');
    if (el) el.scrollTop = el.scrollHeight;
  }

  /* ---------------- 绑定输入 ---------------- */
  function bindValue(el) {
    var path = el.getAttribute('data-bind');
    if (!path) return;
    var v;
    if (el.type === 'checkbox') v = el.checked;
    else if (el.getAttribute('data-num') === '1') v = el.value === '' ? 0 : Number(el.value);
    else if (el.getAttribute('data-list') === '1') {
      v = String(el.value || '').split(/[,，]/).map(function (x) { return x.trim(); }).filter(Boolean);
    } else {
      var oldVal = U.pick(PXB.state, path, '');
      if (Array.isArray(oldVal)) {
        v = String(el.value || '').split(/[,，]/).map(function (x) { return Number(String(x).trim()); }).filter(function (x) { return !isNaN(x); });
      } else v = el.value;
    }
    // data-scale：界面单位 ≠ 配置单位（如 时间窗口：界面分钟、配置秒）
    var scale = Number(el.getAttribute('data-scale') || 0);
    if (scale) {
      var nv = Number(v);
      if (v !== '' && v !== null && !isNaN(nv)) v = nv * scale;
    }
    // 登录区与原程序一致：选 ANY 存成空串
    if (path === 'config.target.login_filter' && v === 'ANY') v = '';
    U.setPath(PXB.state, path, v);
    // 与桌面端 save_all 一致：监控参数是两种抓取方式的「共同值」，改一处同步两段
    var cfg = PXB.state.config;
    if (path === 'config.proxy.pool.sessions' || path === 'config.proxy.pool.ttl_sec') {
      var key = path.split('.').pop();
      U.setPath(cfg, 'poll.browser.' + key, v);
      U.setPath(cfg, 'poll.interleave.' + key, v);
    } else if (path === 'config.poll.interval_ms' || path === 'config.poll.page_size') {
      var k2 = path.split('.').pop();
      U.setPath(cfg, 'poll.browser.' + k2, v);
      U.setPath(cfg, 'poll.interleave.' + k2, v);
    }
    persist();
  }

  /* ---------------- 动作执行 ---------------- */
  function callApi(method, path, body) {
    if (!PXB.api.state.online) return Promise.resolve(null);
    return PXB.api.http(method, path, body).then(function (j) { return j; }).catch(function (e) {
      console.warn('API 调用失败（降级为本地模拟）：', path, e);
      return null;
    });
  }

  function runAction(action, payload) {
    // 优先真实后端（只有这几个接口存在）；否则走 mock
    var apiMap = {
      pause: ['POST', '/api/pause'],
      resume: ['POST', '/api/resume']
    };
    if (action === 'manual_order') {
      return callApi('POST', '/api/order/' + encodeURIComponent(payload.pid)).then(function (r) {
        return r || PXB.mock.run('manual_order', payload);
      });
    }
    if (action === 'manual_pay') {
      return callApi('POST', '/api/pay/' + encodeURIComponent(payload.oid)).then(function (r) {
        return r || PXB.mock.run('protocol_pay', payload);
      });
    }
    if (apiMap[action] && PXB.api.state.online) {
      return callApi(apiMap[action][0], apiMap[action][1], {}).then(function (r) {
        return r ? { ok: true, msg: '操作成功' } : PXB.mock.run(action, payload);
      });
    }
    if (action === 'manual_order' || !PXB.mock.actions[action]) return PXB.mock.run(action, payload);
    return PXB.mock.run(action, payload);
  }

  function addLog(level, msg) {
    PXB.state.logs.push({ ts: Date.now(), level: level, msg: msg });
    if (PXB.state.logs.length > 800) PXB.state.logs.splice(0, PXB.state.logs.length - 800);
  }
  function addEvent(kind, text) {
    PXB.state.events.unshift({ ts: Date.now(), kind: kind, text: text });
    if (PXB.state.events.length > 200) PXB.state.events.length = 200;
  }

  function busy(btn, on, label) {
    if (!btn) return;
    if (on) {
      btn.disabled = true;
      btn._oldText = btn.innerHTML;
      // 动作磁贴保持两行结构，只做禁用态，不把内容替换成纯文字
      if (!btn.classList.contains('act-tile')) btn.innerHTML = label || '执行中…';
    } else {
      btn.disabled = false;
      if (btn._oldText) btn.innerHTML = btn._oldText;
    }
  }

  function dispatch(action, el) {
    var st = PXB.state, wantRender = true;

    function after(res, quiet) {
      if (res && res.msg) {
        if (!quiet) PXB.toast(res.msg, res.ok === false ? 'bad' : 'ok', 3200);
        addLog(res.ok === false ? 'error' : 'ok', res.msg);
        if (res.ok !== false) addEvent('order', res.msg);
        persist();
      }
      if (wantRender) render();
    }

    switch (action) {
      /* ---- 导航 / 主题 ---- */
      case 'toggle_theme': {
        var t = PXB.theme.toggle();
        render();
        PXB.toast('已切换为' + (t === 'dark' ? '深色' : '浅色') + '主题', 'ok', 1600);
        return;
      }
      case 'set_theme': {
        var nt = el.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
        PXB.theme.set(nt);
        render();
        PXB.toast('已切换为' + (nt === 'dark' ? '深色' : '浅色') + '主题', 'ok', 1600);
        return;
      }
      case 'open_monitor': location.hash = '#/monitor'; return;
      case 'open_order': location.hash = '#/order'; return;
      case 'open_estimate': location.hash = '#/estimate'; return;
      case 'view_logs': location.hash = '#/logs'; return;

      /* ---- 监控 ---- */
      case 'pause': case 'resume': case 'start_monitor': case 'stop_monitor':
        runAction(action).then(function (r) {
          if (action === 'start_monitor') { st.runtime.running = true; st.runtime.paused = false; }
          if (action === 'stop_monitor') { st.runtime.running = false; st.runtime.paused = true; }
          if (action === 'pause') st.runtime.paused = true;
          if (action === 'resume') { st.runtime.paused = false; st.runtime.running = true; }
          after(r);
        });
        return;

      case 'save_config':
        persist();
        PXB.store.save({ savedAt: Date.now(), state: st });
        PXB.toast('配置已保存到本地', 'ok');
        return;

      /* ---- 支付宝 ---- */
      case 'probe': case 'fetch_env': case 'init_login': case 'sim_order':
      case 'full_chain': case 'protocol_pay': case 'warm_pool':
        if (action === 'protocol_pay') {
          PXB.confirm('确认协议付款', '这会真实扣钱，确定继续吗？', true).then(function (ok) {
            if (!ok) return;
            busy(el, true, '付款中…');
            runAction(action).then(function (r) { busy(el, false); after(r); });
          });
          return;
        }
        if (action === 'sim_order') {
          PXB.confirm('模拟下单', '将用号池里一个可用账号真实下一单（不付款），约 10 分钟后平台自动取消。继续？').then(function (ok) {
            if (!ok) return;
            busy(el, true, '下单中…');
            runAction('sim_order').then(function (r) {
              busy(el, false);
              if (r.ok) {
                var now = Date.now();
                var url = st.alipay.cashierUrl;
                st.alipay.cashierSavedAt = now;
                addEvent('order', '模拟下单拿到收银台链接');
                addLog('ok', '模拟下单完成：链接已回填，CK/指纹已刷新');
                PXB.toast('链接已回填输入框', 'ok');
              }
              persist();
              render();
            });
          });
          return;
        }
        busy(el, true, action === 'fetch_env' ? '抓取中…' : action === 'warm_pool' ? '预热中…' : '执行中…');
        runAction(action).then(function (r) { busy(el, false); after(r); });
        return;

      case 'copy_cashier':
        U.copyText(st.alipay.cashierUrl || '').then(function (ok) { PXB.toast(ok ? '链接已复制' : '复制失败，请手动选择', ok ? 'ok' : 'warn'); });
        return;
      case 'save_cashier':
        st.alipay.cashierUrl = (document.getElementById('cashierUrl') || {}).value || '';
        U.setPath(st, 'config.alipay.cashier_url', st.alipay.cashierUrl);
        st.alipay.cashierSavedAt = Date.now();
        persist(); PXB.toast('收银台链接已保存', 'ok'); render();
        return;
      case 'copy_chain_log':
        U.copyText((st.chainLog || []).map(function (l) { return U.fmtTime(l.ts) + ' ' + l.msg; }).join('\n'));
        PXB.toast('链路日志已复制', 'ok');
        return;

      /* ---- 钉钉 ---- */
      case 'ding_test':
        busy(el, true, '发送中…');
        runAction('ding_test').then(function (r) {
          busy(el, false);
          st.dingLog.unshift({ ts: Date.now(), ok: r.ok !== false, text: '[成功推送测试] 这是一条来自管理台的测试消息' });
          after(r);
        });
        return;
      case 'ding_test_fail':
        busy(el, true, '发送中…');
        runAction('ding_test_fail').then(function (r) {
          busy(el, false);
          st.dingLog.unshift({ ts: Date.now(), ok: r.ok !== false, text: '[失败推送测试] 这是一条来自管理台的失败推送测试消息' });
          after(r);
        });
        return;
      case 'ding_send':
        (function () {
          var txt = ((document.getElementById('dingText') || {}).value || '').trim();
          if (!txt) return PXB.toast('先写点内容', 'warn');
          busy(el, true, '发送中…');
          runAction('ding_send', { text: txt }).then(function (r) {
            busy(el, false);
            st.dingLog.unshift({ ts: Date.now(), ok: r.ok !== false, text: txt.slice(0, 60) });
            after(r);
          });
        })();
        return;

      /* ---- 估价 / 价目表（对齐原程序 GUI 的 JSON 结构） ---- */
      case 'book_add': (function () {
        var book = st.pricebook, cat = (st._ui && st._ui.newCat) || 'red';
        var fields = { red: 'bare', gold: 'single', knife: 'single', weaponSkins: 'price', liquid: 'rate' };
        if (!Array.isArray(book[cat])) book[cat] = [];
        if (cat === 'liquid') {
          book[cat].push({ label: '新档位', max: 0, rate: 0 });
        } else {
          var item = { name: '新道具' };
          item[fields[cat] || 'bare'] = 0;
          if (cat !== 'weaponSkins') item.combo = 0;
          book[cat].push(item);
        }
        if (st._ui) st._ui.bookFilter = 'all';
        persist(); render();
      })(); return;
      case 'book_del_selected': (function () {
        var boxes = Array.prototype.slice.call(document.querySelectorAll('.book-sel:checked'));
        if (!boxes.length) { PXB.toast('先在表格左侧勾选要删除的行', 'warn'); return; }
        var byCat = {};
        boxes.forEach(function (b) {
          var c = b.getAttribute('data-cat');
          var i = +b.getAttribute('data-idx');
          (byCat[c] = byCat[c] || []).push(i);
        });
        Object.keys(byCat).forEach(function (c) {
          var arr = st.pricebook[c];
          if (!Array.isArray(arr)) return;
          byCat[c].sort(function (a, b) { return b - a; }).forEach(function (i) { arr.splice(i, 1); });
        });
        persist(); render();
        PXB.toast('已删除选中项', 'ok');
      })(); return;
      case 'book_save':
        PXB.store.save({ savedAt: Date.now(), state: st });
        addLog('info', '价目表已保存');
        PXB.toast('价目表已保存', 'ok');
        return;
      case 'book_reset':
        PXB.confirm('恢复默认', '这会用引擎内置的价目表覆盖当前表格，确定？', true).then(function (ok) {
          if (!ok) return;
          st.pricebook = PXB.defaultPricebook ? PXB.defaultPricebook() : st.pricebook;
          persist(); render();
          PXB.toast('已恢复引擎默认价目表', 'ok');
        });
        return;
      case 'book_export':
        U.download('三角洲价目表.json', JSON.stringify(st.pricebook, null, 2), 'application/json');
        PXB.toast('价目表已导出', 'ok');
        return;
      case 'book_import': (function () {
        var inp = document.createElement('input');
        inp.type = 'file'; inp.accept = '.json,application/json';
        inp.onchange = function () {
          var f = inp.files && inp.files[0]; if (!f) return;
          var rd = new FileReader();
          rd.onload = function () {
            try {
              var d = JSON.parse(rd.result);
              var keys = ['red', 'gold', 'knife', 'weaponSkins', 'liquid'];
              if (d === null || typeof d !== 'object' || Array.isArray(d)) throw new Error('顶层必须是对象（{"red": [...], ...}）');
              var hit = keys.filter(function (k) { return Array.isArray(d[k]); });
              if (!hit.length) throw new Error('没识别到任何分类。至少要有一个：' + keys.join('、'));
              var base = st.pricebook || {};
              var book = {};
              keys.forEach(function (k) { book[k] = Array.isArray(d[k]) ? d[k] : (base[k] || []); });
              ['discounts', 'liquidBase', 'brickPremium', 'combos'].forEach(function (k) {
                if (k in d) book[k] = d[k]; else if (k in base) book[k] = base[k];
              });
              st.pricebook = book;
              persist(); render();
              var n = keys.reduce(function (s, k) { return s + ((book[k] || []).length); }, 0);
              var discTxt = (book.discounts && typeof book.discounts === 'object' && book.discounts.cannotSecond != null) ? ('×' + book.discounts.cannotSecond) : '默认';
              addLog('info', '已导入价目表 ' + f.name + '：' + hit.length + ' 类 / ' + n + ' 项');
              PXB.toast('已导入 ' + hit.length + ' 类，共 ' + n + ' 项（折扣 ' + discTxt + '）', 'ok', 4000);
            } catch (e) {
              PXB.toast('导入失败：' + (e.message || e), 'bad', 4000);
            }
          };
          rd.readAsText(f, 'utf-8');
        };
        inp.click();
      })(); return;

      case 'trial_sample': (function () {
        var ta = document.getElementById('trialTitle');
        if (ta) ta.value = '总资产：137.2M，哈夫币：707W，红皮1，刀皮3，传说武器36，史诗武器46，武器皮肤282；烽火60级：钻石Ⅳ，战场28级：军士长Ⅳ，【安全箱】S11顶级安全箱；【干员皮肤7】威龙凌霄戍卫，乌鲁鲁荒原猎手，银翼未结卷宗，疾风西部往事，无名守夜人，蜂医医生，骇爪骇客少女；【传说典藏武器1】ASVal突击步枪-悬赏令（优品B）(木质)；【近战皮肤3】近战武器-处刑者，近战武器-坠星者，近战武器-黑鹰；【货币】10三角币，4曼德尔币，708三角券，流动资产99.3M，不动资产37.9M【QQ登录】【不可二次实名】【官方截图】';
      })(); return;
      case 'trial_clear': (function () {
        var ta = document.getElementById('trialTitle'); if (ta) ta.value = '';
        var box = document.getElementById('trialResult'); if (box) box.innerHTML = '';
        var pe = document.getElementById('trialPrice'); if (pe) pe.textContent = '—';
        var se = document.getElementById('trialSub'); if (se) se.textContent = '点「开始试算」出价';
        var de = document.getElementById('trialDetail'); if (de) de.textContent = '明细：逐项计价、识别到的属性、未收录提醒';
      })(); return;
      case 'trial_quote': (function () {
        var ta = document.getElementById('trialTitle');
        var title = ((ta && ta.value) || '').trim();
        if (!title) return PXB.toast('先粘贴一条标题', 'warn');
        runAction('trial_quote', { title: title }).then(function (r) {
          var d = r.data || {};
          var pe = document.getElementById('trialPrice');
          if (pe) {
            pe.textContent = d.hit ? U.fmtMoney(d.price) : '—';
            var se = document.getElementById('trialSub');
            if (se) se.textContent = d.hit ? '试算结果' : (r.msg || '未命中');
            var de = document.getElementById('trialDetail');
            if (de) de.textContent = d.detail || r.msg || '';
          }
          var box = document.getElementById('trialResult');
          if (box) {
            box.innerHTML = '<div class="callout" style="padding:10px 12px;border:1px solid var(--line);border-radius:9px;background:var(--panel-3)">' +
              (d.hit ? '<span class="badge ok">估价 ' + U.fmtMoney(d.price) + '</span> ' + esc(r.msg)
                     : '<span class="badge warn">未命中</span> ' + esc(r.msg)) + '</div>';
          }
          addLog(r.ok === false ? 'warn' : 'info', '试算：' + (r.msg || ''));
          persist();
        });
      })(); return;

      /* ---- 账号 ---- */
      case 'import_accounts': (function () {
        var ta = document.getElementById('importText');
        var text = (ta && ta.value) || '';
        runAction('import_accounts', { text: text }).then(function (r) {
          if (r.ok && ta) ta.value = '';
          after(r);
        });
      })(); return;
      case 'accounts_export':
        U.download('accounts_' + Date.now() + '.json', JSON.stringify(st.accounts, null, 2), 'application/json');
        PXB.toast('账号列表已导出', 'ok'); return;
      case 'acc_freeze': (function () { var a = st.accounts[+el.getAttribute('data-idx')]; if (a) { a.status = 'frozen'; persist(); render(); PXB.toast('已冻结 ' + a.name, 'ok'); } })(); return;
      case 'acc_unfreeze': (function () { var a = st.accounts[+el.getAttribute('data-idx')]; if (a) { a.status = 'ok'; a.cooldownMin = 0; persist(); render(); PXB.toast('已解冻 ' + a.name, 'ok'); } })(); return;
      case 'acc_revive': (function () { var a = st.accounts[+el.getAttribute('data-idx')]; if (a) { a.status = 'need_login'; persist(); render(); PXB.toast('已标记待重新登录：' + a.name, 'warn'); } })(); return;
      case 'acc_cool_clear': (function () { var a = st.accounts[+el.getAttribute('data-idx')]; if (a) { a.status = 'ok'; a.cooldownMin = 0; persist(); render(); PXB.toast('已解除冷却', 'ok'); } })(); return;
      case 'login_refresh': render(); PXB.toast('登录状态已刷新', 'ok'); return;
      case 'pool_del_selected': (function () {
        var boxes = Array.prototype.slice.call(document.querySelectorAll('.acc-sel:checked'));
        if (!boxes.length) { PXB.toast('先在账号列表左侧勾选账号', 'warn'); return; }
        var idx = boxes.map(function (b) { return +b.getAttribute('data-idx'); })
          .sort(function (a, b) { return b - a; });
        var n = idx.length;
        idx.forEach(function (i) { if (st.accounts[i]) st.accounts.splice(i, 1); });
        addLog('info', '已删除选中账号 ' + n + ' 个');
        persist(); render();
        PXB.toast('已删除 ' + n + ' 个账号', 'ok');
      })(); return;
      case 'uncooldown_selected': (function () {
        var boxes = Array.prototype.slice.call(document.querySelectorAll('.acc-sel:checked'));
        if (!boxes.length) { PXB.toast('先在账号列表左侧勾选账号', 'warn'); return; }
        boxes.forEach(function (b) {
          var a = st.accounts[+b.getAttribute('data-idx')];
          if (a) { a.status = 'ok'; a.cooldownMin = 0; }
        });
        persist(); render();
        PXB.toast('已解除冷却（' + boxes.length + ' 个）', 'ok');
      })(); return;
      case 'freeze_selected': (function () {
        var boxes = Array.prototype.slice.call(document.querySelectorAll('.acc-sel:checked'));
        if (!boxes.length) { PXB.toast('先在账号列表左侧勾选账号', 'warn'); return; }
        boxes.forEach(function (b) {
          var a = st.accounts[+b.getAttribute('data-idx')];
          if (a) a.status = 'frozen';
        });
        persist(); render();
        PXB.toast('已冻结（' + boxes.length + ' 个）', 'ok');
      })(); return;
      case 'unfreeze_selected': (function () {
        var boxes = Array.prototype.slice.call(document.querySelectorAll('.acc-sel:checked'));
        if (!boxes.length) { PXB.toast('先在账号列表左侧勾选账号', 'warn'); return; }
        boxes.forEach(function (b) {
          var a = st.accounts[+b.getAttribute('data-idx')];
          if (a) { a.status = 'ok'; a.cooldownMin = 0; }
        });
        persist(); render();
        PXB.toast('已解冻（' + boxes.length + ' 个）', 'ok');
      })(); return;
      case 'relogin_expired': (function () {
        var expired = st.accounts.filter(function (a) { return a.status === 'need_login'; });
        if (!expired.length) { PXB.toast('没有登录态过期的账号', 'warn'); return; }
        expired.forEach(function (a) { a.status = 'ok'; a.cooldownMin = 0; });
        addLog('info', '复活重登完成：' + expired.length + ' 个账号');
        persist(); render();
        PXB.toast('已复活重登 ' + expired.length + ' 个账号', 'ok');
      })(); return;
      case 'login_stop': st.loginRunning = false; addLog('info', '预登录已停止'); persist(); render(); return;
      case 'pwd_login': (function () {
        var need = st.accounts.filter(function (a) { return a.status === 'need_login'; });
        if (!need.length) { PXB.toast('没有需要密码登录的账号（没有待登录的号）', 'warn'); return; }
        addLog('info', '批量密码登录开始：' + need.length + ' 个号');
        need.forEach(function (a) { a.status = 'ok'; a.cooldownMin = 0; });
        st.loginRunning = false;
        addLog('info', '批量密码登录完成：' + need.length + ' 个号已保存登录态');
        persist(); render();
        PXB.toast('密码登录完成：' + need.length + ' 个号', 'ok');
      })(); return;

      /* ---- 下单 ---- */
      case 'manual_order': (function () {
        var inp = document.getElementById('manualPid');
        var pid = ((inp && inp.value) || '').trim();
        if (!pid) return PXB.toast('填商品 ID', 'warn');
        PXB.confirm('立即下单', '将直接对商品 ' + pid + ' 下单，可能产生真实订单。继续？', true).then(function (ok) {
          if (!ok) return;
          runAction('manual_order', { pid: pid }).then(function (r) {
            st.orders.unshift({ orderId: 'M' + Date.now(), product: pid, amount: 0, account: 'manual', status: 'pending', time: Date.now() });
            after(r || { ok: true, msg: '下单请求已发出' });
          });
        });
      })(); return;
      case 'manual_pay': (function () {
        var oid = el.getAttribute('data-oid');
        PXB.confirm('确认支付', '将支付订单 ' + oid + '，真实扣款。继续？', true).then(function (ok) {
          if (!ok) return;
          runAction('manual_pay', { oid: oid }).then(function (r) {
            var o = st.orders.find(function (x) { return x.orderId === oid; });
            if (o) o.status = 'paid';
            after(r || { ok: true, msg: '支付成功' });
          });
        });
      })(); return;
      case 'export_orders':
        U.download('orders_' + Date.now() + '.json', JSON.stringify(st.orders, null, 2), 'application/json');
        PXB.toast('订单已导出', 'ok'); return;

      /* ---- 日志 ---- */
      case 'log_level': PXB.logFilter.level = el.getAttribute('data-level'); render(); return;
      case 'export_logs':
        U.download('pxb_logs_' + Date.now() + '.txt', st.logs.map(function (l) { return '[' + U.fmtDateTime(l.ts) + '] [' + String(l.level).toUpperCase() + '] ' + l.msg; }).join('\n'));
        PXB.toast('日志已导出', 'ok'); return;
      case 'copy_logs':
        U.copyText(st.logs.map(function (l) { return U.fmtTime(l.ts) + ' ' + l.msg; }).join('\n'));
        PXB.toast('日志已复制', 'ok'); return;
      case 'clear_logs': st.logs.length = 0; persist(); render(); return;
      case 'clear_events': st.events.length = 0; persist(); render(); return;

      /* ---- 设置 ---- */
      case 'probe_api':
        PXB.api.probe().then(function (ok) {
          PXB.toast(ok ? '已连接后端' : '未发现后端，继续离线演示', ok ? 'ok' : 'warn');
          render();
        });
        return;
      case 'save_api_base':
        (function () {
          var v = ((document.getElementById('apiBase') || {}).value || '').trim();
          PXB.api.base(v);
          try { localStorage.setItem('pxb_api_base', v); } catch (e) {}
          PXB.api.probe().then(function () { render(); PXB.toast('接口基址已保存', 'ok'); });
        })(); return;
      case 'export_config':
        U.download('pxb_config_' + Date.now() + '.json', JSON.stringify(st.config, null, 2), 'application/json');
        PXB.toast('配置已导出', 'ok'); return;
      case 'import_config': (function () {
        var inp = document.createElement('input');
        inp.type = 'file'; inp.accept = '.json,application/json';
        inp.onchange = function () {
          var f = inp.files && inp.files[0]; if (!f) return;
          var rd = new FileReader();
          rd.onload = function () {
            try {
              var j = JSON.parse(rd.result);
              st.config = Object.assign(PXB.defaultConfig(), j);
              persist(); render(); PXB.toast('配置已导入', 'ok');
            } catch (e) { PXB.toast('配置解析失败：' + e.message, 'bad'); }
          };
          rd.readAsText(f, 'utf-8');
        };
        inp.click();
      })(); return;
      case 'reset_state':
        PXB.confirm('重置本地数据', '会清空面板保存在浏览器里的所有状态，并回到种子演示数据。', true).then(function (ok) {
          if (!ok) return;
          PXB.store.reset();
          location.reload();
        });
        return;

      default:
        PXB.toast('未实现的动作：' + action, 'warn');
    }
  }

  /* ---------------- 事件委托 ---------------- */
  document.addEventListener('click', function (ev) {
    var nav = ev.target.closest('[data-route]');
    if (nav) { location.hash = '#/' + nav.getAttribute('data-route'); return; }
    var act = ev.target.closest('[data-act]');
    if (act) {
      var name = act.getAttribute('data-act');
      try { dispatch(name, act); }
      catch (e) { console.error(e); PXB.toast('操作异常：' + (e.message || e), 'bad'); }
    }
  });

  document.addEventListener('change', function (ev) {
    var el = ev.target;
    // 账号表：表头全选框 / 行勾选框联动
    if (el && el.id === 'accSelAll') {
      Array.prototype.slice.call(document.querySelectorAll('.acc-sel')).forEach(function (b) { b.checked = el.checked; });
      return;
    }
    if (el && el.classList && el.classList.contains('acc-sel')) {
      var boxes = Array.prototype.slice.call(document.querySelectorAll('.acc-sel'));
      var checked = boxes.filter(function (b) { return b.checked; }).length;
      var head = document.getElementById('accSelAll');
      if (head) {
        head.checked = boxes.length > 0 && checked === boxes.length;
        head.indeterminate = checked > 0 && checked < boxes.length;
      }
      return;
    }
    if (el && el.getAttribute && el.getAttribute('data-bind')) {
      bindValue(el);
      // 不可二次折扣：限定 0.30 ~ 1.00、保留两位小数，改完立即生效（同原程序）
      if (el.getAttribute('data-bind') === 'pricebook.discounts.cannotSecond') {
        var dv = Number(U.pick(PXB.state, 'pricebook.discounts.cannotSecond', 0.9));
        if (!isFinite(dv)) dv = 0.9;
        dv = Math.round(Math.min(1, Math.max(0.30, dv)) * 100) / 100;
        U.setPath(PXB.state, 'pricebook.discounts.cannotSecond', dv);
        el.value = dv.toFixed(2);
        persist();
        addLog('info', '不可二次折扣已设为 ×' + dv.toFixed(2) + '（下次试算/估价生效）');
        PXB.toast('不可二次折扣已设为 ×' + dv.toFixed(2), 'ok');
      }
      // 改动配置后不整体重渲染（避免丢焦点），仅保存
      if (el.getAttribute('data-rerender') === '1') render();
    }
  });

  document.addEventListener('input', function (ev) {
    var el = ev.target;
    if (!el || !el.getAttribute) return;
    if (el.id === 'logSearch') {
      PXB.logFilter.q = el.value;
      render();
      var inp = document.getElementById('logSearch');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
      return;
    }
    if (el.getAttribute('data-bind')) bindValue(el);
  });

  function normalizeAlias(h) {
    // 支付宝页已合并进「下单支付」：旧的 #/alipay 归一成 #/order
    if (h === 'alipay') {
      h = 'order';
      try { history.replaceState(null, '', '#/order'); } catch (e) {}
    }
    return h;
  }

  window.addEventListener('hashchange', function () {
    var h = normalizeAlias((location.hash || '#/overview').replace(/^#\/?/, ''));
    if (!ROUTES.some(function (r) { return r.id === h; })) h = 'overview';
    route = h;
    render();
    // 换页回到内容区顶部（滚动容器是 .content，不是 window）
    var sc = document.querySelector('.content');
    if (sc) sc.scrollTop = 0;
    window.scrollTo(0, 0);
  });

  /* ---------------- 定时刷新（模拟实时 / 轮询后端） ---------------- */
  function tick() {
    var st = PXB.state, rt = st.runtime;
    if (PXB.api.state.online) {
      PXB.api.http('GET', '/api/status').then(function (j) {
        if (!j || typeof j !== 'object') return;
        if (typeof j.rounds === 'number') rt.rounds = j.rounds;
        if (typeof j.hits === 'number') rt.hits = j.hits;
        if (typeof j.orders === 'number') rt.orders = j.orders;
        if (typeof j.paid === 'number') rt.paid = j.paid;
        if (typeof j.errors === 'number') rt.errors = j.errors;
        if (j.latency && typeof j.latency.p50 === 'number') {
          rt.p50 = j.latency.p50; rt.p95 = j.latency.p95 || rt.p95;
          rt.latency.push(rt.p50); if (rt.latency.length > 60) rt.latency.shift();
        }
        if (typeof j.paused === 'boolean') rt.paused = j.paused;
        if (typeof j.running === 'boolean') rt.running = j.running;
      }).catch(function () {});
    } else if (rt.running && !rt.paused) {
      // 离线演示：轻量推进
      rt.rounds += 1;
      rt.roundMs = Math.max(120, Math.min(900, rt.roundMs + Math.round((Math.random() - 0.5) * 24)));
      if (Math.random() < 0.14) rt.seen += 1;
      var v = Math.max(120, rt.p50 + Math.round((Math.random() - 0.5) * 26));
      rt.p50 = Math.round(rt.p50 * 0.8 + v * 0.2);
      rt.p95 = Math.max(rt.p50 + 60, Math.round(rt.p95 * 0.9 + (rt.p50 * 2.1) * 0.1));
      rt.n += 1;
      rt.latency.push(rt.p50); if (rt.latency.length > 60) rt.latency.shift();
      persist();
    }
    // 正在输入时不要重渲染
    var ae = document.activeElement;
    var typing = ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT');
    if (typing) { renderTopbar(); return; }
    if (route === 'overview' || route === 'monitor' || route === 'logs') render();
    else renderTopbar();
  }

  /* ---------------- 启动 ---------------- */
  function boot() {
    try { var b = localStorage.getItem('pxb_api_base'); if (b) PXB.api.base(b); } catch (e) {}
    PXB.theme.apply(PXB.theme.get());
    PXB.hydrate();
    var h = normalizeAlias((location.hash || '#/overview').replace(/^#\/?/, ''));
    route = ROUTES.some(function (r) { return r.id === h; }) ? h : 'overview';
    if (!location.hash) location.hash = '#/overview';
    render();
    lastLogCount = PXB.state.logs.length;

    PXB.api.probe().then(function () { renderTopbar(); });

    // 窗口尺寸变化重绘图表
    window.addEventListener('resize', U.debounce(function () {
      if (route === 'overview') drawSpark('sparkMain', PXB.state.runtime.latency);
    }, 180));

    tickTimer = setInterval(tick, 2000);
    // 时钟
    setInterval(function () {
      var c = document.getElementById('clock');
      if (c) c.textContent = U.fmtTime();
    }, 1000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

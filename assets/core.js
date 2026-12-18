/* ============================================================
   px_catch_account 管理台 · 核心（命名空间 / 工具 / 存储 / API 适配）
   纯原生 JS，无依赖；可直接 file:// 打开（离线 Mock）
   ============================================================ */
(function () {
  'use strict';

  var PXB = window.PXB = window.PXB || {};
  PXB.version = '1.0.0';

  /* ---------------- 基础工具 ---------------- */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function pad(n) { return String(n).padStart(2, '0'); }
  function fmtTime(d) {
    d = d ? new Date(d) : new Date();
    return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  }
  function fmtDateTime(d) {
    d = d ? new Date(d) : new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + fmtTime(d);
  }
  function fmtDur(sec) {
    sec = Math.max(0, Math.floor(Number(sec) || 0));
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    if (h) return h + 'h ' + pad(m) + 'm';
    if (m) return m + 'm ' + pad(s) + 's';
    return s + 's';
  }
  function fmtMoney(v) {
    var n = Number(v);
    if (!isFinite(n)) return '-';
    return '¥' + n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function fmtNum(v) {
    var n = Number(v);
    if (!isFinite(n)) return '-';
    return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function debounce(fn, ms) {
    var t = null;
    return function () {
      var a = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, a); }, ms || 200);
    };
  }
  function uid() { return 'id_' + Math.random().toString(36).slice(2, 10); }
  function deepClone(o) { return JSON.parse(JSON.stringify(o)); }
  function pick(obj, path, def) {
    var cur = obj;
    var parts = String(path).split('.');
    for (var i = 0; i < parts.length; i++) {
      if (cur == null) return def;
      cur = cur[parts[i]];
    }
    return cur === undefined ? def : cur;
  }
  function setPath(obj, path, val) {
    var parts = String(path).split('.');
    var cur = obj;
    for (var i = 0; i < parts.length - 1; i++) {
      if (cur[parts[i]] == null || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
      cur = cur[parts[i]];
    }
    cur[parts[parts.length - 1]] = val;
    return obj;
  }
  function download(filename, text, mime) {
    var blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return false; });
    }
    try {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      var ok = document.execCommand('copy'); ta.remove();
      return Promise.resolve(ok);
    } catch (e) { return Promise.resolve(false); }
  }

  /* ---------------- Toast ---------------- */
  function toast(msg, kind, ms) {
    var box = $('#toasts');
    if (!box) {
      box = document.createElement('div');
      box.id = 'toasts'; box.className = 'toasts';
      document.body.appendChild(box);
    }
    var el = document.createElement('div');
    el.className = 'toast ' + (kind || '');
    var ic = kind === 'ok' ? '✓' : kind === 'bad' ? '✕' : kind === 'warn' ? '!' : 'i';
    el.innerHTML = '<span class="ic">' + ic + '</span><span class="msg">' + esc(msg) + '</span>';
    box.appendChild(el);
    setTimeout(function () {
      el.classList.add('out');
      setTimeout(function () { el.remove(); }, 220);
    }, ms || 3000);
  }

  /* ---------------- 确认 / 输入弹窗 ---------------- */
  function modal(opts) {
    return new Promise(function (resolve) {
      var mask = document.createElement('div');
      mask.className = 'modal-mask';
      var bodyHtml = opts.html || ('<div class="dim">' + esc(opts.text || '') + '</div>');
      mask.innerHTML =
        '<div class="modal" role="dialog" aria-modal="true">' +
          '<div class="modal-head"><h3>' + esc(opts.title || '确认') + '</h3>' +
            '<button class="btn ghost sm icon-btn" data-m="close">✕</button></div>' +
          '<div class="modal-body">' + bodyHtml + '</div>' +
          '<div class="modal-foot">' +
            (opts.cancelText === null ? '' : '<button class="btn ghost" data-m="cancel">' + esc(opts.cancelText || '取消') + '</button>') +
            '<button class="btn ' + (opts.danger ? 'danger' : 'primary') + '" data-m="ok">' + esc(opts.okText || '确定') + '</button>' +
          '</div>' +
        '</div>';
      document.body.appendChild(mask);
      var done = false;
      function close(val) {
        if (done) return;
        done = true;
        mask.remove();
        document.removeEventListener('keydown', onKey);
        resolve(val);
      }
      function onKey(e) { if (e.key === 'Escape') close(opts.cancelValue === undefined ? null : opts.cancelValue); }
      document.addEventListener('keydown', onKey);
      mask.addEventListener('click', function (e) {
        var b = e.target.closest('[data-m]');
        if (e.target === mask) return close(opts.cancelValue === undefined ? null : opts.cancelValue);
        if (!b) return;
        var act = b.getAttribute('data-m');
        if (act === 'ok') {
          if (typeof opts.onOk === 'function') {
            var v = opts.onOk(mask);
            if (v === false) return;
            close(v === undefined ? true : v);
          } else close(true);
        } else if (act === 'cancel' || act === 'close') {
          close(opts.cancelValue === undefined ? null : opts.cancelValue);
        }
      });
      setTimeout(function () {
        var f = mask.querySelector('input,textarea,select');
        if (f) f.focus();
      }, 30);
    });
  }
  function confirmDialog(title, text, danger) {
    return modal({ title: title, text: text, okText: '确定', danger: !!danger }).then(function (v) { return v === true; });
  }

  /* ---------------- 本地存储 ---------------- */
  var STORE_KEY = 'pxb_admin_v1';
  function loadStore() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {}; }
    catch (e) { return {}; }
  }
  function saveStore(patch) {
    var cur = loadStore();
    var next = Object.assign({}, cur, patch || {});
    try { localStorage.setItem(STORE_KEY, JSON.stringify(next)); } catch (e) {}
    return next;
  }
  function resetStore() { try { localStorage.removeItem(STORE_KEY); } catch (e) {} }

  /* ---------------- API 适配层 ----------------
     真实后端：同源（或 window.PXB_API_BASE）FastAPI
     提供：/api/status /api/pause /api/resume /api/order/{pid} /api/pay/{oid}
     其余扩展接口（/api/config /api/accounts ...）后端暂无 → 自动降级 Mock
  */
  var API_BASE = (window.PXB_API_BASE || '').replace(/\/$/, '');
  var apiState = { online: false, lastProbe: 0, probing: false, serverNote: '' };

  function http(method, path, body) {
    var opt = { method: method, headers: { 'Content-Type': 'application/json' }, cache: 'no-store' };
    if (body !== undefined) opt.body = JSON.stringify(body);
    return fetch(API_BASE + path, opt).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      var ct = r.headers.get('content-type') || '';
      return ct.indexOf('json') >= 0 ? r.json() : r.text();
    });
  }

  function probe() {
    if (apiState.probing) return Promise.resolve(apiState.online);
    apiState.probing = true;
    return http('GET', '/api/status').then(function (j) {
      apiState.online = !!(j && typeof j === 'object');
      apiState.lastProbe = Date.now();
      apiState.probing = false;
      return apiState.online;
    }).catch(function () {
      apiState.online = false;
      apiState.lastProbe = Date.now();
      apiState.probing = false;
      return false;
    });
  }

  /* ---------------- 简易事件总线 ---------------- */
  var listeners = {};
  function on(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); }
  function emit(ev, payload) {
    (listeners[ev] || []).forEach(function (fn) {
      try { fn(payload); } catch (e) { console.error(e); }
    });
  }

  /* ---------------- 主题（浅色 / 深色） ---------------- */
  var THEME_KEY = 'pxb_theme';
  function getTheme() {
    try { return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light'; }
    catch (e) { return 'light'; }
  }
  function applyTheme(t) {
    t = t === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', t);
    return t;
  }
  function setTheme(t) {
    t = applyTheme(t);
    try { localStorage.setItem(THEME_KEY, t); } catch (e) {}
    emit('theme', t);
    return t;
  }
  function toggleTheme() { return setTheme(getTheme() === 'dark' ? 'light' : 'dark'); }

  PXB.util = {
    esc: esc, $: $, $$: $$, pad: pad, fmtTime: fmtTime, fmtDateTime: fmtDateTime,
    fmtDur: fmtDur, fmtMoney: fmtMoney, fmtNum: fmtNum, debounce: debounce, uid: uid,
    deepClone: deepClone, pick: pick, setPath: setPath, download: download, copyText: copyText
  };
  PXB.toast = toast;
  PXB.modal = modal;
  PXB.confirm = confirmDialog;
  PXB.store = { load: loadStore, save: saveStore, reset: resetStore, KEY: STORE_KEY };
  PXB.api = {
    http: http, probe: probe, state: apiState,
    base: function (v) { if (v !== undefined) API_BASE = String(v || '').replace(/\/$/, ''); return API_BASE; }
  };
  PXB.bus = { on: on, emit: emit };
  PXB.theme = {
    key: THEME_KEY,
    get: getTheme,
    apply: applyTheme,
    set: setTheme,
    toggle: toggleTheme
  };
})();

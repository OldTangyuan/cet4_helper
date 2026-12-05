/* 全局命名空间与通用工具 */
(function () {
  'use strict';

  var App = (window.App = window.App || {});
  App.views = {};

  App.$ = function (sel, root) { return (root || document).querySelector(sel); };
  App.$$ = function (sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  };

  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  App.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ESC[c]; });
  };

  App.debounce = function (fn, wait) {
    var timer = null;
    return function () {
      var args = arguments, self = this;
      clearTimeout(timer);
      timer = setTimeout(function () { fn.apply(self, args); }, wait);
    };
  };

  App.shuffle = function (list) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  };

  App.clamp = function (n, min, max) { return Math.min(max, Math.max(min, n)); };

  App.dateKey = function (d) {
    var m = d.getMonth() + 1, day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
  };
  App.todayKey = function () { return App.dateKey(new Date()); };
  App.dayKey = function (offset) {
    var d = new Date();
    d.setDate(d.getDate() + (offset || 0));
    return App.dateKey(d);
  };
  App.dayNumber = function (key) {
    var p = key.split('-');
    return Math.floor(Date.UTC(+p[0], +p[1] - 1, +p[2]) / 86400000);
  };
  App.shortDate = function (key) {
    var p = key.split('-');
    return +p[1] + '/' + (+p[2]);
  };
  App.daysBetween = function (fromKey, toKey) {
    return App.dayNumber(toKey) - App.dayNumber(fromKey);
  };

  /* 图标 */
  var ICONS = {
    star: '<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="12 2.5 15 8.6 21.6 9.5 16.8 14.2 18 20.8 12 17.6 6 20.8 7.2 14.2 2.4 9.5 9 8.6"/></svg>',
    starFill: '<svg viewBox="0 0 24 24" aria-hidden="true" style="fill:currentColor"><polygon points="12 2.5 15 8.6 21.6 9.5 16.8 14.2 18 20.8 12 17.6 6 20.8 7.2 14.2 2.4 9.5 9 8.6"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
    x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>',
    volume: '<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9.5 9.5 0 0 1 0 13"/></svg>',
    plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>',
    download: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m0 0-4-4m4 4 4-4M4 20h16"/></svg>',
    upload: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3m0 0-4 4m4-4 4 4M4 20h16"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 4v5h-5"/></svg>',
    arrowLeft: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5m0 0 6-6m-6 6 6 6"/></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true" style="fill:currentColor;stroke:none"><polygon points="7 4 20 12 7 20"/></svg>',
    edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17v3z"/></svg>',
    help: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.7M12 17h.01"/></svg>'
  };
  App.icon = function (name) { return ICONS[name] || ''; };

  /* 轻提示 */
  App.toast = function (text, kind) {
    var box = App.$('#toasts');
    if (!box) return;
    var el = document.createElement('div');
    el.className = 'toast' + (kind ? ' ' + kind : '');
    el.textContent = text;
    box.appendChild(el);
    setTimeout(function () {
      el.style.transition = 'opacity .25s, transform .25s';
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
      setTimeout(function () { el.remove(); }, 260);
    }, 2200);
  };

  /* 弹窗 */
  App.openModal = function (id) {
    var m = App.$('#' + id);
    if (!m) return;
    m.hidden = false;
    document.body.style.overflow = 'hidden';
  };
  App.closeModal = function (id) {
    var m = App.$('#' + id);
    if (!m) return;
    m.hidden = true;
    if (!App.$$('.modal:not([hidden])').length) document.body.style.overflow = '';
  };
  App.closeAllModals = function () {
    App.$$('.modal').forEach(function (m) { m.hidden = true; });
    document.body.style.overflow = '';
  };

  /* 确认框（避免使用原生 confirm） */
  App.confirm = function (opts) {
    return new Promise(function (resolve) {
      var wrap = document.createElement('div');
      wrap.className = 'modal';
      wrap.innerHTML =
        '<div class="modal-card" style="width:min(420px,100%)">' +
        '<div class="modal-title">' + App.esc(opts.title || '确认操作') + '</div>' +
        '<p class="muted" style="margin-top:6px">' + App.esc(opts.text || '') + '</p>' +
        '<div class="result-actions" style="justify-content:flex-end;margin-top:22px">' +
        '<button class="btn" data-act="cancel" type="button">' + App.esc(opts.cancelText || '取消') + '</button>' +
        '<button class="btn ' + (opts.danger ? 'danger' : 'primary') + '" data-act="ok" type="button">' +
        App.esc(opts.okText || '确定') + '</button></div></div>';
      document.body.appendChild(wrap);
      document.body.style.overflow = 'hidden';

      function done(v) {
        wrap.remove();
        if (!App.$$('.modal:not([hidden])').length) document.body.style.overflow = '';
        resolve(v);
      }
      wrap.addEventListener('click', function (e) {
        var act = e.target.closest('[data-act]');
        if (act) return done(act.dataset.act === 'ok');
        if (e.target === wrap) done(false);
      });
      var okBtn = wrap.querySelector('[data-act="ok"]');
      if (okBtn) okBtn.focus();
    });
  };

  /* 事件委托 */
  App.on = function (root, type, selector, handler) {
    root.addEventListener(type, function (e) {
      var t = e.target.closest(selector);
      if (t && root.contains(t)) handler(e, t);
    });
  };

  App.isNarrow = function () {
    return window.matchMedia('(max-width: 900px)').matches;
  };
})();

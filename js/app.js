/* 路由、主题与初始化 */
(function () {
  'use strict';

  var App = window.App, Store = App.Store;
  var VIEWS = ['home', 'search', 'quiz', 'book'];
  var current = null;

  function hashView() {
    var h = (location.hash || '').replace(/^#\/?/, '');
    return VIEWS.indexOf(h) !== -1 ? h : 'home';
  }

  App.go = function (name, skipHash) {
    if (VIEWS.indexOf(name) === -1) name = 'home';
    VIEWS.forEach(function (v) {
      var el = App.$('#view-' + v), active = v === name;
      el.hidden = !active;
      if (App.views[v]) { if (active) App.views[v].show(); else App.views[v].hide(); }
    });
    App.$$('#nav .nav-item').forEach(function (b) {
      b.classList.toggle('active', b.dataset.view === name);
    });
    current = name;
    if (!skipHash && location.hash !== '#/' + name) location.hash = '#/' + name;
    window.scrollTo(0, 0);
  };
  App.currentView = function () { return current; };

  App.applyTheme = function () {
    var pref = Store.settings().theme || 'auto';
    var dark = pref === 'dark' ||
      (pref === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  };

  function isField(el) {
    var tag = el && el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (el && el.isContentEditable);
  }

  function closeTopModal() {
    var open = App.$$('.modal:not([hidden])');
    if (!open.length) return false;
    var top = open[open.length - 1];
    if (top.id === 'wordModal') App.WordView.close();
    else if (top.id === 'settingsModal') App.closeModal('settingsModal');
    else {
      var cancel = top.querySelector('[data-act="cancel"]');
      if (cancel) cancel.click(); else top.remove();
    }
    return true;
  }

  function init() {
    App.Data.init();
    App.applyTheme();

    ['home', 'search', 'quiz', 'book', 'settings'].forEach(function (v) {
      if (App.views[v] && App.views[v].init) App.views[v].init();
    });

    App.on(App.$('#nav'), 'click', '.nav-item', function (e, b) { App.go(b.dataset.view); });

    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-close]')) { closeTopModal(); return; }
      if (e.target.classList && e.target.classList.contains('modal')) closeTopModal();
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (closeTopModal()) e.preventDefault();
        return;
      }
      if (e.key === '/' && !isField(e.target) && !App.$$('.modal:not([hidden])').length) {
        e.preventDefault();
        App.go('search');
        App.views.search.focus();
      }
    });

    App.$('#btnTheme').addEventListener('click', function () {
      var now = document.documentElement.getAttribute('data-theme');
      Store.setSetting('theme', now === 'dark' ? 'light' : 'dark');
      App.applyTheme();
    });

    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    if (mq.addEventListener) mq.addEventListener('change', App.applyTheme);

    window.addEventListener('hashchange', function () { App.go(hashView(), true); });
    App.go(hashView(), true);

    /* 其他标签页改了学习记录：只刷新数据驱动的视图，不打断进行中的抽查 */
    Store.onSync(function () {
      App.applyTheme();
      ['home', 'book'].forEach(function (v) {
        if (App.views[v].active && App.views[v].refresh) App.views[v].refresh();
      });
      App.toast('已同步其他标签页的学习进度');
    });

    /* 空闲时预加载完整查询词库 */
    setTimeout(function () { App.Data.ensureDict(); }, 1500);
  }

  init();
})();

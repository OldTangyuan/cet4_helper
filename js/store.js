/* 学习状态：持久化、间隔重复、统计、抽查词池 */
(function () {
  'use strict';

  var App = window.App;
  var KEY = 'cet4-assistant:v1';
  var CORRUPT_KEY = KEY + ':corrupt';

  function blankWord() {
    return { st: 0, ivl: 0, ease: 2.5, reps: 0, due: 0, last: 0,
             ok: 0, bad: 0, star: 0, wrong: 0, note: '' };
  }

  function defaults() {
    return {
      v: 1,
      createdAt: Date.now(),
      savedAt: 0,
      settings: { dailyGoal: 20, quizCount: 20, ttsRate: 0.9, autoSpeak: true, theme: 'auto' },
      words: {},
      daily: {},
      sessions: []
    };
  }

  function num(v) { return typeof v === 'number' && isFinite(v) ? v : 0; }

  /* 记录可能来自损坏的存储或外来备份，逐字段收敛成合法值，避免后续读写抛错 */
  function sanitizeRec(r) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
    var b = blankWord();
    ['ivl', 'reps', 'due', 'last', 'ok', 'bad', 'star', 'wrong'].forEach(function (f) {
      b[f] = Math.max(0, Math.floor(num(r[f])));
    });
    b.st = r.st === 1 || r.st === 2 ? r.st : 0;
    b.ease = num(r.ease) >= 1.3 && num(r.ease) <= 2.8 ? num(r.ease) : 2.5;
    b.note = typeof r.note === 'string' ? r.note.slice(0, 500) : '';
    return b;
  }

  function sanitizeMap(src, fn) {
    var out = {};
    if (!src || typeof src !== 'object') return out;
    Object.keys(src).forEach(function (k) {
      var v = fn(src[k]);
      if (v) out[k] = v;
    });
    return out;
  }

  function sanitizeDaily(d) {
    if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
    return { n: num(d.n), r: num(d.r), ok: num(d.ok), t: num(d.t) };
  }

  function sanitizeSessions(list) {
    if (!Array.isArray(list)) return [];
    return list.filter(function (s) { return s && typeof s === 'object' && !Array.isArray(s); }).slice(-300);
  }

  function merge(base, data) {
    base.settings = Object.assign(base.settings,
      data.settings && typeof data.settings === 'object' ? data.settings : {});
    base.words = sanitizeMap(data.words, sanitizeRec);
    base.daily = sanitizeMap(data.daily, sanitizeDaily);
    base.sessions = sanitizeSessions(data.sessions);
    base.createdAt = num(data.createdAt) || base.createdAt;
    base.savedAt = num(data.savedAt);
    return base;
  }

  function load() {
    var base = defaults(), raw = null, data = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { return base; }
    if (!raw) return base;
    try { data = JSON.parse(raw); } catch (e) { data = null; }
    if (!data || typeof data !== 'object') {
      /* 保留原始串，否则下一次写入会把还能抢救的记录彻底覆盖 */
      try { localStorage.setItem(CORRUPT_KEY, raw); } catch (e) {}
      App.toast('本地学习记录已损坏，原始数据已另存备份，请从设置里导入备份恢复', 'bad');
      return base;
    }
    return merge(base, data);
  }

  var state = load();
  var saveTimer = null;
  var failed = false;
  var listeners = [];

  function storageIsNewer() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return false;
      var d = JSON.parse(raw);
      return !!d && num(d.savedAt) > state.savedAt;
    } catch (e) { return false; }
  }

  function trimForQuota() {
    state.sessions = state.sessions.slice(-50);
    var days = Object.keys(state.daily).sort();
    while (days.length > 180) delete state.daily[days.shift()];
  }

  function write() {
    state.savedAt = Date.now();
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      failed = false;
      return true;
    } catch (e) {
      return false;
    }
  }

  function notify() {
    listeners.forEach(function (fn) {
      try { fn(); } catch (e) {}
    });
  }

  /* 其他标签页写入了更新的数据：放弃本地的旧快照，避免覆盖 */
  function sync() {
    state = load();
    notify();
  }

  /* force: 明确要覆盖（导入、清空），跳过“别人更新”判断 */
  function save(force) {
    if (!force && storageIsNewer()) { sync(); return; }
    if (write()) return;
    trimForQuota();
    if (write()) return;
    if (!failed) App.toast('本地存储空间不足，进度可能无法保存', 'bad');
    failed = true;
  }

  function saveSoon() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 250);
  }
  window.addEventListener('pagehide', function () { save(); });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') save();
  });
  window.addEventListener('storage', function (e) {
    if (e.key === KEY && e.newValue) sync();
  });

  var Store = (App.Store = {});

  Store.onSync = function (fn) { listeners.push(fn); };

  Store.settings = function () { return state.settings; };
  Store.setSetting = function (k, v) {
    state.settings[k] = v;
    saveSoon();
  };

  Store.today = function () { return App.dayNumber(App.todayKey()); };

  /* ---------- 单词记录 ---------- */
  Store.rec = function (key) {
    var r = state.words[key];
    if (!r) return blankWord();
    var b = blankWord();
    for (var k in b) if (!(k in r)) r[k] = b[k];
    return r;
  };
  Store.ensure = function (key) {
    if (!state.words[key]) state.words[key] = blankWord();
    return state.words[key];
  };
  Store.has = function (key) { return !!state.words[key]; };
  Store.allWords = function () { return state.words; };

  Store.setNote = function (key, text) {
    Store.ensure(key).note = String(text || '').slice(0, 500);
    saveSoon();
  };

  Store.toggleStar = function (key) {
    var r = Store.ensure(key);
    r.star = r.star ? 0 : Date.now();
    saveSoon();
    return !!r.star;
  };

  Store.toggleMastered = function (key) {
    var r = Store.ensure(key), today = Store.today();
    if (r.st === 2) {
      r.st = 1;
      r.ivl = Math.min(r.ivl, 1);
      r.due = today;
    } else {
      r.st = 2;
      r.ivl = Math.max(r.ivl, 30);
      r.due = today + r.ivl;
      r.wrong = 0;
    }
    r.last = today;
    saveSoon();
    return r.st === 2;
  };

  Store.clearWrong = function (key) {
    var r = state.words[key];
    if (r) { r.wrong = 0; saveSoon(); }
  };

  /* ---------- 间隔重复（简化 SM-2） ----------
     q: 0 不会 / 1 模糊 / 2 认识 / 3 太简单
     opts.selfRated: 闪卡自评，未经题目验证，间隔不加速、也不会判定为已掌握 */
  Store.grade = function (key, q, opts) {
    var r = Store.ensure(key), today = Store.today();
    var wasNew = r.st === 0;
    var self = !!(opts && opts.selfRated);

    if (q === 0) {
      r.reps = 0;
      r.ivl = 0;
      r.ease = Math.max(1.3, +(r.ease - 0.2).toFixed(2));
      r.bad++;
      r.wrong = Date.now();
    } else {
      if (q === 1) {
        r.ivl = r.ivl < 1 ? 1 : Math.max(r.ivl + 1, Math.round(r.ivl * 1.2));
        r.ease = Math.max(1.3, +(r.ease - 0.15).toFixed(2));
      } else if (q === 2) {
        r.ivl = r.ivl <= 1 ? 2 : Math.round(r.ivl * r.ease);
      } else {
        r.ivl = r.ivl <= 1 ? 4 : Math.round(r.ivl * r.ease * 1.3);
        r.ease = Math.min(2.8, +(r.ease + 0.15).toFixed(2));
      }
      if (self && r.ivl > 3) r.ivl = 3;
      r.reps++;
      r.ok++;
    }

    if (r.st === 0) r.st = 1;
    if (r.st !== 2 && r.ivl >= 21 && !self) r.st = 2;
    r.due = today + r.ivl;
    r.last = today;

    var dk = App.todayKey();
    var d = state.daily[dk] || (state.daily[dk] = { n: 0, r: 0, ok: 0, t: 0 });
    d.t++;
    if (q > 0) d.ok++;
    if (wasNew) d.n++; else d.r++;

    saveSoon();
    return { wasNew: wasNew, mastered: r.st === 2 };
  };

  Store.logSession = function (s) {
    state.sessions.push({ t: Date.now(), mode: s.mode, scope: s.scope, total: s.total, ok: s.ok, ms: s.ms });
    if (state.sessions.length > 300) state.sessions = state.sessions.slice(-300);
    saveSoon();
  };

  /* ---------- 统计 ---------- */
  Store.stats = function () {
    var today = Store.today(), todayKey = App.todayKey();
    var s = { total: App.Data && App.Data.core ? App.Data.core.length : 0,
              nw: 0, learning: 0, mastered: 0, starred: 0, wrong: 0, due: 0,
              todayNew: 0, todayReview: 0, todayOk: 0, todayTotal: 0, streak: 0 };

    var core = (App.Data && App.Data.core) || [];
    core.forEach(function (e) {
      var r = state.words[e.key], st = r ? r.st : 0;
      if (st === 0) s.nw++; else if (st === 1) s.learning++; else s.mastered++;
    });
    for (var k in state.words) {
      var w = state.words[k];
      if (w.star) s.starred++;
      if (w.wrong) s.wrong++;
      if (w.st === 1 && w.due <= today) s.due++;
    }

    var d = state.daily[todayKey];
    if (d) { s.todayNew = d.n; s.todayReview = d.r; s.todayOk = d.ok; s.todayTotal = d.t; }

    var cur = d && d.t > 0 ? 0 : -1, guard = 0;
    while (guard++ < 400) {
      var day = state.daily[App.dayKey(cur)];
      if (day && day.t > 0) { s.streak++; cur--; } else break;
    }
    return s;
  };

  Store.daily = function (key) { return state.daily[key] || null; };
  Store.weekStats = function () {
    var out = [];
    for (var i = 6; i >= 0; i--) {
      var key = App.dayKey(-i), d = state.daily[key];
      out.push({ key: key, label: App.shortDate(key), n: d ? d.n : 0, r: d ? d.r : 0, t: d ? d.t : 0 });
    }
    return out;
  };
  Store.sessions = function () { return state.sessions; };

  /* ---------- 词池 ---------- */
  function byLetter(word, letter) {
    return !letter || word.charAt(0).toLowerCase() === letter;
  }

  /* 新词顺序：先背四级标签词（高中基础词靠后），同级按词频 */
  function newWordOrder(a, b) {
    var pa = a.tags.indexOf('cet4') !== -1 ? 0 : 1, pb = b.tags.indexOf('cet4') !== -1 ? 0 : 1;
    if (pa !== pb) return pa - pb;
    return (a.frq || 1e9) - (b.frq || 1e9) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  }

  Store.freshWords = function (letter) {
    return App.Data.core.filter(function (e) {
      if (!byLetter(e.word, letter)) return false;
      var r = state.words[e.key];
      return !r || r.st === 0;
    }).sort(newWordOrder);
  };

  Store.scopeCounts = function () {
    var today = Store.today();
    var c = { smartDue: 0, smartNew: 0, all: 0, star: 0, wrong: 0, nw: 0, learning: 0, mastered: 0 };
    var core = App.Data.core;
    c.all = core.length;
    core.forEach(function (e) {
      var r = state.words[e.key];
      if (!r || r.st === 0) { c.smartNew++; c.nw++; }
      else if (r.st === 1) { c.learning++; if (r.due <= today) c.smartDue++; }
      else c.mastered++;
    });
    for (var k in state.words) {
      if (state.words[k].star) c.star++;
      if (state.words[k].wrong) c.wrong++;
    }
    return c;
  };

  /* opts: { scope, letter, order }  返回 { list, dueCount, newCount } */
  Store.pool = function (opts) {
    var scope = opts.scope || 'smart', letter = opts.letter || '';
    var core = App.Data.core, today = Store.today();
    var list = [], dueCount = 0, newCount = 0;

    if (scope === 'star' || scope === 'wrong') {
      var field = scope === 'star' ? 'star' : 'wrong';
      var picked = [];
      for (var k in state.words) {
        var r = state.words[k];
        if (!r[field]) continue;
        var e = App.Data.get(k);
        if (!e || !byLetter(e.word, letter)) continue;
        picked.push({ e: e, t: r[field] });
      }
      picked.sort(function (a, b) { return b.t - a.t; });
      list = picked.map(function (p) { return p.e; });
    } else if (scope === 'smart') {
      var due = [], rest = [];
      core.forEach(function (e) {
        if (!byLetter(e.word, letter)) return;
        var rec = state.words[e.key];
        if (!rec || rec.st === 0) return;
        if (rec.st === 1 && rec.due <= today) due.push({ e: e, d: rec.due });
        else if (rec.st === 1) rest.push({ e: e, d: rec.due });
      });
      var fresh = Store.freshWords(letter);
      due.sort(function (a, b) { return a.d - b.d; });
      rest.sort(function (a, b) { return a.d - b.d; });
      dueCount = due.length;
      newCount = fresh.length;
      list = due.map(function (x) { return x.e; })
        .concat(fresh)
        .concat(rest.map(function (x) { return x.e; }));
    } else if (scope === 'due') {
      var dueList = [];
      core.forEach(function (e) {
        if (!byLetter(e.word, letter)) return;
        var rec = state.words[e.key];
        if (rec && rec.st === 1 && rec.due <= today) dueList.push({ e: e, d: rec.due });
      });
      dueList.sort(function (a, b) { return a.d - b.d; });
      dueCount = dueList.length;
      list = dueList.map(function (x) { return x.e; });
    } else {
      list = core.filter(function (e) {
        if (!byLetter(e.word, letter)) return false;
        if (scope === 'all') return true;
        var st = scope === 'nw' ? 0 : scope === 'learning' ? 1 : 2;
        var r = state.words[e.key];
        return ((r && r.st) || 0) === st;
      });
    }

    if (scope !== 'smart' && scope !== 'due') {
      if (opts.order === 'random') list = App.shuffle(list);
      else list.sort(newWordOrder);
    }
    return { list: list, dueCount: dueCount, newCount: newCount };
  };

  /* 词本批量操作 */
  Store.bulk = function (keys, action) {
    keys.forEach(function (k) {
      if (action === 'star') { var a = Store.ensure(k); if (!a.star) a.star = Date.now(); }
      else if (action === 'unstar') { var b = state.words[k]; if (b) b.star = 0; }
      else if (action === 'master') {
        var c = Store.ensure(k);
        if (c.st !== 2) { c.st = 2; c.ivl = Math.max(c.ivl, 30); c.due = Store.today() + c.ivl; c.wrong = 0; }
      } else if (action === 'unmaster') {
        var d = Store.ensure(k);
        if (d.st === 2) { d.st = 1; d.ivl = Math.min(d.ivl, 1); d.due = Store.today(); }
      } else if (action === 'clearWrong') { var f = state.words[k]; if (f) f.wrong = 0; }
    });
    saveSoon();
  };

  /* ---------- 备份 ---------- */
  Store.exportData = function () {
    return JSON.stringify({ app: 'cet4-assistant', v: 1, exportedAt: new Date().toISOString(), data: state }, null, 2);
  };

  Store.importData = function (text) {
    var parsed = JSON.parse(text);
    var data = parsed && parsed.data ? parsed.data : parsed;
    if (!data || typeof data !== 'object' || !data.words || typeof data.words !== 'object') {
      throw new Error('文件格式不正确');
    }
    var prev = state;
    state = merge(defaults(), data);
    /* 先落盘再生效：写不进去就保持原样，避免“提示成功但刷新后回到旧数据” */
    if (!write()) {
      trimForQuota();
      if (!write()) {
        state = prev;
        throw new Error('本地存储空间不足，导入已取消');
      }
    }
    notify();
  };

  Store.resetProgress = function () {
    state.words = {};
    state.daily = {};
    state.sessions = [];
    save(true);
    notify();
  };
})();

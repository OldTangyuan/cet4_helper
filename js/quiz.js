/* 抽查：9 种题型 × 3 档难度，带记忆校验（限时、提示降级、错词间隔重测、答错重拼） */
(function () {
  'use strict';

  var App = window.App, Store = App.Store, Data = App.Data;
  var view = (App.views.quiz = { active: false });

  var MODES = [
    { id: 'en2cn', name: '英选汉', desc: '看英文单词，从多个中文释义里选出正确的一个' },
    { id: 'cn2en', name: '汉选英', desc: '看中文释义，从形近词里选出正确的英文单词' },
    { id: 'def2en', name: '英释选词', desc: '看英文释义，选出对应的单词' },
    { id: 'multi', name: '多选释义', desc: '选出该词的全部正确释义，漏选或多选都算错' },
    { id: 'spell', name: '拼写', desc: '看中文释义默写单词；用了提示只能记为模糊' },
    { id: 'listen', name: '听写', desc: '听发音默写单词' },
    { id: 'match', name: '配对连线', desc: '一次 5 个单词，逐个与释义配对' },
    { id: 'card', name: '闪卡', desc: '翻卡自评；自评“认识”只记为模糊，需在抽查题型中答对才算认识' },
    { id: 'mix', name: '混合', desc: '每题随机抽一种题型，最接近真实考试' }
  ];

  var LEVELS = [
    { id: 'easy', name: '轻松', desc: '4 选 1，可提示，错词最后统一重练',
      opts: 4, similar: false, hint: true, timer: 0, spaced: false, retype: false },
    { id: 'normal', name: '标准', desc: '6 选 1，干扰项同词性或形近，错词隔几题重测，答错要重拼一遍',
      opts: 6, similar: true, hint: true, timer: 0, spaced: true, retype: true },
    { id: 'hard', name: '严格', desc: '8 选 1，无提示，每题限时 15 秒，超时判错',
      opts: 8, similar: true, hint: false, timer: 15, spaced: true, retype: true }
  ];

  var SCOPES = [
    { id: 'smart', name: '智能抽查', desc: '先复习到期，再学新词' },
    { id: 'due', name: '到期复习', desc: '按记忆曲线到期' },
    { id: 'all', name: '全部四级', desc: '四级全部词汇' },
    { id: 'star', name: '生词本', desc: '收藏的单词' },
    { id: 'wrong', name: '错词本', desc: '抽查中答错的词' },
    { id: 'nw', name: '未学', desc: '还没学过的词' },
    { id: 'learning', name: '学习中', desc: '已学但未掌握' },
    { id: 'mastered', name: '已掌握', desc: '检验掌握程度' }
  ];

  var COUNTS = [10, 20, 30, 50, 'all'];
  var LUCKY_MS = 1500;      /* 选择题在这个时间内答对视为疑似蒙对 */
  var MAX_RECHECK = 2;      /* 同一轮里一个词最多重测次数 */

  var cfg = { mode: 'mix', scope: 'smart', letter: '', count: 20, order: 'freq', level: 'normal' };
  var session = null;

  function byId(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function modeOf(id) { return byId(MODES, id); }
  function levelOf(id) { return byId(LEVELS, id); }
  function scopeName(id) { var s = byId(SCOPES, id); return s ? s.name : id; }

  function loadCfg() {
    var saved = Store.settings().quizCfg;
    if (saved && typeof saved === 'object') {
      if (modeOf(saved.mode)) cfg.mode = saved.mode;
      if (byId(SCOPES, saved.scope)) cfg.scope = saved.scope;
      cfg.letter = saved.letter || '';
      cfg.count = saved.count || 20;
      cfg.order = saved.order === 'random' ? 'random' : 'freq';
      if (levelOf(saved.level)) cfg.level = saved.level;
    }
  }
  function saveCfg() { Store.setSetting('quizCfg', cfg); }

  function shortLine(l) { return l.length > 48 ? l.slice(0, 46) + '…' : l; }
  function shortText(e) { return shortLine(Data.shortMeaning(e)); }
  function meaningLines(e, max) {
    var arr = Data.lines(e.translation).slice(0, max || 3);
    if (!arr.length) arr = Data.lines(e.definition).slice(0, 2);
    return arr;
  }
  function norm(s) {
    return String(s || '').toLowerCase().replace(/[\s\-'.]/g, '');
  }

  /* ================= 设置面板 ================= */
  function scopeCountText(id, c) {
    switch (id) {
      case 'smart': return '到期 ' + c.smartDue + ' · 新词 ' + c.smartNew;
      case 'due': return c.smartDue + ' 词';
      case 'all': return c.all + ' 词';
      case 'star': return c.star + ' 词';
      case 'wrong': return c.wrong + ' 词';
      case 'nw': return c.nw + ' 词';
      case 'learning': return c.learning + ' 词';
      case 'mastered': return c.mastered + ' 词';
    }
    return '';
  }

  function renderSetup() {
    var c = Store.scopeCounts();
    var letters = Data.letters();
    var pool = Store.pool({ scope: cfg.scope, letter: cfg.letter, order: cfg.order });
    var n = cfg.count === 'all' ? pool.list.length : Math.min(+cfg.count, pool.list.length);
    var lv = levelOf(cfg.level), cur = modeOf(cfg.mode);

    var modeButtons = MODES.map(function (m) {
      return '<button type="button" data-mode="' + m.id + '"' + (cfg.mode === m.id ? ' class="active"' : '') +
        ' title="' + App.esc(m.desc) + '">' + m.name + '</button>';
    }).join('');

    var levelButtons = LEVELS.map(function (l) {
      return '<button type="button" data-level="' + l.id + '"' + (cfg.level === l.id ? ' class="active"' : '') +
        ' title="' + App.esc(l.desc) + '">' + l.name + '</button>';
    }).join('');

    var scopeButtons = SCOPES.map(function (s) {
      return '<button class="scope' + (cfg.scope === s.id ? ' active' : '') + '" type="button" data-scope="' + s.id + '">' +
        '<b>' + s.name + '</b><span>' + scopeCountText(s.id, c) + '</span></button>';
    }).join('');

    var letterOptions = '<option value="">全部</option>' + letters.map(function (l) {
      return '<option value="' + l + '"' + (cfg.letter === l ? ' selected' : '') + '>' + l + '</option>';
    }).join('');

    var countButtons = COUNTS.map(function (k) {
      return '<button type="button" data-count="' + k + '"' + (String(cfg.count) === String(k) ? ' class="active"' : '') + '>' +
        (k === 'all' ? '全部' : k) + '</button>';
    }).join('');

    var summary = pool.list.length
      ? '本次将抽查 <b>' + n + '</b> 词' +
        (cfg.scope === 'smart' ? '（到期复习 ' + Math.min(pool.dueCount, n) + ' + 新词 ' +
          Math.max(0, Math.min(n - pool.dueCount, pool.newCount)) + '）' : '') +
        ' · ' + lv.opts + ' 选 1' + (lv.timer ? ' · 限时 ' + lv.timer + ' 秒' : '')
      : '该范围内没有单词，换个范围试试';

    App.$('#quizSetup').innerHTML =
      '<div class="setup-title">抽查记忆</div>' +
      '<div class="setup-sub">共 ' + c.all + ' 个四级词汇 · 已掌握 ' + c.mastered + ' · 学习中 ' + c.learning +
        ' · 待复习 ' + c.smartDue + '</div>' +
      '<div class="setup-row"><label>抽查模式 · ' + App.esc(cur ? cur.desc : '') + '</label>' +
        '<div class="segmented" id="quizModes">' + modeButtons + '</div></div>' +
      '<div class="setup-row"><label>难度 · ' + App.esc(lv.desc) + '</label>' +
        '<div class="segmented" id="quizLevels">' + levelButtons + '</div></div>' +
      '<div class="setup-row"><label>抽查范围</label><div class="scope-grid" id="quizScopes">' + scopeButtons + '</div></div>' +
      '<div class="setup-row"><label>题量与顺序</label>' +
        '<div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center">' +
          '<div class="segmented" id="quizCounts">' + countButtons + '</div>' +
          '<div class="segmented" id="quizOrder">' +
            '<button type="button" data-order="freq"' + (cfg.order === 'freq' ? ' class="active"' : '') + '>词频优先</button>' +
            '<button type="button" data-order="random"' + (cfg.order === 'random' ? ' class="active"' : '') + '>随机</button>' +
          '</div>' +
          '<select class="select sm" id="quizLetter" style="width:auto" aria-label="首字母">' + letterOptions + '</select>' +
        '</div></div>' +
      '<div class="setup-foot"><div class="setup-summary" id="quizSummary">' + summary + '</div>' +
        '<button class="btn primary lg" id="quizStart" type="button"' + (pool.list.length ? '' : ' disabled') + '>' +
          App.icon('play') + ' 开始抽查</button></div>';
  }

  /* ================= 抽题 ================= */
  function pickMixType(e) {
    var bag = ['en2cn', 'en2cn', 'cn2en', 'cn2en', 'def2en', 'def2en', 'spell', 'spell', 'multi', 'multi'];
    var t = bag[Math.floor(Math.random() * bag.length)];
    if (t === 'def2en' && !Data.lines(e.definition).length) t = 'cn2en';
    if (t === 'multi' && Data.lines(e.translation).length < 2) t = 'en2cn';
    return t;
  }

  function fillChoice(q, e, type) {
    var forWord = type !== 'en2cn';
    var ds = Data.distractors(e, Data.core, session.lv.opts - 1,
      { similar: session.lv.similar, forWord: forWord });
    var opts = ds.map(function (d) {
      return { text: forWord ? d.word : shortText(d), correct: false, entry: d };
    });
    opts.push({ text: forWord ? e.word : shortText(e), correct: true, entry: e });
    q.type = type;
    q.options = App.shuffle(opts);
  }

  function fillMulti(q, e) {
    var lines = Data.lines(e.translation);
    if (lines.length < 2) return false;
    var picks = lines.slice(0, 3);
    var total = Math.min(8, Math.max(5, picks.length + 3));
    var opts = picks.map(function (l) { return { text: shortLine(l), correct: true }; });
    var used = { }, pool = App.shuffle(Data.core);
    for (var i = 0; i < pool.length && opts.length < total; i++) {
      var d = pool[i];
      if (used[d.key] || d.key === e.key) continue;
      var m = shortLine(Data.shortMeaning(d));
      if (!m || used[m]) continue;
      var clash = false;
      for (var j = 0; j < opts.length; j++) if (Data.ambiguous(opts[j].text, m)) { clash = true; break; }
      if (clash) continue;
      used[d.key] = 1; used[m] = 1;
      opts.push({ text: m, correct: false });
    }
    q.type = 'multi';
    q.options = App.shuffle(opts);
    q.picks = {};
    return true;
  }

  function buildMatch(q) {
    var items = [], seen = {}, end = session.idx;
    for (var i = session.idx; i < session.queue.length && items.length < 5; i++) {
      var e = session.queue[i];
      end = i + 1;
      if (!e || seen[e.key]) continue;
      seen[e.key] = 1;
      items.push({ entry: e, done: false, wrong: 0, graded: false,
                   recheck: !!session.recheck[e.key] || session.round === 2 });
    }
    if (items.length < 2) { fillChoice(q, session.queue[session.idx], 'en2cn'); return q; }
    q.type = 'match';
    q.size = end - session.idx;
    q.items = items;
    q.rights = App.shuffle(items.map(function (it, idx) {
      return { idx: idx, text: shortLine(Data.shortMeaning(it.entry)) || '—' };
    }));
    q.selL = -1; q.selR = -1; q.matched = {};
    q.timerSec = session.lv.timer * items.length;
    return q;
  }

  function buildQuestion(e) {
    var type = session.mode === 'mix' ? pickMixType(e) : session.mode;
    if (type === 'def2en' && !Data.lines(e.definition).length) type = 'cn2en';
    var q = {
      entry: e, type: type, size: 1, answered: false, correct: false, grade: 0,
      hint: 0, options: null, picks: null, chosen: -1, typed: '', flipped: false,
      ms: 0, t0: Date.now(), lucky: false, timedOut: false, skipped: false,
      needRetype: false, retyped: false, multiInfo: null, timerSec: session.lv.timer,
      recheck: !!session.recheck[e.key] || session.round === 2
    };
    if (type === 'match') return buildMatch(q);
    if (type === 'multi') { if (!fillMulti(q, e)) fillChoice(q, e, 'en2cn'); }
    else if (type === 'en2cn' || type === 'cn2en' || type === 'def2en') fillChoice(q, e, type);
    if (q.type === 'card') q.timerSec = 0;
    return q;
  }

  function start(entries, label) {
    var list = entries;
    if (!list) {
      var pool = Store.pool({ scope: cfg.scope, letter: cfg.letter, order: cfg.order });
      list = pool.list;
      if (!list.length) { App.toast('该范围内没有单词'); return; }
      var n = cfg.count === 'all' ? list.length : Math.min(+cfg.count, list.length);
      list = list.slice(0, n);
    }
    stopTimer();
    session = {
      mode: cfg.mode, level: cfg.level, lv: levelOf(cfg.level),
      scope: cfg.scope, label: label || scopeName(cfg.scope),
      queue: list.slice(), idx: 0, round: 1, retry: [], recheck: {},
      total: list.length, ok: 0, answered: 0,
      firm: 0, fuzzy: 0, lost: 0, lucky: 0, selfRated: 0, rechecks: 0, ms: 0,
      wrong: [], startAt: Date.now(), q: null, finished: false, timerId: 0
    };
    showRun();
    nextQuestion();
  }

  function nextQuestion() {
    var e = session.queue[session.idx];
    if (!e) return finish();
    session.q = buildQuestion(e);
    renderRun();
    startTimer();
    var q = session.q;
    if (q.type === 'listen') App.TTS.speak(e.word);
    else if (Store.settings().autoSpeak &&
             (q.type === 'en2cn' || q.type === 'multi' || q.type === 'card')) App.TTS.speak(e.word);
  }

  /* ================= 计时 ================= */
  function startTimer() {
    stopTimer();
    var q = session.q;
    if (!session.lv.timer || !q || !q.timerSec || q.answered) return;
    q.deadline = Date.now() + q.timerSec * 1000;
    session.timerId = setInterval(function () {
      if (!session || session.q !== q || q.answered) { stopTimer(); return; }
      /* 切走页面或打开弹窗时暂停 */
      if (!view.active || document.hidden || App.$$('.modal:not([hidden])').length) { q.deadline += 100; return; }
      var left = q.deadline - Date.now();
      var bar = App.$('#qTimerBar');
      if (bar) {
        bar.style.width = Math.max(0, Math.min(100, left / (q.timerSec * 1000) * 100)).toFixed(1) + '%';
        if (left < 5000) bar.parentNode.classList.add('low');
      }
      if (left <= 0) { stopTimer(); q.timedOut = true; timeUp(); }
    }, 100);
  }

  function stopTimer() {
    if (session && session.timerId) { clearInterval(session.timerId); session.timerId = 0; }
  }

  function timeUp() {
    var q = session.q;
    if (!q || q.answered) return;
    if (q.type === 'match') {
      q.items.forEach(function (it) {
        if (it.done) return;
        it.wrong++;
        it.done = true;
        gradeMatchItem(it, 0);
      });
      finishMatch();
      return;
    }
    var input = App.$('#qInput');
    if (input) q.typed = input.value.trim();
    resolve(0, Date.now() - q.t0);
  }

  /* ================= 评分 ================= */
  /* 记录一次作答：首次作答计入本轮统计，重测只按“模糊”更新间隔 */
  function recordGrade(e, g, o) {
    var recheck = o.recheck || session.round === 2;
    if (recheck) {
      session.rechecks++;
      if (g > 0) Store.grade(e.key, 1);
      return;
    }
    Store.grade(e.key, g, o.selfRated ? { selfRated: true } : null);
    session.answered++;
    session.ms += o.ms || 0;
    if (g >= 2) session.firm++;
    else if (g === 1) session.fuzzy++;
    else session.lost++;
    if (g > 0) session.ok++;
    if (o.lucky) session.lucky++;
    if (o.selfRated) session.selfRated++;
    if (g === 0 && !session.wrong.some(function (w) { return w.key === e.key; })) session.wrong.push(e);
  }

  /* 答错或疑似蒙对的词重新排进队列：标准/严格档隔几题再测，避免刚看完答案就重练 */
  function queueAgain(e, size) {
    var tries = session.recheck[e.key] || 0;
    if (!session.lv.spaced) {
      if (!session.retry.some(function (w) { return w.key === e.key; })) session.retry.push(e);
      return;
    }
    if (tries >= MAX_RECHECK) return;
    session.recheck[e.key] = tries + 1;
    var gap = 3 + Math.floor(Math.random() * 3);
    var pos = Math.min(session.queue.length, session.idx + (size || 1) + gap);
    session.queue.splice(pos, 0, e);
  }

  function resolve(g, ms) {
    var q = session.q, e = q.entry;
    stopTimer();
    q.ms = ms; q.grade = g; q.correct = g > 0; q.answered = true;
    recordGrade(e, g, { recheck: q.recheck, ms: ms, lucky: q.lucky, selfRated: q.type === 'card' && g === 2 });
    if (g === 0 || q.lucky) queueAgain(e, q.size);
    q.needRetype = session.lv.retype && g === 0 && q.type !== 'card';
    if (Store.settings().autoSpeak) App.TTS.speak(e.word);
    renderRun();
    var focusEl = q.needRetype ? App.$('#qRetype') : App.$('#qNext');
    if (focusEl) focusEl.focus();
  }

  function choose(i) {
    var q = session.q;
    if (!q || q.answered || !q.options || q.type === 'multi' || !q.options[i]) return;
    q.chosen = i;
    var ok = q.options[i].correct, ms = Date.now() - q.t0;
    q.lucky = ok && session.lv.opts >= 6 && ms < LUCKY_MS && !q.recheck;
    resolve(ok ? (q.lucky ? 1 : 2) : 0, ms);
  }

  function togglePick(i) {
    var q = session.q;
    if (!q || q.answered || q.type !== 'multi' || !q.options[i]) return;
    if (q.picks[i]) delete q.picks[i]; else q.picks[i] = 1;
    /* 局部更新，避免整块重绘导致滚动跳动 */
    App.$$('.q-opts.multi .option').forEach(function (b) {
      var idx = +b.dataset.opt, on = !!q.picks[idx];
      b.classList.toggle('picked', on);
      var key = b.querySelector('.key');
      if (key) key.textContent = on ? '✓' : (idx + 1);
    });
  }

  function submitMulti() {
    var q = session.q;
    if (!q || q.answered || q.type !== 'multi') return;
    var keys = Object.keys(q.picks);
    if (!keys.length) { App.toast('先勾选释义，或点“不会”'); return; }
    var right = 0, wrongPick = 0, total = 0;
    q.options.forEach(function (o, i) {
      if (o.correct) total++;
      if (!q.picks[i]) return;
      if (o.correct) right++; else wrongPick++;
    });
    q.multiInfo = { right: right, total: total, wrongPick: wrongPick };
    var g = wrongPick ? 0 : (right === total ? 2 : 1);
    resolve(g, Date.now() - q.t0);
  }

  function submitTyped() {
    var q = session.q, input = App.$('#qInput');
    if (!q || q.answered || !input) return;
    var val = input.value.trim();
    if (!val) { App.toast('先输入答案，或点“不会”'); input.focus(); return; }
    q.typed = val;
    var ok = norm(val) === norm(q.entry.key);
    resolve(ok ? (q.hint ? 1 : 2) : 0, Date.now() - q.t0);
  }

  function skipTyped() {
    var q = session.q;
    if (!q || q.answered) return;
    q.typed = '';
    q.skipped = true;
    resolve(0, Date.now() - q.t0);
  }

  function hintTyped() {
    var q = session.q;
    if (!q || q.answered || !session.lv.hint) return;
    q.hint = Math.min(q.entry.word.length - 1, q.hint + 1);
    renderRun();
    var input = App.$('#qInput');
    if (input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
  }

  function flipCard() {
    var q = session.q;
    if (!q || q.answered) return;
    q.flipped = !q.flipped;
    var el = App.$('#qFlash');
    if (el) el.classList.toggle('is-flipped', q.flipped);
    var g = App.$('#qGrade');
    if (g) g.hidden = !q.flipped;
  }

  function gradeCard(g) {
    var q = session.q;
    if (!q || q.answered) return;
    q.flipped = true;
    resolve(g, Date.now() - q.t0);
  }

  function gradeMatchItem(item, g) {
    var e = item.entry, first = !item.graded;
    item.graded = true;
    if (item.recheck || session.round === 2) {
      session.rechecks++;
      if (g > 0) Store.grade(e.key, 1);
    } else if (first) {
      recordGrade(e, g, { ms: 0 });
    } else if (g > 0) {
      Store.grade(e.key, 1);
    }
    if (g === 0) {
      if (!session.wrong.some(function (w) { return w.key === e.key; })) session.wrong.push(e);
      queueAgain(e, session.q.size);
    }
  }

  function syncMatchDom() {
    var q = session.q;
    App.$$('[data-ml]').forEach(function (b) {
      var i = +b.dataset.ml, it = q.items[i];
      b.classList.toggle('sel', q.selL === i);
      b.classList.toggle('done', !!it.done);
      b.classList.toggle('has-wrong', !!it.wrong && !it.done);
      b.disabled = !!it.done;
    });
    App.$$('[data-mr]').forEach(function (b) {
      var i = +b.dataset.mr;
      b.classList.toggle('sel', q.selR === i);
      b.classList.toggle('done', !!q.matched[i]);
      b.disabled = !!q.matched[i];
    });
    var left = App.$('#qMatchLeft');
    if (left) left.textContent = q.items.filter(function (it) { return !it.done; }).length;
  }

  function matchPick(side, idx) {
    var q = session.q;
    if (!q || q.answered || q.type !== 'match') return;
    if (side === 'L') {
      if (q.items[idx].done) return;
      q.selL = q.selL === idx ? -1 : idx;
    } else {
      if (q.matched[idx]) return;
      q.selR = q.selR === idx ? -1 : idx;
    }
    if (q.selL >= 0 && q.selR >= 0) {
      var item = q.items[q.selL], right = q.rights[q.selR];
      if (right.idx === q.selL) {
        item.done = true;
        q.matched[q.selR] = 1;
        gradeMatchItem(item, item.wrong ? 1 : 2);
      } else {
        item.wrong++;
        gradeMatchItem(item, 0);
        App.toast('配对错误：' + item.entry.word);
      }
      q.selL = -1; q.selR = -1;
    }
    if (q.items.every(function (it) { return it.done; })) finishMatch();
    else syncMatchDom();
  }

  function finishMatch() {
    var q = session.q;
    stopTimer();
    q.answered = true;
    q.correct = q.items.every(function (it) { return it.wrong === 0; });
    q.grade = q.correct ? 2 : 0;
    renderRun();
    var nb = App.$('#qNext');
    if (nb) nb.focus();
  }

  function checkRetype() {
    var q = session.q, input = App.$('#qRetype');
    if (!q || !input) return;
    if (norm(input.value) === norm(q.entry.key)) {
      q.retyped = true;
      renderRun();
      var nb = App.$('#qNext');
      if (nb) nb.focus();
    } else {
      input.classList.add('bad');
      App.toast('还不对，照着上面的拼写再写一遍');
      input.focus();
    }
  }

  function next() {
    if (!session || !session.q || !session.q.answered) return;
    var q = session.q;
    if (q.needRetype && !q.retyped) {
      App.toast('先照着正确拼写再写一遍');
      var ri = App.$('#qRetype');
      if (ri) ri.focus();
      return;
    }
    stopTimer();
    session.idx += q.size;
    if (session.idx >= session.queue.length) {
      if (session.retry.length && session.round < 2) {
        session.round = 2;
        session.queue = session.retry;
        session.retry = [];
        session.idx = 0;
        App.toast('错词重练：' + session.queue.length + ' 词');
      } else {
        return finish();
      }
    }
    nextQuestion();
  }

  function finish() {
    stopTimer();
    session.finished = true;
    var ms = Date.now() - session.startAt;
    Store.logSession({ mode: session.mode, scope: session.scope, total: session.total, ok: session.ok, ms: ms });
    renderResult();
  }

  function fmtDuration(ms) {
    var s = Math.round(ms / 1000);
    if (s < 60) return s + ' 秒';
    var m = Math.floor(s / 60);
    return m + ' 分 ' + (s % 60) + ' 秒';
  }

  /* ================= 渲染 ================= */
  function speakBtn(word) {
    return '<button class="icon-btn sm" type="button" data-speak="' + App.esc(word) + '" title="朗读" aria-label="朗读">' +
      App.icon('volume') + '</button>';
  }

  function nextLabel() {
    var last = session.idx + session.q.size >= session.queue.length &&
      !(session.retry.length && session.round < 2);
    return last ? '查看结果' : '下一题';
  }

  function renderHead() {
    var s = session, q = s.q;
    var pos = Math.min(s.idx + 1, s.queue.length), len = s.queue.length;
    var pct = Math.round((pos / len) * 100);
    var lv = s.lv, mode = modeOf(q.type) || modeOf(s.mode);
    return '<div class="run-head">' +
      '<div class="progress"><i style="width:' + pct + '%"></i></div>' +
      '<div class="run-meta">' +
        (s.round === 2 ? '<span class="chip warn">错词重练</span>' : '') +
        (q.recheck && s.round !== 2 ? '<span class="chip warn">重测</span>' : '') +
        '<span class="chip">' + App.esc(mode ? mode.name : '') + ' · ' + lv.name + '</span>' +
        '<span><b>' + pos + '</b> / ' + len + '</span>' +
        '<span>答对 <b>' + s.ok + '</b></span>' +
      '</div>' +
      '<button class="btn sm ghost" type="button" id="qQuit">退出</button>' +
    '</div>';
  }

  function retypeHtml() {
    var q = session.q;
    if (!q.needRetype) return '';
    if (q.retyped) {
      return '<div class="retype done"><span class="chip success">已重拼</span> ' +
        App.esc(q.entry.word) + '</div>';
    }
    return '<div class="retype">' +
      '<div class="retype-tip">答错了，照着上面的正确拼写再写一遍才能继续</div>' +
      '<div class="q-input-row"><input class="input" id="qRetype" type="text" autocomplete="off" autocapitalize="off" ' +
        'autocorrect="off" spellcheck="false" placeholder="再写一遍正确拼写">' +
        '<button class="btn primary" type="button" id="qRetypeOk">确认</button></div>' +
    '</div>';
  }

  function feedbackHtml() {
    var q = session.q, e = q.entry, ok = q.correct;
    var chips = [];
    if (q.type === 'card') {
      chips.push('<span class="chip ' + (q.grade === 0 ? 'danger' : q.grade === 1 ? 'warn' : 'success') + '">' +
        (q.grade === 0 ? '不认识' : q.grade === 1 ? '模糊' : '认识') + '</span>');
      if (q.grade === 2) chips.push('<span class="chip">自评未验证 · 按模糊记录</span>');
    } else {
      var verdict = ok ? '回答正确' : (q.timedOut ? '超时' : q.skipped ? '已跳过' : '回答错误');
      var vcls = ok ? 'success' : 'danger';
      if (ok && q.type === 'multi' && q.grade === 1) { verdict = '漏选 · 部分正确'; vcls = 'warn'; }
      chips.push('<span class="chip ' + vcls + '">' + verdict + '</span>');
      if (q.lucky) chips.push('<span class="chip warn">疑似蒙对 · 按模糊记录并重测</span>');
      if (ok && q.hint) chips.push('<span class="chip warn">用了提示 · 按模糊记录</span>');
      if (ok && q.recheck) chips.push('<span class="chip">重测通过</span>');
    }
    if (q.multiInfo) {
      chips.push('<span class="chip">' + q.multiInfo.right + ' / ' + q.multiInfo.total + ' 条选对' +
        (q.multiInfo.wrongPick ? '，误选 ' + q.multiInfo.wrongPick + ' 条' : '') + '</span>');
    }

    var en = Data.lines(e.definition).slice(0, 2);
    return '<div class="feedback ' + (ok ? 'ok' : 'bad') + '">' +
      '<div class="fb-title">' + chips.join('') +
        '<span class="fb-word">' + App.esc(e.word) + '</span>' +
        (e.phonetic ? '<span class="muted">/' + App.esc(e.phonetic) + '/</span>' : '') + speakBtn(e.word) +
      '</div>' +
      (q.typed && !ok ? '<div class="fb-lines"><p>你的答案：<b>' + App.esc(q.typed) + '</b></p></div>' : '') +
      '<div class="fb-lines">' + meaningLines(e, 4).map(function (l) { return '<p>' + App.esc(l) + '</p>'; }).join('') + '</div>' +
      (en.length ? '<div class="fb-lines en">' + en.map(function (l) { return '<p>' + App.esc(l) + '</p>'; }).join('') + '</div>' : '') +
      retypeHtml() +
      '<div class="next-row"><button class="btn primary" type="button" id="qNext"' +
        (q.needRetype && !q.retyped ? ' disabled' : '') + '>' + nextLabel() + ' <kbd class="kbd">Enter</kbd></button></div>' +
    '</div>';
  }

  function optionsHtml() {
    var q = session.q, multi = q.type === 'multi';
    var wordOpt = q.type === 'cn2en' || q.type === 'def2en';
    return '<div class="q-opts' + (multi ? ' multi' : '') + '">' + q.options.map(function (o, i) {
      var cls = 'option';
      if (multi) {
        if (q.picks[i]) cls += ' picked';
        if (q.answered) {
          cls += ' locked';
          if (o.correct) cls += ' correct';
          else if (q.picks[i]) cls += ' wrong';
          else cls += ' dim';
        }
      } else if (q.answered) {
        cls += ' locked';
        if (o.correct) cls += ' correct';
        else if (i === q.chosen) cls += ' wrong';
        else cls += ' dim';
      }
      var txt = wordOpt ? '<b>' + App.esc(o.text) + '</b>' : App.esc(o.text);
      var key = multi && q.picks[i] ? '✓' : (i + 1);
      return '<button class="' + cls + '" type="button" data-opt="' + i + '">' +
        '<span class="key">' + key + '</span><span class="txt">' + txt + '</span></button>';
    }).join('') + '</div>';
  }

  function choiceHtml() {
    var q = session.q, e = q.entry, type = q.type, head;
    if (type === 'en2cn' || type === 'multi') {
      head = '<div class="q-label">' + (type === 'multi' ? '多选释义 · 勾选全部正确释义' : '英选汉') + '</div>' +
        '<div class="q-word">' + App.esc(e.word) + '</div>' +
        '<div class="q-ph">' + (e.phonetic ? '/' + App.esc(e.phonetic) + '/ ' : '') + speakBtn(e.word) + '</div>';
    } else if (type === 'cn2en') {
      head = '<div class="q-label">汉选英</div>' +
        '<div class="q-meaning">' + meaningLines(e, 3).map(function (l) { return '<p>' + App.esc(l) + '</p>'; }).join('') + '</div>';
    } else {
      head = '<div class="q-label">英释选词</div>' +
        '<div class="q-meaning en">' + Data.lines(e.definition).slice(0, 3).map(function (l) {
          return '<p>' + App.esc(l) + '</p>';
        }).join('') + '</div>';
    }
    var actions = '';
    if (type === 'multi' && !q.answered) {
      actions = '<div class="q-sub-actions">' +
        '<button class="btn primary" type="button" id="qSubmit">提交 <kbd class="kbd">Enter</kbd></button>' +
        '<button class="btn sm ghost" type="button" id="qSkip">不会，看答案</button></div>';
    }
    return head + optionsHtml() + actions + (q.answered ? feedbackHtml() : '');
  }

  function hintPattern(word, level) {
    var out = '';
    for (var i = 0; i < word.length; i++) {
      var ch = word.charAt(i);
      out += (i < level || !/[a-zA-Z]/.test(ch)) ? ch : '_';
      out += ' ';
    }
    return out.trim();
  }

  function typedHtml() {
    var q = session.q, e = q.entry, listen = q.type === 'listen';
    var lenText = session.lv.id === 'hard' ? '' : '共 ' + e.word.length + ' 个字符';
    var body =
      '<div class="q-label">' + (listen ? '听写' : '拼写') + '</div>' +
      (listen
        ? '<div style="margin-top:18px"><button class="btn lg" type="button" data-speak="' + App.esc(e.word) + '">' +
            App.icon('volume') + ' 再听一遍</button></div>' +
          '<div class="q-hint">听发音拼写单词' + (lenText ? '，' + lenText : '') + '</div>'
        : '<div class="q-meaning">' + meaningLines(e, 3).map(function (l) {
            return '<p>' + App.esc(l) + '</p>';
          }).join('') + '</div>' +
          '<div class="q-hint">' + (lenText || '默写英文单词') +
            (q.hint ? ' · 提示：<b>' + App.esc(hintPattern(e.word, q.hint)) + '</b>' : '') + '</div>');

    if (q.answered) {
      return body + '<div class="q-input-row"><input class="input ' + (q.correct ? 'ok' : 'bad') + '" value="' +
        App.esc(q.typed || '') + '" disabled></div>' + feedbackHtml();
    }
    return body +
      '<div class="q-input-row">' +
        '<input class="input" id="qInput" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" ' +
          'spellcheck="false" placeholder="输入英文单词">' +
        '<button class="btn primary" type="button" id="qSubmit">提交</button>' +
      '</div>' +
      '<div class="q-sub-actions">' +
        (session.lv.hint ? '<button class="btn sm" type="button" id="qHintBtn">' + App.icon('help') + ' 提示</button>' : '') +
        '<button class="btn sm ghost" type="button" id="qSkip">不会，看答案</button>' +
      '</div>';
  }

  function cardHtml() {
    var q = session.q, e = q.entry;
    var en = Data.lines(e.definition).slice(0, 3);
    var front =
      '<div class="flash-face flash-front">' +
        '<div class="q-word">' + App.esc(e.word) + '</div>' +
        (e.phonetic ? '<div class="q-ph">/' + App.esc(e.phonetic) + '/ ' + speakBtn(e.word) + '</div>' : '') +
        '<div class="flash-tip">点击卡片或按空格翻转查看释义</div>' +
      '</div>';
    var back =
      '<div class="flash-face flash-back">' +
        '<div class="fb-word">' + App.esc(e.word) + ' ' + speakBtn(e.word) + '</div>' +
        '<div class="wd-lines">' + meaningLines(e, 4).map(function (l) { return '<p>' + App.esc(l) + '</p>'; }).join('') + '</div>' +
        (en.length ? '<div class="wd-lines en">' + en.map(function (l) { return '<p>' + App.esc(l) + '</p>'; }).join('') + '</div>' : '') +
        '<div class="flash-tip">先回想再翻面；自评“认识”只记为模糊，答对题目才算认识</div>' +
      '</div>';

    var gradeBar = '<div class="flash-grade" id="qGrade"' + (q.flipped || q.answered ? '' : ' hidden') + '>' +
      '<button class="btn bad" type="button" data-grade="0">不认识</button>' +
      '<button class="btn warn" type="button" data-grade="1">模糊</button>' +
      '<button class="btn good" type="button" data-grade="2">认识</button></div>';

    if (q.answered) {
      return '<div class="q-label">闪卡</div>' +
        '<div class="flash is-flipped"><div class="flash-inner">' + front + back + '</div></div>' +
        feedbackHtml();
    }
    return '<div class="q-label">闪卡</div>' +
      '<div class="flash' + (q.flipped ? ' is-flipped' : '') + '" id="qFlash"><div class="flash-inner">' +
        front + back + '</div></div>' + gradeBar;
  }

  function matchHtml() {
    var q = session.q;
    var left = q.items.map(function (it, i) {
      var cls = 'match-item' + (it.done ? ' done' : '') + (q.selL === i ? ' sel' : '') +
        (it.wrong && !it.done ? ' has-wrong' : '');
      return '<button class="' + cls + '" type="button" data-ml="' + i + '"' + (it.done ? ' disabled' : '') + '>' +
        '<b>' + App.esc(it.entry.word) + '</b></button>';
    }).join('');
    var right = q.rights.map(function (r, i) {
      var cls = 'match-item' + (q.matched[i] ? ' done' : '') + (q.selR === i ? ' sel' : '');
      return '<button class="' + cls + '" type="button" data-mr="' + i + '"' + (q.matched[i] ? ' disabled' : '') + '>' +
        '<span>' + App.esc(r.text) + '</span></button>';
    }).join('');
    var left2 = q.items.filter(function (it) { return !it.done; }).length;
    return '<div class="q-label">配对连线 · 还剩 <span id="qMatchLeft">' + left2 + '</span> 个</div>' +
      '<div class="match"><div class="match-col">' + left + '</div><div class="match-col">' + right + '</div></div>' +
      (q.answered ? matchFeedbackHtml() :
        '<div class="q-hint">先点左边的单词，再点右边对应的释义；配错会记入错词本并安排重测</div>');
  }

  function matchFeedbackHtml() {
    var q = session.q;
    var rows = q.items.map(function (it) {
      var e = it.entry;
      return '<div class="fb-line-item' + (it.wrong ? ' bad' : ' ok') + '">' +
        '<span class="fb-word">' + App.esc(e.word) + '</span>' +
        '<span class="m">' + App.esc(Data.shortMeaning(e)) + '</span>' + speakBtn(e.word) + '</div>';
    }).join('');
    return '<div class="feedback ' + (q.correct ? 'ok' : 'bad') + '">' +
      '<div class="fb-title"><span class="chip ' + (q.correct ? 'success' : 'danger') + '">' +
        (q.correct ? '全部配对正确' : '有配错，已记入错词本') + '</span></div>' +
      '<div class="match-review">' + rows + '</div>' +
      '<div class="next-row"><button class="btn primary" type="button" id="qNext">' + nextLabel() +
        ' <kbd class="kbd">Enter</kbd></button></div>' +
    '</div>';
  }

  function renderRun() {
    var q = session.q, type = q.type, body;
    if (type === 'card') body = cardHtml();
    else if (type === 'match') body = matchHtml();
    else if (type === 'spell' || type === 'listen') body = typedHtml();
    else body = choiceHtml();

    App.$('#quizRun').innerHTML = renderHead() +
      '<div class="card q-card">' +
        (q.timerSec && !q.answered ? '<div class="q-timer"><i id="qTimerBar"></i></div>' : '') +
        body +
      '</div>';

    var input = App.$('#qInput');
    if (input && !q.answered) input.focus();
  }

  function renderResult() {
    var s = session;
    var pct = s.total ? Math.round((s.ok / s.total) * 100) : 0;
    var ms = Date.now() - s.startAt;
    var wrong = s.wrong;
    var avg = s.answered ? (s.ms / s.answered / 1000).toFixed(1) : '0.0';
    var mode = modeOf(s.mode);

    var notes = [];
    if (s.lucky) notes.push('疑似蒙对 ' + s.lucky + ' 词（按模糊记录并已重测）');
    if (s.selfRated) notes.push('闪卡自评 ' + s.selfRated + ' 词（未验证，按模糊记录）');
    if (s.rechecks) notes.push('本轮重测 ' + s.rechecks + ' 次');

    var wrongHtml = wrong.length
      ? '<div class="wd-sec"><h4>本轮错词（已加入错词本）</h4><div class="wrong-list">' +
          wrong.map(function (e) {
            return '<div class="wrong-item" data-word="' + App.esc(e.key) + '">' +
              '<span class="w">' + App.esc(e.word) + '</span>' +
              '<span class="m">' + App.esc(Data.shortMeaning(e)) + '</span>' + speakBtn(e.word) + '</div>';
          }).join('') + '</div></div>'
      : '<div class="empty"><b>全部答对</b>这一轮没有错词。</div>';

    App.$('#quizResult').innerHTML =
      '<div class="result-hero">' +
        '<div class="big">' + pct + '<small>%</small></div>' +
        '<p>' + App.esc(mode ? mode.name : s.mode) + ' · ' + s.lv.name + ' · ' + App.esc(s.label) +
          ' · ' + s.total + ' 词 · 用时 ' + fmtDuration(ms) + '</p>' +
      '</div>' +
      '<div class="result-stats">' +
        '<div class="stat"><b>' + s.firm + '</b><span>牢固</span></div>' +
        '<div class="stat"><b>' + s.fuzzy + '</b><span>模糊</span></div>' +
        '<div class="stat"><b>' + s.lost + '</b><span>不会</span></div>' +
        '<div class="stat"><b>' + avg + '<small>s</small></b><span>平均用时</span></div>' +
      '</div>' +
      (notes.length ? '<p class="muted small result-notes">' + App.esc(notes.join(' · ')) + '</p>' : '') +
      wrongHtml +
      '<div class="result-actions">' +
        '<button class="btn primary" type="button" data-act="again">' + App.icon('refresh') + ' 再来一轮</button>' +
        (wrong.length ? '<button class="btn" type="button" data-act="retry">只练本轮错词</button>' : '') +
        '<button class="btn" type="button" data-act="setup">返回设置</button>' +
        '<button class="btn ghost" type="button" data-act="book">查看词本</button>' +
      '</div>';
    showStage('result');
  }

  function showStage(stage) {
    App.$('#quizSetup').hidden = stage !== 'setup';
    App.$('#quizRun').hidden = stage !== 'run';
    App.$('#quizResult').hidden = stage !== 'result';
  }

  function showRun() {
    showStage('run');
    App.$('#quizRun').scrollIntoView({ block: 'start' });
  }

  /* ================= 对外接口 ================= */
  view.startQuick = function (opts) {
    if (opts && opts.scope) cfg.scope = opts.scope;
    if (opts && opts.mode) cfg.mode = opts.mode;
    var needDict = cfg.scope === 'star' || cfg.scope === 'wrong';
    (needDict ? Data.ensureDict() : Promise.resolve()).then(function () {
      renderSetup();
      start();
    });
  };

  view.startWith = function (entries, label) {
    if (!entries || !entries.length) { App.toast('没有可抽查的单词'); return; }
    start(entries.slice(), label || '自定义');
  };

  view.show = function () {
    view.active = true;
    if (session && !session.finished) showStage('run');
    else if (session && session.finished) showStage('result');
    else { renderSetup(); showStage('setup'); }
  };
  view.hide = function () { view.active = false; };

  view.init = function () {
    loadCfg();

    App.on(App.$('#quizSetup'), 'click', '[data-mode]', function (e, b) {
      cfg.mode = b.dataset.mode; saveCfg(); renderSetup();
    });
    App.on(App.$('#quizSetup'), 'click', '[data-level]', function (e, b) {
      cfg.level = b.dataset.level; saveCfg(); renderSetup();
    });
    App.on(App.$('#quizSetup'), 'click', '[data-scope]', function (e, b) {
      cfg.scope = b.dataset.scope; saveCfg(); renderSetup();
    });
    App.on(App.$('#quizSetup'), 'click', '[data-count]', function (e, b) {
      cfg.count = b.dataset.count === 'all' ? 'all' : +b.dataset.count; saveCfg(); renderSetup();
    });
    App.on(App.$('#quizSetup'), 'click', '[data-order]', function (e, b) {
      cfg.order = b.dataset.order; saveCfg(); renderSetup();
    });
    App.$('#quizSetup').addEventListener('change', function (e) {
      if (e.target.id === 'quizLetter') { cfg.letter = e.target.value; saveCfg(); renderSetup(); }
    });
    App.on(App.$('#quizSetup'), 'click', '#quizStart', function () { start(); });

    var run = App.$('#quizRun');
    App.on(run, 'click', '[data-opt]', function (e, b) {
      var i = +b.dataset.opt;
      if (session && session.q && session.q.type === 'multi') togglePick(i); else choose(i);
    });
    App.on(run, 'click', '[data-ml]', function (e, b) { matchPick('L', +b.dataset.ml); });
    App.on(run, 'click', '[data-mr]', function (e, b) { matchPick('R', +b.dataset.mr); });
    App.on(run, 'click', '#qSubmit', function () {
      if (session && session.q && session.q.type === 'multi') submitMulti(); else submitTyped();
    });
    App.on(run, 'click', '#qHintBtn', hintTyped);
    App.on(run, 'click', '#qSkip', skipTyped);
    App.on(run, 'click', '#qRetypeOk', checkRetype);
    App.on(run, 'click', '#qNext', next);
    App.on(run, 'click', '#qFlash', function (e) {
      if (e.target.closest('[data-speak]')) return;
      flipCard();
    });
    App.on(run, 'click', '[data-grade]', function (e, b) { gradeCard(+b.dataset.grade); });
    App.on(run, 'click', '#qQuit', quit);
    App.on(run, 'click', '[data-speak]', function (e, b) { e.stopPropagation(); App.TTS.speak(b.dataset.speak); });
    run.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      if (e.target.id === 'qInput') { e.preventDefault(); submitTyped(); }
      else if (e.target.id === 'qRetype') { e.preventDefault(); checkRetype(); }
    });

    var result = App.$('#quizResult');
    App.on(result, 'click', '[data-act]', function (e, b) {
      var act = b.dataset.act;
      if (act === 'again') { session = null; start(); }
      else if (act === 'retry') { var w = session.wrong; session = null; view.startWith(w, '本轮错词'); }
      else if (act === 'setup') { session = null; renderSetup(); showStage('setup'); }
      else if (act === 'book') { session = null; App.go('book'); }
    });
    App.on(result, 'click', '[data-speak]', function (e, b) { e.stopPropagation(); App.TTS.speak(b.dataset.speak); });
    App.on(result, 'click', '.wrong-item', function (e, row) { App.WordView.open(row.dataset.word); });

    document.addEventListener('keydown', function (e) {
      if (!view.active || !session || session.finished) return;
      if (App.$$('.modal:not([hidden])').length) return;
      var q = session.q;
      if (!q) return;
      var tag = e.target && e.target.tagName;
      var inField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.key === 'Escape') { e.preventDefault(); quit(); return; }
      if (inField) return;
      if (/^[1-9]$/.test(e.key) && q.options && !q.answered) {
        var i = +e.key - 1;
        if (i < q.options.length) {
          e.preventDefault();
          if (q.type === 'multi') togglePick(i); else choose(i);
        }
        return;
      }
      if (tag === 'BUTTON' || tag === 'A') return;

      if (e.key === 'Enter') {
        if (q.answered) { e.preventDefault(); next(); }
        else if (q.type === 'multi') { e.preventDefault(); submitMulti(); }
      } else if (e.key === ' ') {
        if (q.type === 'card' && !q.answered) { e.preventDefault(); flipCard(); }
      }
    });
  };

  function quit() {
    if (!session) return;
    if (!session.q || !session.q.answered) {
      stopTimer();
      session = null;
      renderSetup();
      showStage('setup');
      return;
    }
    App.confirm({ title: '结束本轮抽查？', text: '已作答的单词都已保存，未完成的题目不会计入。', okText: '结束', danger: true })
      .then(function (ok) {
        if (!ok) return;
        stopTimer();
        session = null;
        renderSetup();
        showStage('setup');
      });
  }
})();

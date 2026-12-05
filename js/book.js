/* 词本：生词本 / 错词本 / 已掌握 / 学习中 */
(function () {
  'use strict';

  var App = window.App, Store = App.Store, Data = App.Data;
  var view = (App.views.book = { active: false });

  var TABS = [
    { id: 'star', name: '生词本' },
    { id: 'wrong', name: '错词本' },
    { id: 'mastered', name: '已掌握' },
    { id: 'learning', name: '学习中' }
  ];

  var tab = 'star';
  var filter = '';
  var sort = 'recent';
  var sel = {};
  var ready = false;

  function collect(id) {
    var out = [];
    var words = Store.allWords ? Store.allWords() : {};
    for (var k in words) {
      var r = words[k];
      var hit = id === 'star' ? !!r.star
        : id === 'wrong' ? !!r.wrong
        : id === 'mastered' ? r.st === 2
        : r.st === 1;
      if (!hit) continue;
      var e = Data.get(k);
      if (e) out.push({ e: e, r: r });
    }
    return out;
  }

  function tabCount(id) { return collect(id).length; }

  function applyFilterSort(list) {
    var q = filter.trim().toLowerCase();
    if (q) {
      list = list.filter(function (x) {
        return x.e.key.indexOf(q) !== -1 || (x.e.translation && x.e.translation.toLowerCase().indexOf(q) !== -1);
      });
    }
    var cmp = {
      recent: function (a, b) {
        var ta = a.r.star || a.r.wrong || a.r.last || 0, tb = b.r.star || b.r.wrong || b.r.last || 0;
        return tb - ta;
      },
      alpha: function (a, b) { return a.e.key < b.e.key ? -1 : a.e.key > b.e.key ? 1 : 0; },
      freq: function (a, b) { return (a.e.frq || 1e9) - (b.e.frq || 1e9); },
      due: function (a, b) { return a.r.due - b.r.due; }
    }[sort];
    return list.slice().sort(cmp);
  }

  function renderTabs() {
    App.$('#bookTabs').innerHTML = TABS.map(function (t) {
      return '<button type="button" role="tab" data-tab="' + t.id + '"' + (tab === t.id ? ' class="active"' : '') + '>' +
        t.name + '<span class="count">' + tabCount(t.id) + '</span></button>';
    }).join('');
  }

  function bulkActions() {
    if (tab === 'star') return [['unstar', '移出生词本'], ['master', '标记已掌握'], ['quiz', '抽查所选']];
    if (tab === 'wrong') return [['clearWrong', '移出错词本'], ['star', '加入生词本'], ['master', '标记已掌握'], ['quiz', '抽查所选']];
    if (tab === 'mastered') return [['unmaster', '取消掌握'], ['star', '加入生词本'], ['quiz', '抽查所选']];
    return [['master', '标记已掌握'], ['star', '加入生词本'], ['quiz', '抽查所选']];
  }

  function renderBulk(list) {
    var box = App.$('#bookBulk');
    var keys = list.map(function (x) { return x.e.key; });
    var picked = keys.filter(function (k) { return sel[k]; });
    box.hidden = !list.length;
    if (!list.length) return;

    var allChecked = picked.length && picked.length === keys.length;
    box.innerHTML =
      '<label class="small" style="display:flex;align-items:center;gap:6px;cursor:pointer">' +
        '<input type="checkbox" id="bookAll"' + (allChecked ? ' checked' : '') + '> 全选</label>' +
      '<span class="muted small">已选 ' + picked.length + ' 项</span>' +
      '<div style="margin-left:auto;display:flex;flex-wrap:wrap;gap:8px">' +
        bulkActions().map(function (a) {
          var cls = a[0] === 'quiz' ? 'btn sm primary' : 'btn sm';
          return '<button class="' + cls + '" type="button" data-bulk="' + a[0] + '"' +
            (picked.length ? '' : ' disabled') + '>' + a[1] + '</button>';
        }).join('') +
      '</div>';
  }

  function renderList(list) {
    var box = App.$('#bookList');
    if (!ready) {
      box.innerHTML = '<div class="empty"><b>正在加载词库…</b></div>';
      return;
    }
    if (!list.length) {
      var tips = {
        star: '在查询或抽查中点星标即可加入生词本。',
        wrong: '抽查中答错的单词会自动进入错词本。',
        mastered: '连续答对、间隔达到 21 天，或手动标记后出现在这里。',
        learning: '抽查过的单词会进入这里，按记忆曲线安排复习。'
      };
      box.innerHTML = '<div class="empty"><b>这里还没有单词</b>' + tips[tab] + '</div>';
      return;
    }

    box.innerHTML = list.map(function (x) {
      var e = x.e, r = x.r;
      var tag = e.tags.indexOf('cet4') !== -1 ? '<span class="chip primary">四级</span>' : '';
      return '<div class="book-item" data-key="' + App.esc(e.key) + '">' +
        '<input class="chk" type="checkbox" data-chk="' + App.esc(e.key) + '"' + (sel[e.key] ? ' checked' : '') + ' aria-label="选择">' +
        '<div class="main" data-open="' + App.esc(e.key) + '">' +
          '<div class="top"><span class="w">' + App.esc(e.word) + '</span>' +
            (e.phonetic ? '<span class="ph">/' + App.esc(e.phonetic) + '/</span>' : '') + tag + '</div>' +
          '<div class="m">' + App.esc(Data.shortMeaning(e)) + '</div>' +
        '</div>' +
        '<div class="side">' +
          '<span class="meta">' + App.esc(App.WordView.dueText(r)) + '</span>' +
          '<button class="icon-btn sm" type="button" data-speak="' + App.esc(e.word) + '" title="朗读" aria-label="朗读">' +
            App.icon('volume') + '</button>' +
          '<button class="icon-btn sm' + (r.star ? ' active' : '') + '" type="button" data-star="' + App.esc(e.key) + '" ' +
            'title="生词本" aria-label="生词本">' + (r.star ? App.icon('starFill') : App.icon('star')) + '</button>' +
        '</div>' +
      '</div>';
    }).join('') + '<div class="book-foot">共 ' + list.length + ' 个单词' +
      (filter ? '（筛选自 ' + collect(tab).length + ' 个）' : '') + '</div>';
  }

  function currentList() {
    return applyFilterSort(collect(tab));
  }

  function render() {
    if (!view.active) return;
    renderTabs();
    var list = currentList();
    renderBulk(list);
    renderList(list);
  }

  function exportCsv() {
    var list = currentList();
    if (!list.length) { App.toast('没有可导出的单词'); return; }
    var esc = function (v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; };
    var rows = [['单词', '音标', '中文释义', '英文释义', '状态', '下次复习', '笔记']];
    list.forEach(function (x) {
      var r = x.r;
      rows.push([x.e.word, x.e.phonetic, x.e.translation.replace(/\n/g, ' | '),
        x.e.definition.replace(/\n/g, ' | '),
        r.st === 2 ? '已掌握' : r.st === 1 ? '学习中' : '未学',
        App.WordView.dueText(r), r.note || '']);
    });
    var csv = '\ufeff' + rows.map(function (r) { return r.map(esc).join(','); }).join('\r\n');
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'cet4-' + tab + '-' + App.todayKey() + '.csv';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    App.toast('已导出 ' + list.length + ' 个单词', 'ok');
  }

  view.refresh = render;

  view.show = function () {
    view.active = true;
    if (!ready) {
      renderList([]);
      Data.ensureDict().then(function () { ready = true; render(); });
    } else render();
  };
  view.hide = function () { view.active = false; };

  view.init = function () {
    App.on(App.$('#bookTabs'), 'click', '[data-tab]', function (e, b) {
      tab = b.dataset.tab;
      sel = {};
      render();
    });

    App.$('#bookFilter').addEventListener('input', App.debounce(function (e) {
      filter = e.target.value;
      sel = {};
      render();
    }, 150));

    App.$('#bookSort').addEventListener('change', function (e) {
      sort = e.target.value;
      render();
    });

    App.$('#bookExport').addEventListener('click', exportCsv);

    var list = App.$('#bookList');
    App.on(list, 'click', '[data-open]', function (e, el) { App.WordView.open(el.dataset.open); });
    App.on(list, 'click', '[data-speak]', function (e, b) { App.TTS.speak(b.dataset.speak); });
    App.on(list, 'click', '[data-star]', function (e, b) {
      var on = Store.toggleStar(b.dataset.star);
      App.toast(on ? '已加入生词本' : '已移出生词本', 'ok');
      render();
    });
    list.addEventListener('change', function (e) {
      var chk = e.target.closest('[data-chk]');
      if (!chk) return;
      if (chk.checked) sel[chk.dataset.chk] = 1; else delete sel[chk.dataset.chk];
      renderBulk(currentList());
    });

    var bulk = App.$('#bookBulk');
    bulk.addEventListener('change', function (e) {
      if (e.target.id !== 'bookAll') return;
      var cur = currentList();
      sel = {};
      if (e.target.checked) cur.forEach(function (x) { sel[x.e.key] = 1; });
      render();
    });
    App.on(bulk, 'click', '[data-bulk]', function (e, b) {
      var action = b.dataset.bulk;
      var keys = currentList().map(function (x) { return x.e.key; }).filter(function (k) { return sel[k]; });
      if (!keys.length) return;

      if (action === 'quiz') {
        var entries = keys.map(function (k) { return Data.get(k); }).filter(Boolean);
        sel = {};
        App.go('quiz');
        App.views.quiz.startWith(entries, tab === 'star' ? '生词本所选' : tab === 'wrong' ? '错词本所选' : '词本所选');
        return;
      }

      Store.bulk(keys, action);
      var msg = { unstar: '已移出生词本', star: '已加入生词本', master: '已标记为掌握',
                  unmaster: '已取消掌握', clearWrong: '已移出错词本' }[action];
      App.toast(msg + '（' + keys.length + ' 词）', 'ok');
      if (action === 'unstar' || action === 'clearWrong' || action === 'unmaster') sel = {};
      render();
    });
  };
})();

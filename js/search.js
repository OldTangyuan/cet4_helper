/* 查询：实时搜索、键盘导航、最近查询 */
(function () {
  'use strict';

  var App = window.App, Data = App.Data, Store = App.Store;
  var view = (App.views.search = { active: false });

  var results = [], activeIndex = -1, lastQuery = '';

  function recentKeys() {
    return (Store.settings().recent || []).filter(function (k) { return !!Data.get(k); });
  }

  function pushRecent(key) {
    var arr = (Store.settings().recent || []).filter(function (k) { return k !== key; });
    arr.unshift(key);
    Store.setSetting('recent', arr.slice(0, 12));
  }

  function emptyHtml() {
    var recent = recentKeys();
    var recentHtml = '';
    if (recent.length) {
      recentHtml = '<div class="results-note">最近查询</div><div style="display:flex;flex-wrap:wrap;gap:6px;padding:4px 12px 10px">' +
        recent.map(function (k) {
          var e = Data.get(k);
          return '<button class="chip" type="button" data-recent="' + App.esc(k) + '">' + App.esc(e.word) + '</button>';
        }).join('') + '</div>';
    }
    return recentHtml +
      '<div class="empty"><b>输入英文或中文开始查询</b>' +
      '支持英文前缀、拼写纠错与中文释义反查，例如 abandon、放弃、-tion。</div>';
  }

  function itemHtml(e, i, q) {
    var isCJK = /[\u4e00-\u9fff]/.test(q);
    var tag = e.tags.indexOf('cet4') !== -1 ? '<span class="chip primary tag">四级</span>'
      : e.tags.indexOf('cet6') !== -1 ? '<span class="chip tag">六级</span>' : '';
    return '<button class="result' + (i === activeIndex ? ' active' : '') + '" type="button" data-i="' + i + '">' +
      '<span class="w">' + Data.highlight(e.word, isCJK ? '' : q) + '</span>' +
      (e.phonetic ? '<span class="ph">/' + App.esc(e.phonetic) + '/</span>' : '') +
      '<span class="m">' + Data.highlight(Data.shortMeaning(e), q) + '</span>' +
      tag +
    '</button>';
  }

  function noteHtml() {
    if (!Data.dict) return '<div class="results-note">正在加载完整词库（约 2 万词）…</div>';
    if (!results.length) return '';
    return '<div class="results-note">共 ' + results.length + ' 条结果' +
      (results.length >= 60 ? '，仅显示前 60 条，继续输入可缩小范围' : '') + '</div>';
  }

  function renderResults() {
    var box = App.$('#searchResults');
    if (!lastQuery) { box.innerHTML = emptyHtml(); return; }
    if (!results.length) {
      box.innerHTML = '<div class="empty"><b>没有找到 “' + App.esc(lastQuery) + '”</b>' +
        '试试更短的关键词，或直接输入中文释义。</div>';
      return;
    }
    box.innerHTML = results.map(function (e, i) { return itemHtml(e, i, lastQuery); }).join('') + noteHtml();
  }

  function renderDetail() {
    var panel = App.$('#searchDetail');
    if (App.isNarrow()) return;
    if (!results.length) {
      panel.innerHTML = '<div class="empty"><b>单词详情</b>在左侧选择一个单词查看释义、词形变化与记忆状态。</div>';
      return;
    }
    App.WordView.bind(panel, results[Math.max(0, activeIndex)]);
  }

  function select(i, openModal) {
    if (i < 0 || i >= results.length) return;
    activeIndex = i;
    var e = results[i];
    pushRecent(e.key);
    renderResults();
    renderDetail();
    if (openModal || App.isNarrow()) App.WordView.open(e.key);

    var row = App.$('#searchResults .result.active');
    if (row && row.scrollIntoView) row.scrollIntoView({ block: 'nearest' });
  }

  function run(query) {
    lastQuery = String(query || '').trim();
    App.$('#searchClear').hidden = !lastQuery;
    if (!lastQuery) {
      results = []; activeIndex = -1;
      renderResults(); renderDetail();
      return;
    }
    var r = Data.search(lastQuery, 60);
    results = r.list;
    activeIndex = results.length ? 0 : -1;
    renderResults();
    renderDetail();
    if (r.mode === 'fuzzy') {
      var box = App.$('#searchResults');
      box.insertAdjacentHTML('afterbegin',
        '<div class="results-note">没有精确匹配，以下是拼写相近的单词</div>');
    }
  }

  view.focus = function () {
    var input = App.$('#searchInput');
    input.focus();
    input.select();
  };

  view.show = function () {
    view.active = true;
    Data.ensureDict().then(function () {
      if (view.active && lastQuery) run(lastQuery);
      else if (view.active) renderResults();
    });
    if (!lastQuery) { renderResults(); renderDetail(); }
  };
  view.hide = function () { view.active = false; };

  view.init = function () {
    var input = App.$('#searchInput');
    var onInput = App.debounce(function () { run(input.value); }, 120);

    input.addEventListener('input', onInput);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (results.length) select(Math.min(results.length - 1, activeIndex + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (results.length) select(Math.max(0, activeIndex - 1));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (results.length) select(Math.max(0, activeIndex), true);
      } else if (e.key === 'Escape') {
        input.value = '';
        run('');
      }
    });

    App.$('#searchClear').addEventListener('click', function () {
      input.value = '';
      run('');
      input.focus();
    });

    App.on(App.$('#searchResults'), 'click', '.result', function (e, row) {
      select(+row.dataset.i);
      if (!App.isNarrow()) App.$('#searchInput').focus();
    });

    App.on(App.$('#searchResults'), 'click', '[data-recent]', function (e, chip) {
      var entry = Data.get(chip.dataset.recent);
      if (!entry) return;
      input.value = entry.word;
      run(entry.word);
    });

    window.addEventListener('resize', App.debounce(function () {
      if (view.active) renderDetail();
    }, 200));
  };
})();

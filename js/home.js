/* 今日：进度、打卡、趋势、新词预览 */
(function () {
  'use strict';

  var App = window.App, Store = App.Store, Data = App.Data;
  var view = (App.views.home = { active: false });
  var previewOffset = 0;
  var PREVIEW_SIZE = 6;
  var WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

  function renderHero(s) {
    var goal = Math.max(1, +Store.settings().dailyGoal || 20);
    var now = new Date();
    App.$('#homeDate').textContent =
      now.getFullYear() + '年' + (now.getMonth() + 1) + '月' + now.getDate() + '日 · ' + WEEKDAYS[now.getDay()];

    var done = Math.min(goal, s.todayNew);
    App.$('#homeRingNum').textContent = s.todayNew;
    App.$('#homeRingGoal').textContent = goal;
    var C = 326.73;
    App.$('#homeRing').style.strokeDashoffset = (C * (1 - done / goal)).toFixed(2);

    var title, summary;
    if (s.todayTotal === 0) {
      title = '今天还没有开始';
      summary = '共 ' + s.total + ' 个四级词汇，已掌握 ' + s.mastered + ' 个。' +
        (s.due ? '有 ' + s.due + ' 个词到期需要复习。' : '现在抽查一轮新词吧。');
    } else if (s.todayNew >= goal) {
      title = '今日目标已完成';
      summary = '今日新学 ' + s.todayNew + ' 词，复习 ' + s.todayReview + ' 词，正确率 ' +
        Math.round((s.todayOk / s.todayTotal) * 100) + '%。';
    } else {
      title = '继续加油';
      summary = '今日新学 ' + s.todayNew + ' / ' + goal + ' 词，复习 ' + s.todayReview +
        ' 词，正确率 ' + Math.round((s.todayOk / s.todayTotal) * 100) + '%。';
    }
    App.$('#homeTitle').textContent = title;
    App.$('#homeSummary').textContent = summary;
    App.$('#dueCount').textContent = s.due;
    App.$('#btnReviewDue').disabled = s.due === 0;
  }

  function renderStats(s) {
    var items = [
      { v: s.streak, l: '连续打卡' },
      { v: s.mastered, l: '已掌握' },
      { v: s.learning, l: '学习中' },
      { v: s.nw, l: '未学' }
    ];
    App.$('#homeStats').innerHTML = items.map(function (it) {
      return '<div class="stat"><b>' + it.v + '</b><span>' + it.l + '</span></div>';
    }).join('');

    var total = Math.max(1, s.total);
    var pm = (s.mastered / total) * 100, pl = (s.learning / total) * 100;
    App.$('#homeMastery').innerHTML =
      '<div class="mastery-bar" role="img" aria-label="掌握进度">' +
        '<i class="m" style="width:' + pm.toFixed(2) + '%"></i>' +
        '<i class="l" style="width:' + pl.toFixed(2) + '%"></i>' +
      '</div>' +
      '<div class="legend">' +
        '<span><i class="m"></i>已掌握 ' + s.mastered + '（' + Math.round(pm) + '%）</span>' +
        '<span><i class="l"></i>学习中 ' + s.learning + '</span>' +
        '<span><i class="n"></i>未学 ' + s.nw + '</span>' +
      '</div>';
  }

  function renderChart() {
    var week = Store.weekStats();
    var max = 1, sum = 0;
    week.forEach(function (d) { max = Math.max(max, d.n + d.r); sum += d.t; });
    var todayKey = App.todayKey();

    if (!sum) {
      App.$('#homeChart').innerHTML = '<div class="empty" style="grid-column:1/-1;padding:24px 8px">' +
        '<b>还没有学习记录</b>完成一轮抽查后，这里会显示近 7 天的学习量。</div>';
      App.$('#homeChartSum').textContent = '';
      return;
    }

    App.$('#homeChart').innerHTML = week.map(function (d) {
      var hn = Math.round((d.n / max) * 100), hr = Math.round((d.r / max) * 100);
      return '<div class="chart-col' + (d.key === todayKey ? ' today' : '') + '" title="' +
        d.label + '：新学 ' + d.n + '，复习 ' + d.r + '">' +
        '<span class="chart-val">' + (d.t ? d.t : '') + '</span>' +
        '<div class="chart-bars">' +
          '<i class="new" style="height:' + (d.n ? Math.max(6, hn) : 0) + '%"></i>' +
          '<i class="rev" style="height:' + (d.r ? Math.max(6, hr) : 0) + '%"></i>' +
        '</div>' +
        '<span class="chart-label">' + d.label + '</span>' +
      '</div>';
    }).join('');
    App.$('#homeChartSum').textContent = '近 7 天共答题 ' + sum + ' 次';
  }

  function renderPreview() {
    var fresh = Store.freshWords();
    var box = App.$('#homePreview');
    if (!fresh.length) {
      box.innerHTML = '<div class="empty"><b>四级词汇已全部学过</b>可以去抽查页复习，或用查询扩展词库。</div>';
      return;
    }
    var start = previewOffset % fresh.length;
    var picked = [];
    for (var i = 0; i < Math.min(PREVIEW_SIZE, fresh.length); i++) {
      picked.push(fresh[(start + i) % fresh.length]);
    }
    box.innerHTML = picked.map(function (e) {
      return '<div class="preview-item" data-word="' + App.esc(e.key) + '">' +
        '<span class="w">' + App.esc(e.word) + '</span>' +
        '<span class="m">' + App.esc(Data.shortMeaning(e)) + '</span>' +
        '<button class="icon-btn sm" type="button" data-speak="' + App.esc(e.word) + '" title="朗读" aria-label="朗读">' +
          App.icon('volume') + '</button>' +
      '</div>';
    }).join('');
  }

  view.render = function () {
    var s = Store.stats();
    renderHero(s);
    renderStats(s);
    renderChart();
    renderPreview();
  };
  view.refresh = view.render;

  view.show = function () { view.active = true; view.render(); };
  view.hide = function () { view.active = false; };

  view.init = function () {
    App.$('#btnStartSmart').addEventListener('click', function () {
      App.go('quiz');
      App.views.quiz.startQuick({ scope: 'smart' });
    });
    App.$('#btnReviewDue').addEventListener('click', function () {
      App.go('quiz');
      App.views.quiz.startQuick({ scope: 'due' });
    });
    App.$('#btnPreviewMore').addEventListener('click', function () {
      previewOffset += PREVIEW_SIZE;
      renderPreview();
    });
    App.on(App.$('#homePreview'), 'click', '[data-speak]', function (e, btn) {
      e.stopPropagation();
      App.TTS.speak(btn.dataset.speak);
    });
    App.on(App.$('#homePreview'), 'click', '.preview-item', function (e, row) {
      App.WordView.open(row.dataset.word);
    });
  };
})();

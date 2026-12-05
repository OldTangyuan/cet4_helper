/* 单词详情：查询页右侧面板与弹窗共用 */
(function () {
  'use strict';

  var App = window.App, Store = App.Store, Data = App.Data;
  var WordView = (App.WordView = {});

  function dueText(r) {
    if (r.st === 0) return '尚未学习';
    if (r.st === 2) return '已掌握';
    var diff = r.due - Store.today();
    if (diff <= 0) return '今天待复习';
    return diff + ' 天后复习';
  }

  WordView.dueText = dueText;

  function statusChip(r) {
    if (r.st === 2) return '<span class="chip success">已掌握</span>';
    if (r.st === 1) return '<span class="chip primary">学习中</span>';
    return '<span class="chip">未学</span>';
  }

  WordView.render = function (e) {
    var r = Store.rec(e.key);
    var lines = function (text) {
      var arr = Data.lines(text);
      if (!arr.length) return '<p class="muted">暂无</p>';
      return arr.map(function (l) { return '<p>' + App.esc(l) + '</p>'; }).join('');
    };
    var ex = Data.parseExchange(e.exchange);

    var tags = e.tags.map(function (t) {
      var cls = t === 'cet4' ? 'primary' : '';
      return '<span class="chip ' + cls + '">' + App.esc(Data.tagLabel(t)) + '</span>';
    }).join('');
    if (e.collins) {
      tags += '<span class="chip warn" title="柯林斯星级">' +
        '<span class="stars">' + '★'.repeat(e.collins) + '</span> 柯林斯</span>';
    }
    if (e.oxford) tags += '<span class="chip success">牛津核心</span>';
    if (e.frq) tags += '<span class="chip" title="当代语料库词频排名">词频 ' + e.frq + '</span>';
    if (e.bnc) tags += '<span class="chip" title="英国国家语料库词频排名">BNC ' + e.bnc + '</span>';

    var stat = '';
    if (r.ok || r.bad) stat = ' · 答对 ' + r.ok + ' / 答错 ' + r.bad;

    return '' +
      '<div class="wd">' +
        '<div class="wd-head"><div>' +
          '<div class="wd-word">' + App.esc(e.word) + '</div>' +
          '<div class="wd-ph">' +
            (e.phonetic ? '<span>/' + App.esc(e.phonetic) + '/</span>' : '') +
            '<button class="icon-btn sm" type="button" data-speak="' + App.esc(e.word) + '" title="朗读" aria-label="朗读">' + App.icon('volume') + '</button>' +
          '</div>' +
        '</div></div>' +
        '<div class="wd-tags">' + tags + '</div>' +
        '<div class="wd-status">' + statusChip(r) + '<span>' + dueText(r) + stat + '</span></div>' +
        '<div class="wd-actions">' +
          '<button class="btn sm" type="button" data-act="star">' +
            (r.star ? App.icon('starFill') + ' 已在生词本' : App.icon('star') + ' 加入生词本') + '</button>' +
          '<button class="btn sm" type="button" data-act="master">' +
            (r.st === 2 ? '取消已掌握' : App.icon('check') + ' 标记已掌握') + '</button>' +
        '</div>' +
        '<div class="wd-sec"><h4>中文释义</h4><div class="wd-lines">' + lines(e.translation) + '</div></div>' +
        (e.definition ? '<div class="wd-sec"><h4>英文释义</h4><div class="wd-lines en">' + lines(e.definition) + '</div></div>' : '') +
        (ex.length ? '<div class="wd-sec"><h4>词形变化</h4><div class="wd-kv">' +
          ex.map(function (x) {
            return '<div><span>' + App.esc(x.label) + '</span><b>' + App.esc(x.value) + '</b></div>';
          }).join('') + '</div></div>' : '') +
        '<div class="wd-sec"><h4>记忆笔记</h4>' +
          '<textarea class="textarea wd-note" data-note placeholder="写下联想、口诀或例句，自动保存"></textarea>' +
        '</div>' +
      '</div>';
  };

  function flushNote(box, key) {
    if (!box || !key) return;
    var v = box.value;
    if (Store.rec(key).note !== v) Store.setNote(key, v);
  }

  WordView.bind = function (box, e) {
    box.dataset.key = e.key;
    box.innerHTML = WordView.render(e);
    var note = box.querySelector('[data-note]');
    if (note) note.value = Store.rec(e.key).note || '';

    box.onclick = function (ev) {
      var speak = ev.target.closest('[data-speak]');
      if (speak) { App.TTS.speak(speak.dataset.speak); return; }

      var act = ev.target.closest('[data-act]');
      if (!act) return;
      flushNote(note, e.key);
      if (act.dataset.act === 'star') {
        var on = Store.toggleStar(e.key);
        App.toast(on ? '已加入生词本' : '已移出生词本', 'ok');
      } else if (act.dataset.act === 'master') {
        var m = Store.toggleMastered(e.key);
        App.toast(m ? '已标记为掌握' : '已取消掌握', 'ok');
      }
      WordView.bind(box, e);
      if (App.views.book && App.views.book.active) App.views.book.refresh();
      if (App.views.home && App.views.home.active) App.views.home.refresh();
    };

    if (note) {
      note.oninput = App.debounce(function () { flushNote(note, e.key); }, 300);
      note.onblur = function () { flushNote(note, e.key); };
    }
  };

  WordView.open = function (key) {
    var e = Data.get(key);
    if (!e) { App.toast('未找到该单词'); return; }
    WordView.bind(App.$('#wordModalBody'), e);
    App.openModal('wordModal');
  };

  WordView.close = function () {
    var box = App.$('#wordModalBody');
    if (box) flushNote(box.querySelector('[data-note]'), box.dataset.key);
    App.closeModal('wordModal');
  };
})();

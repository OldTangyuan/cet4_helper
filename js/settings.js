/* 设置：每日目标、朗读、主题、数据备份 */
(function () {
  'use strict';

  var App = window.App, Store = App.Store;
  var view = (App.views.settings = {});

  function html() {
    var s = Store.settings();
    var theme = s.theme || 'auto';
    return '' +
      '<div class="modal-title">设置</div>' +
      '<div class="set-group"><h4>学习</h4>' +
        '<div class="set-row"><div class="lbl"><b>每日新词目标</b><span>今日页面的进度环按此计算</span></div>' +
          '<div class="ctl"><input class="input" type="number" id="setGoal" min="5" max="200" step="5" value="' +
            (+s.dailyGoal || 20) + '"></div></div>' +
      '</div>' +
      '<div class="set-group"><h4>朗读</h4>' +
        '<div class="set-row"><div class="lbl"><b>语速</b><span>数值越大语速越快</span></div>' +
          '<div class="ctl"><input type="range" id="setRate" min="0.6" max="1.3" step="0.05" value="' +
            (+s.ttsRate || 0.9) + '"><span class="muted small" id="setRateVal">' + (+s.ttsRate || 0.9) + 'x</span>' +
            '<button class="btn sm" type="button" id="setTry">' + App.icon('volume') + ' 试听</button></div></div>' +
        '<div class="set-row"><div class="lbl"><b>自动朗读</b><span>作答后自动播放单词发音</span></div>' +
          '<div class="ctl"><label class="switch"><input type="checkbox" id="setAuto"' +
            (s.autoSpeak ? ' checked' : '') + '><i></i></label></div></div>' +
      '</div>' +
      '<div class="set-group"><h4>外观</h4>' +
        '<div class="set-row"><div class="lbl"><b>主题</b><span>跟随系统或手动指定</span></div>' +
          '<div class="ctl"><div class="segmented" id="setTheme">' +
            ['auto', 'light', 'dark'].map(function (t) {
              var name = { auto: '跟随系统', light: '浅色', dark: '深色' }[t];
              return '<button type="button" data-theme="' + t + '"' + (theme === t ? ' class="active"' : '') + '>' + name + '</button>';
            }).join('') +
          '</div></div></div>' +
      '</div>' +
      '<div class="set-group"><h4>数据</h4>' +
        '<div class="set-row"><div class="lbl"><b>备份学习进度</b><span>导出为 JSON 文件，可随时恢复</span></div>' +
          '<div class="ctl"><button class="btn sm" type="button" id="setExport">' + App.icon('download') + ' 导出</button>' +
            '<button class="btn sm" type="button" id="setImport">' + App.icon('upload') + ' 导入</button>' +
            '<input type="file" id="setFile" accept=".json,application/json" hidden></div></div>' +
        '<div class="set-row"><div class="lbl"><b>清空学习记录</b><span>删除全部单词进度、词本与统计，不可恢复</span></div>' +
          '<div class="ctl"><button class="btn sm danger" type="button" id="setReset">' + App.icon('trash') + ' 清空</button></div></div>' +
      '</div>' +
      '<div class="set-group"><h4>快捷键</h4>' +
        '<div class="shortcuts">' +
          '<div><kbd class="kbd">/</kbd> 快速查询</div>' +
          '<div><kbd class="kbd">1</kbd> - <kbd class="kbd">9</kbd> 选择选项</div>' +
          '<div><kbd class="kbd">Enter</kbd> 提交 / 下一题</div>' +
          '<div><kbd class="kbd">空格</kbd> 翻转闪卡</div>' +
          '<div><kbd class="kbd">Esc</kbd> 退出抽查 / 关闭弹窗</div>' +
          '<div><kbd class="kbd">↑</kbd> <kbd class="kbd">↓</kbd> 移动查询结果</div>' +
        '</div>' +
      '</div>' +
      '<p class="muted small" style="margin-top:18px">核心词库 ' + App.Data.core.length +
        ' 词，取自 ecdict.csv 中考 / 高考 / 四级标签的并集；释义、音标、词形变化与词频同样来自该数据。</p>';
  }

  function refreshViews() {
    if (App.views.home.active) App.views.home.refresh();
    if (App.views.book.active) App.views.book.refresh();
    if (App.views.quiz.active) App.views.quiz.show();
    if (App.views.search.active) App.views.search.show();
  }

  function download(text, name) {
    var blob = new Blob([text], { type: 'application/json;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  /* 备份可能被记事本之类另存成 ANSI/GBK，先按 UTF-8 严格解码，失败再退回 GB18030 */
  function decodeBackup(buf) {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(buf);
    } catch (e) {
      try {
        return new TextDecoder('gb18030').decode(buf);
      } catch (e2) {
        return new TextDecoder('utf-8').decode(buf);
      }
    }
  }

  view.open = function () {
    App.$('#settingsBody').innerHTML = html();
    App.openModal('settingsModal');
  };

  view.init = function () {
    App.$('#btnSettings').addEventListener('click', view.open);

    var body = App.$('#settingsBody');

    body.addEventListener('change', function (e) {
      var t = e.target;
      if (t.id === 'setGoal') {
        var v = App.clamp(parseInt(t.value, 10) || 20, 5, 200);
        t.value = v;
        Store.setSetting('dailyGoal', v);
        if (App.views.home.active) App.views.home.refresh();
      } else if (t.id === 'setRate') {
        Store.setSetting('ttsRate', +t.value);
        App.$('#setRateVal').textContent = (+t.value).toFixed(2).replace(/0$/, '') + 'x';
      } else if (t.id === 'setAuto') {
        Store.setSetting('autoSpeak', t.checked);
      } else if (t.id === 'setFile') {
        var file = t.files && t.files[0];
        t.value = '';
        if (!file) return;
        if (file.size > 8 * 1024 * 1024) { App.toast('导入失败：备份文件超过 8 MB', 'bad'); return; }
        var reader = new FileReader();
        reader.onload = function () {
          try {
            Store.importData(decodeBackup(reader.result));
            App.applyTheme();
            refreshViews();
            view.open();
            App.toast('学习进度已恢复', 'ok');
          } catch (err) {
            App.toast('导入失败：' + (err && err.message ? err.message : '文件无法解析'), 'bad');
          }
        };
        reader.readAsArrayBuffer(file);
      }
    });

    body.addEventListener('input', function (e) {
      if (e.target.id === 'setRate') {
        App.$('#setRateVal').textContent = (+e.target.value).toFixed(2).replace(/0$/, '') + 'x';
      }
    });

    body.addEventListener('click', function (e) {
      var themeBtn = e.target.closest('[data-theme]');
      if (themeBtn) {
        Store.setSetting('theme', themeBtn.dataset.theme);
        App.applyTheme();
        App.$$('#setTheme button').forEach(function (b) {
          b.classList.toggle('active', b === themeBtn);
        });
        return;
      }
      if (e.target.closest('#setTry')) { App.TTS.speak('vocabulary'); return; }
      if (e.target.closest('#setExport')) {
        download(Store.exportData(), 'cet4-backup-' + App.todayKey() + '.json');
        App.toast('备份已导出', 'ok');
        return;
      }
      if (e.target.closest('#setImport')) { App.$('#setFile').click(); return; }
      if (e.target.closest('#setReset')) {
        App.confirm({
          title: '清空学习记录？',
          text: '所有单词进度、生词本、错词本和统计都会被删除，且无法恢复。建议先导出备份。',
          okText: '确认清空', danger: true
        }).then(function (ok) {
          if (!ok) return;
          Store.resetProgress();
          refreshViews();
          App.toast('学习记录已清空', 'ok');
        });
      }
    });
  };
})();

/* 词库数据：解析、查询、搜索 */
(function () {
  'use strict';

  var App = window.App;
  var Data = (App.Data = { core: [], coreMap: {}, dict: null, dictMap: {}, _loading: null });

  var TAG_LABEL = { zk: '中考', gk: '高考', cet4: '四级', cet6: '六级', ky: '考研', toefl: '托福', ielts: '雅思', gre: 'GRE' };
  var EX_LABEL = { p: '过去式', d: '过去分词', i: '现在分词', '3': '第三人称单数',
                   r: '比较级', t: '最高级', s: '复数', f: '复数' };

  function toEntry(row, inCore) {
    return {
      word: row[0],
      key: row[0].toLowerCase(),
      phonetic: row[1] || '',
      translation: row[2] || '',
      definition: row[3] || '',
      collins: +row[4] || 0,
      oxford: row[5] === '1',
      tags: row[6] ? row[6].split(' ') : [],
      bnc: +row[7] || 0,
      frq: +row[8] || 0,
      exchange: row[9] || '',
      inCore: !!inCore
    };
  }

  Data.init = function () {
    var src = window.CET4_CORE;
    if (!src || !src.rows) {
      App.toast('词库文件缺失，请先运行 tools/build_data.py', 'bad');
      return;
    }
    Data.core = src.rows.map(function (r) { return toEntry(r, true); });
    Data.core.forEach(function (e) { Data.coreMap[e.key] = e; });
  };

  /* 查询词库（5MB）按需加载 */
  Data.ensureDict = function () {
    if (Data.dict) return Promise.resolve();
    if (Data._loading) return Data._loading;
    Data._loading = new Promise(function (resolve) {
      var s = document.createElement('script');
      s.src = 'data/dict.js';
      s.onload = function () {
        var src = window.CET4_DICT;
        if (src && src.rows) {
          Data.dict = src.rows.map(function (r) {
            return toEntry(r, !!Data.coreMap[String(r[0]).toLowerCase()]);
          });
          Data.dict.forEach(function (e) { if (!Data.dictMap[e.key]) Data.dictMap[e.key] = e; });
        }
        resolve();
      };
      s.onerror = function () { Data._loading = null; resolve(); };
      document.head.appendChild(s);
    });
    return Data._loading;
  };

  Data.get = function (key) {
    var k = String(key || '').toLowerCase();
    return Data.coreMap[k] || Data.dictMap[k] || null;
  };

  Data.lines = function (text) {
    return String(text || '').split('\n').map(function (s) { return s.trim(); })
      .filter(function (s) { return !!s; });
  };

  Data.shortMeaning = function (e) {
    if (!e) return '';
    var t = Data.lines(e.translation)[0];
    return t || Data.lines(e.definition)[0] || '';
  };

  Data.tagLabel = function (t) { return TAG_LABEL[t] || t; };

  Data.parseExchange = function (str) {
    if (!str) return [];
    var out = [];
    str.split('/').forEach(function (part) {
      var i = part.indexOf(':');
      if (i < 0) return;
      var k = part.slice(0, i), v = part.slice(i + 1).trim();
      if (!v || k === '1') return;
      out.push({ label: k === '0' ? '原型' : (EX_LABEL[k] || '其他'), value: v });
    });
    return out;
  };

  Data.letters = function () {
    var seen = {}, out = [];
    Data.core.forEach(function (e) {
      var c = e.word.charAt(0).toUpperCase();
      if (/[A-Z]/.test(c) && !seen[c]) { seen[c] = 1; out.push(c); }
    });
    return out.sort();
  };

  /* 高亮匹配片段（先按原文定位，再逐段转义，避免注入） */
  Data.highlight = function (text, query) {
    var raw = String(text || ''), q = String(query || '').toLowerCase();
    if (!q) return App.esc(raw);
    var lower = raw.toLowerCase(), out = '', i = 0, idx;
    while ((idx = lower.indexOf(q, i)) !== -1) {
      out += App.esc(raw.slice(i, idx)) + '<mark>' + App.esc(raw.slice(idx, idx + q.length)) + '</mark>';
      i = idx + q.length;
    }
    return out + App.esc(raw.slice(i));
  };

  function editDistance(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    var prev = [], cur = [], i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur[0] = i;
      var best = cur[0];
      for (j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (cur[j] < best) best = cur[j];
      }
      if (best > max) return max + 1;
      var t = prev; prev = cur; cur = t;
    }
    return prev[b.length];
  }

  function byLength(a, b) {
    return a.key.length - b.key.length || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  }

  /* 返回 { list, mode }，mode: exact / prefix / contains / cn / fuzzy */
  Data.search = function (query, limit) {
    limit = limit || 60;
    var q = String(query || '').trim().toLowerCase();
    if (!q) return { list: [], mode: 'empty' };

    var source = Data.dict || Data.core;
    var isCJK = /[\u4e00-\u9fff]/.test(q);
    var exact = [], prefix = [], contains = [], cn = [];

    source.forEach(function (e) {
      if (isCJK) {
        if (e.translation && e.translation.indexOf(q) !== -1) cn.push(e);
        return;
      }
      if (e.key === q) exact.push(e);
      else if (e.key.indexOf(q) === 0) prefix.push(e);
      else if (e.key.indexOf(q) !== -1) contains.push(e);
    });

    if (isCJK) {
      cn.sort(function (a, b) {
        var ia = a.translation.indexOf(q), ib = b.translation.indexOf(q);
        var la = a.translation.indexOf('\n'), lb = b.translation.indexOf('\n');
        var fa = la === -1 || ia < la ? 0 : 1, fb = lb === -1 || ib < lb ? 0 : 1;
        if (fa !== fb) return fa - fb;
        if (a.inCore !== b.inCore) return a.inCore ? -1 : 1;
        return (a.frq || 1e9) - (b.frq || 1e9);
      });
      return { list: cn.slice(0, limit), mode: 'cn' };
    }

    prefix.sort(byLength);
    contains.sort(byLength);
    var list = exact.concat(prefix, contains);
    if (list.length) {
      var mode = exact.length ? 'exact' : prefix.length ? 'prefix' : 'contains';
      return { list: list.slice(0, limit), mode: mode };
    }

    if (q.length < 3) return { list: [], mode: 'empty' };

    var fuzzy = [];
    source.forEach(function (e) {
      if (e.key.length > q.length + 2 || e.key.length < q.length - 2) return;
      var d = editDistance(q, e.key, 2);
      if (d <= 2) fuzzy.push({ e: e, d: d });
    });
    fuzzy.sort(function (a, b) { return a.d - b.d || byLength(a.e, b.e); });
    return { list: fuzzy.slice(0, 20).map(function (x) { return x.e; }), mode: 'fuzzy' };
  };

  var POS_RE = /^(n|v|vt|vi|adj|adv|prep|conj|pron|num|int|aux|abbr|suf|pref)\.\s*/i;

  /* 词性：取第一条带词性标记的中文释义 */
  Data.pos = function (e) {
    var lines = Data.lines(e.translation);
    for (var i = 0; i < lines.length; i++) {
      var m = POS_RE.exec(lines[i]);
      if (m) return m[1].toLowerCase();
    }
    return '';
  };

  function coreMeaning(text) {
    return String(text || '')
      .replace(POS_RE, '')
      .replace(/[（(][^）)]*[）)]/g, '')
      .replace(/[\s,，。；;、·…\-—/]/g, '')
      .toLowerCase();
  }

  /* 两条释义是否可能同时成立，用来排除“两个都对”的干扰项 */
  Data.ambiguous = function (a, b) {
    var x = coreMeaning(a), y = coreMeaning(b);
    if (x.length < 2 || y.length < 2) return false;
    return x === y || x.indexOf(y) !== -1 || y.indexOf(x) !== -1;
  };

  /* 为选择题挑选干扰项。
     opts.similar  优先同词性 / 形近 / 词频接近的词，干扰性更强
     opts.forWord  选项展示的是英文单词（汉选英、英释选词） */
  Data.distractors = function (entry, pool, n, opts) {
    opts = opts || {};
    var similar = !!opts.similar, forWord = !!opts.forWord;
    var answerLines = Data.lines(entry.translation);
    var usedKeys = {}, usedMeanings = [], out = [];
    usedKeys[entry.key] = 1;

    function acceptable(e, strict) {
      if (usedKeys[e.key]) return false;
      /* 不拿词形变化当干扰项（abandon / abandoned） */
      if (forWord && (e.key.indexOf(entry.key) === 0 || entry.key.indexOf(e.key) === 0)) return false;
      var m = Data.shortMeaning(e);
      if (!m || usedMeanings.indexOf(m) !== -1) return false;
      if (!strict) return true;
      for (var i = 0; i < answerLines.length; i++) if (Data.ambiguous(answerLines[i], m)) return false;
      for (var j = 0; j < usedMeanings.length; j++) if (Data.ambiguous(usedMeanings[j], m)) return false;
      return true;
    }

    var ep = Data.pos(entry), elen = entry.key.length, efrq = entry.frq || 99999;
    var scored = [];
    for (var i = 0; i < pool.length; i++) {
      var e = pool[i];
      if (e.key === entry.key) continue;
      var s = 0, dl = Math.abs(e.key.length - elen);
      if (similar) {
        if (ep && Data.pos(e) === ep) s += 3;
        if (forWord) {
          if (dl === 0) s += 3; else if (dl === 1) s += 2; else if (dl === 2) s += 1;
          if (e.key.charAt(0) === entry.key.charAt(0)) s += 2;
          if (dl <= 2 && editDistance(e.key, entry.key, 2) <= 2) s += 3;
        } else if (dl <= 2) {
          s += 1;
        }
        if (Math.abs((e.frq || 99999) - efrq) < 1500) s += 1;
      } else if (dl <= 2) {
        s += 1;
      }
      scored.push({ e: e, s: s });
    }

    /* 先打乱再按分数稳定排序，同分随机，避免每次都是同一批干扰项 */
    var order = App.shuffle(scored).sort(function (a, b) { return b.s - a.s; });
    for (var pass = 0; pass < 2 && out.length < n; pass++) {
      for (var k = 0; k < order.length && out.length < n; k++) {
        var cand = order[k].e;
        if (!acceptable(cand, pass === 0)) continue;
        usedKeys[cand.key] = 1;
        usedMeanings.push(Data.shortMeaning(cand));
        out.push(cand);
      }
    }
    return out;
  };
})();

/* 语音朗读（浏览器 TTS） */
(function () {
  'use strict';

  var App = window.App;
  var TTS = (App.TTS = { supported: !!window.speechSynthesis && !!window.SpeechSynthesisUtterance });
  var voice = null, warned = false;

  function pickVoice() {
    if (!TTS.supported) return;
    var voices = window.speechSynthesis.getVoices() || [];
    voice =
      voices.filter(function (v) { return /^en[-_](US|GB)/i.test(v.lang) && /Google|Natural|Microsoft|Samantha|Alex|Daniel/i.test(v.name); })[0] ||
      voices.filter(function (v) { return /^en[-_](US|GB)/i.test(v.lang); })[0] ||
      voices.filter(function (v) { return /^en/i.test(v.lang); })[0] || null;
  }

  if (TTS.supported) {
    pickVoice();
    if (window.speechSynthesis.addEventListener) {
      window.speechSynthesis.addEventListener('voiceschanged', pickVoice);
    }
  }

  TTS.speak = function (text) {
    if (!TTS.supported) {
      if (!warned) { warned = true; App.toast('当前浏览器不支持语音朗读', 'bad'); }
      return;
    }
    try {
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(String(text || ''));
      if (voice) u.voice = voice;
      u.lang = (voice && voice.lang) || 'en-US';
      u.rate = App.Store.settings().ttsRate || 0.9;
      window.speechSynthesis.speak(u);
    } catch (e) {
      if (!warned) { warned = true; App.toast('朗读失败，请检查系统语音设置', 'bad'); }
    }
  };

  TTS.stop = function () {
    if (TTS.supported) window.speechSynthesis.cancel();
  };
})();

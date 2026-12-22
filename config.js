/* ===================================================================
   接続先の設定 — 変更が必要なのはこのファイルだけです
   ===================================================================

   Apps Script で「デプロイ」したときに表示される
   「ウェブアプリのURL」（/exec で終わるもの）を下に貼ってください。

   デプロイし直してURLが変わったときも、このファイルだけ直して
   GitHub に上げ直せば済みます。index.html / edit.html は触りません。
*/

window.SHUKKA_API =
  "https://script.google.com/macros/s/AKfycbzlt0Bj1zVvNjE0sqcPXQm5Fy6ZERGMbplJXuvkF36ehRa87IssjRkh6C1vLu-gpPy_/exec";

/* ops に移る時刻を過ぎたら、ボードを閉じて案内のページを出す */
(function () {
  var CLOSE_AT = Date.parse('2026-12-22T21:30:00+09:00');
  var m = location.pathname.match(/\/shukka\/(index\.html|edit\.html)?$/);
  if (!m) return;
  function check() {
    if (Date.now() < CLOSE_AT) return;
    location.replace(m[1] === 'edit.html' ? 'moved-edit.html' : 'moved.html');
  }
  check();
  setInterval(check, 60000);
  document.addEventListener('visibilitychange', check);
})();

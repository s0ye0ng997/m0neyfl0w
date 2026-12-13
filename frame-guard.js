// 클릭재킹 방지: 다른 사이트가 이 화면을 iframe 안에 몰래 띄워 클릭을 가로채지 못하게 합니다.
// 페이지는 <style id="antiClickjack">로 처음부터 숨겨져 있고, 최상위 창에서 열렸을 때만 이 스크립트가 보이게 풀어 줍니다.
// (GitHub Pages는 X-Frame-Options·frame-ancestors 헤더를 보낼 수 없어서 이 방식을 씁니다. iframe이 스크립트를 막아도 화면은 숨겨진 채로 남아요.)
(function () {
  if (window.self === window.top) {
    var s = document.getElementById('antiClickjack');
    if (s) s.parentNode.removeChild(s);
  } else {
    try { window.top.location = window.self.location.href; } catch (e) { /* 막히면 숨긴 채로 둡니다 */ }
  }
})();

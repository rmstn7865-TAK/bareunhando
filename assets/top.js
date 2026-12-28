/* 맨 위로 버튼: 조금 내려가면 나타나고, 글자 입력 중에는 숨음 */
(function(){
  var st = document.createElement('style');
  st.textContent = '.totop{position:fixed;right:14px;bottom:calc(122px + env(safe-area-inset-bottom));z-index:19;width:52px;height:52px;padding:0;border:1px solid #c9d8cd;border-radius:50%;background:#fff;color:#1f4a37;box-shadow:0 6px 18px rgba(31,40,34,.2);cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;font:700 12px/1 "Noto Sans KR",sans-serif;opacity:0;visibility:hidden;transition:opacity .2s,visibility .2s,bottom .2s}' +
    '.totop.on{opacity:1;visibility:visible}@media(max-width:899px){.totop.low{opacity:0;visibility:hidden}}.totop:hover{background:#e4ede6}.totop:focus-visible{outline:3px solid #FFB52E;outline-offset:2px}' +
    '@media(min-width:900px){.totop{right:24px;width:60px;height:60px;font-size:13px}}@media(min-width:900px){.totop.low{bottom:34px}}@media(min-width:1140px){.totop{bottom:34px}}';
  document.head.appendChild(st);
  var b = document.createElement('button');
  b.type = 'button'; b.className = 'totop'; b.setAttribute('aria-label', '맨 위로');
  b.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 15l7-7 7 7"/></svg><span aria-hidden="true">맨 위</span>';
  document.body.appendChild(b);
  var typing = false, bar = document.getElementById('mbar');
  function upd(){
    b.classList.toggle('on', window.scrollY > 500 && !typing);
    b.classList.toggle('low', !!bar && bar.classList.contains('hide'));
  }
  function field(t){ return t && t.matches && t.matches('textarea,select,input:not([type=checkbox]):not([type=radio])'); }
  window.addEventListener('scroll', upd, {passive:true});
  if (bar && window.MutationObserver) new MutationObserver(upd).observe(bar, {attributes:true, attributeFilter:['class']});
  document.addEventListener('focusin', function(e){ if (field(e.target)) { typing = true; upd(); } });
  document.addEventListener('focusout', function(e){ if (field(e.target)) { typing = false; upd(); } });
  b.addEventListener('click', function(){
    window.scrollTo({top:0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
  });
  upd();
})();

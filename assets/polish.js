/* Sarvadhara — gentle scroll reveal; respects reduced motion; content visible without JS */
(function(){
  if(!('IntersectionObserver' in window)||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  var sel='.ti-card,.ti-check-card,.ti-disclaimer,.contact-list,.contact-grid > *,.legal-hero,.legal-toc,.cx-spec,.cx-book .form-fieldset,.cx-track,.footer-grid > *';
  var els=[].slice.call(document.querySelectorAll(sel)).filter(function(e){return !e.classList.contains('reveal')&&!e.closest('[class*="sarathi"],.sx,.nav-drawer')});
  if(!els.length)return;
  document.documentElement.classList.add('sv-anim');
  var io=new IntersectionObserver(function(en){en.forEach(function(e){if(e.isIntersecting){e.target.classList.add('sv-in');io.unobserve(e.target)}})},{rootMargin:'0px 0px -6% 0px',threshold:.06});
  els.forEach(function(e){
    var r=e.getBoundingClientRect();
    if(r.top<innerHeight){e.classList.add('sv-rise','sv-in');return}
    var p=e.parentElement,i=p?[].indexOf.call(p.children,e):0;
    e.style.setProperty('--sv-d',Math.min(i,5)*0.07+'s');e.classList.add('sv-rise');io.observe(e)});
})();

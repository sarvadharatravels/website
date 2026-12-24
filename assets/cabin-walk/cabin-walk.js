/* Cabin Walk: as you scroll, the camera glides down the aisle through each cabin class. */
(function () {
  var w = document.querySelector('[data-cw]');
  if (!w) return;
  var stage = w.querySelector('.cw-stage');
  var sc = [].slice.call(w.querySelectorAll('.cw-sc'));
  var cd = [].slice.call(w.querySelectorAll('.cw-cd'));
  var tabs = [].slice.call(w.querySelectorAll('.cw-tabs button'));
  var n = sc.length, cur = -1;
  var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function show(k, t) {
    k = Math.max(0, Math.min(n - 1, k));
    if (k !== cur) {
      cur = k;
      sc.forEach(function (s, i) { s.classList.toggle('on', i === k); });
      cd.forEach(function (c, i) { c.classList.toggle('on', i === k); c.setAttribute('aria-hidden', i === k ? 'false' : 'true'); });
      tabs.forEach(function (b) { var on = +b.getAttribute('data-c') === k; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    }
    sc[k].style.setProperty('--t', still ? 0 : (t || 0).toFixed(3));
  }

  // only show on the search step, like the search form
  var marker = document.getElementById('step-search'), sec = w.closest('.cw');
  function sync() { if (marker && sec) sec.hidden = marker.hidden; }
  var hdr = document.querySelector('header.top');
  function topH() { if (hdr) w.style.setProperty('--cw-top', (hdr.offsetHeight + 10) + 'px'); }

  function tick() {
    if (still || w.closest('[hidden]')) return;
    var r = w.getBoundingClientRect(), span = Math.max(1, r.height - stage.offsetHeight);
    var p = Math.max(0, Math.min(0.9999, -r.top / span));
    w.style.setProperty('--z', p.toFixed(3));
    w.classList.toggle('past', p > 0.04);
    var k = Math.floor(p * n);
    show(k, p * n - k);
  }

  var busy = false;
  function kick() { if (busy) return; busy = true; requestAnimationFrame(function () { busy = false; tick(); }); }

  tabs.forEach(function (b) {
    b.addEventListener('click', function () {
      var k = +b.getAttribute('data-c');
      if (still) { show(k, 0); return; }
      var span = w.offsetHeight - stage.offsetHeight;
      var top = w.getBoundingClientRect().top + window.scrollY + span * (k + 0.2) / n;
      window.scrollTo({ top: top, behavior: 'smooth' });
    });
  });

  // "Search this class" sets the cabin in the search form and takes the visitor back to it
  w.addEventListener('click', function (e) {
    var b = e.target.closest('[data-cabin]');
    if (!b) return;
    var sel = document.querySelector('#searchForm select[name="cabin"]');
    if (sel) {
      sel.value = b.getAttribute('data-cabin');
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      sel.dispatchEvent(new Event('input', { bubbles: true }));
    }
    var form = document.getElementById('searchForm');
    if (form) {
      form.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
      var o = document.getElementById('originInput');
      setTimeout(function () { if (o && !o.value) { try { o.focus({ preventScroll: true }); } catch (x) {} } }, still ? 0 : 700);
    }
  });

  sync(); topH();
  if (window.MutationObserver && marker) new MutationObserver(sync).observe(marker, { attributes: true, attributeFilter: ['hidden'] });
  if (still) { show(0, 0); return; }
  w.classList.add('go');
  show(0, 0);
  window.addEventListener('scroll', kick, { passive: true });
  window.addEventListener('resize', function () { topH(); kick(); }, { passive: true });
  if (window.MutationObserver) new MutationObserver(kick).observe(document.getElementById('main') || document.body, { attributes: true, subtree: true, attributeFilter: ['hidden'] });
  kick();
})();

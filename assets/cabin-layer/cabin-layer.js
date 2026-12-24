/* Cabin preview layer: opens over the flights search page once the customer chooses a class.
   Option chips (like a font picker) preview each view straight away:
   Plane -> Layers (roof lifts off) -> Your class (glows gold) -> Walk the aisle -> Window seat. */
(function () {
  var L = document.getElementById('cabinLayer');
  var pill = document.getElementById('clPill');
  var sel = document.querySelector('#searchForm select[name="cabin"]');
  if (!L || !sel) return;
  var stage = L.querySelector('.cl-stage');
  var chips = [].slice.call(L.querySelectorAll('.cl-chips button'));
  var VIEWS = chips.map(function (c) { return c.getAttribute('data-view'); });
  var IMG = 'assets/img/';
  var MAP = { '2': 'economy', '3': 'premium', '4': 'business', '6': 'business' };
  var CODE = { economy: '2', premium: '3', business: '4' };
  var NAME = { economy: 'Economy', premium: 'Premium economy', business: 'Business' };
  // where each cabin sits in the plane picture (percent of width / height)
  var POS = { business: [27.1, 67.6], premium: [37.1, 60.1], economy: [57, 45.1] };
  var TEXT = {
    plane: ['Your flight, above the clouds', 'An illustrative aircraft. Tap through the options to look inside.'],
    layers: ['Lift the roof', 'Each layer of the aircraft opens up: Business at the front, then Premium economy, then Economy.'],
    'class': ['Your {c} seats', 'This is where you will sit. Tap "Walk the aisle" to step inside.'],
    walk: ['Walk the aisle', '{d}'],
    window: ['Your window seat', 'Pick window or aisle, meals and extra baggage in the Extras step after you choose your flight.']
  };
  var DESC = {
    economy: 'Economy: window, middle or aisle seat, a cabin bag, and check-in baggage on most fares.',
    premium: 'Premium economy: more legroom and a wider seat. Offered on select routes and aircraft.',
    business: 'Business: a larger recliner or lie-flat seat, lounge access and priority boarding on most airlines.'
  };
  var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var cls = '', view = 'plane', lastFocus = null, shownFor = {};

  function $(q) { return L.querySelector(q); }
  function srcset(path) { return IMG + path + '-900.webp 900w, ' + IMG + path + '-1600.webp 1600w'; }
  function setImg(img, path) { img.src = IMG + path + '-1600.webp'; img.srcset = srcset(path); }

  function setClass(c) {
    cls = c;
    $('#clTitle').textContent = NAME[c] + ' cabin';
    setImg($('.cl-glow'), 'plane/glow-' + c);
    setImg($('.cl-photo.walk img'), 'cabin/' + c);
    var p = POS[c]; stage.style.setProperty('--ox', p[0] + '%'); stage.querySelector('.cl-plane').style.setProperty('--ox', p[0] + '%'); stage.querySelector('.cl-plane').style.setProperty('--oy', p[1] + '%');
    [].forEach.call(L.querySelectorAll('.cl-pin'), function (pin) { pin.classList.toggle('me', pin.getAttribute('data-k') === c); });
    [].forEach.call(L.querySelectorAll('.cl-switch button'), function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-k') === c ? 'true' : 'false'); });
    $('.cl-search').textContent = 'Search ' + NAME[c] + ' flights →';
    if (pill) pill.querySelector('b').textContent = NAME[c];
    setView(view, true);
  }

  function setView(v, quiet) {
    view = v;
    stage.setAttribute('data-view', v);
    chips.forEach(function (c) { var on = c.getAttribute('data-view') === v; c.setAttribute('aria-selected', on ? 'true' : 'false'); c.tabIndex = on ? 0 : -1; });
    var t = TEXT[v];
    $('#clHead').textContent = t[0].replace('{c}', NAME[cls] || '');
    $('#clText').textContent = t[1].replace('{d}', DESC[cls] || '');
    $('.cl-step').textContent = (VIEWS.indexOf(v) + 1) + ' of ' + VIEWS.length;
    var i = VIEWS.indexOf(v), nx = $('.cl-next');
    nx.hidden = i === VIEWS.length - 1;
    if (!nx.hidden) nx.textContent = 'Next: ' + chips[i + 1].querySelector('span').textContent + ' →';
    // restart the walk / window animation each time it is shown
    if (!quiet && (v === 'walk' || v === 'window')) {
      var im = stage.querySelector(v === 'walk' ? '.cl-photo.walk img' : '.cl-photo.win img');
      im.style.animation = 'none'; void im.offsetWidth; im.style.animation = '';
    }
  }

  function open(c) {
    if (c) setClass(c);
    lastFocus = document.activeElement;
    L.hidden = false; if (pill) pill.hidden = true;
    document.documentElement.style.overflow = 'hidden';
    setView('plane');
    requestAnimationFrame(function () { L.classList.add('open'); });
    // after the plane appears, lift the roof by itself once
    clearTimeout(open.t);
    if (!still) open.t = setTimeout(function () { if (!L.hidden && view === 'plane') setView('layers'); }, 1600);
    setTimeout(function () { var x = $('.cl-x'); if (x) x.focus({ preventScroll: true }); }, 60);
  }
  function close() {
    clearTimeout(open.t);
    L.classList.remove('open');
    document.documentElement.style.overflow = '';
    setTimeout(function () { L.hidden = true; syncPill(); }, still ? 0 : 350);
    if (lastFocus && lastFocus.focus) try { lastFocus.focus({ preventScroll: true }); } catch (x) {}
  }

  function onSearchStep() { var m = document.getElementById('step-search'); return !m || !m.hidden; }
  function syncPill() {
    var c = MAP[sel.value];
    if (pill) pill.hidden = !c || !L.hidden || !onSearchStep();
    if (c && c !== cls) setClass(c);
  }

  // the customer picks a class in "Travellers & class": open the preview once for that class
  sel.addEventListener('change', function (e) {
    var c = MAP[sel.value];
    syncPill();
    if (c && e.isTrusted && !shownFor[c] && onSearchStep()) {
      shownFor[c] = 1;
      var tp = document.getElementById('travelPicker'); if (tp) tp.open = false;
      open(c);
    }
  });
  if (pill) pill.querySelector('button').addEventListener('click', function () { open(MAP[sel.value]); });

  L.addEventListener('click', function (e) {
    if (e.target.closest('[data-close]')) { close(); return; }
    var chip = e.target.closest('.cl-chips button'); if (chip) { clearTimeout(open.t); setView(chip.getAttribute('data-view')); return; }
    if (e.target.closest('.cl-next')) { clearTimeout(open.t); setView(VIEWS[Math.min(VIEWS.length - 1, VIEWS.indexOf(view) + 1)]); return; }
    var sw = e.target.closest('.cl-switch button');
    if (sw) {
      var k = sw.getAttribute('data-k'); sel.value = CODE[k];
      shownFor[k] = 1;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      setClass(k);
      if (view === 'plane' || view === 'layers') setView('class');
      return;
    }
    if (e.target.closest('.cl-search')) {
      close();
      var form = document.getElementById('searchForm');
      if (form) form.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
      setTimeout(function () {
        var o = document.getElementById('originInput'), d = document.getElementById('destInput');
        if (o && !o.value) { o.focus({ preventScroll: true }); return; }
        if (d && !d.value) { d.focus({ preventScroll: true }); return; }
        var go = document.getElementById('searchBtn'); if (go) go.click();
      }, still ? 0 : 500);
    }
  });

  // keyboard: Esc closes, arrow keys move between chips
  L.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { close(); return; }
    if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && e.target.closest('.cl-chips')) {
      var i = VIEWS.indexOf(view) + (e.key === 'ArrowRight' ? 1 : -1);
      i = (i + VIEWS.length) % VIEWS.length; setView(VIEWS[i]); chips[i].focus(); e.preventDefault();
    }
    if (e.key === 'Tab') { // keep focus inside the layer
      var f = [].filter.call(L.querySelectorAll('button:not([hidden]),[href]'), function (x) { return x.offsetParent !== null; });
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { f[f.length - 1].focus(); e.preventDefault(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { f[0].focus(); e.preventDefault(); }
    }
  });

  // depth: layers move at different speeds with the pointer (desktop) or by swiping (phone)
  if (!still) {
    stage.addEventListener('pointermove', function (e) {
      var r = stage.getBoundingClientRect();
      stage.style.setProperty('--px', ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
      stage.style.setProperty('--py', ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
    });
    stage.addEventListener('pointerleave', function () { stage.style.setProperty('--px', 0); stage.style.setProperty('--py', 0); });
  }
  // swipe left / right on the picture to change view
  var sx = null;
  stage.addEventListener('touchstart', function (e) { sx = e.touches[0].clientX; }, { passive: true });
  stage.addEventListener('touchend', function (e) {
    if (sx == null) return; var dx = e.changedTouches[0].clientX - sx; sx = null;
    if (Math.abs(dx) < 40) return; clearTimeout(open.t);
    var i = VIEWS.indexOf(view) + (dx < 0 ? 1 : -1); if (i >= 0 && i < VIEWS.length) setView(VIEWS[i]);
  }, { passive: true });

  var m = document.getElementById('step-search');
  if (window.MutationObserver && m) new MutationObserver(syncPill).observe(m, { attributes: true, attributeFilter: ['hidden'] });
  setTimeout(syncPill, 0); window.addEventListener('load', syncPill);
})();

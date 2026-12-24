/* Courier page: the 3D parcel story, the layer display beside the booking steps, and the QR label.
   Nothing here is needed to book. If this file fails to load, the booking flow still works. */
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  var still = false;
  try { still = matchMedia('(prefers-reduced-motion: reduce)').matches || !!(navigator.connection && navigator.connection.saveData); } catch (e) {}

  /* ---------- 1. the parcel that opens in layers as you scroll ---------- */
  var N = 40, V = '1';
  var POS = /*POS*/[{"map":[0.5,0.582],"box":[0.5,0.474],"cush":[0.5,0.567],"item":[0.5,0.485],"lid":[0.5,0.371],"label":[0.5,0.365]},{"map":[0.5,0.584],"box":[0.5,0.476],"cush":[0.5,0.567],"item":[0.5,0.485],"lid":[0.5,0.37],"label":[0.5,0.363]},{"map":[0.5,0.59],"box":[0.5,0.482],"cush":[0.5,0.567],"item":[0.5,0.484],"lid":[0.5,0.367],"label":[0.5,0.358]},{"map":[0.5,0.599],"box":[0.5,0.491],"cush":[0.5,0.568],"item":[0.5,0.483],"lid":[0.5,0.363],"label":[0.5,0.35]},{"map":[0.5,0.611],"box":[0.5,0.502],"cush":[0.5,0.568],"item":[0.5,0.481],"lid":[0.5,0.357],"label":[0.5,0.339]},{"map":[0.5,0.625],"box":[0.5,0.515],"cush":[0.5,0.568],"item":[0.5,0.48],"lid":[0.5,0.351],"label":[0.5,0.327]},{"map":[0.5,0.64],"box":[0.5,0.53],"cush":[0.5,0.568],"item":[0.5,0.478],"lid":[0.5,0.343],"label":[0.5,0.313]},{"map":[0.5,0.657],"box":[0.5,0.545],"cush":[0.5,0.569],"item":[0.5,0.476],"lid":[0.5,0.335],"label":[0.5,0.298]},{"map":[0.5,0.674],"box":[0.5,0.561],"cush":[0.5,0.569],"item":[0.5,0.474],"lid":[0.5,0.327],"label":[0.5,0.282]},{"map":[0.5,0.69],"box":[0.5,0.577],"cush":[0.5,0.569],"item":[0.5,0.471],"lid":[0.5,0.318],"label":[0.5,0.266]},{"map":[0.5,0.707],"box":[0.5,0.593],"cush":[0.5,0.569],"item":[0.5,0.469],"lid":[0.5,0.31],"label":[0.5,0.251]},{"map":[0.5,0.723],"box":[0.5,0.608],"cush":[0.5,0.57],"item":[0.5,0.467],"lid":[0.5,0.302],"label":[0.5,0.236]},{"map":[0.5,0.738],"box":[0.5,0.623],"cush":[0.5,0.57],"item":[0.5,0.465],"lid":[0.5,0.294],"label":[0.5,0.221]},{"map":[0.5,0.752],"box":[0.5,0.636],"cush":[0.5,0.57],"item":[0.5,0.463],"lid":[0.5,0.287],"label":[0.5,0.207]},{"map":[0.5,0.765],"box":[0.5,0.649],"cush":[0.5,0.57],"item":[0.5,0.462],"lid":[0.5,0.28],"label":[0.5,0.194]},{"map":[0.5,0.777],"box":[0.5,0.66],"cush":[0.5,0.571],"item":[0.5,0.46],"lid":[0.5,0.274],"label":[0.5,0.183]},{"map":[0.5,0.788],"box":[0.5,0.67],"cush":[0.5,0.571],"item":[0.5,0.459],"lid":[0.5,0.268],"label":[0.5,0.173]},{"map":[0.5,0.796],"box":[0.5,0.678],"cush":[0.5,0.571],"item":[0.5,0.458],"lid":[0.5,0.264],"label":[0.5,0.164]},{"map":[0.5,0.804],"box":[0.5,0.685],"cush":[0.5,0.571],"item":[0.5,0.457],"lid":[0.5,0.26],"label":[0.5,0.156]},{"map":[0.5,0.81],"box":[0.5,0.691],"cush":[0.5,0.571],"item":[0.5,0.456],"lid":[0.5,0.257],"label":[0.5,0.151]},{"map":[0.5,0.813],"box":[0.5,0.695],"cush":[0.5,0.571],"item":[0.5,0.456],"lid":[0.5,0.255],"label":[0.5,0.147]},{"map":[0.5,0.815],"box":[0.5,0.696],"cush":[0.5,0.571],"item":[0.5,0.455],"lid":[0.5,0.254],"label":[0.5,0.145]},{"map":[0.5,0.816],"box":[0.5,0.697],"cush":[0.5,0.571],"item":[0.5,0.455],"lid":[0.5,0.254],"label":[0.5,0.145]},{"map":[0.5,0.816],"box":[0.5,0.697],"cush":[0.5,0.571],"item":[0.5,0.455],"lid":[0.5,0.254],"label":[0.5,0.145]},{"map":[0.5,0.816],"box":[0.5,0.697],"cush":[0.5,0.571],"item":[0.5,0.455],"lid":[0.5,0.254],"label":[0.5,0.145]},{"map":[0.5,0.816],"box":[0.5,0.697],"cush":[0.5,0.571],"item":[0.5,0.455],"lid":[0.5,0.254],"label":[0.5,0.145]},{"map":[0.5,0.816],"box":[0.5,0.697],"cush":[0.5,0.571],"item":[0.5,0.455],"lid":[0.5,0.254],"label":[0.5,0.145]},{"map":[0.5,0.816],"box":[0.5,0.697],"cush":[0.5,0.571],"item":[0.5,0.455],"lid":[0.5,0.254],"label":[0.5,0.145]},{"map":[0.5,0.816],"box":[0.5,0.697],"cush":[0.5,0.571],"item":[0.5,0.455],"lid":[0.5,0.254],"label":[0.5,0.145]},{"map":[0.5,0.816],"box":[0.5,0.697],"cush":[0.5,0.571],"item":[0.5,0.455],"lid":[0.5,0.254],"label":[0.5,0.145]},{"map":[0.5,0.816],"box":[0.5,0.697],"cush":[0.5,0.571],"item":[0.5,0.455],"lid":[0.5,0.254],"label":[0.5,0.145]},{"map":[0.5,0.813],"box":[0.5,0.695],"cush":[0.5,0.571],"item":[0.5,0.456],"lid":[0.5,0.255],"label":[0.5,0.147]},{"map":[0.5,0.8],"box":[0.5,0.682],"cush":[0.5,0.571],"item":[0.5,0.457],"lid":[0.5,0.262],"label":[0.5,0.16]},{"map":[0.5,0.777],"box":[0.5,0.66],"cush":[0.5,0.571],"item":[0.5,0.46],"lid":[0.5,0.274],"label":[0.5,0.183]},{"map":[0.5,0.745],"box":[0.5,0.63],"cush":[0.5,0.57],"item":[0.5,0.464],"lid":[0.5,0.29],"label":[0.5,0.214]},{"map":[0.5,0.707],"box":[0.5,0.593],"cush":[0.5,0.569],"item":[0.5,0.469],"lid":[0.5,0.31],"label":[0.5,0.251]},{"map":[0.5,0.665],"box":[0.5,0.553],"cush":[0.5,0.569],"item":[0.5,0.475],"lid":[0.5,0.331],"label":[0.5,0.29]},{"map":[0.5,0.625],"box":[0.5,0.515],"cush":[0.5,0.568],"item":[0.5,0.48],"lid":[0.5,0.351],"label":[0.5,0.327]},{"map":[0.5,0.594],"box":[0.5,0.486],"cush":[0.5,0.568],"item":[0.5,0.483],"lid":[0.5,0.365],"label":[0.5,0.354]},{"map":[0.5,0.582],"box":[0.5,0.474],"cush":[0.5,0.567],"item":[0.5,0.485],"lid":[0.5,0.371],"label":[0.5,0.365]}]/*END*/;
  var STAGES = [0, .16, .36, .54, .72, .9];
  function story() {
    var sec = $('lx'), cv = $('lxCanvas'); if (!sec || !cv) return;
    var small = innerWidth < 760, dir = 'assets/courier3d/' + (small ? 's' : 'l') + '/';
    var ctx = cv.getContext('2d'), imgs = [], shown = -1, want = 0, ticking = false, started = false;
    cv.width = small ? 560 : 720; cv.height = small ? 700 : 900;
    function src(i) { return (window.SV_FRAMES && window.SV_FRAMES[i]) || dir + (i < 10 ? '0' : '') + i + '.webp?v=' + V; }
    function ready(i) { return imgs[i] && imgs[i].complete && imgs[i].naturalWidth; }
    function paint() {
      /* nearest frame that has arrived, so scrolling never shows a gap */
      for (var d = 0; d < N; d++) {
        var i = ready(want - d) ? want - d : ready(want + d) ? want + d : -1;
        if (i >= 0) { if (i !== shown) { shown = i; ctx.clearRect(0, 0, cv.width, cv.height); ctx.drawImage(imgs[i], 0, 0, cv.width, cv.height); cv.classList.add('is-ready'); } return; }
      }
    }
    function load(i) { if (imgs[i]) return; var m = new Image(); m.decoding = 'async'; m.onload = function () { if (shown < 0 || Math.abs(i - want) < Math.abs(shown - want)) paint(); }; m.src = src(i); imgs[i] = m; }
    function start() {
      if (started) return; started = true;
      if (still) { want = 20; load(20); return; }
      load(0);
      var order = [], s, i;
      for (s = 8; s >= 1; s = s / 2) for (i = 0; i < N; i += s) if (order.indexOf(i) < 0) order.push(i);
      var k = 0;
      (function next() { for (var j = 0; j < 4 && k < order.length; j++) load(order[k++]); if (k < order.length) setTimeout(next, 90); })();
    }
    var tags = [].slice.call(sec.querySelectorAll('.lx-tag')), steps = [].slice.call(sec.querySelectorAll('.lx-step')), rail = $('lxRail');
    var stage = -1;
    function update() {
      ticking = false;
      var r = sec.getBoundingClientRect(), span = r.height - innerHeight;
      var t = still ? .5 : Math.max(0, Math.min(1, span > 0 ? -r.top / span : 0));
      want = still ? 20 : Math.round(t * (N - 1)); paint();
      var n = 0; STAGES.forEach(function (s, i) { if (t >= s) n = i; });
      if (n !== stage) { stage = n; sec.setAttribute('data-stage', n); steps.forEach(function (s, i) { s.classList.toggle('is-on', i === n); s.setAttribute('aria-hidden', i === n || still ? 'false' : 'true'); }); }
      document.body.classList.toggle('is-story', r.bottom > innerHeight * .6);
      if (rail) rail.style.transform = 'scaleY(' + t.toFixed(3) + ')';
      var p = POS[want]; if (!p) return;
      var open = t > .2 && t < .86;
      tags.forEach(function (g) {
        var q = p[g.getAttribute('data-l')]; if (!q) return;
        g.style.top = (q[1] * 100).toFixed(1) + '%'; g.classList.toggle('is-on', open || still);
      });
    }
    function req() { if (!ticking) { ticking = true; requestAnimationFrame(update); } }
    addEventListener('scroll', req, { passive: true }); addEventListener('resize', req);
    if ('IntersectionObserver' in window) new IntersectionObserver(function (en) {
      en.forEach(function (e) { if (e.isIntersecting) start(); sec.classList.toggle('is-live', e.isIntersecting); });
    }, { rootMargin: '30% 0px' }).observe(sec); else start();
    if (still) sec.classList.add('is-still');
    update();
  }

  /* ---------- 2. the layer display that follows the booking ---------- */
  function hud() {
    var h = $('cfHud'); if (!h) return;
    document.addEventListener('cf:state', function (e) {
      var s = e.detail;
      h.setAttribute('data-step', s.step);
      [].forEach.call(h.querySelectorAll('.hud-sheet'), function (x, i) { x.className = 'hud-sheet' + (i + 1 < s.step ? ' is-done' : i + 1 === s.step ? ' is-now' : ''); });
      $('hudFrom').textContent = s.from || 'Pickup'; $('hudTo').textContent = s.to || 'Delivery';
      h.classList.toggle('has-from', !!s.from); h.classList.toggle('has-to', !!s.to); h.classList.toggle('has-route', !!(s.from && s.to && s.routeOk));
      $('hudMeta').textContent = [s.size, s.weight, s.courier].filter(Boolean).join(' · ') || 'Your parcel builds up here, layer by layer';
      $('hudPrice').textContent = s.price || '';
    });
  }

  /* ---------- 3. QR + barcode label ---------- */
  var KEY = 'sv_cx_label', last = null, SITE = 'https://sarvadharatravels.in/';
  var C128 = '212222222122222221121223121322131222122213122312132212221213221312231212112232122132122231113222123122123221223211221132221231213212223112312131311222321122321221312212322112322211212123212321232121111323131123131321112313132113132311211313231113231311112133112331132131113123113321133121313121211331231131213113213311213131311123311321331121312113312311332111314111221411431111111224111422121124121421141122141221112214112412122114122411142112142211241211221114413111241112134111111242121142121241114212124112124211411212421112421211212141214121412121111143111341131141114113114311411113411311113141114131311141411131211412211214211232';
  function code128(text) {
    /* digits are packed in pairs (set C) when the whole number allows it, otherwise plain text (set B) */
    var codes = [], i, c = /^(\d\d)+$/.test(text);
    if (c) { codes.push(105); for (i = 0; i < text.length; i += 2) codes.push(+text.substr(i, 2)); }
    else { codes.push(104); for (i = 0; i < text.length; i++) codes.push(text.charCodeAt(i) - 32); }
    var sum = codes[0]; for (i = 1; i < codes.length; i++) sum += codes[i] * i;
    codes.push(sum % 103);
    var bars = codes.map(function (n) { return C128.substr(n * 6, 6); }).join('') + '2331112';
    var x = 10, d = '';
    for (i = 0; i < bars.length; i++) { var w = +bars[i]; if (i % 2 === 0) d += 'M' + x + ' 0h' + w + 'v40h-' + w + 'z'; x += w; }
    return { d: d, w: x + 10 };
  }
  function qr(text) {
    var q = window.qrcode(0, 'M'); q.addData(text); q.make();
    var n = q.getModuleCount(), d = '', r, c;
    for (r = 0; r < n; r++) for (c = 0; c < n; c++) if (q.isDark(r, c)) d += 'M' + (c + 4) + ' ' + (r + 4) + 'h1v1h-1z';
    return { d: d, w: n + 8 };
  }
  function lib(cb) {
    if (window.qrcode) return cb();
    var s = document.createElement('script'); s.src = 'assets/qrcode.js?v=1'; s.onload = cb; s.onerror = function () { $('cfLabel').hidden = true; }; document.head.appendChild(s);
  }
  function wrap(s, max, lines) {
    var out = [''], words = String(s || '').replace(/\s+/g, ' ').trim().split(' ');
    words.forEach(function (w) { var l = out[out.length - 1]; if ((l + ' ' + w).trim().length > max && l) out.push(w); else out[out.length - 1] = (l + ' ' + w).trim(); });
    if (out.length > lines) { out = out.slice(0, lines); out[lines - 1] = out[lines - 1].slice(0, max - 1) + '…'; }
    return out;
  }
  function svg(d) {
    var q = qr(d.url), b = code128(d.awb), F = 'font-family="Arial,Helvetica,sans-serif"';
    function t(x, y, size, s, bold) { return '<text x="' + x + '" y="' + y + '" font-size="' + size + '" ' + F + (bold ? ' font-weight="700"' : '') + ' fill="#111">' + esc(s) + '</text>'; }
    function party(y, head, p) {
      var o = t(24, y, 13, head, 1) + t(24, y + 25, 21, wrap(p.name, 30, 1)[0], 1), yy = y + 46;
      wrap([p.address, p.city, p.state].filter(Boolean).join(', '), 42, 3).forEach(function (l) { o += t(24, yy, 15, l); yy += 19; });
      return o + t(24, yy + 6, 20, (p.pin || '') + (p.country && p.country !== 'India' ? '  ' + p.country : ''), 1) + (p.phone ? t(200, yy + 6, 15, 'Tel ' + p.phone) : '');
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 850" role="img" aria-label="Parcel label for ' + esc(d.awb) + '">' +
      '<rect width="600" height="850" fill="#fff"/><rect x="3" y="3" width="594" height="844" fill="none" stroke="#111" stroke-width="3"/>' +
      '<rect x="3" y="3" width="594" height="64" fill="#7A1F2B"/><text x="24" y="43" font-size="25" ' + F + ' font-weight="700" fill="#fff">SARVADHARA COURIER</text><text x="576" y="42" text-anchor="end" font-size="15" ' + F + ' fill="#fff">' + esc(wrap(d.courier, 24, 1)[0]) + '</text>' +
      party(98, 'DELIVER TO', d.to) + '<path d="M3 248H597M3 398H597M3 640H597" stroke="#111" stroke-width="2"/>' + party(278, 'FROM', d.from) +
      '<svg x="16" y="406" width="226" height="226" viewBox="0 0 ' + q.w + ' ' + q.w + '" shape-rendering="crispEdges"><path d="' + q.d + '" fill="#000"/></svg>' +
      t(262, 448, 19, 'Scan to track this parcel', 1) + t(262, 484, 13, 'BOOKING REFERENCE') + t(262, 508, 20, d.ref || '-', 1) + t(262, 544, 13, 'WEIGHT') + t(262, 568, 20, d.weight || '-', 1) + t(400, 544, 13, 'CONTENTS') + t(400, 568, 17, wrap(d.contents || '-', 18, 1)[0], 1) + t(262, 612, 14, 'sarvadharatravels.in   +91 99402 99543') +
      '<svg x="30" y="660" width="540" height="120" viewBox="0 0 ' + b.w + ' 40" preserveAspectRatio="none" shape-rendering="crispEdges"><path d="' + b.d + '" fill="#000"/></svg>' +
      '<text x="300" y="815" text-anchor="middle" font-size="27" letter-spacing="3" font-family="Consolas,Menlo,monospace" font-weight="700" fill="#111">' + esc(d.awb) + '</text>' +
      '<text x="300" y="837" text-anchor="middle" font-size="12" ' + F + ' fill="#111">Tracking number</text></svg>';
  }
  function save(o) { try { sessionStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {} last = o; }
  function saved() { if (last) return last; try { return JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
  function safeUrl(u) { return /^https:\/\//i.test(String(u || '')) ? String(u) : ''; }
  /* d = what the booking server answered. A label is drawn only when there is a real tracking number. */
  function show(d) {
    var box = $('cfLabel'); if (!box) return;
    var wait = d && !d.awb && (d.stage === 'paid_in_progress' || d.stage === 'request');
    if (!d || (!d.awb && !wait)) { box.hidden = true; return; }
    box.hidden = false; box.classList.toggle('is-wait', !!wait);
    $('cfLabelActions').hidden = !!wait;
    if (wait) { $('cfLabelTitle').textContent = 'Your label prints here'; $('cfLabelText').textContent = 'It appears as soon as the courier gives us your tracking number.'; $('cfLabelArt').innerHTML = '<i></i><i></i><i></i><b></b>'; return; }
    var s = saved() || {}; if (s.ref && d.ref && s.ref !== d.ref) s = {};
    var p = s.p || { sender: {}, receiver: {} };
    var data = {
      awb: String(d.awb).replace(/[^\x20-\x7e]/g, ''), ref: d.ref, courier: d.courier_name || p.courier_name || '', url: SITE + 'track.html?awb=' + encodeURIComponent(d.awb),
      from: Object.assign({ pin: d.pickup_pin }, p.sender), to: Object.assign({ pin: d.delivery_pin }, p.receiver),
      weight: (d.weight || p.weight) ? (d.weight || p.weight) + ' kg' : '', contents: p.contents
    };
    lib(function () {
      try { $('cfLabelArt').innerHTML = svg(data); } catch (e) { box.hidden = true; return; }
      $('cfLabelTitle').textContent = 'Your QR label is ready';
      var official = safeUrl(d.label_url), a = $('cfLabelOfficial');
      a.hidden = !official; if (official) a.href = official;
      $('cfLabelText').textContent = official
        ? 'Print both labels and stick them flat on the box. The courier scans the shipping label; anyone can scan the QR to track.'
        : 'Print it and stick it flat on the box, next to the courier shipping label from your email. The courier needs that shipping label to collect.';
      box.classList.remove('is-new'); void box.offsetWidth; box.classList.add('is-new');
    });
  }
  function printLabel() {
    var old = $('cfPrint'); if (old) old.remove();
    var h = document.createElement('div'); h.id = 'cfPrint'; h.innerHTML = $('cfLabelArt').innerHTML; document.body.appendChild(h);
    document.documentElement.classList.add('is-label-print');
    function done() { document.documentElement.classList.remove('is-label-print'); removeEventListener('afterprint', done); }
    addEventListener('afterprint', done); print();
  }
  function saveLabel() {
    var s = $('cfLabelArt').querySelector('svg'); if (!s) return;
    var x = new XMLSerializer().serializeToString(s).replace('<svg ', '<svg width="1200" height="1700" '), im = new Image();
    im.onload = function () {
      var c = document.createElement('canvas'); c.width = 1200; c.height = 1700; c.getContext('2d').drawImage(im, 0, 0, 1200, 1700);
      var a = document.createElement('a'); a.download = 'sarvadhara-parcel-label.png'; a.href = c.toDataURL('image/png'); document.body.appendChild(a); a.click(); a.remove();
    };
    im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(x);
  }
  window.SVLabel = { save: save, show: show, clear: function () { last = null; try { sessionStorage.removeItem(KEY); } catch (e) {} var b = $('cfLabel'); if (b) b.hidden = true; } };

  function boot() { hud(); try { story(); } catch (e) {} if ($('cfLabelPrint')) { $('cfLabelPrint').addEventListener('click', printLabel); $('cfLabelSave').addEventListener('click', saveLabel); } }
  boot(); /* script sits at the end of the page, before the booking script starts */
})();

/* Easy courier booking flow for sarvadharatravels.in (courier-new.html preview).
   Same Worker endpoints as before: rates, /courier/order, /pay/verify, /courier/status, /courier/retry.
   New in the preview: /courier/refund-request and the clear post-payment status screen. */
(function () {
  'use strict';
  var RATES_API = 'https://shiprocket-rates.sarvadhara.workers.dev';
  var ADMIN_API = 'https://sarvadhara-admin.sarvadhara.workers.dev';
  var WA = '919940299543';
  var COUNTRY_NAMES = {
    AE: 'United Arab Emirates', US: 'United States', GB: 'United Kingdom', SG: 'Singapore',
    MY: 'Malaysia', AU: 'Australia', CA: 'Canada', DE: 'Germany', FR: 'France',
    SA: 'Saudi Arabia', QA: 'Qatar', OM: 'Oman', KW: 'Kuwait', BH: 'Bahrain',
    LK: 'Sri Lanka', NP: 'Nepal', BD: 'Bangladesh'
  };
  /* Preset sizes (cm) so the volumetric weight is realistic without asking anyone to measure.
     Volumetric kg = L x W x H / 5000. */
  var PRESETS = {
    Document: { l: 35, w: 25, h: 2, label: 'Document' },   /* A4 envelope = 0.2 kg */
    small:    { l: 25, w: 18, h: 10, label: 'Small' },      /* shoebox     = 0.9 kg */
    medium:   { l: 35, w: 25, h: 20, label: 'Medium' },     /* carton box  = 3.5 kg */
    large:    { l: 55, w: 40, h: 25, label: 'Large' }       /* suitcase    = 11 kg  */
  };
  var STEP_NAMES = ['Where to?', 'What are you sending?', 'Choose your courier', 'Your details', 'Review & pay'];
  var QUOTE_DECLARED = 1000;

  function $(id) { return document.getElementById(id); }
  function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function rupees(n) { var x = Number(n); return isFinite(x) ? '₹' + Math.round(x).toLocaleString('en-IN') : '₹—'; }
  function num(v) { var x = parseFloat(v); return isFinite(x) ? x : 0; }
  function fmtKg(x) { return (Math.round(x * 10) / 10).toString(); }

  var state = {
    step: 1, maxReached: 1, scope: 'Domestic',
    from: '', to: '', country: '',
    fromInfo: null, toInfo: null, routeOk: false,
    type: '', size: '', weightChoice: '', weight: 0, dims: null,
    couriers: [], selected: null,
    config: { mode: 'preview', pay_enabled: false }
  };

  /* ---------- helpers ---------- */
  function currentDims() {
    if (state.type === 'Document') return PRESETS.Document;
    if (state.size === 'bulky') return state.dims ? { l: state.dims.l, w: state.dims.w, h: state.dims.h } : null;
    return PRESETS[state.size] || null;
  }
  function chargeableKg() {
    var d = currentDims();
    var vol = d ? (d.l * d.w * d.h) / 5000 : 0;
    return Math.max(state.weight || 0, vol);
  }
  function destLabel() {
    if (state.scope === 'International') return COUNTRY_NAMES[state.country] || state.country;
    return state.toInfo && state.toInfo.city ? state.toInfo.city + ' ' + state.to : state.to;
  }
  function fromLabel() { return state.fromInfo && state.fromInfo.city ? state.fromInfo.city + ' ' + state.from : state.from; }
  function sizeLabel() {
    if (state.type === 'Document') return 'Document';
    var p = PRESETS[state.size];
    return state.type ? 'Parcel' + (p ? ' · ' + p.label : (state.size === 'bulky' ? ' · Bulky' : '')) : '';
  }

  /* ---------- pincode lookup ---------- */
  var pinCache = {};
  function fetchJson(url, ms) {
    var ctl = ('AbortController' in window) ? new AbortController() : null;
    var t = setTimeout(function () { if (ctl) ctl.abort(); }, ms || 6000);
    return fetch(url, { headers: { Accept: 'application/json' }, signal: ctl ? ctl.signal : undefined })
      .then(function (r) { clearTimeout(t); if (!r.ok) throw new Error('http_' + r.status); return r.json(); })
      .catch(function (e) { clearTimeout(t); throw e; });
  }
  function lookupPin(pin) {
    if (pinCache[pin]) return pinCache[pin];
    var p = fetchJson('https://api.postalpincode.in/pincode/' + pin).then(function (d) {
      var r = d && d[0];
      if (r && r.Status === 'Success' && r.PostOffice && r.PostOffice.length) {
        var po = r.PostOffice[0];
        var block = po.Block && po.Block !== 'NA' ? po.Block : '';
        var city = block || po.District || po.Name;
        return { ok: true, city: String(city).trim(), state: String(po.State || '').trim() };
      }
      return { ok: false, notFound: true };
    }).catch(function () {
      return fetchJson('https://api.zippopotam.us/in/' + pin).then(function (d) {
        var pl = d && d.places && d.places[0];
        if (!pl) return { ok: false, notFound: true };
        return { ok: true, city: String(pl['place name'] || '').replace(/\s+(GPO|HO|SO|BO)$/i, '').trim(), state: String(pl.state || '').trim() };
      }).catch(function (e) {
        var nf = e && /http_404/.test(String(e.message));
        return nf ? { ok: false, notFound: true } : { ok: false, unknown: true };
      });
    });
    pinCache[pin] = p;
    return p;
  }

  /* ---------- rates ---------- */
  function fetchRates(opts) {
    var d = opts.dims;
    var params = {
      pickup: state.from, weight: String(opts.weight), cod: '0',
      length: String(d.l), breadth: String(d.w), height: String(d.h),
      declared_value: String(opts.declared == null ? QUOTE_DECLARED : opts.declared)
    };
    if (state.scope === 'International') params.country = state.country; else params.delivery = state.to;
    return fetch(RATES_API + '/rates?' + new URLSearchParams(params).toString(), { headers: { Accept: 'application/json' } })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (!res.ok) {
            var er = new Error((data && data.error) || 'rates_failed');
            /* a 400 from Shiprocket means "no courier for this route/weight", not a network problem */
            er.noService = res.status === 400 && /serviceable|no courier/i.test(String((data && data.message) || ''));
            throw er;
          }
          return data;
        });
      });
  }

  /* ---------- step 1: where ---------- */
  var routeToken = 0;
  function setNote(id, text, kind) {
    var el = $(id); if (!el) return;
    el.textContent = text || '';
    el.className = 'cf-note' + (kind ? ' is-' + kind : '');
  }
  function setPinState(inputId, kind) { $(inputId).parentNode.className = 'cf-pin' + (kind ? ' is-' + kind : ''); }
  function onPinInput(which) {
    var input = $(which === 'from' ? 'cfFrom' : 'cfTo');
    var v = input.value.replace(/\D/g, '').slice(0, 6);
    if (input.value !== v) input.value = v;
    state[which] = v; state[which + 'Info'] = null;
    state.routeOk = false;
    var noteId = which === 'from' ? 'cfFromNote' : 'cfToNote';
    if (v.length < 6) {
      setNote(noteId, v.length ? 'Keep typing, 6 digits' : '', '');
      setPinState(input.id, '');
      $('cfRoute').hidden = true;
      refreshStep1();
      return;
    }
    setNote(noteId, 'Checking…', 'wait');
    setPinState(input.id, 'wait');
    lookupPin(v).then(function (info) {
      if (state[which] !== v) return; /* user kept typing */
      state[which + 'Info'] = info;
      if (info.ok) { setNote(noteId, '✓ ' + info.city + (info.state ? ', ' + info.state : ''), 'ok'); setPinState(input.id, 'ok'); }
      else if (info.notFound) { setNote(noteId, 'We could not find this pincode. Please check it.', 'bad'); setPinState(input.id, 'bad'); }
      else { setNote(noteId, 'Pincode accepted. City will be confirmed with the price.', 'ok'); setPinState(input.id, 'ok'); }
      checkRoute();
    });
    /* move straight on to the delivery pincode once the pickup one is complete */
    if (which === 'from' && document.activeElement === input && state.scope !== 'International' && state.to.length < 6) $('cfTo').focus();
  }
  function swapPins() {
    var a = $('cfFrom').value;
    $('cfFrom').value = $('cfTo').value; $('cfTo').value = a;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    onPinInput('from'); onPinInput('to');
  }
  function infoGood(i) { return i && (i.ok || i.unknown); }
  function checkRoute() {
    var intl = state.scope === 'International';
    var tok = ++routeToken;
    var ready = infoGood(state.fromInfo) && (intl ? !!state.country : infoGood(state.toInfo));
    var route = $('cfRoute');
    if (!ready) { route.hidden = true; refreshStep1(); return; }
    route.hidden = false; route.className = 'cf-route is-wait';
    route.textContent = 'Checking pickup and delivery on this route…';
    fetchRates({ dims: PRESETS.Document, weight: 0.5 }).then(function (data) {
      if (tok !== routeToken) return;
      var n = (data && data.couriers || []).length;
      if (n) {
        state.routeOk = true;
        route.className = 'cf-route is-ok';
        route.innerHTML = '<strong>✓ Good news, we can pick up and deliver on this route.</strong> ' + n + ' courier option' + (n > 1 ? 's' : '') + ' available.';
      } else {
        state.routeOk = false;
        route.className = 'cf-route is-bad';
        route.innerHTML = 'Sorry, no courier is available on this route right now. Try a different pincode, or <a href="https://wa.me/' + WA + '" target="_blank" rel="noopener">WhatsApp us</a>.';
      }
      refreshStep1();
    }).catch(function (err) {
      if (tok !== routeToken) return;
      if (err && err.noService) {
        state.routeOk = false;
        route.className = 'cf-route is-bad';
        route.innerHTML = (intl ? 'Online booking is not available for this country yet.' : 'Sorry, no courier is available on this route right now. Try a different pincode.') + ' Please <a href="https://wa.me/' + WA + '" target="_blank" rel="noopener">WhatsApp us</a> or call +91 99402 99543 and we will help.';
        refreshStep1();
        return;
      }
      state.routeOk = true; /* do not block on a network hiccup; prices are checked again next */
      route.className = 'cf-route is-ok';
      route.textContent = (intl ? 'Country selected.' : 'Pincodes look good.') + ' We will confirm availability with your price.';
      refreshStep1();
    });
  }
  function refreshStep1() {
    var intl = state.scope === 'International';
    var ok = infoGood(state.fromInfo) && (intl ? !!state.country : infoGood(state.toInfo)) && state.routeOk;
    $('cfNext1').disabled = !ok;
    /* route is fine: put the phone keyboard away so Continue is in view */
    if (ok && document.activeElement === $('cfTo') && window.matchMedia && window.matchMedia('(max-width: 700px)').matches) $('cfTo').blur();
    saveDraft();
    renderAside();
  }
  function setScope(scope) {
    state.scope = scope;
    qa('.cf-seg-btn').forEach(function (b) {
      var on = b.getAttribute('data-scope') === scope;
      b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var intl = scope === 'International';
    $('cfToWrap').hidden = intl; $('cfSwap').hidden = intl; $('cfCountryWrap').hidden = !intl;
    state.routeOk = false; $('cfRoute').hidden = true;
    checkRoute();
  }

  /* ---------- step 2: what / size / weight ---------- */
  function pick(group, attr, value) {
    qa(group).forEach(function (b) {
      var on = b.getAttribute(attr) === value;
      b.classList.toggle('is-on', on); b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
  }
  function scrollToEl(el) {
    if (!el || !el.scrollIntoView) return;
    setTimeout(function () { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 60);
  }
  function readDims() {
    var l = num($('cfL').value), w = num($('cfW').value), h = num($('cfH').value);
    if (l >= 1 && w >= 1 && h >= 1 && l <= 300 && w <= 300 && h <= 300) return { l: l, w: w, h: h };
    return null;
  }
  function refreshStep2() {
    var isParcel = state.type === 'Parcel';
    $('cfSizeBlock').hidden = !isParcel;
    $('cfDims').hidden = !(isParcel && state.size === 'bulky');
    $('cfWeightBlock').hidden = !(state.type && (state.type === 'Document' || state.size));
    var more = state.weightChoice === 'more';
    $('cfMore').hidden = !more;
    var okDims = true;
    if (isParcel && state.size === 'bulky') { var d = readDims(); okDims = !!d; state.dims = d; }
    var okWeight = state.weight > 0 && (!more || (state.weight > 10 && state.weight <= 200));
    var ok = !!state.type && (state.type === 'Document' || !!state.size) && okDims && okWeight;
    $('cfNext2').disabled = !ok;
    var msg = $('cfMsg2'); msg.textContent = '';
    if (more && $('cfMoreKg').value && !okWeight) msg.textContent = 'Please enter a weight between 10 and 200 kg.';
    renderAside();
    saveDraft();
  }

  /* ---------- step 3: prices ---------- */
  function parseEtd(etd) {
    if (!etd) return null;
    var t = Date.parse(etd);
    if (isFinite(t)) return t;
    var m = String(etd).match(/(\d+)\s*day/i);
    return m ? Date.now() + Number(m[1]) * 86400000 : null;
  }
  function etdText(etd) {
    var t = parseEtd(etd);
    if (t == null) return etd ? ('Arrives ' + esc(String(etd))) : 'Delivery date shared on booking';
    var d = new Date(t), now = new Date();
    var days = Math.max(1, Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000));
    var nice = d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
    return 'Delivery by <strong>' + esc(nice) + '</strong> <span>· about ' + days + ' day' + (days > 1 ? 's' : '') + '</span>';
  }
  function renderRecap() {
    var kg = chargeableKg();
    var bigger = kg > state.weight + 0.05;
    $('cfRecap').innerHTML =
      '<div><strong>' + esc(fromLabel()) + '</strong><span aria-hidden="true"> → </span><strong>' + esc(destLabel()) + '</strong></div>' +
      '<div>' + esc(sizeLabel()) + ' · ' + esc(fmtKg(state.weight)) + ' kg' +
      (bigger ? ' <em>(priced as about ' + esc(fmtKg(kg)) + ' kg because of its size)</em>' : '') + '</div>' +
      '<button type="button" class="cf-link" id="cfEdit">Change</button>';
    var b = $('cfEdit'); if (b) b.addEventListener('click', function () { setStep(2, true); });
  }
  var priceToken = 0, sortBy = 'price', showAll = false;
  function loadPrices() {
    var box = $('cfOffers'), tok = ++priceToken;
    /* coming back to this step keeps the courier the customer had already chosen */
    if (state.selected) state.keepId = state.selected.id;
    state.selected = null; state.couriers = []; showAll = false;
    $('cfSort').hidden = true; $('cfMoreOffers').hidden = true;
    $('cfNext3').disabled = true; $('cfNext3').textContent = 'Book now';
    $('cfMsg3').textContent = '';
    renderRecap();
    box.innerHTML = '<p class="cf-scan" role="status">Asking every courier for a live price…</p><div class="cf-skel"></div><div class="cf-skel"></div><div class="cf-skel"></div>';
    fetchRates({ dims: currentDims(), weight: state.weight }).then(function (data) {
      if (tok !== priceToken) return;
      var list = ((data && data.couriers) || []).filter(function (c) { return isFinite(Number(c.price)); });
      state.couriers = list;
      renderOffers(list);
    }).catch(function (err) {
      if (tok !== priceToken) return;
      box.innerHTML = '';
      if (err && err.noService) {
        $('cfMsg3').textContent = 'No couriers are available for this size and weight. Try a smaller size or lower weight, or call +91 99402 99543.';
        return;
      }
      $('cfMsg3').innerHTML = 'Live prices are briefly unavailable. <button type="button" class="cf-link" id="cfRetry">Try again</button> or <a href="https://wa.me/' + WA + '" target="_blank" rel="noopener">WhatsApp us</a>.';
      var r = $('cfRetry'); if (r) r.addEventListener('click', loadPrices);
    });
  }
  function renderOffers(list) {
    var box = $('cfOffers');
    box.innerHTML = '';
    if (!list.length) { $('cfMsg3').textContent = 'No couriers are available for these details just now. Try a different size or weight.'; return; }
    var sorted = list.slice().sort(function (a, b) { return Number(a.price) - Number(b.price); });
    var cheapest = sorted[0], fastest = sorted[0], ft = parseEtd(sorted[0].etd);
    sorted.forEach(function (c) { var t = parseEtd(c.etd); if (t != null && (ft == null || t < ft)) { ft = t; fastest = c; } });
    if (sorted.length < 2) { cheapest = fastest = null; }
    var keep = sorted.filter(function (c) { return state.keepId != null && String(c.id) === String(state.keepId); })[0];
    /* preselect the cheapest (or the earlier choice) so the customer can just tap Book now */
    var chosen = state.selected || keep || sorted[0];
    if (sortBy === 'time') {
      sorted = sorted.slice().sort(function (a, b) {
        var x = parseEtd(a.etd), y = parseEtd(b.etd);
        return (x == null ? Infinity : x) === (y == null ? Infinity : y) ? Number(a.price) - Number(b.price) : (x == null ? Infinity : x) - (y == null ? Infinity : y);
      });
    }
    /* the line on each card: longer means it arrives sooner, compared with the others */
    var times = sorted.map(function (c) { return parseEtd(c.etd); }).filter(function (x) { return x != null; });
    var tMin = Math.min.apply(null, times), tMax = Math.max.apply(null, times);
    function speed(c) { var t = parseEtd(c.etd); return t == null ? 0 : tMax === tMin ? 100 : Math.round(100 - 70 * (t - tMin) / (tMax - tMin)); }
    /* first few only: the cheapest, the fastest and the chosen courier are never hidden */
    var hiddenCount = 0, room = sorted.length > 5 && !showAll ? 4 : sorted.length;
    sorted.forEach(function (c, i) {
      var isCheap = cheapest && c === cheapest, isFast = fastest && c === fastest;
      if (i >= room && !isCheap && !isFast && c !== chosen) { hiddenCount++; return; }
      var el = document.createElement('button');
      el.type = 'button'; el.setAttribute('role', 'radio'); el.setAttribute('aria-checked', 'false');
      el.className = 'cf-offer' + (isCheap ? ' is-cheap' : '') + (isFast ? ' is-fast' : '');
      el.innerHTML =
        ((isCheap || isFast) ? '<span class="cf-tags">' + (isCheap ? '<b class="cf-tag cf-tag--cheap">Cheapest</b>' : '') + (isFast ? '<b class="cf-tag cf-tag--fast">Fastest</b>' : '') + '</span>' : '') +
        '<span class="cf-offer-main"><strong>' + esc(c.name || 'Courier') + '</strong><em>' + etdText(c.etd) + '</em></span>' +
        '<span class="cf-offer-price">' + rupees(c.price) + '</span>' +
        '<span class="cf-speed" aria-hidden="true"><i style="width:' + speed(c) + '%"></i></span>' +
        '<span class="cf-radio" aria-hidden="true"></span>';
      el.style.setProperty('--i', box.children.length);
      el.addEventListener('click', function () { selectOffer(c, el); });
      box.appendChild(el);
      if (c === chosen) selectOffer(c, el);
    });
    $('cfSort').hidden = sorted.length < 3;
    var more = $('cfMoreOffers');
    more.hidden = !hiddenCount;
    more.textContent = 'Show ' + hiddenCount + ' more courier' + (hiddenCount === 1 ? '' : 's');
  }
  function setSort(by) {
    sortBy = by;
    qa('#cfSort button').forEach(function (b) { var on = b.getAttribute('data-sort') === by; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    if (state.couriers.length) renderOffers(state.couriers);
  }
  function selectOffer(c, el) {
    state.selected = c;
    qa('.cf-offer').forEach(function (b) { var on = b === el; b.classList.toggle('is-on', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); });
    $('cfNext3').disabled = false;
    $('cfNext3').textContent = 'Book now · ' + rupees(c.price);
    state.keepId = c.id;
    renderAside();
    saveDraft();
  }

  /* ---------- aside (laptop) ---------- */
  /* tells the layer display beside the steps what to show */
  function announce() {
    var intl = state.scope === 'International';
    try {
      document.dispatchEvent(new CustomEvent('cf:state', { detail: {
        step: state.step, from: state.from.length === 6 ? fromLabel() : '', to: (intl ? state.country : state.to.length === 6) ? destLabel() : '', routeOk: state.routeOk,
        size: sizeLabel(), weight: state.weight ? fmtKg(state.weight) + ' kg' : '',
        courier: state.selected && state.step >= 3 ? state.selected.name : '', price: state.selected && state.step >= 3 ? rupees(state.selected.price) : ''
      } }));
    } catch (e) {}
  }
  function showLabel(d) { if (window.SVLabel) { try { SVLabel.show(d); } catch (e) {} } }
  function renderAside() {
    announce();
    var aside = $('cfAside'); if (!aside) return;
    var rows = [];
    if (state.fromInfo || state.from.length === 6) rows.push(['From', fromLabel()]);
    if (state.scope === 'International' ? state.country : (state.to.length === 6)) rows.push(['To', destLabel()]);
    if (state.type) rows.push(['Sending', sizeLabel()]);
    if (state.weight) rows.push(['Weight', fmtKg(state.weight) + ' kg']);
    if (state.selected && state.step >= 3) rows.push(['Courier', state.selected.name]);
    $('cfAsideList').innerHTML = rows.map(function (r) { return '<div><dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd></div>'; }).join('');
    var tot = $('cfAsideTotal');
    if (state.selected && state.step >= 3) { tot.hidden = false; tot.innerHTML = 'Total <strong>' + rupees(state.selected.price) + '</strong>'; } else tot.hidden = true;
    aside.hidden = !rows.length || state.step >= 6;
  }

  /* ---------- steps ---------- */

  /* ---------- Sarathi helper tips (existing chat button stays) ---------- */
  var PICKUP_CHARGE_NOTE = 'If the actual package size or weight differs from what you selected, the charges will be revised accordingly at the time of pickup.';
  var SARATHI_TIPS = {
    1: "Namaste, I'm Sarathi. Enter the pickup and delivery pincodes — I'll check the route for you.",
    2: "Not sure of the size? Pick the closest. We check at pickup.",
    3: "Cheapest and fastest are marked. Tap Book now when you're ready.",
    4: "Just the names and addresses now. City and state are already filled in.",
    5: "Please read the note above Pay. Charges are revised at pickup if the size or weight is different.",
    request: "We have your request. We'll confirm it by email shortly.",
    booked: "All set. You can track your parcel from here, or from the email we'll send.",
    paid_in_progress: "Payment received. I'm watching the booking for you — please don't pay again.",
    failed: "Your payment is safe. You can ask for a refund, or wait while we keep trying.",
    refund_requested: "Refund requested. We'll confirm by email once it is on its way back.",
    awaiting_payment: "If you just paid, give it a moment — this page will update on its own."
  };
  var sarathiHidden = false;
  function sarathiTipFor(step, stage) {
    if (step === 6) return SARATHI_TIPS[stage] || SARATHI_TIPS.paid_in_progress;
    return SARATHI_TIPS[step] || '';
  }
  function showSarathiTip(step, stage) {
    var wrap = $('cfSarathi'), tip = $('cfSarathiTip');
    if (!wrap || !tip) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches === false) {
      wrap.style.animation = 'none';
      void wrap.offsetWidth;
      wrap.style.animation = '';
    }
    var text = sarathiTipFor(step, stage);
    if (!text || sarathiHidden) { wrap.hidden = !text || sarathiHidden; if (text) tip.textContent = text; return; }
    tip.textContent = text;
    /* On phones the tip bubble sits over the Continue / Book now buttons, so tips stay inside
       the Sarathi chat there instead of popping up. The chat button is always available. */
    if (window.matchMedia && window.matchMedia('(max-width: 700px)').matches) { wrap.hidden = true; return; }
    wrap.hidden = false;
  }
  function syncSarathiTipWithChat() {
    var root = document.getElementById('sarathi');
    var wrap = $('cfSarathi');
    if (!wrap) return;
    if (sarathiHidden) { wrap.hidden = true; return; }
    var open = !!(root && root.classList.contains('open'));
    var text = ($('cfSarathiTip') && $('cfSarathiTip').textContent) || '';
    wrap.hidden = open || !text;
  }
  function bindSarathiTipSync() {
    var root = document.getElementById('sarathi');
    if (!root || root.__cfTipBound) return;
    root.__cfTipBound = true;
    try {
      new MutationObserver(syncSarathiTipWithChat).observe(root, { attributes: true, attributeFilter: ['class'] });
    } catch (e) {}
  }
  function openSarathiChat() {
    bindSarathiTipSync();
    var wrap = $('cfSarathi');
    if (wrap) wrap.hidden = true;
    setTimeout(function () {
      var fab = $('sarathiFab');
      if (fab) fab.click();
      syncSarathiTipWithChat();
    }, 0);
  }

  function setStep(n, fromUser, noHistory) {
    n = Math.max(1, Math.min(6, n));
    state.step = n;
    if (n > state.maxReached) state.maxReached = n;
    qa('[data-cf-step]').forEach(function (p) { p.hidden = Number(p.getAttribute('data-cf-step')) !== n; });
    qa('#cfBar li').forEach(function (li, i) { li.classList.toggle('is-on', (i < n && n <= 5) || n === 6); });
    $('cfStepName').innerHTML = n === 6 ? '<strong>Booked</strong>' : '<strong>Step ' + n + ' of 5</strong> · ' + esc(STEP_NAMES[n - 1]);
    $('cfBack').hidden = n === 1 || n === 6;
    $('book').classList.toggle('is-compact', n > 1);
    saveDraft();
    if (n === 3) loadPrices();
    renderAside();
    showSarathiTip(n);
    if (!noHistory) { try { history.pushState({ cf: n }, '', location.pathname + location.search + '#book'); } catch (e) {} }
    if (fromUser !== false) toTop();
  }
  function toTop() {
    var y = $('book').getBoundingClientRect().top + window.pageYOffset - 8;
    if (Math.abs(y - window.pageYOffset) > 4) window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
  }
  function back() { if (state.step > 1 && state.step < 6) setStep(state.step - 1, true); }

  /* ---------- step 4: details ---------- */
  function field(name) { return document.querySelector('#cfDetails [name="' + name + '"]'); }
  function setField(name, v, force) {
    var el = field(name);
    if (el && v != null && String(v) !== '' && (force || !el.value)) el.value = v;
  }
  /* City and state always follow the pincode: a changed pincode replaces the old city and state. */
  var filledFor = { sender: '', receiver: '' };
  function fillPlace(who, key, info) {
    var changed = filledFor[who] && filledFor[who] !== key;
    ['city', 'state'].forEach(function (k) {
      var el = field(who + '_' + k);
      if (changed) { el.value = (info && info[k]) || ''; clearErr(el); } else setField(who + '_' + k, info && info[k]);
    });
    if (changed && who === 'receiver' && field('receiver_pin')) field('receiver_pin').value = '';
    filledFor[who] = key;
  }
  function enterDetails() {
    var intl = state.scope === 'International';
    fillPlace('sender', state.from, state.fromInfo);
    fillPlace('receiver', intl ? state.country : state.to, intl ? null : state.toInfo);
    $('cfRecvPinWrap').hidden = !intl;
    $('cfSenderArea').textContent = '· pickup at ' + fromLabel();
    $('cfReceiverArea').textContent = '· delivery to ' + destLabel();
    $('cfDetailsLead').textContent = 'Your ' + (state.selected ? state.selected.name : 'courier') + ' booking is ' + rupees(state.selected && state.selected.price) + '. Fill this in and pay.';
    setStep(4, true);
  }
  function clearErr(el) {
    el.classList.remove('invalid'); el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby');
    var e = $('cfErr_' + (el.name || el.id)); if (e) e.parentNode.removeChild(e);
  }
  function setErr(el, text) {
    clearErr(el);
    var e = document.createElement('span');
    e.className = 'cf-err'; e.id = 'cfErr_' + (el.name || el.id); e.textContent = text;
    el.classList.add('invalid'); el.setAttribute('aria-invalid', 'true'); el.setAttribute('aria-describedby', e.id);
    if (el.type === 'checkbox') el.parentNode.insertAdjacentElement('afterend', e); else el.insertAdjacentElement('afterend', e);
  }
  /* +91 98400 12345, 098400 12345 and 9840012345 all become 9840012345 */
  function indianMobile(v) {
    var d = String(v || '').replace(/\D/g, '').replace(/^0+/, '');
    if (d.length === 12 && d.indexOf('91') === 0) d = d.slice(2);
    return /^[6-9]\d{9}$/.test(d) ? d : '';
  }
  var ERR = {
    sender_name: 'Please enter your name.', phone: 'Please enter a 10-digit mobile number.', email: 'Please enter your email. Your shipping label is sent there.',
    pickup_address: 'Please enter the house number and street.', sender_city: 'Please enter the city.', sender_state: 'Please enter the state.',
    receiver_name: "Please enter the receiver's name.", receiver_phone: "Please enter the receiver's mobile number.", receiver_pin: 'Please enter the postal or ZIP code.',
    receiver_address: 'Please enter the house number and street.', receiver_city: 'Please enter the city.', receiver_state: 'Please enter the state.',
    contents: 'Please tell us what is inside.', declared_value: 'Please enter a value in rupees.'
  };
  function fieldError(n) {
    var intl = state.scope === 'International', v = g(n), mail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (n === 'receiver_email') return v && !mail.test(v) ? 'Please check this email address.' : '';
    if (!v) return ERR[n];
    if (n === 'email' && !mail.test(v)) return 'Please check this email address.';
    if (n === 'phone' && !indianMobile(v)) return 'Please enter a 10-digit Indian mobile number.';
    if (n === 'receiver_phone') {
      if (!intl && !indianMobile(v)) return 'Please enter a 10-digit Indian mobile number.';
      if (intl && !/^[+\d][\d\s()-]{6,}$/.test(v)) return 'Please check this number.';
    }
    if (/_address$/.test(n) && v.length < 10) return 'Please add the house number, street and area so the courier can find it.';
    if (n === 'declared_value' && !(Number(v) >= 1)) return ERR[n];
    return '';
  }
  function markInvalid(names) {
    var first = null;
    qa('#cfDetails input, #cfDetails textarea').forEach(function (el) {
      if (names.indexOf(el.name) < 0) { if (el.name) clearErr(el); return; }
      var e = fieldError(el.name);
      if (e) { setErr(el, e); if (!first) first = el; } else clearErr(el);
    });
    return first;
  }
  function checkOnLeave(el) { if (el.name && String(el.value || '').trim()) { var e = fieldError(el.name); if (e) setErr(el, e); } }
  function g(n) { var el = field(n); return el ? String(el.value || '').trim() : ''; }
  function detailsPayload() {
    var intl = state.scope === 'International';
    var d = currentDims() || PRESETS.Document;
    return {
      agree_terms: !!$('cfAgree').checked,
      label_consent: !!$('cfLabelAgree').checked,
      courier_id: state.selected && state.selected.id,
      courier_name: state.selected && state.selected.name,
      weight: Number(state.weight),
      length: d.l, width: d.w, height: d.h,
      declared_value: Number(g('declared_value')),
      contents: g('contents'),
      parcel_type: state.type,
      country: intl ? state.country : 'IN',
      sender: { name: g('sender_name'), phone: indianMobile(g('phone')) || g('phone'), email: g('email'), address: g('pickup_address'), city: g('sender_city'), state: g('sender_state'), pin: state.from, country: 'India' },
      receiver: { name: g('receiver_name'), phone: (!intl && indianMobile(g('receiver_phone'))) || g('receiver_phone'), email: g('receiver_email'), address: g('receiver_address'), city: g('receiver_city'), state: g('receiver_state'), pin: intl ? g('receiver_pin') : state.to, country: intl ? (COUNTRY_NAMES[state.country] || state.country) : 'India' }
    };
  }
  function goReview(e) {
    if (e) e.preventDefault();
    var intl = state.scope === 'International';
    var needed = ['sender_name', 'phone', 'email', 'pickup_address', 'sender_city', 'sender_state', 'receiver_name', 'receiver_phone', 'receiver_address', 'receiver_city', 'receiver_state', 'contents', 'declared_value', 'receiver_email'];
    if (intl) needed.push('receiver_pin');
    var first = markInvalid(needed);
    var msg = $('cfMsg4');
    var boxes = [['cfAgree', 'Please tick this box to accept the Terms & Conditions.'], ['cfLabelAgree', 'Please tick this box so we know you will print the label.']];
    boxes.forEach(function (b) {
      var el = $(b[0]);
      if (!el.checked) { setErr(el, b[1]); if (!first) first = el; } else clearErr(el);
    });
    if (first) { msg.textContent = 'Please check the boxes marked in red.'; first.focus({ preventScroll: true }); first.scrollIntoView({ block: 'center' }); return; }
    rememberSender();
    msg.textContent = 'Confirming your price…';
    var btn = $('cfNext4'); btn.disabled = true;
    /* Re-check the price with the real declared value, so what they see is what the server charges. */
    fetchRates({ dims: currentDims() || PRESETS.Document, weight: state.weight, declared: Number(g('declared_value')) || 0 }).then(function (data) {
      var list = (data && data.couriers) || [];
      var match = list.filter(function (c) { return String(c.id) === String(state.selected.id); })[0];
      if (!match) throw Object.assign(new Error('gone'), { gone: true });
      var changed = Number(match.price) !== Number(state.selected.price);
      state.selected = match;
      msg.textContent = '';
      renderReview(changed);
    }).catch(function (err) {
      msg.textContent = err && err.gone
        ? 'That courier is no longer available for these details. Please choose again.'
        : 'We could not confirm the price just now. Please try again in a moment.';
      if (err && err.gone) setTimeout(function () { setStep(3, true); }, 1200);
    }).then(function () { btn.disabled = false; });
  }
  function edit(step, name, what) {
    return '<button type="button" class="cf-link cf-edit" data-step="' + step + '" data-field="' + name + '" aria-label="Edit ' + what + '">Edit</button>';
  }
  function renderReview(priceChanged) {
    var p = detailsPayload();
    $('cfReview').innerHTML =
      '<div class="cf-rv cf-rv--main">' + edit(3, '', 'courier') + '<h4>Your courier</h4><p><strong>' + esc(state.selected.name) + '</strong></p>' +
      '<p>' + esc(fromLabel()) + ' → ' + esc(destLabel()) + ' · ' + esc(sizeLabel()) + ' · ' + esc(fmtKg(p.weight)) + ' kg</p>' +
      (state.selected.etd ? '<p>' + etdText(state.selected.etd) + '</p>' : '') +
      '<p class="cf-rv-price">' + rupees(state.selected.price) + '</p>' +
      (priceChanged ? '<p class="cf-rv-flag">Price updated to match your details.</p>' : '') + '</div>' +
      '<div class="cf-rv">' + edit(4, 'sender_name', 'pickup details') + '<h4>Pickup</h4><p>' + esc(p.sender.name) + '</p><p>' + esc(p.sender.phone) + '</p><p>' + esc(p.sender.address) + ', ' + esc(p.sender.city) + ', ' + esc(p.sender.state) + ' ' + esc(p.sender.pin) + '</p></div>' +
      '<div class="cf-rv">' + edit(4, 'receiver_name', 'delivery details') + '<h4>Delivery</h4><p>' + esc(p.receiver.name) + '</p><p>' + esc(p.receiver.phone) + '</p><p>' + esc(p.receiver.address) + ', ' + esc(p.receiver.city) + ', ' + esc(p.receiver.state) + ' ' + esc(p.receiver.pin) + '</p></div>' +
      '<div class="cf-rv cf-rv--main">' + edit(4, 'contents', 'parcel details') + '<h4>Inside the parcel</h4><p>' + esc(p.contents) + ' · value ' + rupees(p.declared_value) + '</p></div>';
    qa('#cfReview .cf-edit').forEach(function (b) {
      b.addEventListener('click', function () {
        var f = b.getAttribute('data-field');
        setStep(Number(b.getAttribute('data-step')), false);
        var el = f && field(f);
        if (el) { el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'center' }); } else toTop();
      });
    });
    var deskOn = !!(window.SVDesk && window.SVDesk.isActive());
    var mount = $('cxPayMount');
    if (mount) {
      if (deskOn) {
        mount.innerHTML = '<div style="border:1px solid #c9a24d;background:#fff8eb;color:#5a1422;border-radius:10px;padding:12px 14px;margin:10px 0;font-size:14px"><strong>Admin Wallet Mode (No Razorpay):</strong> Customer invoice shows full website price <strong>' + rupees(state.selected.price) + '</strong>. Supplier cost will be deducted directly from the Shiprocket wallet.</div>';
      } else if (window.SVPay) {
        SVPay.mount(mount, {
          service: 'Courier', business: 'enterprises',
          customer: { name: p.sender.name, phone: p.sender.phone, email: p.sender.email },
          lines: [{ desc: 'Courier – ' + state.selected.name, qty: 1, rate: state.selected.price, gst: 0 }],
          preview: !state.config.pay_enabled,
          noButton: true, badgeBase: 'assets/pay-badges', termsHref: 'terms.html#sec-15'
        });
      }
    }
    var note = $('cxPreviewNote'); if (note) note.hidden = deskOn || !!state.config.pay_enabled;
    $('cxSendBooking').textContent = deskOn ? ('Book from Shiprocket Wallet (No Razorpay) · ' + rupees(state.selected.price)) : (state.config.pay_enabled ? 'Pay securely · ' + rupees(state.selected.price) : 'Send booking request');
    state.maxReached = Math.max(state.maxReached, 5);
    setStep(5, true);
  }

  /* ---------- nothing typed is lost ----------
     Draft: this tab only (sessionStorage), so a refresh or a dropped connection does not mean starting again.
     Sender: kept on this device only when the customer ticks "Remember my details". */
  var DRAFT_KEY = 'sv_cx_draft', SENDER_KEY = 'sv_cx_sender';
  var SENDER_FIELDS = ['sender_name', 'phone', 'email', 'pickup_address', 'sender_city', 'sender_state'];
  var draftReady = false;
  function saveDraft() {
    if (!draftReady || state.step >= 6) return;
    var f = {};
    qa('#cfDetails input, #cfDetails textarea').forEach(function (el) { if (el.name && el.value) f[el.name] = el.value; });
    var s = {};
    ['step', 'scope', 'from', 'to', 'country', 'type', 'size', 'weightChoice', 'keepId'].forEach(function (k) { s[k] = state[k]; });
    s.dims = ['cfL', 'cfW', 'cfH', 'cfMoreKg'].map(function (id) { return $(id).value; });
    try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ ts: Date.now(), s: s, f: f, filled: filledFor })); } catch (e) {}
  }
  function clearDraft() { try { sessionStorage.removeItem(DRAFT_KEY); } catch (e) {} }
  function restoreDraft() {
    var d = null;
    try { d = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || 'null'); } catch (e) {}
    if (!d || !d.s || Date.now() - d.ts > 6 * 3600e3 || !(d.s.from || d.s.to)) return false;
    var s = d.s;
    Object.keys(d.f || {}).forEach(function (n) { setField(n, d.f[n], true); });
    if (d.filled) filledFor = d.filled;
    state.keepId = s.keepId; state.country = s.country || ''; $('cfCountry').value = state.country;
    if (s.scope === 'International') setScope('International');
    $('cfFrom').value = s.from || ''; $('cfTo').value = s.to || '';
    if (s.from) onPinInput('from');
    if (s.to) onPinInput('to');
    (s.dims || []).forEach(function (v, i) { $(['cfL', 'cfW', 'cfH', 'cfMoreKg'][i]).value = v; });
    state.type = s.type || ''; state.size = s.size || ''; state.weightChoice = s.weightChoice || '';
    state.weight = num(state.weightChoice === 'more' ? $('cfMoreKg').value : state.weightChoice);
    pick('.cf-type-btn', 'data-type', state.type); pick('.cf-size', 'data-size', state.size); pick('.cf-chip', 'data-w', state.weightChoice);
    refreshStep2();
    /* later steps need a fresh live price, so go back to the prices with the same courier chosen */
    var target = Math.min(s.step || 1, 3);
    if (target === 3 && $('cfNext2').disabled) target = 2;
    if (target > 1) {
      var full = s.scope === 'International' ? /^\d{6}$/.test(s.from) && s.country : /^\d{6}$/.test(s.from) && /^\d{6}$/.test(s.to);
      if (full) Promise.all([lookupPin(s.from), s.scope === 'International' ? null : lookupPin(s.to)]).then(function () {
        if (state.step === 1) { state.maxReached = target; setStep(target, false); }
      });
    }
    return true;
  }
  function senderValues() { var o = {}; SENDER_FIELDS.forEach(function (n) { o[n] = g(n); }); o.pin = state.from; return o; }
  function rememberSender() {
    try {
      if ($('cfRemember').checked) localStorage.setItem(SENDER_KEY, JSON.stringify(senderValues()));
      else localStorage.removeItem(SENDER_KEY);
    } catch (e) {}
  }
  function useSender(o, withPin) {
    SENDER_FIELDS.forEach(function (n) { setField(n, o[n]); });
    filledFor.sender = o.pin || '';
    if (withPin && /^\d{6}$/.test(o.pin || '') && !$('cfFrom').value) { $('cfFrom').value = o.pin; onPinInput('from'); }
  }
  function loadSender() {
    var o = null;
    try { o = JSON.parse(localStorage.getItem(SENDER_KEY) || 'null'); } catch (e) {}
    if (!o) return;
    $('cfRemember').checked = true;
    useSender(o, true);
  }

  /* ---------- confirmation (preview/test mode) ---------- */
  function renderNext(stage) {
    var box = $('cfNextSteps');
    box.hidden = !(stage === 'booked' || stage === 'request' || stage === 'paid_in_progress');
    $('cfNextFirst').textContent = stage === 'booked' ? 'Open your email and find the barcode shipping label.' : 'We confirm your booking by email and send your barcode shipping label.';
  }
  function copyRef() {
    var ref = ($('cxDoneRef').querySelector('span') || {}).textContent || '', b = $('cfCopy');
    function done(ok) { b.textContent = ok ? 'Copied ✓' : 'Press and hold the reference to copy'; setTimeout(function () { b.textContent = 'Copy reference'; }, 2500); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(ref).then(function () { done(true); }, function () { done(false); });
    else done(false);
  }
  function waLink(ref) {
    var p = detailsPayload();
    var lines = [
      'Hello, I would like to book a courier with SarvadharaSai Enterprises.',
      ref ? ('Reference: ' + ref) : '',
      'From ' + fromLabel() + ' to ' + destLabel(),
      'Courier: ' + ((state.selected && state.selected.name) || '') + ' · ' + rupees(state.selected && state.selected.price),
      'Weight: ' + p.weight + ' kg',
      'Sender: ' + (p.sender.name || '') + ', ' + (p.sender.phone || ''),
      'Receiver: ' + (p.receiver.name || '') + ', ' + (p.receiver.phone || '')
    ].filter(Boolean);
    return 'https://wa.me/' + WA + '?text=' + encodeURIComponent(lines.join('\n'));
  }
  function showDone(booking) {
    var title = $('cxDoneTitle'), body = $('cxDoneBody'), refEl = $('cxDoneRef'), trackA = $('cxDoneTrack'), waA = $('cxDoneWa');
    $('cfDoneIcon').className = 'cf-done-icon'; $('cfDoneIcon').textContent = '✓';
    $('cfRefund').hidden = true; $('cfRefundBox').hidden = true; $('cfAgain').hidden = false;
    if (title) title.textContent = booking && booking.awb ? 'Successfully booked' : 'We have your request';
    if (refEl) {
      refEl.hidden = !(booking && booking.ref);
      if (booking && booking.ref) refEl.innerHTML = 'Your reference: <span>' + esc(booking.ref) + '</span>';
    }
    if (body) body.textContent = booking && booking.awb
      ? 'Thank you. You can follow your parcel with the tracking link below. A copy is also on its way to your email.'
      : 'Thank you. We will confirm your booking by email shortly.';
    if (trackA) {
      trackA.hidden = false;
      trackA.href = booking && (booking.track_url || booking.awb) ? (booking.track_url || ('track.html?awb=' + encodeURIComponent(booking.awb))) : 'track.html';
    }
    if (waA) { waA.hidden = false; waA.href = waLink(booking && booking.ref); }
    $('cfCopy').hidden = !(booking && booking.ref);
    renderNext(booking && booking.awb ? 'booked' : 'request');
    if (window.SVLabel) SVLabel.save({ ref: booking && booking.ref, p: detailsPayload() });
    showLabel(Object.assign({}, booking, { stage: booking && booking.awb ? 'booked' : 'request' }));
    clearDraft();
    state.maxReached = 6;
    setStep(6, true);
    /* no payment was taken on this path, so never say "Payment received" here */
    var got = booking && booking.awb ? 'booked' : 'request';
    showSarathiTip(6, got);
    if (got === 'request') $('cfStepName').innerHTML = '<strong>Request received</strong>';
  }

  /* ---------- after payment: a clear status for the customer ---------- */
  var PENDING_KEY = 'sv_cx_pending';
  var poll = { timer: null, ref: '', started: 0, lastRetry: 0, popped: false, contact: '' };
  function savePending(o) { try { localStorage.setItem(PENDING_KEY, JSON.stringify(o)); } catch (e) {} }
  function loadPending() { try { var o = JSON.parse(localStorage.getItem(PENDING_KEY) || 'null'); return o && o.ref && (Date.now() - o.ts < 48 * 3600e3) ? o : null; } catch (e) { return null; } }
  function clearPending() { try { localStorage.removeItem(PENDING_KEY); } catch (e) {} }
  function stopPoll() { if (poll.timer) { clearTimeout(poll.timer); poll.timer = null; } }

  function paidFlow(paid, p) {
    var contact = p.sender.email || p.sender.phone;
    clearDraft();
    if (window.SVLabel) SVLabel.save({ ref: paid.ref, p: p });
    savePending({ ref: paid.ref, contact: contact, ts: Date.now() });
    poll.contact = contact; poll.popped = false;
    renderStage({ ref: paid.ref, stage: 'paid_in_progress', selling_price: paid.amount || (state.selected && state.selected.price) });
    /* confirm the payment with our server (the Razorpay webhook does the same, so a failure here is not a problem) */
    fetch(ADMIN_API + '/pay/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(paid.resp) })
      .catch(function () {}).then(function () { startPoll(paid.ref); });
  }
  function startPoll(ref) {
    stopPoll();
    poll.ref = ref; poll.started = Date.now(); poll.lastRetry = 0;
    tickPoll();
  }
  function tickPoll() {
    var ref = poll.ref; if (!ref) return;
    var now = Date.now();
    var nudge = now - poll.lastRetry > 30000;
    if (nudge) poll.lastRetry = now;
    /* the retry call asks our server to try the courier booking again if it is still pending (safe and throttled) */
    var req = nudge
      ? fetch(ADMIN_API + '/courier/retry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: ref }) })
      : fetch(ADMIN_API + '/courier/status?ref=' + encodeURIComponent(ref));
    req.then(function (r) { return r.json(); }).then(function (d) {
      if (d && d.ok) {
        renderStage(d);
        if (d.stage === 'booked' || d.stage === 'refund_requested') { stopPoll(); poll.ref = ''; }
      }
    }).catch(function () {}).then(function () {
      if (poll.ref !== ref) return;
      var age = Date.now() - poll.started;
      if (age < 10 * 60000) poll.timer = setTimeout(tickPoll, age < 60000 ? 4000 : 8000);
    });
  }
  function renderStage(d) {
    var title = $('cxDoneTitle'), body = $('cxDoneBody'), refEl = $('cxDoneRef'), icon = $('cfDoneIcon'), msg = $('cfDoneMsg');
    var trackA = $('cxDoneTrack'), waA = $('cxDoneWa'), refund = $('cfRefund'), box = $('cfRefundBox');
    var amt = d.selling_price ? ' of ' + rupees(d.selling_price) : '';
    icon.className = 'cf-done-icon'; msg.textContent = '';
    refund.hidden = true; box.hidden = true; trackA.hidden = true;
    $('cfCopy').hidden = !d.ref; renderNext(d.stage); showLabel(d);
    if (d.ref) { refEl.hidden = false; refEl.innerHTML = 'Your reference: <span>' + esc(d.ref) + '</span>'; }
    if (d.stage === 'booked') {
      icon.textContent = '✓';
      title.textContent = 'Successfully booked';
      body.textContent = 'Thank you. You can follow your parcel with the tracking link below. A copy is also on its way to your email.';
      trackA.hidden = false;
      trackA.href = d.track_url || (d.awb ? 'track.html?awb=' + encodeURIComponent(d.awb) : 'track.html');
      clearPending();
      if (!poll.popped) { poll.popped = true; if (window.SVConfirm) SVConfirm.courier(d); }
    } else if (d.stage === 'failed') {
      icon.textContent = '!'; icon.className = 'cf-done-icon is-bad';
      title.textContent = 'Booking failed';
      body.textContent = 'Sorry, we could not book your courier yet. Your payment' + amt + ' is safe and nothing is lost. You can get a full refund now. We will also keep trying, and email you the tracking link if it goes through.';
      refund.hidden = false;
      if (!poll.contact) box.hidden = false;
    } else if (d.stage === 'refund_requested') {
      icon.textContent = '✓';
      title.textContent = 'Refund requested';
      body.textContent = 'We have your refund request. The money goes back to your original payment method, and we will confirm by email. Banks usually take 5 to 7 working days.';
      clearPending();
    } else if (d.stage === 'awaiting_payment') {
      icon.textContent = '…'; icon.className = 'cf-done-icon is-wait';
      title.textContent = 'Waiting for your payment';
      body.textContent = 'We have not received a payment for this booking yet. If you paid just now, please wait a minute and this page will update.';
    } else {
      /* paid_in_progress and anything unknown after payment */
      icon.textContent = '…'; icon.className = 'cf-done-icon is-wait';
      title.textContent = 'Paid, booking in progress';
      body.textContent = 'Your payment' + amt + ' is received. We are booking your courier now. Please do not pay again. You can close this page: we will email your tracking link as soon as it is booked.';
    }
    if (waA) { waA.hidden = false; waA.href = 'https://wa.me/' + WA + '?text=' + encodeURIComponent('Hello, my courier booking ' + (d.ref || '') + ' needs help.'); }
    state.maxReached = 6;
    setStep(6, state.step !== 6, true);
    showSarathiTip(6, d.stage);
    var lab = { paid_in_progress: 'Payment received', failed: 'Booking failed', refund_requested: 'Refund requested', awaiting_payment: 'Waiting for payment', booked: 'Booked' };
    $('cfStepName').innerHTML = '<strong>' + esc(lab[d.stage] || 'Payment received') + '</strong>';
    $('cfAgain').hidden = !(d.stage === 'booked' || d.stage === 'refund_requested');
  }
  function requestRefund() {
    var ref = poll.ref || (loadPending() || {}).ref || ($('cxDoneRef').textContent || '').replace(/^.*:\s*/, '').trim();
    var contact = poll.contact || ($('cfRefundContact').value || '').trim();
    var msg = $('cfDoneMsg'), btn = $('cfRefund');
    if (!ref) { msg.textContent = 'We could not find your booking reference. Please WhatsApp us.'; return; }
    if (!contact) { msg.textContent = 'Please enter the email or mobile number you used for this booking.'; $('cfRefundContact').focus(); return; }
    btn.disabled = true; msg.textContent = 'Sending your refund request…';
    fetch(ADMIN_API + '/courier/refund-request', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: ref, contact: contact }) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (x) {
        if (x.ok && x.d.ok) { stopPoll(); poll.ref = ''; renderStage(x.d); }
        else if (x.d && x.d.error === 'contact_mismatch') msg.textContent = 'That email or mobile does not match this booking. Please check and try again.';
        else if (x.d && x.d.error === 'already_booked') { msg.textContent = 'Good news: this parcel just got booked.'; startPoll(ref); }
        else msg.textContent = 'We could not send the request. Please WhatsApp us and we will refund you.';
      }).catch(function () { msg.textContent = 'We could not send the request. Please WhatsApp us and we will refund you.'; })
      .then(function () { btn.disabled = false; });
  }
  function resumeIfPending() {
    var q = new URLSearchParams(location.search);
    var ref = q.get('ref'), pend = loadPending();
    if (!ref && pend) ref = pend.ref;
    if (!ref) return false;
    poll.contact = pend && pend.ref === ref ? pend.contact : '';
    poll.popped = false;
    renderStage({ ref: ref, stage: 'paid_in_progress' });
    startPoll(ref);
    return true;
  }

  /* ---------- payment + booking ---------- */
  function submitBooking(e) {
    if (e) e.preventDefault();
    var p = detailsPayload();
    if (!state.selected) { setStep(3, true); return; }
    if (!p.agree_terms || !p.label_consent) { setStep(4, true); goReview(); return; }
    var btn = $('cxSendBooking'), status = $('cxBookStatus');
    if (btn) btn.disabled = true;
    if (status) status.textContent = 'Sending your booking…';

    if (window.SVDesk && window.SVDesk.isActive()) {
      var deskTok = window.SVDesk.getToken();
      if (status) status.textContent = 'Confirming live courier price…';
      fetch(ADMIN_API + '/admin/wallet/courier/quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + deskTok },
        body: JSON.stringify(p)
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (d) {
          if (!res.ok || !d.ok) { var err = new Error(d.message || d.error || 'quote_failed'); err.body = d; throw err; }
          return d;
        });
      }).then(function (q) {
        if (status) status.textContent = '';
        return window.SVDesk.confirmWalletBooking({
          serviceLabel: 'Courier Booking',
          walletName: 'Shiprocket',
          customerTotal: q.website_fare,
          walletCost: q.wallet_charge,
          summaryRows: [
            { label: 'Courier', value: q.courier_name || (state.selected && state.selected.name) || '' },
            { label: 'Customer invoice total (website price)', value: rupees(q.website_fare), bold: true },
            { label: 'Taken from Shiprocket wallet (supplier cost)', value: rupees(q.wallet_charge) }
          ]
        }).then(function (conf) {
          if (!conf || !conf.confirmed) { if (btn) btn.disabled = false; return null; }
          if (status) status.textContent = 'Booking from Shiprocket wallet…';
          return fetch(ADMIN_API + '/admin/wallet/courier/confirm', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + deskTok },
            body: JSON.stringify({ confirm: true, confirm_id: q.confirm_id, pin: conf.pin, expectedTotal: q.website_fare })
          }).then(function (res) {
            return res.json().catch(function () { return {}; }).then(function (d) {
              if (!res.ok || !d.ok) { var err = new Error(d.message || d.error || 'confirm_failed'); err.body = d; throw err; }
              return d;
            });
          });
        });
      }).then(function (d) {
        if (!d) return;
        if (d.dry_run) {
          if (status) status.textContent = d.message || 'Dry run completed.';
          if (btn) btn.disabled = false;
          return;
        }
        clearDraft();
        if (window.SVLabel && d.ref) SVLabel.save({ ref: d.ref, p: p });
        poll.contact = p.sender.email || p.sender.phone;
        poll.popped = false;
        renderStage(d);
        if (d.ref && d.stage !== 'booked' && d.stage !== 'refund_requested') startPoll(d.ref);
      }).catch(function (err) {
        var extra = (err && err.body && err.body.attempts_left != null) ? (' (' + err.body.attempts_left + ' attempts left)') : '';
        if (status) status.textContent = ((err && err.message) || 'Could not complete wallet booking.') + extra;
        if (btn) btn.disabled = false;
      });
      return;
    }

    if (state.config.pay_enabled && window.SVPay) {
      fetch(ADMIN_API + '/courier/order', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p) })
        .then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (d) {
            if (!res.ok) { var err = new Error(d.error || 'order_failed'); err.body = d; throw err; }
            return d;
          });
        }).then(function (o) {
          if (!window.Razorpay) {
            return new Promise(function (resolve, reject) {
              var s = document.createElement('script');
              s.src = 'https://checkout.razorpay.com/v1/checkout.js';
              s.onload = resolve; s.onerror = function () { reject(new Error('checkout_unavailable')); };
              document.head.appendChild(s);
            }).then(function () { return o; });
          }
          return o;
        }).then(function (o) {
          return new Promise(function (resolve, reject) {
            var rz = new window.Razorpay({
              key: o.key_id, order_id: o.order_id, amount: Math.round(Number(o.amount) * 100), currency: o.currency || 'INR',
              name: o.name, description: o.description, prefill: o.prefill, theme: { color: '#7A1F2B' },
              /* Razorpay says the money is taken. From here on we never show "payment failed": we show the booking status instead. */
              handler: function (resp) { resolve({ ref: o.ref, amount: o.amount, resp: resp }); },
              modal: { ondismiss: function () { var er = new Error('dismissed'); er.code = 'dismissed'; reject(er); } }
            });
            rz.open();
          });
        }).then(function (paid) {
          paidFlow(paid, p);
        }).catch(function (err) {
          if (status) status.textContent = (err && err.code === 'dismissed')
            ? 'Payment was not completed. You can try again, or WhatsApp us.'
            : 'We could not start payment just now. Nothing has been charged. Please try again, or WhatsApp us and we will help you finish the booking.';
          if (btn) btn.disabled = false;
        });
      return;
    }

    fetch(ADMIN_API + '/courier/order', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p) })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (d) {
          if (!res.ok) { var err = new Error(d.error || 'order_failed'); err.body = d; throw err; }
          return d;
        });
      }).then(function (d) {
        showDone(d);
        if (window.SVConfirm) {
          var details = [];
          if (d && d.ref) details.push({ label: 'Booking ID', value: d.ref });
          details.push({ text: 'We will confirm your booking by email shortly.' });
          SVConfirm.open({ title: 'Booking request received', details: details });
        }
      }).catch(function () {
        if (status) status.textContent = 'We could not send the request automatically. Please WhatsApp us the details — we are here to help.';
        var wa = $('cxDoneWa'); if (wa) { wa.hidden = false; wa.href = waLink(''); }
        if (btn) btn.disabled = false;
      });
  }

  /* ---------- wiring ---------- */
  function loadConfig() {
    return fetch(ADMIN_API + '/courier/config', { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.json(); })
      .then(function (d) { if (d && d.ok) state.config = d; })
      .catch(function () {});
  }
  function reset() {
    var sender = senderValues();
    stopPoll(); poll.ref = ''; clearPending(); clearDraft(); sarathiHidden = false;
    if (window.SVLabel) SVLabel.clear();
    $('cfRefund').hidden = true; $('cfRefundBox').hidden = true; $('cfDoneIcon').className = 'cf-done-icon'; $('cfDoneIcon').textContent = '✓'; $('cfDoneMsg').textContent = '';
    state.type = ''; state.size = ''; state.weightChoice = ''; state.weight = 0; state.dims = null;
    state.selected = null; state.keepId = null; state.couriers = []; state.maxReached = 1; filledFor = { sender: '', receiver: '' };
    $('cfTo').value = ''; onPinInput('to');
    pick('.cf-type-btn', 'data-type', ''); pick('.cf-size', 'data-size', ''); pick('.cf-chip', 'data-w', '');
    ['cfL', 'cfW', 'cfH', 'cfMoreKg'].forEach(function (id) { $(id).value = ''; });
    $('cfDetails').reset(); $('cfAgree').checked = false; $('cfLabelAgree').checked = false; $('cfNext4').disabled = false;
    qa('#cfDetails .invalid').forEach(clearErr); $('cfMsg4').textContent = '';
    /* the next parcel usually goes from the same person */
    if (sender.sender_name) { useSender(sender, false); loadSender(); }
    $('cxSendBooking').disabled = false; $('cxBookStatus').textContent = '';
    refreshStep2();
    setStep(1, true);
  }
  function prefillFromUrl() {
    var q = new URLSearchParams(location.search);
    if (q.get('pickup') && /^\d{6}$/.test(q.get('pickup'))) { $('cfFrom').value = q.get('pickup'); onPinInput('from'); }
    if (q.get('delivery') && /^\d{6}$/.test(q.get('delivery')) && (!q.get('country') || q.get('country') === 'IN')) { $('cfTo').value = q.get('delivery'); onPinInput('to'); }
  }

  function bind() {
    if (!$('cfFrom')) return;
    $('cfFrom').addEventListener('input', function () { onPinInput('from'); });
    $('cfTo').addEventListener('input', function () { onPinInput('to'); });
    $('cfCountry').addEventListener('change', function () { state.country = this.value; state.routeOk = false; checkRoute(); });
    qa('.cf-seg-btn').forEach(function (b) { b.addEventListener('click', function () { setScope(b.getAttribute('data-scope')); }); });
    $('cfNext1').addEventListener('click', function () { setStep(2, true); });

    qa('.cf-type-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        state.type = b.getAttribute('data-type');
        if (state.type === 'Document') state.size = '';
        pick('.cf-type-btn', 'data-type', state.type);
        refreshStep2();
        scrollToEl(state.type === 'Document' ? $('cfWeightBlock') : $('cfSizeBlock'));
      });
    });
    qa('.cf-size').forEach(function (b) {
      b.addEventListener('click', function () {
        state.size = b.getAttribute('data-size');
        pick('.cf-size', 'data-size', state.size);
        refreshStep2();
        scrollToEl(state.size === 'bulky' ? $('cfDims') : $('cfWeightBlock'));
      });
    });
    qa('.cf-chip').forEach(function (b) {
      b.addEventListener('click', function () {
        state.weightChoice = b.getAttribute('data-w');
        pick('.cf-chip', 'data-w', state.weightChoice);
        if (state.weightChoice === 'more') { state.weight = num($('cfMoreKg').value); setTimeout(function () { $('cfMoreKg').focus({ preventScroll: true }); }, 50); }
        else state.weight = num(state.weightChoice);
        refreshStep2();
      });
    });
    $('cfMoreKg').addEventListener('input', function () { state.weight = num(this.value); refreshStep2(); });
    ['cfL', 'cfW', 'cfH'].forEach(function (id) { $(id).addEventListener('input', refreshStep2); });
    $('cfNext2').addEventListener('click', function () { setStep(3, true); });
    $('cfNext3').addEventListener('click', function () { if (state.selected) enterDetails(); });
    $('cfDetails').addEventListener('submit', goReview);
    ['cfAgree', 'cfLabelAgree'].forEach(function (id) { $(id).addEventListener('change', function () { if (this.checked) clearErr(this); }); });
    $('cfRemember').addEventListener('change', function () { if (!this.checked) rememberSender(); });
    $('cfSwap').addEventListener('click', swapPins);
    $('cfMoreOffers').addEventListener('click', function () { showAll = true; renderOffers(state.couriers); });
    qa('#cfSort button').forEach(function (b) { b.addEventListener('click', function () { setSort(b.getAttribute('data-sort')); }); });
    $('cfCopy').addEventListener('click', copyRef);
    qa('#cfQuick button').forEach(function (b) { b.addEventListener('click', function () { var i = $('cfContents'); i.value = b.textContent; clearErr(i); saveDraft(); }); });
    ['cfBack', 'cfBack2', 'cfBack3', 'cfBack4', 'cfBack5'].forEach(function (id) { $(id).addEventListener('click', back); });
    $('cxSendBooking').addEventListener('click', submitBooking);
    window.addEventListener('sv-desk-ready', function (ev) { if (ev.detail && ev.detail.active && state.step === 5 && state.selected) goReview(); });
    $('cfAgain').addEventListener('click', reset);
    $('cfRefund').addEventListener('click', requestRefund);
    if ($('cfSarathiDismiss')) $('cfSarathiDismiss').addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); sarathiHidden = true; $('cfSarathi').hidden = true; });
    if ($('cfSarathiOpen')) $('cfSarathiOpen').addEventListener('click', openSarathiChat);
    bindSarathiTipSync();
    syncSarathiTipWithChat();
    qa('#cfDetails input, #cfDetails textarea').forEach(function (el) { 
      if (el.type === 'checkbox') return;
      el.addEventListener('input', function () { clearErr(el); saveDraft(); });
      el.addEventListener('blur', function () { checkOnLeave(el); });
    });

    window.addEventListener('popstate', function (ev) {
      var n = ev.state && ev.state.cf;
      if (n && n <= state.maxReached && n < 6) setStep(n, false, true);
      else if (!n && state.step > 1 && state.step < 6) setStep(1, false, true);
    });
    try { history.replaceState({ cf: 1 }, '', location.href); } catch (e) {}
    loadConfig();
    setStep(1, false, true);
    refreshStep2();
    prefillFromUrl();
    if (!resumeIfPending()) { if ($('cfFrom').value || $('cfTo').value || !restoreDraft()) loadSender(); }
    draftReady = true;
  }
  document.addEventListener('DOMContentLoaded', bind);
})();

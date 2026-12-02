/* Multi-step courier booking for sarvadharatravels.in / courier.html */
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

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function rupees(n) {
    var x = Number(n);
    if (!isFinite(x)) return '₹—';
    return '₹' + Math.round(x).toLocaleString('en-IN');
  }
  function val(el) { return el ? String(el.value || '').trim() : ''; }
  function pinOk(s) { return /^\d{6}$/.test(s); }

  var state = {
    step: 1,
    maxReached: 1,
    scope: 'Domestic',
    pickup: '',
    delivery: '',
    country: '',
    weight: '',
    length: '',
    width: '',
    height: '',
    declared: '',
    couriers: [],
    selected: null,
    config: { mode: 'preview', pay_enabled: false }
  };

  function setStep(n, fromUser) {
    n = Math.max(1, Math.min(5, n));
    if (fromUser && n > state.maxReached) return;
    state.step = n;
    if (n > state.maxReached) state.maxReached = n;
    document.querySelectorAll('[data-cx-step]').forEach(function (panel) {
      panel.hidden = Number(panel.getAttribute('data-cx-step')) !== n;
    });
    document.querySelectorAll('#cxSteps li').forEach(function (li) {
      var s = Number(li.getAttribute('data-step'));
      li.classList.toggle('is-on', s === n);
      li.classList.toggle('is-done', s < n);
      var btn = li.querySelector('button');
      if (btn) btn.disabled = s > state.maxReached;
    });
    var book = $('book');
    if (book && fromUser) book.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function quoteMessage(text, cls) {
    var el = $('cxQuoteMsg');
    if (!el) return;
    el.className = 'cx-msg' + (cls ? ' ' + cls : '');
    el.textContent = text || '';
  }

  function parseEtd(etd) {
    if (!etd) return Infinity;
    var t = Date.parse(etd);
    if (isFinite(t)) return t;
    var m = String(etd).match(/(\d+)\s*day/i);
    if (m) return Date.now() + Number(m[1]) * 86400000;
    return Infinity;
  }

  function badgesFor(list) {
    var bestId = null, fastId = null, best = Infinity, fast = Infinity;
    list.forEach(function (c) {
      var p = Number(c.price);
      if (isFinite(p) && p < best) { best = p; bestId = c.id; }
      var e = parseEtd(c.etd);
      if (e < fast) { fast = e; fastId = c.id; }
    });
    return { value: bestId, fast: fastId };
  }

  function renderCouriers(list) {
    var box = $('cxCards');
    if (!box) return;
    box.innerHTML = '';
    if (!list.length) {
      quoteMessage('No couriers are available for these details just now. Try a different PIN or weight.');
      return;
    }
    var marks = badgesFor(list);
    list.forEach(function (c, i) {
      var price = Number(c.price);
      if (!isFinite(price)) return;
      var id = 'cxCard' + i;
      var label = document.createElement('label');
      label.className = 'cx-card' + (state.selected && String(state.selected.id) === String(c.id) ? ' is-on' : '');
      label.setAttribute('for', id);
      var isValue = marks.value != null && String(c.id) === String(marks.value);
      var isFast = marks.fast != null && String(c.id) === String(marks.fast);
      var badgeHtml = '';
      if (isValue) badgeHtml += '<span class="cx-badge cx-badge--value">Best value</span>';
      if (isFast) badgeHtml += '<span class="cx-badge cx-badge--fast">Fastest</span>';
      label.innerHTML =
        '<input type="radio" name="cx_courier" id="' + id + '" value="' + esc(String(c.id)) + '"' +
        (state.selected && String(state.selected.id) === String(c.id) ? ' checked' : (i === 0 && !state.selected ? ' checked' : '')) + '>' +
        '<span class="cx-card-main"><strong>' + esc(c.name || 'Courier') + '</strong>' +
        '<em>' + (c.etd ? ('Arrives ' + esc(String(c.etd))) : 'Delivery date on confirmation') + '</em></span>' +
        '<span class="cx-card-price">' + rupees(price) + '</span>' +
        (badgeHtml ? '<span class="cx-badges">' + badgeHtml + '</span>' : '');
      var input = label.querySelector('input');
      input.addEventListener('change', function () {
        state.selected = c;
        box.querySelectorAll('.cx-card').forEach(function (el) { el.classList.remove('is-on'); });
        label.classList.add('is-on');
      });
      box.appendChild(label);
      if (input.checked) state.selected = c;
    });
    if (!box.children.length) {
      quoteMessage('No priced options right now. Please check the details and try again.');
    }
  }

  function collectQuote() {
    state.scope = val($('cxScope')) || 'Domestic';
    state.pickup = val($('cxPickup'));
    state.delivery = val($('cxDelivery'));
    state.country = val($('cxCountry'));
    state.weight = val($('cxWeight'));
    state.length = val($('cxLength'));
    state.width = val($('cxWidth'));
    state.height = val($('cxHeight'));
    state.declared = val($('cxDeclared'));
  }

  function showQuoteErrors() {
    collectQuote();
    var w = Number(state.weight);
    if (!w || w <= 0) { quoteMessage('Enter the parcel weight in kg.'); $('cxWeight') && $('cxWeight').focus(); return false; }
    if (!pinOk(state.pickup)) { quoteMessage('Enter a 6-digit pickup PIN.'); $('cxPickup') && $('cxPickup').focus(); return false; }
    if (state.scope !== 'International' && !pinOk(state.delivery)) {
      quoteMessage('Enter a 6-digit delivery PIN.'); $('cxDelivery') && $('cxDelivery').focus(); return false;
    }
    if (state.scope === 'International' && !state.country) {
      quoteMessage('Select a destination country.'); $('cxCountry') && $('cxCountry').focus(); return false;
    }
    var L = Number(state.length), W = Number(state.width), H = Number(state.height);
    if (!(L >= 1 && W >= 1 && H >= 1)) { quoteMessage('Enter length, width and height in cm.'); return false; }
    if (state.declared === '' || Number(state.declared) < 0) { quoteMessage('Enter the declared value in rupees.'); return false; }
    return true;
  }

  function fetchRates() {
    var params = { pickup: state.pickup, weight: state.weight, cod: '0', length: state.length, breadth: state.width, height: state.height, declared_value: state.declared };
    if (state.scope === 'International') params.country = state.country;
    else params.delivery = state.delivery;
    var qs = new URLSearchParams(params);
    return fetch(RATES_API + '/rates?' + qs.toString(), { method: 'GET', headers: { Accept: 'application/json' } })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (!res.ok) throw new Error((data && data.error) || 'rates_failed');
          return data;
        });
      });
  }

  function onGetPrice(e) {
    if (e) e.preventDefault();
    if (!showQuoteErrors()) return;
    state.selected = null;
    quoteMessage('Fetching live prices…', 'is-loading');
    var btn = $('cxGetPrice');
    if (btn) btn.disabled = true;
    fetchRates().then(function (data) {
      state.couriers = (data && data.couriers) || [];
      renderCouriers(state.couriers);
      if (state.couriers.length) {
        quoteMessage('');
        state.maxReached = Math.max(state.maxReached, 2);
        setStep(2, true);
      }
    }).catch(function () {
      quoteMessage('Live prices are briefly unavailable. Please try again in a moment, or WhatsApp us.');
    }).finally(function () { if (btn) btn.disabled = false; });
  }

  function fillField(name, value) {
    var el = document.querySelector('#cxDetails [name="' + name + '"]');
    if (el && value != null && String(value) !== '') el.value = value;
  }

  function goDetails() {
    if (!state.selected) { quoteMessage('Please choose a courier to continue.'); return; }
    fillField('pickup_pin', state.pickup);
    if (state.scope !== 'International') fillField('receiver_pin', state.delivery);
    fillField('weight_kg', state.weight);
    fillField('length_cm', state.length);
    fillField('width_cm', state.width);
    fillField('height_cm', state.height);
    fillField('declared_value', state.declared);
    var recCountry = document.querySelector('#cxDetails [name="receiver_country"]');
    if (recCountry) {
      recCountry.value = state.scope === 'International'
        ? (COUNTRY_NAMES[state.country] || state.country)
        : 'India';
    }
    state.maxReached = Math.max(state.maxReached, 3);
    setStep(3, true);
  }

  function detailsPayload() {
    var f = $('cxDetails');
    if (!f) return null;
    function g(n) { var el = f.querySelector('[name="' + n + '"]'); return el ? String(el.value || '').trim() : ''; }
    var agree = $('cxAgree');
    return {
      agree_terms: !!(agree && agree.checked),
      courier_id: state.selected && state.selected.id,
      courier_name: state.selected && state.selected.name,
      weight: Number(g('weight_kg') || state.weight),
      length: Number(g('length_cm') || state.length),
      width: Number(g('width_cm') || state.width),
      height: Number(g('height_cm') || state.height),
      declared_value: Number(g('declared_value') || state.declared),
      contents: g('contents'),
      parcel_type: g('parcel_type'),
      country: state.scope === 'International' ? state.country : 'IN',
      sender: {
        name: g('sender_name'), phone: g('phone'), email: g('email'),
        address: g('pickup_address'), city: g('sender_city'), state: g('sender_state'),
        pin: g('pickup_pin'), country: 'India'
      },
      receiver: {
        name: g('receiver_name'), phone: g('receiver_phone'), email: g('receiver_email'),
        address: g('receiver_address'), city: g('receiver_city'), state: g('receiver_state'),
        pin: g('receiver_pin'), country: g('receiver_country') || 'India'
      }
    };
  }

  function markInvalid(form, names) {
    form.querySelectorAll('.invalid').forEach(function (el) { el.classList.remove('invalid'); });
    var first = null;
    names.forEach(function (n) {
      var el = form.querySelector('[name="' + n + '"]');
      if (el && !String(el.value || '').trim()) { el.classList.add('invalid'); if (!first) first = el; }
    });
    var email = form.querySelector('[name=email]');
    if (email && email.value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value)) { email.classList.add('invalid'); if (!first) first = email; }
    return first;
  }

  function goReview() {
    var f = $('cxDetails');
    var needed = ['sender_name', 'phone', 'email', 'pickup_address', 'sender_city', 'sender_state', 'pickup_pin',
      'receiver_name', 'receiver_phone', 'receiver_address', 'receiver_city', 'receiver_state', 'receiver_pin', 'receiver_country',
      'parcel_type', 'contents', 'weight_kg', 'length_cm', 'width_cm', 'height_cm', 'declared_value'];
    var first = markInvalid(f, needed);
    var agree = $('cxAgree');
    if (agree && !agree.checked) { if (!first) first = agree; }
    if (first) { first.focus(); return; }
    var p = detailsPayload();
    var route = state.scope === 'International'
      ? (state.pickup + ' → ' + (COUNTRY_NAMES[state.country] || state.country))
      : (state.pickup + ' → ' + state.delivery);
    $('cxReviewSummary').innerHTML =
      '<div class="cx-review-card cx-review-wide"><h4>Your courier</h4>' +
      '<p><strong>' + esc(state.selected.name) + '</strong></p>' +
      '<p>' + esc(route) + ' · ' + esc(String(p.weight)) + ' kg</p>' +
      (state.selected.etd ? ('<p>Arrives ' + esc(String(state.selected.etd)) + '</p>') : '') +
      '<p class="cx-price">' + rupees(state.selected.price) + '</p></div>' +
      '<div class="cx-review-card"><h4>Pickup</h4><p>' + esc(p.sender.name) + '</p><p>' + esc(p.sender.phone) + '</p>' +
      '<p>' + esc(p.sender.address) + ', ' + esc(p.sender.city) + ', ' + esc(p.sender.state) + ' ' + esc(p.sender.pin) + '</p></div>' +
      '<div class="cx-review-card"><h4>Delivery</h4><p>' + esc(p.receiver.name) + '</p><p>' + esc(p.receiver.phone) + '</p>' +
      '<p>' + esc(p.receiver.address) + ', ' + esc(p.receiver.city) + ', ' + esc(p.receiver.state) + ' ' + esc(p.receiver.pin) + '</p></div>';

    var payMount = $('cxPayMount');
    if (payMount && window.SVPay) {
      SVPay.mount(payMount, {
        service: 'Courier',
        business: 'enterprises',
        customer: { name: p.sender.name, phone: p.sender.phone, email: p.sender.email },
        lines: [{ desc: 'Courier – ' + state.selected.name, qty: 1, rate: state.selected.price, gst: 0 }],
        preview: !state.config.pay_enabled,
        // One pay button only: the "Pay securely" button below, which creates the booking and its payment together (/courier/order).
        noButton: true,
        badgeBase: 'assets/pay-badges',
        termsHref: 'terms.html#sec-15'
      });
    }
    var note = $('cxPreviewNote');
    if (note) note.hidden = !!state.config.pay_enabled;
    var sendBtn = $('cxSendBooking');
    if (sendBtn) sendBtn.textContent = state.config.pay_enabled ? 'Pay securely' : 'Send booking request';
    state.maxReached = Math.max(state.maxReached, 4);
    setStep(4, true);
  }

  function waLink(ref) {
    var p = detailsPayload() || { sender: {}, receiver: {}, weight: state.weight };
    var lines = [
      'Hello, I would like to book a courier with SarvadharaSai Enterprises.',
      ref ? ('Reference: ' + ref) : '',
      'From PIN ' + state.pickup + (state.scope === 'International' ? (' to ' + (COUNTRY_NAMES[state.country] || state.country)) : (' to PIN ' + state.delivery)),
      'Courier: ' + ((state.selected && state.selected.name) || '') + ' · ' + rupees(state.selected && state.selected.price),
      'Weight: ' + p.weight + ' kg',
      'Sender: ' + (p.sender.name || '') + ', ' + (p.sender.phone || ''),
      'Receiver: ' + (p.receiver.name || '') + ', ' + (p.receiver.phone || '')
    ].filter(Boolean);
    return 'https://wa.me/' + WA + '?text=' + encodeURIComponent(lines.join('\n'));
  }

  function showDone(booking) {
    var title = $('cxDoneTitle');
    var body = $('cxDoneBody');
    var refEl = $('cxDoneRef');
    var trackA = $('cxDoneTrack');
    var waA = $('cxDoneWa');
    if (title) title.textContent = booking && booking.awb ? 'Your parcel is booked' : 'We have your request';
    if (refEl) {
      refEl.hidden = !(booking && booking.ref);
      if (booking && booking.ref) refEl.innerHTML = 'Your reference: <span class="cx-done-ref">' + esc(booking.ref) + '</span>';
    }
    if (body) {
      if (booking && booking.awb) {
        body.textContent = 'Thank you. You can follow your parcel with the tracking link below. A copy is also on its way to your email.';
      } else {
        body.textContent = 'Thank you. We will confirm your booking by email shortly.';
      }
    }
    if (trackA) {
      if (booking && (booking.track_url || booking.awb)) {
        trackA.hidden = false;
        trackA.href = booking.track_url || ('track.html?awb=' + encodeURIComponent(booking.awb));
      } else {
        trackA.hidden = false;
        trackA.href = 'track.html';
        trackA.textContent = 'Track my parcel';
      }
    }
    if (waA) { waA.hidden = false; waA.href = waLink(booking && booking.ref); }
    try { if (booking) sessionStorage.setItem('sv_courier_booking', JSON.stringify(booking)); } catch (e) {}
    state.maxReached = 5;
    setStep(5, true);
  }

  function submitBooking(e) {
    if (e) e.preventDefault();
    var p = detailsPayload();
    if (!p || !p.agree_terms || !state.selected) return;
    var btn = $('cxSendBooking');
    var status = $('cxBookStatus');
    if (btn) btn.disabled = true;
    if (status) status.textContent = 'Sending your booking…';

    if (state.config.pay_enabled && window.SVPay) {
      // Live/test checkout: server creates the Razorpay order from a fresh re-quote.
      fetch(ADMIN_API + '/courier/order', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(p)
      }).then(function (res) {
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
            handler: function (resp) {
              fetch(ADMIN_API + '/pay/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(resp) })
                .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || 'verify_failed'); return d; }); })
                .then(function (d) {
                  return fetch(ADMIN_API + '/courier/status?ref=' + encodeURIComponent(o.ref))
                    .then(function (r) { return r.json(); })
                    .then(function (st) { resolve(st && st.ok ? st : { ref: o.ref, invoice_no: d.invoice_no }); });
                }, reject);
            },
            modal: { ondismiss: function () { var e = new Error('dismissed'); e.code = 'dismissed'; reject(e); } }
          });
          rz.open();
        });
      }).then(function (booking) {
        showDone(booking);
        if (window.SVConfirm) SVConfirm.courier(booking || {});
        else if (booking && booking.ref) window.location.href = 'courier-booked.html?ref=' + encodeURIComponent(booking.ref);
      }).catch(function (err) {
        if (status) status.textContent = (err && err.code === 'dismissed')
          ? 'Payment was not completed. You can try again, or WhatsApp us.'
          : 'We could not complete payment just now. Please WhatsApp us and we will help you finish the booking.';
        if (btn) btn.disabled = false;
      });
      return;
    }

    fetch(ADMIN_API + '/courier/order', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(p)
    }).then(function (res) {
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
      var wa = $('cxDoneWa');
      if (wa) { wa.hidden = false; wa.href = waLink(''); }
      if (btn) btn.disabled = false;
    });
  }

  function toggleScope() {
    var intl = val($('cxScope')) === 'International';
    var row = $('cxCountryRow');
    var del = $('cxDeliveryWrap');
    if (row) row.hidden = !intl;
    if (del) del.hidden = intl;
    var delInput = $('cxDelivery');
    if (delInput) delInput.required = !intl;
  }

  function prefillFromHome() {
    var q = new URLSearchParams(location.search);
    if (!q.get('pickup') && !q.get('weight')) return;
    if ($('cxScope')) { $('cxScope').value = q.get('country') && q.get('country') !== 'IN' ? 'International' : 'Domestic'; toggleScope(); }
    if ($('cxPickup') && q.get('pickup')) $('cxPickup').value = q.get('pickup');
    if ($('cxDelivery') && q.get('delivery')) $('cxDelivery').value = q.get('delivery');
    if ($('cxWeight') && q.get('weight')) $('cxWeight').value = q.get('weight');
    if ($('cxCountry') && q.get('country')) $('cxCountry').value = q.get('country');
    if ($('cxLength') && q.get('length')) $('cxLength').value = q.get('length');
    if ($('cxWidth') && q.get('width')) $('cxWidth').value = q.get('width');
    if ($('cxHeight') && q.get('height')) $('cxHeight').value = q.get('height');
  }

  function loadConfig() {
    return fetch(ADMIN_API + '/courier/config', { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.json(); })
      .then(function (d) { if (d && d.ok) state.config = d; })
      .catch(function () {});
  }

  function bind() {
    var form = $('cxQuoteForm');
    if (!form) return;
    if ($('cxScope')) $('cxScope').addEventListener('change', toggleScope);
    toggleScope();
    form.addEventListener('submit', onGetPrice);
    var next2 = $('cxChooseNext');
    if (next2) next2.addEventListener('click', goDetails);
    var back2 = $('cxChooseBack');
    if (back2) back2.addEventListener('click', function () { setStep(1, true); });
    var details = $('cxDetails');
    if (details) details.addEventListener('submit', function (e) { e.preventDefault(); goReview(); });
    var back3 = $('cxDetailsBack');
    if (back3) back3.addEventListener('click', function () { setStep(2, true); });
    var back4 = $('cxReviewBack');
    if (back4) back4.addEventListener('click', function () { setStep(3, true); });
    var send = $('cxSendBooking');
    if (send) send.addEventListener('click', submitBooking);
    var agree = $('cxAgree');
    var detailsBtn = $('cxDetailsNext');
    if (agree && detailsBtn) {
      detailsBtn.disabled = !agree.checked;
      agree.addEventListener('change', function () { detailsBtn.disabled = !agree.checked; });
    }
    document.querySelectorAll('#cxSteps button').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var n = Number(btn.parentElement.getAttribute('data-step'));
        if (n && n <= state.maxReached) setStep(n, true);
      });
    });
    prefillFromHome();
    loadConfig();
    setStep(1, false);
    var q = new URLSearchParams(location.search);
    if (q.get('pickup') && q.get('weight')) setTimeout(function () { onGetPrice(); }, 0);
  }

  document.addEventListener('DOMContentLoaded', bind);
})();

(function () {
  'use strict';
  var SCRIPT = document.currentScript || document.querySelector('script[src*="confirm-popup.js"]');
  var DIR = (SCRIPT && SCRIPT.src) ? SCRIPT.src.replace(/[^/]+$/, '') : 'assets/';
  var ASSET = DIR + 'confirm/';
  var root = null;
  var lastFocus = null;
  var onDoneCb = null;
  var chimeEl = null;
  var reduced = false;

  try {
    reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch (e) { reduced = false; }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function assetUrl(name) { return ASSET + name; }

  function sparkles() {
    var bits = [];
    var spots = [12, 18, 24, 30, 36, 42, 48, 54, 60, 66, 72, 78, 84, 22, 50, 70, 40, 58];
    for (var i = 0; i < spots.length; i++) {
      var d = (i * 0.18).toFixed(2);
      var dur = (2.1 + (i % 5) * 0.25).toFixed(2);
      bits.push('<i style="left:' + spots[i] + '%;animation-delay:' + d + 's;animation-duration:' + dur + 's"></i>');
    }
    return bits.join('');
  }

  function ensure() {
    if (root) return root;
    root = document.createElement('div');
    root.className = 'sv-confirm' + (reduced ? ' is-static' : '');
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'svConfirmTitle');
    root.setAttribute('hidden', '');
    root.innerHTML =
      '<div class="sv-confirm-backdrop" data-sv-backdrop="1"></div>' +
      '<div class="sv-confirm-card" role="document">' +
        '<div class="sv-confirm-media">' +
          '<video class="sv-confirm-video" muted playsinline preload="metadata" poster="' + esc(assetUrl('blessing.jpg')) + '">' +
            '<source src="' + esc(assetUrl('blessing.webm')) + '" type="video/webm">' +
            '<source src="' + esc(assetUrl('blessing.mp4')) + '" type="video/mp4">' +
          '</video>' +
          '<img class="sv-confirm-poster" src="' + esc(assetUrl('blessing.jpg')) + '" alt="" width="480" height="480">' +
          '<div class="sv-confirm-sparks" aria-hidden="true">' + sparkles() + '</div>' +
        '</div>' +
        '<div class="sv-confirm-tick" aria-hidden="true">' +
          '<svg viewBox="0 0 52 52">' +
            '<circle cx="26" cy="26" r="24"></circle>' +
            '<path d="M15 27.5l7.5 7.5 15-16"></path>' +
          '</svg>' +
        '</div>' +
        '<h2 id="svConfirmTitle">Confirmed</h2>' +
        '<div class="sv-confirm-details" id="svConfirmDetails"></div>' +
        '<div class="sv-confirm-actions" id="svConfirmActions"></div>' +
      '</div>';
    document.body.appendChild(root);

    root.addEventListener('click', function (e) {
      var t = e.target;
      if (t && t.getAttribute && t.getAttribute('data-sv-close') === '1') close();
    });
    document.addEventListener('keydown', function (e) {
      if (!root || !root.classList.contains('is-on')) return;
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      if (e.key === 'Tab') trap(e);
    });
    return root;
  }

  function trap(e) {
    var nodes = root.querySelectorAll('a[href],button:not([disabled])');
    if (!nodes.length) return;
    var first = nodes[0], last = nodes[nodes.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  function renderDetails(details) {
    var box = root.querySelector('#svConfirmDetails');
    var html = '';
    (details || []).forEach(function (item) {
      if (item == null || item === '') return;
      if (typeof item === 'string') {
        html += '<p>' + esc(item) + '</p>';
        return;
      }
      if (item.text) {
        html += '<p>' + esc(item.text) + '</p>';
        return;
      }
      var label = item.label ? esc(item.label) + ': ' : '';
      var value = item.href
        ? ('<a href="' + esc(item.href) + '">' + esc(item.value || item.href) + '</a>')
        : ('<strong>' + esc(item.value || '') + '</strong>');
      html += '<p>' + label + value + '</p>';
    });
    box.innerHTML = html;
    box.hidden = !html;
  }

  function renderActions(opts) {
    var box = root.querySelector('#svConfirmActions');
    var html = '';
    if (opts.primary && opts.primary.label && opts.primary.href) {
      html += '<a class="sv-confirm-primary" href="' + esc(opts.primary.href) + '">' + esc(opts.primary.label) + '</a>';
    }
    html += '<button type="button" class="sv-confirm-done" data-sv-close="1">' + esc(opts.doneLabel || 'Done') + '</button>';
    box.innerHTML = html;
  }

  function playVideo() {
    var v = root.querySelector('.sv-confirm-video');
    if (!v) return;
    try {
      v.pause();
      v.currentTime = 0;
    } catch (e) {}
    if (reduced) return;
    v.loop = false;
    var p = v.play();
    if (p && p.catch) p.catch(function () {});
    v.onended = function () {
      try { v.pause(); } catch (e) {}
    };
  }

  function playChime() {
    if (reduced) return;
    try {
      if (!chimeEl) {
        chimeEl = new Audio();
        if (chimeEl.canPlayType('audio/ogg; codecs="opus"') || chimeEl.canPlayType('audio/ogg')) {
          chimeEl.src = assetUrl('chime.ogg');
        } else {
          chimeEl.src = assetUrl('chime.mp3');
        }
        chimeEl.preload = 'auto';
      } else {
        chimeEl.pause();
        chimeEl.currentTime = 0;
      }
      var p = chimeEl.play();
      if (p && p.catch) p.catch(function () {});
    } catch (e) {}
  }

  function open(opts) {
    opts = opts || {};
    ensure();
    onDoneCb = typeof opts.onDone === 'function' ? opts.onDone : null;
    lastFocus = document.activeElement;
    root.querySelector('#svConfirmTitle').textContent = opts.title || 'Confirmed';
    renderDetails(opts.details);
    renderActions(opts);
    root.hidden = false;
    document.body.classList.add('sv-confirm-open');
    // Restart tick animation
    root.classList.remove('is-on');
    void root.offsetWidth;
    root.classList.add('is-on');
    playVideo();
    playChime();
    var focusEl = root.querySelector('.sv-confirm-primary') || root.querySelector('.sv-confirm-done');
    if (focusEl) setTimeout(function () { try { focusEl.focus(); } catch (e) {} }, 50);
  }

  function close() {
    if (!root || !root.classList.contains('is-on')) return;
    root.classList.remove('is-on');
    document.body.classList.remove('sv-confirm-open');
    try {
      var v = root.querySelector('.sv-confirm-video');
      if (v) v.pause();
      if (chimeEl) { chimeEl.pause(); chimeEl.currentTime = 0; }
    } catch (e) {}
    var cb = onDoneCb;
    onDoneCb = null;
    setTimeout(function () {
      if (root && !root.classList.contains('is-on')) root.hidden = true;
    }, 360);
    if (lastFocus && lastFocus.focus) {
      try { lastFocus.focus(); } catch (e) {}
    }
    if (cb) {
      try { cb(); } catch (e) {}
    }
  }

  function courierOpts(booking) {
    booking = booking || {};
    var details = [];
    if (booking.ref) details.push({ label: 'Booking ID', value: booking.ref });
    if (booking.courier_name || booking.courier) {
      details.push({ label: 'Courier', value: booking.courier_name || booking.courier });
    }
    if (booking.awb) {
      details.push({ label: 'Tracking no.', value: booking.awb });
    } else {
      details.push({ text: 'Pickup being arranged. Tracking details will be emailed.' });
    }
    details.push({ text: 'If the actual package size or weight differs from what you selected, the charges will be revised accordingly at the time of pickup.' });
    var primary = null;
    if (booking.awb || booking.track_url) {
      primary = {
        label: 'Track parcel',
        href: booking.track_url || ('track.html?awb=' + encodeURIComponent(booking.awb))
      };
    }
    return {
      title: 'Successfully booked',
      details: details,
      primary: primary,
      doneLabel: booking.awb && window.SVLabel ? 'See my label' : 'Done',
      onDone: function () {
        var l = document.getElementById('cfLabel');
        if (l && !l.hidden) l.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    };
  }

  function enquiryOpts(info) {
    info = info || {};
    var details = [];
    if (info.ref || info.reference) details.push({ label: 'Reference', value: info.ref || info.reference });
    details.push({ text: info.text || 'We have received your enquiry and will get back to you shortly on WhatsApp or email.' });
    return {
      title: info.title || 'Enquiry received',
      details: details,
      doneLabel: 'Done'
    };
  }

  function paymentOpts(info) {
    info = info || {};
    var details = [];
    if (info.invoice_no) details.push({ label: 'Invoice', value: info.invoice_no });
    if (info.ref || info.reference) details.push({ label: 'Reference', value: info.ref || info.reference });
    if (info.amount) details.push({ label: 'Amount', value: info.amount });
    details.push({ text: 'Thank you. A confirmation is on its way to your email.' });
    return {
      title: 'Payment received',
      details: details,
      doneLabel: 'Done'
    };
  }

  function pageKind() {
    var path = (location.pathname || '').toLowerCase();
    if (path.indexOf('courier') !== -1 || path.indexOf('track') !== -1) return 'courier';
    if (path.indexOf('pay') !== -1 || path.indexOf('invoice') !== -1) return 'payment';
    return 'enquiry';
  }

  function demoOpts(kind) {
    kind = (kind || pageKind() || 'enquiry').toLowerCase();
    if (kind === '1' || kind === 'true' || kind === 'yes') kind = pageKind();
    if (kind === 'courier' || kind === 'booking') {
      return courierOpts({
        ref: 'SVE-DEMO-1001',
        courier_name: 'Delhivery',
        awb: '12345678901234'
      });
    }
    if (kind === 'payment' || kind === 'pay') {
      return paymentOpts({ invoice_no: 'INV-DEMO-1001' });
    }
    return enquiryOpts({ ref: 'SV-DEMO-1001', title: kind === 'booking-request' ? 'Booking request received' : 'Enquiry received' });
  }

  function showThanksPopup() {
    var stored = {};
    try { stored = JSON.parse(sessionStorage.getItem('svt_last_enquiry') || 'null') || {}; } catch (e) { stored = {}; }
    var ref = '';
    try { ref = new URLSearchParams(location.search).get('ref') || stored.reference || ''; } catch (e) { ref = stored.reference || ''; }
    var type = stored.enquiryType || '';
    var title = /book/i.test(type) ? 'Booking request received' : 'Enquiry received';
    var o = enquiryOpts({ ref: ref, title: title });
    /* Done returns the customer to the page: also close the older thank-you box underneath and tidy the address. */
    o.onDone = function () {
      var t = document.getElementById('thank-you');
      if (t) t.hidden = true;
      try { history.replaceState(null, '', location.pathname); } catch (e) {}
    };
    open(o);
    /* The phone's Back button closes the popup instead of leaving the site. */
    window.addEventListener('popstate', function () {
      if (location.hash !== '#thank-you') close();
    });
  }

  function ensureHidden(form, name, value) {
    var el = form.querySelector('input[name="' + name + '"]');
    if (!el) {
      el = document.createElement('input');
      el.type = 'hidden';
      el.name = name;
      form.appendChild(el);
    }
    el.value = value == null ? '' : String(value);
    return el;
  }

  function wireFormSubmitForms() {
    var forms = document.querySelectorAll('form[action*="formsubmit.co"]');
    Array.prototype.forEach.call(forms, function (form) {
      if (form.getAttribute('data-sv-confirm') === 'off') return;
      form.addEventListener('submit', function () {
        if (form.querySelector('input[name="_next"]') && form.querySelector('input[name="_next"]').value) {
          return;
        }
        var ref = 'SV-' + Date.now().toString(36).toUpperCase();
        if (!form.querySelector('input[name="reference"]')) ensureHidden(form, 'reference', ref);
        else if (!form.querySelector('input[name="reference"]').value) form.querySelector('input[name="reference"]').value = ref;
        ref = (form.querySelector('input[name="reference"]') || {}).value || ref;
        var base = location.href.split('#')[0].split('?')[0];
        ensureHidden(form, '_next', base + '?ref=' + encodeURIComponent(ref) + '#thank-you');
        try {
          sessionStorage.setItem('svt_last_enquiry', JSON.stringify({
            reference: ref,
            enquiryType: (form.querySelector('[name="enquiry_type"],[name="service"]') || {}).value || 'Enquiry',
            at: Date.now()
          }));
        } catch (e) {}
      });
    });
  }

  function bootDemoAndThanks() {
    var q = {};
    try { q = new URLSearchParams(location.search); } catch (e) { q = { get: function () { return null; } }; }
    var demo = q.get('demo-confirm');
    if (demo) {
      open(demoOpts(demo));
      return;
    }
    if (location.hash === '#thank-you') showThanksPopup();
  }

  function boot() {
    wireFormSubmitForms();
    bootDemoAndThanks();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.SVConfirm = {
    open: open,
    close: close,
    courier: function (booking) { open(courierOpts(booking)); },
    enquiry: function (info) { open(enquiryOpts(info)); },
    payment: function (info) { open(paymentOpts(info)); },
    demo: function (kind) { open(demoOpts(kind)); }
  };
})();

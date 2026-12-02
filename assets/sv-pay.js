/* Sarvadhara online payment helper (Razorpay Checkout).
     SVPay.checkout({ service, customer, lines, discount, ref })
       .then(r => r.invoice_no)
   SVPay.mount(el, opts) paints the payment step. Pass preview:true to show it without charging.
   The amount is computed by the Worker from the lines; no Razorpay secret is ever in the browser. */
(function () {
  'use strict';
  var API = 'https://sarvadhara-admin.sarvadhara.workers.dev';

  function post(path, body) {
    return fetch(API + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) { var e = new Error(d.error || 'HTTP ' + r.status); e.code = d.error; throw e; } return d; });
    });
  }
  function loadCheckout() {
    if (window.Razorpay) return Promise.resolve();
    return new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = 'https://checkout.razorpay.com/v1/checkout.js'; s.onload = res; s.onerror = function () { rej(new Error('checkout_unavailable')); }; document.head.appendChild(s);
    });
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; });
  }
  function rupees(n) {
    var x = Number(n);
    if (!isFinite(x)) return '₹0.00';
    return '₹' + x.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function totals(opts) {
    var lines = (opts && opts.lines) || [];
    var sub = 0, gst = 0, rateSet = {};
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i], qty = Number(l.qty) || 1, rate = Number(l.rate) || 0, g = Number(l.gst) || 0;
      sub += qty * rate;
      gst += qty * rate * g / 100;
      if (g) rateSet[String(g)] = true;
    }
    var disc = Number(opts && opts.discount) || 0;
    var rates = Object.keys(rateSet).map(Number);
    return { sub: sub, gst: gst, disc: disc, total: Math.max(0, sub + gst - disc), rates: rates };
  }
  function trustBlock(base) {
    base = (base || 'assets/pay-badges').replace(/\/$/, '');
    return '<div class="pay-trust" role="group" aria-label="Secure payment">' +
      '<div class="pay-trust__row">' +
        '<img class="pay-pci-icon" src="' + esc(base) + '/pci-gateway-badge.svg" width="36" height="40" alt="" />' +
        '<a class="pay-secured" href="https://razorpay.com/" target="_blank" rel="noopener">' +
          '<small>Secured by</small><strong>Razorpay</strong></a>' +
        '<img class="mark" src="' + esc(base) + '/visa.svg" alt="Visa" />' +
        '<img class="mark" src="' + esc(base) + '/mastercard.svg" alt="Mastercard" />' +
        '<img class="mark" src="' + esc(base) + '/rupay.svg" alt="RuPay" />' +
        '<img class="mark" src="' + esc(base) + '/upi-row.svg" alt="UPI" />' +
      '</div>' +
      '<p class="pay-pci-label">PCI DSS compliant payment gateway</p>' +
      '</div>';
  }
  function openRazorpay(o) {
    return loadCheckout().then(function () {
      return new Promise(function (resolve, reject) {
        var rz = new window.Razorpay({
          key: o.key_id, order_id: o.order_id, amount: o.amount, currency: o.currency, name: o.name, description: o.description, prefill: o.prefill,
          theme: { color: '#7A1F2B' },
          handler: function (resp) { post('/pay/verify', resp).then(resolve, reject); },
          modal: { ondismiss: function () { var e = new Error('dismissed'); e.code = 'dismissed'; reject(e); } },
        });
        rz.on && rz.on('payment.failed', function () { var e = new Error('payment_failed'); e.code = 'payment_failed'; reject(e); });
        rz.open();
      });
    });
  }
  function checkout(opts) {
    return post('/pay/order', opts).then(function (o) { return openRazorpay(o); });
  }
  function errorText(err) {
    var code = err && err.code;
    if (code === 'payments_not_live' || code === 'gateway_error' || code === 'checkout_unavailable') return 'We could not open the secure payment window. Please try again, or WhatsApp us on +91 99402 99543.';
    if (code === 'dismissed') return 'Payment was not completed.';
    if (code === 'payment_failed') return 'The payment could not be completed. Please try again, or WhatsApp us on +91 99402 99543.';
    if (code === 'slow_down') return 'Please wait a moment and try again.';
    return 'We could not start the payment. Please try again, or WhatsApp us on +91 99402 99543.';
  }

  var OVERLAY_HTML = '<div class="pay-secure-overlay" id="paySecureOverlay" hidden role="dialog" aria-modal="true" aria-labelledby="paySecureMsg">' +
    '<div class="pay-secure-stage">' +
      '<div class="ps-scene" aria-hidden="true">' +
        '<div class="ps-shield-3d">' +
          '<svg viewBox="0 0 80 92" xmlns="http://www.w3.org/2000/svg">' +
            '<defs>' +
              '<linearGradient id="psGold" x1="8" y1="4" x2="72" y2="88" gradientUnits="userSpaceOnUse">' +
                '<stop offset="0" stop-color="#F3E2B0"/>' +
                '<stop offset=".45" stop-color="#C9A24D"/>' +
                '<stop offset="1" stop-color="#8A6A2C"/>' +
              '</linearGradient>' +
              '<linearGradient id="psFace" x1="40" y1="12" x2="40" y2="82" gradientUnits="userSpaceOnUse">' +
                '<stop offset="0" stop-color="#9A2E3A"/>' +
                '<stop offset="1" stop-color="#5C1620"/>' +
              '</linearGradient>' +
            '</defs>' +
            '<path fill="url(#psGold)" d="M40 3.2 L73 16.2 V43.5 C73 65.5 56.8 81.2 40 88.8 C23.2 81.2 7 65.5 7 43.5 V16.2 Z"/>' +
            '<path fill="url(#psFace)" d="M40 9.2 L66.5 20 V43.2 C66.5 61.5 53.4 75.2 40 81.8 C26.6 75.2 13.5 61.5 13.5 43.2 V20 Z"/>' +
            '<path fill="none" stroke="#F3E2B0" stroke-width=".8" opacity=".55" d="M40 11 L64.8 21 V43 C64.8 60 52.4 73.2 40 79.6 C27.6 73.2 15.2 60 15.2 43 V21 Z"/>' +
          '</svg>' +
          '<div class="ps-lock"><span class="ps-shackle"></span><span class="ps-body"></span><span class="ps-keyhole"></span></div>' +
          '<div class="ps-sheen"></div>' +
          '<div class="ps-tick"><svg viewBox="0 0 46 46" xmlns="http://www.w3.org/2000/svg"><circle cx="23" cy="23" r="22" fill="#F4FFFD"/><circle cx="23" cy="23" r="22" fill="none" stroke="#0C7A70" stroke-width="2"/><path d="M13 23.5 l7 7.2 L33.5 16.5" fill="none" stroke="#0C7A70" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg></div>' +
        '</div>' +
      '</div>' +
      '<p class="ps-msg" id="paySecureMsg"></p>' +
      '<div class="ps-bar" aria-hidden="true"><span></span></div>' +
      '<button type="button" class="ps-retry" id="paySecureRetry">Retry</button>' +
    '</div>' +
  '</div>';

  function ensureOverlay(onRetry) {
    var el = document.getElementById('paySecureOverlay');
    if (!el) {
      document.body.insertAdjacentHTML('beforeend', OVERLAY_HTML);
      el = document.getElementById('paySecureOverlay');
    }
    var retry = el.querySelector('#paySecureRetry');
    retry.onclick = function () { if (typeof onRetry === 'function') onRetry(); };
    return el;
  }
  function resetOverlay(el) {
    el.hidden = false;
    el.className = 'pay-secure-overlay';
    el.querySelector('#paySecureMsg').textContent = '';
    void el.offsetWidth;
  }
  function hideOverlay(el) {
    if (!el) return;
    el.classList.remove('is-on');
    setTimeout(function () { el.hidden = true; el.className = 'pay-secure-overlay'; }, 320);
  }
  function showOverlayError(el, text) {
    el.classList.remove('is-connect');
    el.classList.add('is-on', 'is-in', 'is-locked', 'is-tick', 'is-error');
    el.querySelector('#paySecureMsg').textContent = text;
  }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function reducedMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  function playSecureTransition(el) {
    resetOverlay(el);
    var msg = el.querySelector('#paySecureMsg');
    var reduced = reducedMotion();
    el.classList.add('is-on');
    return wait(reduced ? 30 : 40).then(function () {
      el.classList.add('is-in');
      return wait(reduced ? 80 : 620);
    }).then(function () {
      el.classList.add('is-locked');
      return wait(reduced ? 80 : 480);
    }).then(function () {
      msg.textContent = 'Your payment is secured';
      el.classList.add('is-tick');
      return wait(reduced ? 450 : 700);
    }).then(function () {
      msg.textContent = 'Connecting to secure payment gateway…';
      el.classList.add('is-connect');
      return wait(reduced ? 400 : 700);
    });
  }
  /* For stills: show a named frame of the transition without playing it. */
  function showSecureFrame(step) {
    var el = ensureOverlay(function () {});
    resetOverlay(el);
    el.classList.add('is-on');
    var msg = el.querySelector('#paySecureMsg');
    if (step === 'spin' || step === 'in') {
      el.classList.add('is-in', 'is-frozen');
      msg.textContent = '';
    } else if (step === 'lock') {
      el.classList.add('is-in', 'is-locked', 'is-frozen');
      msg.textContent = '';
    } else if (step === 'tick') {
      el.classList.add('is-in', 'is-locked', 'is-tick', 'is-frozen');
      msg.textContent = 'Your payment is secured';
    } else if (step === 'connect') {
      el.classList.add('is-in', 'is-locked', 'is-tick', 'is-connect', 'is-frozen');
      msg.textContent = 'Connecting to secure payment gateway…';
    } else if (step === 'error') {
      showOverlayError(el, 'We could not open the secure payment window. Please try again, or WhatsApp us on +91 99402 99543.');
      el.classList.add('is-frozen');
    }
    return el;
  }

  function runPay(opts, btn, status) {
    btn.disabled = true;
    status.textContent = '';
    var overlay = ensureOverlay(function () { runPay(opts, btn, status); });
    var work = null;
    if (!opts.preview) {
      work = post('/pay/order', opts).then(function (o) {
        return loadCheckout().then(function () { return o; });
      });
    }
    playSecureTransition(overlay).then(function () {
      if (opts.preview) {
        hideOverlay(overlay);
        status.textContent = 'This is a preview of the payment step. No charge has been made.';
        btn.disabled = false;
        return;
      }
      return work.then(function (o) {
        hideOverlay(overlay);
        return openRazorpay(o).then(function (r) {
          status.textContent = r && r.invoice_no ? ('Payment received. Invoice ' + r.invoice_no + '.') : 'Payment received. Thank you.';
          btn.textContent = 'Paid';
          if (window.SVConfirm) {
            SVConfirm.payment({
              invoice_no: r && r.invoice_no,
              ref: opts.ref || opts.reference
            });
          }
        });
      }).catch(function (err) {
        if (err && err.code === 'dismissed') {
          hideOverlay(overlay);
          status.textContent = errorText(err);
          btn.disabled = false;
          return;
        }
        showOverlayError(overlay, errorText(err));
        btn.disabled = false;
      });
    });
  }

  function mount(el, opts) {
    if (!el) return;
    opts = opts || {};
    var termsHref = opts.termsHref || 'terms.html';
    var t = totals(opts);
    var ref = opts.ref || opts.reference || '';
    var rows = '<div class="pay-row"><span>Service</span><span>' + esc(opts.service || 'Payment') + '</span></div>';
    if (ref) rows += '<div class="pay-row"><span>Reference</span><span>' + esc(ref) + '</span></div>';
    if (t.sub) rows += '<div class="pay-row"><span>Subtotal</span><span>' + rupees(t.sub) + '</span></div>';
    if (t.gst) {
      var gstLabel = t.rates.length === 1 ? ('GST (' + t.rates[0] + '%)') : 'GST';
      rows += '<div class="pay-row"><span>' + gstLabel + '</span><span>' + rupees(t.gst) + '</span></div>';
    }
    if (t.disc) rows += '<div class="pay-row"><span>Discount</span><span>− ' + rupees(t.disc) + '</span></div>';
    el.innerHTML = '<div class="pay-step">' +
      '<section class="pay-summary" aria-label="Order summary">' +
        '<h2>Order summary</h2>' +
        rows +
        '<div class="pay-total"><span>Amount payable</span><strong>' + rupees(t.total) + '</strong></div>' +
      '</section>' +
      (opts.noButton ? '' : '<button type="button" class="pay-btn" id="svPayBtn">Pay ' + rupees(t.total) + '</button>') +
      trustBlock(opts.badgeBase) +
      '<p class="pay-privacy">We never store your card details.</p>' +
      '<p class="pay-terms"><a href="' + esc(termsHref) + '">Terms and Conditions</a></p>' +
      '<p class="pay-status" id="svPayStatus" role="status"></p>' +
      '</div>';
    var btn = el.querySelector('#svPayBtn');
    var status = el.querySelector('#svPayStatus');
    if (btn) btn.addEventListener('click', function () { runPay(opts, btn, status); });
  }
  window.SVPay = { checkout: checkout, mount: mount, trustBlock: trustBlock, totals: totals, showSecureFrame: showSecureFrame, config: function () { return fetch(API + '/pay/config').then(function (r) { return r.json(); }); } };
})();

/* Sarvadhara online payment helper (Razorpay Checkout).
     SVPay.checkout({ service, customer:{name,phone,email}, lines:[{desc,ref,qty,rate,gst}], discount:0 })
       .then(r => r.invoice_no)
   SVPay.mount(el, opts) paints the payment step (amount, Pay button, trust block) and, when
   the customer taps Pay, runs checkout. Pass preview:true to show the step without charging.
   The amount is computed by the Worker from the lines; no Razorpay secret is ever in the browser. */
(function () {
  'use strict';
  var API = 'https://sarvadhara-admin.sarvadhara.workers.dev';
  var LOCK = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>';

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
  function lineTotal(l) {
    var qty = Number(l.qty) || 1, rate = Number(l.rate) || 0, gst = Number(l.gst) || 0;
    return qty * rate * (1 + gst / 100);
  }
  function estimateTotal(opts) {
    var lines = (opts && opts.lines) || [];
    var sum = 0;
    for (var i = 0; i < lines.length; i++) sum += lineTotal(lines[i]);
    var disc = Number(opts && opts.discount) || 0;
    return Math.max(0, sum - disc);
  }
  function trustBlock(base) {
    base = (base || 'assets/pay-badges').replace(/\/$/, '');
    return '<div class="pay-secure" role="group" aria-label="Secure payment">' +
      '<p class="pay-secure__msg">' + LOCK +
      '<span>Secure payment · PCI DSS compliant gateway (Razorpay). We never store your card details.</span></p>' +
      '<div class="pay-secure__marks">' +
      '<a href="https://razorpay.com/" target="_blank" rel="noopener" title="Payments Powered by Razorpay">' +
      '<img class="rz" src="' + esc(base) + '/razorpay-badge-light.png" width="226" height="91" alt="Payments Powered by Razorpay" /></a>' +
      '<img src="' + esc(base) + '/visa.svg" alt="Visa" width="80" height="26" />' +
      '<img src="' + esc(base) + '/mastercard.svg" alt="Mastercard" width="48" height="30" />' +
      '<img src="' + esc(base) + '/rupay.svg" alt="RuPay" width="80" height="26" />' +
      '<img src="' + esc(base) + '/upi.svg" alt="UPI" width="70" height="26" />' +
      '</div></div>';
  }
  function checkout(opts) {
    return post('/pay/order', opts).then(function (o) {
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
    });
  }
  function errorText(err) {
    var code = err && err.code;
    if (code === 'payments_not_live' || code === 'gateway_error') return 'Online payment is not available just now. Please pay by UPI or bank transfer, or WhatsApp us on +91 99402 99543.';
    if (code === 'dismissed') return 'Payment was not completed.';
    if (code === 'payment_failed') return 'The payment could not be completed. Please try again, or WhatsApp us on +91 99402 99543.';
    if (code === 'slow_down') return 'Please wait a moment and try again.';
    return 'We could not start the payment. Please try again, or WhatsApp us on +91 99402 99543.';
  }
  function mount(el, opts) {
    if (!el) return;
    opts = opts || {};
    var termsHref = opts.termsHref || 'terms.html';
    var total = estimateTotal(opts);
    var lines = opts.lines || [];
    var cust = opts.customer || {};
    var list = lines.map(function (l) {
      return '<li><span>' + esc(l.desc || opts.service || 'Item') + '</span><span>' + rupees(lineTotal(l)) + '</span></li>';
    }).join('');
    var who = [cust.name, cust.phone].filter(Boolean).join(' · ');
    el.innerHTML = '<div class="pay-step">' +
      '<p class="pay-step__svc">' + esc(opts.service || 'Payment') + '</p>' +
      '<p class="pay-step__amt">' + rupees(total) + '</p>' +
      (list ? '<ul class="pay-step__lines">' + list + '</ul>' : '') +
      (who ? '<p class="pay-step__cust">' + esc(who) + '</p>' : '') +
      '<button type="button" class="pay-step__btn" id="svPayBtn">Pay ' + rupees(total) + '</button>' +
      trustBlock(opts.badgeBase) +
      '<p class="pay-step__note">By paying, you agree to our <a href="' + esc(termsHref) + '">Terms and Conditions</a>.</p>' +
      '<p class="pay-step__status" id="svPayStatus" role="status"></p>' +
      '</div>';
    var btn = el.querySelector('#svPayBtn');
    var status = el.querySelector('#svPayStatus');
    btn.addEventListener('click', function () {
      if (opts.preview) {
        status.textContent = 'This is a preview of the payment step. No charge has been made.';
        return;
      }
      btn.disabled = true;
      status.textContent = 'Opening the secure payment window…';
      checkout(opts).then(function (r) {
        status.textContent = r && r.invoice_no ? ('Payment received. Invoice ' + r.invoice_no + '.') : 'Payment received. Thank you.';
        btn.textContent = 'Paid';
      }).catch(function (err) {
        btn.disabled = false;
        status.textContent = errorText(err);
      });
    });
  }
  window.SVPay = { checkout: checkout, mount: mount, trustBlock: trustBlock, config: function () { return fetch(API + '/pay/config').then(function (r) { return r.json(); }); } };
})();

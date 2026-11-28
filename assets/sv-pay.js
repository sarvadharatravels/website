/* Sarvadhara online payment helper (Razorpay Checkout). Not wired to any page yet; call it from the live booking flow:
     SVPay.checkout({ service:'Flight ticket', customer:{name,phone,email}, lines:[{desc,ref,qty,rate,gst}], discount:0 })
       .then(r => r.invoice_no)   // invoice is created on the server the moment Razorpay confirms the payment
   The amount is computed by the Worker from the lines; no Razorpay secret is ever in the browser (only the public key id comes back from /pay/order). */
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
  window.SVPay = { checkout: checkout, config: function () { return fetch(API + '/pay/config').then(function (r) { return r.json(); }); } };
})();

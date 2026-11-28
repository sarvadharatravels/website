/* Sarvadhara admin: payments + invoices panel. Shared by sarvadharatravels.in/admin/ and web.sarvadharasai.in/admin/.
   Needs: assets/sv-terms.js (T&C text published on the site) loaded first, and an api(path, opts) function that adds the admin session.
   Every rendered invoice includes the T&C block for its business; rendering refuses to run without it. */
(function () {
  'use strict';
  var esc = function (t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var inr = function (n) { return '₹' + (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var dmy = function (iso) { if (!iso) return '—'; var p = String(iso).slice(0, 10).split('-'); return p[2] + '/' + p[1] + '/' + p[0]; };
  var fmt = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true });
  var ist = function (ts) { return fmt.format(new Date(ts)) + ' IST'; };
  var todayIST = function () { return new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10); };
  var BIZ = { travels: 'Sarvadhara Travels', enterprises: 'SarvadharaSai Enterprises' };
  var ERR = { lines_required: 'Add at least one line item.', line_description_required: 'Every line needs a description.', bad_line_amount: 'Check quantity and rate on each line.',
    bad_gst_rate: 'Pick a valid GST rate.', customer_name_required: 'Enter the customer name.', bad_email: 'The customer email looks wrong.', bad_customer_gstin: 'Customer GSTIN looks wrong (15 characters).',
    discount_too_large: 'Discount is larger than the subtotal.', total_must_be_positive: 'Total must be more than zero.', payment_mode_required: 'Choose how the payment was received.',
    online_payment_confirms_itself: 'This online payment confirms itself once Razorpay reports it.', already_invoiced: 'This payment already has an invoice.', simulate_disabled_in_live_mode: 'Test payments are switched off in live mode.' };

  function words(amount) {
    var ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    var tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    var two = function (n) { return n < 20 ? ones[n] : tens[Math.floor(n / 10)] + (n % 10 ? ' ' + ones[n % 10] : ''); };
    var three = function (n) { var h = Math.floor(n / 100), r = n % 100; return (h ? ones[h] + ' Hundred' + (r ? ' ' : '') : '') + (r ? two(r) : ''); };
    amount = Math.round((Number(amount) || 0) * 100) / 100; var rup = Math.floor(amount), pa = Math.round((amount - rup) * 100);
    if (!rup && !pa) return 'Zero Rupees Only';
    var out = '', cr = Math.floor(rup / 1e7); rup %= 1e7; var la = Math.floor(rup / 1e5); rup %= 1e5; var th = Math.floor(rup / 1e3); rup %= 1e3;
    if (cr) out += three(cr) + ' Crore '; if (la) out += three(la) + ' Lakh '; if (th) out += three(th) + ' Thousand '; if (rup) out += three(rup) + ' ';
    out = out.trim() ? out.trim() + ' Rupees' : ''; if (pa) out += (out ? ' and ' : '') + two(pa) + ' Paise';
    return (out || 'Zero Rupees') + ' Only';
  }

  var INV_CSS = [
    ':root{--maroon:#7A1F2B;--gold:#c9a24d;--gold-deep:#a6853a;--ink:#1a1214;--soft:#3d3336;--muted:#6a6064;--line:#e8dfd0;--cream:#faf7f2}',
    '*{box-sizing:border-box}html,body{margin:0;background:#fff;color:var(--ink);font:13px/1.5 Manrope,"Segoe UI",system-ui,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}',
    '.page{max-width:820px;margin:0 auto;padding:26px 30px;position:relative}',
    '.head{display:flex;justify-content:space-between;gap:20px;border-bottom:3px solid var(--gold);padding-bottom:14px}',
    '.brand{display:flex;gap:14px;align-items:center}.brand img{height:92px;width:auto}',
    '.brand h1{font:600 22px/1.15 "Playfair Display",Georgia,serif;color:var(--maroon);margin:0}.brand p{margin:1px 0;color:var(--muted);font-size:11.5px}',
    '.meta{text-align:right}.meta h2{font:600 26px "Playfair Display",Georgia,serif;letter-spacing:.06em;color:var(--maroon);margin:0}',
    '.meta table{margin-left:auto;font-size:12.5px;margin-top:6px}.meta td{padding:1px 0 1px 12px}.meta td:first-child{color:var(--muted)}',
    '.stamp{display:inline-block;margin-top:8px;border:2px solid #1f7a4d;color:#1f7a4d;border-radius:6px;padding:2px 12px;font-weight:800;letter-spacing:.14em;transform:rotate(-4deg)}',
    '.stamp.void{border-color:#a1172b;color:#a1172b}',
    '.test{background:#fff3cd;border:1px dashed #a6853a;color:#6b4e00;text-align:center;padding:6px;font-weight:800;letter-spacing:.08em;margin:10px 0;border-radius:6px;font-size:12px}',
    '.two{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin:16px 0}.two h3{font-size:10.5px;letter-spacing:.16em;text-transform:uppercase;color:var(--gold-deep);margin:0 0 4px}',
    '.two p{margin:1px 0}',
    'table.l{width:100%;border-collapse:collapse;margin-top:6px}table.l th{background:var(--maroon);color:#fff;text-align:left;font-size:10.5px;letter-spacing:.08em;text-transform:uppercase;padding:7px 8px}',
    'table.l td{padding:8px;border-bottom:1px solid var(--line);vertical-align:top}.r{text-align:right}.sm{font-size:11px;color:var(--muted)}',
    '.tot{margin-left:auto;width:300px;margin-top:10px}.tot div{display:flex;justify-content:space-between;padding:3px 0}',
    '.tot .g{border-top:2px solid var(--gold);margin-top:4px;padding-top:6px;font:600 17px "Playfair Display",Georgia,serif;color:var(--maroon)}',
    '.words{margin:10px 0;color:var(--soft);font-style:italic}.box{background:var(--cream);border:1px solid var(--line);border-radius:8px;padding:10px 12px;margin-top:12px}',
    '.foot{margin-top:18px;border-top:1px solid var(--line);padding-top:8px;color:var(--muted);font-size:11px}',
    '.terms{page-break-before:always;break-before:page;padding:26px 30px;max-width:820px;margin:0 auto}',
    '.terms h2{font:600 15px "Playfair Display",Georgia,serif;color:var(--maroon);margin:14px 0 4px}.terms h3{font-size:12.5px;color:var(--maroon);margin:10px 0 3px}',
    '.terms p,.terms li{font-size:11px;line-height:1.45;color:var(--soft);margin:3px 0}.terms ul{list-style:none;padding:0;margin:4px 0}',
    '.terms .tnc-title{font:600 18px "Playfair Display",Georgia,serif;color:var(--maroon);margin:0 0 4px}.terms .tnc-sub{color:var(--muted)}',
    '.tnc-agent-banner{border:2px solid var(--gold);background:rgba(201,162,77,.12);color:var(--maroon);border-radius:8px;padding:8px;margin:0 0 10px;text-align:center;letter-spacing:.04em;text-transform:uppercase;display:flex;flex-direction:column;gap:2px;font-size:12px}',
    '.tnc-important{background:var(--cream);border-left:4px solid var(--maroon);padding:7px 10px;margin:0 0 10px}',
    '.tnc-agent-repeat{border:1px dashed var(--gold);background:rgba(122,31,43,.05);text-align:center;letter-spacing:.03em;text-transform:uppercase;font-size:10.5px;padding:3px;margin-top:6px}',
    '.terms section{margin-bottom:6px}.tsrc{color:var(--muted);font-size:10.5px;margin-bottom:8px}',
    '@page{size:A4;margin:12mm}@media print{.page,.terms{padding:0;max-width:none}}'
  ].join('\n');

  function termsFor(data) {
    var key = data && data.terms && data.terms.key, T = window.SV_TERMS && window.SV_TERMS[key];
    if (!T || !T.html) throw new Error('Terms and conditions text is missing for this invoice. It cannot be shown without it.');
    return T;
  }
  function invoiceHTML(d, logo) {
    var T = termsFor(d), c = d.customer || {}, i = d.issuer || {}, pay = d.payment || {};
    var rows = (d.lines || []).map(function (l, n) {
      return '<tr><td>' + (n + 1) + '</td><td>' + esc(l.desc) + (l.ref ? '<div class="sm">Ref / PNR: ' + esc(l.ref) + '</div>' : '') + '</td><td class="r">' + esc(l.qty) + '</td><td class="r">' + inr(l.rate) + '</td><td class="r">' + l.gst + '%</td><td class="r">' + inr(l.base) + '</td></tr>';
    }).join('');
    var tax = d.taxMode === 'igst' ? '<div><span>IGST</span><span>' + inr(d.igst) + '</span></div>' : '<div><span>CGST</span><span>' + inr(d.cgst) + '</span></div><div><span>SGST</span><span>' + inr(d.sgst) + '</span></div>';
    var voided = d.voided ? '<span class="stamp void">VOID</span>' : '<span class="stamp">PAID</span>';
    var src = T.source ? '<p class="tsrc">Source: ' + esc(T.source) + ' · ' + esc(T.version) + '</p>' : '';
    return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Invoice ' + esc(d.no) + ' · ' + esc(i.name) + '</title>' +
      '<link href="https://fonts.googleapis.com/css2?family=Playfair+Display:wght@500;600&family=Manrope:wght@400;600;700;800&display=swap" rel="stylesheet"><style>' + INV_CSS + '</style></head><body>' +
      '<div class="page"><div class="head"><div class="brand">' + (logo ? '<img src="' + esc(logo) + '" alt="">' : '') + '<div><h1>' + esc(i.name) + '</h1><p>' + esc(i.line) + '</p><p>GSTIN: ' + esc(i.gstin) + ' · Udyam: ' + esc(i.udyam) + '</p><p>' + esc(i.area) + '</p><p>' + esc(i.email) + ' · ' + esc(i.phone) + '</p></div></div>' +
      '<div class="meta"><h2>TAX INVOICE</h2><table><tr><td>Invoice no.</td><td><b>' + esc(d.no) + '</b></td></tr><tr><td>Date</td><td>' + dmy(d.date) + '</td></tr><tr><td>Service</td><td>' + esc(d.service) + '</td></tr></table>' + voided + '</div></div>' +
      (d.test ? '<div class="test">TEST ENTRY · not a real tax invoice</div>' : '') +
      '<div class="two"><div><h3>Billed to</h3><p><b>' + esc(c.name) + '</b></p>' + (c.address ? '<p>' + esc(c.address) + '</p>' : '') + (c.phone ? '<p>' + esc(c.phone) + '</p>' : '') + (c.email ? '<p>' + esc(c.email) + '</p>' : '') + (c.gstin ? '<p>GSTIN: ' + esc(c.gstin) + '</p>' : '') + '</div>' +
      '<div><h3>Payment</h3><p>Status: <b>' + esc(pay.status || 'Paid') + '</b></p><p>Mode: ' + esc(pay.mode || '—') + '</p>' + (pay.reference ? '<p>Reference: ' + esc(pay.reference) + '</p>' : '') + '<p>Paid on: ' + dmy(new Date((pay.paid_ts || d.ts) + 5.5 * 3600e3).toISOString()) + '</p></div></div>' +
      '<table class="l"><thead><tr><th>#</th><th>Description</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">GST</th><th class="r">Amount</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<div class="tot"><div><span>Subtotal</span><span>' + inr(d.subtotal) + '</span></div>' + (d.discount ? '<div><span>Discount</span><span>− ' + inr(d.discount) + '</span></div>' : '') + tax +
      '<div class="g"><span>Total</span><span>' + inr(d.total) + '</span></div><div><span>Paid</span><span>' + inr(d.paid) + '</span></div><div><span>Balance due</span><span>' + inr(d.balance) + '</span></div></div>' +
      '<p class="words">' + esc(words(d.total)) + '</p>' + (d.notes ? '<div class="box"><b>Notes:</b> ' + esc(d.notes) + '</div>' : '') +
      '<div class="foot">Terms and conditions are on the following page(s) and form part of this invoice. Thank you for choosing ' + esc(i.name) + '.</div></div>' +
      '<div class="terms">' + (T.html.indexOf('tnc-title') < 0 ? '<h2 class="tnc-title">' + esc(T.title) + '</h2>' : '') + src + T.html + '</div></body></html>';
  }

  var logoCache = {};
  function logoData(url) {
    if (!url) return Promise.resolve('');
    if (logoCache[url]) return Promise.resolve(logoCache[url]);
    return fetch(url).then(function (r) { return r.blob(); }).then(function (b) {
      return new Promise(function (res) { var fr = new FileReader(); fr.onload = function () { logoCache[url] = fr.result; res(fr.result); }; fr.onerror = function () { res(url); }; fr.readAsDataURL(b); });
    }).catch(function () { return url; });
  }

  var CSS = '.svi h2{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.svi .seg{display:inline-flex;background:#fff;border:1px solid var(--line);border-radius:999px;padding:3px;margin-left:auto}' +
    '.svi .seg button{border:0;background:none;padding:7px 14px;border-radius:999px;font-weight:700;font-size:.78rem;cursor:pointer;color:var(--ink-soft)}.svi .seg button.on{background:var(--maroon);color:#fff}' +
    '.svi .sub2{font:600 1.05rem var(--display,Georgia);color:var(--maroon);margin:22px 0 8px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}' +
    '.svi .pill{font:800 .64rem var(--font);letter-spacing:.1em;text-transform:uppercase;border-radius:999px;padding:3px 9px;border:1px solid var(--line);background:#fff;color:var(--muted)}' +
    '.svi .pill:empty{display:none}.svi .pill.test{border-color:var(--gold);background:#fff7e3;color:#8a6a1f}.svi .pill.live{border-color:#1f7a4d;color:#1f7a4d}.svi .pill.void{border-color:#a1172b;color:#a1172b}' +
    '.svi-modal{position:fixed;inset:0;background:rgba(26,18,20,.55);z-index:50;display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:24px 12px}' +
    '.svi-box{background:var(--paper,#fffdf8);border:1px solid var(--gold);border-radius:18px;width:min(760px,100%);padding:20px;box-shadow:0 24px 70px rgba(0,0,0,.3)}.svi-box.wide{width:min(900px,100%)}' +
    '.svi-box h3{font:600 1.3rem var(--display,Georgia);color:var(--maroon);margin:0 0 12px}' +
    '.svi-g{display:grid;grid-template-columns:1fr 1fr;gap:10px}.svi-g .full{grid-column:1/-1}.svi-f{display:flex;flex-direction:column;gap:4px;font-size:.72rem;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}' +
    '.svi-f input,.svi-f select,.svi-f textarea{font:500 .9rem var(--font);text-transform:none;letter-spacing:0;color:var(--ink);border:1px solid var(--line);border-radius:9px;padding:9px 10px;background:#fff;width:100%}' +
    '.svi-lines{width:100%;border-collapse:collapse;margin-top:4px}.svi-lines td,.svi-lines th{padding:4px 3px;font-size:.7rem;text-align:left;color:var(--muted);text-transform:uppercase}.svi-lines input,.svi-lines select{width:100%;border:1px solid var(--line);border-radius:8px;padding:7px;font:500 .84rem var(--font);background:#fff}' +
    '.svi-sum{background:#f6efe2;border-radius:12px;padding:10px 14px;margin-top:10px;font-size:.88rem}.svi-sum div{display:flex;justify-content:space-between;padding:2px 0}.svi-sum .g{font:600 1.15rem var(--display,Georgia);color:var(--maroon);border-top:1px solid var(--gold);margin-top:4px;padding-top:6px}' +
    '.svi-row{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;margin-top:14px}.svi-err{color:#a1172b;font-size:.84rem;min-height:1.2em;margin-top:8px}' +
    '.svi-frame{width:100%;height:68vh;border:1px solid var(--line);border-radius:10px;background:#fff}' +
    '.svi-radio{display:flex;gap:16px;flex-wrap:wrap;font-size:.88rem;font-weight:600;color:var(--ink-soft);text-transform:none;letter-spacing:0}' +
    '@media(max-width:620px){.svi-g{grid-template-columns:1fr}.svi-lines{display:block;overflow-x:auto}}';

  function mount(root, opts) {
    var api = opts.api, scope = opts.business || '', cfg = null, pays = [], invs = [], q = '';
    var logos = opts.logos || {};
    if (!document.getElementById('svi-css')) { var st = document.createElement('style'); st.id = 'svi-css'; st.textContent = CSS; document.head.appendChild(st); }
    root.classList.add('svi');
    root.innerHTML = '<h2>Payments &amp; invoices <span class="pill" id="sviMode"></span><span class="seg" id="sviScope"></span></h2>' +
      '<div class="tools"><button class="btn pri" id="sviNew">＋ New invoice</button><button class="btn" id="sviSim" hidden>Simulate test payment</button><button class="btn" id="sviRefresh">↻ Refresh</button></div>' +
      '<div class="sub2">Payments waiting for “Mark paid” <span class="pill" id="sviPendN"></span></div><div id="sviPend"></div>' +
      '<div class="sub2">Invoices</div><div class="tools"><input type="search" id="sviQ" placeholder="Search invoice no., customer, service…"><button class="btn" id="sviCsv">⬇ CSV</button></div><div id="sviInv"></div>' +
      '<p class="note">An invoice is created automatically when a payment succeeds: online payments (Razorpay) instantly, and offline payments (UPI, bank transfer, cash) when you press Mark paid. Each invoice carries the terms and conditions of its business. Numbers run in order per business and financial year. Use Print / Save PDF to get a PDF, or Download for a copy of the page.</p>';
    var $ = function (id) { return root.querySelector('#' + id); };

    function modal(html, wide) {
      var m = document.createElement('div'); m.className = 'svi-modal'; m.innerHTML = '<div class="svi-box' + (wide ? ' wide' : '') + '" role="dialog" aria-modal="true">' + html + '</div>';
      document.body.appendChild(m); m.addEventListener('mousedown', function (e) { if (e.target === m) m.remove(); }); return m;
    }
    var errText = function (e) { return ERR[e.message] || 'Could not complete that. Please check the details and try again.'; };
    var call = function (path, method, body) { return api(path, { method: method || 'GET', body: body }).catch(function (e) { if (e.data && e.data.error) throw new Error(e.data.error); throw e; }); };

    function renderScope() {
      $('sviScope').innerHTML = [['travels', 'Travels'], ['enterprises', 'Enterprises'], ['', 'Both']].map(function (s) { return '<button data-s="' + s[0] + '" class="' + (scope === s[0] ? 'on' : '') + '">' + s[1] + '</button>'; }).join('');
    }
    function renderMode() {
      if (!cfg) return; var m = $('sviMode');
      m.className = 'pill ' + (cfg.mode === 'live' ? 'live' : cfg.mode === 'test' ? 'test' : '');
      m.textContent = cfg.mode === 'live' ? 'Razorpay live' : cfg.mode === 'test' ? 'Razorpay test mode' : 'Razorpay not connected yet · offline payments work';
      $('sviSim').hidden = !cfg.simulate_allowed;
    }
    var qs = function () { return scope ? '?business=' + scope : ''; };
    function load() {
      return Promise.all([cfg ? Promise.resolve(cfg) : call('/admin/pay/status'), call('/admin/payments' + qs() + (qs() ? '&' : '?') + 'status=pending'), call('/admin/invoices' + qs())]).then(function (r) {
        cfg = r[0]; pays = r[1].payments; invs = r[2].invoices; renderMode(); renderPays(); renderInvs();
      }).catch(function (e) { if (e.message !== 'unauthorized') $('sviInv').innerHTML = '<div class="empty">Could not load payments and invoices. Tap Refresh.</div>'; });
    }
    function renderPays() {
      $('sviPendN').textContent = pays.length ? pays.length + ' open' : '';
      if (!pays.length) { $('sviPend').innerHTML = '<div class="empty">Nothing waiting. Add a payment with “New invoice” and choose “Not paid yet”, or bookings with an amount will appear here.</div>'; return; }
      $('sviPend').innerHTML = '<table class="tbl"><thead><tr><th>Date (IST)</th><th>Ref</th><th>Customer</th><th>Service</th><th>Amount</th><th>Actions</th></tr></thead><tbody>' + pays.map(function (p) {
        return '<tr><td data-l="Date">' + esc(ist(p.ts)) + '</td><td data-l="Ref">' + esc(p.ref) + (p.test ? ' <span class="pill test">test</span>' : '') + '<span class="sub">' + esc(BIZ[p.business]) + '</span></td><td data-l="Customer">' + esc(p.customer.name) + '<span class="sub">' + esc(p.customer.phone || '') + '</span></td><td data-l="Service"><span class="tag">' + esc(p.service) + '</span></td><td data-l="Amount"><b>' + inr(p.amount) + '</b></td>' +
          '<td data-l="Actions"><div class="acts"><button class="btn pri sm" data-paid="' + p.id + '">Mark paid</button><button class="btn sm del" data-cancel="' + p.id + '">Cancel</button></div></td></tr>';
      }).join('') + '</tbody></table>';
    }
    function filtered() { var t = q.trim().toLowerCase(); return t ? invs.filter(function (i) { return (i.no + ' ' + i.customer_name + ' ' + i.service).toLowerCase().indexOf(t) >= 0; }) : invs; }
    function renderInvs() {
      var list = filtered();
      if (!list.length) { $('sviInv').innerHTML = '<div class="empty">No invoices yet. They appear here as soon as a payment is received.</div>'; return; }
      $('sviInv').innerHTML = '<table class="tbl"><thead><tr><th>Invoice</th><th>Date (IST)</th><th>Customer</th><th>Service</th><th>Total</th><th>Actions</th></tr></thead><tbody>' + list.map(function (i) {
        return '<tr><td data-l="Invoice"><b>' + esc(i.no) + '</b>' + (i.test ? ' <span class="pill test">test</span>' : '') + (i.status === 'void' ? ' <span class="pill void">void</span>' : '') + '<span class="sub">' + esc(BIZ[i.business]) + '</span></td><td data-l="Date">' + esc(ist(i.ts)) + '</td><td data-l="Customer">' + esc(i.customer_name) + '</td><td data-l="Service"><span class="tag">' + esc(i.service) + '</span></td><td data-l="Total"><b>' + inr(i.total) + '</b></td>' +
          '<td data-l="Actions"><div class="acts"><button class="btn pri sm" data-view="' + i.id + '">View</button><button class="btn sm" data-print="' + i.id + '">Print / PDF</button><button class="btn sm" data-dl="' + i.id + '">Download</button></div></td></tr>';
      }).join('') + '</tbody></table>';
    }

    // ---- invoice viewer ----
    function fileName(d) { return String(d.no).replace(/[^A-Za-z0-9_-]+/g, '-') + '.html'; }
    function getHtml(id) {
      return call('/admin/invoice/' + id).then(function (r) { var d = r.invoice.data; return logoData(logos[d.business]).then(function (lg) { return { inv: r.invoice, html: invoiceHTML(d, lg) }; }); });
    }
    function viewInvoice(id, autoPrint) {
      getHtml(id).then(function (r) {
        var inv = r.inv, m = modal('<h3>Invoice ' + esc(inv.no) + '</h3><iframe class="svi-frame" id="sviFrame" title="Invoice"></iframe><div class="svi-row"><button class="btn" data-x="close">Close</button>' +
          (inv.status !== 'void' ? '<button class="btn del" data-x="void">Void</button>' : '') + (inv.test ? '<button class="btn del" data-x="del">Delete test invoice</button>' : '') +
          '<button class="btn" data-x="dl">Download</button><button class="btn pri" data-x="print">Print / Save PDF</button></div>', true);
        var fr = m.querySelector('iframe'); fr.srcdoc = r.html;
        var doPrint = function () { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (_) { alert('Printing is not available here. Use Download instead.'); } };
        if (autoPrint) fr.addEventListener('load', function () { setTimeout(doPrint, 400); }, { once: true });
        m.addEventListener('click', function (e) {
          var x = e.target.closest('[data-x]'); if (!x) return; var a = x.dataset.x;
          if (a === 'close') m.remove(); if (a === 'print') doPrint(); if (a === 'dl') download(inv, r.html);
          if (a === 'void') { var why = prompt('Void invoice ' + inv.no + '? It stays in the number series, marked VOID. Reason (optional):'); if (why === null) return; call('/admin/invoice/' + inv.id + '/void', 'POST', { reason: why }).then(function () { m.remove(); load(); }).catch(function (er) { alert(errText(er)); }); }
          if (a === 'del') { if (!confirm('Delete this TEST invoice permanently?')) return; call('/admin/invoice/' + inv.id, 'DELETE').then(function () { m.remove(); load(); }).catch(function (er) { alert(errText(er)); }); }
        });
      }).catch(function (e) { if (e.message !== 'unauthorized') alert(e.message && e.message.indexOf('Terms') === 0 ? e.message : 'Could not open the invoice.'); });
    }
    function download(inv, html) {
      var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' })); a.download = fileName(inv.data); document.body.appendChild(a); a.click(); a.remove();
    }

    // ---- mark paid ----
    function markPaid(id) {
      var p = pays.filter(function (x) { return x.id === id; })[0]; if (!p) return;
      var m = modal('<h3>Mark paid · ' + esc(p.customer.name) + ' · ' + inr(p.amount) + '</h3><div class="svi-g"><label class="svi-f">How was it paid?<select id="mp_mode">' + ['UPI', 'Bank transfer', 'Cash', 'Card', 'Cheque', 'Other'].map(function (x) { return '<option>' + x + '</option>'; }).join('') + '</select></label>' +
        '<label class="svi-f">Payment date<input type="date" id="mp_date" value="' + todayIST() + '" max="' + todayIST() + '"></label><label class="svi-f full">Reference (UPI ref / UTR / receipt no.)<input id="mp_ref" maxlength="80"></label></div><div class="svi-err" id="mp_err"></div>' +
        '<div class="svi-row"><button class="btn" data-x="close">Cancel</button><button class="btn pri" data-x="ok">Mark paid and create invoice</button></div>');
      m.addEventListener('click', function (e) {
        var x = e.target.closest('[data-x]'); if (!x) return; if (x.dataset.x === 'close') return m.remove();
        x.disabled = true;
        call('/admin/payment/' + id + '/paid', 'POST', { mode: m.querySelector('#mp_mode').value, reference: m.querySelector('#mp_ref').value, date: m.querySelector('#mp_date').value }).then(function (r) { m.remove(); load().then(function () { viewInvoice(r.invoice.id); }); })
          .catch(function (er) { x.disabled = false; m.querySelector('#mp_err').textContent = errText(er); });
      });
    }

    // ---- new invoice / simulate ----
    function newInvoice(simulate) {
      var biz = scope || 'travels';
      var m = modal('<h3>' + (simulate ? 'Simulate a test payment' : 'New invoice') + '</h3>' + (simulate ? '<p class="note" style="margin-top:-6px">Runs the same payment-confirmed path as Razorpay, in test mode. The invoice is numbered TEST-… and can be deleted.</p>' : '') +
        '<div class="svi-g"><label class="svi-f">Business<select id="ni_biz"><option value="travels">Sarvadhara Travels</option><option value="enterprises">SarvadharaSai Enterprises</option></select></label><label class="svi-f">Service<select id="ni_svc"></select></label>' +
        '<label class="svi-f">Customer name<input id="ni_name" maxlength="120" autocomplete="off"></label><label class="svi-f">Phone<input id="ni_phone" maxlength="40" inputmode="tel" autocomplete="off"></label>' +
        '<label class="svi-f">Email (optional)<input id="ni_email" maxlength="160" autocomplete="off"></label><label class="svi-f">Customer GSTIN (optional)<input id="ni_gstin" maxlength="15" autocomplete="off"></label>' +
        '<label class="svi-f full">Billing address (optional)<input id="ni_addr" maxlength="300" autocomplete="off"></label></div>' +
        '<div class="sub2" style="margin-top:14px">Line items <span id="ni_presets"></span></div><table class="svi-lines"><thead><tr><th>Description</th><th style="width:90px">Ref / PNR</th><th style="width:54px">Qty</th><th style="width:96px">Rate ₹</th><th style="width:74px">GST</th><th style="width:26px"></th></tr></thead><tbody id="ni_lines"></tbody></table>' +
        '<button class="btn sm" id="ni_add" style="margin-top:6px">＋ Add line</button>' +
        '<div class="svi-g" style="margin-top:10px"><label class="svi-f">Discount ₹<input id="ni_disc" type="number" min="0" step="0.01" value="0"></label><label class="svi-f">Tax split<select id="ni_tax"><option value="cgst">CGST + SGST (Tamil Nadu)</option><option value="igst">IGST (other state)</option></select></label>' +
        '<label class="svi-f full">Notes (optional)<input id="ni_notes" maxlength="600"></label></div><div class="svi-sum" id="ni_sum"></div>' +
        (simulate ? '' : '<div class="sub2" style="margin-top:14px">Payment</div><div class="svi-radio"><label><input type="radio" name="ni_paid" value="1" checked> Payment received: create the invoice now</label><label><input type="radio" name="ni_paid" value="0"> Not paid yet: add to “Payments waiting”</label></div>' +
          '<div class="svi-g" id="ni_payrow" style="margin-top:8px"><label class="svi-f">Paid by<select id="ni_mode">' + ['UPI', 'Bank transfer', 'Cash', 'Card', 'Cheque', 'Other'].map(function (x) { return '<option>' + x + '</option>'; }).join('') + '</select></label><label class="svi-f">Payment date<input type="date" id="ni_date" value="' + todayIST() + '" max="' + todayIST() + '"></label><label class="svi-f full">Reference (UPI ref / UTR / receipt no.)<input id="ni_ref" maxlength="80"></label></div>' +
          '<label class="svi-radio" style="margin-top:10px"><input type="checkbox" id="ni_test"> Test entry (numbered TEST-…, can be deleted)</label>') +
        '<div class="svi-err" id="ni_err"></div><div class="svi-row"><button class="btn" data-x="close">Cancel</button><button class="btn pri" data-x="ok" id="ni_ok">' + (simulate ? 'Run test payment' : 'Create') + '</button></div>', true);
      var g = function (id) { return m.querySelector('#' + id); };
      var GST = [0, 5, 12, 18, 28];
      function addLine(l) {
        l = l || {}; var tr = document.createElement('tr');
        tr.innerHTML = '<td><input class="d" placeholder="Description" value="' + esc(l.desc || '') + '"></td><td><input class="rf" placeholder="PNR / ref" value="' + esc(l.ref || '') + '"></td><td><input class="q" type="number" min="0" step="1" value="' + (l.qty == null ? 1 : l.qty) + '"></td><td><input class="r" type="number" min="0" step="0.01" value="' + (l.rate == null ? '' : l.rate) + '"></td><td><select class="gs">' + GST.map(function (x) { return '<option value="' + x + '"' + (x === (l.gst || 0) ? ' selected' : '') + '>' + x + '%</option>'; }).join('') + '</select></td><td><button class="btn sm del" data-rm title="Remove">×</button></td>';
        g('ni_lines').appendChild(tr); sum();
      }
      function lines() { return [].map.call(g('ni_lines').querySelectorAll('tr'), function (tr) { return { desc: tr.querySelector('.d').value, ref: tr.querySelector('.rf').value, qty: tr.querySelector('.q').value, rate: tr.querySelector('.r').value, gst: Number(tr.querySelector('.gs').value) }; }).filter(function (l) { return l.desc || l.rate; }); }
      function sum() {
        var ls = lines(), sub = 0, gst = 0; ls.forEach(function (l) { var b = (Number(l.qty) || 0) * (Number(l.rate) || 0); sub += b; gst += b * l.gst / 100; });
        var disc = Math.max(0, Number(g('ni_disc').value) || 0), tot = sub - disc + gst, ig = g('ni_tax').value === 'igst';
        g('ni_sum').innerHTML = '<div><span>Subtotal</span><span>' + inr(sub) + '</span></div>' + (disc ? '<div><span>Discount</span><span>− ' + inr(disc) + '</span></div>' : '') + (ig ? '<div><span>IGST</span><span>' + inr(gst) + '</span></div>' : '<div><span>CGST</span><span>' + inr(gst / 2) + '</span></div><div><span>SGST</span><span>' + inr(gst / 2) + '</span></div>') + '<div class="g"><span>Total</span><span>' + inr(tot) + '</span></div>';
      }
      function services() {
        var b = g('ni_biz').value, list = (cfg && cfg.services[b]) || []; g('ni_svc').innerHTML = list.map(function (s) { return '<option>' + esc(s) + '</option>'; }).join('');
        g('ni_presets').innerHTML = b === 'travels' ? ['Domestic|500', 'Gulf / Short-haul|1500', 'Long-haul|2500'].map(function (x) { var p = x.split('|'); return '<button class="btn sm" data-preset="' + p[0] + '|' + p[1] + '">' + p[0] + ' · ₹' + p[1] + '</button>'; }).join(' ') : '';
      }
      g('ni_biz').value = biz; services(); addLine(); sum();
      g('ni_biz').addEventListener('change', services);
      m.addEventListener('input', sum); m.addEventListener('change', function (e) { sum(); if (e.target.name === 'ni_paid' && g('ni_payrow')) g('ni_payrow').hidden = e.target.value !== '1'; });
      m.addEventListener('click', function (e) {
        if (e.target.id === 'ni_add') { addLine(); return; }
        if (e.target.closest('[data-rm]')) { var tr = e.target.closest('tr'); tr.remove(); sum(); return; }
        var pr = e.target.closest('[data-preset]'); if (pr) { var p = pr.dataset.preset.split('|'); g('ni_svc').value = 'Flight ticket'; [].forEach.call(g('ni_lines').querySelectorAll('tr'), function (tr) { if (!tr.querySelector('.d').value && !tr.querySelector('.r').value) tr.remove(); }); addLine({ desc: 'Air fare (pass-through) — ' + p[0], qty: 1, rate: '', gst: 0 }); addLine({ desc: 'Service fee — ' + p[0] + ' air ticket', qty: 1, rate: Number(p[1]), gst: 18 }); return; }
        var x = e.target.closest('[data-x]'); if (!x) return; if (x.dataset.x === 'close') return m.remove();
        var paidNow = simulate || (m.querySelector('input[name=ni_paid]:checked') || {}).value === '1';
        var body = { business: g('ni_biz').value, service: g('ni_svc').value, customer: { name: g('ni_name').value, phone: g('ni_phone').value, email: g('ni_email').value, gstin: g('ni_gstin').value, address: g('ni_addr').value },
          lines: lines(), discount: g('ni_disc').value, taxMode: g('ni_tax').value, notes: g('ni_notes').value, paid: paidNow };
        if (!simulate) { body.mode = g('ni_mode').value; body.reference = g('ni_ref').value; body.date = g('ni_date').value; body.test = g('ni_test').checked; }
        g('ni_ok').disabled = true; g('ni_err').textContent = '';
        call(simulate ? '/admin/pay/simulate' : (paidNow ? '/admin/invoice' : '/admin/payment'), 'POST', body).then(function (r) { m.remove(); load().then(function () { if (r.invoice) viewInvoice(r.invoice.id); }); })
          .catch(function (er) { g('ni_ok').disabled = false; g('ni_err').textContent = errText(er); });
      });
    }

    // events
    root.addEventListener('click', function (e) {
      var b;
      if ((b = e.target.closest('#sviScope button'))) { scope = b.dataset.s; renderScope(); load(); }
      else if (e.target.closest('#sviNew')) newInvoice(false);
      else if (e.target.closest('#sviSim')) newInvoice(true);
      else if (e.target.closest('#sviRefresh')) load();
      else if (e.target.closest('#sviCsv')) csv();
      else if ((b = e.target.closest('[data-paid]'))) markPaid(Number(b.dataset.paid));
      else if ((b = e.target.closest('[data-cancel]'))) { if (confirm('Cancel this pending payment?')) call('/admin/payment/' + b.dataset.cancel + '/cancel', 'POST').then(load).catch(function (er) { alert(errText(er)); }); }
      else if ((b = e.target.closest('[data-view]'))) viewInvoice(Number(b.dataset.view));
      else if ((b = e.target.closest('[data-print]'))) viewInvoice(Number(b.dataset.print), true);
      else if ((b = e.target.closest('[data-dl]'))) getHtml(Number(b.dataset.dl)).then(function (r) { download(r.inv, r.html); }).catch(function () { alert('Could not download the invoice.'); });
    });
    $('sviQ').addEventListener('input', function (e) { q = e.target.value; renderInvs(); });
    function csv() {
      var cell = function (v) { var s = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
      var cols = [['Invoice', function (i) { return i.no; }], ['Date (IST)', function (i) { return ist(i.ts); }], ['Business', function (i) { return BIZ[i.business]; }], ['Customer', function (i) { return i.customer_name; }], ['Service', function (i) { return i.service; }], ['Total', function (i) { return i.total; }], ['Status', function (i) { return i.status + (i.test ? ' (test)' : ''); }]];
      var rows = [cols.map(function (c) { return cell(c[0]); }).join(',')].concat(filtered().map(function (i) { return cols.map(function (c) { return cell(c[1](i)); }).join(','); }));
      var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' })); a.download = 'invoices-' + todayIST() + '.csv'; document.body.appendChild(a); a.click(); a.remove();
    }
    renderScope();
    return { load: load };
  }
  window.SVInvoices = { mount: mount, invoiceHTML: invoiceHTML };
})();

/* Admin Wallet Mode helper for Sarvadhara Travels & SarvadharaSai Enterprises.
 * For regular visitors (no valid desk session in localStorage): does nothing at all.
 * For signed-in Admin Desk sessions: verifies token with sarvadhara-admin, renders
 * a compact sticky top bar, and provides a double-confirmation + 4-digit PIN modal.
 */
(function () {
  var STORAGE_KEY = 'sv_admin_desk_session';
  var ADMIN_API = window.SV_ADMIN_API || 'https://sarvadhara-admin.sarvadhara.workers.dev';

  function readSession() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var s = JSON.parse(raw);
      if (!s || typeof s.token !== 'string' || s.token.length < 20) return null;
      if (s.exp && Number(s.exp) <= Date.now()) {
        localStorage.removeItem(STORAGE_KEY);
        return null;
      }
      return s;
    } catch (e) {
      return null;
    }
  }

  function clearSession() {
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
  }

  function inr(n) {
    return '₹' + (Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  var state = { active: false, token: '', status: null };
  var listeners = [];

  function notify() {
    listeners.forEach(function (fn) { try { fn(state.active, state); } catch (e) {} });
    listeners = [];
    try { window.dispatchEvent(new CustomEvent('sv-desk-ready', { detail: { active: state.active } })); } catch (e) {}
  }

  function injectStyles() {
    if (document.getElementById('sv-admin-desk-css')) return;
    var st = document.createElement('style');
    st.id = 'sv-admin-desk-css';
    st.textContent = [
      '#svAdminDeskBar{position:sticky;top:0;left:0;right:0;z-index:2147483000;background:#5a1422;color:#fff;border-bottom:2px solid #c9a24d;font:500 13px/1.35 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;box-shadow:0 2px 10px rgba(0,0,0,.22)}',
      '#svAdminDeskBar .svdb-in{max-width:1180px;margin:0 auto;padding:7px 14px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}',
      '#svAdminDeskBar .svdb-tag{display:flex;align-items:center;gap:8px;font-weight:700;letter-spacing:.01em}',
      '#svAdminDeskBar .svdb-dot{width:8px;height:8px;border-radius:50%;background:#4ade80;flex:0 0 auto}',
      '#svAdminDeskBar .svdb-links{display:flex;align-items:center;gap:6px;flex-wrap:wrap}',
      '#svAdminDeskBar a,#svAdminDeskBar button{color:#fff;text-decoration:none;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.26);border-radius:7px;padding:4px 10px;font:600 12px/1.25 system-ui,sans-serif;cursor:pointer;white-space:nowrap}',
      '#svAdminDeskBar a:hover,#svAdminDeskBar button:hover{background:rgba(255,255,255,.24)}',
      '#svAdminDeskBar .svdb-out{background:#c9a24d;color:#2b0d14;border-color:#c9a24d}',
      '#svAdminDeskBar .svdb-out:hover{background:#dfc074}',
      '#svDeskModalBack{position:fixed;inset:0;z-index:2147483500;background:rgba(30,8,14,.62);display:flex;align-items:center;justify-content:center;padding:14px;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif}',
      '#svDeskModal{background:#fffdf8;color:#1a1214;border:2px solid #c9a24d;border-radius:14px;max-width:460px;width:100%;max-height:92vh;overflow:auto;padding:20px;box-shadow:0 18px 48px rgba(0,0,0,.38);box-sizing:border-box}',
      '#svDeskModal h3{margin:0 0 10px;color:#5a1422;font-size:19px}',
      '#svDeskModal .svdm-warn{background:#fff4e5;border:2px solid #c2410c;color:#9a3412;border-radius:10px;padding:11px 13px;margin:0 0 14px;font-weight:700;font-size:13.5px;line-height:1.45}',
      '#svDeskModal .svdm-final{background:#fef2f2;border:2px solid #b91c1c;color:#7f1d1d;border-radius:10px;padding:14px;margin:0 0 14px;font-weight:700;font-size:14.5px;line-height:1.5}',
      '#svDeskModal .svdm-rows{display:grid;grid-template-columns:1fr auto;gap:7px 12px;border-top:1px solid #e6dcc8;border-bottom:1px solid #e6dcc8;padding:11px 0;margin:0 0 12px;font-size:14px}',
      '#svDeskModal .svdm-rows .svdm-b{font-weight:800;font-size:15.5px;color:#5a1422}',
      '#svDeskModal .svdm-rows .svdm-v{text-align:right;white-space:nowrap}',
      '#svDeskModal .svdm-ack{display:flex;gap:10px;align-items:flex-start;margin:12px 0;font-size:13.5px;font-weight:600;cursor:pointer;line-height:1.4}',
      '#svDeskModal .svdm-ack input{width:19px;height:19px;margin:2px 0 0;flex:0 0 auto}',
      '#svDeskModal label.svdm-lbl{display:block;font-size:13px;font-weight:600;margin:10px 0 5px;color:#4a3c3f}',
      '#svDeskModal input.svdm-pin{width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid #c9b99c;border-radius:9px;font-size:18px;letter-spacing:6px;background:#fff;color:#1a1214}',
      '#svDeskModal .svdm-err{color:#b91c1c;font-size:13px;font-weight:600;min-height:18px;margin-top:8px}',
      '#svDeskModal .svdm-acts{display:flex;gap:10px;justify-content:flex-end;margin-top:14px;flex-wrap:wrap}',
      '#svDeskModal button{border:0;border-radius:9px;padding:10px 16px;font:700 14px/1.2 system-ui,sans-serif;cursor:pointer}',
      '#svDeskModal .svdm-sec{background:#fff;color:#5a1422;border:1px solid #5a1422}',
      '#svDeskModal .svdm-pri{background:#5a1422;color:#fff}',
      '#svDeskModal .svdm-danger{background:#b91c1c;color:#fff}',
      '@media(max-width:520px){#svAdminDeskBar .svdb-in{padding:6px 10px;gap:6px}#svAdminDeskBar .svdb-tag{font-size:12px}}'
    ].join('');
    document.head.appendChild(st);
  }

  function renderTopBar() {
    if (document.getElementById('svAdminDeskBar')) return;
    injectStyles();
    var bar = document.createElement('div');
    bar.id = 'svAdminDeskBar';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Admin Wallet Mode');
    bar.innerHTML =
      '<div class="svdb-in">' +
        '<div class="svdb-tag"><span class="svdb-dot" aria-hidden="true"></span><span>Admin Wallet Mode &middot; Direct Wallet Deduction (No Razorpay)</span></div>' +
        '<div class="svdb-links">' +
          '<a href="/">Home</a>' +
          '<a href="/flights.html">Flights</a>' +
          '<a href="/courier.html">Courier</a>' +
          '<a href="/admin-desk/?view=history">Wallet History</a>' +
          '<button type="button" id="svAdminDeskSignOut" class="svdb-out">Sign out</button>' +
        '</div>' +
      '</div>';
    if (document.body.firstChild) document.body.insertBefore(bar, document.body.firstChild);
    else document.body.appendChild(bar);
    // Keep the site's own fixed/sticky header visible below this bar (it used to be covered after scrolling).
    var place = function () {
      var h = bar.offsetHeight || 0;
      document.documentElement.style.setProperty('--sv-admin-bar-h', h + 'px');
    };
    if (!document.getElementById('sv-admin-desk-offset')) {
      var os = document.createElement('style');
      os.id = 'sv-admin-desk-offset';
      os.textContent = 'body.airport-lounge .top{top:var(--sv-admin-bar-h,0px)!important}.site-header,#bar{top:var(--sv-admin-bar-h,0px)!important}';
      document.head.appendChild(os);
    }
    place();
    window.addEventListener('resize', place);
    if (window.ResizeObserver) { try { new ResizeObserver(place).observe(bar); } catch (e) {} }
    var outBtn = document.getElementById('svAdminDeskSignOut');
    if (outBtn) {
      outBtn.onclick = function () {
        var tok = state.token;
        clearSession();
        state.active = false;
        state.token = '';
        if (tok) {
          fetch(ADMIN_API + '/admin/logout', { method: 'POST', headers: { Authorization: 'Bearer ' + tok } }).catch(function () {});
        }
        window.location.reload();
      };
    }
  }

  function confirmWalletBooking(opts) {
    opts = opts || {};
    injectStyles();
    var prev = document.getElementById('svDeskModalBack');
    if (prev) prev.remove();

    var walletName = opts.walletName || 'Supplier';
    var customerTotal = opts.customerTotal;
    var walletCost = opts.walletCost;
    var rows = Array.isArray(opts.summaryRows) ? opts.summaryRows : [];

    var rowsHtml = rows.map(function (r) {
      var cls = r.bold ? ' svdm-b' : '';
      return '<span class="' + cls.trim() + '">' + esc(r.label) + '</span><span class="svdm-v' + cls + '">' + esc(r.value) + '</span>';
    }).join('');
    if (!rowsHtml) {
      rowsHtml =
        '<span class="svdm-b">Customer invoice total</span><span class="svdm-v svdm-b">' + esc(inr(customerTotal)) + '</span>' +
        '<span>Taken from ' + esc(walletName) + ' wallet (supplier cost)</span><span class="svdm-v">' + esc(inr(walletCost)) + '</span>';
    }

    return new Promise(function (resolve) {
      var back = document.createElement('div');
      back.id = 'svDeskModalBack';
      back.innerHTML =
        '<div id="svDeskModal" role="dialog" aria-modal="true" aria-labelledby="svdmTitle">' +
          '<h3 id="svdmTitle">Confirm Wallet Deduction</h3>' +
          '<div id="svdmStep1">' +
            '<div class="svdm-warn" role="alert">LIVE WALLET DEDUCTION &mdash; No Razorpay. This will immediately deduct money from your ' + esc(walletName) + ' wallet and issue a real live booking. Please double-check all customer &amp; travel details.</div>' +
            '<div class="svdm-rows">' + rowsHtml + '</div>' +
            '<label class="svdm-ack"><input type="checkbox" id="svdmAck"><span>I have checked all customer &amp; travel details and confirm this live wallet booking</span></label>' +
            '<label class="svdm-lbl" for="svdmPin">4-digit wallet PIN</label>' +
            '<input id="svdmPin" class="svdm-pin" type="password" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="••••">' +
            '<div id="svdmErr" class="svdm-err" role="alert"></div>' +
            '<div class="svdm-acts">' +
              '<button type="button" id="svdmCancel" class="svdm-sec">Cancel</button>' +
              '<button type="button" id="svdmNext" class="svdm-pri">Continue to Final Warning</button>' +
            '</div>' +
          '</div>' +
          '<div id="svdmStep2" style="display:none">' +
            '<div class="svdm-final" role="alert">' +
              'FINAL WARNING: Deduct ' + esc(inr(walletCost)) + ' from your ' + esc(walletName) + ' wallet and issue this live booking now?<br><br>' +
              'Customer invoice / e-ticket total: ' + esc(inr(customerTotal)) + '.<br>' +
              'This cannot be undone.' +
            '</div>' +
            '<div class="svdm-acts">' +
              '<button type="button" id="svdmBack" class="svdm-sec">Go Back</button>' +
              '<button type="button" id="svdmConfirm" class="svdm-danger">Confirm Final Booking</button>' +
            '</div>' +
          '</div>' +
        '</div>';

      document.body.appendChild(back);
      var pinEl = document.getElementById('svdmPin');
      var ackEl = document.getElementById('svdmAck');
      var errEl = document.getElementById('svdmErr');
      var step1 = document.getElementById('svdmStep1');
      var step2 = document.getElementById('svdmStep2');
      var capturedPin = '';

      function close(result) {
        document.removeEventListener('keydown', onKey);
        if (back.parentNode) back.parentNode.removeChild(back);
        resolve(result);
      }
      function onKey(e) { if (e.key === 'Escape') close(null); }
      document.addEventListener('keydown', onKey);

      document.getElementById('svdmCancel').onclick = function () { close(null); };
      document.getElementById('svdmBack').onclick = function () {
        step2.style.display = 'none';
        step1.style.display = '';
      };
      document.getElementById('svdmNext').onclick = function () {
        errEl.textContent = '';
        if (!ackEl.checked) {
          errEl.textContent = 'Please tick the box to confirm you have double-checked all details.';
          return;
        }
        var p = String(pinEl.value || '').trim();
        if (!/^\d{4}$/.test(p)) {
          errEl.textContent = 'Enter your 4-digit wallet PIN.';
          pinEl.focus();
          return;
        }
        capturedPin = p;
        step1.style.display = 'none';
        step2.style.display = '';
        document.getElementById('svdmConfirm').focus();
      };
      document.getElementById('svdmConfirm').onclick = function () {
        close({ confirmed: true, pin: capturedPin });
      };
      setTimeout(function () { if (pinEl) pinEl.focus(); }, 40);
    });
  }

  var stored = readSession();
  var readyPromise;

  if (!stored) {
    readyPromise = Promise.resolve({ active: false, token: '', status: null });
  } else {
    readyPromise = fetch(ADMIN_API + '/admin/wallet/status', {
      headers: { Authorization: 'Bearer ' + stored.token }
    }).then(function (r) {
      if (!r.ok) throw new Error('unauthorized');
      return r.json();
    }).then(function (d) {
      if (!d || !d.ok) throw new Error('unauthorized');
      state.active = true;
      state.token = stored.token;
      state.status = d;
      if (document.body) renderTopBar();
      else document.addEventListener('DOMContentLoaded', renderTopBar);
      notify();
      return { active: true, token: state.token, status: d };
    }).catch(function () {
      clearSession();
      state.active = false;
      state.token = '';
      state.status = null;
      notify();
      return { active: false, token: '', status: null };
    });
  }

  window.SVDesk = {
    STORAGE_KEY: STORAGE_KEY,
    ADMIN_API: ADMIN_API,
    isActive: function () { return state.active; },
    getToken: function () { return state.active ? state.token : ''; },
    getStatus: function () { return state.status; },
    ready: readyPromise,
    onReady: function (fn) {
      if (state.active) { try { fn(true, state); } catch (e) {} return; }
      readyPromise.then(function (res) { try { fn(res.active, res); } catch (e) {} });
    },
    confirmWalletBooking: confirmWalletBooking,
    signOut: function () {
      var tok = state.token;
      clearSession();
      state.active = false;
      state.token = '';
      if (tok) fetch(ADMIN_API + '/admin/logout', { method: 'POST', headers: { Authorization: 'Bearer ' + tok } }).catch(function () {});
      window.location.reload();
    }
  };
})();

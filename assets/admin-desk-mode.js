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
      '#svAdminDeskBar{position:sticky;top:0;left:0;right:0;z-index:2147483000;background:#4b0b1b;color:#f6ecdf;border-bottom:1px solid rgba(195,164,113,.5);font:500 13px/1.35 "Segoe UI",-apple-system,BlinkMacSystemFont,Roboto,Arial,sans-serif}',
      '#svAdminDeskBar .svdb-in{max-width:1180px;margin:0 auto;padding:6px 14px;display:flex;align-items:center;justify-content:space-between;gap:10px}',
      '#svAdminDeskBar .svdb-tag{display:flex;align-items:center;gap:8px;font-weight:600;min-width:0}',
      '#svAdminDeskBar .svdb-tag em{font-style:normal;font-weight:400;color:#d9c7b2}',
      '#svAdminDeskBar .svdb-dot{width:8px;height:8px;border-radius:50%;background:#4ade80;box-shadow:0 0 0 3px rgba(74,222,128,.18);flex:0 0 auto}',
      '#svAdminDeskBar .svdb-dot.dry{background:#fbbf24;box-shadow:0 0 0 3px rgba(251,191,36,.2)}',
      '#svAdminDeskBar .svdb-links{display:flex;align-items:center;gap:2px}',
      '#svAdminDeskBar a,#svAdminDeskBar button{color:#f6ecdf;text-decoration:none;background:none;border:0;border-radius:7px;padding:6px 10px;font:600 12.5px/1.2 inherit;font-family:inherit;cursor:pointer;white-space:nowrap}',
      '#svAdminDeskBar a:hover,#svAdminDeskBar button:hover{background:rgba(255,255,255,.1)}',
      '#svAdminDeskBar .svdb-out{border:1px solid rgba(195,164,113,.65);color:#c3a471;margin-left:4px}',
      '#svDeskModalBack{position:fixed;inset:0;z-index:2147483500;background:rgba(24,8,12,.55);display:flex;align-items:center;justify-content:center;padding:16px;font:15px/1.5 "Segoe UI",-apple-system,BlinkMacSystemFont,Roboto,Arial,sans-serif;animation:svdmIn .15s ease-out}',
      '@keyframes svdmIn{from{opacity:0}}',
      '#svDeskModal{background:#fffdfa;color:#181719;border-radius:16px;max-width:440px;width:100%;max-height:92vh;overflow:auto;box-shadow:0 24px 60px rgba(0,0,0,.35);box-sizing:border-box}',
      '#svDeskModal .svdm-hd{padding:20px 22px 0}',
      '#svDeskModal .svdm-kicker{font-size:12.5px;font-weight:600;color:#8b6b3c;margin:0 0 4px}',
      '#svDeskModal h3{margin:0;color:#4b0b1b;font:400 24px/1.2 Georgia,"Times New Roman",serif}',
      '#svDeskModal .svdm-bd{padding:16px 22px 20px}',
      '#svDeskModal .svdm-note{display:flex;gap:10px;background:#fdf3e1;color:#7a4a00;border-radius:10px;padding:10px 12px;margin:0 0 14px;font-size:13.5px;line-height:1.45}',
      '#svDeskModal .svdm-note::before{content:"!";flex:0 0 20px;height:20px;border-radius:50%;background:#c47a00;color:#fff;font-weight:700;font-size:12px;display:grid;place-items:center;margin-top:1px}',
      '#svDeskModal .svdm-rows{display:grid;grid-template-columns:1fr auto;gap:8px 14px;background:#f8f3ea;border-radius:12px;padding:14px 16px;margin:0 0 14px;font-size:14px}',
      '#svDeskModal .svdm-rows .svdm-b{font-weight:700;color:#4b0b1b}',
      '#svDeskModal .svdm-rows .svdm-v{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}',
      '#svDeskModal .svdm-ack{display:flex;gap:10px;align-items:flex-start;margin:4px 0 14px;font-size:14px;cursor:pointer;line-height:1.45}',
      '#svDeskModal .svdm-ack input{width:20px;height:20px;margin:1px 0 0;flex:0 0 auto;accent-color:#710d25}',
      '#svDeskModal label.svdm-lbl{display:block;font-size:13px;font-weight:600;margin:0 0 7px}',
      '#svDeskModal .svdm-code{position:relative;height:54px;max-width:240px}',
      '#svDeskModal .svdm-code input{position:absolute;inset:0;width:100%;height:100%;opacity:0;font-size:16px;caret-color:transparent;z-index:2}',
      '#svDeskModal .svdm-slots{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;height:100%}',
      '#svDeskModal .svdm-slots span{display:grid;place-items:center;border:1px solid #d6cab7;border-radius:10px;background:#fff;font-size:22px;color:#181719}',
      '#svDeskModal .svdm-code.focus .svdm-slots span.cur{border-color:#710d25;box-shadow:0 0 0 4px rgba(113,13,37,.12)}',
      '#svDeskModal .svdm-err{color:#a3221f;font-size:13.5px;font-weight:600;margin-top:10px}',
      '#svDeskModal .svdm-err:empty{display:none}',
      '#svDeskModal .svdm-acts{display:flex;gap:10px;justify-content:flex-end;padding:14px 22px;border-top:1px solid #efe7da;background:#fbf7f0}',
      '#svDeskModal button{border:1px solid transparent;border-radius:10px;height:46px;padding:0 18px;font:600 14.5px/1 inherit;font-family:inherit;cursor:pointer}',
      '#svDeskModal .svdm-sec{background:#fff;color:#4b0b1b;border-color:#d6cab7}',
      '#svDeskModal .svdm-pri{background:#710d25;color:#fff}',
      '#svDeskModal .svdm-pri:hover{background:#4b0b1b}',
      '#svDeskModal .svdm-danger{background:#a3221f;color:#fff}',
      '#svDeskModal .svdm-danger:hover{background:#7f1a18}',
      '#svDeskModal .svdm-big{text-align:center;padding:8px 0 4px}',
      '#svDeskModal .svdm-big b{display:block;font:400 40px/1.1 Georgia,"Times New Roman",serif;color:#4b0b1b;font-variant-numeric:tabular-nums}',
      '#svDeskModal .svdm-big span{font-size:14px;color:#62574e}',
      '#svDeskModal .svdm-final{font-size:14px;color:#39332e;margin:14px 0 0;text-align:center}',
      '#svDeskModal .svdm-final strong{color:#a3221f}',
      '@media(max-width:640px){#svAdminDeskBar .svdb-opt{display:none}#svAdminDeskBar .svdb-tag em{display:none}}',
      '@media(max-width:520px){#svDeskModalBack{align-items:flex-end;padding:0}#svDeskModal{border-radius:16px 16px 0 0;max-height:94vh}#svDeskModal .svdm-acts{padding-bottom:max(14px,env(safe-area-inset-bottom))}#svDeskModal .svdm-acts button{flex:1}}',
      '@media(prefers-reduced-motion:reduce){#svDeskModalBack{animation:none}}'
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
        '<div class="svdb-tag"><span class="svdb-dot' + (state.status && state.status.live === false ? ' dry' : '') + '" aria-hidden="true"></span><span>Admin Desk <em>· ' + (state.status && state.status.live === false ? 'test mode, nothing is charged' : 'paid from supplier wallet') + '</em></span></div>' +
        '<div class="svdb-links">' +
          '<a href="/" class="svdb-opt">Home</a>' +
          '<a href="/flights.html" class="svdb-opt">Flights</a>' +
          '<a href="/courier.html" class="svdb-opt">Courier</a>' +
          '<a href="/admin-desk/?view=history">Bookings</a>' +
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
        '<span class="svdm-b">Customer pays (invoice)</span><span class="svdm-v svdm-b">' + esc(inr(customerTotal)) + '</span>' +
        '<span>From ' + esc(walletName) + ' wallet</span><span class="svdm-v">' + esc(inr(walletCost)) + '</span>';
    }

    return new Promise(function (resolve) {
      var back = document.createElement('div');
      back.id = 'svDeskModalBack';
      back.innerHTML =
        '<div id="svDeskModal" role="dialog" aria-modal="true" aria-labelledby="svdmTitle">' +
          '<div id="svdmStep1">' +
            '<div class="svdm-hd"><p class="svdm-kicker">Step 1 of 2</p><h3 id="svdmTitle">Check and confirm</h3></div>' +
            '<div class="svdm-bd">' +
              '<p class="svdm-note">This is a live booking. The amount is taken from your ' + esc(walletName) + ' wallet straight away. Razorpay is not used.</p>' +
              '<div class="svdm-rows">' + rowsHtml + '</div>' +
              '<label class="svdm-ack"><input type="checkbox" id="svdmAck"><span>I have checked the customer and travel details.</span></label>' +
              '<label class="svdm-lbl" for="svdmPin">Wallet PIN</label>' +
              '<div class="svdm-code" id="svdmPinBox"><input id="svdmPin" type="password" inputmode="numeric" maxlength="4" autocomplete="off" aria-label="4-digit wallet PIN"><div class="svdm-slots" aria-hidden="true"><span></span><span></span><span></span><span></span></div></div>' +
              '<div id="svdmErr" class="svdm-err" role="alert"></div>' +
            '</div>' +
            '<div class="svdm-acts">' +
              '<button type="button" id="svdmCancel" class="svdm-sec">Cancel</button>' +
              '<button type="button" id="svdmNext" class="svdm-pri">Continue</button>' +
            '</div>' +
          '</div>' +
          '<div id="svdmStep2" style="display:none">' +
            '<div class="svdm-hd"><p class="svdm-kicker">Step 2 of 2</p><h3>Book now?</h3></div>' +
            '<div class="svdm-bd">' +
              '<div class="svdm-big"><b>' + esc(inr(walletCost)) + '</b><span>will be taken from your ' + esc(walletName) + ' wallet</span></div>' +
              '<p class="svdm-final">The customer\u2019s invoice and e-ticket show ' + esc(inr(customerTotal)) + '.<br><strong>This can\u2019t be undone.</strong></p>' +
            '</div>' +
            '<div class="svdm-acts">' +
              '<button type="button" id="svdmBack" class="svdm-sec">Go back</button>' +
              '<button type="button" id="svdmConfirm" class="svdm-danger">Pay ' + esc(inr(walletCost)) + ' and book</button>' +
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
      var pinBox = document.getElementById('svdmPinBox');
      function paintPin() {
        var v = String(pinEl.value || '').replace(/\D/g, '').slice(0, 4);
        if (pinEl.value !== v) pinEl.value = v;
        var sp = pinBox.querySelectorAll('span');
        for (var i = 0; i < sp.length; i++) { sp[i].textContent = i < v.length ? '\u2022' : ''; sp[i].classList.toggle('cur', i === Math.min(v.length, 3)); }
      }
      pinEl.addEventListener('input', function () { paintPin(); errEl.textContent = ''; });
      pinEl.addEventListener('focus', function () { pinBox.classList.add('focus'); paintPin(); });
      pinEl.addEventListener('blur', function () { pinBox.classList.remove('focus'); });
      pinEl.addEventListener('keydown', function (e) { if (e.key === 'Enter') document.getElementById('svdmNext').click(); });
      back.addEventListener('mousedown', function (e) { if (e.target === back) close(null); });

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
          errEl.textContent = 'Please tick the box to confirm you have checked the details.';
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

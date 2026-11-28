/* Sarvadhara Travels: anonymous visit counters, enquiry copy for the admin desk,
   and Sarathi's once-per-session "can we help?" prompt. No cookies, no tracking IDs. */
(() => {
  const API = 'https://sarvadhara-admin.sarvadhara.workers.dev';
  const SS = 'svi_session', LS = 'svi_lead_sent';
  const REASONS = ['Price too high', 'Just checking prices', 'Dates not fixed', 'Will book later', 'Prefer to call', 'Other'];
  const coarse = matchMedia('(pointer: coarse)').matches;
  const page = location.pathname.replace(/index\.html$/, '') || '/';
  const st = (() => { try { return JSON.parse(sessionStorage.getItem(SS) || '{}'); } catch (_) { return {}; } })();
  const save = () => { try { sessionStorage.setItem(SS, JSON.stringify(st)); } catch (_) {} };
  const started = Date.now();

  function post(path, data) {
    const body = JSON.stringify(data);
    try {
      if (navigator.sendBeacon && navigator.sendBeacon(API + path, new Blob([body], { type: 'text/plain' }))) return;
    } catch (_) {}
    try { fetch(API + path, { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'text/plain' } }).catch(() => {}); } catch (_) {}
  }
  const bot = navigator.webdriver === true || /bot|crawl|spider|slurp|headless|lighthouse/i.test(navigator.userAgent);
  const ev = (type, label) => { if (!bot) post('/event', { type, label: label || '', page }); };

  if (!st.visit) { st.visit = 1; save(); ev('visit'); }
  ev('page_view');

  const engage = (type, label) => { ev(type, label); if (!st.engaged) { st.engaged = label || type; save(); } };
  const done = () => { st.done = 1; save(); };

  /* ---------- copy every enquiry the site already sends ---------- */
  let lastSent = { sig: '', at: 0 };
  function sendEnquiry(fields, source) {
    const f = {};
    Object.keys(fields || {}).forEach((k) => { const v = fields[k]; if (v != null && typeof v !== 'object' && k !== '_autoresponse') f[k] = String(v).slice(0, 1000); });
    const sig = JSON.stringify([f.name, f.phone, f.email, f.reference, f.service, f.enquiry_type]);
    if (sig === lastSent.sig && Date.now() - lastSent.at < 5000) return;
    lastSent = { sig, at: Date.now() };
    if (!f.source && source) f.source = source;
    f._page = page;
    post('/enquiry', f);
    done();
  }
  function formFields(form) {
    const out = {};
    try { new FormData(form).forEach((v, k) => { if (typeof v === 'string') out[k] = out[k] ? out[k] + ', ' + v : v; }); } catch (_) {}
    return out;
  }
  const isEnquiryForm = (form) => form && form.tagName === 'FORM' && (/formsubmit\.co|script\.google\.com/.test(form.getAttribute('action') || form.action || '') || form.hasAttribute('data-svi-enquiry'));
  addEventListener('submit', (e) => {
    const form = e.target;
    if (e.defaultPrevented || !isEnquiryForm(form)) return;
    sendEnquiry(formFields(form), form.id ? 'Form #' + form.id : 'Website form');
  });
  const nativeSubmit = HTMLFormElement.prototype.submit;
  HTMLFormElement.prototype.submit = function () {
    try { if (isEnquiryForm(this)) sendEnquiry(formFields(this), this.id ? 'Form #' + this.id : 'Website form'); } catch (_) {}
    return nativeSubmit.apply(this, arguments);
  };

  /* ---------- engagement signals (anonymous) ---------- */
  const lq = document.getElementById('liveQuote');
  if (lq) lq.addEventListener('submit', () => engage('search', 'courier quote'));
  ['quoteForm', 'tiHelperForm'].forEach((id) => {
    const f = document.getElementById(id);
    if (f) f.addEventListener('submit', () => engage('search', id === 'quoteForm' ? 'courier quote' : 'travel-info checker'));
  });
  const svc = document.getElementById('bkSvc');
  if (svc) new MutationObserver(() => {
    if (document.body.classList.contains('bk-open')) engage('booking_start', svc.value || 'booking');
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  let opened = new WeakSet();
  document.addEventListener('focusin', (e) => {
    const form = e.target.closest && e.target.closest('form');
    if (!isEnquiryForm(form) || opened.has(form) || form.id === 'bkF') return;
    opened.add(form);
    const t = form.querySelector('[name="service"],[name="enquiry_type"],#travelType');
    engage('enquiry_open', (t && t.value) || form.id || 'enquiry form');
  });
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    const h = a.getAttribute('href') || '';
    if (/wa\.me|api\.whatsapp/.test(h)) { ev('whatsapp_click', page); done(); }
    else if (/^tel:/.test(h)) { ev('call_click', page); done(); }
    else if (/#book\b/.test(h) || /\bbook\b/i.test(a.textContent || '')) engage('booking_start', /courier/.test(h) ? 'courier' : 'booking');
  }, true);

  /* ---------- Sarathi "can we help?" card ---------- */
  const css = `.svi-card{background:#fffdf8;color:#1a1214;border:1px solid #c9a24d;border-radius:16px;padding:14px 14px 12px;margin:8px 0;font:500 .86rem/1.45 "Segoe UI",Roboto,Arial,sans-serif;text-align:left;box-shadow:0 8px 24px rgba(122,31,43,.12)}
.svi-card h4{font:600 1.08rem "Segoe UI",Roboto,Arial,sans-serif;color:#7A1F2B;margin:0 0 4px}.svi-card p{margin:0 0 10px;color:#3d3336}
.svi-card label{display:block;font-weight:700;font-size:.72rem;letter-spacing:.04em;color:#5c1520;margin:8px 0 3px}
.svi-card input[type=text],.svi-card input[type=tel],.svi-card input[type=email],.svi-card textarea{width:100%;box-sizing:border-box;border:1px solid #e8dfd0;border-radius:9px;padding:9px 10px;font:500 .86rem "Segoe UI",Roboto,Arial,sans-serif;background:#fff;color:#1a1214}
.svi-card textarea{min-height:52px;resize:vertical}.svi-card input:focus,.svi-card textarea:focus{outline:2px solid #e0c06a;border-color:#c9a24d}
.svi-reasons{display:flex;flex-wrap:wrap;gap:6px}.svi-reasons button{border:1px solid #e0c06a;background:#fff;color:#5c1520;border-radius:999px;padding:6px 10px;font:700 .74rem "Segoe UI",Roboto,Arial,sans-serif;cursor:pointer}
.svi-reasons button.on{background:#7A1F2B;border-color:#7A1F2B;color:#fff}
.svi-consent{display:flex!important;gap:8px;align-items:flex-start;font-weight:500!important;font-size:.74rem!important;letter-spacing:0!important;color:#3d3336!important;line-height:1.4}
.svi-consent input{margin-top:2px;accent-color:#7A1F2B}.svi-card a{color:#7A1F2B;font-weight:700}
.svi-row{display:flex;gap:8px;margin-top:10px}.svi-send{flex:1;border:0;border-radius:9px;background:#7A1F2B;color:#fff;font:700 .86rem "Segoe UI",Roboto,Arial,sans-serif;padding:11px;cursor:pointer}
.svi-skip{border:1px solid #e8dfd0;background:#fff;color:#6a6064;border-radius:9px;padding:11px 12px;font:700 .8rem "Segoe UI",Roboto,Arial,sans-serif;cursor:pointer}
.svi-err{color:#a1172b;font-size:.76rem;min-height:1em;margin-top:6px}.svi-hp{position:absolute;left:-5000px;width:1px;height:1px;opacity:0}
.svi-chip-help{font-weight:700}`;
  const styleEl = document.createElement('style'); styleEl.textContent = css; document.head.appendChild(styleEl);

  function sarathiTarget() {
    if (window.__sarathi && document.querySelector('.sx-panel .sx-log')) {
      return { open: () => window.__sarathi.open(true), close: () => window.__sarathi.open(false), log: document.querySelector('.sx-panel .sx-log'), chips: document.querySelector('.sx-panel .sx-chips') };
    }
    const root = document.getElementById('sarathi');
    const msgs = document.getElementById('sarathiMsgs');
    if (root && msgs) {
      const fab = document.getElementById('sarathiFab');
      return {
        open: () => { if (!root.classList.contains('open') && fab) fab.click(); },
        close: () => { if (root.classList.contains('open') && fab) fab.click(); },
        log: msgs, chips: root.querySelector('.sarathi-chips'),
      };
    }
    return null;
  }

  function showCard(via) {
    const t = sarathiTarget();
    if (!t) return false;
    t.open();
    const old = t.log.querySelector('.svi-card'); if (old) old.remove();
    const card = document.createElement('form');
    card.className = 'svi-card';
    card.noValidate = true;
    const prompt = via === 'prompt';
    card.innerHTML = `<h4>${prompt ? 'Before you go, can we help?' : 'Tell us what you need'}</h4>
<p>${prompt ? 'No pressure. If you didn’t book today, tell us why and our desk can call or WhatsApp you with better options.' : 'Share your details and the reason, and our desk will call or WhatsApp you.'}</p>
<label for="sviName">Your name</label><input id="sviName" type="text" name="name" autocomplete="name" maxlength="120" required>
<label for="sviPhone">Phone / WhatsApp</label><input id="sviPhone" type="tel" name="phone" autocomplete="tel" inputmode="tel" maxlength="20" required>
<label for="sviEmail">Email (optional)</label><input id="sviEmail" type="email" name="email" autocomplete="email" maxlength="160">
<label>What stopped you from booking?</label><div class="svi-reasons" role="group">${REASONS.map((r) => `<button type="button" data-r="${r}">${r}</button>`).join('')}</div>
<label for="sviDetails">Anything else? (optional)</label><textarea id="sviDetails" name="details" maxlength="1000" placeholder="Route, dates, budget or a good time to call"></textarea>
<input class="svi-hp" name="_honey" tabindex="-1" autocomplete="off" aria-hidden="true">
<label class="svi-consent"><input type="checkbox" name="consent" required> <span>I agree that Sarvadhara Travels may contact me about this request. We use these details only to reply to you. <a href="/privacy.html#sarathi-help" target="_blank" rel="noopener">Privacy</a></span></label>
<div class="svi-err" aria-live="polite"></div>
<div class="svi-row"><button class="svi-send" type="submit">Send to our desk</button><button class="svi-skip" type="button">No thanks</button></div>`;
    t.log.appendChild(card);
    const toTop = () => { if (!card.isConnected) return; t.log.scrollTop = card.getBoundingClientRect().top - t.log.getBoundingClientRect().top + t.log.scrollTop - 8; };
    [50, 700, 1600, 2800].forEach((ms) => setTimeout(toTop, ms));
    let reason = '';
    card.querySelectorAll('.svi-reasons button').forEach((b) => b.addEventListener('click', () => {
      reason = b.dataset.r;
      card.querySelectorAll('.svi-reasons button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
    }));
    const err = card.querySelector('.svi-err');
    card.querySelector('.svi-skip').addEventListener('click', () => {
      card.remove();
      if (prompt) { ev('lead_prompt_dismissed'); t.close(); }
    });
    card.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(card);
      const name = String(fd.get('name') || '').trim(), phone = String(fd.get('phone') || '').trim(), email = String(fd.get('email') || '').trim();
      if (!name) { err.textContent = 'Please add your name.'; card.querySelector('#sviName').focus(); return; }
      if (!/^[+\d][\d\s()-]{6,}$/.test(phone)) { err.textContent = 'Please add a phone or WhatsApp number.'; card.querySelector('#sviPhone').focus(); return; }
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { err.textContent = 'That email looks incomplete.'; card.querySelector('#sviEmail').focus(); return; }
      if (!reason) { err.textContent = 'Please pick a reason.'; return; }
      if (!card.querySelector('[name="consent"]').checked) { err.textContent = 'Please tick the consent box so we can contact you.'; return; }
      err.textContent = '';
      const btn = card.querySelector('.svi-send'); btn.disabled = true; btn.textContent = 'Sending…';
      const payload = { name, phone, email, reason, details: String(fd.get('details') || ''), consent: true, page, context: st.engaged || '', via, _honey: fd.get('_honey') || '' };
      try {
        const r = await fetch(API + '/lead', { method: 'POST', body: JSON.stringify(payload), headers: { 'Content-Type': 'text/plain' } });
        if (!r.ok) throw new Error(String(r.status));
        try { localStorage.setItem(LS, String(Date.now())); } catch (_) {}
        done();
        card.innerHTML = `<h4>Thank you, ${name.replace(/[<>&"]/g, '')}</h4><p>Our desk will reach you soon. For a faster reply, <a href="https://wa.me/919940299543" target="_blank" rel="noopener">WhatsApp us</a>.</p>`;
      } catch (_) {
        btn.disabled = false; btn.textContent = 'Send to our desk';
        err.innerHTML = 'Could not send just now. Please <a href="https://wa.me/919940299543" target="_blank" rel="noopener">WhatsApp us</a> instead.';
      }
    });
    setTimeout(() => { const n = card.querySelector('#sviName'); if (n && !coarse) n.focus({ preventScroll: true }); }, 450);
    return true;
  }

  // In-chat: a chip and a keyword hook
  function addChip() {
    const t = sarathiTarget();
    if (!t || !t.chips || t.chips.querySelector('.svi-chip-help')) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = (t.chips.querySelector('.sarathi-chip') ? 'sarathi-chip ' : '') + 'svi-chip-help';
    b.textContent = '🤝 Call me back';
    b.addEventListener('click', (e) => { e.stopPropagation(); showCard('chat'); });
    t.chips.appendChild(b);
  }
  addChip(); setTimeout(addChip, 1500);
  const CHAT_RX = /call ?me|call ?back|callback|not book|didn'?t book|did not book|too (expensive|costly)|price (is )?(too )?high|feedback|contact me/i;

  /* ---------- exit intent: once per session, only after engagement ---------- */
  const recentlySent = () => { try { return Date.now() - Number(localStorage.getItem(LS) || 0) < 7 * 86400000; } catch (_) { return false; } };
  const busy = () => {
    const a = document.activeElement;
    return document.body.classList.contains('bk-open') || (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) || !!document.querySelector('.svi-card');
  };
  function maybePrompt(trigger) {
    if (st.prompted || st.done || !st.engaged || recentlySent() || document.hidden) return;
    if (Date.now() - started < 15000 || busy()) return;
    if (!sarathiTarget()) return;
    st.prompted = trigger; save();
    if (showCard('prompt')) ev('lead_prompt_shown', trigger);
  }
  if (!coarse) {
    document.addEventListener('mouseout', (e) => { if (!e.relatedTarget && e.clientY <= 0) maybePrompt('exit'); });
  }
  let idle;
  const resetIdle = () => { clearTimeout(idle); if (coarse) idle = setTimeout(() => maybePrompt('idle'), 45000); };
  ['touchstart', 'scroll', 'keydown', 'pointerdown'].forEach((t) => addEventListener(t, resetIdle, { passive: true }));
  resetIdle();
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (hiddenAt && Date.now() - hiddenAt > 3000) setTimeout(() => maybePrompt('return'), 600);
  });

  window.svInsights = {
    event: ev, enquiry: sendEnquiry, showHelp: showCard,
    chatHook: (q) => (CHAT_RX.test(q || '') ? (setTimeout(() => showCard('chat'), 300), true) : false),
  };
})();

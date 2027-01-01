(() => {
  const API = (document.querySelector('meta[name="tbo-api"]')?.content || "/api").replace(/\/$/, "");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (id) => document.getElementById(id);
  /* Refund status: true / false / unknown. "Refundable" alone misleads, because airlines still charge a cancellation fee. */
  const refundOf = (f) => (f && typeof f.IsRefundable === "boolean" ? f.IsRefundable : null);
  const refundLabel = (v) => (v === false ? "Non-refundable" : v === true ? "Refundable with fee" : "Refund: see fare rules");
  const STEPS = ["search", "results", "pax", "review", "pay", "confirm"];
  const STEP_LABELS = { search: "Route", results: "Flights", pax: "Passengers", review: "Review", pay: "Pay", confirm: "PNR" };
  const EMBLEM = (() => {
    const href = document.querySelector('link[rel="stylesheet"][href*="tbo-uat"]')?.getAttribute("href") || "/assets/tbo-uat/tbo-uat.css";
    return href.replace(/tbo-uat\.css.*$/, "emblem.png");
  })();
  const SEAL = (cls = "sv-seal--mini") => `<span class="sv-seal ${cls}" aria-hidden="true"><img src="${EMBLEM}" alt="" /></span>`;

  const AIRPORTS = [
    ["MAA","Chennai"],["DEL","Delhi"],["BOM","Mumbai"],["BLR","Bengaluru"],["HYD","Hyderabad"],["CCU","Kolkata"],
    ["COK","Kochi"],["GOI","Goa"],["PNQ","Pune"],["AMD","Ahmedabad"],["JAI","Jaipur"],["LKO","Lucknow"],
    ["IXC","Chandigarh"],["TRV","Thiruvananthapuram"],["CJB","Coimbatore"],["IXM","Madurai"],["TRZ","Tiruchirappalli"],
    ["IXB","Bagdogra"],["GAU","Guwahati"],["PAT","Patna"],["VNS","Varanasi"],["NAG","Nagpur"],["IDR","Indore"],
    ["SXR","Srinagar"],["IXJ","Jammu"],["BBI","Bhubaneswar"],["RPR","Raipur"],["VTZ","Visakhapatnam"],["IXE","Mangaluru"],
    ["SAG","Shirdi"],["AYJ","Ayodhya"],["HSR","Rajkot"],
    ["DXB","Dubai"],["AUH","Abu Dhabi"],["SHJ","Sharjah"],["DOH","Doha"],["BAH","Bahrain"],["RUH","Riyadh"],["JED","Jeddah"],
    ["MCT","Muscat"],["KWI","Kuwait"],["SIN","Singapore"],["KUL","Kuala Lumpur"],["BKK","Bangkok"],["HKG","Hong Kong"],
    ["LHR","London"],["JFK","New York"],["EWR","Newark"],["SFO","San Francisco"],["YYZ","Toronto"],["CDG","Paris"],
    ["FRA","Frankfurt"],["AMS","Amsterdam"],["IST","Istanbul"],["CMB","Colombo"],["MLE","Malé"],["KTM","Kathmandu"],["DAC","Dhaka"]
  ];
  const POPULAR_CODES = ["MAA","BOM","DEL","BLR","HYD","CCU","COK","SAG","DXB","AUH","DOH","SIN","BKK","LHR","CMB"];
  function airportIndex() {
    const full = window.SARVADHARA_AIRPORTS;
    if (Array.isArray(full) && full.length) {
      return full.map((a) => ({ code: a.code, city: a.city, name: a.name || a.city, country: a.country || "", keywords: a.keywords || "" }));
    }
    return AIRPORTS.map(([code, city]) => ({ code, city, name: city, country: "", keywords: "" }));
  }
  function normAp(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  }
  function searchAirports(q, limit) {
    const list = airportIndex();
    const nq = normAp(q);
    const cap = limit || 12;
    if (!nq) {
      const map = new Map(list.map((a) => [a.code, a]));
      return POPULAR_CODES.map((c) => map.get(c)).filter(Boolean).slice(0, cap);
    }
    const scored = [];
    for (const a of list) {
      const code = a.code.toLowerCase();
      const city = normAp(a.city);
      const name = normAp(a.name);
      const country = normAp(a.country);
      const kw = normAp(a.keywords);
      let s = 0;
      if (code === nq) s = 1000;
      else if (code.startsWith(nq)) s = 900;
      else if (city === nq) s = 800;
      else if (city.startsWith(nq)) s = 700;
      else if (kw.split(/\s+/).some((w) => w === nq || w.startsWith(nq))) s = 650;
      else if (name.startsWith(nq)) s = 500;
      else if (city.includes(nq)) s = 400;
      else if (name.includes(nq)) s = 300;
      else if (country.startsWith(nq)) s = 200;
      else if (kw.includes(nq)) s = 150;
      // a Chennai agency: within the same match strength, Indian airports and the popular ones come first
      if (s) { if (country === "india") s += 40; if (POPULAR_CODES.indexOf(a.code) >= 0) s += 20; scored.push({ a, s }); }
    }
    scored.sort((x, y) => y.s - x.s || x.a.city.localeCompare(y.a.city) || x.a.code.localeCompare(y.a.code));
    return scored.slice(0, cap).map((x) => x.a);
  }

  const state = {
    user: null,
    search: null,
    results: [],
    filters: { lcc: false, gds: false, direct: false, refundable: false, morning: false, corporate: false },
    chosen: null,
    quote: null,
    flags: {},
    ssr: null,
    ssrPicks: { meals: [], bags: [], seats: [] },
    pax: [],
    booking: null,
  };

  // Phones block cookies from another domain, so the booking desk session is also carried by the page itself.
  let deskSession = "";
  try { deskSession = sessionStorage.getItem("svDeskSession") || ""; } catch {}
  const REFRESH_MSG = "Fares have been refreshed, please pick your flight again.";
  function api(path, body, method, signal) {
    const opt = { method: method || (body ? "POST" : "GET"), credentials: "include", headers: { Accept: "application/json" } };
    if (signal) opt.signal = signal;
    if (deskSession) opt.headers["X-SV-Session"] = deskSession;
    if (body) { opt.headers["Content-Type"] = "application/json"; opt.body = JSON.stringify(body); }
    return fetch(API + path, opt).then(async (r) => {
      let data = {};
      try { data = await r.json(); } catch {}
      const sv = r.headers.get("x-sv-session");
      if (sv) { deskSession = sv; try { sessionStorage.setItem("svDeskSession", sv); } catch {} }
      if (data && typeof data.error === "string" && /trace\s*id|session id/i.test(data.error)) { data.error = REFRESH_MSG; data.traceExpired = true; }
      if (r.status === 401 && path !== "/login") {
        throw Object.assign(new Error(data.error || "The booking desk could not start just now. Please try again."), { auth: false, data });
      }
      return Object.assign(data, { _http: r.status });
    });
  }

  // Only availability/calendar searches may be aborted. Payment and ticket requests must never be retried automatically.
  async function availabilityRequest(path, body, ms) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), ms);
    try { return await api(path, body, "POST", ac.signal); }
    finally { clearTimeout(timer); }
  }
  function greeting() {
    const h = new Date().getHours();
    if (h < 5) return "Namaste";
    if (h < 12) return "Good morning";
    if (h < 17) return "Good afternoon";
    return "Good evening";
  }
  const GUIDE_CLIPS = { search: "sarva-map", pay: "sarva-wave", book: "sarva-wave" };
  function playGuide(mode) {
    const sv = $("guideSarva"), dv = $("guideDhara");
    const clip = GUIDE_CLIPS[mode] || "sarva-map";
    if (sv && sv.dataset.clip !== clip) {
      sv.dataset.clip = clip; sv.poster = "assets/guide/" + clip + ".png";
      sv.src = "assets/guide/" + clip + ".webm";
    }
    $("loading").dataset.mode = mode || "search";
    if (!reduced) [sv, dv].forEach((v) => { if (v) { const p = v.play(); if (p && p.catch) p.catch(() => {}); } });
  }
  function showLoading(text, mode) {
    $("loading").hidden = false;
    $("loading").classList.add("scanning");
    $("loadingText").textContent = text || "Sarathi is scanning the skies…";
    playGuide(mode || (/pay|razorpay|ccavenue/i.test(text || "") ? "pay" : /ticket|hold|book/i.test(text || "") ? "book" : "search"));
    const vid = $("loadingVid");
    if (vid && !reduced) {
      const show = () => vid.classList.add("is-on");
      if (!vid.dataset.wired) {
        vid.dataset.wired = "1";
        vid.addEventListener("playing", show);
        vid.addEventListener("error", () => vid.remove());
      }
      const p = vid.play();
      if (p && p.catch) p.catch(() => {});
      if (vid.readyState >= 2) show();
    }
    $("sarathi").classList.add("busy");
    $("sxPanel")?.classList.add("think");
  }
  function hideLoading() {
    $("loading").hidden = true;
    [$("guideSarva"), $("guideDhara"), $("loadingVid")].forEach((v) => { if (v && v.pause) v.pause(); });
    $("loading").classList.remove("scanning");
    $("sxPanel")?.classList.remove("think");
    $("sarathi").classList.remove("busy");
  }
  function deskHelp() {
    return `<p class="desk-help">You can also call or WhatsApp the desk on <a href="tel:+919940299543">99402 99543</a> · <a href="https://wa.me/919940299543" target="_blank" rel="noopener">WhatsApp</a>.</p>`;
  }
  function showCare(targetId, message, retryFn) {
    const box = $(targetId);
    if (!box) return;
    box.innerHTML = `<div class="sarathi-care" role="status">${SEAL("sv-seal--mini")}<div>
      <p>${message}</p>${deskHelp()}
      ${retryFn ? `<button type="button" class="cta" id="careRetry">Retry</button>` : ""}
    </div></div>`;
    if (retryFn) $("careRetry")?.addEventListener("click", retryFn);
    sarathiSay(message);
  }

  // Running total: fare including our markup, plus extras chosen so far.
  function updateCart() {
    const bar = $("cartBar");
    if (!bar) return;
    const cur = document.querySelector(".step:not([hidden])")?.dataset.step;
    const show = !!state.quote && ["quote", "pax", "ssr", "review"].includes(cur);
    bar.hidden = !show;
    document.body.classList.toggle("has-cart", show);
    if (!show) return;
    const ch = charges();
    const ex = Number(state.extras || 0);
    $("cartBase").textContent = inr(ch.total - ex);
    $("cartExtras").textContent = inr(ex);
    $("cartTotal").textContent = inr(ch.total);
    $("cartExtrasRow").hidden = !(ex > 0);
    if ($("cartBaseRow")) $("cartBaseRow").hidden = !(ex > 0); // Fare + Extras only when extras were added; otherwise just the total
  }

  // Keep the booking in this browser tab so an accidental refresh can be undone.
  const SAVE_KEY = "svBookingState";
  function saveBooking() {
    try {
      const cur = document.querySelector(".step:not([hidden])")?.dataset.step;
      if (!state.quote || !["quote", "pax", "ssr", "review"].includes(cur)) { sessionStorage.removeItem(SAVE_KEY); return; }
      if ($("paxForm") && $("paxForm").querySelector("input,select") && cur === "pax") { try { readPaxForm(); } catch {} }
      const ssrSel = $("ssrBox") && $("ssrBox").querySelector("[data-sr]") ? (readSsr(), state.ssrSel) : state.ssrSel;
      const fd = new FormData($("searchForm"));
      const form = {};
      for (const [k, v] of fd.entries()) if (typeof v === "string") form[k] = v;
      const legs = legRows().map((row) => ({ from: row.querySelector(".leg-from").value, to: row.querySelector(".leg-to").value, date: row.querySelector(".leg-date").value }));
      sessionStorage.setItem(SAVE_KEY, JSON.stringify({
        step: cur, at: Date.now(), form, legs,
        st: {
          search: state.search, results: state.results, lists: state.lists, chosen: state.chosen, quote: state.quote, flags: state.flags,
          upsell: state.upsell, upsellPick: state.upsellPick, ssr: state.ssr, ssrLoaded: state.ssrLoaded, ssrSel: ssrSel, extras: state.extras,
          pax: state.pax, deskReq: state.deskReq, lastSearchPayload: state.lastSearchPayload, returnNote: state.returnNote, searchAt: state.searchAt, pickKey: state.pickKey, pickName: state.pickName, pickUpsell: state.pickUpsell,
        },
      }));
    } catch {}
  }
  let saveTimer = 0;
  function queueSave() { clearTimeout(saveTimer); saveTimer = setTimeout(saveBooking, 250); }

  function restoreBooking() {
    let d = null;
    try { d = JSON.parse(sessionStorage.getItem(SAVE_KEY) || "null"); } catch {}
    if (!d || !d.st || !d.st.quote || Date.now() - (d.at || 0) > 30 * 60 * 1000) return;
    Object.assign(state, d.st);
    const f = d.form || {};
    const set = (sel, v) => { const el = document.querySelector(sel); if (el && v != null && v !== "") { if (el.type === "checkbox") el.checked = v === "on"; else el.value = v; } };
    if (f.journeyType) { const r = document.querySelector('[name="journeyType"][value="' + (String(f.journeyType) === "5" ? "2" : f.journeyType) + '"]'); if (r) { r.checked = true; } }
    syncTripType();
    set("#originInput", f.origin); set("#destInput", f.dest); const _t = todayIstIso(); set("#departInput", f.depart && f.depart >= _t ? f.depart : _t); set("#returnInput", f.returnDate && f.returnDate >= (f.depart && f.depart >= _t ? f.depart : _t) ? f.returnDate : f.returnDate); syncReturnMin();
    set("#fareTypeSel", f.fareType); set('[name="cabin"]', f.cabin); set('[name="direct"]', f.direct);
    ["adults", "children", "infants"].forEach((k) => { const el = document.querySelector('[name="' + k + '"]'); const n = Number(f[k]); if (el && n >= 0 && f[k] != null && f[k] !== "") { if (![...el.options].some((o) => o.value === String(n))) { for (let i = 0; i <= n; i++) if (![...el.options].some((o) => o.value === String(i))) el.add(new Option(i, i)); } el.value = String(n); } });
    (d.legs || []).forEach((l) => { addLeg(); const rows = legRows(); const row = rows[rows.length - 1]; row.querySelector(".leg-from").value = l.from; row.querySelector(".leg-to").value = l.to; row.querySelector(".leg-date").value = l.date; });
    syncTripType();
    try { renderResults(); } catch {}
    if (d.step === "quote") { renderQuote(); renderPaxForm(); renderGroupDeskBox(); showStep("pax"); showPaxPriceAlert(); }
    else if (d.step === "pax") { renderPaxForm(); renderGroupDeskBox(); showStep("pax"); }
    else if (d.step === "ssr") { renderSsr(); restoreSsrSel(); showStep("ssr"); }
    else if (d.step === "review") { renderReview(); showStep("review"); }
  }
  function restoreSsrSel() {
    const sels = state.ssrSel || [];
    document.querySelectorAll("#ssrBox [data-sr]").forEach((el) => {
      const sel = sels[Number(el.dataset.p)]; if (!sel) return;
      const k = el.dataset.sr, sg = el.dataset.s;
      let v;
      if (k === "meal") v = sel.meals && sel.meals[sg];
      else if (k === "bag") v = sel.bags && sel.bags[sg];
      else if (k === "seat") v = sel.seats && sel.seats[sg];
      else if (k === "smeal") v = sel.staticMeal;
      else if (k === "spref") v = sel.seatPref;
      else if (k === "wch") v = sel.wheelchair;
      else if (k === "svc") { el.checked = (sel.services || []).includes(Number(el.dataset.k)); return; }
      if (v != null && v !== "") el.value = String(v);
    });
    readSsr();
  }

  const STEP_ORDER = ["login", "search", "results", "quote", "pax", "ssr", "review", "pay", "confirm"];
  const STEP_BACK = { results: "search", quote: "results", pax: "results", ssr: "pax", review: "pax", pay: "review" };
  let histQuiet = false;
  function markStep(name) {
    if (histQuiet) return;
    try {
      const st = history.state && history.state.svStep;
      if (st === name) return;
      if (!st) history.replaceState({ svStep: name }, "");
      else if (STEP_ORDER.indexOf(name) > STEP_ORDER.indexOf(st)) history.pushState({ svStep: name }, "");
      else history.replaceState({ svStep: name }, "");
    } catch (e) {}
  }
  function syncStepBack(name) {
    const back = $("stepBack"), home = $("homeLink");
    if (!back || !home) return;
    const prev = STEP_BACK[name];
    if (prev) {
      back.hidden = false;
      home.hidden = true;
      back.dataset.go = prev;
      back.textContent = prev === "search" ? "← Search" : "← Back";
      back.setAttribute("aria-label", prev === "search" ? "Back to destination search" : "Back");
    } else {
      back.hidden = true;
      home.hidden = false;
    }
  }
  function showStep(name) {
    if (name === "pay" && !state.termsAccepted) { name = "review"; renderReview(); $("reviewErr").textContent = "Please agree to the Terms & Conditions."; }
    document.querySelectorAll(".step").forEach((s) => { s.hidden = s.dataset.step !== name; });
    try { if (typeof paintSplitBar === "function") paintSplitBar(); } catch (e) {}
    if ($("logoutBtn")) $("logoutBtn").hidden = true; // customers never see Sign out on the public website
    renderTimeline(name);
    window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
    sarathiFor(name);
    if ($("paxNextBtn")) $("paxNextBtn").textContent = "Continue to review";
    if ($("paxExtrasBtn")) $("paxExtrasBtn").hidden = isGroup();
    if ($("reviewExtrasBtn")) $("reviewExtrasBtn").hidden = isGroup();
    updateCart();
    queueSave();
    if (name === "results") syncResCal();
    syncStepBack(name);
    markStep(name);
    try { if (typeof paintSharePanels === "function") paintSharePanels(); } catch (e) {}
    try { if (typeof paintCustomerSendPanel === "function") paintCustomerSendPanel(); } catch (e) {}
  }
  function shiftDate(date, delta) {
    const t = new Date(date + "T12:00:00"); t.setDate(t.getDate() + delta); return isoLocal(t);
  }
  function validDate(date) { return /^\d{4}-\d{2}-\d{2}$/.test(String(date || "")) && Number.isFinite(Date.parse(date + "T12:00:00")); }
  function nearbyDates(date) { return Array.from({ length: 7 }, (_, i) => shiftDate(date, i - 3)); }
  function calendarStatus(date) {
    const p = state.lastSearchPayload || {};
    if (date === p.depart && state.searchStatus === "empty") return { status: "empty" };
    if (date === p.depart && state.searchStatus === "error") return { status: "unknown" };
    return state.calMap?.[date] || { status: "unknown" };
  }
  function syncResCal() {
    const rc = $("resCal"), p = state.lastSearchPayload || {};
    if (!rc) return;
    rc.hidden = !validDate(p.depart) || Number(p.journeyType) === 3;
    if (rc.hidden) return;
    const today = $("departInput").min || isoLocal(new Date());
    const dates = nearbyDates(p.depart);
    const known = dates.filter(d => d >= today).map(d => calendarStatus(d).fare).filter(v => Number.isFinite(v) && v > 0);
    const min = known.length ? Math.min(...known) : null;
    $("calNote").textContent = (Number(p.journeyType) === 1 ? "Indicative one-adult one-way fares" : "Indicative one-adult outbound fares, not return totals") + " · estimated service fee for selected cabin; availability and final fare rechecked on selection.";
    if (state.calError) $("calNote").textContent = "Calendar prices could not be checked. Select a date to search live.";
    $("calPrev").disabled = p.depart <= today;
    $("resRow").innerHTML = dates.map(d => {
      const day = calendarStatus(d), past = d < today, selected = d === p.depart, priced = day.status === "available" && Number.isFinite(day.fare) && day.fare > 0;
      const low = priced && day.fare === min;
      const value = past ? "—" : day.status === "empty" ? "No flights" : priced ? inr(day.fare) : "Check fares";
      const info = past ? "Past date" : day.status === "empty" ? "Unavailable" : low ? "Lowest shown" : priced ? "Indicative" : "Search this date";
      return `<button type="button" class="cal-day ${selected ? "on" : ""} ${low ? "lowest" : ""} ${!priced ? "unpriced" : ""}" data-date="${esc(d)}" aria-pressed="${selected}" ${past ? "disabled" : ""}><span>${esc(calLabel(d))}</span><b>${esc(value)}</b><small>${esc(info)}</small></button>`;
    }).join("");
  }
  function searchDate(date) {
    const p = state.lastSearchPayload || {};
    if (!validDate(date) || date < ($("departInput").min || isoLocal(new Date())) || state.searching || Number(p.journeyType) === 3) return;
    const ret = $("returnInput");
    if ([2, 5].includes(Number(p.journeyType)) && validDate(p.returnDate) && validDate(p.depart)) {
      const offset = Math.round((Date.parse(date + "T12:00:00Z") - Date.parse(p.depart + "T12:00:00Z")) / 86400000);
      ret.value = shiftDate(p.returnDate, offset);
    }
    $("departInput").value = date;
    $("searchForm").requestSubmit();
  }

  function renderTimeline(current) {
    const tl = $("timeline");
    if (!tl) return;
    if (current === "login") { tl.innerHTML = ""; return; }
    const shown = current === "quote" ? "pax" : current === "ssr" ? "review" : current;
    const idx = STEPS.indexOf(shown);
    tl.innerHTML = STEPS.map((s, i) => {
      const cls = s === shown ? "on" : i < idx ? "done" : "";
      return `<li class="${cls}"><b><i></i></b>${STEP_LABELS[s]}</li>`;
    }).join("");
  }

  function queryOf(v) {
    const s = String(v || "").trim();
    const em = s.indexOf("—");
    const hy = em < 0 ? s.indexOf(" - ") : -1;
    if (em < 0 && hy < 0) return s.split(",")[0].trim() || s;
    const at = em >= 0 ? em : hy;
    const before = s.slice(0, at).trim();
    const after = s.slice(at + (em >= 0 ? 1 : 3)).trim();
    if (!after) return before || s;
    const hit = airportIndex().find((a) => a.code === before.toUpperCase());
    if (hit) {
      const place = hit.country ? hit.city + ", " + hit.country : hit.city;
      if (after === place) return before;
    }
    return after.split(",")[0].trim() || after;
  }
  function pickedAirport(v) {
    const s = String(v || "");
    const at = s.indexOf(" — ");
    if (at < 3) return null;
    const code = s.slice(0, at).trim().toUpperCase();
    const after = s.slice(at + 3).trim();
    const hit = airportIndex().find((a) => a.code === code);
    if (!hit) return null;
    const place = hit.country ? hit.city + ", " + hit.country : hit.city;
    return after === place ? hit : null;
  }
  function codeOf(v) {
    if (!v) return "";
    const raw = String(v).trim();
    const picked = pickedAirport(raw);
    if (picked) return picked.code;
    const em = raw.indexOf("—");
    if (em >= 0) {
      const after = raw.slice(em + 1).trim();
      if (after) return codeOf(after);
    }
    const upper = raw.toUpperCase();
    const m = upper.match(/\b([A-Z]{3})\b/);
    const list = airportIndex();
    if (m && list.some((a) => a.code === m[1])) return m[1];
    const q = normAp(queryOf(raw));
    const exact = list.find((a) => normAp(a.city) === q || a.code.toLowerCase() === q);
    if (exact) return exact.code;
    const hits = searchAirports(queryOf(raw), 8);
    if (hits.length === 1) return hits[0].code;
    if (m) return m[1];
    return "";
  }

  function fillAirports() {
    ["originInput", "destInput"].forEach((id) => attachSuggest($(id)));
  }
  function attachSuggest(input) {
    {
      if (!input || input.dataset.suggest === "1") return;
      input.dataset.suggest = "1";
      input.removeAttribute("list");
      input.setAttribute("autocomplete", "off");
      input.setAttribute("role", "combobox");
      input.setAttribute("aria-autocomplete", "list");
      const label = input.closest("label") || input.parentElement;
      label.style.position = "relative";
      const box = document.createElement("div");
      box.className = "ap-suggest";
      box.hidden = true;
      box.setAttribute("role", "listbox");
      box.id = input.id + "Suggest";
      input.setAttribute("aria-controls", box.id);
      input.setAttribute("aria-expanded", "false");
      label.appendChild(box);

      const close = () => { box.hidden = true; box.innerHTML = ""; input.setAttribute("aria-expanded", "false"); };
      const choose = (a) => {
        const place = a.country ? a.city + ", " + a.country : a.city;
        input.value = a.code + " — " + place;
        close();
        input.dispatchEvent(new Event("change", { bubbles: true }));
      };
      const show = () => {
        const hits = searchAirports(queryOf(input.value), 12);
        if (!hits.length) { close(); return; }
        const q = String(queryOf(input.value) || "").trim();
        const hl = (t) => { const s = String(t || ""); if (!q) return esc(s); const i = s.toLowerCase().indexOf(q.toLowerCase()); return i < 0 ? esc(s) : esc(s.slice(0, i)) + "<mark>" + esc(s.slice(i, i + q.length)) + "</mark>" + esc(s.slice(i + q.length)); };
        box.innerHTML = hits.map((a) => `<button type="button" role="option" data-idx="${esc(a.code)}"><b>${hl(a.code)}</b><span><strong>${hl(a.city)}</strong><small>${hl(a.name)}${a.country ? ", " + esc(a.country) : ""}</small></span></button>`).join("");
        box._hits = hits;
        box.hidden = false;
        input.setAttribute("aria-expanded", "true");
      };
      input.addEventListener("input", show);
      // A click on the field label selects the whole city. Keep a caret at the end so Backspace deletes one character.
      const releaseSelection = () => {
        if (document.activeElement !== input || !input.value) return;
        if (input.selectionStart === 0 && input.selectionEnd === input.value.length && input.value.includes("—")) {
          const end = input.value.length;
          try { input.setSelectionRange(end, end); } catch (err) {}
        }
      };
      input.addEventListener("focus", () => { show(); setTimeout(releaseSelection, 0); });
      // One Backspace or Delete clears a chosen city completely ("MAA — Chennai, India"), ready to type a new one.
      const isPicked = (v) => !!pickedAirport(v) || /\s—\s/.test(String(v || ""));
      input.addEventListener("keydown", (e) => {
        if (e.key !== "Backspace" && e.key !== "Delete") return;
        if (!isPicked(input.value)) return;
        e.preventDefault();
        input.value = "";
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      // Some phone keyboards do not send keydown for Backspace: if a chosen city loses characters, clear it all.
      let before = "";
      input.addEventListener("beforeinput", () => { before = input.value; });
      input.addEventListener("input", (e) => {
        if (e.inputType && /^delete/.test(e.inputType) && isPicked(before) && input.value !== "" && input.value.length < before.length) {
          input.value = ""; before = ""; show();
        }
      });
      input.addEventListener("blur", () => { setTimeout(close, 150); });
      box.addEventListener("mousedown", (e) => {
        const b = e.target.closest("button");
        if (!b) return;
        e.preventDefault();
        const hit = (box._hits || []).find((a) => a.code === b.dataset.idx);
        if (hit) choose(hit);
      });
    }
  }

  // A tap anywhere in a date box (its label, the text or the icon) opens the calendar, not only the small icon.
  function openDateOnTap(e) {
    const t = e.target;
    if (!t || !t.closest) return;
    let inp = null;
    if (t.matches('input[type="date"]')) inp = t;
    else { const lab = t.closest("label"); if (lab && !t.closest('select,button,a,textarea,input')) inp = lab.querySelector('input[type="date"]'); }
    if (!inp || inp.disabled || inp.readOnly || typeof inp.showPicker !== "function") return;
    if (t !== inp) e.preventDefault(); // the label would forward a second click to the field
    try { inp.focus({ preventScroll: true }); inp.showPicker(); } catch (err) { /* if the browser refuses, the normal tap on the field still works */ }
  }
  function isoLocal(x) {
    const y = x.getFullYear();
    const m = String(x.getMonth() + 1).padStart(2, "0");
    const d = String(x.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + d;
  }
  function todayIstIso() {
    return new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
  }
  function syncReturnMin() {
    const dep = $("departInput"), ret = $("returnInput");
    if (!dep || !ret) return;
    const today = todayIstIso();
    dep.min = today;
    const base = (dep.value && dep.value >= today) ? dep.value : today;
    ret.min = base;
    if (ret.value && ret.value < base) ret.value = base;
  }
  function defaultDates() {
    const today = todayIstIso();
    const dep = $("departInput"), ret = $("returnInput");
    const plus = (n) => new Date(Date.parse(today + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
    if (dep) { dep.min = today; dep.value = plus(7); }
    if (ret) {
      ret.min = today;
      const r = plus(12);
      ret.value = r;
    }
    syncReturnMin();
  }

  function tripType() {
    const v = Number(document.querySelector('[name="journeyType"]:checked')?.value || 2);
    // One "Return" choice: within India it is searched as a Special return (one ticket, one PNR, same airline both ways);
    // abroad the return fare is already one ticket for both flights.
    if (v === 2 || v === 5) return indiaRoute() ? 5 : 2;
    return v;
  }
  function indiaRoute() {
    try {
      const o = codeOf($("originInput").value), d = codeOf($("destInput").value);
      const ind = new Set(airportIndex().filter((a) => a.country === "India").map((a) => a.code));
      if (!ind.size) AIRPORTS.slice(0, 32).forEach((a) => ind.add(a[0]));
      return !!(o && d && ind.has(o) && ind.has(d));
    } catch (e) { return false; }
  }

  /* ---------- multi-city: flight 1 uses the main From / To / Depart; flights 2 to 5 are extra rows ---------- */
  const MAX_LEGS = 5;
  function legRowHtml(n) {
    return '<div class="leg-row" data-leg="' + n + '"><p class="eyebrow leg-no">Flight ' + n + '</p>' +
      '<label class="wide"><span class="field-k"><svg class="dir-ico takeoff" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M2 22h20M6.36 17.4L4 17l-2-4l1.1-.55a2 2 0 0 1 1.8 0l.17.1a2 2 0 0 0 1.8 0L8 12L5 6l.9-.45a2 2 0 0 1 2.09.2l4.02 3a2 2 0 0 0 2.1.2l4.19-2.06a2.4 2.4 0 0 1 1.73-.17L21 7a1.4 1.4 0 0 1 .87 1.99l-.38.76c-.23.46-.6.84-1.07 1.08L7.58 17.2a2 2 0 0 1-1.22.18Z"/></svg> From</span><input class="leg-from" placeholder="City or code" autocomplete="off" /></label>' +
      '<label class="wide"><span class="field-k"><svg class="dir-ico land" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M2 22h20M3.77 10.77L2 9l2-4.5l1.1.55c.55.28.9.84.9 1.45s.35 1.17.9 1.45L8 8.5l3-6l1.05.53a2 2 0 0 1 1.09 1.52l.72 5.4a2 2 0 0 0 1.09 1.52l4.4 2.2c.42.22.78.55 1.01.96l.6 1.03c.49.88-.06 1.98-1.06 2.1l-1.18.15c-.47.06-.95-.02-1.37-.24L4.29 11.15a2 2 0 0 1-.52-.38"/></svg> To</span><input class="leg-to" placeholder="City or code" autocomplete="off" /></label>' +
      '<label>Depart<input class="leg-date" type="date" /></label>' +
      '<button type="button" class="ghost leg-remove" aria-label="Remove flight ' + n + '">Remove</button></div>';
  }
  function legRows() { return Array.from(document.querySelectorAll("#legRows .leg-row")); }
  function renumberLegs() {
    legRows().forEach((row, i) => { const n = i + 2; row.dataset.leg = n; row.querySelector(".leg-no").textContent = "Flight " + n; row.querySelector(".leg-remove").hidden = legRows().length <= 1; });
    $("addLegBtn").hidden = legRows().length + 1 >= MAX_LEGS;
  }
  function addLeg() {
    if (legRows().length + 1 >= MAX_LEGS) return;
    const rows = legRows();
    const prevTo = rows.length ? rows[rows.length - 1].querySelector(".leg-to").value : $("destInput").value;
    const prevDate = rows.length ? rows[rows.length - 1].querySelector(".leg-date").value : $("departInput").value;
    const wrap = document.createElement("div");
    wrap.innerHTML = legRowHtml(rows.length + 2);
    const row = wrap.firstChild;
    $("legRows").appendChild(row);
    row.querySelector(".leg-from").value = prevTo || "";
    const d = row.querySelector(".leg-date");
    d.min = todayIstIso();
    if (prevDate) { const x = new Date(prevDate + "T00:00:00"); x.setDate(x.getDate() + 3); d.value = isoLocal(x); }
    attachSuggest(row.querySelector(".leg-from"));
    attachSuggest(row.querySelector(".leg-to"));
    renumberLegs();
  }
  function readLegs() {
    const legs = [{ origin: codeOf($("originInput").value), dest: codeOf($("destInput").value), depart: $("departInput").value }];
    legRows().forEach((row) => legs.push({ origin: codeOf(row.querySelector(".leg-from").value), dest: codeOf(row.querySelector(".leg-to").value), depart: row.querySelector(".leg-date").value }));
    return legs;
  }
  function legsError(legs) {
    for (let i = 0; i < legs.length; i++) {
      const l = legs[i];
      if (!l.origin || !l.dest) return "Flight " + (i + 1) + ": please choose the From and To airports from the list.";
      if (l.origin === l.dest) return "Flight " + (i + 1) + ": From and To must be different.";
      if (!l.depart) return "Flight " + (i + 1) + ": please choose a date.";
      if (i && l.depart < legs[i - 1].depart) return "Flight " + (i + 1) + " cannot be before flight " + i + ".";
    }
    return "";
  }
  // Route and dates text for one way, return and multi-city.
  function routeLabel(s) {
    s = s || {};
    if (Array.isArray(s.legs) && s.legs.length) return s.legs.map((l) => l.origin + " → " + l.dest).join(", ");
    return (s.origin || "") + " → " + (s.dest || "");
  }
  function datesLabel(s) {
    s = s || {};
    const nice = (iso) => prettyWhen(whenParts(String(iso || "") + "T00:00")) || iso || "";
    if (Array.isArray(s.legs) && s.legs.length) return s.legs.map((l) => nice(l.depart)).join(" · ");
    return nice(s.dep) + (s.ret ? " · " + nice(s.ret) : "");
  }

  function syncTripType() {
    const jt = tripType();
    const multi = jt === 3;
    $("legsBox").hidden = !multi;
    if (multi && !legRows().length) addLeg();
    $("flight1Tag").hidden = !multi;
    $("returnWrap").hidden = jt === 1 || multi;
    $("returnInput").required = jt !== 1 && !multi;
    $("arcFrom").textContent = codeOf($("originInput").value) || "";
    $("arcTo").textContent = codeOf($("destInput").value) || "";
  }

  async function ensureSession() {
    try {
      const s = await api("/session");
      if (s.ok) {
        state.user = s.user;
        state.live = s.env === "live";
        if ($("logoutBtn")) $("logoutBtn").hidden = true;
        if (s.traceAt) startTraceClock(s.traceAt, s.traceTtlMs);
        return true;
      }
    } catch {}
    return false;
  }

  let traceTimer = 0;
  function startTraceClock(at, ttl) {
    const chip = $("traceChip");
    if (!chip) return; // the countdown timer is hidden from customers
    clearInterval(traceTimer);
    let warned = false;
    const tick = () => {
      const left = Math.max(0, (at + (ttl || 14 * 60 * 1000)) - Date.now());
      $("traceMins").textContent = Math.max(0, Math.ceil(left / 60000));
      if (left <= 3 * 60 * 1000 && left > 0 && !warned) {
        warned = true;
        sarathiSay("A gentle note: this search session will expire in a few minutes. If you are still choosing, I can search again so the fare stays fresh.");
      }
      if (left <= 0) {
        chip.hidden = true;
        clearInterval(traceTimer);
        sarathiSay("The search session has ended. Please search once more and I will fetch a fresh folio.");
      }
    };
    tick();
    traceTimer = setInterval(tick, 1000);
  }

  /* ---------- results helpers ---------- */
  function iterSegs(segments) {
    const out = [];
    const walk = (s) => {
      if (!s) return;
      if (Array.isArray(s)) s.forEach(walk);
      else if (typeof s === "object") out.push(s);
    };
    walk(segments);
    return out;
  }
  function airportCode(node) {
    if (!node) return "";
    if (typeof node === "string") return node;
    return node.AirportCode || node.Airport?.AirportCode || node.CityCode || "";
  }
  function cityName(node) {
    if (!node || typeof node === "string") return node || "";
    return node.CityName || node.Airport?.CityName || node.AirportName || airportCode(node);
  }
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  function whenParts(t) {
    const s = String(t || "");
    const m = s.match(/(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
    if (m) return { y: +m[1], mo: +m[2], d: +m[3], hm: m[4] + ":" + m[5] };
    const ms = s.match(/\/Date\((-?\d+)/);
    const dt = ms ? new Date(Number(ms[1])) : new Date(s);
    if (Number.isNaN(dt.getTime())) return null;
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(dt);
    const g = (ty) => (parts.find((p) => p.type === ty) || {}).value || "";
    const hour = g("hour") === "24" ? "00" : g("hour");
    return { y: +g("year"), mo: +g("month"), d: +g("day"), hm: hour + ":" + g("minute") };
  }
  function prettyWhen(p) {
    if (!p || !p.mo) return "";
    const dt = new Date(p.y, p.mo - 1, p.d);
    return WEEKDAYS[dt.getDay()] + ", " + p.d + " " + MONTHS[p.mo - 1];
  }
  function daySpan(a, b) {
    if (!a || !b) return 0;
    const da = Date.UTC(a.y, a.mo - 1, a.d);
    const db = Date.UTC(b.y, b.mo - 1, b.d);
    return Math.round((db - da) / 86400000);
  }
  function hhmm(t) {
    const p = whenParts(t);
    if (p && p.hm && p.hm !== ":") return p.hm;
    const m = String(t || "").match(/(\d{2}:\d{2})/);
    return m ? m[1] : "";
  }
  function durationText(mins) {
    const n = Number(mins || 0);
    if (!n) return "";
    const h = Math.floor(n / 60), m = n % 60;
    return h ? `${h}h ${m}m` : `${m}m`;
  }
  function airlineOf(r) {
    if (r.AirlineCode || r.ValidatingAirline) return r.AirlineCode || r.ValidatingAirline;
    const s = iterSegs(r.Segments)[0];
    return s?.Airline?.AirlineCode || "";
  }
  function airlineName(r) {
    const s = iterSegs(r.Segments)[0];
    return s?.Airline?.AirlineName || airlineOf(r);
  }
  function offered(r) { return custFare(r); } // customer fare (published, without TBO's own service-fee line)
  function isDirect(r) {
    const segs = iterSegs(r.Segments);
    const trips = {};
    segs.forEach((s) => {
      const t = s.TripIndicator || 1;
      trips[t] = (trips[t] || 0) + 1;
    });
    return Object.values(trips).every((n) => n <= 1) && segs.every((s) => !s.StopOver);
  }
  function legsByTrip(r) {
    const trips = { 1: [], 2: [] };
    iterSegs(r.Segments).forEach((s) => {
      const t = Number(s.TripIndicator || 1);
      (trips[t] || (trips[t] = [])).push(s);
    });
    return trips;
  }
  function logo(code) {
    const c = String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 2);
    return `https://www.gstatic.com/flights/airline_logos/70px/${encodeURIComponent(c || "XX")}.png`;
  }
  function inr(n) {
    try { return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n || 0); }
    catch { return "₹" + Math.round(n || 0); }
  }

  function flattenResults(results) {
    if (!results) return [];
    // Search may return [combined] or [[ob],[ib]] for some journey types
    if (Array.isArray(results) && results.length && Array.isArray(results[0]) && results[0][0] && results[0][0].ResultIndex) {
      // two lists: outbound / inbound — keep as pairs later; flatten with tag
      const out = [];
      results.forEach((list, i) => {
        (list || []).forEach((r) => out.push({ ...r, _leg: i === 0 ? "OB" : "IB" }));
      });
      return out;
    }
    const list = Array.isArray(results) ? results : [results];
    return list.filter((r) => r && r.ResultIndex);
  }

  function validSearchResults(raw) {
    if (!Array.isArray(raw)) return false;
    return raw.flat(Infinity).every(x => x && typeof x === "object" && !!x.ResultIndex);
  }

  function combinedOrSeparate(raw) {
    const results = raw;
    if (Array.isArray(results) && results.length >= 2 && Array.isArray(results[0]) && Array.isArray(results[1])) {
      return { ob: results[0], ib: results[1], combined: [] };
    }
    return { combined: flattenResults(results), ob: [], ib: [] };
  }

  function departureMinutes(r) {
    const first = iterSegs(r.Segments)[0]; const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm(depT(first)));
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  }
  function clockMinutes(v) { const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(v || "")); return m ? Number(m[1])*60 + Number(m[2]) : null; }
  function validHours(a, b) { return clockMinutes(a) != null && clockMinutes(b) != null && clockMinutes(a) >= 1 && clockMinutes(a) <= clockMinutes(b); }
  function arrivalStamp(r) {
    const segs = iterSegs(r.Segments);
    const first = Number((segs[0] || {}).TripIndicator || 1);
    const leg = segs.filter((x) => Number(x.TripIndicator || 1) === first);
    const last = leg[leg.length - 1] || segs[segs.length - 1];
    const p = whenParts(arrT(last));
    if (!p || !p.hm) return null;
    const hm = clockMinutes(p.hm);
    if (hm === null) return null;
    return Date.UTC(p.y, p.mo - 1, p.d) / 60000 + hm;
  }
  function departureStamp(r) {
    const first = iterSegs(r.Segments)[0];
    const p = whenParts(depT(first));
    if (!p || !p.hm) return null;
    const hm = clockMinutes(p.hm);
    if (hm === null) return null;
    return Date.UTC(p.y, p.mo - 1, p.d) / 60000 + hm;
  }
  function stopCount(r) {
    const segs = iterSegs(r.Segments);
    const first = Number((segs[0] || {}).TripIndicator || 1);
    const leg = segs.filter((x) => Number(x.TripIndicator || 1) === first);
    const tech = leg.reduce((n, x) => n + (Number(x.StopOver) ? 1 : 0), 0);
    return Math.max(0, leg.length - 1) + tech;
  }
  const SORT_LABELS = { recommended: "Recommended", price: "Lowest Fare (Cheapest first)", priceHigh: "Highest Fare", earliest: "Departure: Morning to Night (Earliest first)", latest: "Departure: Night to Morning (Latest first)", arrEarly: "Arrival: Earliest first", arrLate: "Arrival: Latest first", duration: "Duration: Shortest first", stops: "Stops: Non-stop first" };
  function sortMode() { const v = $("flightSort")?.value || "recommended"; return SORT_LABELS[v] ? v : "recommended"; }
  function syncSortButtons() {
    const mode = sortMode();
    document.querySelectorAll("#flightSortBar [data-sort]").forEach((b) => { const on = b.dataset.sort === mode; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on ? "true" : "false"); });
    const lab = $("sortActiveLabel");
    if (lab) lab.textContent = "Sorted by: " + SORT_LABELS[mode];
  }
  function sortGroups(groups) {
    const mode = sortMode();
    const minutes = (r) => iterSegs(r.Segments).reduce((sum, x) => sum + Number(x.Duration || x.AccumulatedDuration || 0), 0) || Infinity;
    const byStamp = (fn, dir) => (a, b) => {
      const x = fn(a[0]), y = fn(b[0]);
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
      return dir * (x - y);
    };
    const cmp = {
      price: (a, b) => resTotal(a[0]) - resTotal(b[0]),
      priceHigh: (a, b) => resTotal(b[0]) - resTotal(a[0]),
      earliest: byStamp(departureStamp, 1),
      latest: byStamp(departureStamp, -1),
      arrEarly: byStamp(arrivalStamp, 1),
      arrLate: byStamp(arrivalStamp, -1),
      duration: (a, b) => minutes(a[0]) - minutes(b[0]),
      stops: (a, b) => stopCount(a[0]) - stopCount(b[0]) || departureStamp(a[0]) - departureStamp(b[0]),
    }[mode];
    if (!cmp) return groups;
    // Stable sort: flights that tie keep the order TBO returned them in.
    return groups.map((g, i) => [g, i]).sort((a, b) => cmp(a[0], b[0]) || a[1] - b[1]).map((x) => x[0]);
  }
  function applyFilters(list) {
    const f = state.filters;
    return list.filter((r) => {
      if (f.lcc && !r.IsLCC) return false;
      if (f.gds && r.IsLCC) return false;
      if (f.direct && !isDirect(r)) return false;
      if (f.refundable && r.IsRefundable !== true) return false;
      const start = state.timeStart || "00:01", end = state.timeEnd || "23:59";
      const min = departureMinutes(r);
      if (start !== "00:01" || end !== "23:59") { if (min === null || min < clockMinutes(start) || min > clockMinutes(end)) return false; }
      if (f.morning && (min === null || min < 300 || min >= 720)) return false;
      return true;
    });
  }

  function depT(x) { return x ? (x.DepTime || (x.Origin && x.Origin.DepTime) || "") : ""; }
  function arrT(x) { return x ? (x.ArrTime || (x.Destination && x.Destination.ArrTime) || "") : ""; }
  function isoSpanMins(t1, t2) {
    const a = Date.parse(String(t1 || "")), b = Date.parse(String(t2 || ""));
    return (Number.isFinite(a) && Number.isFinite(b) && b > a) ? Math.round((b - a) / 60000) : 0;
  }
  function totalLegMinutes(segs) {
    if (!segs || !segs.length) return 0;
    const a = segs[0], b = segs[segs.length - 1];
    const airSum = segs.reduce((s, x) => s + (Number(x.Duration || 0) || isoSpanMins(depT(x), arrT(x))), 0);
    if (segs.length === 1) return airSum || Number(a.AccumulatedDuration || 0) || 0;
    const acc = Number(b.AccumulatedDuration || 0);
    if (acc > 0 && acc >= airSum) return acc;
    const groundSum = segs.reduce((s, x) => s + Number(x.GroundTime || 0), 0);
    const span = isoSpanMins(depT(a), arrT(b));
    if (span > 0 && span >= airSum) return span;
    return airSum + groundSum;
  }
  function segLayoverMinutes(prev, next) {
    const g = Number(next && next.GroundTime || 0);
    if (g > 0) return g;
    return isoSpanMins(arrT(prev), depT(next));
  }
  function renderLeg(segs) {
    if (!segs || !segs.length) return "";
    const a = segs[0], b = segs[segs.length - 1];
    const mins = totalLegMinutes(segs) || "";
    const stops = segs.length - 1;
    const via = segs.slice(0, -1).map((x) => airportCode(x.Destination)).join(", ");
    const term = (n) => { const t = n && n.Airport && n.Airport.Terminal; return t ? " · T" + esc(t) : ""; };
    const dep = whenParts(depT(a));
    const arr = whenParts(arrT(b));
    const plus = daySpan(dep, arr);
    const placeOrig = (node) => {
      const code = airportCode(node), city = cityName(node);
      return (city && city !== code ? esc(city) + " (" + esc(code) + ")" : esc(code)) + term(node);
    };
    const placeDest = (node) => {
      const code = airportCode(node), city = cityName(node);
      return (city && city !== code ? esc(city) + " (" + esc(code) + ")" : esc(code)) + term(node);
    };
    const when = (p, extra) => `<time>${p ? p.hm : ""}</time><span class="leg-day">${prettyWhen(p)}${extra || ""}</span>`;
    const layoverBars = stops ? segs.slice(0, -1).map((x, idx) => {
      const lm = segLayoverMinutes(x, segs[idx + 1]);
      const layCity = cityName(x.Destination) || airportCode(x.Destination);
      return `<div class="leg-layover-bar"><svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M10 2a8 8 0 1 0 8 8 8 8 0 0 0-8-8zm3.7 8.4-2.5.8-.7 2.8h-1l.4-2.5-2.1.6-.6 1.1h-.8l.4-1.5-.4-1.5h.8l.6 1.1 2.1.6-.4-2.5h1l.7 2.8 2.5.8c.4.1.4.7 0 .9z"/></svg><span><b>Plane Change</b>${lm ? " · " + esc(durationText(lm)) + " layover" : ""}${layCity ? " in " + esc(layCity) : ""}</span></div>`;
    }).join("") : "";
    return `<div class="leg">
      <div class="leg-end">${when(dep)}<small>${placeOrig(a.Origin)}</small></div>
      <div class="leg-mid-col"><div class="bar"></div><div class="dur-pill">${durationText(mins)} · ${stops ? stops + " stop" + (stops > 1 ? "s" : "") : "Non-stop"}</div>${stops && via ? `<div class="dur-via">via ${esc(via)}</div>` : ""}</div>
      <div class="leg-end leg-end-arr">${when(arr, plus > 0 ? `<i class="plus1">+${plus}</i>` : "")}<small>${placeDest(b.Destination)}</small></div>
    </div>${layoverBars}${stops ? '<ul class="leg-segs">' + segs.map((x) => {
      const ac = (x.Airline && x.Airline.AirlineCode) || "";
      return '<li><img class="seg-logo" alt="" width="18" height="18" src="' + logo(ac) + '" onerror="this.remove()" /><b>' + esc((ac + " " + ((x.Airline && x.Airline.FlightNumber) || "")).trim()) + '</b> ' + airportCode(x.Origin) + ' ' + hhmm(depT(x)) + ' <span class="seg-date">' + esc(prettyWhen(whenParts(depT(x)))) + '</span> → ' + airportCode(x.Destination) + ' ' + hhmm(arrT(x)) + ' <span class="seg-date">' + esc(prettyWhen(whenParts(arrT(x)))) + '</span></li>';
    }).join("") + '</ul>' : ""}`;
  }

  // Judge Corporate / SME from the fare that is actually priced (state.quote). state.chosen is the fare first
  // picked in the results list and stays behind when the customer switches fare under "Compare and choose your fare",
  // so a normal fare picked after a Corporate / SME one must not be treated as Corporate / SME.
  function bookedCorporate() {
    return isCorporate(state.quote || state.chosen || {});
  }
  function isCorporate(r) {
    const segs = iterSegs(r.Segments || []);
    const text = [r.ResultFareType, r.AirlineRemark, r.FareClassification?.Type, ...segs.map((s) => s.SupplierFareClass)].filter(Boolean).join(" ");
    return /corporate|\bcorp\b|\bsme\b/i.test(text);
  }
  function fareTypeLabel(r) {
    const t = String(r.ResultFareType || "").replace(/fare$/i, "").replace(/([a-z])([A-Z])/g, "$1 $2").trim();
    if (!t) return "";
    const map = { regular: "Regular fare", student: "Student fare", senior: "Senior citizen fare", "senior citizen": "Senior citizen fare", military: "Armed forces fare", "armed force": "Armed forces fare", "armed forces": "Armed forces fare" };
    return map[t.toLowerCase()] || (t + " fare");
  }

  /* ---------- airline logo, grouping of fare types, flight card ---------- */
  // Airline logos kept on our own site as data URIs (assets/airlines/logos.js), so print / PDF never shows a missing logo.
  function localAirlineLogo(code) {
    const c = String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 2);
    const m = window.SV_AIRLINE_LOGOS || {};
    return m[c] || "";
  }
  function alogo(code, cls, name) {
    const c = String(code || "").toUpperCase().slice(0, 3);
    if (name !== undefined) { // ticket: load now (not lazily) so it is there when printed; airline name stays as text
      const alt = esc(((name || "") + " " + c.slice(0, 2)).trim() + " logo");
      const local = localAirlineLogo(c);
      return `<span class="alogo ${cls || ""}${local ? " has-local" : ""}"><b>${esc(c.slice(0, 2))}</b><img class="ticket-logo" loading="eager" width="36" height="36" src="${local || logo(c)}" alt="${alt}" onerror="this.remove()" /></span>`;
    }
    // On screen: the airline's square emblem (crisp at small sizes, same shape for every airline), then our saved
    // wordmark if the emblem cannot load, then the two letters. Tickets keep the saved wordmark (above) for printing.
    const local = localAirlineLogo(c);
    const web = logo(c);
    return `<span class="alogo ${cls || ""}"><b>${esc(c.slice(0, 2))}</b><img loading="lazy" decoding="async" src="${web}" alt="" data-web="${local}" onerror="if(this.dataset.web){this.src=this.dataset.web;this.dataset.web='';}else{this.remove();}" /></span>`;
  }
  function flightNos(r) { return iterSegs(r.Segments).map((s) => ((s.Airline && s.Airline.AirlineCode) || "") + " " + ((s.Airline && s.Airline.FlightNumber) || "")).join(" · "); }
  function flightKey(r) {
    return iterSegs(r.Segments).map((s) => [s.Airline && s.Airline.AirlineCode, s.Airline && s.Airline.FlightNumber, s.DepTime || (s.Origin && s.Origin.DepTime), airportCode(s.Origin)].join("~")).join("|");
  }
  function resFareName(r) {
    const plain = /^(publish|published|regular|retail|fare|regular fare)$/i;
    let n = String((r.FareClassification && r.FareClassification.Type) || "").trim();
    if (!n || plain.test(n)) n = String((iterSegs(r.Segments)[0] || {}).SupplierFareClass || "").trim();
    if (!n || plain.test(n)) return "Standard";
    return n.replace(/[._]+/g, " ");
  }
  function resTotal(r) { return Math.round(groupFare(r) + markupFor(r, offered(r))); }
  // One flight card per flight; every fare type TBO returns for it becomes a row, Corporate / SME fares included (labelled; company GST needed).
  function groupResults(list) {
    const map = new Map();
    list.forEach((r) => { const k = flightKey(r); if (!map.has(k)) map.set(k, []); map.get(k).push(r); });
    return [...map.values()].map((g) => {
      g.sort((a, b) => resTotal(a) - resTotal(b));
      const seen = new Set();
      return g.filter((r) => { const k = String(r.ResultIndex || ""); if (seen.has(k)) return false; seen.add(k); return true; });
    });
  }
  function groupFor(r) { return groupResults((state.results || []).filter((x) => flightKey(x) === flightKey(r)))[0] || [r]; }

  function renderCard(r, i, pickIndex, opts) {
    opts = opts || {};
    const code = airlineOf(r);
    const trips = legsByTrip(r);
    const fares = opts.fares;
    // No fare row is pre-selected: the customer (or admin) must tap a fare row. Until then the card shows "From" the lowest fare.
    const sel = fares && opts.sel != null && opts.sel >= 0 ? opts.sel : -1;
    const cur = fares ? (fares[sel] || fares[0]) : r;
    const bag = iterSegs(cur.Segments)[0] || {};
    const fareType = fareTypeLabel(r);
    const fareClass = r.FareClassification?.Type && !/^(publish|regular)/i.test(r.FareClassification.Type) ? r.FareClassification.Type : "";
    const opBy = iterSegs(r.Segments).map((s) => s.Airline && s.Airline.OperatingCarrier).filter(Boolean).find((c) => c !== code);
    const left = fares ? seatsLeft(cur) : null;
    const total = opts.total != null ? opts.total : (fares ? resTotal(cur) : groupFare(r));
    const rows = fares ? `<div class="frows${sel < 0 ? " need-choice" : ""}" role="radiogroup" aria-label="Fare types">${fares.map((f, k) => {
      const sg = iterSegs(f.Segments)[0] || {}; const ref = refundOf(f);
      return `<label class="frow ${k === sel ? "on" : ""}"><input type="radio" name="fr${i}" value="${k}" ${k === sel ? "checked" : ""} /><span class="fr-ic" title="Cabin baggage">🎒 ${esc(sg.CabinBaggage || "Not listed")}</span><span class="fr-ic" title="Check-in baggage">🧳 ${esc(sg.Baggage || "Not listed")}</span><span class="fr-ref ${ref === true ? "y" : ref === false ? "n" : "u"}" title="${refundLabel(ref)}" aria-label="${refundLabel(ref)}">R</span><span class="fr-tag">${esc(resFareName(f))}</span>${isCorporate(f) ? '<span class="fr-corp" title="Corporate / SME fare: book with your company GST details">Company GST needed</span>' : ""}<b class="fr-price">${inr(resTotal(f))}</b></label>`;
    }).join("")}</div>` : "";
    const more = fares && fares.length ? `<button type="button" class="more-fares" data-more="${i}">Compare fares and rules</button>` : "";
    return `<article class="fcard tbo" style="--i:${i}" data-card="${i}">
      <div class="fc-head">
        <div class="al-block">${alogo(code)}<small class="al-no">${esc(flightNos(r))}</small></div>
        <div class="al-meta">
          <strong>${esc(airlineName(r))}</strong>
          ${opBy ? `<small>Operated by: ${esc(opBy)}</small>` : ""}
          <small>${CABIN_NAME[cabinOf(r)]}</small>
          ${left != null ? `<small class="seats-left">${left} seat(s) left</small>` : ""}
          ${fares ? "" : `<span class="pills">${fareType ? `<span class="pill ft">${esc(fareType)}</span>` : ""}${fareClass ? `<span class="pill">${esc(fareClass)}</span>` : ""}<span class="pill">${refundLabel(refundOf(r))}</span></span>`}
        </div>
      </div>
      ${Object.keys(trips).map(Number).sort((a, b) => a - b).filter((t) => trips[t] && trips[t].length).map((t) => renderLeg(trips[t])).join("")}
      ${fares ? "" : `<div class="bags">${bag.Baggage ? `<span>🧳 ${bag.Baggage}</span>` : ""}${bag.CabinBaggage ? `<span>🎒 ${bag.CabinBaggage}</span>` : ""}</div>`}
      ${rows}
      ${fares ? `<p class="fare-need-msg" role="alert" hidden>Please choose a fare option above first.</p>` : ""}
      <div class="price">
        <div class="price-amt"><b>${fares && sel < 0 && opts.total == null ? "From " : ""}${inr(total)}</b>
        <small>${isGroup() ? "for all " + groupTotal() + " passengers" : "total fare"}</small></div>
        ${more}
        <button type="button" class="cta" data-pick="${pickIndex}">View fares</button>
      </div>
    </article>`;
  }

  function paxSummary(s) {
    const a = Number(s.adults || 1), c = Number(s.children || 0), i = Number(s.infants || 0);
    return [`${a} adult${a === 1 ? "" : "s"}`, c ? `${c} child${c === 1 ? "" : "ren"}` : "", i ? `${i} infant${i === 1 ? "" : "s"}` : ""].filter(Boolean).join(", ");
  }

  /* ---------- group (10+) and convenience fee ---------- */
  function isGroup() { const g = state.search && state.search.group; return !!(g && g.parts && g.parts.length > 1); }
  function fullCounts() { const s = state.search || {}; return { 1: Number(s.adults || 1), 2: Number(s.children || 0), 3: Number(s.infants || 0) }; }
  function groupTotal() { const c = fullCounts(); return c[1] + c[2] + c[3]; }
  // Offered fare for ONE passenger of each type. TBO gives the offered fare only as a total, so it is
  // shared out by each type's published fare (base + tax + other charges) from FareBreakdown.
  function perPaxOffered(r) {
    const out = { 1: 0, 2: 0, 3: 0 };
    const total = offered(r);
    const s = state.search || {};
    const g = isGroup() ? state.search.group.searchedWith : { adults: Number(s.adults || 1), children: Number(s.children || 0), infants: Number(s.infants || 0) };
    const sc = { 1: g.adults, 2: g.children, 3: g.infants };
    let pubSum = 0; const pub = {};
    (r && r.FareBreakdown || []).forEach((fb) => {
      const t = Number(fb.PassengerType); const n = Number(fb.PassengerCount || sc[t] || 1) || 1;
      pub[t] = (Number(fb.BaseFare || 0) + Number(fb.Tax || 0) + Number(fb.OtherCharges || 0)) / n;
      pubSum += pub[t] * (sc[t] || 0);
    });
    if (!pubSum) { const n = sc[1] + sc[2] + sc[3] || 1; out[1] = out[2] = out[3] = total / n; return out; }
    [1, 2, 3].forEach((t) => { out[t] = pub[t] ? total * pub[t] / pubSum : 0; });
    return out;
  }
  function groupFare(r) {
    if (!r) return 0;
    if (!isGroup()) return offered(r);
    const per = perPaxOffered(r); const c = fullCounts();
    return Math.round(per[1] * c[1] + per[2] * c[2] + per[3] * c[3]);
  }
  function seatsLeft(r) {
    const n = iterSegs(r.Segments || []).map((x) => Number(x.NoOfSeatAvailable)).filter((x) => Number.isFinite(x) && x > 0);
    return n.length ? Math.min.apply(null, n) : null;
  }
  // Recorded markup rules: domestic ₹500 per ticket (2 Nov 2026); international commission by cabin (11 Nov 2026).
  const FEE_GST_RATE = 0; // No extra 18% on our commission. Commission is included in Fee & Surcharge.
  function countriesOf(r) {
    const set = new Set();
    iterSegs(r.Segments || []).forEach((x) => {
      [x.Origin, x.Destination].forEach((n) => { const c = n && (n.Airport ? n.Airport.CountryCode : n.CountryCode); if (c) set.add(String(c).toUpperCase()); });
    });
    return set;
  }
  function isDomestic(r) { const c = countriesOf(r); return c.size > 0 && [...c].every((x) => x === "IN"); }
  function cabinOf(r) {
    const codes = iterSegs(r.Segments || []).map((x) => Number(x.CabinClass || x.Airline && x.Airline.CabinClass || 0)).filter(Boolean);
    const code = codes.length ? Math.max.apply(null, codes) : Number(state.search && state.search.cabin || 2);
    if (code === 6) return "first";
    if (code === 4 || code === 5) return "business";
    if (code === 3) return "premium";
    return "economy";
  }
  // Longest one-way flying time (sum of the airline's segment durations, minutes).
  function flyingMinutes(r) {
    const trips = {};
    iterSegs(r.Segments || []).forEach((x) => { const t = Number(x.TripIndicator || 1); trips[t] = (trips[t] || 0) + (Number(x.Duration || 0) || 0); });
    const v = Object.values(trips);
    return v.length ? Math.max.apply(null, v) : 0;
  }
  const CABIN_NAME = { economy: "Economy", premium: "Premium Economy", business: "Business", first: "First" };
  function feeRule(r) {
    if (isDomestic(r)) return { domestic: true, label: "Domestic · ₹500 per ticket", fixed: 500 };
    const cabin = cabinOf(r);
    if (cabin === "first") return { label: "International First · 3% (min ₹5,000, max ₹15,000)", pct: 3, min: 5000, max: 15000 };
    if (cabin === "business") return { label: "International Business · 3% (min ₹3,000, max ₹10,000)", pct: 3, min: 3000, max: 10000 };
    if (cabin === "premium") return { label: "International Premium Economy · 5% (min ₹1,500)", pct: 5, min: 1500 };
    const mins = flyingMinutes(r);
    const pct = mins && mins < 240 ? 5 : 8;
    return { label: "International Economy · " + pct + "% (" + (pct === 5 ? "under 4 hours" : "4 hours or more") + ", min ₹1,000)", pct: pct, min: 1000 };
  }
  function feeForFare(rule, fare) {
    if (rule.fixed) return rule.fixed;
    let v = Math.round(fare * rule.pct / 100);
    if (rule.min && v < rule.min) v = rule.min;
    if (rule.max && v > rule.max) v = rule.max;
    return v;
  }
  // Our markup on a given fare total (same rules as charges()), so every amount from the fare page onwards includes it.
  function markupFor(r, total) {
    const base = offered(r) || 1;
    const scale = Number(total || 0) / base;
    const rule = feeRule(r); const per = perPaxOffered(r); const c = fullCounts();
    let fee = 0;
    [1, 2, 3].forEach((t) => { if (c[t]) fee += feeForFare(rule, per[t] * scale) * c[t]; });
    return fee;
  }
  // Customer total for a fare amount the airline quoted (scaled to the whole group when it is a group).
  function shownTotal(r, amount) {
    const base = offered(r) || 1;
    const fare = isGroup() ? Math.round(groupFare(r) * Number(amount || 0) / base) : Number(amount || 0);
    return Math.round(fare + markupFor(r, amount));
  }
  function custFare(r) { const f = (r && r.Fare) || {}; const pub = Number(f.PublishedFare || 0), sf = Number(f.ServiceFee || 0), off = Number(f.OfferedFare || 0); let v = pub - sf; if (!(v > 0)) v = pub || off; if (off > 0 && v < off) v = off; return v; }
  function charges() {
    const base = chargesOne(state.quote || state.chosen || {});
    const rr = state.returnQuote;
    if (!rr) return base;
    const ret = chargesOne(rr);
    return { ...base, fare: base.fare + ret.fare, fee: base.fee + ret.fee, gst: base.gst + ret.gst, total: Math.round((base.total + ret.total - (ret.extras || 0)) * 100) / 100, returnPart: ret };
  }
  function chargesOne(r) {
    const fare = groupFare(r);
    const extras = state.extras || 0;
    const rule = feeRule(r);
    const per = perPaxOffered(r);
    const c = fullCounts();
    const lines = [];
    let fee = 0;
    [[1, "adult"], [2, "child"], [3, "infant"]].forEach(([t, name]) => {
      if (!c[t]) return;
      const each = feeForFare(rule, per[t]);
      fee += each * c[t];
      lines.push(c[t] + " " + name + (c[t] === 1 ? "" : (name === "child" ? "ren" : "s")) + " × " + inr(each));
    });
    const gst = Math.round(fee * FEE_GST_RATE / 100);
    return { fare: fare, extras: extras, rule: rule, fee: fee, feeLines: lines, gst: gst, total: Math.round((fare + extras + fee + gst) * 100) / 100 };
  }
  // Customer layout, same as our tickets/invoices: Fare · K3/GST · Fee & Surcharge · Total Amount.
  function chargesHtml(ch, opts) {
    opts = opts || {};
    const row = (a, b, cls) => '<div class="pay-row' + (cls ? " " + cls : "") + '"><span>' + a + "</span><span>" + b + "</span></div>";
    const d = ch.display || displayOf(ch);
    let h = '<section class="pay-summary" aria-label="Fare breakdown"><p class="eyebrow">Fare breakdown</p>';
    if (opts.payPage) { const q = state.quote || state.chosen || {}; h += `<div class="pay-flight">${alogo(airlineOf(q), "sm")}<span><b>${esc(airlineName(q))}</b> <small>${esc(flightNos(q))}</small></span></div>`; }
    if (opts.payPage) {
      const q = state.quote || state.chosen || {};
      const sg = iterSegs(q.Segments || []);
      const w = sg.length ? whenParts(depT(sg[0])) : null;
      if (w && w.mo) h += row("Departure", esc(prettyWhen(w) + " " + w.y + ", " + w.hm));
    }
    if (opts.service) h += row("Journey", esc(opts.service));
    h += row("Fare" + (isGroup() ? "<small>" + groupTotal() + " passengers</small>" : ""), inr(d.fare));
    h += row("Taxes (K3 / GST)", d.k3gst == null ? "Not shown separately" : inr(d.k3gst));
    h += row("Fee &amp; Surcharge", inr(d.feeSurcharge));
    if (d.extras) h += row("Seat / meal / baggage", inr(d.extras));
    if (opts.payPage) {
      const conv = Number(opts.convenienceFee || 0);
      h += row("Fare total", inr(ch.total), "fare-total");
      h += row("Convenience fee<small>Payment gateway charges</small>", inr(conv), "conv");
      h += '<div class="pay-total"><span>Total payable</span><strong>' + inr(ch.total + conv) + "</strong></div>";
    } else {
      h += '<div class="pay-total"><span>Total Amount</span><strong>' + inr(ch.total) + "</strong></div>";
    }
    h += "</section>";
    return h;
  }
  function k3FromFare(fare, breakdown) {
    const read = arr => {
      if (!Array.isArray(arr)) return null;
      const pick = (keys) => {
        const rows = arr.filter(t => keys.includes(String(t?.key ?? t?.Key ?? t?.TaxCode ?? "").trim().toUpperCase()));
        if (!rows.length) return null;
        const amounts = rows.map(t => t.value ?? t.Value ?? t.Amount);
        return amounts.every(v => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v)) && Number(v) >= 0) ? amounts.reduce((a, v) => a + Number(v), 0) : null;
      };
      const k3 = pick(["K3"]);
      if (k3 !== null && k3 > 0) return k3;
      const gst = pick(["GST", "IGST", "CGST", "SGST"]);
      if (gst !== null && gst > 0) return gst;
      return k3 !== null ? k3 : gst;
    };
    const aggregate = read(fare?.TaxBreakup || fare?.TaxBreakUp);
    const pax = Array.isArray(breakdown) ? breakdown.map(b => read(b.TaxBreakup || b.TaxBreakUp)).filter(v => v !== null) : [];
    const total = pax.length ? pax.reduce((a, v) => a + v, 0) : null;
    // FareBreakdown is already aggregated by passenger type. Never add it to aggregate K3.
    if (aggregate !== null && aggregate > 0) return aggregate;
    if (total !== null && total > 0) return total;
    return aggregate !== null ? aggregate : total;
  }
  function displayOf(ch) {
    if (ch && ch.returnPart && state.returnQuote) {
      const a = displayOf({ ...ch, returnPart: null, fare: ch.fare - ch.returnPart.fare, fee: ch.fee - ch.returnPart.fee, gst: ch.gst - ch.returnPart.gst });
      const keep = state.quote; state.quote = state.returnQuote;
      let b;
      try { b = displayOf(ch.returnPart); } finally { state.quote = keep; }
      return { fare: Math.round((a.fare + b.fare) * 100) / 100, k3gst: a.k3gst == null && b.k3gst == null ? null : Math.round(((a.k3gst || 0) + (b.k3gst || 0)) * 100) / 100, feeSurcharge: Math.round((a.feeSurcharge + b.feeSurcharge) * 100) / 100, extras: a.extras || 0 };
    }
    const r = state.quote || state.chosen || {}, fo = r.Fare || {};
    const cf = custFare(r) || 1, ratio = ch.fare / cf;
    const k3 = k3FromFare(fo, r.FareBreakdown);
    const base = Math.round(Number(fo.BaseFare || 0) * ratio * 100) / 100;
    const k3r = k3 === null ? null : Math.round(k3 * ratio * 100) / 100;
    const sum = Math.round((ch.fare - base - (k3r || 0) + ch.fee + ch.gst) * 100) / 100;
    return { fare: base, k3gst: k3r, feeSurcharge: sum, extras: ch.extras || 0 };
  }
  function amountsHtml(g) {
    if (!g || g.paid == null) return "";
    const row = (a, b) => '<div class="pay-row"><span>' + a + "</span><span>" + b + "</span></div>";
    if (g.ok) return '<section class="pay-summary">' + row("Total Amount paid", inr(g.paid)) + "</section>";
    return '<section class="pay-summary">' + row("Amount paid", inr(g.paid)) + row("Amount for the bookings that went through", inr(g.bookedAmount || 0)) +
      '<div class="pay-total"><span>Refund due to you</span><strong>' + inr(g.refundDue || 0) + '</strong></div><p class="small">Our team has been told. We will confirm the refund for the part that was not booked with you; it goes back to the same payment method.</p></section>';
  }
  function groupPlanHtml() {
    if (!isGroup()) return "";
    const parts = state.search.group.parts;
    return '<div class="group-plan"><p class="eyebrow">Group of ' + groupTotal() + '</p><p>TBO allows up to 9 passengers in one booking, so we will book your group as <strong>' + parts.length + ' linked bookings on the same flight</strong>: ' +
      parts.map((p, i) => "Booking " + (i + 1) + ": " + paxSummary(p)).join(" · ") + '. Each infant stays in the same booking as an adult. You will get one PNR per booking.</p>' +
      '<p class="small">The group fare is worked out from the per-passenger fares. The airline confirms each booking\u2019s price just before booking; if the total goes up we ask you first.</p></div>';
  }

  function renderNoFlights(kind) {
    const p = state.lastSearchPayload || {}, date = p.depart || "", today = $("departInput").min || isoLocal(new Date());
    const title = kind === "error" ? "We couldn’t check flights right now" : kind === "filters" ? "No flights match your selected filters" : "No flights available for this search";
    const msg = kind === "error" ? "The availability service did not complete the search. Your route and dates are saved. Please try again." : kind === "filters" ? "Flights were returned, but none match your selected airline, cabin or departure filters. Try widening your search." : "No flights matching your search were returned for " + (validDate(date) ? calLabel(date) : "the selected date") + ". Try nearby dates or change your search.";
    const choices = validDate(date) && Number(p.journeyType) !== 3 ? nearbyDates(date).filter(d => d !== date && d >= today).sort((a,b) => {
      const ka = calendarStatus(a).status === "available" ? 0 : 1, kb = calendarStatus(b).status === "available" ? 0 : 1;
      return ka-kb || Math.abs(Date.parse(a)-Date.parse(date))-Math.abs(Date.parse(b)-Date.parse(date));
    }).slice(0,4) : [];
    const tiles = choices.map(d => {const a=calendarStatus(d);return `<button type="button" class="alt-date" data-date="${esc(d)}"><b>${esc(calLabel(d))}</b><strong>${a.status === "available" && a.fare > 0 ? esc(inr(a.fare)) : "Check flights"}</strong><small>${a.status === "available" ? "Indicative fare" : "Check availability"}</small></button>`;}).join("");
    $("resultsTitle").textContent = kind === "error" ? "Search unavailable" : "No matching flights";
    $("resultList").innerHTML = `<section class="empty-results" role="status"><div class="empty-copy"><div class="empty-icon" aria-hidden="true">⌕</div><div><h2>${title}</h2><p>${esc(msg)}</p><div class="empty-actions">${kind === "error" ? '<button type="button" class="cta" data-try-search>Try again</button>' : kind === "filters" ? '<button type="button" class="cta" data-widen-search>Clear filters and search again</button>' : choices.length ? '<button type="button" class="cta" data-date="' + esc(choices[0]) + '">Check nearby date</button>' : ""}<button type="button" class="ghost" data-go="search">Edit search</button></div></div></div>${tiles && kind !== "error" ? '<div class="empty-alternatives"><h3>Explore nearby dates</h3><p>Indicative prices when supplied; availability is checked when you select a date.</p><div class="alternate-dates">'+ tiles +'</div></div>' : ""}<div class="empty-help">${deskHelp()}</div></section>`;
    state.viewGroups = []; state.viewList = []; state.selIdx = [];
  }
  // Phones: on the results page, a one-line summary of the search replaces the big photo and form ("Modify" brings them back).
  const isPhone = () => window.matchMedia && window.matchMedia("(max-width: 760px)").matches;
  function syncMobileSummary() {
    const s = state.search || {};
    if (!$("mSumRoute")) return;
    $("mSumRoute").textContent = routeLabel(s);
    $("mSumMeta").textContent = [datesLabel(s), paxSummary(s)].filter(Boolean).join(" · ");
    document.body.classList.remove("sv-edit-search");
    // Departure-time filter starts folded on phones so the first flight is near the top.
    const td = document.querySelector("#step-results .time-disclosure");
    if (td && isPhone() && !td.dataset.mFolded) { td.open = false; td.dataset.mFolded = "1"; }
  }
  // Quick bar on the results (like TBO): fare type, Non-stop and other quick filters, and sort, without going back to the search form.
  function syncQuickBar() {
    const qb = $("quickBar"); if (!qb) return;
    const ft = ($("fareTypeSel") && $("fareTypeSel").value) || "2";
    qb.querySelectorAll("[data-qft]").forEach((b) => { const on = b.dataset.qft === ft; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on ? "true" : "false"); });
    qb.querySelectorAll("[data-qf]").forEach((b) => { const on = !!state.filters[b.dataset.qf]; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on ? "true" : "false"); });
    const qs = $("qbSort"); if (qs) qs.value = sortMode();
  }
  function renderResults() {
    try { syncQuickBar(); } catch (e) {}
    try { syncMobileSummary(); } catch (e) {}
    const lists = state.lists || { combined: state.results || [], ob: [], ib: [] };
    const split = !(lists.combined && lists.combined.length) && lists.ob && lists.ob.length && lists.ib && lists.ib.length;
    const s = state.search || {};
    $("resultsLead").textContent = routeLabel(s) + " · " + datesLabel(s) + " · " + paxSummary(s);
    $("deckMeta").textContent = datesLabel(s) + " · " + paxSummary(s);
    $("deckFrom").textContent = s.origin || "";
    $("deckTo").textContent = s.dest || "";
    $("resultTimeStart").value = state.timeStart || "00:01";
    $("resultTimeEnd").value = state.timeEnd || "23:59";
    $("resultTimeLabel").textContent = state.timeStart === "00:01" && state.timeEnd === "23:59" ? "Any time" : (state.timeStart || "00:01") + "–" + (state.timeEnd || "23:59");
    $("journeyDeck").classList.toggle("is-empty", state.searchStatus === "error" || state.searchStatus === "empty" || !state.results.length);
    syncResCal();
    if (state.returnNote) $("resultsLead").textContent += " — " + state.returnNote;
    $("filters").innerHTML = [
      ["lcc", "Low-cost airlines"],
      ["gds", "Full-service airlines"],
      ["direct", "Non-stop"],
      ["refundable", "Refundable"],
      ["morning", "Morning departures"],
    ].map(([k, l]) => `<button type="button" class="${state.filters[k] ? "on" : ""}" data-filter="${k}">${l}</button>`).join("");
    if (state.searchStatus === "error") return renderNoFlights("error");
    if (state.searchStatus === "empty") return renderNoFlights("empty");
    if (state.searchStatus === "filtered") return renderNoFlights("filters");
    if (split) {
      const obGroups = sortGroups(groupResults(applyFilters(lists.ob)));
      const ibGroups = sortGroups(groupResults(applyFilters(lists.ib)));
      state.viewGroups = obGroups.concat(ibGroups);
      state.selIdx = state.viewGroups.map(() => null);
      state.viewList = state.viewGroups.map((g) => g[0]);
      $("resultsTitle").textContent = `${state.viewGroups.length} flight${state.viewGroups.length === 1 ? "" : "s"} found`;
      if (!state.viewGroups.length) {
        return renderNoFlights("filters");
      }
      let n = 0;
      const block = (title, groups) => {
        let html = `<h3 class="leg-head">${esc(title)}</h3>`;
        if (!groups.length) html += `<p class="lead">No flights match these filters.</p>`;
        groups.forEach((g) => { html += renderCard(g[0], n, n, { fares: g, sel: null }); n += 1; });
        return html;
      };
      const retWhen = s.ret || (state.lastSearchPayload && state.lastSearchPayload.returnDate) || "";
      setTimeout(() => { try { paintAltReturn(); } catch (e) {} }, 0);
      $("resultList").innerHTML = block("Onward · " + (s.origin || "") + " → " + (s.dest || ""), obGroups)
        + block("Return · " + (s.dest || "") + " → " + (s.origin || "") + (retWhen ? " · " + retWhen : "") + (Number(s.journeyType) === 5 ? " · same ticket, same airline" : " · second ticket"), ibGroups);
      return;
    }
    let list = lists.combined && lists.combined.length ? lists.combined : state.results;
    list = applyFilters(list);
    const groups = sortGroups(groupResults(list));
    $("resultsTitle").textContent = `${groups.length} flight${groups.length === 1 ? "" : "s"} found`;
    if (!groups.length) {
      return renderNoFlights(state.results.length ? "filters" : "empty");
    }
    state.viewGroups = groups;
    state.selIdx = groups.map(() => null);
    state.viewList = groups.map((g) => g[0]);
    $("resultList").innerHTML = groups.map((g, i) => renderCard(g[0], i, i, { fares: g, sel: null })).join("");
    try { paintOneTop(); } catch (e) {}
    try { paintAltReturn(); } catch (e) {}
  }

  // "More fares": side-by-side comparison of every fare type for one flight.
  const FM_LABELS = ["Baggage · Cabin", "Baggage · Check-in", "Cancellation (per pax)", "Date change (per pax)", "Seat", "Meal", "Airline note", "Fare basis", "All fare benefits"];
  const FM_NA = "As per airline rules";
  const fmRuleCache = {};   // ResultIndex -> Promise of compact rules (null when unavailable)
  const fmUpsellCache = {}; // flight key -> Promise of upsell options
  // One TBO answer per fare, shared by "Compare fares and rules", "View fares" and early loading. Failed answers are never kept.
  const rawRuleCache = {}, rawUpsellCache = {};
  function ruleRaw(ri) {
    const k = String(ri || "");
    if (!rawRuleCache[k]) rawRuleCache[k] = api("/fare-rule", { resultIndex: k }).then((r) => { if (!(r && r.ok)) delete rawRuleCache[k]; return r || { ok: false }; })
      .catch((e) => { delete rawRuleCache[k]; throw e; });
    return rawRuleCache[k];
  }
  function upsellRaw(f) {
    const k = String(f.ResultIndex || "");
    if (!rawUpsellCache[k]) rawUpsellCache[k] = api("/fare-upsell", { resultIndex: f.ResultIndex, baseFare: offered(f), baseFareType: (f.FareClassification && f.FareClassification.Type) || "" })
      .then((r) => { if (!(r && r.ok)) delete rawUpsellCache[k]; return r || { ok: false }; })
      .catch(() => { delete rawUpsellCache[k]; return { ok: false }; });
    return rawUpsellCache[k];
  }
  // Start the fare lookups as soon as the customer shows interest (fare row tapped, finger on "View fares").
  function warmFare(f) { if (!f || !f.ResultIndex || state.searching) return; ruleRaw(f.ResultIndex).catch(() => {}); upsellRaw(f); }
  function clearFareCaches() { state.colRules = {}; for (const c of [fmRuleCache, fmUpsellCache, rawRuleCache, rawUpsellCache]) Object.keys(c).forEach(k => delete c[k]); state.ruleToken = (state.ruleToken || 0) + 1; state.ssrPrefetch = null; }
  function fmIsoHours(d) { const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(String(d || "")); if (!m) return null; return Number(m[1] || 0) * 24 + Number(m[2] || 0) + Number(m[3] || 0) / 60; }
  function fmCompactRules(body) {
    const out = [];
    const basis = [];
    ((body && body.FareRules) || []).forEach((fr) => {
      if (fr && fr.FareBasisCode && basis.indexOf(String(fr.FareBasisCode)) < 0) basis.push(String(fr.FareBasisCode));
      ((fr.MiniFareRules && fr.MiniFareRules.Rules) || []).forEach((r) => {
        if (!/BEFORE/i.test(String(r.DepartureType || ""))) return;
        const fees = {}; (r.PaxPenalties || []).forEach((p) => { fees[Number(p.PassengerType)] = Number(p.AirlineFee); });
        out.push({ t: Number(r.Type), from: fmIsoHours(r.FromDuration), to: r.ToDuration ? fmIsoHours(r.ToDuration) : null, fees });
      });
    });
    out.basis = basis;
    out.full = body || null;
    // Some airlines (Air India Express and others) send the fees only as a table inside the rule text, not as MiniFareRules.
    try { fmReadRuleTables(body, out); } catch (e) {}
    return out;
  }
  // Reads TBO's FareRuleDetail tables: Reschedule / Cancellation fee windows, "Other Inclusion", "No Show Window".
  // Only fills what the MiniFareRules did not already give. Fees are the airline's, exactly as TBO sent them.
  function fmReadRuleTables(body, out) {
    if (typeof DOMParser === "undefined") return;
    const html = [];
    const walk = (n, d) => { if (!n || d > 6) return; if (Array.isArray(n)) return n.forEach((x) => walk(x, d + 1));
      if (typeof n === "object") { if (typeof n.FareRuleDetail === "string") html.push(n.FareRuleDetail); Object.values(n).forEach((v) => { if (v && typeof v === "object") walk(v, d + 1); }); } };
    walk(body, 0);
    if (!html.length) return;
    const hasType = (t) => out.some((r) => r.t === t);
    const want = { 0: !hasType(0), 1: !hasType(1) };
    const txt = (e) => String((e && e.textContent) || "").replace(/\s+/g, " ").trim();
    const hrs = (n, u) => /day/i.test(u) ? n * 24 : n;
    const windowOf = (t) => {
      let m = /(\d+(?:\.\d+)?)\s*(hrs?|hours?|days?)?\s*(?:to|-|–)\s*(\d+(?:\.\d+)?)\s*(hrs?|hours?|days?)/i.exec(t);
      if (m) return { from: hrs(+m[1], m[2] || m[4]), to: hrs(+m[3], m[4]) };
      m = /(?:>|more than|above|beyond)\s*(\d+(?:\.\d+)?)\s*(hrs?|hours?|days?)/i.exec(t);
      if (m) return { from: hrs(+m[1], m[2]), to: null };
      m = /(?:<|less than|within|upto|up to|0\s*-)\s*(\d+(?:\.\d+)?)\s*(hrs?|hours?|days?)/i.exec(t);
      if (m) return { from: 0, to: hrs(+m[1], m[2]) };
      return null;
    };
    // Domestic or international, from the countries TBO gives on each segment (new airports such as NMI may not be in our list).
    const intl = (() => { try { const f = state.quote || state.chosen; const cc = []; iterSegs(f.Segments).forEach((g) => [g.Origin, g.Destination].forEach((n) => { const c = n && (n.Airport ? n.Airport.CountryCode : n.CountryCode); if (c) cc.push(String(c).toUpperCase()); }));
      if (cc.length) return cc.some((c) => c !== "IN"); return null; } catch (e) { return null; } })();
    html.forEach((h) => {
      const doc = new DOMParser().parseFromString("<body>" + h + "</body>", "text/html");
      doc.querySelectorAll("table").forEach((table) => {
        // Grid with colspan/rowspan expanded, so every cell knows the headers above it.
        const grid = [];
        Array.from(table.rows).forEach((tr, r) => {
          grid[r] = grid[r] || [];
          let c = 0;
          Array.from(tr.cells).forEach((cell) => {
            while (grid[r][c]) c++;
            const cs = Math.max(1, +cell.colSpan || 1), rs = Math.max(1, +cell.rowSpan || 1);
            for (let i = 0; i < rs; i++) for (let j = 0; j < cs; j++) { grid[r + i] = grid[r + i] || []; grid[r + i][c + j] = { t: txt(cell), cell }; }
            c += cs;
          });
        });
        grid.forEach((row, r) => {
          const label = row[0] ? row[0].t : "";
          const val = row.slice(1).map((x) => x && x.t).filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(", ");
          if (/^other inclusion/i.test(label) && val) out.inclusion = val;
          if (/^no show/i.test(label) && val) out.noShow = val;
          if (/^cabin baggage/i.test(label) && val) out.cabin = out.cabin || val;
          if (/^check.?in baggage\s*\((child|adult)/i.test(label) && val) out.checkin = out.checkin || val;
          // A fee row: first cell is a currency, the rest are amounts.
          if (!/^(INR|Rs\.?|₹)$/i.test(label)) return;
          for (let c = 1; c < row.length; c++) {
            const amt = Number(String((row[c] && row[c].t) || "").replace(/[^0-9.]/g, ""));
            if (!row[c] || !/\d/.test(row[c].t) || !Number.isFinite(amt)) continue;
            const heads = [];
            for (let k = 0; k < r; k++) { const x = grid[k] && grid[k][c]; if (x && x !== row[c] && heads[heads.length - 1] !== x.t) heads.push(x.t); }
            const all = heads.join(" | ");
            const both = /domestic/i.test(table.textContent) && /international/i.test(table.textContent);
            if (both && intl === false && /international/i.test(all) && !/domestic/i.test(all)) continue;
            if (both && intl === true && /domestic/i.test(all) && !/international/i.test(all)) continue;
            const type = /cancel/i.test(all) ? 0 : /reschedul|date change|change/i.test(all) ? 1 : -1;
            if (type < 0 || !want[type]) continue;
            const w = windowOf(heads.slice().reverse().find((t) => windowOf(t)) || "");
            if (!w) continue;
            if (out.some((x) => x.t === type && x.from === w.from && x.to === w.to && x.fromTable)) continue;
            out.push({ t: type, from: w.from, to: w.to, fees: { 1: amt }, fromTable: true });
          }
        });
      });
    });
  }
  // What the fare rule says is included (e.g. "No Inclusion", "Complimentary meal"), worded for the seat or meal line.
  function fmRuleIncl(rules, kind) {
    const inc = String((rules && rules.inclusion) || "").trim();
    if (!inc) return "";
    if (/^(no inclusion|none|nil|not applicable|na)$/i.test(inc)) return "Not included, can be bought at booking";
    const re = kind === "seat" ? /seat/i : /meal|snack|food|beverage|refreshment/i;
    // The airline may list several items ("- 30% off on Standard Seats- 20% off on Meals"): keep only this line's item.
    const items = inc.split(/\s*(?:^|[-•;,|\n]|\s-)\s*(?=\S)/).map((x) => x.trim()).filter(Boolean);
    const mine = items.filter((x) => re.test(x));
    if (!mine.length) return "Not included, can be bought at booking";
    const tidy = (x) => x.replace(/^[-–•\s]+/, "").replace(/\s+/g, " ").replace(/^./, (c) => c.toUpperCase());
    // A discount is not "included": say it as the airline does, e.g. "20% off on meals, bought at booking".
    if (mine.every((x) => /%|\boff\b|discount/i.test(x))) return mine.map(tidy).join(", ") + " (bought at booking)";
    return "Included: " + mine.map(tidy).join(", ");
  }
  // Our date-change service charge for one passenger (same rules as Manage booking: domestic flat; international % of the fare).
  function fmOurCharge(f) {
    const rule = feeRule(f);
    if (rule.fixed) return rule.fixed;
    return feeForFare(rule, offered(f));
  }
  function fmRulesFor(f) {
    const k = String(f.ResultIndex || "");
    if (!fmRuleCache[k]) fmRuleCache[k] = ruleRaw(k).then((r) => {
      if (r && r.ok) return fmCompactRules(r.fareRule);
      delete fmRuleCache[k]; // never keep a failed lookup: the next open asks again
      return { miss: true, expired: !!(r && r.traceExpired) };
    }).catch(() => { delete fmRuleCache[k]; return { miss: true, expired: false }; });
    return fmRuleCache[k];
  }
  function fmUpsellFor(f) {
    const k = flightKey(f);
    if (!fmUpsellCache[k]) fmUpsellCache[k] = upsellRaw(f).then((r) => {
      if (r && r.ok && Array.isArray(r.options)) return r.options;
      delete fmUpsellCache[k];
      return Object.assign([], { miss: true, expired: !!(r && r.traceExpired) });
    }).catch(() => { delete fmUpsellCache[k]; return Object.assign([], { miss: true, expired: false }); });
    return fmUpsellCache[k];
  }
  // TBO's portal words a benefit as "Applicable" (included in the fare) or "Payable"/"Chargeable" (costs extra).
  // Read those words from the benefit text when the included/chargeable flags are not set.
  function svcNorm(x) {
    if (!x || x.included || x.chargeable) return x;
    const words = [x.text, x.status, x.value, x.description, x.Description, x.Value].filter((v) => typeof v === "string").join(" ");
    const tail = words.split(/[|\-:]/).slice(1).join(" ") || words;
    if (/not\s+(applicable|available|allowed|included)|\bn\/?a\b/i.test(tail)) return Object.assign({}, x, { saidNo: true });
    if (/\b(applicable|included|inclusive|free|complimentary)\b/i.test(tail)) return Object.assign({}, x, { included: true });
    if (/\b(payable|chargeable|paid|charges?\s+apply|at\s+a\s+fee)\b/i.test(tail)) return Object.assign({}, x, { chargeable: true });
    return x;
  }
  // Airline text often arrives in capitals ("PRE RESERVED SEAT ASSIGNMENT"): show it in sentence case.
  function fmTidy(t) {
    let x = String(t || "").replace(/\s*\|\s*/g, ": ").replace(/\s+/g, " ").trim();
    if (x && !/[a-z]/.test(x)) x = x.toLowerCase().replace(/^./, (c) => c.toUpperCase());
    return x;
  }
  // Every benefit TBO sent for this fare, with TBO's own status: included, payable, or not included.
  function fmAllBenefits(svcs, miss) {
    const list = (svcs || []).map(svcNorm).filter((x) => x && String(x.text || "").trim());
    if (!list.length) return miss ? "Not loaded, see the note above" : "Not sent by the airline for this fare";
    const seen = {};
    return list.map((x) => {
      const raw = String(x.text);
      const bits = raw.split(/\s*\|\s*|\s+-\s+|:\s+/);
      const statusy = /applicable|payable|chargeable|included|free|complimentary|paid|n\/?a\b/i;
      const name = fmTidy(bits.length > 1 && statusy.test(bits.slice(1).join(" ")) ? bits[0] : raw);
      const k = name.toLowerCase();
      if (seen[k]) return "";
      seen[k] = 1;
      const tag = x.included ? "Included" : x.chargeable ? "Payable" : x.saidNo ? "Not included" : "";
      return tag ? name + ": " + tag : name;
    }).filter(Boolean).join("\n");
  }
  function fmBenefit(services, re) {
    const key = (x) => String((x && x.text) || "").split(/[|\-]/)[0].trim();
    return svcNorm((services || []).find((x) => re.test(key(x))) || null);
  }
  function fmSpan(hours) {
    if (hours == null || !Number.isFinite(hours)) return "";
    const total = Math.round(hours * 60);
    const days = Math.floor(total / 1440);
    const left = total - days * 1440;
    const hrs = Math.floor(left / 60);
    const mins = left - hrs * 60;
    const bit = (n, one, many) => n + " " + (n === 1 ? one : many);
    const parts = [];
    if (days) parts.push(bit(days, "day", "days"));
    if (hrs) parts.push(bit(hrs, "hour", "hours"));
    if (mins) parts.push(bit(mins, "minute", "minutes"));
    return parts.join(" ") || "0 hours";
  }
  function fmWhen(rule) {
    const a = fmSpan(rule.from);
    const b = rule.to == null ? "" : fmSpan(rule.to);
    if (a && b) return a + " to " + b + " before departure";
    if (a) return "More than " + a + " before departure";
    if (b) return "Up to " + b + " before departure";
    return "Before departure";
  }
  function fmOneFee(fee, f) {
    if (fee == null || !Number.isFinite(fee)) return "fee not listed";
    const ours = Math.round(fmOurCharge(f) || 0);
    const airline = Math.round(fee);
    return ours > 0 ? inr(airline) + " + our " + inr(ours) : inr(airline);
  }
  function fmWindowFee(rule, f) {
    const fees = rule.fees || {};
    const adult = fees[1];
    const child = fees[2];
    const infant = fees[3];
    const hasChild = child != null && Number.isFinite(child);
    const hasInfant = infant != null && Number.isFinite(infant);
    if (!hasChild && !hasInfant) return fmOneFee(adult, f);
    const parts = [];
    if (adult != null && Number.isFinite(adult)) parts.push("adult " + fmOneFee(adult, f));
    if (hasChild) parts.push("child " + fmOneFee(child, f));
    if (hasInfant) parts.push("infant " + fmOneFee(infant, f));
    return parts.length ? parts.join(", ") : "fee not listed";
  }
  function fmPenaltyText(rules, f, type) {
    if (!Array.isArray(rules)) return "";
    const list = rules.filter((r) => r.t === type).slice().sort((a, b) => (a.from || 0) - (b.from || 0));
    if (!list.length) return "";
    const groups = [];
    list.forEach((r) => {
      const when = fmWhen(r), fee = fmWindowFee(r, f);
      const g = groups.find((x) => x.when === when);
      if (!g) groups.push({ when, fees: [fee] });
      else if (g.fees.indexOf(fee) < 0) g.fees.push(fee);
    });
    return groups.map((g) => g.when + ": " + g.fees.join(" or ")).join(". ") + ".";
  }
  function fmRemark(f) {
    const raw = String((f && f.AirlineRemark) || "").replace(/\s+/g, " ").trim();
    if (!raw) return "";
    const parts = raw.split(/\s*,?\s*Segment\s+\d+\s*:\s*/i).map((s) => s.trim()).filter(Boolean);
    const seen = [];
    parts.forEach((p) => { if (!seen.some((x) => x.toLowerCase() === p.toLowerCase())) seen.push(p); });
    const bits = [];
    seen.join(" ").split(/(?<=\.)\s+|\s+(?=This is\b)/).forEach((b) => {
      const t = b.trim(), k = t.replace(/[.\s]+$/, "").toLowerCase();
      if (t && !bits.some((x) => x.replace(/[.\s]+$/, "").toLowerCase() === k)) bits.push(t);
    });
    return bits.map((b) => /[.!?]$/.test(b) ? b : b + ".").join(" ");
  }
  function fmRemarkBits(f, re) {
    const note = fmRemark(f);
    if (!note || !re.test(note)) return "";
    return note.split(". ").map((p) => p.trim()).filter((p) => p && re.test(p)).join(". ").replace(/\.$/, "");
  }
  function fmCancelText(f, rules) {
    let slabs = fmPenaltyText(rules, f, 0);
    if (slabs && rules && rules.noShow) slabs += " No-show window: " + String(rules.noShow).replace(/\bhrs?\b/gi, "hours").replace(/\s+the\s+departure/i, " departure").replace(/^within/i, "within").replace(/\.$/, "") + ".";
    if (f && f.IsRefundable === false) return slabs ? "Non-refundable. " + slabs : "Non-refundable";
    if (slabs) return slabs;
    if (f && f.IsRefundable === true) return "Refundable with a cancellation fee. The fee is not listed on this fare, so please ask our desk before you book.";
    return "The airline didn't send this fee, please ask our desk";
  }
  // Fare review page: summary of the CHOSEN fare, same data and caches as the More Fares popup.
  async function renderRuleSummary() {
    const box = $("fareRules");
    const f = state.quote || state.chosen;
    if (!box || !f) return;
    let full = formatRules(state.fareRules);
    const basis = [];
    ((state.fareRules && state.fareRules.FareRules) || []).forEach((x) => { if (x && x.FareBasisCode && !basis.includes(x.FareBasisCode)) basis.push(x.FareBasisCode); });
    const sg = iterSegs(f.Segments)[0] || {};
    const row = (a, b) => '<div class="frs-row"><span>' + a + '</span><b>' + esc(b) + '</b></div>';
    const paint = (rules, svcs, loading) => {
      const L = loading ? "loading\u2026" : null;
      box.innerHTML = '<div class="frs">' +
        row("Cancellation (per passenger)", L || fmCancelText(f, rules)) +
        row("Date change (per passenger)", L || fmChangeText(f, rules, svcs)) +
        row("Cabin baggage", sg.CabinBaggage || FM_NA) +
        row("Check-in baggage", sg.Baggage || FM_NA) +
        row("Seat", L || fmSeatText(f, svcs, rules)) +
        row("Meal", L || fmMealText(f, svcs, rules)) +
        row("Airline note", fmRemark(f) || "Not stated on this fare") +
        (L ? "" : row("All fare benefits", fmAllBenefits(svcs))) +
        '</div>' +
        (full ? '<details class="frs-full"><summary>Full airline rules</summary><div>' + full + '</div></details>' : "") +
        (basis.length ? '<p class="frs-basis">Fare basis: ' + esc(basis.join(", ")) + '</p>' : "");
    };
    paint(null, [], true);
    const token = (state.ruleToken = (state.ruleToken || 0) + 1);
    const [got, ups] = await Promise.all([fmRulesFor(f), fmUpsellFor(f)]);
    if (token !== state.ruleToken) return;
    let rules = got && got.miss ? null : got;
    // If the per-fare rule had no fee table, read the one that came with the fare quote.
    if (state.fareRules && (!rules || !rules.some((r) => r.t === 0 || r.t === 1) || !rules.inclusion)) {
      const extra = []; try { fmReadRuleTables(state.fareRules, extra); } catch (e) {}
      if (extra.length || extra.inclusion || extra.noShow) {
        const merged = (rules ? rules.slice() : []); Object.assign(merged, { basis: (rules && rules.basis) || basis, full: (rules && rules.full) || state.fareRules });
        extra.forEach((r) => { if (!merged.some((x) => x.t === r.t && !x.fromTable)) merged.push(r); });
        merged.inclusion = (rules && rules.inclusion) || extra.inclusion; merged.noShow = (rules && rules.noShow) || extra.noShow;
        rules = merged;
      }
    }
    if (rules && rules.full) full = formatRules(rules.full);
    const norm = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const name = (state.flags && state.flags.fareFamily) || resFareName(f);
    const named = (ups || []).filter(u => norm(u.fareFamily) === norm(name));
    const opt = (ups || []).find((u) => String(u.resultIndex) === String(f.ResultIndex)) || (named.length === 1 ? named[0] : null);
    paint(rules, (opt && opt.services) || [], false);
  }
  // Seat and meal benefits the airline publishes for its fare families (IndiGo: goindigo.in fare pages).
  // Used only when TBO sends no benefit details for the fare. Returns null when the fare is not known.
  function fmKnownPerks(f) {
    if (!f || String(airlineOf(f)).toUpperCase() !== "6E") return null;
    const n = String(resFareName(f) || "").toLowerCase().replace(/[^a-z+]/g, "");
    if (/stretch/.test(n)) return { seat: "Free seat of your choice", meal: "Free veg meal box and drink" };
    if (/upfront/.test(n)) return { seat: "Free front-row seat (when available)", meal: "Free snack combo" };
    if (/flexi|super6e/.test(n)) return { seat: "Free standard seat", meal: "Not included, can be bought at booking" };
    if (/saver|promo|lite|regular|sale|family|student|senior|armed/.test(n)) return { seat: "Not included, can be bought at booking", meal: "Not included, can be bought at booking" };
    return null;
  }
  function fmSeatText(f, svcs, rules) {
    const s = fmBenefit(svcs, /^(standard\s+)?seat|seat\s*(selection|assignment)/i) || fmBenefit(svcs, /seat/i);
    if (!s && fmRuleIncl(rules, "seat")) return fmRuleIncl(rules, "seat");
    const said = String((s && s.text) || "").replace(/\|/g, " ").trim();
    if (s && s.included) {
      if (/standard/i.test(said)) return "Free standard seat";
      if (/\ball\b/i.test(said)) return "Free seat (all seats)";
      if (said && !/^seat$/i.test(said) && !/applicable|included/i.test(said)) return fmTidy(said) + (/free|complimentary/i.test(said) ? "" : " (included)");
      return "Free seat included";
    }
    if (s && s.chargeable) return "Payable, choose a seat at booking";
    if (s && !s.saidNo && fmKnownPerks(f)) return fmKnownPerks(f).seat;
    if (s) return "Not included";
    const note = fmRemarkBits(f, /seat/i);
    if (note) return note;
    const known = fmKnownPerks(f);
    if (known) return known.seat;
    if (f && f.IsLCC) return /saver|promo|lite|value|sale|regular|standard/i.test(resFareName(f)) ? "Not included, can be bought at booking" : "Not listed for this fare, ask our desk";
    return "Not listed on this fare";
  }
  function fmMealText(f, svcs, rules) {
    const s = fmBenefit(svcs, /meal|food|snack|refreshment/i);
    if (!s && fmRuleIncl(rules, "meal")) return fmRuleIncl(rules, "meal");
    const said = String((s && s.text) || "").replace(/\|/g, " ").trim();
    if (s && s.included) return said && !/^meal$/i.test(said) && !/applicable|included/i.test(said) ? fmTidy(said) + (/free|complimentary/i.test(said) ? "" : " (included)") : "Included with this fare";
    if (s && s.chargeable) return "Payable, can be bought at booking";
    if (s && !s.saidNo && fmKnownPerks(f)) return fmKnownPerks(f).meal;
    if (s) return "Not included";
    if (f && f.IsFreeMealAvailable === true) return "Included with this fare";
    const known = fmKnownPerks(f);
    if (known) return known.meal;
    if (f && f.IsFreeMealAvailable === false) return f.IsLCC ? "Not included, can be bought at booking" : "Not included";
    const note = fmRemarkBits(f, /meal|food/i);
    if (note) return note;
    return "Not listed on this fare";
  }
  function fmChangeText(f, rules, svcs) {
    const slabs = fmPenaltyText(rules, f, 1);
    if (slabs) return slabs + " Fare difference is extra.";
    const s = fmBenefit(svcs, /rebook|change|reschedul/i);
    if (s && s.included) return "Included. Fare difference is extra.";
    if (s && !s.included && !s.chargeable) return "Not allowed";
    return "The airline didn't send this fee, please ask our desk";
  }
  function fmValues(f) {
    const sg = iterSegs(f.Segments)[0] || {};
    return [sg.CabinBaggage || "Not listed", sg.Baggage || "Not listed", refundLabel(refundOf(f)), "Checking the fee…", fmSeatText(f, []), fmMealText(f, []), fmRemark(f) || "Not stated on this fare", "Checking…", "Checking…"];
  }
  function fmUpsellMatch(f, ups, base) {
    const norm = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const list = ups || [];
    const named = list.filter(u => norm(u.fareFamily) === norm(resFareName(f)));
    return list.find((u) => String(u.resultIndex) === String(f.ResultIndex))
      || (named.length === 1 ? named[0] : null)
      || (base && String(f.ResultIndex) === String(base.ResultIndex) ? list.find((u) => u.isBase) : null)
      || null;
  }
  function fmShowNote(kind, g) {
    const n = $("fmNote");
    if (!n) return;
    if (!kind) { n.hidden = true; n.innerHTML = ""; return; }
    const expired = kind === "expired";
    n.innerHTML = '<span>' + (expired
      ? "These fares were found more than 15 minutes ago, so the airline has stopped sharing their charges. Refresh to see the latest fares, cancellation and date-change charges."
      : "The airline's cancellation and date-change charges didn't load just now.") +
      '</span><button type="button" class="cta" id="fmNoteBtn">' + (expired ? "Refresh fares" : "Try again") + "</button>";
    n.hidden = false;
    $("fmNoteBtn").addEventListener("click", () => {
      if (expired) { closeFareModal(); refreshExpiredSearch(); return; }
      fmShowNote(null);
      g.forEach((f, k) => { const col = $("fmCols").children[k]; const rows = col ? col.querySelectorAll(".fm-row") : []; [3, 7].forEach((i) => { if (rows[i]) rows[i].textContent = "Checking…"; }); });
      fmFillDetails(g);
    });
  }
  async function fmFillDetails(g) {
    const upsellP = fmUpsellFor(g[0]);
    let miss = null;
    await Promise.all(g.map(async (f, k) => {
      const [got, ups] = await Promise.all([fmRulesFor(f), upsellP]);
      if (state.fmOpenGroup !== g) return;
      const lost = got && got.miss ? got : (ups && ups.miss ? ups : null);
      if (lost) miss = miss === "expired" || lost.expired ? "expired" : "failed";
      const rules = got && got.miss ? null : got;
      const opt = fmUpsellMatch(f, ups, g[0]);
      const svcs = (opt && opt.services) || [];
      const col = $("fmCols").children[k];
      if (!col) return;
      const rows = col.querySelectorAll(".fm-row");
      const pending = "Not loaded, see the note above";
      const vals = [got && got.miss ? pending : fmCancelText(f, rules), got && got.miss ? pending : fmChangeText(f, rules, svcs), fmSeatText(f, svcs, rules), fmMealText(f, svcs, rules)];
      [2, 3, 4, 5].forEach((i, n) => { if (rows[i]) rows[i].textContent = vals[n]; });
      if (rows[7]) rows[7].textContent = (rules && rules.basis && rules.basis.length) ? rules.basis.join(", ") : (got && got.miss ? pending : "Not listed");
      if (rows[8]) { rows[8].textContent = fmAllBenefits(svcs, ups && ups.miss); rows[8].classList.add("fm-list"); }
      const fullHtml = rules && rules.full ? formatRules(rules.full) : "";
      const rb = col.querySelector("[data-fmrules]");
      if (rb) { rb.hidden = !fullHtml; rb._html = fullHtml; }
      if (fullHtml) [2, 3].forEach((i) => { if (rows[i] && /didn't send this fee|not listed on this fare/i.test(rows[i].textContent)) rows[i].textContent = "See Full airline rules below"; });
    }));
    if (state.fmOpenGroup === g) fmShowNote(miss, g);
    fmSyncRowHeights();
  }
  function fmSyncRowHeights() {
    const labelRows = $("fmLabels") ? $("fmLabels").querySelectorAll(".fm-row") : [];
    const cols = $("fmCols") ? Array.from($("fmCols").children) : [];
    for (let i = 0; i < labelRows.length; i++) {
      const cells = [labelRows[i]];
      cols.forEach((col) => { const row = col.querySelectorAll(".fm-row")[i]; if (row) cells.push(row); });
      cells.forEach((el) => { el.style.height = "auto"; });
      let h = 0;
      cells.forEach((el) => { h = Math.max(h, el.scrollHeight); });
      if (h < 64) h = 64;
      cells.forEach((el) => { el.style.height = h + "px"; });
    }
  }
  function openFareModal(i) {
    const g = (state.viewGroups || [])[i];
    if (!g) return;
    state.fmGroup = i;
    const sel = (state.selIdx || [])[i] ?? -1;
    state.fmOpenGroup = g;
    $("fmTitle").innerHTML = alogo(airlineOf(g[0]), "sm") + " " + esc(airlineName(g[0]) + " " + flightNos(g[0]));
    $("fmLabels").innerHTML = '<div class="fm-hd"></div>' + FM_LABELS.map((l) => '<div class="fm-row">' + l + "</div>").join("") + '<div class="fm-foot"></div>';
    $("fmCols").innerHTML = g.map((f, k) => '<div class="fm-col' + (k === sel ? " on" : "") + '"><div class="fm-hd"><span class="fr-tag">' + esc(resFareName(f)) + "</span><b>" + inr(resTotal(f)) + "</b></div>" +
      fmValues(f).map((v) => '<div class="fm-row">' + esc(v) + "</div>").join("") +
      '<div class="fm-foot"><button type="button" class="fm-rules-btn" data-fmrules="' + k + '" hidden>Full airline rules</button><button type="button" class="cta" data-fmpick="' + k + '">Book now</button></div></div>').join("");
    $("fareModal").hidden = false;
    fmShowNote(null);
    fmSyncRowHeights();
    fmFillDetails(g);
    const col = $("fmCols").children[sel];
    if (col) $("fmCols").scrollLeft = col.offsetLeft - $("fmCols").offsetLeft;
  }
  // Card "View fares" pressed before any fare row was tapped: stay on the results, explain, and point at the fare rows.
  function askFareChoice(card) {
    if (!card) return;
    if (!document.getElementById("fareNeedCss")) {
      const st = document.createElement("style");
      st.id = "fareNeedCss";
      st.textContent = ".fare-need-msg{margin:8px 0 0;padding:8px 12px;border-radius:8px;background:#fbefeb;border:1px solid #e3b7ad;color:#7a1f2b;font-size:.85rem;font-weight:600}"
        + ".frows.nudge{border-radius:8px;animation:fareNudge 1.2s ease 2}"
        + ".frows.nudge .frow{border-color:var(--maroon,#7a1f2b);box-shadow:0 0 0 2px rgba(122,31,43,.18)}"
        + "@keyframes fareNudge{0%,100%{box-shadow:none}50%{box-shadow:0 0 0 4px rgba(122,31,43,.28)}}"
        + "@media (prefers-reduced-motion:reduce){.frows.nudge{animation:none}}";
      document.head.appendChild(st);
    }
    const msg = card.querySelector(".fare-need-msg");
    if (msg) msg.hidden = false;
    const fr = card.querySelector(".frows");
    if (fr) {
      fr.classList.remove("nudge");
      void fr.offsetWidth;
      fr.classList.add("nudge");
      // Scroll vertically only: on phones the fare rows can be wider than the screen, and a sideways scroll would hide the message.
      try {
        const rc = fr.getBoundingClientRect();
        const dy = rc.top + rc.height / 2 - window.innerHeight / 2;
        if (Math.abs(dy) > 4) window.scrollBy({ top: dy, left: 0, behavior: "smooth" });
      } catch (e) {}
    }
  }

  function closeFareModal() { $("fareModal").hidden = true; $("fareModal").classList.remove("expanded"); if ($("fmFull")) $("fmFull").hidden = true; }

  /* ---------- special requests (SSR) ---------- */
  // Standard IATA special meal codes with plain names (offered for full-service fares when the
  // airline returns a static meal list or none; LCC airlines only take their own priced meals).
  const IATA_MEALS = [
    ["VGML", "Vegetarian vegan meal"], ["AVML", "Asian / Hindu vegetarian meal"], ["VJML", "Jain vegetarian meal"],
    ["VLML", "Vegetarian lacto-ovo meal"], ["VOML", "Vegetarian oriental meal"], ["RVML", "Raw vegetarian meal"],
    ["HNML", "Hindu (non-vegetarian) meal"], ["MOML", "Muslim meal"], ["KSML", "Kosher meal"],
    ["DBML", "Diabetic meal"], ["GFML", "Gluten-free meal"], ["LFML", "Low-fat meal"], ["LSML", "Low-salt meal"],
    ["LCML", "Low-calorie meal"], ["NLML", "Lactose-free meal"], ["BLML", "Bland meal"], ["CHML", "Child meal"],
    ["BBML", "Baby / infant meal"], ["FPML", "Fruit platter"], ["SFML", "Seafood meal"], ["FSML", "Fish meal"],
  ];
  const MEAL_NAMES = Object.fromEntries(IATA_MEALS);
  const WHEELCHAIR = [
    ["WCHR", "Wheelchair to the aircraft door (can climb steps and walk to the seat)"],
    ["WCHS", "Wheelchair up and down steps (cannot climb steps, can walk to the seat)"],
    ["WCHC", "Wheelchair to the seat (fully immobile)"],
  ];
  const SEAT_TYPES = { 1: "Window", 2: "Aisle", 3: "Middle" };

  function ssrTravellers() {
    const s = state.search || { adults: 1, children: 0, infants: 0 };
    const out = [];
    for (let i = 0; i < Number(s.adults || 1); i++) out.push({ PaxType: 1, label: `Adult ${i + 1}` });
    for (let i = 0; i < Number(s.children || 0); i++) out.push({ PaxType: 2, label: `Child ${i + 1}` });
    for (let i = 0; i < Number(s.infants || 0); i++) out.push({ PaxType: 3, label: `Infant ${i + 1}` });
    return out;
  }
  const asLists = (v) => !Array.isArray(v) ? [] : (v.length && Array.isArray(v[0]) ? v : [v]);
  const isNone = (o) => /^No(Baggage|Meal|Seat)?$/i.test(String(o?.Code || "")) || !o?.Code;
  const priceOf = (o) => Number(o?.Price ?? o?.Charge ?? 0) || 0;
  // Label a sector as the airline's leg of the booked itinerary, e.g. "IXM -> BLR (leg 1 of 2)".
  function legLabel(o) {
    const a = String(o?.Origin || "").toUpperCase(), b = String(o?.Destination || "").toUpperCase();
    if (!a || !b) return routeOf(o);
    const legs = iterSegs((state.quote || state.chosen || {}).Segments || []).map((x) => {
      const ap = (n) => String((n && (n.Airport ? n.Airport.AirportCode : n.AirportCode)) || "").toUpperCase();
      return [ap(x.Origin), ap(x.Destination), Number(x.TripIndicator || 1)];
    });
    const i = legs.findIndex((l) => l[0] === a && l[1] === b);
    const base = a + " → " + b;
    if (i < 0) {
      if (legs.length > 1 && legs[0][0] === a && legs[legs.length - 1][1] === b) return base + " (whole journey)";
      return base;
    }
    const trip = legs[i][2];
    const same = legs.filter((l) => l[2] === trip);
    if (same.length < 2) return base;
    return base + " (leg " + (same.indexOf(legs[i]) + 1) + " of " + same.length + ")";
  }
  const routeOf = (o) => `${o?.Origin || ""}${o?.Destination ? "–" + o.Destination : ""}`;

  function buildSsrModel(ssr) {
    const m = { bagWays: [], mealSegs: [], seatSegs: [], staticMeals: [], seatPrefs: [], services: [], dynamic: false };
    if (!ssr) return m;
    m.bagWays = asLists(ssr.Baggage).filter((l) => l.length);
    m.mealSegs = asLists(ssr.MealDynamic).filter((l) => l.length);
    (ssr.SeatDynamic || []).forEach((sd) => (sd.SegmentSeat || []).forEach((seg) => {
      const seats = [];
      (seg.RowSeats || []).forEach((row) => (row.Seats || []).forEach((s) => seats.push(s)));
      const real = seats.filter((s) => !isNone(s));
      if (real.length) m.seatSegs.push({ seats, none: seats.find(isNone) || null, route: routeOf(real[0]) });
    }));
    m.staticMeals = Array.isArray(ssr.Meal) ? ssr.Meal.filter((x) => x && x.Code) : [];
    m.seatPrefs = Array.isArray(ssr.SeatPreference) ? ssr.SeatPreference.filter((x) => x && x.Code) : [];
    const walk = (n) => {
      if (Array.isArray(n)) return n.forEach(walk);
      if (!n || typeof n !== "object") return;
      if (n.Code && (n.Text != null || n.ServiceType != null) && !n.SSRService && !n.SegmentSpecialService) { m.services.push(n); return; }
      Object.values(n).forEach(walk);
    };
    walk(ssr.SpecialServices);
    m.dynamic = !!(m.bagWays.length || m.mealSegs.length || m.seatSegs.length || m.services.length);
    // Show only the meals and services this airline returned for this flight. Each airline differs.
    return m;
  }

  function ssrPick(i) {
    state.ssrSel = state.ssrSel || [];
    return state.ssrSel[i] || (state.ssrSel[i] = { bags: {}, meals: {}, seats: {}, staticMeal: "", seatPref: "", services: [], wheelchair: "" });
  }

  function wheelchairService(code, seg) {
    const m = state.ssrModel || {};
    return (m.services || []).find((s) => String(s.Code).toUpperCase() === code && (seg == null || routeOf(s) === seg)) || null;
  }
  function isWheelchairService(s) {
    const code = String(s?.Code || "").toUpperCase();
    const text = String(s?.Text || s?.Description || "").toLowerCase();
    return /^WCH/.test(code) || text.includes("wheelchair");
  }
  function serviceName(s) {
    const code = String(s?.Code || "").toUpperCase();
    const text = titleCase(s?.Text || s?.Description || s?.Code || "Service");
    if (code === "UMNR" || /unaccompanied/.test(text.toLowerCase())) return text + " (unaccompanied minor)";
    if (code === "YP" || /young passenger/.test(text.toLowerCase())) return text + " (young passenger)";
    return text;
  }
  const DESK_KINDS = [
    ["", "No specific request"],
    ["Special meal", "Special meal"],
    ["Wheelchair assistance", "Wheelchair assistance"],
    ["Unaccompanied minor (UMNR)", "Unaccompanied minor (UMNR)"],
    ["Young passenger (YP)", "Young passenger (YP)"],
    ["Pregnancy assistance", "Pregnancy assistance"],
    ["Other specific request", "Other specific request"],
  ];
  function deskFields(i, saved) {
    const kind = saved?.kind || "";
    const details = saved?.details || "";
    return `<div class="sr-sec"><h4>Specific request</h4>
      <p class="sr-na">If this airline offers the service online, choose it above. If it is not listed, tell us here. Our desk will confirm it with the airline, and any airline charge, before it is added. Nothing is charged for this request now.</p>
      <div class="sr-grid">
        <label>Request
          <select data-desk="kind" data-p="${i}">
            ${DESK_KINDS.map(([v, t]) => `<option value="${esc(v)}"${v === kind ? " selected" : ""}>${esc(t)}</option>`).join("")}
          </select></label>
        <label>Details
          <textarea data-desk="details" data-p="${i}" rows="2" placeholder="For a child travelling alone, include age and the guardian at departure and arrival">${esc(details)}</textarea></label>
      </div></div>`;
  }
  function readDeskRequests() {
    const pax = ssrTravellers();
    const prev = state.deskReq || [];
    const next = pax.map((_, i) => prev[i] || { kind: "", details: "" });
    document.querySelectorAll("[data-desk]").forEach((el) => {
      const i = Number(el.dataset.p);
      if (!next[i]) next[i] = { kind: "", details: "" };
      if (el.dataset.desk === "kind") next[i].kind = el.value;
      if (el.dataset.desk === "details") next[i].details = String(el.value || "").trim();
    });
    state.deskReq = next;
    return next;
  }
  function deskRequestLines() {
    const pax = ssrTravellers();
    return (state.deskReq || []).map((d, i) => {
      if (!d || (!d.kind && !d.details)) return "";
      const who = pax[i]?.label || ("Traveller " + (i + 1));
      return `${who}: ${d.kind || "Specific request"}${d.details ? " — " + d.details : ""}`;
    }).filter(Boolean);
  }

  // Small food icon plus a green (veg) or red (non-veg) dot; no dot when we cannot tell.
  function mealMark(o) {
    const code = String(o.Code || "").toUpperCase();
    const txt = [o.AirlineDescription, o.Description, MEAL_NAMES[o.Code]].filter(Boolean).join(" ");
    let k = "";
    if (/^(VGML|AVML|VJML|VLML|VOML|RVML)$/.test(code)) k = "v";
    else if (/^(NVML|NVG|SFML|FSML|HNML)$/.test(code)) k = "n";
    else if (/non[\s-]*veg|chicken|egg|fish|mutton|lamb|beef|pork|prawn|seafood|keema|meat|ham\b|bacon|turkey|tuna|salami/i.test(txt)) k = "n";
    else if (/veg|paneer|jain|\bdal\b|dhal|fruit|salad|cheese|poha|upma|idli|dosa/i.test(txt)) k = "v";
    return (k === "v" ? "🟢 " : k === "n" ? "🔴 " : "") + "🍽 ";
  }
  // Aircraft-style seat grid from the airline's seat data (rows, letters, aisle gap).
  function seatMapHtml(seg, p, si) {
    const rows = {}, cols = new Set();
    seg.seats.forEach((s) => {
      if (isNone(s)) return;
      const mm = /^(\d+)\s*([A-Za-z]+)$/.exec(String(s.Code || ""));
      const row = mm ? Number(mm[1]) : Number(s.RowNo);
      const col = mm ? mm[2].toUpperCase() : String(s.SeatNo || "").toUpperCase();
      if (!row || !col) return;
      (rows[row] = rows[row] || {})[col] = s; cols.add(col);
    });
    const cl = [...cols].sort();
    const rn = Object.keys(rows).map(Number).sort((a, b) => a - b);
    if (cl.length < 2 || !rn.length) return "";
    const n = cl.length;
    const gaps = n === 4 ? [2] : n === 5 ? [2] : n === 6 ? [3] : n === 7 ? [2, 5] : n === 8 ? [2, 6] : n === 9 ? [3, 6] : n === 10 ? [3, 7] : [];
    const head = '<div class="sm-row sm-head"><i></i>' + cl.map((c, k) => (gaps.includes(k) ? '<span class="sm-aisle"></span>' : "") + "<em>" + c + "</em>").join("") + "</div>";
    const body = rn.map((r) => '<div class="sm-row"><i>' + r + "</i>" + cl.map((c, k) => {
      const gap = gaps.includes(k) ? '<span class="sm-aisle"></span>' : "";
      const s = rows[r][c];
      if (!s) return gap + '<span class="sm-gap"></span>';
      const free = Number(s.AvailablityType) === 1;
      const pr = priceOf(s);
      const cls = !free ? "taken" : pr ? "paid" : "free";
      return gap + '<button type="button" aria-label="Seat ' + esc(s.Code) + (!free ? ' unavailable' : pr ? ' ' + esc(inr(pr)) : ' free') + '" class="sm-seat ' + cls + '" data-code="' + esc(s.Code) + '" data-taken="' + (free ? 0 : 1) + '"' + (free ? "" : " disabled") + ' title="' + esc(s.Code) + (!free ? " · taken" : pr ? " · " + inr(pr) : " · free") + '">' + (free && pr ? "<small>" + pr + "</small>" : "") + "</button>";
    }).join("") + "</div>").join("");
    return '<div class="sm" style="grid-column:1/-1"><details><summary>Choose on the seat map</summary>' +
      '<div class="sm-legend"><span><i class="free"></i>Free</span><span><i class="paid"></i>Paid (price shown)</span><span><i class="taken"></i>Taken</span><span><i class="on"></i>Yours</span></div>' +
      '<div class="immersive-seat-map"><div class="cabin-view" data-cabin-p="' + p + '" data-cabin-s="' + si + '"><span>Illustrative cabin view · actual seats shown alongside</span></div><div class="sm-scroll"><div class="sm-grid" data-p="' + p + '" data-s="' + si + '">' + head + body + "</div></div></div>" +
      '<p class="sm-pick" data-p="' + p + '" data-s="' + si + '">Tap a seat to choose it.</p></details></div>';
  }
  function syncSeatMaps() {
    const box = $("ssrBox");
    if (!box) return;
    const m = state.ssrModel || { seatSegs: [] };
    const chosen = {};
    box.querySelectorAll('select[data-sr="seat"]').forEach((el) => { if (el.value) (chosen[el.dataset.s] = chosen[el.dataset.s] || {})[el.value] = el.dataset.p; });
    box.querySelectorAll(".sm-grid").forEach((g) => {
      const p = g.dataset.p, s = g.dataset.s, who = chosen[s] || {};
      g.querySelectorAll(".sm-seat").forEach((b) => {
        const o = who[b.dataset.code];
        b.classList.toggle("on", o === p);
        b.classList.toggle("other", o != null && o !== p);
        b.disabled = b.dataset.taken === "1" || (o != null && o !== p);
      });
      const note = box.querySelector('.sm-pick[data-p="' + p + '"][data-s="' + s + '"]');
      const sel = box.querySelector('select[data-sr="seat"][data-p="' + p + '"][data-s="' + s + '"]');
      if (note && sel) {
        const seg = m.seatSegs[s]; const o = sel.value && seg ? seg.seats.find((x) => x.Code === sel.value) : null;
        note.textContent = o ? "Selected seat " + o.Code + (priceOf(o) ? " · " + inr(priceOf(o)) : " · free") : "Tap a seat to choose it.";
        const photo = box.querySelector('.cabin-view[data-cabin-p="' + p + '"][data-cabin-s="' + s + '"]');
        if (photo) { const windowSeat = o && /window/i.test(SEAT_TYPES[o.SeatType] || ""); photo.classList.toggle("window-scene", !!windowSeat); photo.querySelector("span").textContent = (o ? "Selected seat " + o.Code + " · " : "") + "Illustrative " + (windowSeat ? "window" : "cabin") + " view"; }
      }
    });
  }
  function mealLabel(o) {
    const name = (o.AirlineDescription && String(o.AirlineDescription).trim()) || MEAL_NAMES[o.Code] || o.Description || o.Code;
    return `${typeof name === "string" ? titleCase(name) : o.Code} (${o.Code})`;
  }

  function renderSsr() {
    const box = $("ssrBox");
    const m = state.ssrModel = buildSsrModel(state.ssr);
    const pax = ssrTravellers();
    const prevSsrSel = (state.ssrSel && state.ssrSel.length === pax.length) ? state.ssrSel : null;
    const wheelServices = (m.services || []).filter(isWheelchairService);
    const hasWheel = wheelServices.length > 0;
    const otherServices = m.services.filter((s) => !isWheelchairService(s));
    const savedDesk = state.deskReq || [];
    const cards = pax.map((p, i) => {
      const infant = p.PaxType === 3;
      const secs = [];
      // Meals
      const mealBits = [];
      m.mealSegs.forEach((list, si) => {
        const choices = list.map((o, oi) => ({ o, oi })).filter(({ o }) => !isNone(o) && (!infant || /BBML/i.test(String(o.Code)) || /baby|infant/i.test(String(o.AirlineDescription || o.Description || ""))));
        if (infant && !choices.length) return;
        mealBits.push(`<label>Meal · ${esc(legLabel(list.find((o) => !isNone(o)) || list[0]))}
          <select data-sr="meal" data-p="${i}" data-s="${si}">
            <option value="">No meal request</option>
            ${choices.map(({ o, oi }) => `<option value="${oi}">${mealMark(o)}${esc(mealLabel(o))}${priceOf(o) ? " · " + inr(priceOf(o)) : " · included"}</option>`).join("")}
          </select></label>`);
      });
      if (m.staticMeals.length && (!m.mealSegs.length || infant)) {
        const list = infant ? m.staticMeals.filter((o) => /BBML/.test(o.Code)) : m.staticMeals;
        if (list.length) mealBits.push(`<label>Special meal
          <select data-sr="smeal" data-p="${i}">
            <option value="">Standard meal</option>
            ${list.map((o) => `<option value="${esc(o.Code)}">${mealMark(o)}${esc(mealLabel(o))}</option>`).join("")}
          </select><small>Special meals are confirmed by the airline; request at least 24 hours before departure.</small></label>`);
      }
      secs.push(`<div class="sr-sec"><h4>Meal preference</h4>${mealBits.length ? `<div class="sr-grid">${mealBits.join("")}</div>` : `<p class="sr-na">${infant ? "Infants travel on an adult's lap; the airline did not offer an infant meal for this flight." : "The airline did not offer meal choices for this flight."}</p>`}</div>`);
      // Seats
      if (!infant) {
        const seatBits = m.seatSegs.map((seg, si) => {
          const open = seg.seats.filter((s) => !isNone(s) && Number(s.AvailablityType) === 1);
          return `<label>Seat · ${esc(legLabel(seg.seats.find((x) => !isNone(x)) || {}))}
            <select data-sr="seat" data-p="${i}" data-s="${si}">
              <option value="">Any seat (assigned at check-in)</option>
              ${open.map((s) => `<option value="${esc(s.Code)}">${esc(s.Code)} · ${SEAT_TYPES[s.SeatType] || "Seat"}${priceOf(s) ? " · " + inr(priceOf(s)) : " · free"}</option>`).join("")}
            </select></label>` + seatMapHtml(seg, i, si);
        });
        if (!seatBits.length && m.seatPrefs.length) {
          seatBits.push(`<label>Seat preference<select data-sr="spref" data-p="${i}"><option value="">No preference</option>${m.seatPrefs.map((o) => `<option value="${esc(o.Code)}">${esc(titleCase(o.Description || o.Code))}</option>`).join("")}</select></label>`);
        }
        secs.push(`<div class="sr-sec"><h4>Seat${state.flags?.seatMandatory ? " (required)" : ""}</h4>${seatBits.length ? `<div class="sr-grid">${seatBits.join("")}</div>` : `<p class="sr-na">Seat selection is not offered for this flight online.</p>`}</div>`);
      }
      // Baggage
      if (!infant) {
        const bagBits = m.bagWays.map((list, wi) => `<label>Extra baggage · ${esc(legLabel(list.find((o) => !isNone(o)) || list[0]))}
          <select data-sr="bag" data-p="${i}" data-s="${wi}">
            <option value="">No extra baggage</option>
            ${list.map((o, oi) => isNone(o) ? "" : `<option value="${oi}">+${esc(o.Weight)} kg${o.Text && !/^UPTO/i.test(o.Text) ? " · " + esc(o.Text) : ""} · ${inr(priceOf(o))}</option>`).join("")}
          </select></label>`);
        secs.push(`<div class="sr-sec"><h4>Extra baggage</h4>${bagBits.length ? `<div class="sr-grid">${bagBits.join("")}</div>` : `<p class="sr-na">Extra baggage is not sold online for this flight.</p>`}</div>`);
      }
      // Assistance
      const wheelOpts = [];
      const seenWheel = new Set();
      wheelServices.forEach((svc) => {
        const code = String(svc.Code || "").toUpperCase();
        if (!code || seenWheel.has(code)) return;
        seenWheel.add(code);
        const known = (WHEELCHAIR.find(([c]) => c === code) || [])[1];
        const label = svc.Text || svc.Description || known || code;
        wheelOpts.push(`<option value="${esc(code)}">${esc(code)} · ${esc(label)}${priceOf(svc) ? " · " + inr(priceOf(svc)) : ""}</option>`);
      });
      const wheel = hasWheel ? `<label>Wheelchair assistance
          <select data-sr="wch" data-p="${i}">
            <option value="">Not needed</option>
            ${wheelOpts.join("")}
          </select></label>` : `<p class="sr-na">This airline has not offered wheelchair assistance online for this flight. You can ask our desk below.</p>`;
      const others = !infant && otherServices.length ? `<div class="sr-checks">${otherServices.map((s) => `<label><input type="checkbox" data-sr="svc" data-p="${i}" data-k="${m.services.indexOf(s)}" /> ${esc(serviceName(s))} (${esc(s.Code)}) · ${esc(legLabel(s))} · ${priceOf(s) ? inr(priceOf(s)) : "free"}</label>`).join("")}</div>` : "";
      secs.push(`<div class="sr-sec"><h4>Assistance and other services</h4><div class="sr-grid">${infant ? `<p class="sr-na">Infants share the accompanying adult's assistance.</p>` : wheel}</div>${others}</div>`);
      secs.push(deskFields(i, savedDesk[i]));
      return `<details class="sr-pax" ${i === 0 ? "open" : ""}><summary><b>${esc(p.label)}</b><span id="srSum${i}">No requests yet</span></summary><div class="sr-body">${secs.join("")}</div></details>`;
    }).join("");
    box.innerHTML = cards + `<div class="sr-total" id="srTotal"><span>Special requests total (added to the fare)</span><b id="srTotalAmt">${inr(0)}</b></div>`;
    state.extras = 0;
    if (prevSsrSel) { state.ssrSel = prevSsrSel; restoreSsrSel(); }
    box.onchange = (e) => { if (e.target.closest("[data-sr], [data-desk]")) readSsr(); };
    box.oninput = (e) => { if (e.target.closest("[data-desk]")) readDeskRequests(); };
    syncSeatMaps();
  }

  function readSsr() {
    readDeskRequests();
    const m = state.ssrModel || {};
    const pax = ssrTravellers();
    state.ssrSel = pax.map(() => ({ bags: {}, meals: {}, seats: {}, staticMeal: "", seatPref: "", services: [], wheelchair: "" }));
    document.querySelectorAll("#ssrBox [data-sr]").forEach((el) => {
      const i = Number(el.dataset.p), s = el.dataset.s, sel = state.ssrSel[i];
      if (!sel) return;
      const v = el.type === "checkbox" ? el.checked : el.value;
      if (!v) return;
      if (el.dataset.sr === "meal") sel.meals[s] = Number(v);
      if (el.dataset.sr === "bag") sel.bags[s] = Number(v);
      if (el.dataset.sr === "seat") sel.seats[s] = v;
      if (el.dataset.sr === "smeal") sel.staticMeal = v;
      if (el.dataset.sr === "spref") sel.seatPref = v;
      if (el.dataset.sr === "wch") sel.wheelchair = v;
      if (el.dataset.sr === "svc") sel.services.push(Number(el.dataset.k));
    });
    // A seat can only be taken by one traveller.
    const taken = {};
    document.querySelectorAll('#ssrBox [data-sr="seat"]').forEach((el) => {
      const key = el.dataset.s + ":" + el.value;
      if (el.value && taken[key] != null && taken[key] !== el.dataset.p) { el.value = ""; delete state.ssrSel[Number(el.dataset.p)].seats[el.dataset.s]; $("ssrErr") && ($("ssrErr").textContent = "That seat is already chosen for another traveller."); }
      else if (el.value) taken[key] = el.dataset.p;
    });
    let total = 0;
    state.ssrSel.forEach((sel, i) => {
      let sum = 0; const bits = [];
      Object.entries(sel.meals).forEach(([s, oi]) => { const o = m.mealSegs[s][oi]; sum += priceOf(o); bits.push(o.Code); });
      Object.entries(sel.bags).forEach(([s, oi]) => { const o = m.bagWays[s][oi]; sum += priceOf(o); bits.push(`+${o.Weight}kg`); });
      Object.entries(sel.seats).forEach(([s, code]) => { const o = m.seatSegs[s].seats.find((x) => x.Code === code); sum += priceOf(o); bits.push(`seat ${code}`); });
      if (sel.staticMeal) bits.push(sel.staticMeal);
      if (sel.seatPref) bits.push(sel.seatPref);
      if (sel.wheelchair) { const w = m.services.filter((x) => String(x.Code).toUpperCase() === sel.wheelchair); w.forEach((x) => { sum += priceOf(x); }); bits.push(sel.wheelchair); }
      const desk = (state.deskReq || [])[i];
      if (desk && (desk.kind || desk.details)) bits.push(desk.kind || "Specific request");
      sel.services.forEach((k) => { sum += priceOf(m.services[k]); bits.push(m.services[k].Code); });
      total += sum;
      const el = $("srSum" + i);
      if (el) el.textContent = bits.length ? `${bits.join(" · ")}${sum ? " · " + inr(sum) : ""}` : "No requests yet";
    });
    state.extras = Math.round(total * 100) / 100;
    syncSeatMaps();
    if ($("srTotalAmt")) $("srTotalAmt").textContent = inr(state.extras);
    updateCart();
    queueSave();
    return state.ssrSel;
  }

  function ssrSummaryLines() {
    const m = state.ssrModel || {};
    const pax = ssrTravellers();
    return (state.ssrSel || []).map((sel, i) => {
      const bits = [];
      Object.entries(sel.meals || {}).forEach(([s, oi]) => bits.push(mealLabel(m.mealSegs[s][oi])));
      if (sel.staticMeal) bits.push(mealLabel(m.staticMeals.find((o) => o.Code === sel.staticMeal) || { Code: sel.staticMeal }));
      Object.entries(sel.seats || {}).forEach(([s, c]) => bits.push(`Seat ${c} (${m.seatSegs[s].route})`));
      if (sel.seatPref) bits.push(`Seat preference ${sel.seatPref}`);
      Object.entries(sel.bags || {}).forEach(([s, oi]) => bits.push(`+${m.bagWays[s][oi].Weight} kg baggage`));
      if (sel.wheelchair) bits.push(`Wheelchair ${sel.wheelchair}`);
      (sel.services || []).forEach((k) => bits.push(serviceName(m.services[k])));
      return bits.length ? `${pax[i]?.label || "Traveller " + (i + 1)}: ${bits.join(", ")}` : "";
    }).filter(Boolean);
  }

  // Put each traveller's requests on that traveller inside the Book / Ticket request.
  function attachSsrToPax(pax) {
    const m = state.ssrModel || {};
    const sels = state.ssrSel || [];
    const strip = (o) => { const c = { ...o }; delete c._iata; return c; };
    pax.forEach((p, i) => {
      delete p.Baggage; delete p.MealDynamic; delete p.SeatDynamic; delete p.SpecialServices; delete p.Meal; delete p.Seat;
      const sel = sels[i];
      if (!sel) return;
      const meals = sel.meals || {}, bags = sel.bags || {}, seats = sel.seats || {};
      if (Object.keys(meals).length) {
        p.MealDynamic = m.mealSegs.map((list, s) => meals[s] != null ? list[meals[s]] : list.find(isNone)).filter(Boolean).map(strip);
      }
      if (Object.keys(bags).length) {
        p.Baggage = m.bagWays.map((list, s) => bags[s] != null ? list[bags[s]] : list.find(isNone)).filter(Boolean).map(strip);
      }
      if (Object.keys(seats).length) {
        p.SeatDynamic = m.seatSegs.map((seg, s) => seats[s] ? seg.seats.find((x) => x.Code === seats[s]) : seg.none).filter(Boolean).map(strip);
      }
      const svc = [...(sel.services || []).map((k) => m.services[k])];
      if (sel.wheelchair) svc.push(...m.services.filter((x) => String(x.Code).toUpperCase() === String(sel.wheelchair).toUpperCase()));
      if (svc.length) p.SpecialServices = svc.map(strip);
      if (sel.staticMeal) {
        const o = m.staticMeals.find((x) => x.Code === sel.staticMeal);
        p.Meal = { Code: sel.staticMeal, Description: (o && (o.Description || MEAL_NAMES[o.Code])) || sel.staticMeal };
      }
      if (sel.seatPref) {
        const o = m.seatPrefs.find((x) => x.Code === sel.seatPref);
        p.Seat = { Code: sel.seatPref, Description: (o && o.Description) || sel.seatPref };
      }
    });
    return pax;
  }

  /* ---------- passengers ---------- */
  function paxTemplate() {
    const s = state.search || { adults: 1, children: 0, infants: 0 };
    const rows = [];
    for (let i = 0; i < s.adults; i++) rows.push({ PaxType: 1, Title: "Mr", FirstName: "", LastName: "", Gender: 1, DateOfBirth: "", IsLeadPax: i === 0 });
    for (let i = 0; i < s.children; i++) rows.push({ PaxType: 2, Title: "Mstr", FirstName: "", LastName: "", Gender: 1, DateOfBirth: "", IsLeadPax: false });
    for (let i = 0; i < s.infants; i++) rows.push({ PaxType: 3, Title: "Mstr", FirstName: "", LastName: "", Gender: 1, DateOfBirth: "", IsLeadPax: false });
    return rows;
  }

  function specialFare() { return String(state.search?.fareType ?? "2"); }
  function idField(p, i) {
    const ft = specialFare();
    const air = airlineOf(state.quote || state.chosen || {});
    const doc = (p.DocumentDetails || [])[0]?.DocumentNumber || "";
    if (ft === "3" && p.PaxType !== 3) return `<label>Student ID number<input name="DocNo_${i}" value="${esc(doc)}" ${air === "SG" ? "required" : ""} placeholder="${air === "SG" ? "Required for SpiceJet" : "As on the student ID"}" /></label>`;
    if (ft === "5" && p.PaxType === 1) return `<label>Senior citizen ID number<input name="DocNo_${i}" value="${esc(doc)}" ${air === "6E" ? "required" : ""} placeholder="${air === "6E" ? "Required for IndiGo" : "Proof of age (60+)"}" /></label>`;
    return "";
  }

  // Optional frequent-flyer number (full-service airlines). Sent to the airline so it can credit miles to the traveller's own programme.
  function ffAirline() { const r = state.quote || state.chosen || {}; return r.IsLCC ? "" : String(airlineOf(r) || "").toUpperCase(); }
  function ffField(p, i) {
    const air = ffAirline();
    if (!air || !/^[A-Z0-9]{2}$/.test(air) || p.PaxType === 3) return "";
    return '<label>Frequent flyer no. <small class="pax-age">optional · ' + esc(air) + '</small><input name="FFNumber_' + i + '" value="' + esc(p.FFNumber || "") + '" maxlength="20" autocomplete="off" placeholder="For miles with ' + esc(airlineName(state.quote || state.chosen || {}) || air) + '" /></label>';
  }
  // Country name first, then the code. Sorted by name; India (+91) is the default.
  const DIAL_LIST = "Afghanistan 93|Albania 355|Algeria 213|Andorra 376|Angola 244|Argentina 54|Armenia 374|Australia 61|Austria 43|Azerbaijan 994|Bahamas 1|Bahrain 973|Bangladesh 880|Barbados 1|Belarus 375|Belgium 32|Belize 501|Benin 229|Bhutan 975|Bolivia 591|Bosnia and Herzegovina 387|Botswana 267|Brazil 55|Brunei 673|Bulgaria 359|Burkina Faso 226|Burundi 257|Cambodia 855|Cameroon 237|Canada 1|Cape Verde 238|Central African Republic 236|Chad 235|Chile 56|China 86|Colombia 57|Comoros 269|Congo 242|Democratic Republic of the Congo 243|Costa Rica 506|Côte d'Ivoire 225|Croatia 385|Cuba 53|Cyprus 357|Czech Republic 420|Denmark 45|Djibouti 253|Dominican Republic 1|Ecuador 593|Egypt 20|El Salvador 503|Equatorial Guinea 240|Eritrea 291|Estonia 372|Eswatini 268|Ethiopia 251|Fiji 679|Finland 358|France 33|Gabon 241|Gambia 220|Georgia 995|Germany 49|Ghana 233|Greece 30|Guatemala 502|Guinea 224|Guyana 592|Haiti 509|Honduras 504|Hong Kong 852|Hungary 36|Iceland 354|India 91|Indonesia 62|Iran 98|Iraq 964|Ireland 353|Israel 972|Italy 39|Jamaica 1|Japan 81|Jordan 962|Kazakhstan 7|Kenya 254|Kuwait 965|Kyrgyzstan 996|Laos 856|Latvia 371|Lebanon 961|Lesotho 266|Liberia 231|Libya 218|Liechtenstein 423|Lithuania 370|Luxembourg 352|Macau 853|Madagascar 261|Malawi 265|Malaysia 60|Maldives 960|Mali 223|Malta 356|Mauritania 222|Mauritius 230|Mexico 52|Moldova 373|Monaco 377|Mongolia 976|Montenegro 382|Morocco 212|Mozambique 258|Myanmar 95|Namibia 264|Nepal 977|Netherlands 31|New Zealand 64|Nicaragua 505|Niger 227|Nigeria 234|North Macedonia 389|Norway 47|Oman 968|Pakistan 92|Palestine 970|Panama 507|Papua New Guinea 675|Paraguay 595|Peru 51|Philippines 63|Poland 48|Portugal 351|Qatar 974|Réunion 262|Romania 40|Russia 7|Rwanda 250|Saudi Arabia 966|Senegal 221|Serbia 381|Seychelles 248|Sierra Leone 232|Singapore 65|Slovakia 421|Slovenia 386|Somalia 252|South Africa 27|South Korea 82|South Sudan 211|Spain 34|Sri Lanka 94|Sudan 249|Suriname 597|Sweden 46|Switzerland 41|Syria 963|Taiwan 886|Tajikistan 992|Tanzania 255|Thailand 66|Togo 228|Trinidad and Tobago 1|Tunisia 216|Turkey 90|Turkmenistan 993|Uganda 256|Ukraine 380|United Arab Emirates 971|United Kingdom 44|United States 1|Uruguay 598|Uzbekistan 998|Venezuela 58|Vietnam 84|Yemen 967|Zambia 260|Zimbabwe 263".split("|").map((x) => { const k = x.lastIndexOf(" "); return { name: x.slice(0, k), code: "+" + x.slice(k + 1) }; }).sort((a, b) => a.name.localeCompare(b.name, "en"));
  function dialOptions(p) {
    const code = String((p && p.CellCountryCode) || "").replace(/\s/g, "") || "+91";
    const want = (p && p.CellCountryName) || "";
    let at = DIAL_LIST.findIndex((c) => c.name === want && c.code === code);
    if (at < 0) at = DIAL_LIST.findIndex((c) => c.code === code && (code !== "+91" || c.name === "India"));
    if (at < 0) at = DIAL_LIST.findIndex((c) => c.code === code);
    const extra = at < 0 ? '<option value="' + esc(code) + '" selected>' + esc(code) + "</option>" : "";
    return extra + DIAL_LIST.map((c, k) => '<option value="' + c.code + '" data-name="' + esc(c.name) + '"' + (k === at ? " selected" : "") + ">" + esc(c.name) + " (" + c.code + ")</option>").join("");
  }
  // Date of birth is asked for children, infants, every traveller on an international trip, and senior citizen fares.
  function dobShown(p) {
    const r = state.quote || state.chosen || {};
    return Number(p && p.PaxType) !== 1 || !isDomestic(r) || specialFare() === "5";
  }
  // Date of birth as Day / Month / Year lists: phones show an empty date box as today's date, which looks filled in,
  // and the native date box is wider than its column on iPhone. The chosen date goes into a hidden field as YYYY-MM-DD.
  const MONTH_FULL = ["January","February","March","April","May","June","July","August","September","October","November","December"];
  function dobPicker(p, i) {
    const v = String(p.DateOfBirth || "").slice(0, 10), m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v) || [];
    const now = new Date().getFullYear(), t = Number(p.PaxType);
    const from = t === 3 ? now - 2 : t === 2 ? now - 12 : now - 100, to = t === 3 ? now : t === 2 ? now - 2 : now - 12;
    const opt = (val, label, sel) => `<option value="${val}" ${sel ? "selected" : ""}>${label}</option>`;
    const years = []; for (let y = to; y >= from; y--) years.push(opt(y, y, String(y) === m[1]));
    return `<label class="dob-field w2">Date of birth<span class="dob-row" data-dob="${i}">
      <select aria-label="Day of birth" data-part="d" required><option value="">Day</option>${Array.from({ length: 31 }, (_, k) => opt(String(k + 1).padStart(2, "0"), k + 1, String(k + 1).padStart(2, "0") === m[3])).join("")}</select>
      <select aria-label="Month of birth" data-part="m" required><option value="">Month</option>${MONTH_FULL.map((n, k) => opt(String(k + 1).padStart(2, "0"), n.slice(0, 3), String(k + 1).padStart(2, "0") === m[2])).join("")}</select>
      <select aria-label="Year of birth" data-part="y" required><option value="">Year</option>${years.join("")}</select>
      </span><input type="hidden" name="DateOfBirth_${i}" value="${esc(v)}" /></label>`;
  }
  function syncDob(row) {
    const g = (k) => row.querySelector('[data-part="' + k + '"]').value;
    const d = g("d"), mo = g("m"), y = g("y"), hid = row.parentElement.querySelector('input[type="hidden"]');
    let val = "";
    if (d && mo && y) {
      const dt = new Date(Number(y), Number(mo) - 1, Number(d));
      if (dt.getMonth() === Number(mo) - 1 && dt <= new Date()) val = y + "-" + mo + "-" + d;
    }
    hid.value = val;
    const lb = row.closest("label"); let warn = lb.querySelector(".dob-warn");
    const bad = d && mo && y && !val;
    if (bad && !warn) { warn = document.createElement("small"); warn.className = "field-err dob-warn"; warn.textContent = "That date does not exist, please check it"; lb.appendChild(warn); }
    if (!bad && warn) warn.remove();
  }

  /* ---------- Saved passenger autofill: Admin Wallet Mode only, stored only in this browser ---------- */
  const SAVED_PAX_KEY = "sv_admin_saved_passengers";
  function savedPaxOn() { try { return !!(window.SVDesk && window.SVDesk.isActive && window.SVDesk.isActive()); } catch (e) { return false; } }
  function loadSavedPax() {
    try { const a = JSON.parse(localStorage.getItem(SAVED_PAX_KEY) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  }
  function paxKey(p) { return [p.FirstName, p.LastName].map((x) => String(x || "").toLowerCase().replace(/[^a-z0-9]/g, "")).join("|") + "|" + String(p.DateOfBirth || "").slice(0, 10); }
  function saveAdminPassengers() {
    if (!savedPaxOn()) return;
    const chk = document.getElementById("adminSaveTravellersChk");
    if (chk && !chk.checked) return;
    try {
      const list = loadSavedPax();
      (state.pax || []).forEach((p) => {
        if (!String(p.FirstName || "").trim() || !String(p.LastName || "").trim()) return;
        const rec = { Title: p.Title || "", FirstName: String(p.FirstName).trim(), LastName: String(p.LastName).trim(), Gender: Number(p.Gender) || 1,
          DateOfBirth: String(p.DateOfBirth || "").slice(0, 10), Nationality: p.Nationality || "IN", PassportNo: p.PassportNo || "", PassportExpiry: p.PassportExpiry || "",
          Email: p.IsLeadPax ? (p.Email || "") : "", ContactNo: p.IsLeadPax ? (p.ContactNo || "") : "", CellCountryCode: p.IsLeadPax ? (p.CellCountryCode || "") : "", at: Date.now() };
        const k = paxKey(rec);
        const at = list.findIndex((x) => paxKey(x) === k || (!rec.DateOfBirth && paxKey(x).split("|").slice(0, 2).join("|") === k.split("|").slice(0, 2).join("|") && !x.DateOfBirth));
        if (at >= 0) { const old = list[at]; if (!rec.DateOfBirth && old.DateOfBirth) rec.DateOfBirth = old.DateOfBirth; if (!rec.PassportNo && old.PassportNo) { rec.PassportNo = old.PassportNo; rec.PassportExpiry = old.PassportExpiry; } if (!rec.Email && old.Email) rec.Email = old.Email; if (!rec.ContactNo && old.ContactNo) { rec.ContactNo = old.ContactNo; rec.CellCountryCode = old.CellCountryCode; } list.splice(at, 1); }
        list.unshift(rec);
      });
      localStorage.setItem(SAVED_PAX_KEY, JSON.stringify(list.slice(0, 100)));
    } catch (e) {}
  }
  function savedPaxMatches(q) {
    const norm = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
    const query = norm(q);
    if (!query) return [];
    const words = query.split(" ");
    return loadSavedPax().filter((p) => {
      const full = norm([p.Title, p.FirstName, p.LastName].join(" "));
      const names = norm(p.FirstName + " " + p.LastName);
      return words.every((w) => names.includes(w) || full.includes(w));
    }).slice(0, 8);
  }
  function closeSavedPaxList() { document.querySelectorAll(".sv-saved-pax").forEach((x) => x.remove()); }
  function showSavedPaxList(input) {
    closeSavedPaxList();
    if (!savedPaxOn()) return;
    const m = /^(FirstName|LastName)_(\d+)$/.exec(input.name || "");
    if (!m) return;
    const form = $("paxForm");
    const fn = (form.querySelector('[name="FirstName_' + m[2] + '"]') || {}).value || "";
    const ln = (form.querySelector('[name="LastName_' + m[2] + '"]') || {}).value || "";
    const hits = savedPaxMatches((fn + " " + ln).trim() || input.value);
    if (!hits.length) return;
    const box = document.createElement("div");
    box.className = "sv-saved-pax";
    box.setAttribute("role", "listbox");
    box.style.cssText = "position:absolute;z-index:60;left:0;right:0;top:100%;background:#fff;border:1px solid #c9a24d;border-radius:9px;box-shadow:0 10px 24px rgba(90,20,34,.18);max-height:240px;overflow:auto";
    hits.forEach((p) => {
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("role", "option");
      b.style.cssText = "display:block;width:100%;text-align:left;border:0;border-bottom:1px solid #f0e6d2;background:#fff;padding:10px 12px;font:600 13.5px/1.35 system-ui,sans-serif;color:#1a1214;cursor:pointer";
      const dob = p.DateOfBirth ? " · DOB " + p.DateOfBirth.slice(8, 10) + "/" + p.DateOfBirth.slice(5, 7) + "/" + p.DateOfBirth.slice(0, 4) : "";
      b.textContent = [p.Title, p.FirstName, p.LastName].filter(Boolean).join(" ") + " · " + (Number(p.Gender) === 2 ? "Female" : "Male") + dob + (p.PassportNo ? " · Passport " + p.PassportNo : "");
      b.addEventListener("mousedown", (e) => e.preventDefault());
      b.addEventListener("click", () => { fillSavedPax(Number(m[2]), p); closeSavedPaxList(); });
      box.appendChild(b);
    });
    const label = input.closest("label");
    if (label) { label.style.position = "relative"; label.appendChild(box); }
  }
  function fillSavedPax(i, p) {
    const form = $("paxForm");
    const set = (name, val) => { const el = form.querySelector('[name="' + name + "_" + i + '"]'); if (!el || val == null || val === "") return; el.value = String(val); el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); };
    set("Title", p.Title);
    set("FirstName", p.FirstName);
    set("LastName", p.LastName);
    set("Gender", p.Gender);
    if (p.DateOfBirth && /^\d{4}-\d{2}-\d{2}$/.test(p.DateOfBirth)) {
      const row = form.querySelector('.dob-row[data-dob="' + i + '"]');
      if (row) {
        row.querySelector('[data-part="y"]').value = p.DateOfBirth.slice(0, 4);
        row.querySelector('[data-part="m"]').value = p.DateOfBirth.slice(5, 7);
        row.querySelector('[data-part="d"]').value = p.DateOfBirth.slice(8, 10);
        syncDob(row);
        row.dispatchEvent(new Event("change", { bubbles: true }));
      }
    }
    set("PassportNo", p.PassportNo);
    set("PassportExpiry", p.PassportExpiry);
    if (i === 0) { set("Email", p.Email); set("ContactNo", p.ContactNo); set("CellCountryCode", p.CellCountryCode); }
  }
  function bindSavedPax() {
    const form = $("paxForm");
    if (!form || !savedPaxOn()) return;
    if (!form._savedBound) {
      form._savedBound = true;
      form.setAttribute("autocomplete", "off");
      form.addEventListener("input", (e) => { if (/^(FirstName|LastName)_\d+$/.test(e.target.name || "")) showSavedPaxList(e.target); if (/^(GSTNumber|GSTCompanyName)$/.test(e.target.name || "")) showSavedGstList(e.target); });
      form.addEventListener("focusin", (e) => { if (/^(FirstName|LastName)_\d+$/.test(e.target.name || "") && e.target.value) showSavedPaxList(e.target); });
      document.addEventListener("click", (e) => { if (!e.target.closest(".sv-saved-pax") && !/^(FirstName|LastName)_\d+$/.test(e.target.name || "")) closeSavedPaxList(); });
    }
    form.querySelectorAll('input[name^="FirstName_"], input[name^="LastName_"]').forEach((el) => el.setAttribute("autocomplete", "off"));
    let clear = document.getElementById("clearSavedPax");
    if (!clear) {
      clear = document.createElement("button");
      clear.type = "button"; clear.id = "clearSavedPax"; clear.className = "ghost";
      clear.textContent = "Clear saved passengers and GST";
      clear.style.cssText = "margin:6px 0 10px;font-size:12.5px";
      clear.addEventListener("click", () => { try { localStorage.removeItem(SAVED_PAX_KEY); localStorage.removeItem(SAVED_GST_KEY); } catch (e) {} closeSavedPaxList(); clear.hidden = true; });
      form.insertAdjacentElement("beforebegin", clear);
    }
    clear.hidden = !loadSavedPax().length;
  }


  const SAVED_GST_KEY = "sv_admin_saved_gst";
  function loadSavedGst() { try { const a = JSON.parse(localStorage.getItem(SAVED_GST_KEY) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function saveAdminGst() {
    if (!savedPaxOn()) return;
    const g = state.gst || {};
    if (!String(g.GSTNumber || "").trim() && !String(g.GSTCompanyName || "").trim()) return;
    try {
      const list = loadSavedGst();
      const key = String(g.GSTNumber || g.GSTCompanyName || "").toUpperCase().replace(/\s+/g, "");
      const at = list.findIndex((x) => String(x.GSTNumber || x.GSTCompanyName || "").toUpperCase().replace(/\s+/g, "") === key);
      if (at >= 0) list.splice(at, 1);
      list.unshift({ GSTNumber: String(g.GSTNumber || "").trim().toUpperCase(), GSTCompanyName: String(g.GSTCompanyName || "").trim(), GSTCompanyAddress: String(g.GSTCompanyAddress || "").trim(), GSTCompanyEmail: String(g.GSTCompanyEmail || "").trim(), GSTCompanyContactNumber: String(g.GSTCompanyContactNumber || "").trim(), at: Date.now() });
      localStorage.setItem(SAVED_GST_KEY, JSON.stringify(list.slice(0, 50)));
    } catch (e) {}
  }
  function showSavedGstList(input) {
    closeSavedPaxList();
    if (!savedPaxOn()) return;
    const q = String(input.value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    if (!q) return;
    const hits = loadSavedGst().filter((g) => {
      const num = String(g.GSTNumber || "").toLowerCase();
      const name = String(g.GSTCompanyName || "").toLowerCase().replace(/[^a-z0-9]/g, "");
      return num.includes(q) || name.includes(q);
    }).slice(0, 8);
    if (!hits.length) return;
    const box = document.createElement("div");
    box.className = "sv-saved-pax";
    box.setAttribute("role", "listbox");
    box.style.cssText = "position:absolute;z-index:60;left:0;right:0;top:100%;background:#fff;border:1px solid #c9a24d;border-radius:9px;box-shadow:0 10px 24px rgba(90,20,34,.18);max-height:240px;overflow:auto";
    hits.forEach((g) => {
      const b = document.createElement("button");
      b.type = "button";
      b.style.cssText = "display:block;width:100%;text-align:left;border:0;border-bottom:1px solid #f0e6d2;background:#fff;padding:10px 12px;font:600 13.5px/1.35 system-ui,sans-serif;color:#1a1214;cursor:pointer";
      b.textContent = [g.GSTCompanyName, g.GSTNumber].filter(Boolean).join(" · ");
      b.addEventListener("mousedown", (e) => e.preventDefault());
      b.addEventListener("click", () => {
        const form = $("paxForm");
        ["GSTNumber", "GSTCompanyName", "GSTCompanyAddress", "GSTCompanyEmail", "GSTCompanyContactNumber"].forEach((k) => {
          const el = form.querySelector('[name="' + k + '"]');
          if (!el) return;
          el.value = g[k] || "";
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.dispatchEvent(new Event("change", { bubbles: true }));
        });
        closeSavedPaxList();
      });
      box.appendChild(b);
    });
    const label = input.closest("label");
    if (label) { label.style.position = "relative"; label.appendChild(box); }
  }

  function renderPaxForm() {
    const flags = state.flags || {};
    const form = $("paxForm");
    if (!state.pax.length) state.pax = paxTemplate();
    const typeName = (t) => (t === 1 ? "Adult" : t === 2 ? "Child" : "Infant");
    form.innerHTML = state.pax.map((p, i) => `
      <fieldset class="pax-card">
        <h3>${typeName(p.PaxType)} ${i + 1}</h3>
        <div class="pax-grid">
          <label>Title
            <select name="Title_${i}" required>
              ${["Mr","Mrs","Ms","Mstr","Miss","Dr"].map((t) => `<option ${p.Title===t?"selected":""}>${t}</option>`).join("")}
            </select>
          </label>
          <label>Gender
            <select name="Gender_${i}" required>
              <option value="1" ${p.Gender===1?"selected":""}>Male</option>
              <option value="2" ${p.Gender===2?"selected":""}>Female</option>
            </select>
          </label>
          <label>First name<input name="FirstName_${i}" value="${esc(p.FirstName || "")}" required /></label>
          <label>Last name<input name="LastName_${i}" value="${esc(p.LastName || "")}" required /></label>
          ${dobShown(p) ? dobPicker(p, i) : ""}
          ${p.PaxType===1 && i===0 ? `
          <label>Country code<select name="CellCountryCode_${i}" required autocomplete="tel-country-code">${dialOptions(p)}</select></label>
          <label>Mobile number<input name="ContactNo_${i}" value="${esc(p.ContactNo || "")}" inputmode="numeric" required autocomplete="tel-national" /></label>
          <label class="w2">Email<input name="Email_${i}" type="email" value="${esc(p.Email || "")}" required autocomplete="email" /></label>
          <p class="pay-privacy w2">Please choose your country code (for example India +91). Your booking details, WhatsApp updates and a day-before travel reminder go to this number and email.</p>
          ` : ""}
          ${idField(p, i)}
          ${ffField(p, i)}
          ${flags.panRequired && p.PaxType===1 ? `<label>PAN<input name="PAN_${i}" placeholder="Required for this fare" required /></label>` : ""}
          ${flags.passportRequired && p.PaxType===1 ? `
            <label>Passport no.<input name="PassportNo_${i}" required /></label>
            <label>Passport expiry<input name="PassportExpiry_${i}" type="date" required /></label>
          ` : ""}
        </div>
      </fieldset>
    `).join("") + (flags.isGstMandatory || bookedCorporate() ? `
      <fieldset class="pax-card">
        <h3>GST details (required)</h3>
        ${bookedCorporate() ? '<p class="small">This is a Corporate / SME fare. The airline only allows it for a registered business, so enter your company\'s GST details. The airline may check them at check-in.</p>' : ""}
        <div class="pax-grid">
          <label>GST number<input name="GSTNumber" value="${esc((state.gst && state.gst.GSTNumber) || "")}" required placeholder="Your company GSTIN" maxlength="15" autocapitalize="characters" /></label>
          <label>Company name<input name="GSTCompanyName" value="${esc((state.gst && state.gst.GSTCompanyName) || "")}" required /></label>
          <label class="w2">Company address<input name="GSTCompanyAddress" value="${esc((state.gst && state.gst.GSTCompanyAddress) || "")}"${bookedCorporate() ? " required" : ""} /></label>
          <label>GST email<input name="GSTCompanyEmail" value="${esc((state.gst && state.gst.GSTCompanyEmail) || "")}" type="email"${bookedCorporate() ? " required" : ""} /></label>
          <label>GST phone<input name="GSTCompanyContactNumber" value="${esc((state.gst && state.gst.GSTCompanyContactNumber) || "")}" inputmode="tel"${bookedCorporate() ? " required" : ""} /></label>
        </div>
      </fieldset>` : "") + (savedPaxOn() ? '<label class="admin-save-pax"><input type="checkbox" id="adminSaveTravellersChk" name="adminSaveTravellers" checked /> <span><b>Save traveller</b> — remember passenger details in this browser for faster repeat bookings</span></label>' : '') + '<p class="req-note">* Mandatory fields</p>';
    decorateRequired(form);
  }

  // A red-maroon * after the label of every field that is really required, and a plain message when one is left empty.
  function decorateRequired(form) {
    form.querySelectorAll("label").forEach((lb) => {
      const ctl = lb.querySelector("input[required],select[required],textarea[required]");
      if (!ctl || lb.querySelector(".req")) return;
      const s = document.createElement("span"); s.className = "req"; s.setAttribute("aria-hidden", "true"); s.textContent = " *";
      let at = ctl; while (at.parentElement && at.parentElement !== lb) at = at.parentElement;
      lb.insertBefore(s, at);
    });
    try { bindSavedPax(); } catch (e) {}
    if (!form._reqBound) {
      form._reqBound = true;
      const clear = (e) => { const row = e.target.closest && e.target.closest(".dob-row"); if (row) syncDob(row); const lb = e.target.closest && e.target.closest("label"); if (lb && !lb.querySelector(".dob-warn")) { lb.classList.remove("invalid"); const m = lb.querySelector(".field-err"); if (m) m.remove(); } };
      form.addEventListener("input", clear); form.addEventListener("change", clear);
      // Title decides gender: Mr / Mstr -> Male, Mrs / Ms / Miss -> Female. Dr and others are left for the passenger to choose.
      form.addEventListener("change", (e) => {
        const t = e.target;
        const m = t && t.name ? /^Title_(\d+)$/.exec(t.name) : null;
        if (!m) return;
        const title = String(t.value || "").trim().toLowerCase();
        const g = ["mr", "mstr", "master"].includes(title) ? "1" : ["mrs", "ms", "miss"].includes(title) ? "2" : "";
        const gs = form.querySelector('[name="Gender_' + m[1] + '"]');
        if (g && gs && gs.value !== g) { gs.value = g; gs.dispatchEvent(new Event("change", { bubbles: true })); }
      });
    }
  }
  function checkRequired(form) {
    let first = null;
    form.querySelectorAll(".field-err").forEach((m) => m.remove());
    form.querySelectorAll("label.invalid").forEach((l) => l.classList.remove("invalid"));
    form.querySelectorAll("input[required],select[required],textarea[required]").forEach((el) => {
      if (String(el.value || "").trim()) return;
      const lb = el.closest("label"); if (!lb) return;
      lb.classList.add("invalid");
      if (!lb.querySelector(".field-err")) { const m = document.createElement("small"); m.className = "field-err"; m.textContent = "Please fill this in"; lb.appendChild(m); }
      if (!first) first = el;
    });
    form.querySelectorAll(".dob-row").forEach((row) => { syncDob(row); const w = row.closest("label").querySelector(".dob-warn"); if (w && !first) first = row.querySelector("select"); });
    if (first) { try { first.scrollIntoView({ block: "center", behavior: "smooth" }); first.focus({ preventScroll: true }); } catch {} }
    return !first;
  }

  function readPaxForm() {
    const form = $("paxForm");
    const fd = new FormData(form);
    const gst = {
      GSTNumber: fd.get("GSTNumber") || "",
      GSTCompanyName: fd.get("GSTCompanyName") || "",
      GSTCompanyAddress: fd.get("GSTCompanyAddress") || "",
      GSTCompanyEmail: fd.get("GSTCompanyEmail") || "",
      GSTCompanyContactNumber: fd.get("GSTCompanyContactNumber") || "",
    };
    state.gst = gst;
    state.pax = state.pax.map((p, i) => {
      const row = {
        ...p,
        Title: fd.get("Title_" + i),
        FirstName: fd.get("FirstName_" + i),
        LastName: fd.get("LastName_" + i),
        Gender: Number(fd.get("Gender_" + i)),
        DateOfBirth: fd.get("DateOfBirth_" + i) || "",
        IsLeadPax: i === 0,
        ContactNo: String(fd.get("ContactNo_" + i) || fd.get("ContactNo_0") || "").replace(/[\s()-]/g, ""),
        Email: String(fd.get("Email_" + i) || fd.get("Email_0") || "").trim(),
        // No address is asked of customers; the airline system gets our Chennai business location in the background.
        AddressLine1: "Chennai",
        City: "Chennai",
        CountryCode: "IN",
        CountryName: "India",
        Nationality: "IN",
        CellCountryCode: String(fd.get("CellCountryCode_" + i) || fd.get("CellCountryCode_0") || "").replace(/\s/g, ""),
        CellCountryName: (form.querySelector('[name="CellCountryCode_' + i + '"]') && form.querySelector('[name="CellCountryCode_' + i + '"]').selectedOptions[0] ? form.querySelector('[name="CellCountryCode_' + i + '"]').selectedOptions[0].dataset.name : "") || p.CellCountryName || "",
        PAN: fd.get("PAN_" + i) || undefined,
        PassportNo: fd.get("PassportNo_" + i) || undefined,
        FFNumber: String(fd.get("FFNumber_" + i) || "").toUpperCase().replace(/[^A-Z0-9]/g, "") || undefined,
        FFAirlineCode: fd.get("FFNumber_" + i) ? ffAirline() : undefined,
        PassportExpiry: fd.get("PassportExpiry_" + i) || undefined,
        DocumentDetails: fd.get("DocNo_" + i) ? [{ DocumentTypeId: specialFare() === "3" ? "StudentId" : "SeniorCitizenId", DocumentNumber: String(fd.get("DocNo_" + i)).trim() }] : undefined,
        ...gst,
      };
      return row;
    });
    return state.pax;
  }

  function fareMap() {
    const q = state.quote || {};
    const map = {};
    (q.FareBreakdown || []).forEach((fb) => {
      const count = Number(fb.PassengerCount || 1) || 1;
      map[String(fb.PassengerType)] = {
        Currency: fb.Currency || "INR",
        BaseFare: Number(fb.BaseFare || 0) / count,
        Tax: Number(fb.Tax || 0) / count,
        YQTax: Number(fb.YQTax || 0) / count,
        AdditionalTxnFeePub: Number(fb.AdditionalTxnFeePub || 0) / count,
        AdditionalTxnFeeOfrd: Number(fb.AdditionalTxnFeeOfrd || 0) / count,
        OtherCharges: Number(fb.OtherCharges || 0) / count,
      };
    });
    return map;
  }

  /* ---------- quote / review / confirm ---------- */
  // Customer total for ONE ticket of a domestic return trip (fare + our fee and its GST), without seat/meal extras.
  function legCustomerTotal(r) {
    if (!r) return 0;
    const ch = chargesOne(r);
    return Math.round((Number(ch.total || 0) - Number(ch.extras || 0)) * 100) / 100;
  }
  function renderQuote() {
    state.sawFare = true;
    const r = state.quote;
    const f = state.flags || {};
    // Only announce a change when the customer-facing inclusive price really moved (more than Rs 1).
    const prevShown = f.previousFare != null ? shownTotal(r, f.previousFare) : null;
    const newShown = shownTotal(r, f.newFare != null ? f.newFare : offered(r));
    const priceMoved = !!f.isPriceChanged && (prevShown == null || Math.abs(newShown - prevShown) > 1);
    $("priceAlert").hidden = !priceMoved && !f.isTimeChanged;
    if (priceMoved) {
      $("priceAlert").hidden = false;
      $("priceAlert").textContent = `The fare has changed${f.previousFare != null ? " from " + inr(shownTotal(r, f.previousFare)) : ""} to ${inr(shownTotal(r, f.newFare))}. Please review and continue only if you accept the new price.`;
      sarathiSay("The airline has re-priced this fare since we first listed it. Please look at the new amount; we will only continue if you are comfortable with it.");
    }
    if (f.isTimeChanged) {
      $("priceAlert").hidden = false;
      $("priceAlert").textContent = ((priceMoved ? $("priceAlert").textContent : "") + " The timings have also changed.").trim();
    }
    const quoteCharges = r ? charges() : null;
    $("quoteCard").innerHTML = r ? renderCard(r, 0, -1, { total: state.returnQuote ? legCustomerTotal(r) : quoteCharges.total }).replace(/<button[\s\S]*?<\/button>/, "") +
      `${f.fareFamily ? `<p class="lead" style="margin-top:10px"><strong>Fare:</strong> ${esc(titleCase(f.fareFamily))}${f.upsell ? " (upgraded fare)" : ""}</p>` : ""}<p class="lead" style="margin-top:10px">After verified payment, the airline processes ticket issuance. Your ticket appears when issued.
      ${f.panRequired ? " PAN is required." : ""} ${f.passportRequired ? " Passport is required." : ""} ${f.isGstMandatory ? " GST details are required." : ""}</p>` : "";
    if (r && state.returnQuote) {
      $("quoteCard").insertAdjacentHTML("afterbegin", '<p class="eyebrow">Onward flight</p>');
      $("quoteCard").insertAdjacentHTML("beforeend", '<p class="eyebrow" style="margin-top:14px">Return flight (second ticket)</p>' + renderCard(state.returnQuote, 0, -1, { total: legCustomerTotal(state.returnQuote) }).replace(/<button[\s\S]*?<\/button>/, ""));
    }
    if (r) $("quoteCard").insertAdjacentHTML("beforeend", chargesHtml(quoteCharges));
  }

  function renderReview() {
    state.termsAccepted = false; if ($("reviewAgree")) $("reviewAgree").checked = false;
    const r = state.quote || {};
    const pax = state.pax.map((p) => `${p.Title} ${p.FirstName} ${p.LastName}`).join(", ");
    $("reviewBox").innerHTML = `
      <div class="quote-card">
        ${r.ResultIndex ? renderCard(r, 0, -1, { total: state.returnQuote ? legCustomerTotal(r) : charges().total }).replace(/<button[\s\S]*?<\/button>/, "") + (state.returnQuote ? '<p class="eyebrow" style="margin-top:12px">Return flight (second ticket)</p>' + renderCard(state.returnQuote, 0, -1, { total: legCustomerTotal(state.returnQuote) }).replace(/<button[\s\S]*?<\/button>/, "") : "") : ""}
        ${state.flags?.fareFamily ? `<p><strong>Fare:</strong> ${esc(titleCase(state.flags.fareFamily))}</p>` : ""}
        <p><strong>Passengers:</strong> ${esc(pax)}</p>
        ${ssrSummaryLines().length ? `<p><strong>Special requests (sent with the booking):</strong></p><ul class="sr-list">${ssrSummaryLines().map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : ""}
        ${deskRequestLines().length ? `<p><strong>Specific request for our desk:</strong></p><ul class="sr-list">${deskRequestLines().map((l) => `<li>${esc(l)}</li>`).join("")}</ul><p class="lead">Our desk will confirm this with the airline before anything is added. No charge is taken for it now.</p>` : ""}
        ${groupPlanHtml()}
        ${chargesHtml(charges())}
        <p class="lead">Next: secure payment. After verified payment, the airline processes ticket issuance.</p>
      </div>`;
    const rulesOut = $("reviewFareRules");
    if (rulesOut) {
      const src = $("fareRules");
      const html = src ? src.innerHTML : "";
      rulesOut.innerHTML = html && !/Loading rules/.test(html) ? html : "Fare rules are shown on your e-ticket. Please check with our desk before you change or cancel.";
    }
  }

  function celebrate() {
    if (reduced) return;
    const box = $("celebrate");
    box.innerHTML = "";
    for (let i = 0; i < 28; i++) {
      const p = document.createElement("i");
      p.className = "petal";
      p.style.left = Math.random() * 100 + "%";
      p.style.animationDelay = (Math.random() * 0.8) + "s";
      p.style.animationDuration = (1.8 + Math.random()) + "s";
      box.appendChild(p);
    }
    setTimeout(() => { box.innerHTML = ""; }, 3200);
  }

  function renderGroupPass() {
    const g = state.group; const s = state.search || {};
    $("confirmTitle").textContent = g.ok ? "Your group journey is booked!" : "Your group is only partly booked";
    $("sarathiFarewell").hidden = !g.ok;
    const rows = g.parts.map((p) => "<tr><td>Booking " + p.part + "</td><td>" + (p.ok ? "<strong>" + esc(p.pnr || "pending") + "</strong>" : "—") + "</td><td>" + (p.ok ? esc(String(p.bookingId || "")) : "") + "</td><td>" + p.passengers.length + "</td><td class='" + (p.ok ? "ok" : "bad") + "'>" + (p.ok ? (p.ticketed ? "Ticketed" : "Confirmed · ticket being issued") : (p.notAttempted ? "Not booked (stopped after an earlier failure)" : "Failed: " + esc(p.error || ""))) + "</td></tr>").join("");
    $("boardPass").innerHTML = '<span class="holo-shimmer" aria-hidden="true"></span>' +
      '<span class="stamp">' + (g.ok ? "Group booked" : "Partly booked") + '</span>' +
      '<p class="eyebrow">Group booking · ' + groupTotal() + ' passengers</p><h3>' + esc(routeLabel(s)) + '</h3>' +
      (g.ok ? "" : '<p class="form-err"><strong>Your group is NOT fully booked.</strong> ' + esc(g.error) + ' Please contact us before travelling.</p>') +
      '<p>Reference: ' + esc(g.reference || "") + ' · ' + esc(datesLabel(s)) + '</p>' +
      '<table class="group-table"><thead><tr><th>Booking</th><th>PNR</th><th>Booking ID</th><th>Passengers</th><th>Status</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      amountsHtml(g) +
      (deskRequestLines().length ? '<p class="eyebrow" style="margin-top:12px">Specific request sent to our desk</p><ul class="sr-list">' + deskRequestLines().map((l) => '<li>' + esc(l) + '</li>').join('') + '</ul>' : '') +
      (state.deskSend ? '<p class="lead">' + esc(state.deskSend) + '</p>' : '') +
      '';
    $("releaseBtn").hidden = true;
    try { paintCustomerSendPanel(); } catch (e) {}
    if (window.__svNotices) window.__svNotices.render(); // LOCAL PREVIEW: shows messages, sends nothing
  }
  function ticketItinerary(booking) {
    const root = booking || {};
    return root.FlightItinerary || root.Response?.FlightItinerary || root.Response?.Response?.FlightItinerary || root.booking?.Response?.FlightItinerary || root.booking?.FlightItinerary || root.booking || root;
  }
  function ticketNumber(p) { return p?.Ticket?.TicketNumber || p?.TicketNumber || p?.TicketNo || ""; }
  function ticketTime(value) {
    const p = whenParts(value);
    return p ? prettyWhen(p) + " " + p.y + " · " + p.hm : "Not supplied";
  }
  function ticketBreakdown() {
    const b = state.payQuote || {}, d = b.display || {}, paid = state.paidAmount;
    const moneyField = v => v !== "" && v != null && Number.isFinite(Number(v)) && Number(v) >= 0;
    const money = v => moneyField(v) ? "₹" + Number(v).toLocaleString("en-IN", {minimumFractionDigits:2, maximumFractionDigits:2}) : "Not separately supplied";
    if (state.renderingReturnLeg) return '<section class="ticket-pay"><h4>Payment details</h4><p>The fare for this return ticket is included in the total shown on the onward ticket.</p></section>';
    if (!moneyField(paid)) return '<p>Payment breakdown is not yet available. Check with our desk.</p>';
    const extras=Number(d.extras || 0), fare=Number(d.fare), k3=Number(d.k3gst), surcharge=Number(d.feeSurcharge);
    const remaining=Number(paid)-fare-k3-surcharge-extras;
    const lines=fare+k3+surcharge+extras;
    const reconciled=[d.fare,d.k3gst,d.feeSurcharge].every(moneyField)&&Number.isFinite(extras)&&extras>=0&&remaining>=-0.01&&(Math.abs(lines-Number(b.total))<=0.02||Math.abs(lines+Math.max(0,remaining)-Number(paid))<=0.02);
    const row=(label,value)=>'<div><span>'+label+'</span><b>'+money(value)+'</b></div>';
    return '<section class="ticket-pay"><h4>Payment details</h4>'+(reconciled?row("Fare",fare)+row("K3 / GST",k3)+row("Fee &amp; Surcharge",surcharge)+(extras?row("Seat, meal and baggage",extras):"")+(remaining>0.01?row("Payment convenience fee",remaining):""):'<p>Detailed fare breakdown is awaiting reconciliation; only the verified amount paid is shown.</p>')+row("Total paid",paid)+'</section>';
  }
  // Print only after the airline logos on the ticket have loaded (or failed), at most 3 seconds.
  async function printTicketWhenReady() {
    const btn = $("printTicket");
    if (btn) btn.disabled = true;
    try {
      const imgs = Array.from(document.querySelectorAll("#boardPass img"));
      const one = (img) => img.complete ? Promise.resolve() : new Promise((r) => { img.addEventListener("load", r, { once: true }); img.addEventListener("error", r, { once: true }); });
      await Promise.race([Promise.all(imgs.map(one)), new Promise((r) => setTimeout(r, 3000))]);
      await Promise.all(imgs.filter((i) => i.isConnected && i.complete && i.naturalWidth && i.decode).map((i) => i.decode().catch(() => {})));
    } catch (_) {}
    if (btn) btn.disabled = false;
    const rp = !!window.SV_TICKET_REPRINT_PAGE;
    if (rp) document.body.classList.add("sv-reprinting");
    try { window.print(); } finally { if (rp) setTimeout(() => document.body.classList.remove("sv-reprinting"), 500); }
  }
  /* ---------- E-ticket (screen, print and PDF use this one layout; design: approved A4 sample) ---------- */
  const TICKET_LOGO = EMBLEM.replace(/tbo-uat\/emblem\.png.*$/, "img/logo-ticket.png");
  function paxTypeName(p) { const t = Number(p?.PaxType); return t === 2 ? "Child" : t === 3 ? "Infant" : t === 1 ? "Adult" : "Not supplied"; }
  function minutesBetween(a, b) {
    const pa = whenParts(a), pb = whenParts(b);
    if (!pa || !pb) return 0;
    const t = (p) => Date.UTC(p.y, p.mo - 1, p.d, Number(p.hm.slice(0, 2)), Number(p.hm.slice(3, 5)));
    return Math.round((t(pb) - t(pa)) / 60000);
  }
  function etPlace(n) {
    const code = airportCode(n), city = n?.Airport?.CityName || n?.CityName || "";
    return { code, city: city && city !== code ? city : "", airport: n?.Airport?.AirportName || n?.AirportName || "", terminal: n?.Airport?.Terminal || n?.Terminal || "" };
  }
  function etDate(v) { const p = whenParts(v); return p ? (prettyWhen(p) + " " + p.y).toUpperCase() : ""; }
  // Seat, meal and extra baggage the airline confirmed on each passenger (never what was only requested).
  function etServices(p) {
    const list = (v) => (Array.isArray(v) ? v : v ? [v] : []).filter((x) => x && typeof x === "object");
    const route = (x) => [x.Origin, x.Destination].filter(Boolean).join("–");
    const seats = list(p.SeatDynamic).concat(list(p.Seat)).map((x) => [x.SeatNo || x.Code, route(x)].filter(Boolean).join(" ")).filter((x) => x && !/^NoSeat/i.test(x));
    const meals = list(p.MealDynamic).concat(list(p.Meal)).map((x) => x.AirlineDescription || x.Description || MEAL_NAMES[x.Code] || x.Code).filter((x) => x && !/^NoMeal/i.test(x));
    const bags = list(p.Baggage).map((x) => (x.Weight ? "+" + x.Weight + " kg" : "") + (route(x) ? " " + route(x) : "")).filter((x) => x.trim());
    return { seat: seats.join(", "), meal: meals.join(", "), bag: bags.join(", ") };
  }

  function ticketRuleText(rules, type) {
    const list = Array.isArray(rules) ? rules : [];
    const rows = list.filter((x) => x && Number(x.t) === type);
    if (!rows.length) return "As per airline fare rules. Please contact our desk before you change or cancel.";
    const hrs = (h) => h == null ? "" : (h % 24 === 0 && h >= 24 ? (h / 24) + " day" + (h / 24 === 1 ? "" : "s") : h + " hour" + (h === 1 ? "" : "s"));
    const win = (x) => x.from != null && x.to != null ? hrs(x.from) + " to " + hrs(x.to) + " before departure" : x.from != null ? "more than " + hrs(x.from) + " before departure" : x.to != null ? "up to " + hrs(x.to) + " before departure" : "before departure";
    const money = (n) => "Rs " + Number(n).toLocaleString("en-IN");
    return rows.map((x) => {
      const f = x.fees || {}, bits = [];
      if (f[1] != null) bits.push("Adult " + money(f[1]));
      if (f[2] != null) bits.push("Child " + money(f[2]));
      if (f[3] != null) bits.push("Infant " + money(f[3]));
      return win(x) + ": " + (bits.length ? bits.join(", ") : "fee not listed") + (x.seg ? " (" + x.seg + ")" : "");
    }).join("; ");
  }
  function ticketFareRulesHtml(legLabel, rules) {
    const title = "Fare rules" + (legLabel ? " - " + esc(legLabel) : "") + " (per passenger)";
    const note = '<p class="et-note">Airline charges are per passenger. Fare difference on a date change is extra. Our desk charges may apply.</p>';
    if (Array.isArray(rules) && rules.length) {
      return '<section class="et-sec et-rules"><h4>' + title + '</h4><p><b>Cancellation:</b> ' + esc(ticketRuleText(rules, 0)) + '</p><p><b>Date change:</b> ' + esc(ticketRuleText(rules, 1)) + '</p>' + note + '</section>';
    }
    const f = legLabel === "Return" ? (state.returnQuote || {}) : (state.quote || state.chosen || {});
    let parsed = null;
    try {
      const fr = (legLabel === "Return" || state.renderingReturnLeg) ? state.returnFareRules : state.fareRules;
      if (fr) { parsed = []; fmReadRuleTables(fr, parsed); if (!parsed.length) parsed = null; }
    } catch (e) { parsed = null; }
    let cText = fmCancelText(f, parsed), dText = fmChangeText(f, parsed, []);
    if (state.savedTicketView) {
      const missing = "Fare rules were not saved with this booking. Please check with our desk before you change or cancel.";
      if (/didn't send this fee|not listed on this fare/i.test(cText)) cText = missing;
      if (/didn't send this fee/i.test(dText)) dText = missing;
    }
    return '<section class="et-sec et-rules"><h4>' + title + '</h4><p><b>Cancellation:</b> ' + esc(cText) + '</p><p><b>Date change:</b> ' + esc(dText) + '</p>' + note + '</section>';
  }


  function prettyFareFamily(n) {
    n = String(n || "").split("#")[0].replace(/[._]+/g, " ").trim();
    if (!n || /^(publish|published|retail|fare|standard)$/i.test(n)) return "";
    if (/^regular( fare)?$/i.test(n)) return "Regular Fare";
    if (!/fare$/i.test(n)) n += " Fare";
    return n.replace(/\b\w/g, (c) => c.toUpperCase());
  }
  function fareFamilyFromItin(itin) {
    if (!itin) return "";
    const fc = itin.FareClassification;
    let n = typeof fc === "string" ? fc.split("#")[0] : (fc && fc.Type) || "";
    const sg = iterSegs(itin.Segments)[0] || {};
    if (!n && sg.FareClassification) n = typeof sg.FareClassification === "string" ? sg.FareClassification : (sg.FareClassification.Type || "");
    if (!n && sg.SupplierFareClass) n = sg.SupplierFareClass;
    const all = [n, itin.ResultFareType, itin.AirlineRemark, sg.SupplierFareClass].filter(Boolean).join(" ");
    if (/corporate|\bcorp\b/i.test(all) && !/corporate/i.test(n)) n = "Corporate";
    else if (/\bsme\b/i.test(all) && !/sme/i.test(n)) n = "SME";
    return String(n || "").trim();
  }
  // "Economy / Corporate Fare" etc. Uses the priced fare first, then the saved fare family, then the airline booking details.
  function ticketClassLabel(q, itin, saved) {
    const cabin = CABIN_NAME[cabinOf(q && q.Segments ? q : (itin || q || {}))] || "Economy";
    let fam = "";
    try { if (q && (q.FareClassification || q.Segments || q.ResultFareType)) { const n = resFareName(q); if (n && n !== "Standard") fam = n; if (!fam && /corporate/i.test(String(q.ResultFareType || ""))) fam = "Corporate"; } } catch (e) {}
    if (!fam && saved) fam = saved;
    if (!fam) fam = fareFamilyFromItin(itin);
    fam = prettyFareFamily(fam);
    return fam ? cabin + " / " + fam : cabin;
  }
  // Airline conditions printed on the e-ticket, like the supplier's ticket: check-in and gate closing times
  // published by each airline, plus the conditions every airline applies.
  const AIRLINE_TERMS = {
    "6E": { name: "IndiGo", site: "goindigo.in", coc: "https://www.goindigo.in/information/conditions-of-carriage.html", times: "Check-in counters close 60 minutes before departure. Boarding gates close 25 minutes before departure at all airports." },
    "AI": { name: "Air India", site: "airindia.com", coc: "https://www.airindia.com/content/dam/air-india/pdfs/air-india-coc.pdf", times: "Domestic: check-in counters close 60 minutes before departure. International: counters close 60 minutes before departure (75 minutes at Delhi). Boarding gates close 20 minutes before departure." },
    "SG": { name: "SpiceJet", site: "spicejet.com", coc: "https://corporate.spicejet.com/Tnc.aspx", times: "Check-in counters open 3 hours and close 60 minutes before departure. Boarding gates close 25 minutes before departure." },
    "QP": { name: "Akasa Air", site: "akasaair.com", coc: "https://www.akasaair.com/quick-links/conditions-of-carriage", cocIntl: "https://www.akasaair.com/quick-links/international-conditions-of-carriage" },
    "IX": { name: "Air India Express", site: "airindiaexpress.com", coc: "https://www.airindiaexpress.com" },
  };
  function airlineTermsHtml(codes, intl) {
    const names = {};
    (codes || []).forEach((x) => { const c = String((x && x.c) || "").toUpperCase(); if (c && !names[c]) names[c] = (x && x.n) || ""; });
    const list = Object.keys(names);
    if (!list.length) return "";
    const blocks = list.map((c) => {
      const t = AIRLINE_TERMS[c] || {};
      const name = t.name || names[c] || c;
      const times = t.times || "Check-in counters usually close 60 minutes before departure" + (intl ? " (earlier at some international airports)" : "") + ". Be at the boarding gate by the time printed on your boarding pass.";
      const coc = (intl && t.cocIntl) || t.coc || "";
      const shown = coc.replace(/^https?:\/\/(www\.)?/, "");
      return '<div class="et-al" data-al="' + esc(c) + '"><b>' + esc(name) + (t.site ? ' <small>· web check-in at ' + esc(t.site) + '</small>' : "") + '</b><p>' + esc(times) + '</p>' +
        (coc ? '<p class="et-coc">' + esc(name) + ' conditions of carriage: <a href="' + esc(coc) + '" target="_blank" rel="noopener">' + esc(shown) + '</a></p>' : "") + '</div>';
    }).join("");
    return '<section class="et-sec et-airterms"><h4>Airline terms and conditions</h4>' + blocks +
      '<ul class="et-info">' +
      '<li>The passenger name must match the government photo ID' + (intl ? " or passport" : "") + ' carried at the airport. Names cannot be changed after booking.</li>' +
      '<li>Reach the airport at least ' + (intl ? "3 hours" : "2 hours") + ' before departure. Passengers who miss the check-in or boarding gate cut-off may be refused boarding and treated as a no-show under the fare rules.</li>' +
      '<li>Web check-in opens on the airline website or app before departure. A boarding pass is required to board; this e-ticket is not a boarding pass.</li>' +
      '<li>Checked and cabin baggage are as shown on this ticket. Extra baggage is charged by the airline at the airport.</li>' +
      '<li>Flight times are local airport times and may be changed by the airline. Cancellation, date change and refund follow the fare rules above and the airline\'s conditions of carriage.</li>' +
      (intl ? '<li>A valid passport, visa and any transit visa are the passenger\'s responsibility.</li>' : "") +
      '<li>This booking is also governed by the Sarvadhara Travels terms and conditions: <a href="https://sarvadharatravels.in/terms.html" target="_blank" rel="noopener">sarvadharatravels.in/terms.html</a></li>' +
      '</ul></section>';
  }
  function dgrTicketHtml() {
    return `<section class="et-sec et-dgr-page et-dgr">
      <div class="et-dgr-banner">
        <div><small>MANDATORY AVIATION SAFETY GUIDE</small><h4>DGCA / IATA Dangerous Goods Regulations (DGR)</h4></div>
        <span class="et-dgr-pill">Mandatory Enclosure</span>
      </div>
      <p class="et-dgr-intro">For the safety of all passengers and crew, Indian DGCA &amp; IATA regulations strictly prohibit or restrict the following items in cabin and check-in baggage. Failure to comply may result in confiscation, denial of boarding, or legal penalty.</p>
      <div class="et-dgr-grid">
        <div class="et-dgr-card et-dgr-no">
          <div class="et-dgr-hd"><svg viewBox="0 0 44 44" width="38" height="38" aria-hidden="true"><circle cx="22" cy="22" r="19" fill="#fff1f2" stroke="#b91c1c" stroke-width="2.4"/><path d="M22 10l2.5 6 6.5.8-4.8 4.4 1.3 6.4L22 24.4l-5.5 3.2 1.3-6.4-4.8-4.4 6.5-.8z" fill="#dc2626"/><line x1="9" y1="9" x2="35" y2="35" stroke="#b91c1c" stroke-width="3" stroke-linecap="round"/></svg><div><b>Explosives &amp; Fireworks</b><small>FORBIDDEN IN ALL BAGGAGE</small></div></div>
          <p>Firecrackers, sparklers, ammunition, gunpowder, flares, party poppers and blasting caps.</p>
        </div>
        <div class="et-dgr-card et-dgr-no">
          <div class="et-dgr-hd"><svg viewBox="0 0 44 44" width="38" height="38" aria-hidden="true"><circle cx="22" cy="22" r="19" fill="#fff1f2" stroke="#b91c1c" stroke-width="2.4"/><path d="M16 30c0-6 5-9 6-17 3 4 6 7 6 12 0 4-2.5 7-6 7s-6-1-6-2z" fill="#dc2626"/><line x1="9" y1="9" x2="35" y2="35" stroke="#b91c1c" stroke-width="3" stroke-linecap="round"/></svg><div><b>Flammable Liquids, Gases &amp; Lighters</b><small>FORBIDDEN IN ALL BAGGAGE</small></div></div>
          <p>Petrol, lighter fluid, paint thinner, camping gas cylinders, blue-flame lighters and strike-anywhere matches.</p>
        </div>
        <div class="et-dgr-card et-dgr-no">
          <div class="et-dgr-hd"><svg viewBox="0 0 44 44" width="38" height="38" aria-hidden="true"><circle cx="22" cy="22" r="19" fill="#fff1f2" stroke="#b91c1c" stroke-width="2.4"/><path d="M14 29l15-15 3 3-11 11-4 4-3-3z" fill="#b91c1c"/><line x1="9" y1="9" x2="35" y2="35" stroke="#b91c1c" stroke-width="3" stroke-linecap="round"/></svg><div><b>Weapons, Pepper Spray &amp; Corrosives</b><small>FORBIDDEN / RESTRICTED</small></div></div>
          <p>Acids, bleach, mercury, poisons, pepper/mace spray, tasers, firearms and sharp weapons.</p>
        </div>
        <div class="et-dgr-card et-dgr-cabin">
          <div class="et-dgr-hd"><svg viewBox="0 0 44 44" width="38" height="38" aria-hidden="true"><rect x="9" y="13" width="26" height="20" rx="5" fill="#fef9ec" stroke="#92400e" stroke-width="2.4"/><rect x="17" y="8" width="10" height="5" rx="2" fill="#92400e"/><path d="M23 16l-5 8h5l-1 6 6-9h-5z" fill="#b45309"/></svg><div><b>Power Banks &amp; Spare Lithium Batteries</b><small>CABIN BAGGAGE ONLY — NEVER CHECK-IN</small></div></div>
          <p>Carry power banks and spare lithium-ion batteries (&le;100 Wh) in cabin baggage only, protected from short-circuit. Do not charge or use power banks during flight.</p>
        </div>
        <div class="et-dgr-card et-dgr-cabin">
          <div class="et-dgr-hd"><svg viewBox="0 0 44 44" width="38" height="38" aria-hidden="true"><circle cx="22" cy="22" r="19" fill="#fef9ec" stroke="#92400e" stroke-width="2.4"/><rect x="12" y="21" width="16" height="5" rx="2" fill="#92400e"/><rect x="28" y="21" width="4" height="5" rx="1" fill="#d97706"/><path d="M31 18c1-2 3-2 3-4" fill="none" stroke="#b45309" stroke-width="2" stroke-linecap="round"/></svg><div><b>E-Cigarettes &amp; Vapes</b><small>CABIN ONLY (PROHIBITED IN INDIA)</small></div></div>
          <p>Never place battery-powered smoking devices in check-in luggage. Note: e-cigarettes are banned under Indian law.</p>
        </div>
        <div class="et-dgr-card et-dgr-check">
          <div class="et-dgr-hd"><svg viewBox="0 0 44 44" width="38" height="38" aria-hidden="true"><circle cx="22" cy="22" r="19" fill="#eff6ff" stroke="#1d4ed8" stroke-width="2.4"/><path d="M17 15h10v3l2.5 3.5V31a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-9.5L17 18z" fill="#60a5fa" stroke="#1e40af" stroke-width="1.8"/><rect x="19" y="10" width="6" height="5" rx="1.2" fill="#1e40af"/></svg><div><b>Liquids, Aerosols &amp; Sharp Tools</b><small>100 ML CABIN LIMIT / CHECK-IN ONLY</small></div></div>
          <p>Cabin liquids, gels and aerosols must be &le;100 ml per container inside one clear 1L resealable bag. Scissors, knives, razors and tools go in check-in baggage only.</p>
        </div>
      </div>
      <div class="et-dgr-foot"><b>Important:</b> Always keep passports, valid government photo ID, medicines, jewellery, cash, laptops and power banks in your cabin baggage. Complete check-in 2 hours before domestic and 3 hours before international departures.</div>
    </section>`;
  }
  /* Trip pass: a paper pass at the top of the confirmation (design: uberdesigner "larkway", in Sarvadhara colours).
     Screen only; the printed / PDF e-ticket below stays the approved A4 layout. It is not a boarding pass. */
  function tripPassHtml(itin, pnr, opts) {
    const segs = iterSegs(itin.Segments);
    if (!segs.length) return "";
    const pax = (itin.Passenger || itin.Passengers || []).filter((p) => p && typeof p === "object");
    const names = pax.map((p) => [p.FirstName, p.LastName].filter(Boolean).join(" ") || p.Name).filter(Boolean);
    const trips = {};
    segs.forEach((g) => { const t = Number(g.TripIndicator || 1); (trips[t] = trips[t] || []).push(g); });
    return Object.keys(trips).sort().map((t, ti) => {
      const list = trips[t], a = list[0], z = list[list.length - 1], o = etPlace(a.Origin), d = etPlace(z.Destination);
      const w = whenParts(depT(a)), wa = whenParts(arrT(z));
      const stops = list.length - 1, mins = totalLegMinutes(list);
      const fl = list.map((g) => ((g.Airline?.AirlineCode || "") + " " + (g.Airline?.FlightNumber || "")).trim()).join(" · ");
      const air = [...new Set(list.map((g) => g.Airline?.AirlineName).filter(Boolean))].join(" · ");
      const field = (k, val, cls) => val ? `<div class="tp-f${cls ? " " + cls : ""}"><small>${k}</small><b>${esc(val)}</b></div>` : "";
      const who = names.length ? names[0] + (names.length > 1 ? " +" + (names.length - 1) : "") : "";
      const label = opts.label || (Object.keys(trips).length > 1 ? (ti ? "Return" : "Onward") : "");
      return `<article class="tp${opts.issued ? "" : " is-pending"}" aria-label="Trip pass ${esc(o.code)} to ${esc(d.code)}">
        <div class="tp-top">
          <header class="tp-head"><span class="tp-air">${alogo(a.Airline?.AirlineCode, "sm", air)}<b>${esc(air || "Your flight")}</b></span><span class="tp-corner">${label ? esc(label) + " · " : ""}Trip pass</span></header>
          <div class="tp-route">
            <div class="tp-end"><b class="tp-code">${esc(o.code)}</b><i>${esc(o.city || o.airport)}</i></div>
            <div class="tp-arc" aria-hidden="true"><svg viewBox="0 0 120 40"><path d="M4 34 Q60 -6 116 34" fill="none" stroke="currentColor" stroke-width="1.4" stroke-dasharray="2 4" stroke-linecap="round"/><path class="tp-plane" d="M60 7.5l5 2.5-5 2.5 1-2.5z" fill="currentColor"/></svg><span>${stops ? stops + " stop" + (stops > 1 ? "s" : "") : "Non-stop"}${mins ? " · " + esc(durationText(mins)) : ""}</span></div>
            <div class="tp-end tp-r"><b class="tp-code">${esc(d.code)}</b><i>${esc(d.city || d.airport)}</i></div>
          </div>
          <div class="tp-grid">
            ${field(names.length > 1 ? "Passengers" : "Passenger", who)}
            ${field("Flight", fl)}
            ${field("Date", w && w.mo ? prettyWhen(w) : "")}
            ${field("Departs", w ? w.hm : "", "tp-mono")}
            ${field("Arrives", wa ? wa.hm + (w && wa && (wa.d !== w.d || wa.mo !== w.mo) ? " +1" : "") : "", "tp-mono")}
            ${field("Terminal", o.terminal ? "T" + o.terminal : "")}
          </div>
          <p class="tp-status"><span class="tp-dot"></span>${opts.issued ? "Ticket issued" : pnr ? "Booking confirmed · ticket details pending" : "Awaiting airline confirmation"}</p>
        </div>
        <div class="tp-stub">
          <div class="tp-f"><small>Booking reference (PNR)</small><b class="tp-pnr">${esc(pnr || "Pending")}</b></div>
          <p class="tp-note">Carry a photo ID. Check in with the airline before you fly — this is not a boarding pass.</p>
        </div>
      </article>`;
    }).join("");
  }
  function renderPass() {
    $("printTicket").hidden = true;
    if ($("downloadTicket")) $("downloadTicket").hidden = true;
    if (state.group) return renderGroupPass();
    const b = state.booking || {}, itin = ticketItinerary(b), passengers = itin.Passenger || itin.Passengers || [];
    const pax = Array.isArray(passengers) ? passengers.filter(p => p && typeof p === "object") : [];
    const segs = iterSegs(itin.Segments);
    const pnr = state.pnr || itin.PNR || b.PNR || "", id = state.bookingId || itin.BookingId || b.BookingId || "";
    const issued = state.ticketed === true || (pax.length > 0 && pax.every(p => !!ticketNumber(p)));
    const confirmed = !!pnr;
    const printable = issued && confirmed && pax.length > 0 && pax.every(p => !!ticketNumber(p)) && segs.length > 0;
    $("confirmTitle").textContent = printable ? "Your e-ticket is ready" : confirmed ? "Booking confirmed · ticket details pending" : "Booking status · awaiting confirmation";
    $("sarathiFarewell").hidden = !printable;
    try {
      const tp = tripPassHtml(itin, pnr, { issued: printable, label: state.returnBooking ? "Onward" : state.renderingReturnLeg ? "Return" : "" });
      if (state.renderingReturnLeg) state._tripPasses = (state._tripPasses || []).concat(tp); else state._tripPasses = [tp];
    } catch (_) { if (!state.renderingReturnLeg) state._tripPasses = []; }
    const NS = "Not supplied";
    const v = (x) => esc(x || NS);
    const q = state.quote || state.chosen || {};
    const cls = ticketClassLabel(q, itin, state.renderingReturnLeg ? state.savedReturnFareFamily : state.savedFareFamily);
    const issuedOn = itin.InvoiceCreatedOn || pax.map((p) => p?.Ticket?.IssueDate).find(Boolean) || "";
    // Route banner: one per direction (onward / return)
    const trips = {};
    segs.forEach((g) => { const t = Number(g.TripIndicator || 1); (trips[t] = trips[t] || []).push(g); });
    const banner = Object.keys(trips).sort().map((t) => {
      const list = trips[t], a = list[0], z = list[list.length - 1], o = etPlace(a.Origin), d = etPlace(z.Destination);
      const mins = totalLegMinutes(list);
      const airlines = [...new Set(list.map((g) => g.Airline?.AirlineName).filter(Boolean))].join(" · ");
      const codes = list.map((g) => ((g.Airline?.AirlineCode || "") + " " + (g.Airline?.FlightNumber || "")).trim()).join(" · ");
      const stops = list.length - 1;
      return `<div class="et-route"><div class="et-end"><small>DEPARTURE</small><b>${v(o.code)}</b><span>${esc(o.city)}</span></div>
        <div class="et-mid"><strong>${esc(airlines.toUpperCase())}</strong><div class="et-arrow"><i class="et-line"></i>${alogo(a.Airline?.AirlineCode, "et-logo", a.Airline?.AirlineName || "")}<i class="et-line"></i><svg class="et-head-arrow" width="9" height="10" viewBox="0 0 9 10" aria-hidden="true"><path d="M0 0L9 5L0 10Z" fill="#b8913f"/></svg></div>
        <span>${esc(codes)} | ${stops ? stops + " stop" + (stops > 1 ? "s" : "") : "Non-stop"}${mins ? " | " + esc(durationText(mins)) : ""}</span></div>
        <div class="et-end et-right"><small>ARRIVAL</small><b>${v(d.code)}</b><span>${esc(d.city)}</span></div></div>`;
    }).join("");
    const paxRows = pax.map((p) => `<tr><td data-l="Passenger"><b>${v([p.Title, p.FirstName, p.LastName].filter(Boolean).join(" ").toUpperCase() || p.Name)}</b></td><td data-l="Type">${esc(paxTypeName(p))}</td><td data-l="E-ticket number"><b>${v(ticketNumber(p))}</b></td><td data-l="Frequent flyer">${esc(p.FFNumber || p.FrequentFlyerNumber || "—")}</td></tr>`).join("");
    const legs = segs.map((g, k) => {
      const o = etPlace(g.Origin), d = etPlace(g.Destination);
      const next = segs[k + 1];
      const lay = next && Number(next.TripIndicator || 1) === Number(g.TripIndicator || 1) ? minutesBetween(arrT(g), depT(next)) : 0;
      const op = g.Airline?.OperatingCarrier && g.Airline.OperatingCarrier !== g.Airline.AirlineCode ? `<small>Operated by ${esc(g.Airline.OperatingCarrier)}</small>` : "";
      return `<div class="et-day"><span>${esc(etDate(depT(g)))}</span><span>Local airport times</span></div>
      <div class="et-leg"><div><b class="et-time">${esc(hhmm(depT(g)) || NS)}</b><strong>${esc(o.city || o.code)}${o.city ? " (" + esc(o.code) + ")" : ""}</strong><small>${esc(o.airport)}</small><small>${o.terminal ? "Terminal " + esc(o.terminal) : ""}</small></div>
        <div class="et-legmid">${alogo(g.Airline?.AirlineCode, "et-logo", g.Airline?.AirlineName || "")}<b>${esc(((g.Airline?.AirlineCode || "") + " " + (g.Airline?.FlightNumber || "")).trim())}</b><small>${esc(g.Airline?.AirlineName || "")}</small>${op}<small>${esc(CABIN_NAME[cabinOf(q)] || "")}${g.Duration ? " · " + esc(durationText(g.Duration)) : ""}</small>${g.AirlinePNR ? `<small>Airline PNR: ${esc(g.AirlinePNR)}</small>` : ""}</div>
        <div class="et-right"><b class="et-time">${esc(hhmm(arrT(g)) || NS)}</b><strong>${esc(d.city || d.code)}${d.city ? " (" + esc(d.code) + ")" : ""}</strong><small>${esc(d.airport)}</small><small>${d.terminal ? "Terminal " + esc(d.terminal) : ""}</small></div></div>
      ${lay > 0 ? `<p class="et-layover">✈ <b>Plane Change</b> · ${esc(durationText(lay))} layover in ${esc(d.city || d.code)}</p>` : ""}`;
    }).join("");
    const bag0 = segs[0] || {};
    const svcRows = pax.map((p) => { const sv = etServices(p); return `<tr><td data-l="Passenger">${v([p.FirstName, p.LastName].filter(Boolean).join(" ").toUpperCase() || p.Name)}</td><td data-l="Cabin bag">${v(bag0.CabinBaggage)}</td><td data-l="Check-in bag">${v(bag0.Baggage)}${sv.bag ? "<br><small>Extra: " + esc(sv.bag) + "</small>" : ""}</td><td data-l="Seat">${esc(sv.seat || "Not selected")}</td><td data-l="Meal">${esc(sv.meal || "Not selected")}</td></tr>`; }).join("");
    let requests = []; try { requests = ssrSummaryLines(); } catch {}
    const payMethod = state.payMethod === "upi_qr" ? "UPI QR" : state.payMethod === "wallet" ? "Admin Desk wallet" : state.paidAmount != null ? "Razorpay" : "";
    $("boardPass").innerHTML = `<article class="issued-ticket et">
      <header class="et-head"><img class="et-brandlogo" src="${esc(TICKET_LOGO)}" alt="Sarvadhara Travels" width="96" height="96" />
        <div class="et-brand"><h3>SARVADHARA TRAVELS</h3><p>A unit of SarvadharaSai Enterprises</p><p class="et-contact">info<span>@</span>sarvadharatravels.in</p><p class="et-contact"><span>+</span>91 99402 99543</p></div>
        <div class="et-ref"><strong>${printable ? "E-TICKET" : "BOOKING SUMMARY"}</strong><small>Booking reference / PNR</small><b>${v(pnr)}</b><em>${printable ? "TICKET ISSUED" : confirmed ? "TICKET DETAILS PENDING" : "CONFIRMATION PENDING"}</em></div></header>
      <div class="et-bar"><span>${printable ? "Confirmed" : confirmed ? "Booking confirmed · complete ticket details not yet verified" : "Booking confirmation pending"}</span><span>${issuedOn && whenParts(issuedOn) ? "Issued: " + esc(prettyWhen(whenParts(issuedOn)) + " " + whenParts(issuedOn).y) : ""}</span></div>
      ${banner}
      <section class="et-sec"><h4>Passenger details</h4>
        ${paxRows ? `<div class="ticket-table-wrap"><table class="et-table"><thead><tr><th>Passenger name</th><th>Passenger type</th><th>E-ticket number</th><th>Frequent flyer</th></tr></thead><tbody>${paxRows}</tbody></table></div>` : "<p>Passenger details are awaiting the airline response.</p>"}
        <div class="et-facts"><div><small>BOOKING REFERENCE / PNR</small><b>${v(pnr)}</b></div><div><small>BOOKING ID</small><b>${v(id)}</b></div><div><small>CLASS / FARE FAMILY</small><b>${v(cls)}</b></div></div></section>
      <section class="et-sec"><h4>Flight itinerary</h4>${legs || "<p>Flight details are awaiting the airline response. Refresh booking details.</p>"}</section>
      <section class="et-sec et-page-break"><h4>Baggage and additional services</h4>
        ${svcRows ? `<div class="ticket-table-wrap"><table class="et-table"><thead><tr><th>Passenger</th><th>Cabin bag</th><th>Check-in bag</th><th>Seat</th><th>Meal</th></tr></thead><tbody>${svcRows}</tbody></table></div>` : ""}
        <p class="et-note">Baggage shown is per passenger for the first flight; check each airline's allowance for connecting flights.</p>
        ${requests.length ? '<p class="et-note"><b>Requested extras (confirmation subject to airline):</b> ' + requests.map(esc).join("; ") + "</p>" : ""}
        ${state.ssrDenied ? '<p class="et-note">Some requests were not confirmed by the airline. ' + esc(state.ssrMessage || "") + "</p>" : ""}</section>
      <div class="et-cols"><section class="et-sec"><h4>Travel information</h4><ul class="et-info">
        <li>Carry a valid government-issued photo ID.</li><li>Complete airline check-in before departure.</li>
        <li>Baggage, changes and cancellation are subject to the fare rules and airline conditions.</li>
        <li>For international travel, check passport, visa and transit requirements.</li><li>This e-ticket is not a boarding pass.</li></ul></section>
        <section class="et-sec">${ticketBreakdown()}${payMethod ? `<p class="et-note et-paymethod">Payment method: ${esc(payMethod)}</p>` : ""}</section></div>
      ${(() => { const g = state.gst || (state.pax && state.pax[0]) || {}; return g.GSTNumber || g.GSTCompanyName ? '<section class="et-sec et-gst"><h4>GST details</h4><p>' + [g.GSTCompanyName, g.GSTNumber ? "GSTIN " + g.GSTNumber : "", g.GSTCompanyAddress].filter(Boolean).map(esc).join(" · ") + '</p></section>' : ""; })()}
      ${ticketFareRulesHtml("", state.bookedRules)}
      ${state.returnMissing ? '<p class="form-err"><strong>The return flight was NOT booked.</strong> Only the flight shown above is ticketed. Please contact us before travelling.</p>' : ""}
      ${(() => { try { return airlineTermsHtml(segs.map((g) => ({ c: g.Airline && g.Airline.AirlineCode, n: g.Airline && g.Airline.AirlineName })), !isDomestic({ Segments: [segs] })); } catch (e) { return ""; } })()}
      ${dgrTicketHtml()}<footer class="et-foot"><p><b class="et-contact">Booking support: <span>+</span>91 99402 99543 | info<span>@</span>sarvadharatravels.in</b></p>
        <p>Sarvadhara Travels acts as a booking agent. Terms: <a href="https://sarvadharatravels.in/terms.html" target="_blank" rel="noopener">sarvadharatravels.in/terms.html</a></p>
        <p>sarvadharatravels.in · Website designed by SarvadharaSai, a group of SarvadharaSai Enterprises.</p></footer></article>`;
    if (state.returnBooking) {
      const keep = { booking: state.booking, pnr: state.pnr, bookingId: state.bookingId, quote: state.quote, chosen: state.chosen, rules: state.bookedRules, rb: state.returnBooking, miss: state.returnMissing };
      const onwardHtml = $("boardPass").innerHTML;
      const rt = (state.splitBookings || []).find((x) => x.leg === "Return") || {};
      try {
        state.booking = keep.rb; state.pnr = rt.pnr || ""; state.bookingId = rt.bookingId || "";
        state.quote = state.returnQuote || state.quote; state.chosen = state.returnChosen || state.chosen; state.bookedRules = (state.savedReturnRules && state.savedReturnRules.length) ? state.savedReturnRules : null; state.returnBooking = null; state.returnMissing = false; state.renderingReturnLeg = true;
        renderPass();
        const retHtml = $("boardPass").innerHTML;
        const merged = mergeReturnTicket(onwardHtml, retHtml, keep.pnr, rt.pnr || "");
        $("boardPass").innerHTML = merged || ('<p class="eyebrow" style="margin:0 0 6px">Onward ticket</p>' + onwardHtml + '<p class="eyebrow" style="margin:18px 0 6px">Return ticket (second ticket)</p>' + retHtml);
      } finally {
        state.renderingReturnLeg = false;
        state.booking = keep.booking; state.pnr = keep.pnr; state.bookingId = keep.bookingId; state.quote = keep.quote; state.chosen = keep.chosen; state.bookedRules = keep.rules; state.returnBooking = keep.rb; state.returnMissing = keep.miss;
      }
    }
    if (!state.renderingReturnLeg) {
      const box = $("boardPass");
      let tp = document.getElementById("svTripPass");
      const html = (state._tripPasses || []).join("");
      if (html && box) {
        if (!tp) { tp = document.createElement("div"); tp.id = "svTripPass"; tp.className = "tp-wrap no-print"; box.insertAdjacentElement("beforebegin", tp); }
        tp.innerHTML = html;
        if (!tp.dataset.shown) { tp.dataset.shown = "1"; tp.classList.add("tp-in"); }
      } else if (tp) tp.remove();
    }
    syncAdminPrintButtons(printable);
    $("releaseBtn").hidden = true;
    try { paintCustomerSendPanel(); } catch (e) {}
  }

  // Onward and return booked as two tickets: show them as ONE e-ticket (both PNRs, both flights,
  // each flight's passengers, baggage and fare rules), with one header, one airline-terms page and one footer.
  function mergeReturnTicket(onwardHtml, retHtml, pnrOut, pnrBack) {
    try {
      const A = document.createElement("div"); A.innerHTML = onwardHtml;
      const B = document.createElement("div"); B.innerHTML = retHtml;
      const a = A.querySelector("article.et"), b = B.querySelector("article.et");
      if (!a || !b) return "";
      const secBy = (root, re) => [...root.querySelectorAll(":scope > section.et-sec, :scope > .et-cols > section.et-sec")].find((x) => re.test((x.querySelector("h4") || {}).textContent || ""));
      const retitle = (sec, t) => { const h = sec && sec.querySelector("h4"); if (h) h.textContent = t; return sec; };
      const same = pnrOut && pnrBack && pnrOut === pnrBack;
      const tagOut = same ? "" : (pnrOut ? " · PNR " + pnrOut : ""), tagBack = same ? "" : (pnrBack ? " · PNR " + pnrBack : "");
      // Header: both PNRs
      const ref = a.querySelector(".et-ref b");
      if (ref && pnrBack && !same) ref.innerHTML = esc(pnrOut || ref.textContent) + '<small class="et-pnr2">Return PNR ' + esc(pnrBack) + "</small>";
      // Route banners: return direction after the onward one
      const lastRoute = [...a.querySelectorAll(":scope > .et-route")].pop();
      const bRoutes = [...b.querySelectorAll(":scope > .et-route")];
      if (lastRoute) bRoutes.reverse().forEach((r) => lastRoute.insertAdjacentElement("afterend", r));
      // Sections: passengers, itinerary, baggage, fare rules: onward then return
      [[/^Passenger details/, "Passenger details · onward", "Passenger details · return"],
       [/^Flight itinerary/, "Onward flight" + tagOut, "Return flight" + tagBack],
       [/^Baggage/, "Baggage and services · onward", "Baggage and services · return"]].forEach(([re, tA, tB]) => {
        const sa = secBy(a, re), sb = secBy(b, re);
        if (sa) retitle(sa, tA);
        if (sa && sb) sa.insertAdjacentElement("afterend", retitle(sb, tB));
      });
      const ra = a.querySelector(":scope > .et-rules"), rb = b.querySelector(":scope > .et-rules");
      if (ra) retitle(ra, "Fare rules · onward flight" + tagOut);
      if (rb) { retitle(rb, "Fare rules · return flight" + tagBack); (ra || a.querySelector(":scope > .et-airterms") || a.querySelector(".et-foot")).insertAdjacentElement(ra ? "afterend" : "beforebegin", rb); }
      // Airline terms: add any airline that only flies the return
      const ta = a.querySelector(".et-airterms"), tb = b.querySelector(".et-airterms");
      if (ta && tb) tb.querySelectorAll(".et-al").forEach((x) => { if (!ta.querySelector('.et-al[data-al="' + x.dataset.al + '"]')) { const last = [...ta.querySelectorAll(".et-al")].pop(); (last || ta.querySelector("h4")).insertAdjacentElement("afterend", x); } });
      else if (!ta && tb) { const d = a.querySelector(".et-dgr-page") || a.querySelector(".et-foot"); if (d) d.insertAdjacentElement("beforebegin", tb); }
      return A.innerHTML;
    } catch (e) { return ""; }
  }
  function deskActive() { try { return !!(window.SVDesk && window.SVDesk.isActive && window.SVDesk.isActive()); } catch (e) { return false; } }
  function syncAdminPrintButtons(printable) {
    const on = deskActive() && printable && !!document.querySelector("#boardPass .et");
    const panel = $("adminTicketControls");
    if (panel) panel.hidden = !on;
    ["printTicketFare", "printTicketNoFare", "downloadTicketFare", "downloadTicketNoFare"].forEach((id) => { const b = $(id); if (b) b.hidden = !on; });
    if (on) {
      $("printTicket").hidden = true;
      if ($("downloadTicket")) $("downloadTicket").hidden = true;
      applyAdminTicketOpts();
    } else if (printable) {
      setFareHidden(false);
      setDgrHidden(false);
      $("printTicket").hidden = false;
      if ($("downloadTicket")) $("downloadTicket").hidden = false;
    }
  }
  function setFareHidden(hide) {
    document.querySelectorAll("#boardPass .et").forEach((t) => t.classList.toggle("et-nofare", !!hide));
  }
  function setDgrHidden(hide) {
    document.querySelectorAll("#boardPass .et").forEach((t) => t.classList.toggle("et-nodgr", !!hide));
  }
  function applyAdminTicketOpts() {
    const f = $("adminOptFare"), d = $("adminOptDgr");
    if (f) setFareHidden(!f.checked);
    if (d) setDgrHidden(!d.checked);
  }
  // Download a real PDF file of the same ticket (A4), made in the browser from the ticket shown on screen.
  function loadScriptOnce(src) {
    return new Promise((res, rej) => {
      if (document.querySelector('script[data-src="' + src + '"]')) return res();
      const sc = document.createElement("script"); sc.src = src; sc.dataset.src = src; sc.onload = res; sc.onerror = () => rej(new Error("load"));
      document.head.appendChild(sc);
    });
  }
  async function downloadTicketPdf() {
    const btn = $("downloadTicket"), tickets = Array.from(document.querySelectorAll("#boardPass .et")), src = tickets.length > 1 ? Object.assign(document.createElement("div"), {}) : tickets[0];
    if (tickets.length > 1) tickets.forEach((t, i) => { const c = t.cloneNode(true); if (i) c.style.marginTop = "28px"; src.appendChild(c); });
    if (!src) return;
    const base = EMBLEM.replace(/tbo-uat\/emblem\.png.*$/, "vendor/");
    if (btn) { btn.disabled = true; btn.textContent = "Preparing PDF…"; }
    const holder = document.createElement("div");
    try {
      await loadScriptOnce(base + "html2canvas.min.js");
      await loadScriptOnce(base + "jspdf.umd.min.js");
      holder.className = "et-pdf-holder";
      const clone = src.cloneNode(true);
      holder.appendChild(clone);
      splitContactTextForPdf(clone);
      document.body.appendChild(holder);
      const imgs = Array.from(clone.querySelectorAll("img"));
      await Promise.race([Promise.all(imgs.map((im) => im.complete ? 0 : new Promise((r) => { im.onload = im.onerror = r; }))), new Promise((r) => setTimeout(r, 3000))]);
      const scale = 2;
      const canvas = await window.html2canvas(clone, { scale, useCORS: true, backgroundColor: "#ffffff", logging: false, windowWidth: 794 });
      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF({ unit: "pt", format: "a4", compress: true });
      const pw = pdf.internal.pageSize.getWidth(), ph = pdf.internal.pageSize.getHeight(), margin = 24;
      const usable = pw - margin * 2, k = usable / canvas.width, pageH = Math.floor((ph - margin * 2) / k);
      // Page breaks only between sections, never through a table row
      const top0 = clone.getBoundingClientRect().top;
      const cutEls = Array.from(clone.querySelectorAll(".et-head,.et-bar,.et-route,.et-sec,.et-day,.et-leg,.et-layover,.et-cols,.et-foot,.et-dgr-page,.et-dgr-card"));
      const cuts = cutEls.map((el) => Math.round((el.getBoundingClientRect().top - top0) * scale)).filter((y) => y > 0).sort((a, b) => a - b);
      const keep = Array.from(clone.querySelectorAll(".et-sec,.et-table,.ticket-table-wrap,.et-cols,.et-leg,.et-route,.et-foot,.et-dgr-card,.et-head")).map((el) => {
        const r = el.getBoundingClientRect();
        return { top: Math.round((r.top - top0) * scale), bottom: Math.round((r.bottom - top0) * scale) };
      });
      const left0 = clone.getBoundingClientRect().left;
      const links = Array.from(clone.querySelectorAll("a[href^='http']")).map((a) => { const r = a.getBoundingClientRect(); return { url: a.href, x: (r.left - left0) * scale, top: Math.round((r.top - top0) * scale), w: r.width * scale, h: r.height * scale }; }).filter((l) => l.w > 0 && l.h > 0);
      let y = 0, page = 0;
      while (y < canvas.height - 2) {
        let end = Math.min(canvas.height, y + pageH);
        if (end < canvas.height) {
          const c = cuts.filter((t) => t > y + pageH * 0.4 && t <= end).pop();
          if (c) end = c;
          keep.forEach((b) => {
            if (b.top > y + 8 && b.top < end && b.bottom + 90 > end && (b.bottom - b.top) <= pageH) end = Math.min(end, b.top);
          });
          if (end <= y + 20) end = Math.min(canvas.height, y + pageH);
        }
        const part = document.createElement("canvas"); part.width = canvas.width; part.height = end - y;
        part.getContext("2d").drawImage(canvas, 0, y, canvas.width, end - y, 0, 0, canvas.width, end - y);
        if (page) pdf.addPage();
        pdf.addImage(part.toDataURL("image/jpeg", 0.92), "JPEG", margin, margin, usable, (end - y) * k);
        // Links stay clickable in the PDF (airline conditions of carriage, our terms)
        links.filter((l) => l.top >= y && l.top < end).forEach((l) => { try { pdf.link(margin + l.x * k, margin + (l.top - y) * k, l.w * k, l.h * k, { url: l.url }); } catch (e) {} });
        y = end; page++;
      }
      const n = pdf.getNumberOfPages();
      for (let i = 1; i <= n; i++) { pdf.setPage(i); pdf.setFontSize(8); pdf.setTextColor(120); pdf.text(i + " / " + n, pw - margin, ph - 10, { align: "right" }); }
      pdf.save("Sarvadhara-eTicket-" + String(state.pnr || "booking").replace(/[^A-Za-z0-9]/g, "") + ".pdf");
    } catch (e) {
      $("confirmErr").textContent = "The PDF could not be made on this device. Use Print / save as PDF instead, or WhatsApp +91 99402 99543 for a copy.";
    } finally {
      holder.remove();
      if (btn) { btn.disabled = false; btn.textContent = "Download PDF"; }
    }
  }

  /* ---------- Sarathi ---------- */
  const SX = {
    login: `${greeting()}. I am Sarathi. Welcome to Sarvadhara Travels.`,
    search: `${greeting()}. Choose one way, return or multi-city. The take-off mark is From and the landing mark is To. Pick both from the list, so you see the airport code, city and country, then set the dates. Open me if you want the next step.`,
    results: "These are the fares for your search. Open More fares for the cabin bag, the check-in bag, every cancellation and date-change window TBO sent, and whether a meal or a seat is included. If your airline is missing, choose All airlines. Back to search keeps your cities and dates.",
    quote: "I have re-priced this fare with the airline. Read the baggage, the cancellation fee and the meal line before you continue. If the price changed, the note on this page says so.",
    ssr: "This step is only for extras the airline is selling on this fare. A meal or a seat appears here with its price when the airline offers it. Skip anything you do not need.",
    pax: "Enter each passenger's name as it appears on the passport or ID. Children and infants need a date of birth. I will check the rules before we book.",
    review: "One last look at the route, the passengers and the total. Next is payment. Pay only once.",
    pay: "Check the fare breakdown, then pay once. The airline processes ticket issuance after payment is verified. If this page hesitates, do not pay again. WhatsApp the desk on +91 99402 99543.",
    confirm: "Your journey is confirmed. Your PNR is on this page and in your email. To see it later, use Manage booking.",
  };
  const SX_HELP = {
    search: { text: "Choose From and To from the list, so the line shows the airport code, city and country. Set the departure date. For a return, set the return date too. All airlines shows every carrier for that search. Back to search on the next page keeps what you typed." },
    airlines: { text: "Leave Airline on All airlines, or pick IndiGo, Air India, Air India Express, SpiceJet or Akasa Air. If that carrier has no flight for your date, I will say so. Choose All airlines to see the others." },
    return: { text: "A return trip within India is issued as two tickets. I show the onward flight first. After it is confirmed, use Book another flight for the journey home. The back button returns to this search and keeps your cities and dates." },
    manage: { text: "Already booked? Open Manage booking and keep your PNR and booking id ready.", link: { href: "manage-booking.html", label: "Manage booking" } },
    contact: { text: "The desk is open 24×7. Call or WhatsApp +91 99402 99543, or email info@sarvadharatravels.in. For a grievance about our website or our booking process, ask for Mr Deepak. We acknowledge a complete grievance within 48 hours.", link: { href: "https://wa.me/919940299543", label: "WhatsApp the desk", external: true } },
    fare: { text: "On More fares, the cabin bag, the check-in bag, the airline note and the fare basis are what TBO sent for that fare. Cancellation and date change list every time window TBO sent. Each amount is the airline fee, then our charge. Meal says Included with this fare only when TBO marks a free meal, and Not included when it does not. Seat shows a seat only when TBO sends one on that fare. Not included means this fare does not include it." },
  };
  function sarathiMood(text) {
    const host = $("sarathi");
    if (!host) return;
    const bad = /sorry|could not|couldn.t|did not|failed|timed out|not confirm|no flights|not available|lost the connection/i.test(text || "");
    host.classList.toggle("is-sad", bad);
    host.classList.toggle("is-glad", !bad);
  }
  function sarathiSay(text, link) {
    sarathiMood(text);
    const log = $("sxLog");
    if (!log) return;
    // never show the same message twice in a row
    const lastMsg = log.lastElementChild;
    if (lastMsg && lastMsg.classList.contains("sx-m") && !lastMsg.classList.contains("me") && lastMsg.dataset.say === String(text)) return;
    const m = document.createElement("div");
    m.dataset.say = String(text);
    m.className = "sx-m";
    m.textContent = text;
    if (link && link.href && link.label) {
      m.appendChild(document.createTextNode(" "));
      const a = document.createElement("a");
      a.href = link.href;
      a.textContent = link.label;
      if (link.external) { a.target = "_blank"; a.rel = "noopener"; }
      m.appendChild(a);
    }
    log.appendChild(m);
    log.scrollTop = log.scrollHeight;
  }
  function sarathiAnswer(key) {
    const item = SX_HELP[key];
    if (!item) return;
    const panel = $("sxPanel");
    if (panel) panel.hidden = false;
    $("sxToggle")?.setAttribute("aria-expanded", "true");
    sarathiSay(item.text, item.link);
  }
  function sarathiFor(step) {
    if (step === "confirm" && state.group && !state.group.ok) { sarathiSay(state.group.error); return; }
    if (SX[step]) sarathiSay(SX[step]);
  }

  /* ---------- passenger limit (TBO: max 9 per journey, infants included) ---------- */
  const MAX_PAX = 9;          // TBO limit for one booking
  const MAX_GROUP = 36;       // bigger groups are split automatically into bookings of up to 9
  function splitGroup(adults, children, infants) {
    const total = adults + children + infants;
    if (total <= MAX_PAX) return [{ adults: adults, children: children, infants: infants }];
    const even = (n, k) => Array.from({ length: k }, (_, i) => Math.floor(n / k) + (i < n % k ? 1 : 0));
    for (let k = Math.ceil(total / MAX_PAX); k <= adults; k++) {
      const A = even(adults, k), I = even(infants, k);
      if (I.some((x, i) => x > A[i])) continue;
      const cap = A.map((a, i) => MAX_PAX - a - I[i]);
      const C = new Array(k).fill(0);
      let left = children;
      while (left > 0) {
        let best = -1;
        for (let i = 0; i < k; i++) if (C[i] < cap[i] && (best < 0 || C[i] < C[best])) best = i;
        if (best < 0) break;
        C[best]++; left--;
      }
      if (left > 0) continue;
      return A.map((a, i) => ({ adults: a, children: C[i], infants: I[i] }));
    }
    return null;
  }
  function paxCounts() {
    return {
      adults: Number($("adultsSel").value || 1),
      children: Number($("childrenSel").value || 0),
      infants: Number($("infantsSel").value || 0),
    };
  }
  function paxError(c) {
    if (c.adults < 1) return "At least one adult is required.";
    if (c.infants > c.adults) return "Each infant must travel with an adult (no more infants than adults).";
    if (c.adults + c.children + c.infants > MAX_GROUP) return "A group can have at most " + MAX_GROUP + " passengers (adults, children and infants). For bigger groups, please contact us.";
    if (!splitGroup(c.adults, c.children, c.infants)) return "Groups of 10 or more are booked as linked bookings of up to 9, and each booking needs at least one adult. Please add adults.";
    return "";
  }
  function fillSel(sel, min, max, value) {
    const v = Math.max(min, Math.min(max, value));
    sel.innerHTML = "";
    for (let n = min; n <= max; n++) {
      const o = document.createElement("option");
      o.value = String(n); o.textContent = String(n);
      if (n === v) o.selected = true;
      sel.appendChild(o);
    }
    return v;
  }
  function syncPax(changed, msg) {
    const c = paxCounts();
    c.infants = Math.min(c.infants, c.adults);
    c.adults = fillSel($("adultsSel"), 1, Math.max(1, MAX_GROUP - c.children - c.infants), c.adults);
    c.children = fillSel($("childrenSel"), 0, Math.max(0, MAX_GROUP - c.adults - c.infants), c.children);
    c.infants = fillSel($("infantsSel"), 0, Math.max(0, Math.min(c.adults, MAX_GROUP - c.adults - c.children)), c.infants);
    c.adults = fillSel($("adultsSel"), 1, Math.max(1, MAX_GROUP - c.children - c.infants), c.adults);
    c.children = fillSel($("childrenSel"), 0, Math.max(0, MAX_GROUP - c.adults - c.infants), c.children);
    const total = c.adults + c.children + c.infants;
    const parts = splitGroup(c.adults, c.children, c.infants);
    const count = $("paxCount");
    if (count) count.textContent = total <= MAX_PAX
      ? total + " passenger" + (total === 1 ? "" : "s") + " · one booking"
      : (parts ? total + " passengers · booked for you as " + parts.length + " linked bookings (" + parts.map((p) => p.adults + p.children + p.infants).join(" + ") + ") on the same flight" : total + " passengers");
    if (count) count.classList.toggle("full", total > MAX_PAX);
    const warn = $("paxWarn");
    let text = msg || (parts ? "" : paxError(c));
    warn.textContent = text;
    warn.hidden = !text;
    return c;
  }

  const FARE_TYPE_NOTES = {
    "3": "Student fare: offered by SpiceJet, AirAsia and some full-service airlines. You will be asked for each student's ID number at booking (required for SpiceJet). Carry the student ID at check-in.",
    "5": "Senior citizen fare: for travellers aged 60 or over. You will be asked for a senior citizen ID number at booking (required for IndiGo). Carry proof of age at check-in.",
    "4": "Armed forces fare: for serving and retired armed forces personnel and eligible dependants. Carry the service ID at check-in.",
    corporate: "Corporate / SME: shows fares the airlines tag as Corporate or SME. Use the Corporate / SME filter on the results to switch it off.",
  };
  function syncFareType() {
    const v = $("fareTypeSel").value;
    const note = $("fareTypeNote");
    note.textContent = FARE_TYPE_NOTES[v] || "";
    note.hidden = !FARE_TYPE_NOTES[v];
  }

  // Cabin codes follow the supplier: 1 all, 2 economy, 3 premium economy, 4 business, 6 first.
  function cabinWanted() {
    const c = Number((state.search && state.search.cabin) || (state.lastSearchPayload && state.lastSearchPayload.cabin) || 1);
    return { 2: "economy", 3: "premium", 4: "business", 5: "business", 6: "first" }[c] || "";
  }
  function keepFare(r) {
    if (state.airlinePick && String(airlineOf(r) || "").toUpperCase() !== state.airlinePick) return false;
    const want = cabinWanted();
    if (want && cabinOf(r) !== want) return false;
    return true;
  }
  function rememberSearch(payload, echoed) {
    const s = Object.assign({}, payload, echoed || {});
    if (!s.dep) s.dep = payload.depart || "";
    if (payload.returnDate && !s.ret) s.ret = payload.returnDate;
    if (!s.legs && payload.legs) s.legs = payload.legs;
    if (payload.fareType != null) s.fareType = payload.fareType;
    s.cabin = payload.cabin;
    return s;
  }
  function narrowLists() {
    const keep = (list) => (list || []).filter(keepFare);
    const L = state.lists || { combined: [], ob: [], ib: [] };
    if (L.combined && L.combined.length) state.lists = { combined: keep(L.combined), ob: [], ib: [] };
    else state.lists = { combined: [], ob: keep(L.ob), ib: keep(L.ib) };
    const next = state.lists;
    state.results = next.combined.length ? next.combined : [...next.ob, ...next.ib];
    state.returnNote = next.ob.length && next.ib.length
      ? (Number((state.search || {}).journeyType) === 5
        ? "One ticket for both flights. Choose an onward and a return flight on the same airline, then press Continue."
        : (state.srFallback ? "No one-ticket return fares on these dates, so onward and return are two separate tickets. " : "Onward and return are two separate tickets. ") + "Choose one onward flight and one return flight, then press Continue. Both tickets are booked together.")
      : "";
  }

  /* ---------- wiring ---------- */
  async function onSearch(ev) {
    ev.preventDefault();
    if (state.searching || state.payBusy) return;
    $("searchErr").textContent = "";
    const fd = new FormData($("searchForm"));
    const payload = {
      origin: codeOf(fd.get("origin")),
      dest: codeOf(fd.get("dest")),
      depart: fd.get("depart"),
      returnDate: [2, 5].includes(tripType()) ? fd.get("returnDate") : "",
      journeyType: tripType(),
      adults: Number(fd.get("adults") || 1),
      children: Number(fd.get("children") || 0),
      infants: Number(fd.get("infants") || 0),
      cabin: Number(fd.get("cabin") || 1),
      direct: fd.get("direct") === "on",
      sources: null,
      fareType: fd.get("fareType") || "2",
    };
    const airlinePick = String(fd.get("source") || "").toUpperCase();
    state.airlinePick = airlinePick;
    if (altTwoSubmit && payload.journeyType === 5) payload.journeyType = 2;
    const altAsked = altTwoSubmit; altTwoSubmit = false;
    if (payload.journeyType === 3) {
      payload.legs = readLegs();
      const le = legsError(payload.legs);
      if (le) { $("searchErr").textContent = le; return; }
      payload.returnDate = "";
    }
    if (!payload.origin || !payload.dest) {
      $("searchErr").textContent = "Please choose the From and To airports from the list.";
      return;
    }
    if (payload.origin === payload.dest) {
      $("searchErr").textContent = "From and To must be different airports.";
      return;
    }
    if (payload.returnDate && payload.depart && payload.returnDate < payload.depart) {
      $("searchErr").textContent = "The return date cannot be before the departure date.";
      return;
    }
    const paxMsg = paxError(payload);
    if (paxMsg) {
      $("searchErr").textContent = paxMsg;
      syncPax(null, paxMsg);
      return;
    }
    const timeStart = $("searchTimeStart").value || "00:01", timeEnd = $("searchTimeEnd").value || "23:59";
    if (!validHours(timeStart, timeEnd)) { $("searchErr").textContent = "Choose a valid departure time range from 00:01 to 23:59."; return; }
    state.timeStart = timeStart; state.timeEnd = timeEnd;
    state.searching = true;
    $("searchBtn").disabled = true;
    state.termsAccepted = false;
    state.lastSearchPayload = payload;
    state.search = rememberSearch(payload);
    state.searchStatus = "loading";
    state.results = []; state.lists = {combined: [], ob: [], ib: []}; state.viewList = []; state.viewGroups = [];
    state.chosen = null; state.quote = null; state.pax = []; state.group = null; state.payment = null; state.payRef = null;
    state.splitPick = {}; state.onePick = null; state.returnChosen = null; state.returnQuote = null; state.returnFareRules = null;
    state.payQuote = null; state.paidAmount = null; state.booking = null; state.pnr = null; state.bookingId = null; state.ticketed = undefined; state.ssrLoaded = false; state.ssrSel = []; state.ssrModel = null; state.ssrPicks = { meals: [], bags: [], seats: [] }; state.extras = 0; state.hold = null; clearFareCaches();
    state.searchAt = null; state.returnNote = ""; state.calMap = {}; state.calError = false;
    $("resultsErr").textContent = "";
    showLoading("Sarathi is scanning the skies…", "search");
    sarathiSay("Sarathi is scanning the skies for this route. A moment, please.");
    try {
      // Fetch the seven-day calendar first, then obtain the booking search/TraceId. Never use calendar rows as bookable flight results.
      await loadCalendarBase(payload);
      // Within India, price two separate tickets first (quietly), then search the one-ticket Special return.
      // The last search is the one that can be booked, so the one-ticket search always runs second.
      state.altTwo = null; state.altOne = null;
      let twoRes = null;
      if (Number(payload.journeyType) === 5) {
        try { twoRes = await availabilityRequest("/search", Object.assign({}, payload, { journeyType: 2 }), 45000); } catch (e) { twoRes = null; }
      }
      let res = await availabilityRequest("/search", payload, 45000);
      let usedPayload = payload;
      state.returnNote = ""; state.srFallback = false;
      // No special return fares on this route/date: show the regular return fares instead (two tickets).
      if (Number(payload.journeyType) === 5 && !(res && res.ok && validSearchResults(res.results) && [].concat(...(res.results || []).map((x) => Array.isArray(x) ? x : [x])).length)) {
        const p2 = Object.assign({}, payload, { journeyType: 2 });
        const res2 = await availabilityRequest("/search", p2, 45000);
        if (res2 && res2.ok && validSearchResults(res2.results)) {
          res = res2; usedPayload = p2; Object.assign(payload, { journeyType: 2 });
          state.srFallback = true;
        }
      }
      // Multi-city must come back as one ticket for all flights; if the airlines price each flight separately, say so.
      if (res && res.ok && Number(payload.journeyType) === 3 && Array.isArray(res.results) && res.results.length >= 2 && Array.isArray(res.results[0]) && Array.isArray(res.results[1])) {
        hideLoading();
        $("searchErr").textContent = "The airlines price these flights separately, so they cannot be booked as one multi-city ticket. Please book each flight as a one way trip.";
        return;
      }
      hideLoading();
      if (!res.ok || !validSearchResults(res.results)) {
        if (res.paxLimit) { syncPax(null, res.error); $("searchErr").textContent = res.error || "Please check the passenger count."; showStep("search"); return; }
        state.searchStatus = "error"; renderResults(); showStep("results"); return;
      }
      state.lastSearchPayload = usedPayload;
      state.searchAt = Date.now();
      state.search = rememberSearch(payload, res.search);
      state.filters.corporate = String(payload.fareType) === "corporate";
      state.filters.direct = !!payload.direct;
      state.pax = [];
      state.group = null; state.payRef = null;
      state.lists = combinedOrSeparate(res.results);
      try {
        if (twoRes && twoRes.ok && validSearchResults(twoRes.results) && Number(usedPayload.journeyType) === 5) {
          const two = cheapestTwo(combinedOrSeparate(twoRes.results)), one = cheapestOne(state.lists);
          if (two && one && two.total < one.total) state.altTwo = { total: two.total, one: one.total, save: one.total - two.total };
        }
        if (altAsked) state.altOne = true;
      } catch (e) {}
      const rawList = state.lists.combined.length ? state.lists.combined : [...(state.lists.ob || []), ...(state.lists.ib || [])];
      const allCount = rawList.length;
      narrowLists();
      if (res.traceAt) startTraceClock(res.traceAt, res.traceTtlMs);
      state.searchStatus = !allCount ? "empty" : !state.results.length || !groupResults(state.results).length ? "filtered" : "available";
      if (state.searchStatus === "empty" || state.searchStatus === "filtered") sarathiSay("No flights match this search. I can help you try nearby dates or change your filters.");
      renderResults();
      showStep("results");
    } catch (err) {
      hideLoading(); state.searchStatus = "error"; renderResults(); showStep("results");
    } finally { state.searching = false; $("searchBtn").disabled = false; }
  }

  // Calendar prices carry the same markup as every other price (domestic flat fee; international by cabin).
  const INDIA_CODES = new Set(airportIndex().filter((a) => a.country === "India").map((a) => a.code));
  if (!INDIA_CODES.size) AIRPORTS.slice(0, 32).forEach((a) => INDIA_CODES.add(a[0]));
  function calShown(raw, o, d) {
    const f = Math.round(Number(raw || 0));
    if (!(f > 0)) return 0;
    if (INDIA_CODES.has(o) && INDIA_CODES.has(d)) return f + 500;
    const cab = Number((document.querySelector('[name="cabin"]') || {}).value || 2);
    const rule = cab === 6 ? { pct: 3, min: 5000, max: 15000 } : (cab === 4 || cab === 5) ? { pct: 3, min: 3000, max: 10000 } : cab === 3 ? { pct: 5, min: 1500 } : { pct: 8, min: 1000 };
    return f + feeForFare(rule, f);
  }
  // The 7-day price calendar is fetched in the background while the customer fills the form (as before the redesign),
  // so pressing Search does not wait for it. A calendar request always starts before the flight search, never after it.
  let calPrefetch = null;
  function calWindow(p) {
    if (!p || !p.origin || !p.dest || !validDate(p.depart) || Number(p.journeyType) === 3) return null;
    const today = $("departInput").min || isoLocal(new Date());
    const first = shiftDate(p.depart, -3) < today ? today : shiftDate(p.depart, -3);
    return { first, key: [p.origin, p.dest, first].join("|") };
  }
  async function fetchCalMap(p, first) {
    const map = {};
    const today = $("departInput").min || isoLocal(new Date());
    try {
      const res = await availabilityRequest("/calendar", { origin: p.origin, dest: p.dest, depart: first, adults: 1 }, 10000);
      if (!res.ok || !res.calendar) return { map, error: true };
      const raw = res.calendar.SearchResults || res.calendar.Results || res.calendar.LowFareCalendar || res.calendar;
      const rows = Array.isArray(raw) ? raw.flat(Infinity) : [];
      for (const d of rows) {
        const date = String(d?.DepartureDate || d?.Date || d?.TravelDate || "").slice(0,10), raw = d?.Fare ?? d?.LowestFare ?? d?.Price ?? d?.OfferedFare;
        if (!validDate(date) || date < today || typeof raw === "object" || !Number.isFinite(Number(raw)) || Number(raw) <= 0) continue;
        // The existing endpoint is a one-adult calendar, not a quoted journey fare. Show only indicative options.
        const fare = calShown(raw, p.origin, p.dest);
        if (fare > 0 && (!map[date] || fare < map[date].fare)) map[date] = { status:"available", fare };
      }
      return { map, error: false };
    } catch { return { map, error: true }; }
  }
  function loadCalendar() {
    if (state.searching) return;
    const p = { origin: codeOf($("originInput").value), dest: codeOf($("destInput").value), depart: $("departInput").value, journeyType: tripType() };
    const w = calWindow(p);
    if (!w || (calPrefetch && calPrefetch.key === w.key && Date.now() - calPrefetch.at < 10 * 60000)) return;
    calPrefetch = { key: w.key, at: Date.now(), promise: fetchCalMap(p, w.first) };
  }
  async function loadCalendarBase(p) {
    state.calMap = {}; state.calError = false;
    const w = calWindow(p);
    if (!w) return;
    const got = calPrefetch && calPrefetch.key === w.key && Date.now() - calPrefetch.at < 10 * 60000
      ? await calPrefetch.promise
      : await fetchCalMap(p, w.first);
    state.calMap = got.map; state.calError = got.error;
  }
  // "2026-12-10" -> "Thu, 10 Dec"
  function calLabel(date) {
    const dt = new Date(date + "T12:00:00");
    if (isNaN(dt)) return date;
    const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][dt.getDay()];
    const mo = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][dt.getMonth()];
    return wd + ", " + dt.getDate() + " " + mo;
  }

  // The airline search can really run out of time. Run the same search again and ask the customer to pick again.
  async function refreshExpiredSearch() {
    const p = state.lastSearchPayload;
    if (!p) { showStep("search"); $("searchErr").textContent = REFRESH_MSG; return; }
    showLoading("Refreshing your fares…", "search");
    try {
      clearFareCaches();
      const res = await api("/search", p);
      hideLoading();
      if (!res.ok || !validSearchResults(res.results)) { $("searchErr").textContent = "Please search again to see fresh fares."; showStep("search"); return; }
      state.search = rememberSearch(p, res.search);
      state.lists = combinedOrSeparate(res.results);
      state.filters.direct = !!p.direct;
      narrowLists();
      state.searchStatus = state.results.length ? "available" : "empty";
      state.searchAt = Date.now();
      if (!state.results.length) { $("searchErr").textContent = "Please search again to see fresh fares."; showStep("search"); return; }
      renderResults();
      showStep("results");
      $("resultsErr").textContent = REFRESH_MSG;
    } catch (err) {
      hideLoading();
      $("searchErr").textContent = "Please search again to see fresh fares.";
      showStep("search");
    }
  }

  const KEEP_MS = 12 * 60 * 1000;
  function findInResults(key, name, results) {
    const c = (results || []).filter((x) => flightKey(x) === key);
    const n = String(name || "").toLowerCase();
    const matches = c.filter((x) => resFareName(x).toLowerCase() === n);
    return matches.length === 1 ? matches[0] : null;
  }
  async function silentSearch() {
    const p = state.lastSearchPayload;
    if (!p) return null;
    clearFareCaches();
    const res = await api("/search", p);
    if (!res || !res.ok || !validSearchResults(res.results)) return null;
    state.search = rememberSearch(p, res.search);
    state.lists = combinedOrSeparate(res.results);
    state.filters.direct = !!p.direct;
    narrowLists();
    state.searchStatus = state.results.length ? "available" : "empty";
    state.searchAt = Date.now();
    return state.results;
  }
  // Fare types come from the search (one result each) plus any FareUpsell options; corporate fares are dropped and duplicates merged.
  function buildFareColumns(r, group, upOpts) {
    const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const cols = (group && group.length ? group : [r]).map((f) => {
      const sg = iterSegs(f.Segments)[0] || {};
      return { resultIndex: f.ResultIndex, fareFamily: resFareName(f), fareFamilyCode: "", offeredFare: offered(f), customerFare: offered(f), baggage: sg.Baggage || "", cabinBaggage: sg.CabinBaggage || "", isRefundable: refundOf(f), services: [], isBase: f.ResultIndex === r.ResultIndex, fromSearch: true };
    });
    (upOpts || []).forEach((u) => {
      const uf = u.customerFare != null ? u.customerFare : u.offeredFare;
      // The same fare can come back from FareUpsell under a plain name ("Publish", "Regular", blank) or as the base option:
      // treat it as the fare already listed, not a second column. Also merge an identical name + price + baggage.
      const plain = !norm(u.fareFamily) || /^(publish|published|regular|retail|fare)$/i.test(String(u.fareFamily || "").trim());
      const sameRI = (c) => u.resultIndex && String(c.resultIndex) === String(u.resultIndex);
      const dup = cols.find((c) => sameRI(c) && (norm(c.fareFamily) === norm(u.fareFamily) || plain || u.isBase))
        || cols.find((c) => norm(c.fareFamily) === norm(u.fareFamily) && Math.abs(Number(c.customerFare) - Number(uf)) <= 1 && String(c.baggage || "") === String(u.baggage || c.baggage || ""))
        // A plain-named option ("Your fare") at the same price and baggage as a fare already listed is that fare (TBO may give it a new ResultIndex).
        || (plain ? cols.find((c) => Math.abs(Number(c.customerFare) - Number(uf)) <= 1 && (!u.baggage || !c.baggage || norm(c.baggage) === norm(u.baggage)) && (!u.cabinBaggage || !c.cabinBaggage || norm(c.cabinBaggage) === norm(u.cabinBaggage))) : null);
      if (dup) { if ((u.services || []).length) dup.services = u.services; if (u.fareFamilyCode) dup.fareFamilyCode = u.fareFamilyCode; return; }
      cols.push(Object.assign({}, u, { customerFare: uf, isBase: false, fromUpsell: true }));
    });
    cols.sort((a, b) => a.customerFare - b.customerFare);
    return cols;
  }
  function showPriceNote(text) {
    const el = $("priceNote");
    if (!el) return;
    el.textContent = text; el.hidden = false;
    clearTimeout(showPriceNote.t);
    showPriceNote.t = setTimeout(() => { el.hidden = true; }, 20000);
  }
  // The same flight or fare is gone: ask the customer to pick again.
  async function expiredPickAgain() {
    renderResults();
    showStep("results");
    $("resultsErr").textContent = REFRESH_MSG;
  }
  // Silent keep-alive: search again, then re-find the customer's flight and fare type and re-quote it on the new session.
  async function keepAlive() {
    if (state.keeping) return false;
    state.keeping = true;
    try {
      const results = await silentSearch();
      if (!results) return false;
      if (!state.quote) { if (!$("step-results").hidden) renderResults(); return true; }
      const r2 = findInResults(state.pickKey, state.pickName, results);
      if (!r2) { await expiredPickAgain(); return false; }
      const up = await api("/fare-upsell", { resultIndex: r2.ResultIndex, baseFare: offered(r2), baseFareType: (r2.FareClassification && r2.FareClassification.Type) || "" }).catch(() => ({ ok: false }));
      const upOpts = up && up.ok && Array.isArray(up.options) ? up.options : [];
      let ri = r2.ResultIndex, fam = (state.flags && state.flags.fareFamily) || "", isUp = false;
      if (state.pickUpsell) {
        const matches = upOpts.filter((o) => String(o.fareFamily).toLowerCase() === state.pickUpsell.toLowerCase());
        const opt = matches.length === 1 ? matches[0] : null;
        if (!opt) { await expiredPickAgain(); return false; }
        ri = opt.resultIndex; fam = opt.fareFamily; isUp = true;
      }
      const oldQuote = state.quote;
      const was = offered(oldQuote);
      let retBody = {};
      if (state.returnChosen && isSplitResults()) {
        const i2 = findInResults(state.retPickKey || flightKey(state.returnChosen), state.retPickName || resFareName(state.returnChosen), state.lists && state.lists.ib);
        if (!i2) { await expiredPickAgain(); return false; }
        state.returnChosen = i2;
        retBody = { returnResultIndex: i2.ResultIndex };
      }
      const quote = await api("/fare-quote", Object.assign({ resultIndex: ri, previousFare: was, fareFamily: fam, upsell: isUp }, retBody));
      if (!quote || !quote.ok) { await expiredPickAgain(); return false; }
      if (quote.returnQuote) state.returnQuote = quote.returnQuote;
      const now = offered(quote.quote);
      const oldTotal = shownTotal(oldQuote, was), newTotal = shownTotal(quote.quote, now);
      const changed = Math.abs(newTotal - oldTotal) > 1;
      state.chosen = r2;
      state.quote = quote.quote;
      state.flags = Object.assign({}, quote.flags || {}, { isPriceChanged: changed, previousFare: was, newFare: now });
      prefetchSsr();
      const group = groupFor(r2);
      const cols = buildFareColumns(r2, group, upOpts);
      state.upsell = { options: cols, available: cols.length > 1, message: "" };
      const want = state.pickUpsell ? cols.findIndex((o) => o.fromUpsell && String(o.fareFamily).toLowerCase() === state.pickUpsell.toLowerCase()) : cols.findIndex((o) => o.resultIndex === r2.ResultIndex);
      state.upsellPick = Math.max(0, want);
      const step = document.querySelector(".step:not([hidden])")?.dataset.step;
      if (step === "quote") { renderUpsell(); renderQuote(); }
      else { renderUpsell(); if (changed) showPriceNote("The fare has changed from " + inr(oldTotal) + " to " + inr(newTotal) + "."); }
      updateCart(); queueSave();
      return true;
    } catch (e) {
      return false;
    } finally {
      state.keeping = false;
    }
  }
  function startKeepAlive() {
    ["pointerdown", "keydown", "touchstart", "scroll"].forEach((ev) => document.addEventListener(ev, () => { state.lastActive = Date.now(); }, { passive: true }));
    state.lastActive = Date.now();
    setInterval(() => {
      const step = document.querySelector(".step:not([hidden])")?.dataset.step;
      if (!state.lastSearchPayload || !state.searchAt || state.searching || state.searchStatus === "empty" || state.searchStatus === "error" || state.searchStatus === "filtered") return;
      if (!["results", "quote", "ssr", "pax", "review", "pay"].includes(step)) return;
      if (state.payBusy || state.keeping || !$("loading").hidden) return;
      if (Date.now() - state.searchAt < KEEP_MS) return;
      if (Date.now() - (state.lastActive || 0) > KEEP_MS) return;
      keepAlive();
    }, 60 * 1000);
  }

  async function pickFlight(r, group) {
    showLoading("Checking fare options for this flight…");
    $("resultsErr").textContent = "";
    try {
      if (state.searchAt && Date.now() - state.searchAt > KEEP_MS) {
        const rs = await silentSearch();
        const r2 = rs && findInResults(flightKey(r), resFareName(r), rs);
        if (!r2) { hideLoading(); await expiredPickAgain(); return; }
        r = r2; group = null;
      }
      if (!group) group = groupFor(r);
      // TBO V11 order: Search → FareRule + FareUpsell → FareQuote (with the chosen fare's ResultIndex)
      // → SSR → Book / Ticket → GetBookingDetails, all on the same ResultIndex.
      const ruleP = ruleRaw(r.ResultIndex);
      const upP = upsellRaw(r);
      const [rule, up] = await Promise.all([ruleP, upP]);
      if (up.traceExpired || rule.traceExpired) { hideLoading(); return refreshExpiredSearch(); }
      showLoading("Re-pricing this fare…");
      const baseOpt = (up.ok && Array.isArray(up.options)) ? up.options.find((o) => o.isBase) : null;
      const quote = await api("/fare-quote", { resultIndex: r.ResultIndex, previousFare: offered(r), fareFamily: (baseOpt && baseOpt.fareFamilyCode && baseOpt.fareFamily) || r.FareClassification?.Type || "" });
      hideLoading();
      if (quote.traceExpired) return refreshExpiredSearch();
      if (!quote.ok) { $("resultsErr").textContent = quote.error || "Fare quote failed."; return; }
      state.chosen = r;
      state.quote = quote.quote;
      state.flags = quote.flags || {};
      state.fareRules = rule.ok ? rule.fareRule : null;
      prefetchSsr();
      const cols = buildFareColumns(r, group, (up.ok && Array.isArray(up.options)) ? up.options : []);
      state.upsell = { options: cols, available: cols.length > 1, message: up.message || "" };
      state.upsellPick = Math.max(0, cols.findIndex((o) => o.isBase));
      state.pickKey = flightKey(r); state.pickName = resFareName(r); state.pickUpsell = "";
      renderRuleSummary();
      renderUpsell();
      renderQuote();
      await afterFareAccepted();
    } catch (err) {
      hideLoading();
      $("resultsErr").textContent = err.message || "Could not price this fare.";
    }
  }


  /* ---------- domestic return = two separate tickets: choose onward AND return before continuing ---------- */
  function isSplitResults() {
    const L = state.lists || {};
    return !(L.combined && L.combined.length) && !!(L.ob && L.ob.length && L.ib && L.ib.length);
  }
  function legOfResult(r) {
    const ri = String(r && r.ResultIndex || "");
    const L = state.lists || {};
    if ((L.ib || []).some((x) => String(x.ResultIndex) === ri)) return "ib";
    if ((L.ob || []).some((x) => String(x.ResultIndex) === ri)) return "ob";
    return /^IB/i.test(ri) ? "ib" : "ob";
  }
  function splitBar() {
    let bar = document.getElementById("splitReturnBar");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "splitReturnBar";
      bar.setAttribute("role", "region");
      bar.setAttribute("aria-label", "Return trip selection");
      bar.style.cssText = "position:fixed;left:0;right:0;bottom:0;z-index:2147482000;background:#fffdf8;border-top:2px solid #c9a24d;box-shadow:0 -6px 18px rgba(90,20,34,.15);padding:10px 14px calc(10px + env(safe-area-inset-bottom));font:600 13.5px/1.35 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1a1214";
      bar.innerHTML = '<div style="max-width:1100px;margin:0 auto;display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap"><div id="splitReturnText" style="flex:1 1 220px"></div><button type="button" id="splitReturnGo" class="cta" style="border:0;border-radius:9px;padding:11px 18px;background:#5a1422;color:#fff;font-weight:700;cursor:pointer">Continue with both flights</button></div>';
      document.body.appendChild(bar);
      bar.querySelector("#splitReturnGo").addEventListener("click", () => {
        const sp = state.splitPick || {};
        if (!sp.ob || !sp.ib) { const t = document.getElementById("splitReturnText"); if (t) t.textContent = !sp.ob ? "Please choose your onward flight first." : "Please choose your return flight from the Return list."; return; }
        pickSplitReturn(sp.ob.r, sp.ob.g, sp.ib.r);
      });
    }
    return bar;
  }
  function paintSplitBar() {
    const on = isSplitResults() && !$("step-results").hidden;
    const bar = splitBar();
    bar.hidden = !on;
    document.body.style.paddingBottom = on ? (window.matchMedia("(max-width: 1019px)").matches ? "72px" : "96px") : "";
    if (!on) { paintSplitTop({}); paintOneTop(); return; }
    const sp = state.splitPick || {};
    const leg = (x) => { const sg = iterSegs(x.Segments); const a = sg[0] || {}, z = sg[sg.length - 1] || {}; return esc(flightNos(x)) + " " + esc(hhmm(depT(a))) + " " + esc(airportCode(a.Origin)) + "→" + esc(airportCode(z.Destination)); };
    const txt = document.getElementById("splitReturnText");
    txt.innerHTML = "<div>Onward: " + (sp.ob ? "<b>" + leg(sp.ob.r) + "</b> · " + inr(resTotal(sp.ob.r)) : "<i>not chosen yet</i>") + "</div><div>Return: " + (sp.ib ? "<b>" + leg(sp.ib.r) + "</b> · " + inr(resTotal(sp.ib.r)) : "<i>not chosen yet</i>") + "</div>";
    const go = document.getElementById("splitReturnGo");
    go.disabled = !(sp.ob && sp.ib);
    go.style.opacity = go.disabled ? ".55" : "1";
    // After a re-sort the cards are new elements: find the chosen cards again by flight + fare.
    [sp.ob, sp.ib].forEach((x) => {
      if (!x || (x.card && x.card.isConnected)) return;
      const ri = String(x.r.ResultIndex || "");
      const gi = (state.viewGroups || []).findIndex((g) => g.some((f) => String(f.ResultIndex || "") === ri));
      x.card = gi >= 0 ? document.querySelector('#resultList .fcard[data-card="' + gi + '"]') : null;
    });
    document.querySelectorAll("#resultList .fcard.split-chosen").forEach((c) => {
      c.classList.remove("split-chosen"); c.removeAttribute("data-chosen"); c.style.outline = "";
      const pb = c.querySelector("[data-pick]"); if (pb && pb.dataset.label) { pb.textContent = pb.dataset.label; pb.classList.remove("is-chosen"); }
    });
    [["ob", "Onward"], ["ib", "Return"]].forEach(([k, name]) => {
      const x = sp[k]; if (!x || !x.card) return;
      x.card.classList.add("split-chosen"); x.card.setAttribute("data-chosen", name + " selected");
      const pb = x.card.querySelector("[data-pick]");
      if (pb) { if (!pb.dataset.label) pb.dataset.label = pb.textContent; pb.textContent = "✓ Selected"; pb.classList.add("is-chosen"); }
    });
    [sp.ob, sp.ib].forEach((x) => { if (x && x.card) markFareRow(x.card, x.r); });
    sameAirlineOnly(sp);
    paintSplitTop(sp);
    try { if (typeof paintSharePanels === "function") paintSharePanels(); } catch (e) {}
  }
  let altTwoSubmit = false;
  // Cheapest onward + return as two separate tickets (any airline each way).
  function cheapestTwo(L) {
    if (!L || !(L.ob && L.ob.length && L.ib && L.ib.length)) return null;
    const m = (a) => Math.min(...a.map((r) => resTotal(r)).filter((x) => x > 0));
    const t = m(L.ob) + m(L.ib);
    return Number.isFinite(t) ? { total: t } : null;
  }
  // Cheapest one-ticket (Special return) pair: same airline both ways.
  function cheapestOne(L) {
    if (!L) return null;
    if (L.combined && L.combined.length) { const t = Math.min(...L.combined.map((r) => resTotal(r))); return Number.isFinite(t) ? { total: t } : null; }
    const best = {};
    const low = (list, k) => (list || []).forEach((r) => { const a = String(airlineOf(r) || "").toUpperCase(), v = resTotal(r); best[a] = best[a] || {}; if (!(best[a][k] <= v)) best[a][k] = v; });
    low(L.ob, "ob"); low(L.ib, "ib");
    const t = Math.min(...Object.values(best).filter((b) => b.ob && b.ib).map((b) => b.ob + b.ib));
    return Number.isFinite(t) ? { total: t } : null;
  }
  // The choice between one ticket and two cheaper tickets, above the results.
  function paintAltReturn() {
    const list = $("resultList");
    let box = document.getElementById("altReturn");
    const s = state.search || {};
    const showTwo = !!state.altTwo && Number(s.journeyType) === 5;
    const showOne = !!state.altOne && Number(s.journeyType) === 2;
    if (!showTwo && !showOne) { if (box) box.hidden = true; return; }
    if (!box) {
      box = document.createElement("section");
      box.id = "altReturn"; box.className = "alt-return";
      box.addEventListener("click", (e) => {
        const b = e.target.closest("[data-altgo]"); if (!b) return;
        altTwoSubmit = b.dataset.altgo === "two";
        $("searchForm").requestSubmit();
      });
    }
    if (box.nextElementSibling !== list) list.insertAdjacentElement("beforebegin", box);
    box.hidden = false;
    box.innerHTML = showTwo
      ? `<div><b>Save ${inr(state.altTwo.save)} with two separate tickets</b><small>One ticket for both flights from ${inr(state.altTwo.one)} · two tickets (onward and return booked separately, any airline) from ${inr(state.altTwo.total)}</small></div><button type="button" class="cta" data-altgo="two">See two-ticket fares</button>`
      : `<div><b>Showing two separate tickets</b><small>Onward and return get their own PNR. A change or cancellation on one does not change the other.</small></div><button type="button" class="st-change" data-altgo="one">Back to one-ticket fares</button>`;
  }
  // Special return: one fare for both flights, so both must be on the same airline. Once a flight is chosen,
  // the other list shows only that airline's flights.
  function sameAirlineOnly(sp) {
    const special = Number((state.search || {}).journeyType) === 5;
    const code = (x) => String(x && (airlineOf(x.r) || "") || "").toUpperCase();
    const want = { ob: special && sp.ib ? code(sp.ib) : "", ib: special && sp.ob ? code(sp.ob) : "" };
    document.querySelectorAll("#resultList .fcard[data-card]").forEach((c) => {
      const g = (state.viewGroups || [])[Number(c.dataset.card)]; if (!g) return;
      const leg = legOfResult(g[0]); const w = want[leg];
      c.hidden = !!(w && String(airlineOf(g[0]) || "").toUpperCase() !== w);
    });
    document.querySelectorAll("#resultList .leg-head").forEach((h, i) => {
      let n = h.nextElementSibling && h.nextElementSibling.classList.contains("sa-note") ? h.nextElementSibling : null;
      const w = want[i === 0 ? "ob" : "ib"];
      if (!w) { if (n) n.remove(); return; }
      if (!n) { n = document.createElement("p"); n.className = "sa-note"; h.insertAdjacentElement("afterend", n); }
      n.textContent = "Showing " + w + " flights only: a one-ticket return needs the same airline both ways. Change the other flight to see other airlines.";
    });
  }
  // Tick the fare row of result r on a card (used again after a re-sort makes new cards).
  function markFareRow(card, r) {
    const gi = Number(card.dataset.card), g = (state.viewGroups || [])[gi] || [];
    const k = g.findIndex((f) => String(f.ResultIndex) === String(r.ResultIndex));
    if (k < 0) return;
    state.selIdx[gi] = k;
    card.querySelectorAll(".frow").forEach((x, n) => { x.classList.toggle("on", n === k); const i = x.querySelector("input"); if (i) i.checked = n === k; });
    const fr = card.querySelector(".frows"); if (fr) fr.classList.remove("need-choice", "nudge");
    const pb = card.querySelector(".price-amt b"); if (pb) pb.textContent = inr(resTotal(g[k]));
  }
  /* One way (and one-ticket return): the fare tapped shows as "Your flight" at the top of the results,
     with Change and Continue, and the card itself is marked as selected. */
  function paintOneTop() {
    const list = $("resultList");
    let top = document.getElementById("oneTop");
    const x = state.onePick;
    document.querySelectorAll("#resultList .fcard.one-chosen").forEach((c) => {
      c.classList.remove("one-chosen", "split-chosen"); c.removeAttribute("data-chosen");
      const pb = c.querySelector("[data-pick]"); if (pb && pb.dataset.label) { pb.textContent = pb.dataset.label; pb.classList.remove("is-chosen"); }
    });
    const on = !!x && !isSplitResults() && !$("step-results").hidden;
    let card = null;
    if (on) {
      const ri = String(x.r.ResultIndex || "");
      const gi = (state.viewGroups || []).findIndex((g) => g.some((f) => String(f.ResultIndex || "") === ri));
      card = gi >= 0 ? document.querySelector('#resultList .fcard[data-card="' + gi + '"]') : null;
    }
    if (!on || !card) { if (top) top.hidden = true; return; }
    markFareRow(card, x.r);
    card.classList.add("one-chosen", "split-chosen"); card.setAttribute("data-chosen", "Selected");
    const pb = card.querySelector("[data-pick]");
    if (pb) { if (!pb.dataset.label) pb.dataset.label = pb.textContent; pb.textContent = "✓ Selected · Continue"; pb.classList.add("is-chosen"); }
    if (!top) {
      top = document.createElement("section");
      top.id = "oneTop"; top.className = "split-top one-top";
      top.setAttribute("aria-label", "Your selected flight");
      top.setAttribute("aria-live", "polite");
      top.addEventListener("click", (e) => {
        const y = state.onePick; if (!y) return;
        if (e.target.closest("[data-onechange]")) {
          const ri = String(y.r.ResultIndex || "");
          const gi = (state.viewGroups || []).findIndex((g) => g.some((f) => String(f.ResultIndex || "") === ri));
          const c = gi >= 0 ? document.querySelector('#resultList .fcard[data-card="' + gi + '"]') : null;
          const first = document.querySelector("#resultList .fcard");
          const h = c || first;
          if (h) { const t = h.getBoundingClientRect().top + scrollY - (top.getBoundingClientRect().height + 90); scrollTo({ top: Math.max(0, t), behavior: "smooth" }); }
          return;
        }
        if (e.target.closest("[data-onecontinue]")) pickFlight(y.r, y.g);
      });
    }
    if (top.nextElementSibling !== list) list.insertAdjacentElement("beforebegin", top);
    top.hidden = false;
    const r = x.r, sg = iterSegs(r.Segments), a = sg[0] || {}, z = sg[sg.length - 1] || {};
    const code = (a.Airline && a.Airline.AirlineCode) || airlineOf(r) || "";
    top.innerHTML = `<div class="st-head"><span>Your flight</span><small>Fare selected</small></div>` +
      `<div class="st-slots one"><div class="st-slot is-set"><span class="st-k">✓ Selected</span>` +
      `<div class="st-main">${alogo(code, "sm")}<div class="st-txt"><b>${esc(hhmm(depT(a)))} ${esc(airportCode(a.Origin))} → ${esc(hhmm(arrT(z)))} ${esc(airportCode(z.Destination))}</b><small>${esc(flightNos(r))} · ${esc(resFareName(r) || "Fare")}</small></div></div>` +
      `<button type="button" class="st-change" data-onechange>Change</button></div></div>` +
      `<div class="st-go"><span>Total <b>${inr(resTotal(r))}</b></span><button type="button" class="cta" data-onecontinue>Continue with this fare</button></div>`;
  }
  /* Return trip: a "Your trip" panel at the top of the results shows what is chosen for each way,
     with Change to pick again and Continue once both are chosen. */
  function paintSplitTop(sp) {
    const list = $("resultList");
    let top = document.getElementById("splitTop");
    const on = isSplitResults() && !$("step-results").hidden;
    if (!on) { if (top) top.hidden = true; return; }
    if (!top) {
      top = document.createElement("section");
      top.id = "splitTop"; top.className = "split-top";
      top.setAttribute("aria-label", "Your return trip");
      list.insertAdjacentElement("beforebegin", top);
      top.addEventListener("click", (e) => {
        const ch = e.target.closest("[data-splitgo]");
        if (ch) {
          const heads = document.querySelectorAll("#resultList .leg-head");
          const h = heads[ch.dataset.splitgo === "ib" ? 1 : 0];
          if (h) { const y = h.getBoundingClientRect().top + scrollY - (top.getBoundingClientRect().height + 90); scrollTo({ top: Math.max(0, y), behavior: "smooth" }); }
          return;
        }
        if (e.target.closest("[data-splitcontinue]")) { const go = document.getElementById("splitReturnGo"); if (go) go.click(); }
      });
    }
    top.hidden = false;
    const slot = (k, name) => {
      const x = sp[k];
      if (!x) return `<div class="st-slot is-empty" data-leg="${k}"><span class="st-k">${name}</span><button type="button" class="st-pick" data-splitgo="${k}">Choose your ${name.toLowerCase()} flight ↓</button></div>`;
      const sg = iterSegs(x.r.Segments), a = sg[0] || {}, z = sg[sg.length - 1] || {};
      const code = (a.Airline && a.Airline.AirlineCode) || "";
      return `<div class="st-slot is-set" data-leg="${k}"><span class="st-k">✓ ${name}</span>` +
        `<div class="st-main">${alogo(code, "sm")}<div class="st-txt"><b>${esc(hhmm(depT(a)))} ${esc(airportCode(a.Origin))} → ${esc(hhmm(arrT(z)))} ${esc(airportCode(z.Destination))}</b><small>${esc(flightNos(x.r))} · ${esc(resFareName(x.r) || "Fare")} · ${inr(resTotal(x.r))}</small></div></div>` +
        `<button type="button" class="st-change" data-splitgo="${k}">Change</button></div>`;
    };
    const both = !!(sp.ob && sp.ib);
    const total = both ? inr(Number(resTotal(sp.ob.r) || 0) + Number(resTotal(sp.ib.r) || 0)) : "";
    top.innerHTML = `<div class="st-head"><span>Your return trip</span><small>${both ? "Both flights chosen" : sp.ob || sp.ib ? "1 of 2 chosen" : "Choose one flight each way"}</small></div>` +
      `<div class="st-slots">${slot("ob", "Onward")}${slot("ib", "Return")}</div>` +
      (both ? `<div class="st-go"><span>Total <b>${total}</b></span><button type="button" class="cta" data-splitcontinue>Continue with both flights</button></div>` : "");
  }
  function chooseSplitLeg(r, g, card) {
    state.splitPick = state.splitPick || {};
    const leg = legOfResult(r);
    const prev = state.splitPick[leg];
    if (prev && prev.card) prev.card.style.outline = "";
    state.splitPick[leg] = { r, g, card };
    paintSplitBar();
    const sp = state.splitPick;
    if (sp.ob && !sp.ib) {
      const heads = document.querySelectorAll("#resultList .leg-head");
      if (heads[1]) heads[1].scrollIntoView({ behavior: "smooth", block: "start" });
      sarathiSay("Onward flight chosen. Now choose your return flight from the Return list below.");
    } else if (!sp.ob && sp.ib) {
      sarathiSay("Return flight chosen. Now choose your onward flight from the Onward list.");
    } else if (sp.ob && sp.ib) {
      sarathiSay("Both flights chosen. Press Continue with both flights.");
    }
  }
  async function pickSplitReturn(ob, obGroup, ib) {
    showLoading("Checking fares for both flights…");
    $("resultsErr").textContent = "";
    try {
      if (state.searchAt && Date.now() - state.searchAt > KEEP_MS) {
        await silentSearch();
        const o2 = findInResults(flightKey(ob), resFareName(ob), state.lists && state.lists.ob);
        const i2 = findInResults(flightKey(ib), resFareName(ib), state.lists && state.lists.ib);
        if (!o2 || !i2) { hideLoading(); await expiredPickAgain(); return; }
        ob = o2; ib = i2; obGroup = null; state.splitPick = {};
      }
      if (!obGroup) obGroup = groupFor(ob);
      const ruleP = ruleRaw(ob.ResultIndex);
      const upP = upsellRaw(ob);
      const retRuleP = ruleRaw(ib.ResultIndex);
      const [rule, up] = await Promise.all([ruleP, upP]);
      if (up.traceExpired || rule.traceExpired) { hideLoading(); return refreshExpiredSearch(); }
      showLoading("Re-pricing both fares…");
      const baseOpt = (up.ok && Array.isArray(up.options)) ? up.options.find((o) => o.isBase) : null;
      const quote = await api("/fare-quote", { resultIndex: ob.ResultIndex, returnResultIndex: ib.ResultIndex, previousFare: offered(ob), fareFamily: (baseOpt && baseOpt.fareFamilyCode && baseOpt.fareFamily) || ob.FareClassification?.Type || "" });
      const retRule = await retRuleP;
      hideLoading();
      if (quote.traceExpired) return refreshExpiredSearch();
      if (!quote.ok) { $("resultsErr").textContent = quote.error || "Fare quote failed."; showStep("results"); return; }
      state.chosen = ob;
      state.quote = quote.quote;
      state.returnChosen = ib;
      state.returnQuote = quote.returnQuote || null;
      state.returnFareRules = retRule && retRule.ok ? retRule.fareRule : null;
      state.flags = quote.flags || {};
      state.fareRules = rule.ok ? rule.fareRule : null;
      prefetchSsr();
      const cols = buildFareColumns(ob, obGroup, (up.ok && Array.isArray(up.options)) ? up.options : []);
      state.upsell = { options: cols, available: cols.length > 1, message: up.message || "" };
      state.upsellPick = Math.max(0, cols.findIndex((o) => o.isBase));
      state.pickKey = flightKey(ob); state.pickName = resFareName(ob); state.pickUpsell = "";
      state.retPickKey = flightKey(ib); state.retPickName = resFareName(ib);
      renderRuleSummary();
      renderUpsell();
      renderQuote();
      await afterFareAccepted();
    } catch (err) {
      hideLoading();
      $("resultsErr").textContent = err.message || "Could not price these fares.";
    }
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  }
  function titleCase(s) {
    return String(s || "").toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase());
  }

  // Fare comparison: one column per fare type the airline returns, with benefits underneath (only what the airline returns).
  function fareBenefits(o) {
    const key = (s) => String((s && s.text) || "").split(/[|\-]/)[0].trim();
    const svc = (re) => svcNorm((o.services || []).find((s) => re.test(key(s))));
    const say = (s, yes, fee, no) => (!s ? null : s.included ? yes : s.chargeable ? fee : no);
    const refund = svc(/refund|cancel/i);
    const src = (state.results || []).find((r) => String(r.ResultIndex) === String(o.resultIndex)) || (o.fromSearch || o.isBase ? state.chosen : null) || {};
    // Same seat/meal wording as More fares and Fare rules: TBO's benefits first, then the airline's published fare-family benefits.
    const base = src.Segments ? src : (state.chosen || state.quote || {});
    const perkFare = { Segments: base.Segments, AirlineCode: airlineOf(base), IsLCC: base.IsLCC, FareClassification: { Type: o.fareFamily || resFareName(base) },
      AirlineRemark: src.Segments ? src.AirlineRemark : "", IsFreeMealAvailable: src.Segments ? src.IsFreeMealAvailable : undefined };
    // This fare's own airline rule (fees, "Other Inclusion"), when it has loaded.
    const rules = (state.colRules || {})[String(o.resultIndex || "")] || null;
    const feeFare = src.Segments ? src : base;
    const has = (t) => !!(rules && rules.some && rules.some((r) => r.t === t));
    return {
      cabin: o.cabinBaggage || "Not supplied by airline",
      check: o.baggage || "Not supplied by airline",
      meal: fmMealText(perkFare, o.services || [], rules),
      seat: fmSeatText(perkFare, o.services || [], rules),
      change: has(1) ? fmChangeText(feeFare, rules, o.services || []) : say(svc(/rebook|change|reschedul/i), "Free", "Charges apply", "Not allowed"),
      refund: has(0) ? fmCancelText(feeFare, rules) : refund ? say(refund, "Refundable", "Charges apply", "Non-refundable") : refundLabel(o.isRefundable),
    };
  }
  function fareName(o) {
    const n = String(o.fareFamily || "").trim();
    if (!n || /^(publish|published|regular|retail|fare)$/i.test(n)) return "Your fare";
    return titleCase(n.replace(/[._]+/g, " "));
  }
  function renderUpsell() {
    const box = $("upsellBox");
    if (!box) return; // compare-fares carousel removed from the fare review page
    const u = state.upsell || { options: [] };
    const qr = state.quote || state.chosen || {};
    box.hidden = false;
    $("upsellErr").textContent = "";
    const list = $("upsellList");
    list.className = "upsell-list fc-list";
    let opts = u.available && u.options.length >= 1 ? u.options : null;
    const single = !opts;
    if (single) {
      const sg = iterSegs(qr.Segments || [])[0] || {};
      const base = (u.options || []).find((x) => x.isBase) || (u.options || [])[0] || {};
      opts = [Object.assign({}, base, { fareFamily: (state.flags && state.flags.fareFamily) || base.fareFamily || "", baggage: base.baggage || sg.Baggage || "", cabinBaggage: base.cabinBaggage || sg.CabinBaggage || "", isRefundable: refundOf(qr), services: base.services || [] })];
    }
    const pick = single ? 0 : state.upsellPick;
    $("upsellLead").textContent = single ? "" : "Swipe to compare. Prices include all taxes and fees for all passengers.";
    const ben = opts.map(fareBenefits);
    const rows = [["cabin", "🎒", "Cabin bag"], ["check", "🧳", "Check-in bag"], ["meal", "🍽", "Meal"], ["seat", "💺", "Seat"], ["change", "🔁", "Change fee"], ["refund", "↩", "Cancellation"]]
      .filter(([k]) => k === "cabin" || k === "check" || k === "refund" || ben.some((b) => b[k]));
    list.innerHTML = opts.map((o, i) => {
      const on = i === pick;
      const price = on ? shownTotal(qr, offered(qr)) : shownTotal(qr, o.customerFare != null ? o.customerFare : o.offeredFare);
      const li = rows.map(([k, ic, label]) => {
        const v = ben[i][k] || "Check airline rules";
        const bad = /^(not included|not allowed|non-refundable)$/i.test(v);
        return `<li class="${bad ? "no" : ""}"><i>${ic}</i><span>${label}<b>${esc(v)}</b></span></li>`;
      }).join("");
      return `<button type="button" class="fc-col ${on ? "on" : ""}" role="radio" aria-checked="${on}" data-up="${i}">
        <span class="fc-name">${esc(fareName(o))}</span>
        <span class="fc-price">${inr(price)}</span>
        <span class="fc-tag">${on ? "Selected" : "Select"}</span>
        <ul>${li}</ul>
      </button>`;
    }).join("");
    loadColRules(opts);
  }
  // Fetch each fare option's own airline rule once (cached), then redraw the cards with its fees and inclusions.
  function loadColRules(opts) {
    state.colRules = state.colRules || {};
    const need = opts.map((o) => String(o.resultIndex || "")).filter((ri) => ri && !(ri in state.colRules) && (state.results || []).some((r) => String(r.ResultIndex) === ri));
    if (!need.length) return;
    need.forEach((ri) => { state.colRules[ri] = null; });
    const bag = state.colRules;
    Promise.all(need.map((ri) => fmRulesFor({ ResultIndex: ri }).then((got) => { if (got && !got.miss) bag[ri] = got; else delete bag[ri]; }).catch(() => { delete bag[ri]; })))
      .then(() => { if (bag === state.colRules && need.some((ri) => bag[ri]) && $("upsellList")) renderUpsell(); });
  }

  async function chooseUpsell(i) {
    let u = state.upsell || { options: [] };
    let o = u.options[i];
    if (!o || i === state.upsellPick) return;
    if (state.searchAt && Date.now() - state.searchAt > KEEP_MS) {
      const want = o;
      showLoading("Checking fare options for this flight…");
      const ok = await keepAlive();
      hideLoading();
      if (!ok) return;
      u = state.upsell || { options: [] };
      const matches = u.options.map((x,k) => x.fareFamily === want.fareFamily && !!x.fromUpsell === !!want.fromUpsell ? k : -1).filter(k => k >= 0);
      i = matches.length === 1 ? matches[0] : -1;
      if (i < 0) { await expiredPickAgain(); return; }
      o = u.options[i];
      if (i === state.upsellPick) return;
    }
    showLoading(`Re-pricing ${titleCase(o.fareFamily)}…`);
    try {
      const quote = await api("/fare-quote", Object.assign({ resultIndex: o.resultIndex, previousFare: o.customerFare != null ? o.customerFare : o.offeredFare, fareFamily: o.fareFamily, upsell: !!o.fromUpsell }, state.returnQuote && state.returnChosen ? { returnResultIndex: state.returnQuote.ResultIndex || state.returnChosen.ResultIndex } : {}));
      hideLoading();
      if (quote.traceExpired) return refreshExpiredSearch();
      if (!quote.ok) { $("upsellErr").textContent = quote.error || "Could not price this fare option. Your earlier fare is kept."; return; }
      state.upsellPick = i;
      state.quote = quote.quote;
      if (quote.returnQuote) state.returnQuote = quote.returnQuote;
      state.flags = quote.flags || {};
      state.ssrPicks = { meals: [], bags: [], seats: [] };
      if (o.fromUpsell) state.pickUpsell = o.fareFamily; else { state.pickName = o.fareFamily; state.pickUpsell = ""; }
      state.fareRules = null; state.ssrLoaded = false; state.ssrSel = []; state.extras = 0;
      prefetchSsr();
      renderUpsell();
      renderQuote();
      updateCart(); queueSave();
      renderRuleSummary();
      sarathiSay(o.isBase ? "Back to the fare you first chose." : `${titleCase(o.fareFamily)} is now selected. I have re-priced it with the airline.`);
    } catch (err) {
      hideLoading();
      $("upsellErr").textContent = err.message || "Could not price this fare option.";
    }
  }

  function formatRules(fr) {
    if (!fr) return "";
    const raw = [];
    const walk = (n) => {
      if (!n) return;
      if (typeof n === "string") { if (n.includes("<")) raw.push(n); return; }
      if (Array.isArray(n)) return n.forEach(walk);
      if (typeof n === "object") {
        if (n.FareRuleDetail) raw.push(String(n.FareRuleDetail));
        Object.values(n).forEach((v) => { if (typeof v !== "string") walk(v); });
      }
    };
    walk(fr);
    const norm = (t) => String(t || "").replace(/\s+/g, " ").trim().toLowerCase();
    const seen = new Set();
    const out = [];
    const keep = (node, text) => {
      const k = norm(text);
      if (!k || seen.has(k)) return;
      seen.add(k);
      out.push(node);
    };
    raw.forEach((html) => {
      const doc = new DOMParser().parseFromString("<body>" + html + "</body>", "text/html");
      doc.querySelectorAll("script,style,img,link,iframe").forEach((e) => e.remove());
      doc.body.querySelectorAll("*").forEach((e) => {
        const keepAttr = ["colspan", "rowspan"];
        Array.from(e.attributes).forEach((a) => { if (!keepAttr.includes(a.name)) e.removeAttribute(a.name); });
      });
      doc.body.querySelectorAll("h1,h2,h3,h4,h5,h6").forEach((h) => {
        const p = doc.createElement("p"); const b = doc.createElement("strong"); b.textContent = h.textContent; p.appendChild(b); h.replaceWith(p);
      });
      // the airline lists the same amounts in many currencies: keep rupees only (when rupees are there)
      doc.body.querySelectorAll("table").forEach((t) => {
        const rows = Array.from(t.querySelectorAll("tr"));
        const code = (tr) => { const c = tr.querySelector("td,th"); const x = c ? c.textContent.trim() : ""; return /^[A-Z]{3}$/.test(x) ? x : ""; };
        if (rows.some((tr) => code(tr) === "INR")) rows.forEach((tr) => { const c = code(tr); if (c && c !== "INR") tr.remove(); });
      });
      let run = [];
      const flush = () => {
        const text = run.map((n) => n.textContent).join(" ");
        if (norm(text)) {
          const p = doc.createElement("p");
          run.forEach((n) => { if (n.nodeName !== "BR") p.appendChild(n.cloneNode(true)); else p.appendChild(doc.createTextNode(" ")); });
          keep(p, text);
        }
        run = [];
      };
      Array.from(doc.body.childNodes).forEach((n) => {
        if (n.nodeName === "TABLE") { flush(); keep(n, n.textContent); }
        else if (n.nodeName === "P" || n.nodeName === "DIV") { flush(); keep(n, n.textContent); }
        else if (n.nodeName === "BR") { if (run.length && norm(run.map((x) => x.textContent).join(""))) flush(); run = []; }
        else run.push(n);
      });
      flush();
    });
    return out.map((n) => n.outerHTML).join("");
  }

  function showPaxPriceAlert() {
    const box = $("paxPriceAlert");
    const src = $("priceAlert");
    if (!box) return;
    const msg = src && !src.hidden ? src.textContent.trim() : "";
    box.hidden = !msg;
    box.textContent = msg;
  }
  async function afterFareAccepted() {
    showPaxPriceAlert();
    if (isGroup()) {
      state.ssr = null; state.ssrModel = null; state.ssrSel = []; state.extras = 0;
      renderPaxForm(); renderGroupDeskBox(); showStep("pax");
      sarathiSay("For a group, seats, meals and bags are added after booking, because each linked booking gets its own seat map.");
      return;
    }
    state.ssr = null; state.ssrModel = null; state.ssrSel = []; state.extras = 0; state.ssrLoaded = false;
    renderPaxForm(); renderGroupDeskBox(); showStep("pax");
  }

  // Bags, meals and seats are asked for right after the fare is re-priced (TBO order: FareQuote → SSR),
  // while the customer types passenger details, so Extras opens without a wait. Only for the fare now chosen.
  function ssrKey() { return String(state.quote?.ResultIndex || state.chosen?.ResultIndex || ""); }
  function prefetchSsr() {
    if (isGroup() || !ssrKey()) { state.ssrPrefetch = null; return; }
    const key = ssrKey();
    state.ssrPrefetch = { key, promise: api("/ssr", { resultIndex: key }).catch(() => ({ ok: false })) };
  }
  // Extras come after passenger details: load the airline's extras once, then show them.
  async function openExtras() {
    if (isGroup()) { renderReview(); showStep("review"); return; }
    if (!state.ssrLoaded) {
      showLoading("Checking bags, meals and seats…");
      try {
        const pre = state.ssrPrefetch && state.ssrPrefetch.key === ssrKey() ? await state.ssrPrefetch.promise : null;
        const ssr = pre && pre.ok ? pre : await api("/ssr", { resultIndex: ssrKey() });
        state.ssr = ssr.ok ? ssr.ssr : null;
      } catch (err) { state.ssr = null; }
      hideLoading();
      state.ssrLoaded = true;
      renderSsr();
    }
    $("skipExtrasBtn").hidden = !!(state.flags?.seatMandatory || state.flags?.mealMandatory);
    showStep("ssr");
  }


  const GATEWAYS = {
    razorpay: { name: "Razorpay", note: "Cards, UPI, netbanking and wallets", available: true },
  }; // CCAvenue / PayU: add here with available:true once their live keys are connected
  function serviceText() {
    const s = state.search || {};
    return routeLabel(s) + (s.ret ? " (return)" : "") + (Array.isArray(s.legs) && s.legs.length ? " (multi-city)" : "") + " · " + (isGroup() ? groupTotal() + " passengers" : paxSummary(s));
  }
  function payPayload() { return { passengers: attachSsrToPax(readPaxForm()) }; }
  async function renderPay() {
    if (!state.termsAccepted) { $("reviewErr").textContent = "Please agree to the Terms & Conditions."; return; }
    const panel = $("payPanel");
    $("payErr").textContent = "";
    if ($("payCare")) $("payCare").innerHTML = "";
    $("payBookBtn").hidden = true;
    state.gateway = "razorpay";
    state.payMethod = "razorpay";
    state.payQuote = null;
    state.deskQuote = null;
    panel.innerHTML = '<p class="lead">Confirming the latest fare with the airline…</p>';
    showLoading(isGroup() ? "Checking seats and fares for your whole group…" : "Confirming your fare…", "pay");
    const desk = (window.SVDesk && window.SVDesk.ready) ? await window.SVDesk.ready : { active: false, token: "" };
    if (desk && desk.active && desk.token) {
      let dq;
      try { dq = await api("/admin-desk/quote", Object.assign(payPayload(), { adminToken: desk.token })); } catch (err) { dq = { ok: false, error: err.message }; }
      hideLoading();
      if (!dq.ok) { panel.innerHTML = ""; $("payErr").textContent = dq.error === "admin_login_required" ? "Your Admin Wallet session has expired. Please sign in again at /admin-desk/." : (dq.error || "We could not confirm the fare. Please go back and try again."); return; }
      const b = dq.breakdown;
      state.deskQuote = dq;
      state.payQuote = b;
      const ch = { total: b.websiteFare, display: b.display, fare: b.airFare, extras: b.extras };
      panel.innerHTML = '<div class="pay-step">' +
        (b.timeChanged ? '<p class="form-err">The airline has changed the flight timings. Please check them before booking.</p>' : "") +
        chargesHtml(ch, { service: serviceText(), payPage: true, convenienceFee: b.convenienceFee }) +
        '<p class="pay-secure" role="note" style="border-color:#c9a24d;background:#fff8eb;color:#5a1422"><strong>Admin Wallet Mode (No Razorpay):</strong> Customer invoice &amp; e-ticket total is <strong>' + inr(b.payableTotal) + '</strong>. Supplier deduction from TBO wallet: <strong>' + inr(dq.wallet_charge) + '</strong>.</p>' +
        '<div class="admin-pay-opts">' +
          '<label><input type="checkbox" id="adminPayOptFare" /> Include fare in customer email</label>' +
          '<label><input type="checkbox" id="adminPayOptDgr" checked /> Include DG / DGR rules (default ON)</label>' +
        '</div>' +
        '<button type="button" class="pay-btn cta" id="rzpPayBtn">Book from TBO Wallet (No Razorpay) · ' + inr(b.payableTotal) + '</button>' +
        (holdAllowed() && !state.returnQuote
          ? '<button type="button" class="ghost hold-btn admin-hold-btn" id="holdBtn">Hold Booking (No Wallet Deduction Yet)</button>'
          : '<p class="admin-hold-note" id="adminHoldNote">Hold booking: <b>Instant ticket only (LCC / non-holdable fare)</b> — this airline does not allow TBO hold.</p>') +
        '<p class="pay-status" id="payStatus" role="status"></p>' +
        '</div><div id="payCare"></div>';
      $("rzpPayBtn").addEventListener("click", startAdminWalletFlightBook);
      if ($("holdBtn")) $("holdBtn").addEventListener("click", holdFare);
      return;
    }
    let q;
    try { q = await api("/pay/quote", payPayload()); } catch (err) { q = { ok: false, error: err.message }; }
    hideLoading();
    if (!q.ok) { panel.innerHTML = ""; $("payErr").textContent = q.error || "We could not confirm the fare. Please go back and try again."; return; }
    const b = q.breakdown;
    state.payQuote = b;
    const ch = { total: b.total, display: b.display, fare: b.airFare, extras: b.extras };
    panel.innerHTML = '<div class="pay-step">' +
      (b.timeChanged ? '<p class="form-err">The airline has changed the flight timings. Please check them before paying.</p>' : "") +
      chargesHtml(ch, { service: serviceText(), payPage: true, convenienceFee: b.convenienceFee }) +
      '<fieldset class="gw-pick"><legend>Pay with</legend>' +
      Object.keys(GATEWAYS).map((k) => '<label class="gw' + (k === "razorpay" ? " on" : "") + (GATEWAYS[k].available ? "" : " off") + '"><input type="radio" name="gw" value="' + k + '"' + (k === "razorpay" ? " checked" : "") + (GATEWAYS[k].available ? "" : " disabled") + '/><strong>' + GATEWAYS[k].name + '</strong><small>' + GATEWAYS[k].note + '</small></label>').join("") +
      '</fieldset>' +
      '<p class="pay-secure" role="note"><svg class="lock" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg><span>Payments are processed securely by our PCI DSS compliant payment partner. We do not store your card details.</span></p>' +
      '<button type="button" class="pay-btn cta" id="rzpPayBtn">Pay ' + inr(b.total + Number(b.convenienceFee || 0)) + '</button>' +
      '<p class="pay-status" id="payStatus" role="status"></p>' +
      '</div><div id="payCare"></div>';
    $("rzpPayBtn").addEventListener("click", startLivePay);
    setupQrOption(b);
    setupHoldButton();
  }
  // "Hold this fare": only for full-service airlines (TBO IsLCC = false), never for LCC fares, never for large groups.
  function holdAllowed() {
    const lcc = !!(state.flags && state.flags.isLcc) || !!((state.quote || state.chosen || {}).IsLCC);
    return !lcc && !isGroup() && !(state.hold && state.hold.status === "held");
  }
  function setupHoldButton() {
    const pay = $("rzpPayBtn");
    if (!pay || $("holdBtn") || !holdAllowed()) return;
    const b = document.createElement("button");
    b.type = "button"; b.id = "holdBtn"; b.className = "ghost hold-btn"; b.textContent = "Hold this fare";
    pay.insertAdjacentElement("afterend", b);
    b.addEventListener("click", holdFare);
  }
  async function holdFare() {
    if (!state.termsAccepted) { $("payErr").textContent = "Please review and agree to the Terms & Conditions first."; return; }
    $("payErr").textContent = "";
    const btn = $("holdBtn");
    if (btn) btn.disabled = true;
    showLoading("Holding your fare…", "pay");
    try {
      const res = await api("/hold", payPayload());
      hideLoading();
      if (!res.ok) { $("payErr").textContent = res.error || "We could not hold this fare right now. Please try again or pay to book."; return; }
      state.hold = { status: "held", pnr: res.pnr, deadline: res.deadline };
      renderHoldConfirm(res);
    } catch (err) {
      hideLoading();
      $("payErr").textContent = err.message || "We could not hold this fare right now.";
    } finally { if (btn) btn.disabled = false; }
  }
  function renderHoldConfirm(h) {
    const panel = $("payPanel");
    stopQrPoll();
    panel.innerHTML = '<div class="hold-card"><p class="eyebrow">Fare held</p><h3>Your fare is on hold</h3>' +
      '<p class="hold-pnr">Booking reference (PNR): <b>' + esc(h.pnr || "—") + '</b></p>' +
      '<p class="hold-deadline">' + (h.deadline ? "Pay before <b>" + esc(h.deadline) + "</b>" : "Please pay before the airline's time limit.") + '</p>' +
      '<p class="lead">Nothing has been charged. Your ticket is issued only after payment. If payment is not received before the time limit, the hold ends and the fare may no longer be available.</p>' +
      '<button type="button" class="cta" id="holdPayNow">Pay now</button></div>';
    $("holdPayNow").addEventListener("click", () => { renderPay(); });
  }
  // UPI QR (lower fee): shown only when the server says the QR feature is available.
  function setupQrOption(b) {
    if (!b || !b.upiQrAvailable) return;
    const fs = document.querySelector("#payPanel .gw-pick");
    if (!fs || fs.querySelector('[value="upi_qr"]')) return;
    const lab = document.createElement("label");
    lab.className = "gw";
    lab.innerHTML = '<input type="radio" name="gw" value="upi_qr" /><strong>UPI QR (lower fee)</strong><small>Scan with any UPI app</small>';
    fs.appendChild(lab);
    fs.addEventListener("change", (e) => {
      if (!e.target || e.target.name !== "gw") return;
      state.payMethod = e.target.value;
      fs.querySelectorAll(".gw").forEach((l) => l.classList.toggle("on", l.contains(e.target)));
      const fee = state.payMethod === "upi_qr" ? Number(b.upiQrFee || 0) : Number(b.convenienceFee || 0);
      const conv = document.querySelector("#payPanel .pay-row.conv span:last-child");
      const tot = document.querySelector("#payPanel .pay-total strong");
      if (conv) conv.textContent = inr(fee);
      if (tot) tot.textContent = inr(Number(b.total) + fee);
      const btn = $("rzpPayBtn");
      if (btn) btn.textContent = (state.payMethod === "upi_qr" ? "Show UPI QR · " : "Pay ") + inr(Number(b.total) + fee);
    });
  }
  function stopQrPoll() { if (state.qrTimer) { clearInterval(state.qrTimer); state.qrTimer = null; } state.qrPending = false; }
  async function startQrPay() {
    const btn = $("rzpPayBtn");
    if (btn) btn.disabled = true;
    state.payBusy = true;
    stopQrPoll();
    try {
      showLoading("Preparing your UPI QR…", "pay");
      const q = await api("/pay/order", Object.assign(payPayload(), { gateway: "upi_qr", expectedTotal: state.payQuote && state.payQuote.total }));
      hideLoading();
      if (q.balanceBlocked) { $("payErr").textContent = q.error; return; }
      if (q.priceChanged) { $("payErr").textContent = q.error; await renderPay(); return; }
      if (!q.ok) { state.payMethod = "razorpay"; await renderPay(); $("payErr").textContent = q.error || "The UPI QR could not be created. Please pay with Razorpay."; return; }
      const panel = $("payPanel");
      const box = document.createElement("div");
      box.className = "qr-box";
      box.id = "qrBox";
      box.innerHTML = '<p class="eyebrow">Scan and pay with any UPI app</p><img alt="UPI QR code" src="' + esc(q.image_url || "") + '" /><p class="qr-amt"><b>' + inr(Number(q.amount || 0) / 100) + '</b></p><p class="qr-wait" id="qrWait">Waiting for your payment…</p><p class="qr-note">This QR is valid for 15 minutes. Please keep this page open.</p>';
      panel.appendChild(box);
      const started = Date.now();
      let checking = false, done = false;
      state.qrPending = true; // keep Pay disabled while this QR can still be paid
      state.qrTimer = setInterval(async () => {
        if (done || checking) return;
        if (Date.now() - started > 16 * 60000) {
          checking = true;
          let last = null;
          try { last = await api("/pay/qr-status", { qr_id: q.qr_id }); } catch (_) {}
          if (last && last.paid && last.verified) { done = true; stopQrPoll(); state.qrPending = false; state.payment = { verified: true, amount: last.amount }; await placeBooking(false, false); return; }
          done = true; stopQrPoll(); state.qrPending = false;
          const w = $("qrWait"); if (w) w.textContent = "This QR has expired. If money left your account, do not pay again: WhatsApp +91 99402 99543 and we will check it. Otherwise choose a payment option again.";
          const b2 = $("rzpPayBtn"); if (b2) b2.disabled = false;
          return;
        }
        checking = true;
        let st;
        try { st = await api("/pay/qr-status", { qr_id: q.qr_id }); } catch (_) { checking = false; return; }
        if (st && st.paid && st.verified && !done) {
          done = true;
          stopQrPoll();
          state.qrPending = false;
          state.payment = { verified: true, amount: st.amount };
          await placeBooking(false, false);
          return;
        }
        checking = false;
      }, 3000);
    } catch (err) {
      hideLoading();
      $("payErr").textContent = err.message || "The UPI QR could not be created.";
    } finally {
      state.payBusy = false;
      if (btn) btn.disabled = !!state.qrPending;
    }
  }

  async function startAdminWalletFlightBook() {
    if (!state.termsAccepted) { $("payErr").textContent = "Please review and agree to the Terms & Conditions first."; return; }
    if (state.payBusy) { $("payErr").textContent = "A booking is already in progress. Please do not click again."; return; }
    const desk = (window.SVDesk && window.SVDesk.ready) ? await window.SVDesk.ready : { active: false, token: "" };
    if (!desk || !desk.active || !desk.token) { $("payErr").textContent = "Admin Wallet session expired. Please sign in again."; return; }
    const dq = state.deskQuote;
    if (!dq || !dq.breakdown) { await renderPay(); return; }
    const b = dq.breakdown, d = b.display || {};
    const rows = [
      { label: "Fare", value: inr(d.fare) },
      { label: "K3 / GST", value: inr(d.k3gst) },
      { label: "Fee & Surcharge", value: inr(d.feeSurcharge) },
    ];
    if (b.extras) rows.push({ label: "Seat / meal / baggage", value: inr(b.extras) });
    rows.push({ label: "Website fare", value: inr(b.websiteFare) });
    rows.push({ label: "Convenience fee", value: inr(b.convenienceFee) });
    rows.push({ label: "Customer invoice / e-ticket total", value: inr(b.payableTotal), bold: true });
    rows.push({ label: "Taken from TBO wallet (supplier cost)", value: inr(dq.wallet_charge) });
    const conf = await window.SVDesk.confirmWalletBooking({
      serviceLabel: "Flight Ticket",
      walletName: "TBO",
      customerTotal: b.payableTotal,
      walletCost: dq.wallet_charge,
      summaryRows: rows,
    });
    if (!conf || !conf.confirmed) return;
    $("payErr").textContent = "";
    const btn = $("rzpPayBtn");
    if (btn) btn.disabled = true;
    state.payBusy = true;
    const isLcc = !!(state.flags.isLcc || state.quote?.IsLCC);
    showLoading(isGroup() ? "Booking your group from TBO wallet…" : "Issuing your ticket from TBO wallet…", "book");
    try {
      const res = await api("/admin-desk/confirm", Object.assign(payPayload(), {
        adminToken: desk.token,
        confirm: true,
        confirm_id: dq.confirm_id,
        pin: conf.pin,
        expectedTotal: b.payableTotal,
        resultIndex: state.quote?.ResultIndex || state.chosen?.ResultIndex,
        fares: fareMap(),
        quoteResult: state.quote,
        isLcc,
        airline: airlineOf(state.quote || state.chosen || {}),
        includeFare: !!($("adminPayOptFare") && $("adminPayOptFare").checked),
        includeDgr: !$("adminPayOptDgr") || $("adminPayOptDgr").checked,
      }));
      hideLoading();
      if (!res.ok) {
        if (res.priceChanged) { $("payErr").textContent = res.error || "The airline updated the price."; await renderPay(); return; }
        const msg = res.message || res.error || "The booking could not be completed.";
        $("payErr").textContent = res.attempts_left != null ? msg + " (" + res.attempts_left + " attempts left)" : msg;
        return;
      }
      if (res.dry_run) { $("payStatus").textContent = res.message || "Dry run completed."; return; }
      state.paidAmount = res.paid;
      state.paidOrderId = res.order_id || state.paidOrderId || "";
      state.sendToken = res.sendToken || state.sendToken || "";
      state.payMethod = "wallet";
      if (res.group && !res.nothingBooked) {
        state.group = res;
        state.isLcc = isLcc;
        if (res.ok || (res.pnrs || []).length) await sendDeskSpecialRequests(res.pnrs || (res.parts || []).map((p) => p.pnr));
        renderPass();
        showStep("confirm");
        if (res.ok) { $("boardPass")?.classList.add("is-reveal"); celebrate(); }
        sarathiSay(res.ok ? "Your group is booked from TBO wallet. PNRs: " + res.pnrs.join(", ") + "." : res.error);
        return;
      }
      state.ticketed = res.ticketed;
      state.booking = res.booking || res.raw;
      state.pnr = res.pnr;
      state.bookingId = res.bookingId;
      state.splitBookings = Array.isArray(res.bookings) ? res.bookings : [];
      state.returnMissing = !!res.returnMissing;
      const obB = state.splitBookings.find((x) => x.leg !== "Return");
      const rtB = state.splitBookings.find((x) => x.leg === "Return");
      state.returnBooking = rtB ? rtB.booking : null;
      state.returnPnr = rtB ? rtB.pnr : "";
      if (obB && obB.booking) { state.booking = obB.booking; if (obB.pnr) state.pnr = obB.pnr; if (obB.bookingId) state.bookingId = obB.bookingId; }

      state.ssrDenied = !!res.ssrDenied;
      state.ssrMessage = res.ssrMessage || "";
      state.isLcc = isLcc;
      await sendDeskSpecialRequests([state.pnr]);
      renderPass();
      showStep("confirm");
      $("boardPass")?.classList.add("is-reveal");
      if (state.ticketed === true) celebrate();
      if (state.pnr && state.bookingId) $("detailsBtn").click();
      sarathiSay(state.ticketed === true ? ("Your ticket is issued! PNR " + (res.pnr || "pending") + " and Booking ID " + (res.bookingId || "pending") + ".") : ("Your booking is recorded (PNR " + (res.pnr || "pending") + ")."));
    } catch (err) {
      hideLoading();
      $("payErr").textContent = err.message || "The wallet booking could not be completed.";
    } finally {
      state.payBusy = false;
      if (btn) btn.disabled = false;
    }
  }

  function loadRazorpay() {
    if (window.Razorpay) return Promise.resolve();
    return new Promise((res, rej) => { const sc = document.createElement("script"); sc.src = "https://checkout.razorpay.com/v1/checkout.js"; sc.onload = res; sc.onerror = () => rej(new Error("The payment window could not load. Please check your connection.")); document.head.appendChild(sc); });
  }
  async function startLivePay() {
    if (!state.termsAccepted) { $("payErr").textContent = "Please review and agree to the Terms & Conditions first."; return; }
    if (state.payBusy || state.qrPending || state.payment?.verified) { $("payErr").textContent = "A payment is being checked. Please do not pay again."; return; }
    if (state.payMethod === "upi_qr") return startQrPay();
    $("payErr").textContent = "";
    const btn = $("rzpPayBtn");
    if (btn) btn.disabled = true;
    state.payBusy = true;
    try {
      await loadRazorpay();
      showLoading("Opening secure payment…", "pay");
      const order = await api("/pay/order", Object.assign(payPayload(), { gateway: "razorpay", expectedTotal: state.payQuote && state.payQuote.total }));
      hideLoading();
      if (order.balanceBlocked) { $("payErr").textContent = order.error; return; }
      if (order.priceChanged) { $("payErr").textContent = order.error; await renderPay(); return; }
      if (!order.ok) throw new Error(order.error || "The payment page could not be opened. Nothing has been charged.");
      await new Promise((resolve, reject) => {
        const rz = new window.Razorpay({
          key: order.key_id, order_id: order.order_id, amount: order.amount, currency: "INR", name: "Sarvadhara Travels", image: "https://sarvadharatravels.in/assets/img/logo-emblem-pay.png", description: order.description,
          prefill: { name: (order.prefill || {}).name || "", email: (order.prefill || {}).email || "", contact: (function(){ var d = String((order.prefill || {}).contact || "").replace(/\D/g, ""); if (d.length > 10) d = d.slice(-10); return d.length === 10 ? "+91" + d : ""; })() }, remember_customer: false, theme: { color: "#7A1F2B" },
          config: { display: { blocks: { all: { name: "Pay with", instruments: [{ method: "upi" }, { method: "card" }, { method: "netbanking" }, { method: "wallet" }] } }, sequence: ["block.all"], preferences: { show_default_blocks: false } } },
          handler: async (resp) => {
            showLoading("Confirming your payment…", "pay");
            try {
              const v = await api("/pay/verify", resp);
              if (!v.ok) throw new Error(v.error || "We could not confirm the payment.");
              state.payment = { verified: true, amount: v.amount, orderId: order.order_id };
              resolve();
            } catch (e) { hideLoading(); reject(e); }
          },
          modal: { ondismiss: () => reject(Object.assign(new Error("The payment window was closed before payment was confirmed. If money left your account, do not pay again: WhatsApp +91 99402 99543 and we will check it."), { dismissed: true })) },
        });
        rz.on("payment.failed", () => {});
        rz.open();
      });
      hideLoading();
      await placeBooking(false, false);
    } catch (err) {
      hideLoading();
      $("payErr").textContent = err.message || "The payment did not complete.";
      if (err.dismissed) askWhyCancel("payment");
    } finally {
      state.payBusy = false;
      if (btn) btn.disabled = false;
    }
  }


  async function sendDeskSpecialRequests(pnrs) {
    readDeskRequests();
    const lines = deskRequestLines();
    state.deskSend = "";
    if (!lines.length) return;
    const lead = (state.pax || [])[0] || {};
    const list = (pnrs || []).filter(Boolean);
    const pnr = list[0];
    if (!pnr || !lead.LastName) {
      state.deskSend = "Your booking is confirmed. Please send this specific request from Manage booking.";
      return;
    }
    try {
      const look = await api("/manage/lookup", { pnr, lastName: lead.LastName, contact: lead.Email || lead.ContactNo });
      if (!look.ok) {
        state.deskSend = "Your booking is confirmed. Please send this specific request from Manage booking.";
        return;
      }
      const details = (("PNR: " + list.join(", ") + ". ") + lines.join(" | ")).slice(0, 800);
      const r = await api("/manage/desk", { request: "Special request", details });
      state.deskSend = r.ok
        ? "Your specific request has been sent to our desk. We will confirm it with the airline, and any airline charge, before it is added."
        : "Your booking is confirmed. Please send this specific request from Manage booking.";
    } catch (err) {
      state.deskSend = "Your booking is confirmed. Please send this specific request from Manage booking.";
    }
  }

  function renderGroupDeskBox() {
    if (!isGroup()) {
      const old = document.getElementById("groupDeskBox");
      if (old) old.remove();
      return;
    }
    let box = document.getElementById("groupDeskBox");
    if (!box) {
      box = document.createElement("div");
      box.id = "groupDeskBox";
      $("paxForm").insertAdjacentElement("afterend", box);
    }
    const saved = state.deskReq || [];
    const pax = ssrTravellers();
    box.innerHTML = `<p class="eyebrow" style="margin-top:16px">Specific requests</p>
      <p class="lead">For a group, meals, seats and assistance are added after booking. If you need a meal, wheelchair, unaccompanied minor, young passenger service or anything else, tell us here. Our desk will confirm it with the airline.</p>` +
      pax.map((p, i) => `<details class="sr-pax" ${i === 0 ? "open" : ""}><summary><b>${esc(p.label)}</b></summary><div class="sr-body">${deskFields(i, saved[i])}</div></details>`).join("");
    box.onchange = () => readDeskRequests();
    box.oninput = () => readDeskRequests();
  }

  async function placeBooking(acceptPrice, acceptDup) {
    $("reviewErr").textContent = "";
    const pax = attachSsrToPax(readPaxForm());
    const isLcc = !!(state.flags.isLcc || state.quote?.IsLCC);
    const payload = {
      resultIndex: state.quote?.ResultIndex || state.chosen?.ResultIndex,
      passengers: pax,
      fares: fareMap(),
      quoteResult: state.quote,
      isLcc,
      airline: airlineOf(state.quote || state.chosen || {}),
      isPriceChangeAccepted: !!acceptPrice,
      acceptDuplicate: !!acceptDup,
      shownGroupFare: isGroup() ? groupFare(state.quote || {}) : undefined,
    };
    showLoading(isGroup() ? "Booking your group of " + groupTotal() + " as " + state.search.group.parts.length + " linked bookings…" : "Issuing your ticket…", "book");
    try {
      const res = await api("/ticket", payload);
      state.paidAmount = res.paid;
      state.paidOrderId = res.order_id || state.paidOrderId || (state.payment && state.payment.orderId) || "";
      state.sendToken = res.sendToken || state.sendToken || "";
      hideLoading();
      if (res.priceChanged) {
        $("reviewErr").textContent = res.error;
        state.flags.isPriceChanged = true;
        if (confirm(res.error + "\n\nAccept the new fare and continue?")) return placeBooking(true, acceptDup);
        return;
      }
      if (res.duplicate) {
        if (confirm(res.error)) return placeBooking(acceptPrice, true);
        $("reviewErr").textContent = res.error;
        return;
      }
      if (res.paymentRequired) { $("reviewErr").textContent = res.error; showStep("pay"); renderPay(); return; }
      if (res.group && !res.nothingBooked) {
        state.group = res;
        state.isLcc = isLcc;
        if (res.ok || (res.pnrs || []).length) await sendDeskSpecialRequests(res.pnrs || (res.parts || []).map((p) => p.pnr));
        renderPass();
        showStep("confirm");
        if (res.ok) { $("boardPass")?.classList.add("is-reveal"); celebrate(); }
        sarathiSay(res.ok ? "Your group is booked. PNRs: " + res.pnrs.join(", ") + "." : res.error);
        return;
      }
      if (!res.ok && !(res.splitReturn && (res.parts || []).some((p) => p.ok))) {
        showStep("pay");
        $("payPanel").innerHTML = '<div class="pay-step"><p class="form-err"><strong>' + esc(res.error || "The booking could not be completed.") + '</strong></p>' + amountsHtml(res) + '<p class="lead">Our team has been told and will contact you. WhatsApp +91 99402 99543 or email info@sarvadharatravels.in.</p></div>';
        sarathiSay("I am sorry, the airline did not confirm this booking. Please do not pay again. Our team will check the payment and the booking with the airline and contact you about the refund.");
        return;
      }
      state.ticketed = res.ticketed;
      state.booking = res.booking || res.raw;
      state.pnr = res.pnr;
      state.bookingId = res.bookingId;
      state.splitBookings = Array.isArray(res.bookings) ? res.bookings : [];
      state.returnMissing = !!res.returnMissing;
      const obB = state.splitBookings.find((x) => x.leg !== "Return");
      const rtB = state.splitBookings.find((x) => x.leg === "Return");
      state.returnBooking = rtB ? rtB.booking : null;
      state.returnPnr = rtB ? rtB.pnr : "";
      if (obB && obB.booking) { state.booking = obB.booking; if (obB.pnr) state.pnr = obB.pnr; if (obB.bookingId) state.bookingId = obB.bookingId; }

      state.ssrDenied = !!res.ssrDenied;
      state.ssrMessage = res.ssrMessage || "";
      state.isLcc = isLcc;
      await sendDeskSpecialRequests([state.pnr]);
      renderPass();
      showStep("confirm");
      $("boardPass")?.classList.add("is-reveal");
      if (state.ticketed === true) celebrate();
      if (state.pnr && state.bookingId) $("detailsBtn").click();
      sarathiSay(state.ticketed === true ? `Your ticket is issued! Wishing you a wonderful trip. PNR ${res.pnr || "pending"} and Booking ID ${res.bookingId || "pending"}.` : `Your booking is recorded (PNR ${res.pnr || "pending"}). The airline has not confirmed the ticket number yet, so please do not pay again. Use Refresh booking details in a few minutes, or WhatsApp +91 99402 99543.`);
    } catch (err) {
      hideLoading();
      $("reviewErr").textContent = err.message || "Booking failed.";
      showStep("pay");
      $("payErr").textContent = "We lost the connection while confirming your booking. Please do not pay again. Our team will check and contact you: WhatsApp +91 99402 99543.";
    }
  }


  function bindSarathiMotion() {
    const host = $("sarathi");
    if (!host || reduced) { host?.classList.add("is-idle"); return; }
    host.classList.add("is-idle");
    let last = 0;
    const fly = () => {
      if (document.hidden || host.classList.contains("is-min")) return;
      const now = Date.now();
      if (now - last < 8000) return;
      last = now;
      const dx = -Math.min(120, window.innerWidth * 0.1);
      const dy = -Math.min(64, window.innerHeight * 0.06);
      host.classList.remove("is-idle");
      host.classList.add("is-fly");
      const orb = host.querySelector(".sx-orb");
      if (orb) orb.style.transform = `translate(${dx}px, ${dy}px)`;
      setTimeout(() => {
        if (orb) orb.style.transform = "";
        setTimeout(() => { host.classList.remove("is-fly"); host.classList.add("is-idle"); }, 1600);
      }, 40);
    };
    setTimeout(fly, 2000);
    let acc = 0, tick = false;
    window.addEventListener("scroll", () => {
      acc++;
      if (tick) return;
      tick = true;
      requestAnimationFrame(() => { tick = false; if (acc > 8) { acc = 0; fly(); } });
    }, { passive: true });
  }

  function bindIdleNudge() {
    let idleTimer = 0, nudged = false;
    const bump = () => {
      clearTimeout(idleTimer);
      if (nudged) return;
      idleTimer = setTimeout(() => {
        const step = document.querySelector(".step:not([hidden])")?.dataset.step;
        if (!step || step === "login" || step === "confirm") return;
        if ($("sarathi")?.classList.contains("is-min")) return;
        nudged = true;
        sarathiSay("I am still here. I can walk you through the search, the airlines, or a return trip. Take your time.");
        $("sxPanel").hidden = false;
        $("sxToggle").setAttribute("aria-expanded", "true");
      }, 50000);
    };
    ["pointerdown", "keydown", "scroll"].forEach((ev) => document.addEventListener(ev, bump, { passive: true }));
    bump();
  }

  let askWhyCancel = () => {};
  function bindExitIntent() {
    const key = "sv_exit_intent_shown";
    const veil = $("exitVeil");
    if (!veil) return;
    askWhyCancel = () => open(true);
    const open = (force) => {
      open.force = force === true;
      if (sessionStorage.getItem(key) === "1") return;
      const step = document.querySelector(".step:not([hidden])")?.dataset.step;
      if (step !== "review" && !open.force) return; // only just before the payment page
      sessionStorage.setItem(key, "1");
      const s = state.search || {};
      const route = routeLabel(s);
      const date = datesLabel(s);
      const our = inr(offered(state.quote || {}));
      veil.hidden = false;
      veil.innerHTML = `
        <div class="exit-card" role="dialog" aria-modal="true" aria-labelledby="exitTitle">
          <button type="button" class="exit-x" id="exitClose" aria-label="Continue browsing">×</button>
          ${SEAL("sv-seal--apex")}
          <p class="eyebrow">Sarathi</p>
          <h2 id="exitTitle">Why are you cancelling?</h2>
          <p class="lead">You are one step away from payment. Tell me what stopped you, and our team will help.</p>
          <form id="exitForm">
            <p class="eyebrow">A quick reason helps the desk</p>
            <div class="exit-reasons">
              <label><input type="radio" name="reason" value="price" /> Price</label>
              <label><input type="radio" name="reason" value="timing" /> Timing</label>
              <label><input type="radio" name="reason" value="browsing" /> Just browsing</label>
              <label><input type="radio" name="reason" value="payment" /> Payment issue</label>
              <label><input type="radio" name="reason" value="details" /> Changing travel details</label>
              <label><input type="radio" name="reason" value="other" /> Other</label>
            </div>
            <div id="fareCheck" hidden>
              <p><strong>Our team will check and call you back.</strong> The desk at info@sarvadharatravels.in will decide what we can do.</p>
              <div class="exit-grid two">
                <label>Fare you found elsewhere<input name="fare_elsewhere" inputmode="decimal" placeholder="Amount" /></label>
                <label>Where you found it<input name="found_at" placeholder="Airline or website" /></label>
              </div>
            </div>
            <label>A note, if you wish<textarea name="comment" rows="2"></textarea></label>
            <div class="exit-grid two">
              <label>Name (optional)<input name="name" autocomplete="name" /></label>
              <label>Phone with country code (optional)<input name="phone" type="tel" autocomplete="tel" placeholder="+91…" /></label>
            </div>
            <label>Email (optional)<input name="email" type="email" autocomplete="email" /></label>
            <input type="hidden" name="route" value="${route}" />
            <input type="hidden" name="travel_date" value="${date}" />
            <input type="hidden" name="our_fare" value="${our}" />
            <p class="pay-privacy">We will send this only to the desk. You will not get an automatic email.</p>
            <p class="form-err" id="exitErr"></p>
            <div class="actions">
              <button type="button" class="ghost" id="exitStay">Continue booking</button>
              <button type="submit" class="cta">Send reason</button>
            </div>
          </form>
        </div>`;
      if ($("sxPanel")) { $("sxPanel").hidden = false; $("sxToggle")?.setAttribute("aria-expanded", "true"); }
      sarathiSay("Before you go — why are you cancelling? Just pick a reason. If a fare elsewhere is on your mind, our team will check and call you back.");
      const close = () => { veil.hidden = true; };
      $("exitClose").onclick = close;
      $("exitStay").onclick = close;
      veil.addEventListener("click", (e) => { if (e.target === veil) close(); });
      const form = $("exitForm");
      form.querySelectorAll('[name="reason"]').forEach((r) => r.addEventListener("change", () => {
        const price = form.reason.value === "price";
        $("fareCheck").hidden = !price;
        form.fare_elsewhere.required = price;
        form.found_at.required = price;
      }));
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        $("exitErr").textContent = "";
        if (!form.reason.value) { $("exitErr").textContent = "Please choose a reason, even a brief one."; return; }
        const fd = new FormData(form);
        fd.set("_subject", "Fare check / exit note — Sarvadhara Travels");
        fd.set("_captcha", "false");
        fd.set("_template", "table");
        fd.set("enquiry_type", "Cancelled just before payment - reason");
        fd.set("service", "Flights");
        fd.set("_honey", "");
        try {
          const res = await fetch("https://formsubmit.co/ajax/info@sarvadharatravels.in", {
            method: "POST",
            headers: { Accept: "application/json" },
            body: fd,
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || data.success === "false") throw new Error(data.message || "Could not reach the desk just now.");
          veil.querySelector(".exit-card").innerHTML = `${SEAL("sv-seal--apex")}<h2>Thank you</h2><p class="lead">Our team will check and call you back if we need anything. You may keep browsing.</p><button type="button" class="cta" id="exitDone">Continue</button>`;
          $("exitDone").onclick = close;
          sarathiSay("Thank you. I have sent your note to the desk. Our team will check and call you back if needed.");
        } catch (err) {
          $("exitErr").textContent = err.message || "Could not send just now. You can WhatsApp the desk on 99402 99543.";
        }
      });
    };
    document.addEventListener("mouseout", (e) => {
      if (e.clientY > 8) return;
      if (e.relatedTarget) return;
      open();
    });
    document.addEventListener("visibilitychange", () => { if (document.hidden) open(); });
    window.addEventListener("popstate", () => {
      // Phone or browser Back: return to the previous booking step. From the search page, Back leaves for the homepage.
      if (!veil.hidden) veil.hidden = true;
      const name = (history.state && history.state.svStep) || "search";
      histQuiet = true;
      if (name === "quote") renderQuote();
      if (name === "pax") { renderPaxForm(); renderGroupDeskBox(); }
      if (name === "review") renderReview();
      if (name === "pay") renderPay();
      showStep(name);
      histQuiet = false;
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !veil.hidden) veil.hidden = true; });
  }

  function sarathiKeepClear(host, opt) {
    if (!host) return;
    const btn = opt.button || host;
    const panel = opt.panel || null;
    let raf = 0, px = 0, py = 0, pt = null, home = null, backTimer = 0;
    const blocks = "input,textarea,select,button,a,label,.fcard,.fm-col,.frs,.card,.pax-card";
    function armed() { return host.classList.contains("is-follow"); }
    function rest() {
      if (backTimer) { clearTimeout(backTimer); backTimer = 0; }
      home = null;
      host.classList.remove("is-follow", "edge-left", "edge-top");
      host.style.left = "";
      host.style.top = "";
    }
    function arm() {
      if (armed()) return true;
      if (getComputedStyle(host).display === "none") return false;
      const r = host.getBoundingClientRect();
      if (r.width < 2) return false;
      home = { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width };
      host.style.left = r.left + "px";
      host.style.top = r.top + "px";
      host.classList.add("is-follow");
      return true;
    }
    function hitsDetail(x, y) {
      const list = document.elementsFromPoint ? document.elementsFromPoint(x, y) : [document.elementFromPoint(x, y)];
      for (let i = 0; i < list.length; i++) {
        const el = list[i];
        if (!el || el === host || host.contains(el)) continue;
        return !!el.closest(blocks);
      }
      return false;
    }
    function overHome(x, y) {
      if (!home) return false;
      return x >= home.left - 10 && x <= home.right + 10 && y >= home.top - 10 && y <= home.bottom + 10;
    }
    function place(x, y, target) {
      if (getComputedStyle(host).display === "none") { rest(); return; }
      if (panel && target && panel.contains(target)) return;
      const shown = host.getBoundingClientRect();
      if (shown.width < 2) { rest(); return; }
      if (!armed()) {
        const pad = 10;
        const onSpot = x >= shown.left - pad && x <= shown.right + pad && y >= shown.top - pad && y <= shown.bottom + pad;
        if (!onSpot || !hitsDetail(x, y)) return;
        if (!arm()) return;
      } else if (!overHome(x, y)) {
        if (!backTimer) backTimer = setTimeout(() => { backTimer = 0; rest(); }, 450);
        return;
      }
      if (backTimer) { clearTimeout(backTimer); backTimer = 0; }
      const vw = window.innerWidth, vh = window.innerHeight;
      const pad = 10;
      const botMin = opt.floor ? opt.floor() : pad;
      const br = btn.getBoundingClientRect();
      const hr = host.getBoundingClientRect();
      const bw = br.width || 48, bh = br.height || 48;
      const ox = br.left - hr.left, oy = br.top - hr.top;
      const loL = pad - ox;
      const hiL = vw - pad - bw - ox;
      const top = vh - botMin - bh - oy;
      const homeMid = home.left + home.width / 2;
      const left = homeMid > vw / 2 ? Math.min(loL, hiL) : Math.max(loL, hiL);
      host.style.left = Math.round(left) + "px";
      host.style.top = Math.round(top) + "px";
      host.classList.toggle("edge-left", left + ox + bw / 2 < vw / 2);
      host.classList.remove("edge-top");
    }
    function queue(x, y, target) {
      px = x; py = y; pt = target;
      if (raf) return;
      raf = requestAnimationFrame(() => { raf = 0; place(px, py, pt); });
    }
    window.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") return;
      queue(e.clientX, e.clientY, e.target);
    }, { passive: true });
    document.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "touch") return;
      queue(e.clientX, e.clientY, e.target);
    }, { passive: true });
    window.addEventListener("resize", () => rest());
  }

  function bind() {
    fillAirports();
    defaultDates();
    $("originInput").value = "";
    $("destInput").value = "";
    syncTripType();
    syncPax();
    $("fareTypeSel").addEventListener("change", syncFareType);
    // Special fares as chips on the search form (as MakeMyTrip / Tripjack show them); the select stays as the real field.
    (function () {
      const sel = $("fareTypeSel"); if (!sel || $("ftChips") || $("specialFarePills")) return; // the page already has its own Special Fares pills
      const box = document.createElement("div"); box.id = "ftChips"; box.className = "ft-chips"; box.setAttribute("role", "radiogroup"); box.setAttribute("aria-label", "Special fares");
      box.innerHTML = '<span class="ft-k">Special fares</span>' + Array.from(sel.options).map((o) => '<button type="button" role="radio" data-ft="' + esc(o.value) + '">' + esc(o.textContent) + '</button>').join("");
      const lab = sel.closest("label"); (lab || sel).insertAdjacentElement("beforebegin", box); if (lab) lab.classList.add("ft-hidden");
      const paint = () => box.querySelectorAll("[data-ft]").forEach((b) => { const on = b.dataset.ft === sel.value; b.classList.toggle("on", on); b.setAttribute("aria-checked", on ? "true" : "false"); });
      box.addEventListener("click", (e) => { const b = e.target.closest("[data-ft]"); if (!b) return; sel.value = b.dataset.ft; sel.dispatchEvent(new Event("change", { bubbles: true })); paint(); });
      sel.addEventListener("change", paint); paint();
    })();
    document.addEventListener("click", openDateOnTap);
    $("mSumEdit")?.addEventListener("click", () => { document.body.classList.add("sv-edit-search"); window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" }); });
    syncFareType();
    ["adultsSel", "childrenSel", "infantsSel"].forEach((id) => $(id).addEventListener("change", (e) => syncPax(e.target.dataset.pax)));
    if ($("upsellList")) $("upsellList").addEventListener("click", (e) => {
      const b = e.target.closest("[data-up]");
      if (b) chooseUpsell(Number(b.dataset.up));
    });
    document.querySelectorAll('[name="journeyType"]').forEach((r) => r.addEventListener("change", syncTripType));
    $("addLegBtn").addEventListener("click", addLeg);
    $("legRows").addEventListener("click", (e) => { const b = e.target.closest(".leg-remove"); if (!b) return; b.closest(".leg-row").remove(); renumberLegs(); });
    $("originInput").addEventListener("change", () => { syncTripType(); loadCalendar(); });
    $("destInput").addEventListener("change", () => { syncTripType(); loadCalendar(); });
    $("departInput").addEventListener("change", loadCalendar);
    $("swapBtn").addEventListener("click", () => {
      const a = $("originInput").value; $("originInput").value = $("destInput").value; $("destInput").value = a; syncTripType(); loadCalendar();
    });
    $("resRow").addEventListener("click", e => {const b=e.target.closest("[data-date]");if(b&&!b.disabled)searchDate(b.dataset.date);});
    $("calPrev").addEventListener("click",() => {if (state.lastSearchPayload) searchDate(shiftDate(state.lastSearchPayload.depart,-1));});
    $("calNext").addEventListener("click",() => {if (state.lastSearchPayload) searchDate(shiftDate(state.lastSearchPayload.depart,1));});
    $("flightSort").addEventListener("change", () => { syncSortButtons(); renderResults(); try { paintSplitBar(); } catch (e) {} });
    $("applyHours").addEventListener("click",() => {
      const a=$("resultTimeStart").value,b=$("resultTimeEnd").value;
      if(!validHours(a,b)) { $("timeFilterError").textContent="Choose a valid time range from 00:01 to 23:59."; return; }
      $("timeFilterError").textContent=""; state.timeStart=a;state.timeEnd=b;$("searchTimeStart").value=a;$("searchTimeEnd").value=b;renderResults();
    });
    $("loginForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      $("loginErr").textContent = "";
      const fd = new FormData($("loginForm"));
      showLoading("Opening the booking desk…");
      try {
        const res = await api("/login", { username: fd.get("username"), password: fd.get("password") });
        hideLoading();
        if (!res.ok) { $("loginErr").textContent = res.error || "Could not sign in."; return; }
        state.user = res.user;
        showStep("search");
        loadCalendar();
      } catch (err) { hideLoading(); $("loginErr").textContent = err.message; }
    });
    if ($("logoutBtn")) $("logoutBtn").addEventListener("click", async () => { await api("/logout", {}); state.user = null; showStep("login"); });
    $("searchForm").addEventListener("submit", onSearch);
    $("quickBar")?.addEventListener("click", (e) => {
      const ft = e.target.closest("[data-qft]");
      if (ft) {
        const sel = $("fareTypeSel");
        if (sel && sel.value !== ft.dataset.qft) { sel.value = ft.dataset.qft; syncFareType(); syncQuickBar(); if (!state.searching) $("searchForm").requestSubmit(); }
        return;
      }
      const q = e.target.closest("[data-qf]");
      if (q) { state.filters[q.dataset.qf] = !state.filters[q.dataset.qf]; if (q.dataset.qf === "direct") { const d = document.querySelector('[name="direct"]'); if (d) d.checked = state.filters.direct; } renderResults(); }
    });
    $("qbSort")?.addEventListener("change", () => { const sel = $("flightSort"); if (sel) { sel.value = $("qbSort").value; sel.dispatchEvent(new Event("change")); } syncSortButtons(); });
    $("filters").addEventListener("click", (e) => {
      const b = e.target.closest("[data-filter]");
      if (!b) return;
      state.filters[b.dataset.filter] = !state.filters[b.dataset.filter];
      renderResults();
    });
    $("resultList").addEventListener("click", (e) => {
      const date=e.target.closest("[data-date]"); if(date){searchDate(date.dataset.date);return;}
      if(e.target.closest("[data-try-search]")){$("searchForm").requestSubmit();return;}
      if(e.target.closest("[data-widen-search]")){
        state.filters={lcc:false,gds:false,direct:false,refundable:false,morning:false,corporate:false};
        state.timeStart="00:01";state.timeEnd="23:59";
        $("searchTimeStart").value="00:01";$("searchTimeEnd").value="23:59";
        document.querySelector('[name="direct"]').checked=false;
        document.querySelector('[name="source"]').value="";
        document.querySelector('[name="cabin"]').value="1";
        $("searchForm").requestSubmit();return;
      }
      const more = e.target.closest("[data-more]");
      if (more) { openFareModal(Number(more.dataset.more)); return; }
      const b = e.target.closest("[data-pick]");
      if (!b || b.dataset.pick === "-1") return;
      const gi = Number(b.dataset.pick);
      const g = (state.viewGroups || [])[gi];
      if (!g) return;
      const k = (state.selIdx || [])[gi];
      if (k == null || !g[k]) { askFareChoice(b.closest(".fcard")); return; }
      if (isSplitResults()) { chooseSplitLeg(g[k], g, b.closest(".fcard")); return; }
      pickFlight(g[k], g);
    });
    $("resultList").addEventListener("pointerdown", (e) => {
      const b = e.target.closest("[data-pick]");
      if (!b || b.dataset.pick === "-1") return;
      const gi = Number(b.dataset.pick), g = (state.viewGroups || [])[gi];
      const k = (state.selIdx || [])[gi];
      if (g && k != null && g[k]) warmFare(g[k]);
    });
    $("resultList").addEventListener("change", (e) => {
      const rd = e.target.closest('input[type="radio"]');
      if (!rd) return;
      const card = rd.closest(".fcard");
      const gi = Number(card.dataset.card), k = Number(rd.value);
      state.selIdx[gi] = k;
      const f = state.viewGroups[gi][k];
      warmFare(f);
      card.querySelectorAll(".frow").forEach((x, n) => x.classList.toggle("on", n === k));
      const pb = card.querySelector(".price-amt b");
      if (pb) pb.textContent = inr(resTotal(f));
      const fr = card.querySelector(".frows");
      if (fr) fr.classList.remove("need-choice", "nudge");
      const msg = card.querySelector(".fare-need-msg");
      if (msg) msg.hidden = true;
      // Tapping a fare row selects it straight away: shown on the card and in the panel at the top.
      if (isSplitResults()) chooseSplitLeg(f, state.viewGroups[gi], card);
      else { state.onePick = { r: f, g: state.viewGroups[gi] }; paintOneTop(); }
    });
    $("fmClose").addEventListener("click", closeFareModal);
    $("fareModal").addEventListener("click", (e) => { if (e.target === $("fareModal")) closeFareModal(); });
    $("fmExpand").addEventListener("click", () => $("fareModal").classList.toggle("expanded"));
    const fmStep = (dir) => { const c = $("fmCols"); const col = c.querySelector(".fm-col"); c.scrollBy({ left: dir * ((col ? col.offsetWidth : 180) + 10), behavior: "smooth" }); };
    $("fmPrev").addEventListener("click", () => fmStep(-1));
    $("fmNext").addEventListener("click", () => fmStep(1));
    $("fmCols").addEventListener("click", (e) => {
      const r = e.target.closest("[data-fmrules]");
      if (r) {
        const g = (state.viewGroups || [])[state.fmGroup] || [];
        const f = g[Number(r.dataset.fmrules)];
        const box = $("fmFull");
        box.querySelector("h4").textContent = "Full airline rules: " + (f ? resFareName(f) : "");
        box.querySelector(".fm-full-body").innerHTML = r._html || "<p>No rules were sent for this fare.</p>";
        box.hidden = false;
        box.querySelector("button").focus();
        return;
      }
      const b = e.target.closest("[data-fmpick]");
      if (!b) return;
      const g = (state.viewGroups || [])[state.fmGroup];
      closeFareModal();
      if (g && isSplitResults()) { chooseSplitLeg(g[Number(b.dataset.fmpick)] || g[0], g, null); return; }
      if (g) pickFlight(g[Number(b.dataset.fmpick)] || g[0], g);
    });
    if ($("fmFullClose")) $("fmFullClose").addEventListener("click", () => { $("fmFull").hidden = true; });
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || $("fareModal").hidden) return;
      if ($("fmFull") && !$("fmFull").hidden) { $("fmFull").hidden = true; return; }
      closeFareModal();
    });
    $("acceptFareBtn").addEventListener("click", afterFareAccepted);
    const extrasFromPax = async () => {
      $("paxErr").textContent = "";
      if (!checkRequired($("paxForm"))) { $("paxErr").textContent = "Please fill in the highlighted fields."; return; }
      readPaxForm();
      await openExtras();
    };
    if ($("paxExtrasBtn")) $("paxExtrasBtn").addEventListener("click", extrasFromPax);
    if ($("reviewExtrasBtn")) $("reviewExtrasBtn").addEventListener("click", () => { openExtras(); });
    $("ssrNextBtn").addEventListener("click", () => {
      $("ssrErr").textContent = "";
      if (state.ssrModel) readSsr();
      else readDeskRequests();
      const sels = state.ssrSel || [];
      if (state.flags?.seatMandatory && !sels.some((s) => Object.keys(s.seats || {}).length || s.seatPref)) { $("ssrErr").textContent = "This fare requires a seat. Please choose a seat for at least one traveller."; return; }
      const segCount = (state.ssrModel?.seatSegs || []).length;
      const partial = sels.findIndex((s) => { const n = Object.keys(s.seats || {}).length; return n > 0 && n < segCount; });
      if (partial >= 0) { $("ssrErr").textContent = `${ssrTravellers()[partial].label}: please choose a seat on every flight of this journey, or none (airlines need a seat for each flight once one is chosen).`; return; }
      if (state.flags?.mealMandatory && !sels.some((s) => Object.keys(s.meals || {}).length || s.staticMeal)) { $("ssrErr").textContent = "This fare requires a meal. Please choose a meal."; return; }
      renderReview(); showStep("review");
    });
    $("paxNextBtn").addEventListener("click", () => {
      $("paxErr").textContent = "";
      if (!checkRequired($("paxForm"))) { $("paxErr").textContent = "Please fill in the highlighted fields."; return; }
      readPaxForm();
      saveAdminPassengers();
      saveAdminGst();
      if (isGroup()) readDeskRequests();
      const lead = state.pax[0] || {};
      const missing = state.pax.findIndex((p) => !String(p.FirstName || "").trim() || !String(p.LastName || "").trim() || (p.PaxType !== 1 && !p.DateOfBirth));
      if (missing >= 0) { $("paxErr").textContent = "Passenger " + (missing + 1) + ": please enter the name" + (state.pax[missing].PaxType !== 1 ? " and date of birth" : "") + " as on the ID."; return; }
      if (!/^\+[1-9]\d{0,3}$/.test(lead.CellCountryCode || "")) { $("paxErr").textContent = "Please choose your country code before the mobile number."; return; }
      if (!/^\d{5,14}$/.test(lead.ContactNo || "")) { $("paxErr").textContent = "Please enter a valid mobile number (digits only, without the country code)."; return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.Email || "")) { $("paxErr").textContent = "Please enter a valid email address."; return; }
      if (!lead.AddressLine1 || !lead.City) { $("paxErr").textContent = "Please enter your address and city."; return; }
      if (!isGroup() && (state.flags?.seatMandatory || state.flags?.mealMandatory)) { openExtras(); return; }
      renderReview(); showStep("review");
    });
    $("confirmBtn").addEventListener("click", () => {
      if (!$("reviewAgree").checked) { $("reviewErr").textContent = "Please tick I agree to the Terms & Conditions before continuing."; $("reviewAgree").focus(); return; }
      state.termsAccepted = true; $("reviewErr").textContent = ""; showStep("pay"); renderPay();
    });
    $("skipExtrasBtn").addEventListener("click", () => {
      if (state.flags?.seatMandatory || state.flags?.mealMandatory) { $("ssrErr").textContent = "This fare has a required seat or meal selection."; return; }
      $("ssrBox").querySelectorAll("[data-sr]").forEach(el => { if (el.type === "checkbox") el.checked = false; else if (el.tagName === "SELECT") el.value = ""; });
      state.ssrSel = []; state.ssrPicks = {meals:[], bags:[], seats:[]}; state.extras = 0;
      if (state.ssrModel) readSsr(); renderReview(); showStep("review");
    });
    $("payBookBtn").addEventListener("click", () => placeBooking(!!state.flags.isPriceChanged, false));
    $("ssrBox").addEventListener("click", (e) => {
      const sm = e.target.closest(".sm-seat");
      if (sm) {
        if (sm.disabled) return;
        const g = sm.closest(".sm-grid");
        const sel = $("ssrBox").querySelector('select[data-sr="seat"][data-p="' + g.dataset.p + '"][data-s="' + g.dataset.s + '"]');
        if (!sel) return;
        sel.value = sel.value === sm.dataset.code ? "" : sm.dataset.code;
        sel.dispatchEvent(new Event("change", { bubbles: true }));
        return;
      }
      const seat = e.target.closest(".seat:not([disabled])");
      if (!seat) return;
      $("ssrBox").querySelectorAll(".seat.on").forEach((s) => s.classList.remove("on"));
      seat.classList.add("on");
    });
    document.body.addEventListener("click", (e) => {
      const go = e.target.closest("[data-go]");
      if (!go) return;
      if (go.tagName === "A") e.preventDefault();
      const step = go.dataset.go;
      const from = document.querySelector(".step:not([hidden])")?.dataset.step;
      if (STEP_BACK[from] === step && history.state && history.state.svStep === from) {
        if (from === "review") askWhyCancel("back");
        if (from === "pax" && $("paxForm") && $("paxForm").querySelector("input,select")) { try { readPaxForm(); } catch {} }
        history.back();
        return;
      }
      if (from === "review" && step !== "pay") askWhyCancel("back"); // cancelling just before payment
      if (from === "pax" && $("paxForm") && $("paxForm").querySelector("input,select")) { try { readPaxForm(); } catch {} }
      if (step === "pax") { renderPaxForm(); renderGroupDeskBox(); bindSavedPax(); }
      if (step === "ssr") openExtras();
      if (step === "review") { renderReview(); const rb = $("reviewBackBtn"); if (rb) rb.dataset.go = isGroup() ? "pax" : "ssr"; }
      if (step === "pay") renderPay();
      showStep(step);
    });
    $("printTicket").addEventListener("click", printTicketWhenReady);
    const adminPrint = async (hideFare, pdf) => {
      setFareHidden(hideFare);
      try { if (pdf) await downloadTicketPdf(); else await printTicketWhenReady(); }
      finally { setTimeout(() => setFareHidden(false), pdf ? 0 : 800); }
    };
    $("departInput")?.addEventListener("change", syncReturnMin);
    const syncSpecialFareUi = () => {
      const val = String($("fareTypeSel")?.value || "2");
      document.querySelectorAll("#specialFarePills .sv-fp").forEach((btn) => {
        const on = btn.dataset.fareType === val;
        btn.classList.toggle("on", on);
        btn.setAttribute("aria-pressed", on ? "true" : "false");
      });
      const dirForm = document.querySelector('#searchForm input[name="direct"]');
      const dirPill = $("directPillChk");
      if (dirForm && dirPill && dirPill.checked !== dirForm.checked) dirPill.checked = dirForm.checked;
    };
    document.querySelectorAll("#specialFarePills .sv-fp").forEach((btn) => {
      btn.addEventListener("click", () => {
        const sel = $("fareTypeSel");
        if (sel) { sel.value = btn.dataset.fareType; sel.dispatchEvent(new Event("change", { bubbles: true })); }
        syncSpecialFareUi();
      });
    });
    $("fareTypeSel")?.addEventListener("change", syncSpecialFareUi);
    $("directPillChk")?.addEventListener("change", () => {
      const dirForm = document.querySelector('#searchForm input[name="direct"]');
      if (dirForm) { dirForm.checked = $("directPillChk").checked; dirForm.dispatchEvent(new Event("change", { bubbles: true })); }
    });
    document.querySelector('#searchForm input[name="direct"]')?.addEventListener("change", syncSpecialFareUi);
    syncSpecialFareUi();

    $("adminOptFare")?.addEventListener("change", applyAdminTicketOpts);
    $("adminOptDgr")?.addEventListener("change", applyAdminTicketOpts);
    $("adminPrintTicket")?.addEventListener("click", async () => { applyAdminTicketOpts(); await printTicketWhenReady(); });
    $("adminDownloadTicket")?.addEventListener("click", async () => { applyAdminTicketOpts(); await downloadTicketPdf(); });
    $("adminEmailTicket")?.addEventListener("click", async () => {
      const st = $("adminEmailStatus");
      const orderId = state.paidOrderId || state.orderId || state.reprintOrderId || "";
      if (!orderId) { if (st) st.textContent = "Order reference not available for email resend."; return; }
      const desk = (window.SVDesk && window.SVDesk.ready) ? await window.SVDesk.ready : null;
      if (!desk || !desk.active || !desk.token) { if (st) st.textContent = "Admin Wallet session required."; return; }
      const includeFare = !!($("adminOptFare") && $("adminOptFare").checked);
      const includeDgr = !$("adminOptDgr") || $("adminOptDgr").checked;
      const toDefault = (state.pax && state.pax[0] && state.pax[0].Email) || "";
      if (st) st.textContent = "Sending customer e-ticket email…";
      try {
        const res = await api("/admin-desk/resend-email", { adminToken: desk.token, order_id: orderId, to: toDefault || undefined, includeFare, includeDgr });
        if (st) st.textContent = res.ok ? ("E-ticket emailed to " + (res.to || "customer") + " (" + (includeFare ? "with fare" : "without fare") + ", " + (includeDgr ? "with DG rules" : "without DG rules") + ").") : ("Could not send email: " + (res.error || "error"));
      } catch (e) { if (st) st.textContent = "Could not send email right now."; }
    });
    $("printTicketFare")?.addEventListener("click", () => { if ($("adminOptFare")) $("adminOptFare").checked = true; applyAdminTicketOpts(); adminPrint(false, false); });
    $("printTicketNoFare")?.addEventListener("click", () => { if ($("adminOptFare")) $("adminOptFare").checked = false; applyAdminTicketOpts(); adminPrint(true, false); });
    $("downloadTicketFare")?.addEventListener("click", () => { if ($("adminOptFare")) $("adminOptFare").checked = true; applyAdminTicketOpts(); adminPrint(false, true); });
    $("downloadTicketNoFare")?.addEventListener("click", () => { if ($("adminOptFare")) $("adminOptFare").checked = false; applyAdminTicketOpts(); adminPrint(true, true); });
    $("downloadTicket")?.addEventListener("click", downloadTicketPdf);
    $("detailsBtn").addEventListener("click", async () => {
      showLoading("Refreshing booking details…");
      try {
        const res = await api("/booking-details", { pnr: state.pnr, bookingId: state.bookingId });
        hideLoading();
        if (!res.ok) { $("confirmErr").textContent = res.error; return; }
        state.booking = res.booking || res.raw || state.booking;
        if (res.ticketed === true) state.ticketed = true;
        const rt = (state.splitBookings || []).find((x) => x.leg === "Return");
        if (rt && rt.bookingId) {
          try { const r2 = await api("/booking-details", { pnr: rt.pnr, bookingId: rt.bookingId }); if (r2 && r2.ok && (r2.booking || r2.raw)) rt.booking = r2.booking || r2.raw; } catch (e) {}
          state.returnBooking = rt.booking;
        }
        renderPass();
      } catch (err) { hideLoading(); $("confirmErr").textContent = err.message; }
    });
    $("releaseBtn").addEventListener("click", async () => {
      if (!confirm("Release this UAT hold? This is for an unticketed Book only.")) return;
      showLoading("Releasing the hold…");
      try {
        let res = await api("/release", { pnr: state.pnr, bookingId: state.bookingId });
        if (!res.ok) res = await api("/cancel", { pnr: state.pnr, bookingId: state.bookingId });
        hideLoading();
        $("confirmErr").textContent = res.ok ? "The hold was released (or a cancel request was sent)." : (res.error || "Could not release.");
      } catch (err) { hideLoading(); $("confirmErr").textContent = err.message; }
    });
    const face = document.querySelector("#sxToggle .sx-face");
    const faceVid = face && face.querySelector("video");
    if (faceVid) {
      const showFace = () => faceVid.classList.add("is-on");
      faceVid.addEventListener("playing", showFace);
      faceVid.addEventListener("error", () => faceVid.remove());
      if (reduced) faceVid.remove();
      else {
        const p = faceVid.play();
        if (p && p.catch) p.catch(() => {});
      }
    }
    const sarathiHost = $("sarathi");
    const setSarathiMin = (on) => {
      if (!sarathiHost) return;
      sarathiHost.classList.toggle("is-min", on);
      try { sessionStorage.setItem("sv_sarathi_min", on ? "1" : "0"); } catch {}
      if (on) { $("sxPanel").hidden = true; $("sxToggle").setAttribute("aria-expanded", "false"); }
    };
    try { if (sessionStorage.getItem("sv_sarathi_min") === "1") setSarathiMin(true); } catch {}
    $("sxTuck")?.addEventListener("click", (e) => { e.stopPropagation(); setSarathiMin(true); });
    $("sxToggle").addEventListener("click", () => {
      if (sarathiHost && sarathiHost.classList.contains("is-min")) { setSarathiMin(false); return; }
      const open = $("sxPanel").hidden;
      $("sxPanel").hidden = !open;
      $("sxToggle").setAttribute("aria-expanded", String(open));
    });
    $("sxClose").addEventListener("click", () => { $("sxPanel").hidden = true; $("sxToggle").setAttribute("aria-expanded", "false"); });
    document.querySelectorAll("[data-sx]").forEach((b) => b.addEventListener("click", () => sarathiAnswer(b.dataset.sx)));
    sarathiKeepClear(sarathiHost, {
      button: $("sxToggle"),
      panel: $("sxPanel"),
      top: 76,
      floor: () => { const bar = $("cartBar"); return bar && !bar.hidden ? 96 : 16; },
      open: () => { const p = $("sxPanel"); return !!(p && !p.hidden && sarathiHost && !sarathiHost.classList.contains("is-min")); },
    });
    bindSarathiMotion();
    bindIdleNudge();
    bindExitIntent();
    // Ask before an accidental refresh or leaving, once a flight has been picked.
    window.addEventListener("beforeunload", (e) => {
      const cur = document.querySelector(".step:not([hidden])")?.dataset.step;
      saveBooking();
      if (state.quote && ["quote", "pax", "ssr", "review", "pay"].includes(cur)) { e.preventDefault(); e.returnValue = ""; }
    });
    document.addEventListener("input", queueSave);
    document.addEventListener("change", queueSave);
  }

  function phoneResultsOrder() {
    if (!window.matchMedia("(max-width: 1019px)").matches) return;
    const list = $("resultList");
    const board = list && list.parentElement;
    if (!list || !board) return;
    const filters = board.querySelector(".lounge-filters");
    if (filters) board.appendChild(filters);
    const anchor = board;
    ["resCal", "journeyLens", "atelierDepartures"].forEach((id) => {
      const el = $(id);
      if (el) anchor.parentElement.insertBefore(el, anchor.nextSibling);
    });
    // insertBefore in this order reverses them, so place them in sequence after the board.
    let after = board;
    const share = document.getElementById("adminShareResults");
    if (share) { after.insertAdjacentElement("afterend", share); after = share; }
    ["resCal", "journeyLens", "atelierDepartures"].forEach((id) => {
      const el = $(id);
      if (!el) return;
      after.insertAdjacentElement("afterend", el);
      after = el;
    });
  }
  async function boot() {
    if (window.SV_TICKET_REPRINT_PAGE) return; // Manage booking page: only the e-ticket renderer is used.
    bind();
    try { phoneResultsOrder(); } catch (e) {}
    startKeepAlive();
    showStep("search");
    restoreBooking();
    const ok = await ensureSession();
    if (ok) loadCalendar();
    sarathiFor("search");
    // Keep Sign out hidden while the desk is temporarily open without login.
    if ($("logoutBtn")) $("logoutBtn").hidden = true;
    try { await openReprintFromHistory(); } catch (e) {}
  }
  // LOCAL PREVIEW ONLY: hooks for the demo/screenshot script (preview-demo.js).
  window.__svDisplay = (ch) => displayOf(ch);

  /* ---------- Admin Wallet Mode only: share flight itinerary (WhatsApp / Email), with or without fare ---------- */
  const shareState = { withFare: true, oneWay: null, phone: "+91", email: "", phoneTouched: false, emailTouched: false };
  const SHARE_AGENCY_EMAIL = "info@sarvadharatravels.in";
  function shareContactFieldsHtml() {
    return '<div class="sv-share-to">' +
      '<label>Customer WhatsApp <small>with country code</small><input type="tel" data-share-phone inputmode="tel" autocomplete="tel" placeholder="+91 98765 43210" value="+91" /></label>' +
      '<label>Customer email<input type="email" data-share-email autocomplete="email" placeholder="customer email" /></label>' +
      '</div>';
  }
  function shareCustomerEmail(raw) {
    const e = String(raw || "").trim();
    if (!e || e.toLowerCase() === SHARE_AGENCY_EMAIL) return "";
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : "";
  }
  function shareWaDigits(raw) {
    let digits = String(raw || "").replace(/\D/g, "");
    if (!digits) return "";
    if (digits.length === 11 && digits.charAt(0) === "0") digits = digits.slice(1);
    if (digits.length === 10) digits = "91" + digits;
    if (digits.length < 8 || digits.length > 15) return "";
    if (digits === "91") return "";
    return digits;
  }
  function shareIntlPhone(cc, no) {
    const c = String(cc || "").replace(/\s/g, "");
    const n = String(no || "").replace(/\D/g, "").replace(/^0+/, "");
    if (!n) return "";
    const code = /^\+[1-9]\d{0,3}$/.test(c) ? c : "+91";
    return code + n;
  }
  function knownShareContact() {
    let phone = "", email = "";
    const form = $("paxForm");
    if (form) {
      const cc = form.querySelector('[name="CellCountryCode_0"]');
      const no = form.querySelector('[name="ContactNo_0"]');
      const em = form.querySelector('[name="Email_0"]');
      if (cc || no) phone = shareIntlPhone(cc && cc.value, no && no.value);
      if (em) email = shareCustomerEmail(em.value);
    }
    const lead = (state.pax && state.pax[0]) || {};
    if (!phone) phone = shareIntlPhone(lead.CellCountryCode, lead.ContactNo);
    if (!email) email = shareCustomerEmail(lead.Email);
    const saved = state.savedCustomerContact || {};
    if (!phone && saved.phone) phone = String(saved.phone).trim();
    if (!email) email = shareCustomerEmail(saved.email);
    return { phone, email };
  }
  function fillShareContactFields() {
    const known = knownShareContact();
    if (!shareState.phoneTouched) shareState.phone = known.phone || shareState.phone || "+91";
    if (!shareState.emailTouched) shareState.email = known.email || shareState.email || "";
    document.querySelectorAll("[data-share-phone]").forEach((el) => {
      if (document.activeElement !== el) el.value = shareState.phone || "+91";
    });
    document.querySelectorAll("[data-share-email]").forEach((el) => {
      if (document.activeElement !== el) el.value = shareState.email || "";
    });
  }
  function readShareContactFrom(from) {
    const host = (from && (from.closest("[data-share-panel]") || from.closest("[data-share-split]"))) || document;
    const phoneEl = host.querySelector("[data-share-phone]");
    const emailEl = host.querySelector("[data-share-email]");
    if (phoneEl) shareState.phone = phoneEl.value;
    if (emailEl) shareState.email = emailEl.value;
  }
  function shareWhatsAppUrl(text, phone) {
    const digits = shareWaDigits(phone != null ? phone : shareState.phone);
    return digits ? ("https://wa.me/" + digits + "?text=" + encodeURIComponent(text)) : ("https://wa.me/?text=" + encodeURIComponent(text));
  }
  function shareMailtoUrl(text, withFare, email) {
    const to = shareCustomerEmail(email != null ? email : shareState.email);
    return "mailto:" + (to || "") + "?subject=" + encodeURIComponent(shareSubject(withFare)) + "&body=" + encodeURIComponent(sharePlain(text));
  }
  function shareSegs(o) {
    if (!o) return [];
    if (o.Segments) return iterSegs(o.Segments);
    if (o.FlightItinerary && o.FlightItinerary.Segments) return iterSegs(o.FlightItinerary.Segments);
    return [];
  }
  function shareDate(p) { return p && p.mo ? prettyWhen(p) + " " + p.y : ""; }
  function sharePlace(node) {
    const code = airportCode(node), city = cityName(node);
    const t = node && node.Airport && node.Airport.Terminal;
    return code + (city && city !== code ? " " + city : "") + (t ? " (Terminal " + t + ")" : "");
  }
  function shareLegText(o, title, fare) {
    const segs = shareSegs(o);
    if (!segs.length) return "";
    const a = segs[0], b = segs[segs.length - 1];
    const dep = whenParts(depT(a)), arr = whenParts(arrT(b));
    const plus = daySpan(dep, arr);
    const mins = segs.reduce((s, x) => s + Number(x.Duration || x.AccumulatedDuration || 0), 0);
    const stops = segs.length - 1;
    const via = segs.slice(0, -1).map((x) => airportCode(x.Destination)).filter(Boolean).join(", ");
    const flights = segs.map((x) => {
      const al = x.Airline || {};
      return ((al.AirlineName || "") + " " + (al.AirlineCode || "") + " " + (al.FlightNumber || "")).replace(/\s+/g, " ").trim();
    }).filter(Boolean);
    const bagSeg = segs.find((x) => x.Baggage || x.CabinBaggage) || {};
    const lines = [];
    if (title) lines.push("*" + title + "*");
    lines.push("✈ " + (flights.length > 1 ? flights.join(" + ") : (flights[0] || airlineName(o) || "")));
    lines.push(sharePlace(a.Origin) + " → " + sharePlace(b.Destination));
    lines.push("Date: " + shareDate(dep));
    lines.push("Departure: " + hhmm(depT(a)) + "   Arrival: " + hhmm(arrT(b)) + (plus > 0 ? " (+" + plus + " day" + (plus > 1 ? "s" : "") + ", " + shareDate(arr) + ")" : ""));
    lines.push("Duration: " + (durationText(mins) || "As per airline") + " · " + (stops ? stops + " stop" + (stops > 1 ? "s" : "") + (via ? " via " + via : "") : "Non-stop"));
    if (stops) segs.forEach((x) => {
      const al = x.Airline || {};
      lines.push("   • " + ((al.AirlineCode || "") + " " + (al.FlightNumber || "")).trim() + ": " + airportCode(x.Origin) + " " + hhmm(depT(x)) + " → " + airportCode(x.Destination) + " " + hhmm(arrT(x)));
    });
    const bags = [bagSeg.Baggage ? "Check-in " + bagSeg.Baggage : "", bagSeg.CabinBaggage ? "Cabin " + bagSeg.CabinBaggage : ""].filter(Boolean);
    if (bags.length) lines.push("Baggage: " + bags.join(" · "));
    if (fare != null) lines.push("Fare: " + inr(fare));
    return lines.join("\n");
  }
  // Which flights to share on the current screen. Returns { legs: [{ o, title, fare }], total, pnr } or null.
  function shareContext() {
    const step = (document.querySelector(".step:not([hidden])") || {}).dataset?.step || "";
    const split = isSplitResults();
    if (step === "results") {
      if (split) {
        const sp = state.splitPick || {};
        const legs = [];
        if (sp.ob) legs.push({ o: sp.ob.r, title: "ONWARD FLIGHT", fare: resTotal(sp.ob.r) });
        if (sp.ib) legs.push({ o: sp.ib.r, title: "RETURN FLIGHT", fare: resTotal(sp.ib.r) });
        if (!legs.length) return { legs: [], hint: "Choose an onward flight, or onward and return, to share the itinerary." };
        if (legs.length === 1) legs[0].title = "";
        return { legs, total: legs.reduce((n, l) => n + l.fare, 0) };
      }
      const ow = shareState.oneWay;
      if (!ow || !(state.viewGroups || []).some((g) => g.indexOf(ow) >= 0)) return { legs: [], hint: "Tap a fare on a flight to share its itinerary." };
      return { legs: [{ o: ow, title: "", fare: resTotal(ow) }], total: resTotal(ow) };
    }
    if (step === "quote" || step === "review" || step === "pax" || step === "ssr" || step === "pay") {
      const q = state.quote || state.chosen;
      if (!q) return null;
      if (state.returnQuote) {
        const f1 = legCustomerTotal(q), f2 = legCustomerTotal(state.returnQuote);
        return { legs: [{ o: q, title: "ONWARD FLIGHT", fare: f1 }, { o: state.returnQuote, title: "RETURN FLIGHT", fare: f2 }], total: Math.round(charges().total) };
      }
      return { legs: [{ o: q, title: "", fare: Math.round(charges().total) }], total: Math.round(charges().total) };
    }
    if (step === "confirm") {
      const bk = state.booking;
      if (!bk || !shareSegs(bk).length) return null;
      const legs = [{ o: bk, title: state.returnBooking ? "ONWARD FLIGHT" : "", fare: null, pnr: state.pnr || bk.PNR || "" }];
      if (state.returnBooking) {
        const rt = (state.splitBookings || []).find((x) => x.leg === "Return") || {};
        legs.push({ o: state.returnBooking, title: "RETURN FLIGHT", fare: null, pnr: rt.pnr || state.returnBooking.PNR || "" });
      }
      const paid = Number(state.paidAmount);
      const total = Number.isFinite(paid) && paid > 0 ? paid : Math.round(charges().total);
      return { legs, total, confirmed: true };
    }
    return null;
  }
  function shareItineraryText(withFare) {
    const c = shareContext();
    if (!c || !c.legs.length) return "";
    const s = state.search || {};
    const both = c.legs.length > 1;
    const out = [];
    out.push("*" + (c.confirmed ? "Flight Booking Itinerary" : "Flight Itinerary") + " – Sarvadhara Travels*");
    const route = [s.origin, s.dest].filter(Boolean).join(both ? " ⇄ " : " → ");
    const pax = s.adults ? paxSummary(s) : "";
    if (route || pax) out.push([route, pax].filter(Boolean).join(" · "));
    c.legs.forEach((l) => {
      out.push("");
      let t = shareLegText(l.o, l.title, withFare && both && !c.confirmed ? l.fare : null);
      if (l.pnr) t += "\nPNR: " + l.pnr;
      out.push(t);
    });
    if (withFare && c.total != null) {
      out.push("");
      out.push("*" + (c.confirmed ? "Total paid: " : both ? "Total fare (both flights): " : "Total fare: ") + inr(c.total) + "*");
      if (!c.confirmed) out.push("Fare is subject to availability at the time of booking.");
    }
    out.push("");
    out.push("For booking or any help, please contact us:");
    out.push("Sarvadhara Travels");
    out.push("+91 99402 99543");
    out.push("info@sarvadharatravels.in");
    return out.join("\n").replace(/\n{3,}/g, "\n\n");
  }
  function shareSubject(withFare) {
    const c = shareContext();
    const s = state.search || {};
    const both = c && c.legs.length > 1;
    return "Flight Itinerary" + (s.origin && s.dest ? " " + s.origin + (both ? " - " : " - ") + s.dest + (both ? " - " + s.origin : "") : "") + " | Sarvadhara Travels";
  }
  function sharePlain(text) { return text.replace(/\*/g, ""); }
  function sharePanelHtml(id) {
    return '<section class="sv-share" id="' + id + '" data-share-panel hidden aria-label="Share flight itinerary">' +
      '<div class="sv-share-title"><b>Share flight itinerary</b><small>Admin Wallet Mode</small></div>' +
      '<div class="sv-share-fare" role="group" aria-label="Fare in the shared itinerary">' +
      '<button type="button" data-share-fare="with" aria-pressed="true">With fare</button>' +
      '<button type="button" data-share-fare="without" aria-pressed="false">Without fare</button></div>' +
      shareContactFieldsHtml() +
      '<div class="sv-share-actions">' +
      '<button type="button" class="sv-share-wa" data-share-go="wa">Share via WhatsApp</button>' +
      '<button type="button" class="sv-share-mail" data-share-go="mail">Share via Email</button>' +
      '<button type="button" class="sv-share-copy" data-share-go="copy">Copy Itinerary</button></div>' +
      '<p class="sv-share-hint" data-share-hint aria-live="polite"></p>' +
      '<details class="sv-share-preview"><summary>Preview itinerary</summary><pre data-share-preview></pre></details>' +
      '</section>';
  }
  function ensureSharePanels() {
    const put = (id, host, where) => {
      if (!host || document.getElementById(id)) return;
      host.insertAdjacentHTML(where, sharePanelHtml(id));
    };
    put("adminShareResults", $("resultList"), "beforebegin");
    put("adminShareQuote", $("quoteCard"), "afterend");
    put("adminShareReview", $("reviewBox"), "afterend");
    put("adminShareConfirm", $("boardPass"), "afterend");
  }
  function paintSharePanels() {
    ensureSharePanels();
    try { phoneResultsOrder(); } catch (e) {}
    const admin = deskActive();
    const step = (document.querySelector(".step:not([hidden])") || {}).dataset?.step || "";
    const c = admin ? shareContext() : null;
    document.querySelectorAll("[data-share-panel]").forEach((p) => {
      const mine = { adminShareResults: "results", adminShareQuote: "quote", adminShareReview: "review", adminShareConfirm: "confirm" }[p.id];
      const on = admin && mine === step && !!c;
      p.hidden = !on;
      if (!on) return;
      const ready = c.legs.length > 0;
      p.querySelectorAll("[data-share-fare]").forEach((b) => { const on2 = (b.dataset.shareFare === "with") === shareState.withFare; b.classList.toggle("on", on2); b.setAttribute("aria-pressed", on2 ? "true" : "false"); });
      p.querySelectorAll("[data-share-go]").forEach((b) => { b.disabled = !ready; });
      const hint = p.querySelector("[data-share-hint]");
      if (hint && !hint.dataset.flash) hint.textContent = ready ? (c.legs.length > 1 ? "Onward and return flights will be shared together." : "1 flight will be shared.") + (shareState.withFare ? " Fare included." : " No fare included.") : (c.hint || "Choose a flight to share its itinerary.");
      const pre = p.querySelector("[data-share-preview]");
      if (pre) pre.textContent = ready ? sharePlain(shareItineraryText(shareState.withFare)) : "";
      fillShareContactFields();
    });
    // Split onward + return bar: compact share controls for Admin Wallet Mode.
    const bar = document.getElementById("splitReturnBar");
    if (bar) {
      let box = bar.querySelector("[data-share-split]");
      const show = admin && !bar.hidden && step === "results";
      if (show && !box) {
        box = document.createElement("div");
        box.setAttribute("data-share-split", "");
        box.className = "sv-share-split";
        box.innerHTML = '<button type="button" class="sv-share-toggle" data-share-toggle aria-expanded="false">Share</button><span class="sv-share-split-label">Share itinerary:</span>' +
          '<span class="sv-share-fare" role="group" aria-label="Fare in the shared itinerary"><button type="button" data-share-fare="with">With fare</button><button type="button" data-share-fare="without">Without fare</button></span>' +
          shareContactFieldsHtml() +
          '<button type="button" class="sv-share-wa" data-share-go="wa">WhatsApp</button>' +
          '<button type="button" class="sv-share-mail" data-share-go="mail">Email</button>' +
          '<button type="button" class="sv-share-copy" data-share-go="copy">Copy</button>';
        bar.firstElementChild.appendChild(box);
      }
      if (box) {
        box.hidden = !show;
        if (show) {
          const ready = !!c && c.legs.length > 0;
          box.querySelectorAll("[data-share-fare]").forEach((b) => { const on2 = (b.dataset.shareFare === "with") === shareState.withFare; b.classList.toggle("on", on2); b.setAttribute("aria-pressed", on2 ? "true" : "false"); });
          box.querySelectorAll("[data-share-go]").forEach((b) => { b.disabled = !ready; });
          fillShareContactFields();
          document.body.style.paddingBottom = "220px";
        }
      }
    }
  }
  function shareFlash(from, msg) {
    const host = from.closest("[data-share-panel]") || from.closest("#splitReturnBar");
    const hint = host && (host.querySelector("[data-share-hint]") || document.getElementById("splitReturnText"));
    if (!hint) return;
    const prev = hint.innerHTML;
    hint.dataset.flash = "1";
    hint.textContent = msg;
    setTimeout(() => { delete hint.dataset.flash; if (host.closest && host.matches("[data-share-panel]")) paintSharePanels(); else hint.innerHTML = prev; }, 2200);
  }
  document.addEventListener("input", (e) => {
    const phone = e.target.closest && e.target.closest("[data-share-phone]");
    const email = e.target.closest && e.target.closest("[data-share-email]");
    if (phone) {
      shareState.phone = phone.value;
      shareState.phoneTouched = true;
      document.querySelectorAll("[data-share-phone]").forEach((el) => { if (el !== phone) el.value = shareState.phone; });
    }
    if (email) {
      shareState.email = email.value;
      shareState.emailTouched = true;
      document.querySelectorAll("[data-share-email]").forEach((el) => { if (el !== email) el.value = shareState.email; });
    }
  });
  document.addEventListener("click", (e) => {
    const st = e.target.closest("[data-share-toggle]");
    if (st) {
      const box = st.closest("[data-share-split]");
      const open = !box.classList.contains("open");
      box.classList.toggle("open", open);
      st.setAttribute("aria-expanded", open ? "true" : "false");
      st.textContent = open ? "Close share" : "Share";
      return;
    }
    const sb = e.target.closest("#flightSortBar [data-sort]");
    if (sb) {
      const sel = $("flightSort");
      if (sel && sel.value !== sb.dataset.sort) { sel.value = sb.dataset.sort; sel.dispatchEvent(new Event("change")); }
      syncSortButtons();
      return;
    }
    const fb = e.target.closest("[data-share-fare]");
    if (fb) { shareState.withFare = fb.dataset.shareFare === "with"; paintSharePanels(); return; }
    const go = e.target.closest("[data-share-go]");
    if (!go || !deskActive()) return;
    const text = shareItineraryText(shareState.withFare);
    if (!text) return;
    const kind = go.dataset.shareGo;
    readShareContactFrom(go);
    if (kind === "wa") {
      window.open(shareWhatsAppUrl(text), "_blank", "noopener");
    } else if (kind === "mail") {
      window.location.href = shareMailtoUrl(text, shareState.withFare);
    } else if (kind === "copy") {
      const plain = sharePlain(text);
      const done = () => shareFlash(go, "Itinerary copied.");
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(plain).then(done, () => shareFlash(go, "Could not copy. Please use Preview itinerary."));
      else { try { const ta = document.createElement("textarea"); ta.value = plain; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); done(); } catch (err) { shareFlash(go, "Could not copy."); } }
    }
  });
  // Remember the fare tapped on a one-way result so the admin can share it before booking.
  document.addEventListener("change", (e) => {
    const rd = e.target.closest && e.target.closest('#resultList .frow input[type="radio"]');
    if (!rd) return;
    const card = rd.closest(".fcard");
    const gi = Number(card && card.dataset.card), k = Number(rd.value);
    const g = (state.viewGroups || [])[gi];
    if (g && g[k] && !isSplitResults()) shareState.oneWay = g[k];
    setTimeout(paintSharePanels, 0);
  });
  document.addEventListener("click", (e) => {
    if (e.target.closest && e.target.closest("#resultList [data-pick], #fmCols [data-fmpick], #splitReturnGo")) setTimeout(paintSharePanels, 0);
  });
  window.addEventListener("sv-desk-ready", () => setTimeout(paintSharePanels, 0));

  /* ---------- Customer confirmation: send this booking on WhatsApp or by email ---------- */
  const customerSendState = { phone: "+91", email: "", phoneTouched: false, emailTouched: false, busy: false };
  function customerSendReady() {
    if (window.SV_TICKET_REPRINT_PAGE || document.body.classList.contains("sv-reprint-view")) return false;
    if (deskActive()) return false;
    const step = (document.querySelector(".step:not([hidden])") || {}).dataset?.step || "";
    if (step !== "confirm") return false;
    if (state.group) return !!(state.group.ok || (state.group.pnrs || []).length);
    return !!(state.pnr || (state.booking && (state.booking.PNR || (state.booking.FlightItinerary && state.booking.FlightItinerary.PNR))));
  }
  function customerItineraryText() {
    const shared = shareItineraryText(true);
    if (shared) return shared;
    const s = state.search || {};
    const g = state.group || {};
    const paid = Number(state.paidAmount);
    const lines = ["*Flight Booking Itinerary – Sarvadhara Travels*"];
    const route = [s.origin, s.dest].filter(Boolean).join(" → ");
    if (route) lines.push(route);
    (g.pnrs || []).forEach((p) => { if (p) lines.push("PNR: " + p); });
    if (Number.isFinite(paid) && paid > 0) lines.push("*Total paid: " + inr(paid) + "*");
    lines.push("");
    lines.push("For booking or any help, please contact us:");
    lines.push("Sarvadhara Travels");
    lines.push("+91 99402 99543");
    lines.push("info@sarvadharatravels.in");
    return lines.join("\n");
  }
  function fillCustomerSendFields() {
    const known = knownShareContact();
    if (!customerSendState.phoneTouched) customerSendState.phone = known.phone || customerSendState.phone || "+91";
    if (!customerSendState.emailTouched) customerSendState.email = known.email || customerSendState.email || "";
    const phone = $("custSendPhone"), email = $("custSendEmail");
    if (phone && document.activeElement !== phone) phone.value = customerSendState.phone || "+91";
    if (email && document.activeElement !== email) email.value = customerSendState.email || "";
  }
  function customerSendHint(msg) {
    const hint = $("custSendHint");
    if (hint) hint.textContent = msg || "";
  }
  function ensureCustomerSendPanel() {
    const host = $("boardPass");
    if (!host || $("customerSendPanel")) return;
    host.insertAdjacentHTML("afterend",
      '<section class="sv-share sv-cust-send no-print" id="customerSendPanel" hidden aria-label="Send your e-ticket">' +
      '<div class="sv-share-title"><b>Send your e-ticket</b><small>This booking</small></div>' +
      '<div class="sv-share-to">' +
      '<label>Mobile number <small>with country code</small><input type="tel" id="custSendPhone" inputmode="tel" autocomplete="tel" placeholder="+91 98765 43210" value="+91" /></label>' +
      '<label>Email<input type="email" id="custSendEmail" autocomplete="email" placeholder="your email" /></label>' +
      '</div>' +
      '<div class="sv-share-actions">' +
      '<button type="button" class="sv-share-wa" id="custSendWa">Send on WhatsApp</button>' +
      '<button type="button" class="sv-share-mail" id="custSendMail">Send by email</button>' +
      '</div>' +
      '<p class="sv-share-hint" id="custSendHint" aria-live="polite"></p>' +
      '</section>');
    $("custSendPhone")?.addEventListener("input", () => { customerSendState.phone = $("custSendPhone").value; customerSendState.phoneTouched = true; });
    $("custSendEmail")?.addEventListener("input", () => { customerSendState.email = $("custSendEmail").value; customerSendState.emailTouched = true; });
    $("custSendWa")?.addEventListener("click", () => {
      fillCustomerSendFields();
      const phone = ($("custSendPhone") && $("custSendPhone").value) || customerSendState.phone;
      if (!shareWaDigits(phone)) { customerSendHint("Please enter a valid mobile number with country code."); return; }
      const text = customerItineraryText();
      if (!text) { customerSendHint("The itinerary is not ready to send yet."); return; }
      window.open(shareWhatsAppUrl(text, phone), "_blank", "noopener");
      customerSendHint("WhatsApp will open with this booking itinerary.");
    });
    $("custSendMail")?.addEventListener("click", async () => {
      if (customerSendState.busy) return;
      fillCustomerSendFields();
      const to = shareCustomerEmail(($("custSendEmail") && $("custSendEmail").value) || customerSendState.email);
      if (!to) { customerSendHint("Please enter a valid email address."); return; }
      const text = customerItineraryText();
      const fallback = () => { window.location.href = shareMailtoUrl(text, true, to); };
      const orderId = state.paidOrderId || (state.payment && state.payment.orderId) || "";
      const sendToken = state.sendToken || "";
      if (!orderId || !sendToken) {
        customerSendHint("Direct email is available right after this booking is confirmed. You can still send it from your email app.");
        fallback();
        return;
      }
      customerSendState.busy = true;
      customerSendHint("Sending your e-ticket…");
      try {
        const idem = (crypto.randomUUID && crypto.randomUUID()) || ("send-" + Date.now());
        const res = await api("/ticket-send/email", { order_id: orderId, sendToken, to, idempotencyKey: idem });
        if (res.ok) customerSendHint("E-ticket emailed to " + (res.to || to) + ".");
        else {
          customerSendHint((res.error || "The e-ticket could not be emailed just now.") + (res.fallback === "mailto" || res.notConfigured ? " Opening your email app instead." : ""));
          if (res.fallback === "mailto" || res.notConfigured) fallback();
        }
      } catch (e) {
        customerSendHint("The e-ticket could not be emailed just now. Opening your email app instead.");
        fallback();
      } finally {
        customerSendState.busy = false;
      }
    });
  }
  function paintCustomerSendPanel() {
    ensureCustomerSendPanel();
    const panel = $("customerSendPanel");
    if (!panel) return;
    const on = customerSendReady();
    panel.hidden = !on;
    if (!on) return;
    fillCustomerSendFields();
    if (!$("custSendHint").dataset.keep) customerSendHint("WhatsApp opens on this phone. Email is sent from Sarvadhara Travels.");
  }


  /* ---------- Saved e-ticket reprint (Manage booking, Admin Booking History, offline) ---------- */
  function quoteFromSavedLeg(leg, cabin) {
    const it = leg.itinerary || {};
    const fam = leg.fareFamily || fareFamilyFromItin(it);
    return { Segments: it.Segments || [], FareClassification: fam ? { Type: fam } : it.FareClassification, ResultFareType: it.ResultFareType || "",
      AirlineRemark: it.AirlineRemark || "", IsRefundable: it.NonRefundable === undefined ? undefined : !it.NonRefundable, cabinHint: cabin || "" };
  }
  function applySavedTickets(t) {
    const legs = (t && Array.isArray(t.legs)) ? t.legs.filter((l) => l && l.itinerary) : [];
    if (!legs.length) return false;
    const onward = legs.find((l) => l.leg !== "Return") || legs[0];
    const ret = legs.find((l) => l !== onward && l.leg === "Return") || null;
    state.group = null;
    state.savedTicketView = true;
    state.booking = onward.itinerary; state.pnr = onward.pnr || onward.itinerary.PNR || ""; state.bookingId = onward.bookingId || onward.itinerary.BookingId || "";
    state.ticketed = true;
    state.paidAmount = t.paid != null ? Number(t.paid) : null;
    state.payQuote = { display: t.display || {}, total: t.bookedAmount };
    state.payMethod = t.wallet ? "wallet" : (state.paidAmount != null ? "razorpay" : "");
    state.quote = quoteFromSavedLeg(onward, t.cabin); state.chosen = state.quote;
    state.savedFareFamily = onward.fareFamily || "";
    state.bookedRules = Array.isArray(onward.rules) && onward.rules.length ? onward.rules : null;
    state.fareRules = onward.ruleDoc || null;
    state.returnBooking = ret ? ret.itinerary : null;
    state.returnPnr = ret ? ret.pnr : "";
    state.savedReturnFareFamily = ret ? (ret.fareFamily || "") : "";
    state.savedReturnRules = ret && Array.isArray(ret.rules) ? ret.rules : null;
    state.returnQuote = ret ? quoteFromSavedLeg(ret, t.cabin) : null; state.returnChosen = state.returnQuote;
    state.returnFareRules = ret ? (ret.ruleDoc || null) : null;
    state.returnMissing = !!t.returnMissing;
    state.splitBookings = null; state.gst = null;
    const gp = onward.itinerary && (onward.itinerary.Passenger || []).find((x) => x && x.GSTNumber);
    if (gp) state.gst = { GSTNumber: gp.GSTNumber, GSTCompanyName: gp.GSTCompanyName || "", GSTCompanyAddress: gp.GSTCompanyAddress || "" };
    renderPass();
    return true;
  }
  function reprintButtonsHtml(admin) {
    const b = (id, label, cls) => '<button type="button" class="' + cls + '" data-reprint="' + id + '">' + label + '</button>';
    return admin
      ? b("pf", "Print with fare", "cta") + b("pn", "Print without fare", "ghost") + b("df", "Download with fare", "cta") + b("dn", "Download without fare", "ghost")
      : b("p", "Print ticket", "ghost") + b("d", "Download PDF", "cta");
  }

  function adminReprintBarHtml(opts) {
    const email = esc((opts && opts.customerEmail) || "");
    return '<div class="admin-et-bar no-print" id="adminReprintBar">' +
      '<div class="admin-et-bar-row">' +
        '<div class="admin-et-pills" role="radiogroup" aria-label="Ticket view">' +
          '<button type="button" class="admin-et-pill is-on" data-fare="with" aria-pressed="true">With Fare</button>' +
          '<button type="button" class="admin-et-pill" data-fare="without" aria-pressed="false">Without Fare</button>' +
        '</div>' +
        '<label class="admin-et-dgr"><input type="checkbox" id="reprintOptDgr" checked /> Include DGR (Dangerous Goods) rules</label>' +
      '</div>' +
      '<div class="admin-et-bar-row">' +
        '<button type="button" class="cta" id="reprintPrint">Print</button>' +
        '<button type="button" class="cta" id="reprintPdf">Download PDF</button>' +
        '<label class="admin-et-email">Email to customer <input type="email" id="reprintEmailTo" value="' + email + '" autocomplete="email" /></label>' +
        '<button type="button" class="ghost" id="reprintEmail">Email to Customer</button>' +
        '<a class="ghost admin-et-back" href="/admin-desk/">Back to Wallet History</a>' +
      '</div>' +
      '<p class="admin-et-msg" id="reprintEmailStatus" aria-live="polite"></p>' +
    '</div>';
  }
  function bindAdminReprintBar(box, opts) {
    const bar = box.querySelector("#adminReprintBar");
    if (!bar) return;
    const apply = () => {
      const without = bar.querySelector('[data-fare="without"]').classList.contains("is-on");
      const dgr = bar.querySelector("#reprintOptDgr");
      setFareHidden(without);
      setDgrHidden(!(dgr && dgr.checked));
    };
    bar.querySelectorAll("[data-fare]").forEach((btn) => btn.addEventListener("click", () => {
      bar.querySelectorAll("[data-fare]").forEach((b) => {
        const on = b === btn;
        b.classList.toggle("is-on", on);
        b.setAttribute("aria-pressed", on ? "true" : "false");
      });
      apply();
    }));
    bar.querySelector("#reprintOptDgr").addEventListener("change", apply);
    bar.querySelector("#reprintPrint").addEventListener("click", async () => { apply(); await printTicketWhenReady(); });
    bar.querySelector("#reprintPdf").addEventListener("click", async () => {
      apply();
      try { await downloadTicketPdf(); }
      catch (e) { const er = box.querySelector(".sv-reprint-err"); if (er) er.textContent = "The PDF could not be prepared just now. Please use Print instead."; }
    });
    bar.querySelector("#reprintEmail").addEventListener("click", async () => {
      const st = bar.querySelector("#reprintEmailStatus");
      const to = (bar.querySelector("#reprintEmailTo").value || "").trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) { st.textContent = "Please enter the customer email address before sending."; return; }
      const orderId = (opts && opts.orderId) || state.reprintOrderId || "";
      if (!orderId) { st.textContent = "Booking reference is not available for email."; return; }
      const desk = (window.SVDesk && window.SVDesk.ready) ? await window.SVDesk.ready : null;
      if (!desk || !desk.active || !desk.token) { st.textContent = "Please sign in to the Admin Desk to email this ticket."; return; }
      const includeFare = bar.querySelector('[data-fare="with"]').classList.contains("is-on");
      const includeDgr = !!bar.querySelector("#reprintOptDgr").checked;
      if (!window.confirm("Email this e-ticket to " + to + " (" + (includeFare ? "with fare" : "without fare") + ", " + (includeDgr ? "with DGR rules" : "without DGR rules") + ")?")) return;
      st.textContent = "Sending customer e-ticket…";
      try {
        const res = await api("/admin-desk/resend-email", { adminToken: desk.token, order_id: orderId, to: to, includeFare: includeFare, includeDgr: includeDgr });
        st.textContent = res.ok ? ("E-ticket emailed to " + (res.to || to) + " (" + (includeFare ? "with fare" : "without fare") + ", " + (includeDgr ? "with DGR rules" : "without DGR rules") + ").") : ("Could not send email: " + (res.error || "error"));
      } catch (e) { st.textContent = "Could not send email right now."; }
    });
    apply();
  }
  function splitContactTextForPdf(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach((node) => {
      const t = node.nodeValue || "";
      if (!/[@+]/.test(t) || !node.parentNode) return;
      const frag = document.createDocumentFragment();
      let buf = "";
      const flush = () => { if (buf) { frag.appendChild(document.createTextNode(buf)); buf = ""; } };
      for (const ch of t) {
        if (ch === "@" || ch === "+") {
          flush();
          const sp = document.createElement("span");
          sp.textContent = ch;
          frag.appendChild(sp);
        } else buf += ch;
      }
      flush();
      node.parentNode.replaceChild(frag, node);
    });
  }

  // Renders the saved e-ticket into box (an element that contains #boardPass and a button row .sv-reprint-btns).
  async function renderSavedTicketInto(box, tickets, opts) {
    opts = opts || {};
    const admin = !!opts.admin;
    box.innerHTML = (admin ? adminReprintBarHtml(opts) : '') + '<div class="pass" id="boardPass"></div>' + (admin ? '' : '<div class="sv-reprint-btns mb-btns no-print">' + reprintButtonsHtml(false) + '</div>') + '<p class="form-err sv-reprint-err" aria-live="polite"></p>';
    if (!applySavedTickets(tickets)) { box.innerHTML = '<p class="form-err">The saved e-ticket is not available for this booking.</p>'; return false; }
    if (opts.hideFare && !admin) setFareHidden(true);
    if (admin) bindAdminReprintBar(box, opts);
    box.querySelectorAll("[data-reprint]").forEach((btn) => btn.addEventListener("click", async () => {
      const k = btn.dataset.reprint;
      const hide = k === "pn" || k === "dn";
      const pdf = k === "df" || k === "dn" || k === "d";
      setFareHidden(hide);
      try { if (pdf) await downloadTicketPdf(); else await printTicketWhenReady(); }
      catch (e) { const er = box.querySelector(".sv-reprint-err"); if (er) er.textContent = "The PDF could not be prepared just now. Please use Print instead."; }
      finally { setTimeout(() => setFareHidden(!!opts.hideFare && !admin), pdf ? 0 : 800); }
    }));
    return true;
  }
  window.SVSavedTicket = { render: renderSavedTicketInto, apply: applySavedTickets };
  // flights.html?reprint=<order id> : Admin Booking History opens a saved wallet booking e-ticket here (Admin Desk sign-in required).
  async function openReprintFromHistory() {
    let orderId = "";
    try { orderId = new URLSearchParams(location.search).get("reprint") || ""; } catch (e) {}
    if (!orderId) return;
    const desk = (window.SVDesk && window.SVDesk.ready) ? await window.SVDesk.ready : { active: false, token: "" };
    const step = $("step-confirm");
    if (!step) return;
    showStep("confirm");
    document.body.classList.add("sv-reprint-view");
    const note = $("confirmErr");
    if (!desk || !desk.active || !desk.token) {
      $("confirmTitle").textContent = "Saved e-ticket";
      if (note) note.innerHTML = 'Please <a href="admin-desk/">sign in to the Admin Desk</a> to open saved tickets from Booking History.';
      return;
    }
    $("confirmTitle").textContent = "Saved e-ticket";
    $("sarathiFarewell").hidden = true;
    if (note) note.textContent = "Loading the saved e-ticket…";
    let res = {};
    try {
      const r = await fetch(API + "/admin-desk/ticket", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ order_id: orderId, adminToken: desk.token }) });
      res = await r.json().catch(() => ({}));
    } catch (e) { res = {}; }
    if (!res || !res.ok || !res.tickets) { if (note) note.textContent = (res && (res.error || res.message)) || "The saved e-ticket could not be opened just now."; return; }
    if (note) note.textContent = "";
    const holder = document.createElement("div");
    holder.id = "reprintHolder";
    $("boardPass").replaceWith(holder);
    state.reprintOrderId = orderId;
    state.savedCustomerContact = {
      email: res.customerEmail || (res.tickets && res.tickets.customerEmail) || (res.contact && res.contact.email) || "",
      phone: res.customerPhone || (res.tickets && res.tickets.customerPhone) || (res.contact && res.contact.phone) || ""
    };
    shareState.phoneTouched = false;
    shareState.emailTouched = false;
    await renderSavedTicketInto(holder, res.tickets, { admin: true, orderId: orderId, customerEmail: res.customerEmail || (res.tickets && res.tickets.customerEmail) || "" });
    try { paintSharePanels(); } catch (e) {}
    $("confirmTitle").textContent = "Your e-ticket is ready";
    if ($("sarathiFarewell")) $("sarathiFarewell").hidden = true;
    $("releaseBtn").hidden = true;
  }

  window.__svPreview = { applySavedTickets, state, splitGroup, charges, feeRule, renderPay, renderReview, renderPass, showStep, showLoading, hideLoading, paxTemplate, shareItineraryText, shareWhatsAppUrl, shareMailtoUrl, shareWaDigits, knownShareContact, shareState, customerItineraryText, customerSendState, paintCustomerSendPanel };
  boot();
})();

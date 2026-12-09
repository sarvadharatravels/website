(() => {
  const API = (document.querySelector('meta[name="tbo-api"]')?.content || "/api").replace(/\/$/, "");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (id) => document.getElementById(id);
  const STEPS = ["search", "results", "quote", "ssr", "pax", "review", "pay", "confirm"];
  const STEP_LABELS = { search: "Route", results: "Flights", quote: "Fare", ssr: "Extras", pax: "Passengers", review: "Confirm", pay: "Pay", confirm: "PNR" };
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
    ["DXB","Dubai"],["AUH","Abu Dhabi"],["SHJ","Sharjah"],["DOH","Doha"],["BAH","Bahrain"],["RUH","Riyadh"],["JED","Jeddah"],
    ["MCT","Muscat"],["KWI","Kuwait"],["SIN","Singapore"],["KUL","Kuala Lumpur"],["BKK","Bangkok"],["HKG","Hong Kong"],
    ["LHR","London"],["JFK","New York"],["EWR","Newark"],["SFO","San Francisco"],["YYZ","Toronto"],["CDG","Paris"],
    ["FRA","Frankfurt"],["AMS","Amsterdam"],["IST","Istanbul"],["CMB","Colombo"],["MLE","Malé"],["KTM","Kathmandu"],["DAC","Dhaka"]
  ];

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

  function api(path, body, method) {
    const opt = { method: method || (body ? "POST" : "GET"), credentials: "include", headers: { Accept: "application/json" } };
    if (body) { opt.headers["Content-Type"] = "application/json"; opt.body = JSON.stringify(body); }
    return fetch(API + path, opt).then(async (r) => {
      let data = {};
      try { data = await r.json(); } catch {}
      if (r.status === 401 && path !== "/login") {
        throw Object.assign(new Error(data.error || "The test desk could not start a session."), { auth: false, data });
      }
      return Object.assign(data, { _http: r.status });
    });
  }

  function greeting() {
    const h = new Date().getHours();
    if (h < 5) return "Namaste";
    if (h < 12) return "Good morning";
    if (h < 17) return "Good afternoon";
    return "Good evening";
  }
  function showLoading(text) {
    $("loading").hidden = false;
    $("loading").classList.add("scanning");
    $("loadingText").textContent = text || "Sarathi is scanning the skies…";
    $("sarathi").classList.add("busy");
    $("sxPanel")?.classList.add("think");
  }
  function hideLoading() {
    $("loading").hidden = true;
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

  function showStep(name) {
    document.querySelectorAll(".step").forEach((s) => { s.hidden = s.dataset.step !== name; });
    if (name === "login") $("logoutBtn").hidden = true;
    else $("logoutBtn").hidden = !state.user;
    renderTimeline(name);
    window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
    sarathiFor(name);
  }

  function renderTimeline(current) {
    const tl = $("timeline");
    if (current === "login") { tl.innerHTML = ""; return; }
    const idx = STEPS.indexOf(current);
    tl.innerHTML = STEPS.map((s, i) => {
      const cls = s === current ? "on" : i < idx ? "done" : "";
      return `<li class="${cls}"><b><i></i></b>${STEP_LABELS[s]}</li>`;
    }).join("");
  }

  function codeOf(v) {
    if (!v) return "";
    v = String(v).trim().toUpperCase();
    const m = v.match(/\b([A-Z]{3})\b/);
    if (m) return m[1];
    const hit = AIRPORTS.find((a) => a[1].toLowerCase() === v.toLowerCase() || a[0] === v);
    return hit ? hit[0] : v.slice(0, 3);
  }

  function fillAirports() {
    $("airportList").innerHTML = AIRPORTS.map(([c, n]) => `<option value="${c} — ${n}"></option>`).join("");
  }

  function defaultDates() {
    const d = new Date(); d.setDate(d.getDate() + 14);
    const r = new Date(d); r.setDate(r.getDate() + 5);
    const iso = (x) => x.toISOString().slice(0, 10);
    $("departInput").min = new Date().toISOString().slice(0, 10);
    $("departInput").value = iso(d);
    $("returnInput").value = iso(r);
  }

  function tripType() {
    return Number(document.querySelector('[name="journeyType"]:checked')?.value || 2);
  }

  function syncTripType() {
    const jt = tripType();
    $("returnWrap").hidden = jt === 1;
    $("returnInput").required = jt !== 1;
    $("arcFrom").textContent = codeOf($("originInput").value) || "MAA";
    $("arcTo").textContent = codeOf($("destInput").value) || "DEL";
  }

  async function ensureSession() {
    try {
      const s = await api("/session");
      if (s.ok) {
        state.user = s.user;
        $("logoutBtn").hidden = false;
        if (s.traceAt) startTraceClock(s.traceAt, s.traceTtlMs);
        return true;
      }
    } catch {}
    return false;
  }

  let traceTimer = 0;
  function startTraceClock(at, ttl) {
    const chip = $("traceChip");
    chip.hidden = false;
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
  function hhmm(t) {
    if (!t) return "";
    const d = new Date(t);
    if (!Number.isNaN(d.getTime())) return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false });
    return String(t).slice(11, 16);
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
  function offered(r) {
    return r?.Fare?.OfferedFare ?? r?.Fare?.PublishedFare ?? 0;
  }

  /* Customer charge layout, same as our tickets: Fare, K3/GST, Fee & Surcharge, Total Amount.
     Our commission is added under Fee & Surcharge. No extra 18%. */
  function fullCounts() { const s = state.search || {}; return { 1: Number(s.adults || 1), 2: Number(s.children || 0), 3: Number(s.infants || 0) }; }
  function perPaxOffered(r) {
    const out = { 1: 0, 2: 0, 3: 0 };
    const total = offered(r);
    const s = state.search || {};
    const sc = { 1: Number(s.adults || 1), 2: Number(s.children || 0), 3: Number(s.infants || 0) };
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
  function countriesOf(r) {
    const set = new Set();
    iterSegs(r.Segments || []).forEach((x) => {
      [x.Origin, x.Destination].forEach((n) => { const c = n && (n.Airport ? n.Airport.CountryCode : n.CountryCode); if (c) set.add(String(c).toUpperCase()); });
    });
    return set;
  }
  function isDomestic(r) { const c = countriesOf(r); return c.size > 0 && [...c].every((x) => x === "IN"); }
  function cabinOf(r) {
    const codes = iterSegs(r.Segments || []).map((x) => Number(x.CabinClass || (x.Airline && x.Airline.CabinClass) || 0)).filter(Boolean);
    const code = codes.length ? Math.max.apply(null, codes) : Number(state.search && state.search.cabin || 2);
    if (code === 6) return "first";
    if (code === 4 || code === 5) return "business";
    if (code === 3) return "premium";
    return "economy";
  }
  function flyingMinutes(r) {
    const trips = {};
    iterSegs(r.Segments || []).forEach((x) => { const t = Number(x.TripIndicator || 1); trips[t] = (trips[t] || 0) + (Number(x.Duration || 0) || 0); });
    const v = Object.values(trips);
    return v.length ? Math.max.apply(null, v) : 0;
  }
  function feeRule(r) {
    if (isDomestic(r)) return { fixed: 500 };
    const cabin = cabinOf(r);
    if (cabin === "first") return { pct: 3, min: 5000, max: 15000 };
    if (cabin === "business") return { pct: 3, min: 3000, max: 10000 };
    if (cabin === "premium") return { pct: 5, min: 1500 };
    const mins = flyingMinutes(r);
    const pct = mins && mins < 240 ? 5 : 8;
    return { pct: pct, min: 1000 };
  }
  function feeForFare(rule, fare) {
    if (rule.fixed) return rule.fixed;
    let v = Math.round(fare * rule.pct / 100);
    if (rule.min && v < rule.min) v = rule.min;
    if (rule.max && v > rule.max) v = rule.max;
    return v;
  }
  function custFare(r) { const f = (r && r.Fare) || {}; const pub = Number(f.PublishedFare || 0), sf = Number(f.ServiceFee || 0), off = Number(f.OfferedFare || 0); let v = pub - sf; if (!(v > 0)) v = pub || off; if (off > 0 && v < off) v = off; return v; }
  function charges() {
    const r = state.quote || state.chosen || {};
    const fare = offered(r);
    const extras = state.extras || 0;
    const rule = feeRule(r);
    const per = perPaxOffered(r);
    const c = fullCounts();
    let fee = 0;
    [1, 2, 3].forEach((t) => {
      if (!c[t]) return;
      fee += feeForFare(rule, per[t]) * c[t];
    });
    return { fare: fare, extras: extras, fee: fee, gst: 0, total: Math.round((fare + extras + fee) * 100) / 100 };
  }
  function displayOf(ch) {
    const r = state.quote || state.chosen || {};
    const fo = r.Fare || {};
    const cf = custFare(r) || offered(r) || 1;
    const ratio = ch.fare / cf;
    const k3 = (fo.TaxBreakup || []).filter((t) => String(t.key || "").toUpperCase() === "K3").reduce((a, t) => a + Number(t.value || 0), 0) * ratio;
    const base = Math.round(Number(fo.BaseFare || 0) * ratio * 100) / 100;
    const k3r = Math.round(k3 * 100) / 100;
    return { fare: base, k3gst: k3r, feeSurcharge: Math.round((ch.fare - base - k3r + ch.fee) * 100) / 100, extras: ch.extras || 0 };
  }
  function chargesHtml(ch) {
    const row = (a, b) => '<div class="pay-row"><span>' + a + "</span><span>" + b + "</span></div>";
    const d = displayOf(ch);
    let h = '<section class="pay-summary" aria-label="Fare breakdown"><p class="eyebrow">Fare breakdown</p>';
    h += row("Fare", inr(d.fare));
    h += row("K3/GST", inr(d.k3gst));
    h += row("Fee &amp; Surcharge", inr(d.feeSurcharge));
    if (d.extras) h += row("Seat / meal / baggage", inr(d.extras));
    h += '<div class="pay-total"><span>Total Amount</span><strong>' + inr(ch.total) + "</strong></div>";
    h += '<p class="conv-note"><strong>*Convenience fees apply</strong></p>';
    h += "</section>";
    return h;
  }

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
    return `https://pics.avs.io/64/64/${encodeURIComponent(code || "XX")}.png`;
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

  function combinedOrSeparate(raw) {
    const results = raw;
    if (Array.isArray(results) && results.length >= 2 && Array.isArray(results[0]) && Array.isArray(results[1])) {
      return { ob: results[0], ib: results[1], combined: [] };
    }
    return { combined: flattenResults(results), ob: [], ib: [] };
  }

  function applyFilters(list) {
    const f = state.filters;
    return list.filter((r) => {
      if (f.lcc && !r.IsLCC) return false;
      if (f.gds && r.IsLCC) return false;
      if (f.direct && !isDirect(r)) return false;
      if (f.refundable && r.IsRefundable === false) return false;
      if (f.corporate && !isCorporate(r)) return false;
      if (f.morning) {
        const first = iterSegs(r.Segments)[0];
        const h = new Date(first?.DepTime || "").getHours();
        if (!(h >= 5 && h < 12)) return false;
      }
      return true;
    });
  }

  function renderLeg(segs) {
    if (!segs || !segs.length) return "";
    const a = segs[0], b = segs[segs.length - 1];
    const mins = segs.reduce((s, x) => s + Number(x.Duration || x.AccumulatedDuration || 0), 0) || "";
    const stops = segs.length - 1;
    return `<div class="leg">
      <div><time>${hhmm(a.DepTime)}</time><small>${airportCode(a.Origin)}</small></div>
      <div><div class="bar"></div><div class="dur">${durationText(mins)}${stops ? " · " + stops + " stop" : " · non-stop"}</div></div>
      <div style="text-align:right"><time>${hhmm(b.ArrTime)}</time><small>${airportCode(b.Destination)}</small></div>
    </div>`;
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

  function renderCard(r, i, pickIndex) {
    const code = airlineOf(r);
    const trips = legsByTrip(r);
    const bag = iterSegs(r.Segments)[0] || {};
    const fareType = fareTypeLabel(r);
    const fareClass = r.FareClassification?.Type && !/^(publish|regular)/i.test(r.FareClassification.Type) && !isCorporate(r) ? r.FareClassification.Type : "";
    return `<article class="fcard" style="--i:${i}">
      ${SEAL("sv-seal--mini")}
      <div>
        <div class="airline">
          <img src="${logo(code)}" alt="" width="28" height="28" onerror="this.style.visibility='hidden'"/>
          <div><strong>${airlineName(r)}</strong> ${code} ${iterSegs(r.Segments).map(s => s.Airline?.FlightNumber).filter(Boolean).join(", ")}
            <span class="pill ${r.IsLCC ? "lcc" : ""}">${r.IsLCC ? "LCC" : "GDS"}</span>
            ${fareType ? `<span class="pill ft">${esc(fareType)}</span>` : ""}
            ${isCorporate(r) ? `<span class="pill corp">Corporate / SME</span>` : ""}
            ${fareClass ? `<span class="pill">${esc(fareClass)}</span>` : ""}
            ${r.IsRefundable ? `<span class="pill">Refundable</span>` : `<span class="pill">Non-refundable</span>`}
          </div>
        </div>
        ${renderLeg(trips[1])}
        ${trips[2] && trips[2].length ? renderLeg(trips[2]) : ""}
        <div class="bags">
          ${bag.Baggage ? `<span>🧳 ${bag.Baggage}</span>` : ""}
          ${bag.CabinBaggage ? `<span>🎒 ${bag.CabinBaggage}</span>` : ""}
        </div>
      </div>
      <div class="price">
        <b>${inr(offered(r))}</b>
        <small>offered fare · UAT</small>
        <button type="button" class="cta" data-pick="${pickIndex}">Select</button>
      </div>
    </article>`;
  }

  function paxSummary(s) {
    const a = Number(s.adults || 1), c = Number(s.children || 0), i = Number(s.infants || 0);
    return [`${a} adult${a === 1 ? "" : "s"}`, c ? `${c} child${c === 1 ? "" : "ren"}` : "", i ? `${i} infant${i === 1 ? "" : "s"}` : ""].filter(Boolean).join(", ");
  }

  function renderResults() {
    const { combined } = state.lists || { combined: state.results };
    let list = combined && combined.length ? combined : state.results;
    list = applyFilters(list);
    $("resultsTitle").textContent = `${list.length} test itinerar${list.length === 1 ? "y" : "ies"}`;
    const s = state.search || {};
    $("resultsLead").textContent = `${s.origin || ""} → ${s.dest || ""} · ${s.dep || ""}${s.ret ? " / " + s.ret : ""} · ${paxSummary(s)}`;
    $("filters").innerHTML = [
      ["lcc", "LCC only"],
      ["gds", "GDS / full service"],
      ["direct", "Non-stop"],
      ["refundable", "Refundable"],
      ["morning", "Morning departures"],
      ["corporate", "Corporate / SME"],
    ].map(([k, l]) => `<button type="button" class="${state.filters[k] ? "on" : ""}" data-filter="${k}">${l}</button>`).join("");
    if (!list.length) {
      $("resultList").innerHTML = `<p class="lead">No flights match these filters. Try clearing a chip, or search again.</p>`;
      return;
    }
    // keep a map from button index to result
    state.viewList = list;
    $("resultList").innerHTML = list.map((r, i) => renderCard(r, i, i)).join("");
  }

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
    // Full-service fare with no airline meal list: offer the standard IATA special meals (sent as Meal {Code, Description}).
    if (!m.mealSegs.length && !m.staticMeals.length && !(state.flags?.isLcc)) {
      m.staticMeals = IATA_MEALS.map(([Code, Description]) => ({ Code, Description, _iata: true }));
    }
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

  function mealLabel(o) {
    const name = (o.AirlineDescription && String(o.AirlineDescription).trim()) || MEAL_NAMES[o.Code] || o.Description || o.Code;
    return `${typeof name === "string" ? titleCase(name) : o.Code} (${o.Code})`;
  }

  function renderSsr() {
    const box = $("ssrBox");
    const m = state.ssrModel = buildSsrModel(state.ssr);
    const pax = ssrTravellers();
    state.ssrSel = [];
    const hasWheel = WHEELCHAIR.some(([c]) => wheelchairService(c));
    const otherServices = m.services.filter((s) => !/^WCH/i.test(String(s.Code)));
    const cards = pax.map((p, i) => {
      const infant = p.PaxType === 3;
      const secs = [];
      // Meals
      const mealBits = [];
      if (!infant) m.mealSegs.forEach((list, si) => {
        mealBits.push(`<label>Meal · ${esc(routeOf(list.find((o) => !isNone(o)) || list[0]))}
          <select data-sr="meal" data-p="${i}" data-s="${si}">
            <option value="">No meal request</option>
            ${list.map((o, oi) => isNone(o) ? "" : `<option value="${oi}">${esc(mealLabel(o))}${priceOf(o) ? " · " + inr(priceOf(o)) : " · included"}</option>`).join("")}
          </select></label>`);
      });
      if (m.staticMeals.length && (!m.mealSegs.length || infant)) {
        const list = infant ? m.staticMeals.filter((o) => /BBML/.test(o.Code)) : m.staticMeals;
        if (list.length) mealBits.push(`<label>Special meal
          <select data-sr="smeal" data-p="${i}">
            <option value="">Standard meal</option>
            ${list.map((o) => `<option value="${esc(o.Code)}">${esc(mealLabel(o))}</option>`).join("")}
          </select><small>Special meals are confirmed by the airline; request at least 24 hours before departure.</small></label>`);
      }
      secs.push(`<div class="sr-sec"><h4>Meal preference</h4>${mealBits.length ? `<div class="sr-grid">${mealBits.join("")}</div>` : `<p class="sr-na">${infant ? "Infants travel on an adult's lap; the airline did not offer an infant meal for this flight." : "The airline did not offer meal choices for this flight."}</p>`}</div>`);
      // Seats
      if (!infant) {
        const seatBits = m.seatSegs.map((seg, si) => {
          const open = seg.seats.filter((s) => !isNone(s) && Number(s.AvailablityType) === 1);
          return `<label>Seat · ${esc(seg.route)}
            <select data-sr="seat" data-p="${i}" data-s="${si}">
              <option value="">Any seat (assigned at check-in)</option>
              ${open.map((s) => `<option value="${esc(s.Code)}">${esc(s.Code)} · ${SEAT_TYPES[s.SeatType] || "Seat"}${priceOf(s) ? " · " + inr(priceOf(s)) : " · free"}</option>`).join("")}
            </select></label>`;
        });
        if (!seatBits.length && m.seatPrefs.length) {
          seatBits.push(`<label>Seat preference<select data-sr="spref" data-p="${i}"><option value="">No preference</option>${m.seatPrefs.map((o) => `<option value="${esc(o.Code)}">${esc(titleCase(o.Description || o.Code))}</option>`).join("")}</select></label>`);
        }
        secs.push(`<div class="sr-sec"><h4>Seat${state.flags?.seatMandatory ? " (required)" : ""}</h4>${seatBits.length ? `<div class="sr-grid">${seatBits.join("")}</div>` : `<p class="sr-na">Seat selection is not offered for this flight online.</p>`}</div>`);
      }
      // Baggage
      if (!infant) {
        const bagBits = m.bagWays.map((list, wi) => `<label>Extra baggage · ${esc(routeOf(list.find((o) => !isNone(o)) || list[0]))}
          <select data-sr="bag" data-p="${i}" data-s="${wi}">
            <option value="">No extra baggage</option>
            ${list.map((o, oi) => isNone(o) ? "" : `<option value="${oi}">+${esc(o.Weight)} kg${o.Text && !/^UPTO/i.test(o.Text) ? " · " + esc(o.Text) : ""} · ${inr(priceOf(o))}</option>`).join("")}
          </select></label>`);
        secs.push(`<div class="sr-sec"><h4>Extra baggage</h4>${bagBits.length ? `<div class="sr-grid">${bagBits.join("")}</div>` : `<p class="sr-na">Extra baggage is not sold online for this flight.</p>`}</div>`);
      }
      // Assistance
      const wheel = `<label>Wheelchair assistance
          <select data-sr="wch" data-p="${i}" ${hasWheel ? "" : "disabled"}>
            <option value="">Not needed</option>
            ${WHEELCHAIR.map(([c, t]) => wheelchairService(c) ? `<option value="${c}">${c} · ${esc(t)}${priceOf(wheelchairService(c)) ? " · " + inr(priceOf(wheelchairService(c))) : ""}</option>` : "").join("")}
          </select>${hasWheel ? "" : `<small>The airline has not offered wheelchair requests through the booking system for this flight.</small>`}</label>`;
      const others = !infant && otherServices.length ? `<div class="sr-checks">${otherServices.map((s, k) => `<label><input type="checkbox" data-sr="svc" data-p="${i}" data-k="${m.services.indexOf(s)}" /> ${esc(titleCase(s.Text || s.Code))} (${esc(s.Code)}) · ${esc(routeOf(s))} · ${priceOf(s) ? inr(priceOf(s)) : "free"}</label>`).join("")}</div>` : "";
      secs.push(`<div class="sr-sec"><h4>Assistance and other services</h4><div class="sr-grid">${infant ? `<p class="sr-na">Infants share the accompanying adult's assistance.</p>` : wheel}</div>${others}</div>`);
      return `<details class="sr-pax" ${i === 0 ? "open" : ""}><summary><b>${esc(p.label)}</b><span id="srSum${i}">No requests yet</span></summary><div class="sr-body">${secs.join("")}</div></details>`;
    }).join("");
    box.innerHTML = cards + `<div class="sr-total" id="srTotal"><span>Special requests total (added to the fare)</span><b id="srTotalAmt">${inr(0)}</b></div>`;
    state.extras = 0;
    box.onchange = (e) => { if (e.target.closest("[data-sr]")) readSsr(); };
  }

  function readSsr() {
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
      sel.services.forEach((k) => { sum += priceOf(m.services[k]); bits.push(m.services[k].Code); });
      total += sum;
      const el = $("srSum" + i);
      if (el) el.textContent = bits.length ? `${bits.join(" · ")}${sum ? " · " + inr(sum) : ""}` : "No requests yet";
    });
    state.extras = Math.round(total * 100) / 100;
    if ($("srTotalAmt")) $("srTotalAmt").textContent = inr(state.extras);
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
      (sel.services || []).forEach((k) => bits.push(titleCase(m.services[k].Text || m.services[k].Code)));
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
      if (sel.wheelchair) svc.push(...m.services.filter((x) => String(x.Code).toUpperCase() === sel.wheelchair));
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
    for (let i = 0; i < s.adults; i++) rows.push({ PaxType: 1, Title: i ? "Mrs" : "Mr", FirstName: "Test", LastName: "Adult" + (i ? "two" : "one"), Gender: i ? 2 : 1, DateOfBirth: "1988-03-1" + (i % 9), IsLeadPax: i === 0 });
    for (let i = 0; i < s.children; i++) rows.push({ PaxType: 2, Title: "Mstr", FirstName: "Test", LastName: "Child" + (i + 1), Gender: 1, DateOfBirth: "2018-06-0" + (i + 1), IsLeadPax: false });
    for (let i = 0; i < s.infants; i++) rows.push({ PaxType: 3, Title: "Mstr", FirstName: "Test", LastName: "Infant" + (i + 1), Gender: 1, DateOfBirth: "2025-08-0" + (i + 1), IsLeadPax: false });
    // SpiceJet distinct names already unique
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
            <select name="Title_${i}">
              ${["Mr","Mrs","Ms","Mstr","Miss","Dr"].map((t) => `<option ${p.Title===t?"selected":""}>${t}</option>`).join("")}
            </select>
          </label>
          <label>Gender
            <select name="Gender_${i}">
              <option value="1" ${p.Gender===1?"selected":""}>Male</option>
              <option value="2" ${p.Gender===2?"selected":""}>Female</option>
            </select>
          </label>
          <label>First name<input name="FirstName_${i}" value="${p.FirstName || ""}" required /></label>
          <label>Last name<input name="LastName_${i}" value="${p.LastName || ""}" required /></label>
          <label>Date of birth<input name="DateOfBirth_${i}" type="date" value="${(specialFare()==="5" && p.PaxType===1 ? "1958-04-1" + (i % 9) : (p.DateOfBirth||"")).slice(0,10)}" ${p.PaxType!==1 || specialFare()==="5" ?"required":""} /></label>
          ${p.PaxType===1 && i===0 ? `
          <label>Phone<input name="ContactNo_${i}" value="9940299543" required /></label>
          <label>Email<input name="Email_${i}" type="email" value="sarvadharatravels@gmail.com" required /></label>
          <label class="w2">Address<input name="AddressLine1_${i}" value="Test Address, Chennai" /></label>
          ` : ""}
          ${idField(p, i)}
          ${flags.panRequired && p.PaxType===1 ? `<label>PAN<input name="PAN_${i}" placeholder="Required for this fare" /></label>` : ""}
          ${flags.passportRequired && p.PaxType===1 ? `
            <label>Passport no.<input name="PassportNo_${i}" /></label>
            <label>Passport expiry<input name="PassportExpiry_${i}" type="date" /></label>
          ` : ""}
        </div>
      </fieldset>
    `).join("") + (flags.isGstMandatory ? `
      <fieldset class="pax-card">
        <h3>GST details (required)</h3>
        <div class="pax-grid">
          <label>GST number<input name="GSTNumber" value="33ARVPY1906F1ZF" required /></label>
          <label>Company name<input name="GSTCompanyName" value="SarvadharaSai Enterprises" required /></label>
          <label class="w2">Company address<input name="GSTCompanyAddress" value="Chennai, Tamil Nadu, India" /></label>
          <label>GST email<input name="GSTCompanyEmail" value="sarvadharatravels@gmail.com" /></label>
          <label>GST phone<input name="GSTCompanyContactNumber" value="9940299543" /></label>
        </div>
      </fieldset>` : "");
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
    state.pax = state.pax.map((p, i) => {
      const row = {
        ...p,
        Title: fd.get("Title_" + i),
        FirstName: fd.get("FirstName_" + i),
        LastName: fd.get("LastName_" + i),
        Gender: Number(fd.get("Gender_" + i)),
        DateOfBirth: fd.get("DateOfBirth_" + i),
        IsLeadPax: i === 0,
        ContactNo: fd.get("ContactNo_" + i) || fd.get("ContactNo_0") || "9940299543",
        Email: fd.get("Email_" + i) || fd.get("Email_0") || "sarvadharatravels@gmail.com",
        AddressLine1: fd.get("AddressLine1_" + i) || fd.get("AddressLine1_0") || "Test Address, Chennai",
        City: "Chennai",
        CountryCode: "IN",
        CountryName: "India",
        Nationality: "IN",
        CellCountryCode: "+91",
        PAN: fd.get("PAN_" + i) || undefined,
        PassportNo: fd.get("PassportNo_" + i) || undefined,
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
  function renderQuote() {
    state.sawFare = true;
    const r = state.quote;
    const f = state.flags || {};
    $("priceAlert").hidden = !f.isPriceChanged && !f.isTimeChanged;
    if (f.isPriceChanged) {
      $("priceAlert").hidden = false;
      $("priceAlert").textContent = `The fare has changed${f.previousFare != null ? " from " + inr(f.previousFare) : ""} to ${inr(f.newFare)}. Please review and continue only if you accept the new price.`;
      sarathiSay("The airline has re-priced this fare since we first listed it. This sometimes happens on UAT. Please look at the new amount; we will only continue if you are comfortable with it.");
    }
    if (f.isTimeChanged) {
      $("priceAlert").hidden = false;
      $("priceAlert").textContent = ( $("priceAlert").textContent + " The timings have also changed.").trim();
    }
    $("quoteCard").innerHTML = r ? renderCard(r, 0, -1).replace(/<button[\s\S]*?<\/button>/, "") +
      `${f.fareFamily ? `<p class="lead" style="margin-top:10px"><strong>Fare:</strong> ${esc(titleCase(f.fareFamily))}${f.upsell ? " (upgraded fare)" : ""}</p>` : ""}<p class="lead" style="margin-top:10px">${f.isLcc ? "This is an LCC fare. After a simulated UAT payment (no money is charged), confirming will ticket it on UAT." : "This is a GDS / non-LCC fare. After a simulated UAT payment (no money is charged), confirming will place a hold (Book), not a live ticket."}
      ${f.panRequired ? " PAN is required." : ""} ${f.passportRequired ? " Passport is required." : ""} ${f.isGstMandatory ? " GST details are required." : ""}</p>` : "";
    if (r) $("quoteCard").insertAdjacentHTML("beforeend", chargesHtml(charges()));
  }

  function renderReview() {
    const r = state.quote || {};
    const pax = state.pax.map((p) => `${p.Title} ${p.FirstName} ${p.LastName}`).join(", ");
    $("reviewBox").innerHTML = `
      <div class="quote-card">
        ${r.ResultIndex ? renderCard(r, 0, -1).replace(/<button[\s\S]*?<\/button>/, "") : ""}
        ${state.flags?.fareFamily ? `<p><strong>Fare:</strong> ${esc(titleCase(state.flags.fareFamily))}</p>` : ""}
        <p><strong>Passengers:</strong> ${pax}</p>
        ${ssrSummaryLines().length ? `<p><strong>Special requests (sent with the booking):</strong></p><ul class="sr-list">${ssrSummaryLines().map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : ""}
        ${chargesHtml(charges())}
        <p class="lead">UAT only. Next is a simulated payment step for TBO — no money will be charged.</p>
      </div>`;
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

  function renderPass() {
    const b = state.booking || {};
    const itin = b.FlightItinerary || b.booking || b;
    const pnr = state.pnr || itin.PNR || b.PNR || "—";
    const id = state.bookingId || itin.BookingId || b.BookingId || "—";
    const s = state.search || {};
    $("boardPass").innerHTML = `
      <span class="holo-shimmer" aria-hidden="true"></span>
      ${SEAL("sv-seal--pass")}
      <span class="stamp">${state.isLcc ? "UAT ticketed" : "UAT hold"}</span>
      <p class="eyebrow">The Sarvadhara Path</p>
      <h3>Boarding folio</h3>
      <dl>
        <div><dt>PNR</dt><dd>${pnr}</dd></div>
        <div><dt>Booking ID</dt><dd>${id}</dd></div>
        <div><dt>Route</dt><dd>${s.origin || ""} → ${s.dest || ""}</dd></div>
        <div><dt>Dates</dt><dd>${s.dep || ""}${s.ret ? " · " + s.ret : ""}</dd></div>
        <div><dt>Type</dt><dd>${state.isLcc ? "LCC ticket (UAT)" : "Non-LCC hold (Book)"}</dd></div>
        <div><dt>Total Amount</dt><dd>${inr(charges().total)}</dd></div>
      </dl>
      ${ssrSummaryLines().length ? `<p class="eyebrow" style="margin-top:12px">Special requests on this booking</p><ul class="sr-list">${ssrSummaryLines().map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : ""}
      ${state.ssrDenied ? `<p class="form-err">The airline did not confirm some requests${state.ssrMessage ? ": " + esc(state.ssrMessage) : ""}.</p>` : ""}
      <p class="lead" style="margin-top:14px">This is a test booking on TBO staging. It is not a live ticket. ${state.payment && state.payment.verified ? "A simulated UAT payment was recorded. No money was charged." : "No money was charged."}</p>
      <p class="farewell">Go gently. The path is yours — Sarathi, for Sarvadhara.</p>`;
    $("releaseBtn").hidden = !!state.isLcc;
  }

  /* ---------- Sarathi ---------- */
  const SX = {
    login: `${greeting()}. I am Sarathi. Welcome to our TBO test desk — no live tickets, and no real money is ever charged.`,
    search: `${greeting()}. Watch the seal open into the gold arc — that is the Sarvadhara Path. Choose one way, return, or special return, then airports and dates.`,
    results: "These cards are live UAT inventory. LCC fares ticket directly. GDS fares are held with Book. Use the gold chips to filter.",
    quote: "I have re-priced this fare. If the price changed, please read the amber note before you continue.",
    ssr: "If TBO offers a seat map, start with a seat near the front or over the wing for an easier walk. Aisle seats are kind if you may need to move. Some special fares require a free meal or seat.",
    pax: "Enter passenger details carefully. Children and infants need a date of birth. SpiceJet needs distinct names. I will check the rules before we book.",
    review: "One last look. Next is a Razorpay test payment — never a live charge. Then I will Ticket an LCC, or Book (hold) a non-LCC flight.",
    pay: "This payment step is simulated for TBO UAT. No money will be charged. It only shows how checkout will feel, so the certification desk can follow the path.",
    confirm: "Your journey is confirmed! Wishing you a wonderful trip. Go gently — Sarathi, for Sarvadhara.",
  };
  function sarathiSay(text) {
    const log = $("sxLog");
    const m = document.createElement("div");
    m.className = "sx-m";
    m.textContent = text;
    log.appendChild(m);
    log.scrollTop = log.scrollHeight;
  }
  function sarathiFor(step) {
    if (SX[step]) sarathiSay(SX[step]);
  }

  /* ---------- passenger limit (TBO: max 9 per journey, infants included) ---------- */
  const MAX_PAX = 9;
  const PAX_HELP = "Maximum 9 passengers per booking. For groups of 10 or more, please contact us.";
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
    if (c.adults + c.children + c.infants > MAX_PAX) return `A booking can have at most ${MAX_PAX} passengers in total (adults, children and infants). ${PAX_HELP}`;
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
    // Options are limited so the total (adults + children + infants) never exceeds 9
    // and infants never exceed adults.
    c.adults = fillSel($("adultsSel"), 1, Math.max(1, MAX_PAX - c.children - c.infants), c.adults);
    c.children = fillSel($("childrenSel"), 0, Math.max(0, MAX_PAX - c.adults - c.infants), c.children);
    c.infants = fillSel($("infantsSel"), 0, Math.max(0, Math.min(c.adults, MAX_PAX - c.adults - c.children)), c.infants);
    c.adults = fillSel($("adultsSel"), 1, Math.max(1, MAX_PAX - c.children - c.infants), c.adults);
    c.children = fillSel($("childrenSel"), 0, Math.max(0, MAX_PAX - c.adults - c.infants), c.children);
    const total = c.adults + c.children + c.infants;
    const count = $("paxCount");
    count.textContent = total >= MAX_PAX
      ? `${total} of ${MAX_PAX} passengers — the maximum for one booking`
      : `${total} of ${MAX_PAX} passengers`;
    count.classList.toggle("full", total >= MAX_PAX);
    const warn = $("paxWarn");
    let text = msg || "";
    if (!text && total >= MAX_PAX && changed) text = "You have reached 9 passengers. For groups of 10 or more, please contact us.";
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

  /* ---------- wiring ---------- */
  async function onSearch(ev) {
    ev.preventDefault();
    $("searchErr").textContent = "";
    const fd = new FormData($("searchForm"));
    const payload = {
      origin: codeOf(fd.get("origin")),
      dest: codeOf(fd.get("dest")),
      depart: fd.get("depart"),
      returnDate: fd.get("returnDate"),
      journeyType: tripType(),
      adults: Number(fd.get("adults") || 1),
      children: Number(fd.get("children") || 0),
      infants: Number(fd.get("infants") || 0),
      cabin: Number(fd.get("cabin") || 1),
      direct: fd.get("direct") === "on",
      sources: fd.get("source") ? [fd.get("source")] : null,
      fareType: fd.get("fareType") || "2",
    };
    const paxMsg = paxError(payload);
    if (paxMsg) {
      $("searchErr").textContent = paxMsg;
      syncPax(null, paxMsg);
      return;
    }
    showLoading("Sarathi is scanning the skies…");
    sarathiSay("Sarathi is scanning the skies for this route. A moment, please.");
    try {
      const res = await api("/search", payload);
      hideLoading();
      if (!res.ok) { $("searchErr").textContent = res.error || "Search failed."; if (res.paxLimit) syncPax(null, res.error); if (res.timeout) sarathiSay("The search timed out. Try a slightly different date."); return; }
      state.search = res.search || payload;
      if (state.search.fareType == null) state.search.fareType = payload.fareType;
      state.filters.corporate = String(payload.fareType) === "corporate";
      state.pax = [];
      state.lists = combinedOrSeparate(res.results);
      state.results = state.lists.combined.length ? state.lists.combined : [...(state.lists.ob||[]), ...(state.lists.ib||[])];
      if (res.traceAt) startTraceClock(res.traceAt, res.traceTtlMs);
      if (!state.results.length) {
        const d = payload.depart;
        const next = [];
        if (d) {
          const base = new Date(d + "T00:00:00");
          for (const add of [1, 2, 3]) {
            const n = new Date(base); n.setDate(n.getDate() + add);
            next.push(n.toISOString().slice(0, 10));
          }
        }
        $("searchErr").innerHTML = `I could not find test inventory for that search.${next.length ? " You could try <button type=\"button\" class=\"text-btn alt-date\" data-date=\"${next[0]}\">${next[0]}</button>, <button type=\"button\" class=\"text-btn alt-date\" data-date=\"${next[1]}\">${next[1]}</button> or <button type=\"button\" class=\"text-btn alt-date\" data-date=\"${next[2]}\">${next[2]}</button>." : " Try another date, airline source, or special return."}`;
        $("searchErr").querySelectorAll(".alt-date").forEach((b) => b.addEventListener("click", () => {
          $("departInput").value = b.dataset.date;
          $("searchForm").requestSubmit();
        }));
        sarathiSay("I am sorry — the UAT sky was empty for that combination. A day or two later often helps, or a different airline source. I am here when you are ready.");
        return;
      }
      renderResults();
      showStep("results");
    } catch (err) {
      hideLoading();
      $("searchErr").textContent = err.message || "Search failed.";
    }
  }

  async function loadCalendar() {
    const origin = codeOf($("originInput").value);
    const dest = codeOf($("destInput").value);
    const depart = $("departInput").value;
    if (!origin || !dest || !depart) return;
    try {
      const res = await api("/calendar", { origin, dest, depart, adults: 1 });
      if (!res.ok || !res.calendar) { $("calStrip").hidden = true; return; }
      const days = res.calendar.SearchResults || res.calendar.Results || res.calendar.LowFareCalendar || res.calendar;
      const arr = Array.isArray(days) ? days : [];
      if (!arr.length) { $("calStrip").hidden = true; return; }
      $("calStrip").hidden = false;
      $("calRow").innerHTML = arr.slice(0, 16).map((d) => {
        const date = (d.DepartureDate || d.Date || d.TravelDate || "").toString().slice(0, 10);
        const fare = d.Fare || d.LowestFare || d.Price || d.OfferedFare;
        const on = date === depart ? "on" : "";
        return `<button type="button" class="cal-day ${on}" data-date="${date}" role="listitem"><span>${date.slice(8,10)} ${date.slice(5,7)}</span><b>${fare ? inr(fare) : "—"}</b></button>`;
      }).join("");
    } catch { $("calStrip").hidden = true; }
  }

  async function pickFlight(r) {
    showLoading("Checking fare options for this flight…");
    $("resultsErr").textContent = "";
    try {
      // TBO V11 order: Search → FareRule + FareUpsell → FareQuote (with the chosen fare's ResultIndex)
      // → SSR → Book / Ticket → GetBookingDetails, all on the same ResultIndex.
      const ruleP = api("/fare-rule", { resultIndex: r.ResultIndex });
      const upP = api("/fare-upsell", {
        resultIndex: r.ResultIndex,
        baseFare: offered(r),
        baseFareType: r.FareClassification?.Type || "",
      }).catch(() => ({ ok: false }));
      const [rule, up] = await Promise.all([ruleP, upP]);
      if (up.traceExpired || rule.traceExpired) { hideLoading(); $("searchErr").textContent = up.error || rule.error; showStep("search"); return; }
      showLoading("Re-pricing this fare…");
      const baseOpt = (up.ok && Array.isArray(up.options)) ? up.options.find((o) => o.isBase) : null;
      const quote = await api("/fare-quote", { resultIndex: r.ResultIndex, previousFare: offered(r), fareFamily: (baseOpt && baseOpt.fareFamilyCode && baseOpt.fareFamily) || r.FareClassification?.Type || "" });
      hideLoading();
      if (quote.traceExpired) { $("searchErr").textContent = quote.error; showStep("search"); return; }
      if (!quote.ok) { $("resultsErr").textContent = quote.error || "Fare quote failed."; return; }
      state.chosen = r;
      state.quote = quote.quote;
      state.flags = quote.flags || {};
      state.fareRules = rule.ok ? rule.fareRule : null;
      state.upsell = { options: (up.ok && Array.isArray(up.options)) ? up.options : [], available: !!(up.ok && up.available), message: up.message || "" };
      state.upsellPick = Math.max(0, state.upsell.options.findIndex((o) => o.isBase));
      $("fareRules").innerHTML = formatRules(state.fareRules) || (rule.error || "No fare rule text was returned.");
      renderUpsell();
      renderQuote();
      showStep("quote");
    } catch (err) {
      hideLoading();
      $("resultsErr").textContent = err.message || "Could not price this fare.";
    }
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  }
  function titleCase(s) {
    return String(s || "").toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase());
  }

  function renderUpsell() {
    const box = $("upsellBox");
    const u = state.upsell || { options: [] };
    box.hidden = false;
    $("upsellErr").textContent = "";
    if (!u.available || u.options.length < 2) {
      $("upsellLead").textContent = "";
      $("upsellList").innerHTML = `<p class="up-none">${esc(u.message || "The airline has not offered any upgrade fares for this flight. You can continue with the selected fare.")}</p>`;
      return;
    }
    $("upsellLead").textContent = "Keep the fare you chose, or pick a higher fare with more included. The price shown is for all passengers.";
    $("upsellList").innerHTML = u.options.map((o, i) => {
      const on = i === state.upsellPick;
      const items = [];
      if (o.baggage) items.push(`<li class="yes"><i>🧳</i>Check-in baggage ${esc(o.baggage)}</li>`);
      if (o.cabinBaggage) items.push(`<li class="yes"><i>🎒</i>Cabin baggage ${esc(o.cabinBaggage)}</li>`);
      (o.services || []).slice(0, 6).forEach((s) => {
        items.push(s.included
          ? `<li class="yes"><i>✓</i>${esc(titleCase(s.text))}</li>`
          : `<li class="no"><i>₹</i>${esc(titleCase(s.text))}${s.chargeable ? " (for a fee)" : ""}</li>`);
      });
      if (!(o.services || []).some((s) => /refund/i.test(s.text))) {
        items.push(o.isRefundable ? `<li class="yes"><i>✓</i>Refundable (airline charges apply)</li>` : `<li class="no"><i>✕</i>Non-refundable</li>`);
      }
      return `<button type="button" class="up-opt ${on ? "on" : ""}" role="radio" aria-checked="${on}" data-up="${i}">
        ${o.isBase ? `<span class="up-tag">Your fare</span>` : ""}
        <span class="up-name">${esc(titleCase(o.fareFamily))}</span>
        <span class="up-price">${inr(o.offeredFare)}</span>
        <span class="up-extra">${o.isBase ? "Selected fare" : (o.extra > 0 ? "+ " + inr(o.extra) + " more" : (o.extra < 0 ? inr(-o.extra) + " less" : "Same price"))}</span>
        <ul>${items.join("")}</ul>
        <span class="up-pick">${on ? "✓ Selected" : "Choose this fare"}</span>
      </button>`;
    }).join("");
  }

  async function chooseUpsell(i) {
    const u = state.upsell || { options: [] };
    const o = u.options[i];
    if (!o || i === state.upsellPick) return;
    showLoading(`Re-pricing ${titleCase(o.fareFamily)}…`);
    try {
      const quote = await api("/fare-quote", { resultIndex: o.resultIndex, previousFare: o.offeredFare, fareFamily: o.fareFamily, upsell: !o.isBase });
      hideLoading();
      if (quote.traceExpired) { $("searchErr").textContent = quote.error; showStep("search"); return; }
      if (!quote.ok) { $("upsellErr").textContent = quote.error || "Could not price this fare option. Your earlier fare is kept."; return; }
      state.upsellPick = i;
      state.quote = quote.quote;
      state.flags = quote.flags || {};
      state.ssrPicks = { meals: [], bags: [], seats: [] };
      renderUpsell();
      renderQuote();
      sarathiSay(o.isBase ? "Back to the fare you first chose." : `${titleCase(o.fareFamily)} is now selected. I have re-priced it with the airline.`);
    } catch (err) {
      hideLoading();
      $("upsellErr").textContent = err.message || "Could not price this fare option.";
    }
  }

  function formatRules(fr) {
    if (!fr) return "";
    const parts = [];
    const walk = (n) => {
      if (!n) return;
      if (typeof n === "string" && n.includes("<")) { parts.push(n); return; }
      if (Array.isArray(n)) return n.forEach(walk);
      if (typeof n === "object") {
        if (n.FareRuleDetail) parts.push(n.FareRuleDetail);
        Object.values(n).forEach(walk);
      }
    };
    walk(fr);
    return parts.join("") || "";
  }

  async function afterFareAccepted() {
    showLoading("Checking bags, meals and seats…");
    try {
      const ssr = await api("/ssr", { resultIndex: state.quote?.ResultIndex || state.chosen?.ResultIndex });
      hideLoading();
      state.ssr = ssr.ok ? ssr.ssr : null;
      renderSsr();
      showStep("ssr");
    } catch (err) {
      hideLoading();
      state.ssr = null;
      renderSsr();
      showStep("ssr");
    }
  }


  async function renderPay() {
    const panel = $("payPanel");
    const bookBtn = $("payBookBtn");
    $("payErr").textContent = "";
    if ($("payCare")) $("payCare").innerHTML = "";
    bookBtn.hidden = true;
    const ch = charges();
    const total = ch.total;
    panel.innerHTML = `<div class="pay-step">
      <p class="pay-sim-banner">Payment (simulated for TBO UAT) — no money will be charged</p>
      ${SEAL("sv-seal--apex")}
      <p class="eyebrow">The Sarvadhara Path</p>
      <p class="lead">This step imitates a checkout so TBO can follow the booking path. It is not connected to live Razorpay or to any card network.</p>
      ${chargesHtml(ch)}
      <div class="rzp-sim" id="rzpSim">
        <header>
          <div><strong>Sarvadhara Travels</strong><small>Simulated checkout</small></div>
          <div class="rzp-amt">${inr(total)}</div>
        </header>
        <div class="rzp-body">
          <p class="eyebrow">Choose a method (demo)</p>
          <div class="rzp-methods" role="tablist">
            <button type="button" class="on" data-m="card">Card</button>
            <button type="button" data-m="upi">UPI</button>
            <button type="button" data-m="nb">Netbanking</button>
          </div>
          <button type="button" class="cta" id="rzpPayBtn">Pay ${inr(total)} (simulated)</button>
          <p class="pay-privacy">No card details are collected. No charge will be made. A live Razorpay integration can be plugged in after TBO production approval, on a production worker — never on this UAT desk.</p>
          <p class="pay-status" id="payStatus" role="status"></p>
        </div>
      </div>
    </div>
    <div id="payCare"></div>`;
    panel.querySelectorAll(".rzp-methods button").forEach((b) => b.addEventListener("click", () => {
      panel.querySelectorAll(".rzp-methods button").forEach((x) => x.classList.toggle("on", x === b));
    }));
    $("rzpPayBtn").addEventListener("click", startSimulatedPay);
  }

  async function startSimulatedPay() {
    $("payErr").textContent = "";
    const status = $("payStatus");
    const btn = $("rzpPayBtn");
    if (btn) btn.disabled = true;
    if (status) status.textContent = "Securing this simulated payment…";
    sarathiSay("I am recording a simulated payment. No money is being taken.");
    try {
      const order = await api("/pay/order", { service: "TBO UAT flight", ref: "SVTUAT", amount: offered(state.quote || {}), extras: state.extras || 0 });
      if (!order.ok) throw new Error(order.error || "Could not start the simulated payment.");
      if (order.mode !== "simulated") throw new Error("Refusing a non-simulated payment mode on this UAT desk.");
      const v = await api("/pay/verify", { order_id: order.order_id, simulated: true, mode: "simulated" });
      if (!v.ok) throw new Error(v.error || "The simulated payment could not be recorded.");
      state.payment = { verified: true, simulated: true, paymentId: v.payment_id, orderId: v.order_id };
      if (status) status.textContent = "Simulated payment recorded. No money was taken. You may place the UAT booking.";
      $("payBookBtn").hidden = false;
      $("payBookBtn").textContent = "Place UAT booking";
      sarathiSay("The simulated payment is in place. When you are ready, I will hold or ticket this folio on UAT.");
    } catch (err) {
      showCare("payCare", "Don't worry, no money was taken; let's try again together.", startSimulatedPay);
      $("payErr").textContent = err.message || "The simulated payment did not complete.";
    } finally {
      if (btn) btn.disabled = false;
    }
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
    };
    showLoading(isLcc ? "Ticketing this LCC booking on UAT…" : "Placing a UAT hold (Book)…");
    try {
      const res = await api(isLcc ? "/ticket" : "/book", payload);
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
      if (!res.ok) {
        $("reviewErr").textContent = res.error || "Booking failed.";
        showCare("bookCare", "Don't worry, no money was taken; let's try again together.", () => placeBooking(!!acceptPrice, !!acceptDup));
        return;
      }
      state.booking = res.booking || res.raw;
      state.pnr = res.pnr;
      state.bookingId = res.bookingId;
      state.ssrDenied = !!res.ssrDenied;
      state.ssrMessage = res.ssrMessage || "";
      state.isLcc = isLcc;
      renderPass();
      showStep("confirm");
      $("boardPass")?.classList.add("is-reveal");
      celebrate();
      sarathiSay(`Your journey is confirmed! Wishing you a wonderful trip. PNR ${res.pnr || "pending"} and Booking ID ${res.bookingId || "pending"}.`);
    } catch (err) {
      hideLoading();
      $("reviewErr").textContent = err.message || "Booking failed.";
      showCare("bookCare", "Don't worry, no money was taken; let's try again together.", () => placeBooking(!!acceptPrice, !!acceptDup));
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
        nudged = true;
        sarathiSay("I am still here if you would like a hand with this folio. Take your time — there is no rush.");
        $("sxPanel").hidden = false;
        $("sxToggle").setAttribute("aria-expanded", "true");
      }, 50000);
    };
    ["pointerdown", "keydown", "scroll"].forEach((ev) => document.addEventListener(ev, bump, { passive: true }));
    bump();
  }

  function bindExitIntent() {
    const key = "sv_exit_intent_shown";
    const veil = $("exitVeil");
    if (!veil) return;
    const open = () => {
      if (sessionStorage.getItem(key) === "1") return;
      if (!state.sawFare) return;
      const step = document.querySelector(".step:not([hidden])")?.dataset.step;
      if (!step || step === "login" || step === "confirm") return;
      sessionStorage.setItem(key, "1");
      const s = state.search || {};
      const route = `${s.origin || ""} → ${s.dest || ""}`;
      const date = `${s.dep || ""}${s.ret ? " · " + s.ret : ""}`;
      const our = inr(offered(state.quote || {}));
      veil.hidden = false;
      veil.innerHTML = `
        <div class="exit-card" role="dialog" aria-modal="true" aria-labelledby="exitTitle">
          <button type="button" class="exit-x" id="exitClose" aria-label="Continue browsing">×</button>
          ${SEAL("sv-seal--apex")}
          <p class="eyebrow">Sarathi</p>
          <h2 id="exitTitle">Leaving so soon? What happened?</h2>
          <p class="lead">Our rates are the best market rates, and you get personalised service.</p>
          <form id="exitForm">
            <p class="eyebrow">A quick reason helps the desk</p>
            <div class="exit-reasons">
              <label><input type="radio" name="reason" value="price" /> Price</label>
              <label><input type="radio" name="reason" value="timing" /> Timing</label>
              <label><input type="radio" name="reason" value="browsing" /> Just browsing</label>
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
              <label>Name<input name="name" required autocomplete="name" /></label>
              <label>Phone<input name="phone" type="tel" required autocomplete="tel" /></label>
            </div>
            <label>Email<input name="email" type="email" required autocomplete="email" /></label>
            <input type="hidden" name="route" value="${route}" />
            <input type="hidden" name="travel_date" value="${date}" />
            <input type="hidden" name="our_fare" value="${our}" />
            <p class="pay-privacy">We will send this only to the desk. You will not get an automatic email.</p>
            <p class="form-err" id="exitErr"></p>
            <div class="actions">
              <button type="button" class="ghost" id="exitStay">Continue browsing</button>
              <button type="submit" class="cta">Send to the desk</button>
            </div>
          </form>
        </div>`;
      sarathiSay("Leaving so soon? What happened? Our rates are the best market rates, and you get personalised service. If a fare elsewhere is on your mind, our team will check and call you back.");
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
        fd.set("enquiry_type", "UAT fare check / exit intent");
        fd.set("service", "Flights UAT");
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
    window.addEventListener("popstate", () => { open(); history.pushState({ sv: 1 }, ""); });
    history.pushState({ sv: 1 }, "");
  }

  function bind() {
    fillAirports();
    defaultDates();
    $("originInput").value = "MAA — Chennai";
    $("destInput").value = "DEL — Delhi";
    syncTripType();
    syncPax();
    $("fareTypeSel").addEventListener("change", syncFareType);
    syncFareType();
    ["adultsSel", "childrenSel", "infantsSel"].forEach((id) => $(id).addEventListener("change", (e) => syncPax(e.target.dataset.pax)));
    $("upsellList").addEventListener("click", (e) => {
      const b = e.target.closest("[data-up]");
      if (b) chooseUpsell(Number(b.dataset.up));
    });
    document.querySelectorAll('[name="journeyType"]').forEach((r) => r.addEventListener("change", syncTripType));
    $("originInput").addEventListener("change", () => { syncTripType(); loadCalendar(); });
    $("destInput").addEventListener("change", () => { syncTripType(); loadCalendar(); });
    $("departInput").addEventListener("change", loadCalendar);
    $("swapBtn").addEventListener("click", () => {
      const a = $("originInput").value; $("originInput").value = $("destInput").value; $("destInput").value = a; syncTripType(); loadCalendar();
    });
    $("calRow").addEventListener("click", (e) => {
      const b = e.target.closest("[data-date]");
      if (!b) return;
      $("departInput").value = b.dataset.date;
      loadCalendar();
    });
    $("loginForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      $("loginErr").textContent = "";
      const fd = new FormData($("loginForm"));
      showLoading("Opening the test desk…");
      try {
        const res = await api("/login", { username: fd.get("username"), password: fd.get("password") });
        hideLoading();
        if (!res.ok) { $("loginErr").textContent = res.error || "Could not sign in."; return; }
        state.user = res.user;
        showStep("search");
        loadCalendar();
      } catch (err) { hideLoading(); $("loginErr").textContent = err.message; }
    });
    $("logoutBtn").addEventListener("click", async () => { await api("/logout", {}); state.user = null; showStep("login"); });
    $("searchForm").addEventListener("submit", onSearch);
    $("filters").addEventListener("click", (e) => {
      const b = e.target.closest("[data-filter]");
      if (!b) return;
      state.filters[b.dataset.filter] = !state.filters[b.dataset.filter];
      renderResults();
    });
    $("resultList").addEventListener("click", (e) => {
      const b = e.target.closest("[data-pick]");
      if (!b || b.dataset.pick === "-1") return;
      const r = state.viewList[Number(b.dataset.pick)];
      if (r) pickFlight(r);
    });
    $("acceptFareBtn").addEventListener("click", afterFareAccepted);
    $("ssrNextBtn").addEventListener("click", () => {
      $("ssrErr").textContent = "";
      if (state.ssrModel) readSsr();
      const sels = state.ssrSel || [];
      if (state.flags?.seatMandatory && !sels.some((s) => Object.keys(s.seats || {}).length || s.seatPref)) { $("ssrErr").textContent = "This fare requires a seat. Please choose a seat for at least one traveller."; return; }
      const segCount = (state.ssrModel?.seatSegs || []).length;
      const partial = sels.findIndex((s) => { const n = Object.keys(s.seats || {}).length; return n > 0 && n < segCount; });
      if (partial >= 0) { $("ssrErr").textContent = `${ssrTravellers()[partial].label}: please choose a seat on every flight of this journey, or none (airlines need a seat for each flight once one is chosen).`; return; }
      if (state.flags?.mealMandatory && !sels.some((s) => Object.keys(s.meals || {}).length || s.staticMeal)) { $("ssrErr").textContent = "This fare requires a meal. Please choose a meal."; return; }
      renderPaxForm(); showStep("pax");
    });
    $("paxNextBtn").addEventListener("click", () => {
      $("paxErr").textContent = "";
      readPaxForm();
      renderReview();
      showStep("review");
    });
    $("confirmBtn").addEventListener("click", () => { renderPay(); showStep("pay"); });
    $("payBookBtn").addEventListener("click", () => placeBooking(!!state.flags.isPriceChanged, false));
    $("ssrBox").addEventListener("click", (e) => {
      const seat = e.target.closest(".seat:not([disabled])");
      if (!seat) return;
      $("ssrBox").querySelectorAll(".seat.on").forEach((s) => s.classList.remove("on"));
      seat.classList.add("on");
    });
    document.body.addEventListener("click", (e) => {
      const go = e.target.closest("[data-go]");
      if (!go) return;
      const step = go.dataset.go;
      if (step === "pax") renderPaxForm();
      if (step === "review") renderReview();
      if (step === "pay") renderPay();
      showStep(step);
    });
    $("detailsBtn").addEventListener("click", async () => {
      showLoading("Refreshing booking details…");
      try {
        const res = await api("/booking-details", { pnr: state.pnr, bookingId: state.bookingId });
        hideLoading();
        if (!res.ok) { $("confirmErr").textContent = res.error; return; }
        state.booking = res.booking;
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
    $("sxToggle").addEventListener("click", () => {
      const open = $("sxPanel").hidden;
      $("sxPanel").hidden = !open;
      $("sxToggle").setAttribute("aria-expanded", String(open));
    });
    $("sxClose").addEventListener("click", () => { $("sxPanel").hidden = true; $("sxToggle").setAttribute("aria-expanded", "false"); });
    bindSarathiMotion();
    bindIdleNudge();
    bindExitIntent();
  }

  async function boot() {
    bind();
    showStep("search");
    const ok = await ensureSession();
    if (ok) loadCalendar();
    sarathiFor("search");
    // Keep Sign out hidden while the desk is temporarily open without login.
    $("logoutBtn").hidden = true;
  }
  boot();
})();

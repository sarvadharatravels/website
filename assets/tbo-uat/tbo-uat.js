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
    filters: { lcc: false, gds: false, direct: false, refundable: false, morning: false },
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

  function renderCard(r, i, pickIndex) {
    const code = airlineOf(r);
    const trips = legsByTrip(r);
    const bag = iterSegs(r.Segments)[0] || {};
    const fareType = r.ResultFareType || r.FareClassification?.Type || "";
    return `<article class="fcard" style="--i:${i}">
      ${SEAL("sv-seal--mini")}
      <div>
        <div class="airline">
          <img src="${logo(code)}" alt="" width="28" height="28" onerror="this.style.visibility='hidden'"/>
          <div><strong>${airlineName(r)}</strong> ${code} ${iterSegs(r.Segments).map(s => s.Airline?.FlightNumber).filter(Boolean).join(", ")}
            <span class="pill ${r.IsLCC ? "lcc" : ""}">${r.IsLCC ? "LCC" : "GDS"}</span>
            ${fareType ? `<span class="pill">${fareType}</span>` : ""}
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

  function renderResults() {
    const { combined } = state.lists || { combined: state.results };
    let list = combined && combined.length ? combined : state.results;
    list = applyFilters(list);
    $("resultsTitle").textContent = `${list.length} test itinerar${list.length === 1 ? "y" : "ies"}`;
    const s = state.search || {};
    $("resultsLead").textContent = `${s.origin || ""} → ${s.dest || ""} · ${s.dep || ""}${s.ret ? " / " + s.ret : ""} · ${s.adults || 1} adult(s)`;
    $("filters").innerHTML = [
      ["lcc", "LCC only"],
      ["gds", "GDS / full service"],
      ["direct", "Non-stop"],
      ["refundable", "Refundable"],
      ["morning", "Morning departures"],
    ].map(([k, l]) => `<button type="button" class="${state.filters[k] ? "on" : ""}" data-filter="${k}">${l}</button>`).join("");
    if (!list.length) {
      $("resultList").innerHTML = `<p class="lead">No flights match these filters. Try clearing a chip, or search again.</p>`;
      return;
    }
    // keep a map from button index to result
    state.viewList = list;
    $("resultList").innerHTML = list.map((r, i) => renderCard(r, i, i)).join("");
  }

  /* ---------- SSR / seats ---------- */
  function collectSsr(ssr) {
    const meals = [], bags = [], seats = [];
    const walk = (n, kind) => {
      if (!n) return;
      if (Array.isArray(n)) return n.forEach((x) => walk(x, kind));
      if (typeof n !== "object") return;
      if (n.Code && (n.SSRType || n.Weight || n.Description || n.Charge != null || n.Price != null || n.SeatNo)) {
        const item = n;
        if (/meal/i.test(JSON.stringify(item).slice(0, 200)) || kind === "meal") meals.push(item);
        else if (/bag|checkin|baggage/i.test(JSON.stringify(item).slice(0, 200)) || kind === "bag") bags.push(item);
      }
      if (n.SeatNo || n.RowNo) seats.push(n);
      Object.values(n).forEach((v) => {
        if (v && typeof v === "object") walk(v, kind);
      });
    };
    walk(ssr.MealDynamic || ssr.Meal, "meal");
    walk(ssr.Baggage || ssr.BaggageDynamic, "bag");
    walk(ssr.SeatDynamic || ssr.SegmentSeat, "seat");
    return { meals, bags, seats };
  }

  function renderSeatMap(seats) {
    if (!seats.length) return "";
    const rows = {};
    seats.forEach((s) => {
      const row = String(s.RowNo || (s.SeatNo || "").replace(/[A-Z]/ig, "") || "?");
      (rows[row] || (rows[row] = [])).push(s);
    });
    const keys = Object.keys(rows).sort((a, b) => Number(a) - Number(b));
    const html = keys.map((row) => {
      const cells = rows[row].sort((a, b) => String(a.SeatNo).localeCompare(String(b.SeatNo)));
      let out = "";
      cells.forEach((s, i) => {
        const letter = String(s.SeatNo || "").replace(/[0-9]/g, "") || s.SeatCode || "";
        if (i && (letter === "D" || letter === "C")) out += `<span class="seat aisle"></span>`;
        const taken = s.AvailablityType === 0 || s.SeatStatus === 0 || s.SeatStatus === "3" || s.IsBooked;
        out += `<button type="button" class="seat${taken ? " taken" : ""}" data-seat="${s.SeatNo || (row + letter)}" ${taken ? "disabled" : ""} title="${inr(s.Price || s.SeatFare || 0)}">${s.SeatNo || row + letter}</button>`;
      });
      return `<div class="seat-row">${out}</div>`;
    }).join("");
    return `<div class="cabin" id="seatMap">${html}</div>`;
  }

  function renderSsr() {
    const box = $("ssrBox");
    if (!state.ssr) { box.innerHTML = `<p class="lead">No extras were returned for this fare. You can continue.</p>`; return; }
    const { meals, bags, seats } = collectSsr(state.ssr);
    let html = "";
    if (bags.length) {
      html += `<div class="ssr-block"><h3>Baggage</h3><div class="ssr-opts">` +
        bags.slice(0, 24).map((b, i) => {
          const label = b.Text || b.Description || b.Weight || b.Code || "Bag";
          const price = b.Price ?? b.Charge ?? b.Amount ?? 0;
          return `<label><input type="checkbox" data-bag="${i}" /> ${label} · ${inr(price)}</label>`;
        }).join("") + `</div></div>`;
    }
    if (meals.length) {
      html += `<div class="ssr-block"><h3>Meals${state.flags.mealMandatory ? " (required)" : ""}</h3><div class="ssr-opts">` +
        meals.slice(0, 24).map((m, i) => {
          const label = m.Text || m.Description || m.AirlineDescription || m.Code || "Meal";
          const price = m.Price ?? m.Charge ?? 0;
          return `<label><input type="checkbox" data-meal="${i}" /> ${label} · ${inr(price)}</label>`;
        }).join("") + `</div></div>`;
    }
    if (seats.length) {
      html += `<div class="ssr-block"><h3>Seat map${state.flags.seatMandatory ? " (required)" : ""}</h3>
        <p class="lead">Tap an open seat. Taken seats are faded.</p>${renderSeatMap(seats)}</div>`;
    }
    if (!html) html = `<p class="lead">TBO did not offer baggage, meals or seats on this test fare. You can continue.</p>`;
    box.innerHTML = html;
    state._ssrLists = { meals, bags, seats };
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
          <label>Date of birth<input name="DateOfBirth_${i}" type="date" value="${(p.DateOfBirth||"").slice(0,10)}" ${p.PaxType!==1?"required":""} /></label>
          ${p.PaxType===1 && i===0 ? `
          <label>Phone<input name="ContactNo_${i}" value="9940299543" required /></label>
          <label>Email<input name="Email_${i}" type="email" value="sarvadharatravels@gmail.com" required /></label>
          <label class="w2">Address<input name="AddressLine1_${i}" value="Test Address, Chennai" /></label>
          ` : ""}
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

  function attachSsrToPax(pax) {
    // Put selected extras on the lead passenger only (typical TBO pattern).
    const lists = state._ssrLists || { meals: [], bags: [], seats: [] };
    const lead = pax.find((p) => p.IsLeadPax) || pax[0];
    const bags = lists.bags.filter((_, i) => document.querySelector(`[data-bag="${i}"]:checked`));
    const meals = lists.meals.filter((_, i) => document.querySelector(`[data-meal="${i}"]:checked`));
    const seatNo = document.querySelector(".seat.on")?.dataset.seat;
    const seat = seatNo && lists.seats.find((s) => String(s.SeatNo) === seatNo);
    if (bags.length) lead.Baggage = bags.map((b) => ({ AirlineCode: b.AirlineCode, FlightNumber: b.FlightNumber, WayType: b.WayType, Code: b.Code, Description: b.Description, Weight: b.Weight, Currency: b.Currency, Price: b.Price ?? b.Charge, Origin: b.Origin, Destination: b.Destination }));
    if (meals.length) lead.Meal = meals.map((m) => ({ AirlineCode: m.AirlineCode, FlightNumber: m.FlightNumber, WayType: m.WayType, Code: m.Code, Description: m.Description, AirlineDescription: m.AirlineDescription, Quantity: 1, Currency: m.Currency, Price: m.Price ?? m.Charge, Origin: m.Origin, Destination: m.Destination }));
    if (seat) lead.SeatDynamic = [seat];
    return pax;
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
      `<p class="lead" style="margin-top:10px">${f.isLcc ? "This is an LCC fare. After a simulated UAT payment (no money is charged), confirming will ticket it on UAT." : "This is a GDS / non-LCC fare. After a simulated UAT payment (no money is charged), confirming will place a hold (Book), not a live ticket."}
      ${f.panRequired ? " PAN is required." : ""} ${f.passportRequired ? " Passport is required." : ""} ${f.isGstMandatory ? " GST details are required." : ""}</p>` : "";
  }

  function renderReview() {
    const r = state.quote || {};
    const pax = state.pax.map((p) => `${p.Title} ${p.FirstName} ${p.LastName}`).join(", ");
    $("reviewBox").innerHTML = `
      <div class="quote-card">
        ${r.ResultIndex ? renderCard(r, 0, -1).replace(/<button[\s\S]*?<\/button>/, "") : ""}
        <p><strong>Passengers:</strong> ${pax}</p>
        <p><strong>Total offered fare:</strong> ${inr(offered(r))}</p>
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
        <div><dt>Fare</dt><dd>${inr(offered(state.quote || {}))}</dd></div>
      </dl>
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
    };
    if (payload.infants > payload.adults) {
      $("searchErr").textContent = "Each infant must travel with an adult.";
      return;
    }
    if (payload.adults + payload.children > 9) {
      $("searchErr").textContent = "A booking may have at most 9 adults and children.";
      return;
    }
    showLoading("Sarathi is scanning the skies…");
    sarathiSay("Sarathi is scanning the skies for this route. A moment, please.");
    try {
      const res = await api("/search", payload);
      hideLoading();
      if (!res.ok) { $("searchErr").textContent = res.error || "Search failed."; if (res.timeout) sarathiSay("The search timed out. Try a slightly different date."); return; }
      state.search = res.search || payload;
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
    showLoading("Re-pricing this fare…");
    try {
      const ruleP = api("/fare-rule", { resultIndex: r.ResultIndex });
      const quoteP = api("/fare-quote", { resultIndex: r.ResultIndex, previousFare: offered(r) });
      const upP = api("/fare-upsell", { resultIndex: r.ResultIndex }).catch(() => ({ ok: false }));
      const [rule, quote, up] = await Promise.all([ruleP, quoteP, upP]);
      hideLoading();
      if (quote.traceExpired) { $("resultsErr").textContent = quote.error; showStep("search"); return; }
      if (!quote.ok) { $("resultsErr").textContent = quote.error || "Fare quote failed."; return; }
      state.chosen = r;
      state.quote = quote.quote;
      state.flags = quote.flags || {};
      state.fareRules = rule.ok ? rule.fareRule : null;
      $("fareRules").innerHTML = formatRules(state.fareRules) || (rule.error || "No fare rule text was returned.");
      if (up.ok && (up.upsell?.Results || up.upsell?.FareUpsell || up.upsell)) {
        $("upsellBox").hidden = false;
        const list = flattenResults(up.upsell.Results || up.upsell.FareUpsell || up.upsell) || [];
        $("upsellList").innerHTML = list.length ? list.slice(0, 6).map((x, i) => `<p>${airlineOf(x)} · ${x.ResultFareType || "upsell"} · ${inr(offered(x))}</p>`).join("") : "<p>None right now.</p>";
      } else $("upsellBox").hidden = true;
      renderQuote();
      showStep("quote");
    } catch (err) {
      hideLoading();
      $("resultsErr").textContent = err.message || "Could not price this fare.";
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
    const total = offered(state.quote || {});
    panel.innerHTML = `<div class="pay-step">
      <p class="pay-sim-banner">Payment (simulated for TBO UAT) — no money will be charged</p>
      ${SEAL("sv-seal--apex")}
      <p class="eyebrow">The Sarvadhara Path</p>
      <p class="lead">This step imitates a checkout so TBO can follow the booking path. It is not connected to live Razorpay or to any card network.</p>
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
      const order = await api("/pay/order", { service: "TBO UAT flight", ref: "SVTUAT", amount: offered(state.quote || {}) });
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
      ssr: state.ssrPicks,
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
    $("ssrNextBtn").addEventListener("click", () => { renderPaxForm(); showStep("pax"); });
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

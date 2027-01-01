(() => {
  "use strict";

  const API_BASE =
    window.SVT_HOTEL_API ||
    (location.hostname === "127.0.0.1" || location.hostname === "localhost"
      ? "http://127.0.0.1:8787"
      : "https://sarvadhara-tbo-hotels-uat.sarvadhara.workers.dev");

  const TOKEN_KEY = "svt_hotel_demo_token";
  const RECENT_KEY = "svt_hotel_demo_recent_bookings";
  const RSP_SAMPLE_CODES =
    "1000084,1000027,1000089,1000171,1000167,1000302,1000198,1000538,1000648,1000937,1000957,1000847,1000872,1001049,1001056,1001143,1001122,1001046,1463986,1491912";
  const PUB_SAMPLE_CODES = "1088049,1012683";

  const POPULAR_CITIES = {
    IN: [
      { Code: "127343", Name: "Chennai" },
      { Code: "144306", Name: "Mumbai" },
      { Code: "130443", Name: "New Delhi" },
      { Code: "111124", Name: "Bengaluru" },
      { Code: "119805", Name: "Goa" },
      { Code: "122175", Name: "Jaipur" },
      { Code: "145710", Name: "Hyderabad" },
    ],
    AE: [
      { Code: "115936", Name: "Dubai" },
      { Code: "100765", Name: "Abu Dhabi" },
    ],
    SG: [{ Code: "138703", Name: "Singapore" }],
    TH: [{ Code: "144092", Name: "Bangkok" }],
    GB: [{ Code: "126632", Name: "London" }],
    US: [{ Code: "130452", Name: "New York" }],
    MY: [{ Code: "124854", Name: "Kuala Lumpur" }],
  };

  const state = {
    token: sessionStorage.getItem(TOKEN_KEY) || "",
    username: "",
    rooms: [{ Adults: 1, Children: 0, ChildrenAges: [] }],
    lastSearchMeta: null,
    allHotels: [],
    currentPrebook: null,
    currentHotelCard: null,
    apiLogs: [],
    countdownTimer: null,
  };

  const $ = (id) => document.getElementById(id);

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // Turn TBO RateConditions / policy text (plain, HTML, or entity-encoded HTML such as
  // &lt;ul&gt;&lt;li&gt;) into clean readable lines / bullet points built ONLY from safe DOM text nodes.
  function rateConditionsNode(input) {
    const wrap = document.createElement("div");
    wrap.className = "rate-cond-item";
    let src = String(input ?? "");
    // Decode HTML entities (also handles double-encoding like &amp;lt;). textarea never executes scripts.
    const ENT = /&(#x?[0-9a-f]+|[a-z][a-z0-9]*);/i;
    for (let i = 0; i < 3 && ENT.test(src); i++) {
      const ta = document.createElement("textarea");
      ta.innerHTML = src;
      if (ta.value === src) break;
      src = ta.value;
    }
    const doc = new DOMParser().parseFromString(src, "text/html");
    doc.body.querySelectorAll("script,style,iframe,object,embed,link,meta,noscript,svg,template").forEach((el) => el.remove());
    const BLOCK = new Set(["P", "DIV", "UL", "OL", "BR", "TABLE", "TR", "H1", "H2", "H3", "H4", "H5", "H6", "SECTION", "BLOCKQUOTE"]);
    const lines = [];
    let cur = { bullet: false, text: "" };
    const flush = () => {
      const t = cur.text.replace(/\s+/g, " ").trim();
      if (t) lines.push({ bullet: cur.bullet, text: t });
      cur = { bullet: false, text: "" };
    };
    const walk = (node) => {
      for (const child of node.childNodes) {
        if (child.nodeType === Node.TEXT_NODE) {
          cur.text += child.nodeValue;
        } else if (child.nodeType === Node.ELEMENT_NODE) {
          const tag = child.tagName;
          if (tag === "BR") { flush(); continue; }
          if (tag === "LI") {
            flush();
            cur.bullet = true;
            walk(child);
            flush();
            continue;
          }
          const block = BLOCK.has(tag);
          if (block) flush();
          walk(child);
          if (block) flush();
        }
      }
    };
    walk(doc.body);
    flush();
    let ul = null;
    for (const ln of lines) {
      if (ln.bullet) {
        if (!ul) {
          ul = document.createElement("ul");
          ul.style.margin = "4px 0 4px 18px";
          ul.style.padding = "0";
          wrap.appendChild(ul);
        }
        const li = document.createElement("li");
        li.appendChild(document.createTextNode(ln.text));
        ul.appendChild(li);
      } else {
        ul = null;
        const div = document.createElement("div");
        div.appendChild(document.createTextNode(ln.text));
        wrap.appendChild(div);
      }
    }
    return wrap;
  }

  function fillRateConditions(container, items) {
    container.textContent = "";
    for (const it of items) {
      const n = rateConditionsNode(it);
      n.style.marginBottom = "8px";
      container.appendChild(n);
    }
  }

  // Point #17 (B2C): displayed / sold price is never below TBO RecommendedSellingRate (RSP)
  function rspOf(r) {
    const v = r ? r.RecommendedSellingRate : null;
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  function sellPrice(r) {
    if (r && r.SellingPrice !== null && r.SellingPrice !== undefined && Number.isFinite(Number(r.SellingPrice))) return Number(r.SellingPrice);
    const fare = Number((r && r.TotalFare) || 0);
    const rsp = rspOf(r);
    return rsp === null ? fare : Math.max(fare, rsp);
  }
  function rspNote(r, currency) {
    const rsp = rspOf(r);
    if (rsp === null) return "";
    const raised = sellPrice(r) > Number(r.TotalFare || 0);
    return `<div class="rsp-note" title="B2C rule: this room is never sold below TBO's Recommended Selling Price (RSP). Selling price = max(Total Fare, RSP)." style="font-size:12px;color:#7dd3fc;margin-top:4px;">RSP (B2C): <strong>${fmtMoney(rsp, currency)}</strong>${raised ? " · price raised to RSP" : " · price is not below RSP"}</div>`;
  }

  function fmtMoney(val, currency = "INR") {
    if (val === null || val === undefined || val === "") return "—";
    const num = Number(val);
    if (Number.isNaN(num)) return esc(val);
    const sym = currency === "INR" ? "₹" : currency + " ";
    return sym + num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function fmtMeal(meal) {
    if (!meal) return "Not specified";
    return String(meal).replace(/_/g, " ") + " (" + meal + ")";
  }

  function fmtCancelPolicy(cp, currency = "INR") {
    const from = cp.FromDate ? cp.FromDate + " UTC" : "Immediate (UTC)";
    const charge =
      cp.ChargeType === "Percentage"
        ? cp.CancellationCharge + "%"
        : fmtMoney(cp.CancellationCharge, currency);
    const zeroNote = Number(cp.CancellationCharge) === 0 ? " (Free cancellation)" : "";
    return "From " + from + " — Charge: " + charge + zeroNote;
  }

  function addLog(label, data) {
    state.apiLogs.unshift({
      timeUtc: new Date().toISOString(),
      label,
      data,
    });
    if (state.apiLogs.length > 50) state.apiLogs.pop();
    const pre = $("apiLogsPre");
    if (pre) pre.textContent = JSON.stringify(state.apiLogs, null, 2);
  }

  async function api(path, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (options.body && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }
    if (state.token) {
      headers["Authorization"] = "Bearer " + state.token;
    }
    const res = await fetch(API_BASE + path, {
      method: options.method || "GET",
      headers,
      credentials: "include",
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && !path.startsWith("/api/auth/")) {
      state.token = "";
      sessionStorage.removeItem(TOKEN_KEY);
      showLogin("Session expired. Please sign in again.");
      throw new Error(data.error || "Unauthorized");
    }
    return { status: res.status, ok: res.ok, data };
  }

  function showLogin(msg = "") {
    $("loginView").classList.remove("hidden");
    $("portalView").classList.add("hidden");
    $("userPill").classList.add("hidden");
    $("logoutBtn").classList.add("hidden");
    if (msg) {
      $("loginError").textContent = msg;
      $("loginError").classList.remove("hidden");
    } else {
      $("loginError").classList.add("hidden");
    }
  }

  function showPortal(username) {
    state.username = username || "Demo User";
    $("loginView").classList.add("hidden");
    $("portalView").classList.remove("hidden");
    $("userPill").textContent = "Demo: " + state.username;
    $("userPill").classList.remove("hidden");
    $("logoutBtn").classList.remove("hidden");
    renderRoomsBuilder();
    loadCitiesForCountry($("countrySelect").value);
    renderRecentBookings();
  }

  // Default check-in/check-out (+30 days, 1 night)
  function initDates() {
    const d1 = new Date(Date.now() + 35 * 86400000);
    const d2 = new Date(Date.now() + 36 * 86400000);
    $("checkIn").value = d1.toISOString().slice(0, 10);
    $("checkOut").value = d2.toISOString().slice(0, 10);
  }

  // Point #6: Enforce Indian (IN) nationality for International destinations
  function enforceNationalityRule() {
    const cc = $("countrySelect").value;
    const natSel = $("nationalitySelect");
    const hint = $("natHint");
    if (cc !== "IN") {
      natSel.value = "IN";
      for (const opt of natSel.options) {
        opt.disabled = opt.value !== "IN";
      }
      hint.textContent = "International destination: Indian (IN) nationality is mandatory per TBO policy.";
      hint.style.color = "#fcd34d";
    } else {
      for (const opt of natSel.options) opt.disabled = false;
      hint.textContent = "Domestic (India): Indian and foreign nationalities allowed.";
      hint.style.color = "var(--muted)";
    }
  }

  async function loadCitiesForCountry(cc) {
    const sel = $("citySelect");
    const defaults = POPULAR_CITIES[cc] || [];
    sel.innerHTML = defaults
      .map((c) => `<option value="${esc(c.Code)}">${esc(c.Name)} (${esc(c.Code)})</option>`)
      .join("");
    enforceNationalityRule();
    try {
      const r = await api("/api/static/cities?country=" + encodeURIComponent(cc));
      if (r.ok && Array.isArray(r.data.cities) && r.data.cities.length) {
        const defaultCodes = new Set(defaults.map((c) => c.Code));
        const others = r.data.cities
          .filter((c) => !defaultCodes.has(String(c.Code)))
          .slice(0, 250);
        sel.innerHTML =
          defaults
            .map((c) => `<option value="${esc(c.Code)}">${esc(c.Name)} (${esc(c.Code)})</option>`)
            .join("") +
          (others.length ? '<option disabled>── All Cities ──</option>' : "") +
          others
            .map((c) => `<option value="${esc(c.Code)}">${esc(c.Name)} (${esc(c.Code)})</option>`)
            .join("");
      }
    } catch {}
  }

  // Points #1-#4: Rooms builder (Max 6 rooms, Max 8 adults/room, Max 4 children/room, Child age 1-17)
  function renderRoomsBuilder() {
    const wrap = $("roomsContainer");
    wrap.innerHTML = state.rooms
      .map((r, idx) => {
        const ageInputs = r.ChildrenAges.map(
          (age, cIdx) => `
          <div class="child-age-chip">
            <label>Child ${cIdx + 1} Age (1–17)</label>
            <select data-room="${idx}" data-child="${cIdx}" class="child-age-sel">
              ${Array.from({ length: 17 }, (_, k) => k + 1)
                .map((n) => `<option value="${n}" ${Number(age) === n ? "selected" : ""}>${n} yr${n > 1 ? "s" : ""}</option>`)
                .join("")}
            </select>
          </div>`
        ).join("");
        return `
          <div class="room-box">
            <div class="room-box-head">
              <strong>Room ${idx + 1}</strong>
              ${state.rooms.length > 1 ? `<button type="button" class="btn btn-danger btn-sm remove-room-btn" data-room="${idx}">Remove</button>` : ""}
            </div>
            <div class="grid-2">
              <div>
                <label>Adults (1–8)</label>
                <select class="adults-sel" data-room="${idx}">
                  ${Array.from({ length: 8 }, (_, k) => k + 1)
                    .map((n) => `<option value="${n}" ${r.Adults === n ? "selected" : ""}>${n} Adult${n > 1 ? "s" : ""}</option>`)
                    .join("")}
                </select>
              </div>
              <div>
                <label>Children (0–4)</label>
                <select class="children-sel" data-room="${idx}">
                  ${Array.from({ length: 5 }, (_, k) => k)
                    .map((n) => `<option value="${n}" ${r.Children === n ? "selected" : ""}>${n} Child${n === 1 ? "" : "ren"}</option>`)
                    .join("")}
                </select>
              </div>
            </div>
            ${r.Children > 0 ? `<div class="child-ages-row">${ageInputs}</div>` : ""}
          </div>`;
      })
      .join("");

    $("addRoomBtn").disabled = state.rooms.length >= 6;
    $("addRoomBtn").textContent = state.rooms.length >= 6 ? "Max 6 Rooms Reached" : "+ Add Room";

    wrap.querySelectorAll(".adults-sel").forEach((el) => {
      el.addEventListener("change", () => {
        state.rooms[Number(el.dataset.room)].Adults = Number(el.value);
      });
    });
    wrap.querySelectorAll(".children-sel").forEach((el) => {
      el.addEventListener("change", () => {
        const room = state.rooms[Number(el.dataset.room)];
        const n = Number(el.value);
        room.Children = n;
        while (room.ChildrenAges.length < n) room.ChildrenAges.push(6);
        room.ChildrenAges = room.ChildrenAges.slice(0, n);
        renderRoomsBuilder();
      });
    });
    wrap.querySelectorAll(".child-age-sel").forEach((el) => {
      el.addEventListener("change", () => {
        state.rooms[Number(el.dataset.room)].ChildrenAges[Number(el.dataset.child)] = Number(el.value);
      });
    });
    wrap.querySelectorAll(".remove-room-btn").forEach((el) => {
      el.addEventListener("click", () => {
        state.rooms.splice(Number(el.dataset.room), 1);
        renderRoomsBuilder();
      });
    });
  }

  function starRank(rating) {
    const map = { FiveStar: 5, FourStar: 4, ThreeStar: 3, TwoStar: 2, OneStar: 1 };
    return map[rating] || 0;
  }

  function renderFilteredHotels() {
    const nameQ = ($("fName").value || "").trim().toLowerCase();
    const starF = $("fStar").value;
    const mealF = $("fMeal").value;
    const maxP = $("fMaxPrice").value ? Number($("fMaxPrice").value) : Infinity;
    const refOnly = $("fRefOnly").checked;
    const sortBy = $("fSort").value;

    const filtered = [];
    for (const h of state.allHotels) {
      if (nameQ && !h.HotelName.toLowerCase().includes(nameQ) && !h.HotelCode.includes(nameQ)) continue;
      if (starF !== "all" && h.HotelRating !== starF) continue;
      const rooms = (h.Rooms || []).filter((r) => {
        if (mealF !== "all" && r.MealType !== mealF) return false;
        if (refOnly && !r.IsRefundable) return false;
        if (sellPrice(r) > maxP) return false;
        return true;
      });
      if (!rooms.length) continue;
      const minFare = Math.min(...rooms.map((r) => sellPrice(r)));
      filtered.push({ ...h, Rooms: rooms, minFare });
    }

    filtered.sort((a, b) => {
      if (sortBy === "priceAsc") return a.minFare - b.minFare;
      if (sortBy === "priceDesc") return b.minFare - a.minFare;
      if (sortBy === "starDesc") return starRank(b.HotelRating) - starRank(a.HotelRating) || a.minFare - b.minFare;
      return a.HotelName.localeCompare(b.HotelName);
    });

    const totalRoomsShown = filtered.reduce((acc, h) => acc + h.Rooms.length, 0);
    $("resultsCountBar").textContent = `Showing all ${filtered.length} of ${state.allHotels.length} hotels (${totalRoomsShown} rooms total)`;

    const list = $("hotelResultsList");
    if (!filtered.length) {
      list.innerHTML = '<div class="card">No hotels match the current filters. Try resetting filters or searching another city/date.</div>';
      return;
    }

    list.innerHTML = filtered
      .map((h) => {
        const roomsHtml = h.Rooms.map((r, rIdx) => {
          const roomName = Array.isArray(r.Name) ? r.Name.join(" + ") : String(r.Name || "");
          const promos = Array.isArray(r.RoomPromotion) && r.RoomPromotion.length
            ? `<div class="tag-list">${r.RoomPromotion.map((p) => `<span class="tag gold">Promo: ${esc(p)}</span>`).join("")}</div>`
            : "";
          const supps = Array.isArray(r.Supplements) && r.Supplements.flat().length
            ? `<div style="font-size:12px;color:#fcd34d;margin-top:4px;">Supplements: ${r.Supplements.flat().map((s) => `${esc(s.Description || s.Type)} (${esc(s.Currency || "")} ${esc(s.Price)})`).join(", ")}</div>`
            : "";
          const cps = Array.isArray(r.CancelPolicies) && r.CancelPolicies.length
            ? `<ul class="policy-list">${r.CancelPolicies.map((cp) => `<li>${esc(fmtCancelPolicy(cp, h.Currency))}</li>`).join("")}</ul>`
            : "";
          const rspBadge = rspNote(r, h.Currency);
          return `
            <div class="room-row">
              <div class="room-meta">
                <div><strong>${esc(roomName)}</strong></div>
                <div class="tag-list">
                  <span class="tag ${r.IsRefundable ? "green" : "red"}">${r.IsRefundable ? "Refundable" : "Non-Refundable"}</span>
                  <span class="tag blue">Meal: ${esc(fmtMeal(r.MealType))}</span>
                  <span class="tag">Currency: ${esc(h.Currency || "INR")}</span>
                </div>
                ${r.Inclusion ? `<div style="font-size:12px;color:var(--muted);"><strong>Inclusions:</strong> ${esc(r.Inclusion)}</div>` : ""}
                ${promos}
                ${supps}
                ${cps ? `<div style="font-size:12px;margin-top:4px;"><strong>Cancellation Policy (UTC):</strong>${cps}</div>` : ""}
              </div>
              <div class="room-cta">
                <div style="font-size:11px;color:var(--muted);">Total Fare</div>
                <div class="price-big">${fmtMoney(sellPrice(r), h.Currency)}</div>
                <div style="font-size:11px;color:var(--muted);">Includes Taxes: ${fmtMoney(r.TotalTax, h.Currency)}</div>
                ${rspBadge}
                <button type="button" class="btn btn-gold btn-sm prebook-btn" style="margin-top:8px;"
                  data-hotel="${esc(h.HotelCode)}"
                  data-bcode="${esc(r.BookingCode)}"
                  data-fare="${esc(sellPrice(r))}">
                  Select &amp; PreBook
                </button>
              </div>
            </div>`;
        }).join("");

        return `
          <article class="hotel-card">
            <div class="hotel-head">
              <div>
                <h3 class="hotel-title">${esc(h.HotelName)} <small style="color:var(--muted);font-weight:500;">(Code: ${esc(h.HotelCode)})</small></h3>
                <div class="hotel-sub">${esc(h.HotelRating || "Unrated")} · ${esc(h.Address || h.CityName || "")}</div>
              </div>
              <div style="text-align:right;">
                <span class="pill">${h.Rooms.length} room option${h.Rooms.length > 1 ? "s" : ""}</span>
                <div style="font-size:12px;color:var(--muted);margin-top:4px;">From <strong>${fmtMoney(h.minFare, h.Currency)}</strong></div>
              </div>
            </div>
            ${roomsHtml}
          </article>`;
      })
      .join("");

    list.querySelectorAll(".prebook-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const hotel = state.allHotels.find((x) => x.HotelCode === btn.dataset.hotel);
        runPreBook(hotel, btn.dataset.bcode, Number(btn.dataset.fare), btn);
      });
    });
  }

  async function runPreBook(hotel, bookingCode, searchTotalFare, btnEl) {
    const oldText = btnEl.textContent;
    btnEl.disabled = true;
    btnEl.textContent = "PreBooking...";
    $("bookingResultSection").classList.add("hidden");
    try {
      const r = await api("/api/prebook", {
        method: "POST",
        body: {
          bookingCode,
          hotelCode: hotel.HotelCode,
          searchTotalFare,
          guestNationality: state.lastSearchMeta.guestNationality,
          countryCode: state.lastSearchMeta.countryCode,
          paxRooms: state.lastSearchMeta.paxRooms,
        },
      });
      addLog("PreBook", { hotelCode: hotel.HotelCode, status: r.status, apiLog: r.data.apiLog, priceChanged: r.data.priceChanged, validationInfo: r.data.validationInfo });
      if (!r.ok || !r.data.ok) {
        alert("PreBook failed: " + (r.data.error || "Unknown error"));
        return;
      }
      state.currentPrebook = r.data;
      state.currentHotelCard = hotel;
      renderPrebookAndGuestForm();
    } finally {
      btnEl.disabled = false;
      btnEl.textContent = oldText;
    }
  }

  function renderPrebookAndGuestForm() {
    const pb = state.currentPrebook;
    const h = state.currentHotelCard;
    const rm = pb.room;
    const vi = pb.validationInfo || {};
    const hd = pb.hotelDetails;

    $("resultsSection").classList.add("hidden");
    $("prebookSection").classList.remove("hidden");
    $("prebookSection").scrollIntoView({ behavior: "smooth" });

    // Price change alert
    if (pb.priceChanged) {
      $("prebookPriceAlert").textContent = `Fare updated on PreBook: was ${fmtMoney(pb.previousTotalFare, pb.currency)}, now ${fmtMoney(rm.TotalFare, pb.currency)}.`;
      $("prebookPriceAlert").classList.remove("hidden");
    } else {
      $("prebookPriceAlert").classList.add("hidden");
    }

    const roomName = Array.isArray(rm.Name) ? rm.Name.join(" + ") : String(rm.Name || "");
    const promos = (rm.RoomPromotion || []).length
      ? `<div class="tag-list">${rm.RoomPromotion.map((p) => `<span class="tag gold">Promotion: ${esc(p)}</span>`).join("")}</div>`
      : '<div style="font-size:12px;color:var(--muted);">Room Promotions: None</div>';

    const flatSupps = Array.isArray(rm.Supplements) ? rm.Supplements.flat() : [];
    const suppsHtml = flatSupps.length
      ? `<ul>${flatSupps.map((s) => `<li><strong>${esc(s.Type || "Supplement")}:</strong> ${esc(s.Description || "")} — ${esc(s.Currency || "")} ${esc(s.Price)}</li>`).join("")}</ul>`
      : '<div style="font-size:12px;color:var(--muted);">Supplements: None</div>';

    const amenities = [...new Set([...(rm.Amenities || []), ...(hd?.HotelFacilities || [])])];
    const rateConds = Array.isArray(rm.RateConditions) ? rm.RateConditions : [];

    $("prebookSummary").innerHTML = `
      <div class="grid-2">
        <div class="room-box">
          <h3 style="margin-bottom:4px;">${esc(hd?.HotelName || h.HotelName)} (Code: ${esc(pb.hotelCode)})</h3>
          <div style="font-size:13px;color:var(--muted);margin-bottom:8px;">${esc(hd?.Address || h.Address || "")} · ${esc(hd?.HotelRating || h.HotelRating || "")}</div>
          <div><strong>Room:</strong> ${esc(roomName)}</div>
          <div><strong>Stay:</strong> ${esc(state.lastSearchMeta.checkIn)} to ${esc(state.lastSearchMeta.checkOut)}</div>
          <div><strong>Meal Type:</strong> ${esc(fmtMeal(rm.MealType))}</div>
          <div><strong>Inclusions:</strong> ${esc(rm.Inclusion || "None specified")}</div>
          <div class="tag-list" style="margin-top:8px;">
            <span class="tag ${rm.IsRefundable ? "green" : "red"}">${rm.IsRefundable ? "Refundable" : "Non-Refundable"}</span>
            <span class="tag">Currency: ${esc(pb.currency)}</span>
            ${vi.PanMandatory ? '<span class="tag gold">PAN Mandatory</span>' : ""}
            ${vi.CorporateBookingAllowed ? '<span class="tag blue">Corporate Booking Allowed</span>' : '<span class="tag">Corporate Booking: Not Allowed</span>'}
          </div>
          ${promos}
        </div>
        <div class="room-box">
          <div style="font-size:12px;color:var(--muted);">Exact Portal Total Fare</div>
          <div class="price-big">${fmtMoney(sellPrice(rm), pb.currency)}</div>
          <div style="font-size:13px;color:var(--muted);">Taxes included: ${fmtMoney(rm.TotalTax, pb.currency)}</div>
          ${rspOf(rm) !== null ? `<div style="margin-top:6px;color:#7dd3fc;" title="B2C rule: never sold below RSP. Selling price = max(Total Fare, RSP)."><strong>Recommended Selling Price (RSP - B2C):</strong> ${fmtMoney(rspOf(rm), pb.currency)}${sellPrice(rm) > Number(rm.TotalFare || 0) ? ` · Total Fare ${fmtMoney(rm.TotalFare, pb.currency)} raised to RSP` : " · selling price is not below RSP"}</div>` : ""}
          ${rm.PublishedPrice != null ? `<div style="margin-top:4px;color:#fde68a;"><strong>Published Fare:</strong> ${fmtMoney(rm.PublishedPrice, pb.currency)}</div>` : ""}
          <div style="margin-top:10px;">
            <strong>Cancellation Policy (UTC):</strong>
            ${rm.LastCancellationDeadline ? `<div style="font-size:12px;color:#fcd34d;">Last Cancellation Deadline (LCD): <strong>${esc(rm.LastCancellationDeadline)} UTC</strong></div>` : ""}
            <ul class="policy-list">
              ${(rm.CancelPolicies || []).map((cp) => `<li>${esc(fmtCancelPolicy(cp, pb.currency))}</li>`).join("") || "<li>As per supplier terms</li>"}
            </ul>
          </div>
        </div>
      </div>

      <div class="grid-2" style="margin-top:10px;">
        <div class="room-box">
          <strong style="display:block;margin-bottom:6px;">Supplements</strong>
          ${suppsHtml}
        </div>
        <div class="room-box">
          <strong style="display:block;margin-bottom:6px;">Amenities (${amenities.length})</strong>
          <div class="amenity-grid">
            ${amenities.length ? amenities.map((a) => `<span class="tag">${esc(a)}</span>`).join("") : '<span style="font-size:12px;color:var(--muted);">None listed</span>'}
          </div>
        </div>
      </div>

      ${rateConds.length ? `
        <div class="room-box" style="margin-top:10px;">
          <strong style="display:block;margin-bottom:6px;">Rate Conditions</strong>
          <div class="rate-cond-box" id="rateCondBox"></div>
        </div>` : ""}
    `;

    // Rate Conditions rendered via safe DOM text nodes (decodes entity-encoded HTML)
    if ($("rateCondBox")) fillRateConditions($("rateCondBox"), rateConds.map((rc) => (typeof rc === "string" ? rc : JSON.stringify(rc))));

    // Book form setup
    $("bookNationality").value = state.lastSearchMeta.guestNationality;
    $("bookError").classList.add("hidden");

    // Point #34: Corporate booking toggle only when CorporateBookingAllowed is true
    const corpBox = $("corporateBox");
    const corpCheck = $("isCorporateCheck");
    corpCheck.checked = false;
    $("gstFields").classList.add("hidden");
    if ($("corporatePanWrap")) $("corporatePanWrap").classList.add("hidden");
    if ($("corporatePanInput")) $("corporatePanInput").value = "";
    if ($("corporatePanError")) $("corporatePanError").classList.add("hidden");
    if (vi.CorporateBookingAllowed) {
      corpBox.classList.remove("hidden");
    } else {
      corpBox.classList.add("hidden");
    }

    // PAN notice
    const panNotice = $("panNotice");
    if (vi.PanMandatory) {
      panNotice.textContent = `PAN is mandatory for this booking (minimum ${vi.PanCountRequired || 1} valid PAN). Personal booking requires Personal PAN (4th letter 'P', e.g. ABCPT1234F). Corporate booking requires Corporate PAN (4th letter C/F/H/A/B/G/J/L/T).`;
      panNotice.classList.remove("hidden");
    } else {
      panNotice.classList.add("hidden");
    }

    // Build passenger inputs for every room matching Search PaxRooms (Points #25, #26, #28, #29, #33, #34)
    const guestWrap = $("guestFormsContainer");
    const paxRooms = state.lastSearchMeta.paxRooms || [];
    guestWrap.innerHTML = paxRooms
      .map((r, rIdx) => {
        const rows = [];
        for (let a = 0; a < r.Adults; a++) {
          const isLead = rIdx === 0 && a === 0;
          rows.push(`
            <div class="grid-4 guest-row" data-room="${rIdx}" data-paxtype="1" style="margin-bottom:10px;padding-bottom:10px;border-bottom:1px solid var(--border-soft);">
              <div>
                <label>Adult ${a + 1} ${isLead ? "(Lead)" : ""} Title</label>
                <select class="g-title">
                  <option value="Mr">Mr</option>
                  <option value="Ms">Ms</option>
                  <option value="Mrs">Mrs</option>
                </select>
              </div>
              <div>
                <label>First Name (unique, letters only, min 2)</label>
                <input class="g-first" type="text" required minlength="2" placeholder="Unique first name" />
              </div>
              <div>
                <label>Last Name (letters only, min 2)</label>
                <input class="g-last" type="text" required minlength="2" placeholder="Last name" />
              </div>
              <div>
                <label>${vi.PanMandatory ? "PAN Number (Required)" : "PAN Number (Optional)"}</label>
                <input class="g-pan" type="text" maxlength="10" style="text-transform:uppercase;" placeholder="${vi.PanMandatory ? "e.g. ABCPT1234F" : "Optional"}" data-ph="${vi.PanMandatory ? "e.g. ABCPT1234F" : "Optional"}" ${vi.PanMandatory && isLead ? "required" : ""} />
                <input class="g-age" type="hidden" value="30" />
              </div>
            </div>`);
        }
        for (let c = 0; c < r.Children; c++) {
          const childAge = r.ChildrenAges[c];
          rows.push(`
            <div class="grid-4 guest-row" data-room="${rIdx}" data-paxtype="2" style="margin-bottom:10px;padding-bottom:10px;border-bottom:1px solid var(--border-soft);">
              <div>
                <label>Child ${c + 1} Title</label>
                <select class="g-title">
                  <option value="Mr">Mr</option>
                  <option value="Ms">Ms</option>
                  <option value="Mrs">Mrs</option>
                </select>
              </div>
              <div>
                <label>First Name (unique, letters only, min 2)</label>
                <input class="g-first" type="text" required minlength="2" placeholder="Unique first name" />
              </div>
              <div>
                <label>Last Name (letters only, min 2)</label>
                <input class="g-last" type="text" required minlength="2" placeholder="Last name" />
              </div>
              <div>
                <label>Child Age (locked to Search)</label>
                <input class="g-age" type="number" value="${esc(childAge)}" readonly />
                <input class="g-pan" type="hidden" value="" />
              </div>
            </div>`);
        }
        return `<div class="room-box"><strong>Room ${rIdx + 1} Guests</strong><div style="margin-top:10px;">${rows.join("")}</div></div>`;
      })
      .join("");
  }

  function collectAndValidateGuests(bookingType) {
    const vi = state.currentPrebook.validationInfo || {};
    const viCorpAllowed = Boolean(vi.CorporateBookingAllowed);
    const isCorporate = viCorpAllowed && $("isCorporateCheck").checked;
    const corporatePan = isCorporate ? ($("corporatePanInput") ? $("corporatePanInput").value : "").trim().toUpperCase() : "";
    const errors = [];
    const seenFirst = new Set();
    const roomsMap = new Map();
    const allowSpace = Boolean(vi.SpaceAllowed);
    const nameRe = allowSpace ? /^[A-Za-z]+(?: [A-Za-z]+)*$/ : /^[A-Za-z]+$/;
    const personalPanRe = /^[A-Z]{3}P[A-Z][0-9]{4}[A-Z]$/;
    const corpPanRe = /^[A-Z]{3}[CFABGHJLT][A-Z][0-9]{4}[A-Z]$/;
    let validPans = 0;

    // Point #34: Corporate booking requires a valid Corporate PAN
    if (isCorporate) {
      if (!corporatePan) {
        errors.push("Corporate Booking is selected: please enter the Corporate PAN.");
      } else if (!corpPanRe.test(corporatePan)) {
        errors.push(`Invalid Corporate PAN "${corporatePan}". It must be 10 characters with a corporate entity 4th letter (C/F/A/B/G/J/L/T). A personal PAN (4th letter 'P') cannot be used for a corporate booking.`);
      }
      const errEl = $("corporatePanError");
      if (errEl) {
        const msg = errors.find((e) => e.includes("Corporate PAN"));
        errEl.textContent = msg || "";
        errEl.classList.toggle("hidden", !msg);
      }
    }

    document.querySelectorAll("#guestFormsContainer .guest-row").forEach((row, idx) => {
      const rIdx = Number(row.dataset.room);
      const paxType = Number(row.dataset.paxtype);
      const title = row.querySelector(".g-title").value;
      const firstName = row.querySelector(".g-first").value.trim();
      const lastName = row.querySelector(".g-last").value.trim();
      const age = Number(row.querySelector(".g-age").value);
      const pan = (row.querySelector(".g-pan").value || "").trim().toUpperCase();

      if (firstName.length < 2 || !nameRe.test(firstName)) {
        errors.push(`Guest ${idx + 1} First Name must be at least 2 letters (no numbers or special characters).`);
      }
      if (lastName.length < 2 || !nameRe.test(lastName)) {
        errors.push(`Guest ${idx + 1} Last Name must be at least 2 letters (no numbers or special characters).`);
      }
      const fnKey = firstName.toLowerCase();
      if (fnKey) {
        if (seenFirst.has(fnKey)) {
          errors.push(`Duplicate guest first name "${firstName}". Each guest must have a unique first name.`);
        }
        seenFirst.add(fnKey);
      }
      if (pan) {
        if (isCorporate && !corpPanRe.test(pan)) {
          errors.push(`Guest ${idx + 1}: Invalid Corporate PAN "${pan}". 4th character must be a corporate entity code (e.g. C/F/H/A/B/G/J/L/T, not P).`);
        } else if (!isCorporate && !personalPanRe.test(pan)) {
          errors.push(`Guest ${idx + 1}: Invalid Personal PAN "${pan}". Must match Personal PAN format (4th character 'P', e.g. ABCPT1234F).`);
        } else {
          validPans++;
        }
      }

      if (!roomsMap.has(rIdx)) roomsMap.set(rIdx, []);
      roomsMap.get(rIdx).push({ paxType, title, firstName, middleName: "", lastName, age, pan });
    });

    if (isCorporate && corpPanRe.test(corporatePan)) validPans++;
    const panRequired = Boolean(vi.PanMandatory) || (isCorporate && Boolean(vi.CrpPANMandatory));
    if (panRequired && bookingType === "voucher") {
      const minPans = Math.max(1, Number(vi.PanCountRequired || 1));
      if (validPans < minPans) {
        errors.push(`Please enter at least ${minPans} valid ${isCorporate ? "Corporate" : "Personal"} PAN number(s).`);
      }
    }

    const rooms = [...roomsMap.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([, passengers]) => ({ passengers }));

    return { errors, rooms, isCorporate, corporatePan };
  }

  function saveRecentBooking(bookingId, status) {
    if (!bookingId) return;
    let list = [];
    try { list = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]"); } catch {}
    list = [{ bookingId: Number(bookingId), status, at: new Date().toISOString() }, ...list.filter((x) => x.bookingId !== Number(bookingId))].slice(0, 10);
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
    renderRecentBookings();
  }

  function renderRecentBookings() {
    const wrap = $("recentBookingsWrap");
    let list = [];
    try { list = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]"); } catch {}
    if (!list.length) {
      wrap.innerHTML = "";
      return;
    }
    wrap.innerHTML =
      '<div style="font-size:11px;color:var(--muted);margin-bottom:4px;">Recent Staging Bookings:</div>' +
      '<div class="tag-list">' +
      list.map((b) => `<button type="button" class="btn btn-ghost btn-sm recent-bid" data-bid="${b.bookingId}">#${b.bookingId} (${esc(b.status || "")})</button>`).join("") +
      "</div>";
    wrap.querySelectorAll(".recent-bid").forEach((btn) => {
      btn.addEventListener("click", () => {
        $("lookupBookingId").value = btn.dataset.bid;
        fetchBookingDetail(Number(btn.dataset.bid));
      });
    });
  }

  async function submitBooking(bookingType, overrideNetAmount = null) {
    const { errors, rooms, isCorporate, corporatePan } = collectAndValidateGuests(bookingType);
    if (errors.length) {
      $("bookError").innerHTML = errors.map((e) => esc(e)).join("<br>");
      $("bookError").classList.remove("hidden");
      return;
    }
    $("bookError").classList.add("hidden");
    $("bookVoucherBtn").disabled = true;
    $("bookHoldBtn").disabled = true;
    $("bookStatus").textContent = bookingType === "hold" ? "Placing Hold booking on TBO Staging..." : "Booking & Generating Voucher on TBO Staging...";

    try {
      const payload = {
        prebookToken: state.currentPrebook.prebookToken,
        bookingType,
        guestNationality: state.lastSearchMeta.guestNationality,
        isCorporate,
        corporatePan: isCorporate ? corporatePan : undefined,
        contactEmail: $("contactEmail").value.trim(),
        contactPhone: $("contactPhone").value.trim(),
        rooms,
        gst: isCorporate
          ? {
              gstNumber: $("gstNumber").value.trim(),
              companyName: $("gstCompany").value.trim(),
              email: $("gstEmail").value.trim(),
              phone: $("gstPhone").value.trim(),
              address: $("gstAddress").value.trim(),
            }
          : null,
      };
      if (overrideNetAmount != null) payload.overrideNetAmount = overrideNetAmount;

      const r = await api("/api/book", { method: "POST", body: payload });
      addLog("Book (" + bookingType + ")", { status: r.status, ...r.data });

      if (!r.data.ok) {
        if (r.data.hotelBookingStatus === "VerifyPrice" && r.data.newNetAmountIfVerifyPrice) {
          $("bookError").innerHTML = `Price changed during booking (VerifyPrice). <button type="button" id="retryVerifyBtn" class="btn btn-gold btn-sm">Confirm &amp; Retry Booking</button>`;
          $("bookError").classList.remove("hidden");
          $("retryVerifyBtn").addEventListener("click", () => submitBooking(bookingType, r.data.newNetAmountIfVerifyPrice));
        } else {
          $("bookError").textContent = r.data.error || "Booking failed.";
          $("bookError").classList.remove("hidden");
        }
        return;
      }

      saveRecentBooking(r.data.bookingId, r.data.hotelBookingStatus);
      renderBookingResult(r.data);
    } finally {
      $("bookVoucherBtn").disabled = false;
      $("bookHoldBtn").disabled = false;
      $("bookStatus").textContent = "";
    }
  }

  function renderBookingResult(b) {
    $("bookingResultSection").classList.remove("hidden");
    const isHold = !b.voucherStatus;
    const lcdHtml = b.lastCancellationDeadlineUtc
      ? `<div class="alert warn"><strong>Last Cancellation Deadline (LCD — UTC):</strong> ${esc(b.lastCancellationDeadlineUtc)} UTC ${isHold ? "— Hold booking must be vouchered before LCD to avoid auto-cancellation." : ""}</div>`
      : "";
    const cpsHtml = (b.cancelPoliciesUtc || []).length
      ? `<ul class="policy-list">${b.cancelPoliciesUtc.map((cp) => `<li>${esc(fmtCancelPolicy(cp, b.currency))}</li>`).join("")}</ul>`
      : "";

    $("bookingResultContent").innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:10px;">
        <h2 style="margin:0;">${isHold ? "Booking Placed on Hold" : "Booking Confirmed & Vouchered"}</h2>
        <span class="pill ${isHold ? "warn" : "ok"}">${esc(b.hotelBookingStatus || "Booked")} · VoucherStatus: ${b.voucherStatus ? "true" : "false"}</span>
      </div>
      <div class="grid-3" style="margin-bottom:12px;">
        <div class="room-box"><small>Booking ID</small><div><strong>${esc(b.bookingId)}</strong></div></div>
        <div class="room-box"><small>Confirmation No</small><div><strong>${esc(b.confirmationNo || "Pending")}</strong></div></div>
        <div class="room-box"><small>Portal Total Fare</small><div><strong>${fmtMoney(b.totalFare, b.currency)}</strong></div></div>
      </div>
      ${lcdHtml}
      ${cpsHtml ? `<div style="margin-bottom:12px;"><strong>Cancellation Policy (UTC):</strong>${cpsHtml}</div>` : ""}
      <div id="countdown120Box" class="alert info hidden"></div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        ${isHold ? `<button type="button" id="genVoucherNowBtn" class="btn btn-gold">Generate Voucher Now</button>` : ""}
        <button type="button" id="viewFullVoucherBtn" class="btn btn-ghost">Fetch Full Booking Detail / Printable Voucher</button>
        <button type="button" id="cancelThisBookingBtn" class="btn btn-danger">Cancel This Booking</button>
      </div>
    `;

    $("bookingResultSection").scrollIntoView({ behavior: "smooth" });

    if ($("genVoucherNowBtn")) {
      $("genVoucherNowBtn").addEventListener("click", () => runGenerateVoucher(b.bookingId, $("genVoucherNowBtn")));
    }
    $("viewFullVoucherBtn").addEventListener("click", () => {
      switchTab("bookings");
      $("lookupBookingId").value = b.bookingId;
      fetchBookingDetail(b.bookingId);
    });
    $("cancelThisBookingBtn").addEventListener("click", () => {
      switchTab("bookings");
      $("lookupBookingId").value = b.bookingId;
      fetchBookingDetail(b.bookingId);
    });

    // Point #38: Automatic 120-second V10 GetBookingDetail check when pending
    if (b.needs120sCheck) {
      start120sCountdown(b.bookingId);
    } else {
      // Immediately fetch GetBookingDetail in background so voucher is ready
      $("lookupBookingId").value = b.bookingId;
    }
  }

  function start120sCountdown(bookingId) {
    if (state.countdownTimer) clearInterval(state.countdownTimer);
    let sec = 120;
    const box = $("countdown120Box");
    if (!box) return;
    box.classList.remove("hidden");
    box.textContent = `Booking status is pending. Calling V10 GetBookingDetail automatically in ${sec} seconds...`;
    state.countdownTimer = setInterval(() => {
      sec--;
      if (sec <= 0) {
        clearInterval(state.countdownTimer);
        state.countdownTimer = null;
        box.textContent = "120 seconds elapsed — calling V10 GetBookingDetail now...";
        switchTab("bookings");
        $("lookupBookingId").value = bookingId;
        fetchBookingDetail(bookingId);
      } else {
        box.textContent = `Booking status is pending. Calling V10 GetBookingDetail automatically in ${sec} seconds...`;
      }
    }, 1000);
  }

  async function runGenerateVoucher(bookingId, btnEl) {
    const old = btnEl.textContent;
    btnEl.disabled = true;
    btnEl.textContent = "Generating Voucher...";
    try {
      const r = await api("/api/generate-voucher", { method: "POST", body: { bookingId } });
      addLog("GenerateVoucher", { bookingId, status: r.status, ...r.data });
      if (r.data.ok) {
        alert("Voucher generated! Status: " + (r.data.hotelBookingStatus || "Confirmed") + ", Invoice: " + (r.data.invoiceNumber || "—"));
        saveRecentBooking(bookingId, r.data.hotelBookingStatus || "Vouchered");
        switchTab("bookings");
        $("lookupBookingId").value = bookingId;
        fetchBookingDetail(bookingId);
      } else {
        alert("GenerateVoucher response: " + (r.data.error || "Not vouchered"));
      }
    } finally {
      btnEl.disabled = false;
      btnEl.textContent = old;
    }
  }

  async function fetchBookingDetail(bookingId) {
    $("lookupError").classList.add("hidden");
    $("voucherContainer").innerHTML = '<div class="card">Loading Booking Detail from TBO Staging...</div>';
    const r = await api("/api/booking-detail", { method: "POST", body: { bookingId } });
    addLog("GetBookingDetail", { bookingId, status: r.status, ok: r.data.ok, bookingStatus: r.data.detail?.HotelBookingStatus });
    if (!r.ok || !r.data.ok) {
      $("voucherContainer").innerHTML = "";
      $("lookupError").textContent = r.data.error || "Could not load booking detail.";
      $("lookupError").classList.remove("hidden");
      return;
    }
    const d = r.data.detail;
    saveRecentBooking(d.BookingId || bookingId, d.HotelBookingStatus);
    renderVoucher(d);
  }

  function renderVoucher(d) {
    const rooms = Array.isArray(d.Rooms) ? d.Rooms : [];
    const currency = rooms[0]?.PriceBreakUp?.CurrencyCode || d.Currency || "INR";
    const totalAmount =
      d.NetAmount ||
      rooms.reduce((sum, r) => sum + Number(r.PriceBreakUp?.RoomRate || 0) + Number(r.PriceBreakUp?.RoomTax || 0), 0);

    const isHold = !d.VoucherStatus && d.HotelBookingStatus !== "Cancelled";
    const canCancel = d.HotelBookingStatus !== "Cancelled";

    const guestRows = rooms
      .flatMap((rm, idx) =>
        (rm.HotelPassenger || []).map(
          (p) => `
          <tr>
            <td>Room ${idx + 1}</td>
            <td>${esc(p.Title || "")} ${esc(p.FirstName || "")} ${esc(p.LastName || "")} ${p.LeadPassenger ? "<strong>(Lead)</strong>" : ""}</td>
            <td>${p.PaxType === 2 ? "Child" : "Adult"}</td>
            <td>${esc(p.Age ?? "—")}</td>
            <td>${esc(p.PAN || "—")}</td>
          </tr>`
        )
      )
      .join("");

    const roomRows = rooms
      .map(
        (rm, idx) => `
        <tr>
          <td>Room ${idx + 1}</td>
          <td>${esc(rm.RoomTypeName || "—")}</td>
          <td>${esc(rm.AdultCount ?? "—")} Adults, ${esc(rm.ChildCount ?? 0)} Children</td>
          <td>${esc(rm.Inclusion || "—")}</td>
          <td>${fmtMoney(Number(rm.PriceBreakUp?.RoomRate || 0) + Number(rm.PriceBreakUp?.RoomTax || 0), rm.PriceBreakUp?.CurrencyCode || currency)}</td>
        </tr>`
      )
      .join("");

    const cancelHtml = d.LastCancellationDate
      ? `<div><strong>Last Cancellation Deadline (UTC):</strong> ${esc(d.LastCancellationDate)} UTC</div>`
      : "";

    $("voucherContainer").innerHTML = `
      <div class="card no-print" style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;justify-content:space-between;">
        <div>
          <span class="pill ${d.HotelBookingStatus === "Cancelled" ? "err" : d.VoucherStatus ? "ok" : "warn"}">
            Status: ${esc(d.HotelBookingStatus || "Unknown")} · VoucherStatus: ${d.VoucherStatus ? "true" : "false"}
          </span>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-ghost btn-sm" onclick="window.print()">Print / Save Voucher</button>
          ${isHold ? `<button type="button" id="vGenVoucherBtn" class="btn btn-gold btn-sm">Generate Voucher</button>` : ""}
          ${canCancel ? `<button type="button" id="vCancelBtn" class="btn btn-danger btn-sm">Cancel Booking</button>` : ""}
        </div>
      </div>

      <div id="cancelActionBox" class="card hidden no-print">
        <h3 style="margin-top:0;">Cancel Hotel Booking #${esc(d.BookingId)}</h3>
        <div class="grid-2" style="align-items:end;">
          <div>
            <label for="cancelRemarks">Cancellation Remarks</label>
            <input id="cancelRemarks" type="text" value="Customer requested cancellation" />
          </div>
          <div>
            <button type="button" id="confirmCancelBtn" class="btn btn-danger">Confirm Cancellation (SendChangeRequest)</button>
          </div>
        </div>
        <div id="cancelResultMsg" style="margin-top:10px;font-size:13px;"></div>
      </div>

      <div class="voucher-box">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;border-bottom:2px solid #d4af37;padding-bottom:12px;margin-bottom:14px;">
          <div>
            <h2 style="margin:0;">SARVADHARA TRAVELS</h2>
            <div style="font-size:12px;color:#475569;">Hotel Booking Voucher · sarvadharatravels.in · +91 99402 99543</div>
          </div>
          <div style="text-align:right;font-size:13px;">
            <div><strong>Booking ID:</strong> ${esc(d.BookingId)}</div>
            <div><strong>Confirmation No:</strong> ${esc(d.ConfirmationNo || "—")}</div>
            <div><strong>Booking Ref:</strong> ${esc(d.BookingRefNo || "—")}</div>
            <div><strong>TBO Ref:</strong> ${esc(d.TBOReferenceNo || "—")}</div>
            <div><strong>Invoice No:</strong> ${esc(d.InvoiceNumber || "—")}</div>
          </div>
        </div>

        <table class="voucher-table">
          <tr>
            <th>Hotel Name</th><td>${esc(d.HotelName || "Hotel #" + (d.HotelCode || ""))}</td>
            <th>Booking Status</th><td><strong>${esc(d.HotelBookingStatus || "—")}</strong> (Voucher: ${d.VoucherStatus ? "Issued" : "Hold/Pending"})</td>
          </tr>
          <tr>
            <th>Hotel Address</th><td>${esc(d.AddressLine1 || d.City || "—")}</td>
            <th>City</th><td>${esc(d.City || "—")}</td>
          </tr>
          <tr>
            <th>Check-in Date</th><td>${esc(d.CheckInDate || "—")}</td>
            <th>Check-out Date</th><td>${esc(d.CheckOutDate || "—")}</td>
          </tr>
          <tr>
            <th>Booking Date</th><td>${esc(d.BookingDate || "—")}</td>
            <th>Booking Amount</th><td><strong>${fmtMoney(totalAmount, currency)}</strong></td>
          </tr>
        </table>

        <h3>Rooms</h3>
        <table class="voucher-table">
          <thead><tr><th>Room</th><th>Room Type</th><th>Occupancy</th><th>Inclusions</th><th>Amount</th></tr></thead>
          <tbody>${roomRows}</tbody>
        </table>

        <h3>Guests</h3>
        <table class="voucher-table">
          <thead><tr><th>Room</th><th>Guest Name</th><th>Type</th><th>Age</th><th>PAN</th></tr></thead>
          <tbody>${guestRows}</tbody>
        </table>

        <h3>Cancellation Policy (UTC)</h3>
        <div style="font-size:13px;">
          ${cancelHtml}
          ${d.HotelPolicyDetail ? `<div style="margin-top:6px;" id="voucherPolicyBox"></div>` : "<div>As per booked room cancellation terms (UTC).</div>"}
        </div>
      </div>
    `;

    if ($("voucherPolicyBox") && d.HotelPolicyDetail) fillRateConditions($("voucherPolicyBox"), [d.HotelPolicyDetail]);
    if ($("vGenVoucherBtn")) {
      $("vGenVoucherBtn").addEventListener("click", () => runGenerateVoucher(d.BookingId, $("vGenVoucherBtn")));
    }
    if ($("vCancelBtn")) {
      $("vCancelBtn").addEventListener("click", () => $("cancelActionBox").classList.toggle("hidden"));
    }
    if ($("confirmCancelBtn")) {
      $("confirmCancelBtn").addEventListener("click", async () => {
        const btn = $("confirmCancelBtn");
        const msg = $("cancelResultMsg");
        btn.disabled = true;
        msg.textContent = "Submitting SendChangeRequest to TBO Staging...";
        try {
          const r = await api("/api/cancel", {
            method: "POST",
            body: { bookingId: d.BookingId, remarks: $("cancelRemarks").value.trim() },
          });
          addLog("SendChangeRequest", { bookingId: d.BookingId, ...r.data });
          if (!r.data.ok) {
            msg.innerHTML = '<span style="color:#fca5a5;">Cancel failed: ' + esc(r.data.error || "Unknown error") + "</span>";
            return;
          }
          const cid = r.data.changeRequestId;
          msg.textContent = `Cancellation submitted (ChangeRequestId: ${cid}). Checking GetChangeRequestStatus...`;
          if (cid) {
            const st = await api("/api/cancel-status", { method: "POST", body: { changeRequestId: cid } });
            addLog("GetChangeRequestStatus", { changeRequestId: cid, ...st.data });
            msg.innerHTML = `<span style="color:#86efac;">ChangeRequestId #${esc(cid)} — Status: ${esc(st.data.result?.ChangeRequestStatus)} (Refunded: ${esc(st.data.result?.RefundedAmount ?? "—")}, Charge: ${esc(st.data.result?.CancellationCharge ?? "—")})</span>`;
          }
          setTimeout(() => fetchBookingDetail(d.BookingId), 2000);
        } finally {
          btn.disabled = false;
        }
      });
    }
  }

  function switchTab(name) {
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
    ["search", "bookings", "logs"].forEach((t) => {
      $("tab-" + t).classList.toggle("hidden", t !== name);
    });
  }

  // Event bindings
  function bindEvents() {
    $("loginForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      $("loginError").classList.add("hidden");
      $("loginSubmit").disabled = true;
      try {
        const r = await api("/api/auth/login", {
          method: "POST",
          body: { username: $("loginUser").value.trim(), password: $("loginPass").value },
        });
        if (!r.ok || !r.data.ok) {
          showLogin(r.data.error || "Invalid credentials.");
          return;
        }
        state.token = r.data.token;
        sessionStorage.setItem(TOKEN_KEY, state.token);
        showPortal(r.data.username);
      } catch (err) {
        showLogin("Could not reach Hotel Demo API: " + err.message);
      } finally {
        $("loginSubmit").disabled = false;
      }
    });

    $("logoutBtn").addEventListener("click", async () => {
      try { await api("/api/auth/logout", { method: "POST" }); } catch {}
      state.token = "";
      sessionStorage.removeItem(TOKEN_KEY);
      showLogin("");
    });

    document.querySelectorAll(".tab-btn").forEach((b) => {
      b.addEventListener("click", () => switchTab(b.dataset.tab));
    });

    $("searchMode").addEventListener("change", () => {
      const isHotel = $("searchMode").value === "hotel";
      $("cityFieldWrap").classList.toggle("hidden", isHotel);
      $("hotelFieldWrap").classList.toggle("hidden", !isHotel);
      $("hotelPickerWrap").classList.toggle("hidden", !isHotel);
    });

    $("countrySelect").addEventListener("change", () => loadCitiesForCountry($("countrySelect").value));

    $("loadCityHotelsBtn").addEventListener("click", async () => {
      const city = $("citySelect").value;
      const q = $("hotelNameSearch").value.trim();
      const wrap = $("cityHotelMatches");
      wrap.innerHTML = '<span style="font-size:12px;color:var(--muted);">Loading hotels...</span>';
      const r = await api(`/api/static/hotels?city=${encodeURIComponent(city)}&q=${encodeURIComponent(q)}`);
      if (!r.ok) {
        wrap.innerHTML = '<span style="color:#fca5a5;">Could not load hotels.</span>';
        return;
      }
      wrap.innerHTML = (r.data.hotels || [])
        .slice(0, 20)
        .map((h) => `<button type="button" class="btn btn-ghost btn-sm pick-hotel-btn" data-code="${esc(h.HotelCode)}">${esc(h.HotelName)} (${esc(h.HotelCode)})</button>`)
        .join("") || '<span style="font-size:12px;color:var(--muted);">No matching hotels in city.</span>';
      wrap.querySelectorAll(".pick-hotel-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          const cur = $("hotelCodesInput").value.trim();
          const codes = cur ? cur.split(",").map((s) => s.trim()).filter(Boolean) : [];
          if (!codes.includes(btn.dataset.code)) codes.push(btn.dataset.code);
          $("hotelCodesInput").value = codes.join(",");
        });
      });
    });

    $("addRoomBtn").addEventListener("click", () => {
      if (state.rooms.length >= 6) return;
      state.rooms.push({ Adults: 1, Children: 0, ChildrenAges: [] });
      renderRoomsBuilder();
    });

    // Quick test presets for TBO reviewer
    $("presetChennai").addEventListener("click", () => {
      $("searchMode").value = "city";
      $("searchMode").dispatchEvent(new Event("change"));
      $("countrySelect").value = "IN";
      loadCitiesForCountry("IN").then(() => { $("citySelect").value = "127343"; });
    });
    $("presetDubai").addEventListener("click", () => {
      $("searchMode").value = "city";
      $("searchMode").dispatchEvent(new Event("change"));
      $("countrySelect").value = "AE";
      loadCitiesForCountry("AE").then(() => { $("citySelect").value = "115936"; });
    });
    $("presetRsp").addEventListener("click", () => {
      $("searchMode").value = "hotel";
      $("searchMode").dispatchEvent(new Event("change"));
      $("countrySelect").value = "IN";
      enforceNationalityRule();
      $("hotelCodesInput").value = RSP_SAMPLE_CODES;
    });
    $("presetPub").addEventListener("click", () => {
      $("searchMode").value = "hotel";
      $("searchMode").dispatchEvent(new Event("change"));
      $("countrySelect").value = "AE";
      enforceNationalityRule();
      $("hotelCodesInput").value = PUB_SAMPLE_CODES;
    });

    $("searchForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      $("searchError").classList.add("hidden");
      $("prebookSection").classList.add("hidden");
      $("bookingResultSection").classList.add("hidden");
      $("searchBtn").disabled = true;
      $("searchStatus").textContent = "Searching all hotels in the city on TBO Hotel Staging in parallel (100 codes/batch)...";

      try {
        const mode = $("searchMode").value;
        const payload = {
          searchMode: mode,
          countryCode: $("countrySelect").value,
          cityCode: $("citySelect").value,
          hotelCodes: mode === "hotel" ? $("hotelCodesInput").value : undefined,
          checkIn: $("checkIn").value,
          checkOut: $("checkOut").value,
          guestNationality: $("nationalitySelect").value,
          paxRooms: state.rooms,
          filters: {
            refundable: $("apiRefundable").value === "true",
            mealType: $("apiMealFilter").value,
            starRating: $("apiStarFilter").value,
          },
        };
        const r = await api("/api/search", { method: "POST", body: payload });
        addLog("Search", { status: r.status, searchMeta: r.data.searchMeta, error: r.data.error });

        if (!r.ok || !r.data.ok) {
          $("searchError").textContent = r.data.error || "Search failed.";
          $("searchError").classList.remove("hidden");
          $("resultsSection").classList.add("hidden");
          return;
        }

        state.lastSearchMeta = r.data.searchMeta;
        state.allHotels = r.data.hotels || [];

        const m = r.data.searchMeta;
        const rtList = (m.batchLogs || []).map((b) => `B${b.batch}:${b.codesCount}codes/${b.responseTimePassed}s, sent +${b.dispatchedOffsetMs ?? 0}ms, took ${(Number(b.durationMs || 0) / 1000).toFixed(1)}s`).join("; ");
        $("searchMetaBanner").innerHTML =
          `<strong>Search Complete:</strong> ${m.totalHotelsReturned} hotel(s) returned across <strong>${m.batchesSent}</strong> ${m.parallel ? "parallel (dispatched together)" : ""} batch(es) (${m.searchMode === "city" && m.totalCodesInCity != null ? `${m.totalCodesRequested} of ${m.totalCodesInCity} hotel codes in city searched` : `${m.totalCodesRequested} codes checked`} in ${(m.totalDurationMs / 1000).toFixed(1)}s). Batches: ${esc(rtList)}`;
        $("searchMetaBanner").classList.remove("hidden");
        $("resultsSection").classList.remove("hidden");
        renderFilteredHotels();
      } catch (err) {
        $("searchError").textContent = err.message;
        $("searchError").classList.remove("hidden");
      } finally {
        $("searchBtn").disabled = false;
        $("searchStatus").textContent = "";
      }
    });

    ["fName", "fStar", "fMeal", "fMaxPrice", "fRefOnly", "fSort"].forEach((id) => {
      $(id).addEventListener("input", renderFilteredHotels);
      $(id).addEventListener("change", renderFilteredHotels);
    });
    $("resetFiltersBtn").addEventListener("click", () => {
      $("fName").value = "";
      $("fStar").value = "all";
      $("fMeal").value = "all";
      $("fMaxPrice").value = "";
      $("fRefOnly").checked = false;
      $("fSort").value = "priceAsc";
      renderFilteredHotels();
    });

    $("backToResultsBtn").addEventListener("click", () => {
      $("prebookSection").classList.add("hidden");
      $("resultsSection").classList.remove("hidden");
    });

    $("isCorporateCheck").addEventListener("change", () => {
      const on = $("isCorporateCheck").checked;
      const showGst = on && Boolean(state.currentPrebook?.validationInfo?.GSTAllowed);
      $("gstFields").classList.toggle("hidden", !showGst);
      if ($("corporatePanWrap")) $("corporatePanWrap").classList.toggle("hidden", !on);
      // PAN labels: corporate booking uses the Corporate PAN
      document.querySelectorAll("#guestFormsContainer .g-pan[type=text]").forEach((inp) => {
        inp.placeholder = on ? "Optional (Corporate PAN used)" : inp.dataset.ph || inp.placeholder;
      });
    });

    $("bookVoucherBtn").addEventListener("click", () => submitBooking("voucher"));
    $("bookHoldBtn").addEventListener("click", () => submitBooking("hold"));

    $("lookupBtn").addEventListener("click", () => {
      const id = Number($("lookupBookingId").value || 0);
      if (!id) {
        $("lookupError").textContent = "Please enter a valid numeric Booking ID.";
        $("lookupError").classList.remove("hidden");
        return;
      }
      fetchBookingDetail(id);
    });

    $("clearLogsBtn").addEventListener("click", () => {
      state.apiLogs = [];
      $("apiLogsPre").textContent = "Logs cleared.";
    });
  }

  async function boot() {
    initDates();
    bindEvents();
    try {
      // No saved session: show the login directly (avoids a 401 console error on first visit)
      if (!state.token) {
        showLogin("");
        return;
      }
      const r = await api("/api/auth/me");
      if (r.ok && r.data.authenticated) {
        showPortal(r.data.username);
        return;
      }
    } catch {}
    showLogin("");
  }

  boot();
})();

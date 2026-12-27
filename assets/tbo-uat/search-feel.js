/* Flight search: route banner (uberdesigner "aerie"), date range sheet (uberdesigner "orvi-calendar"),
   in Sarvadhara maroon, gold and cream. The real form fields stay the source of truth: this file only
   reads them and writes dates back with the same change events the booking code already listens to. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var form = $("searchForm"), from = $("originInput"), to = $("destInput"), dep = $("departInput"), ret = $("returnInput"), retWrap = $("returnWrap");
  if (!form || !from || !to || !dep) return;
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var MS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  var todayIso = function () { return new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10); };
  var parse = function (iso) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ""); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null; };
  var iso = function (d) { return d.toISOString().slice(0, 10); };
  var addDays = function (d, n) { return new Date(d.getTime() + n * 864e5); };
  var nice = function (s) { var d = parse(s); return d ? WD[d.getUTCDay()] + ", " + d.getUTCDate() + " " + MS[d.getUTCMonth()] : ""; };
  var returnOn = function () { return retWrap && !retWrap.hidden; };

  /* ---------- 1. Route banner: big codes with a plane on a curved line (aerie) ---------- */
  var place = function (v) {
    var m = /^([A-Z]{3})\s+—\s+(.+)$/.exec(String(v || "").trim());
    return m ? { code: m[1], city: m[2].split(",")[0] } : null;
  };
  var grid = form.querySelector(".route-grid");
  var banner = document.createElement("div");
  banner.className = "sf-route"; banner.hidden = true; banner.setAttribute("aria-live", "polite");
  if (grid) grid.insertAdjacentElement("beforebegin", banner);
  function paintRoute() {
    var a = place(from.value), b = place(to.value);
    if (!a && !b) { banner.hidden = true; return; }
    banner.hidden = false;
    var end = function (p, side) {
      return '<div class="sf-end ' + side + '"><b class="' + (p ? "" : "ph") + '">' + (p ? esc(p.code) : "···") + '</b><span>' + (p ? esc(p.city) : (side === "l" ? "From" : "Where to?")) + "</span></div>";
    };
    var both = a && b;
    banner.classList.toggle("is-set", !!both);
    banner.innerHTML = end(a, "l") +
      '<div class="sf-mid" aria-hidden="true"><svg viewBox="0 0 160 52"><path class="sf-arc" d="M6 46 Q80 -10 154 46"/><circle cx="6" cy="46" r="3.5"/><circle cx="154" cy="46" r="3.5"/><g class="sf-plane"><path d="M-8-3.5 8 0-8 3.5-5 0z"/></g></svg></div>' +
      end(b, "r");
    banner.setAttribute("aria-label", both ? "Route " + a.city + " to " + b.city : "Route");
  }
  ["change", "input"].forEach(function (t) { from.addEventListener(t, paintRoute); to.addEventListener(t, paintRoute); });
  var swap = $("swapBtn"); if (swap) swap.addEventListener("click", function () { setTimeout(paintRoute, 0); });
  paintRoute();

  /* ---------- 2. Date range sheet (orvi-calendar) ---------- */
  [dep, ret].forEach(function (inp) {
    if (!inp) return;
    inp.readOnly = true;                       // our sheet replaces the phone's own date wheel here
    inp.setAttribute("inputmode", "none");
    inp.classList.add("sf-date");
    var lab = inp.closest("label");
    if (lab) {
      lab.classList.add("sf-date-lab");
      var show = document.createElement("span"); show.className = "sf-date-show"; lab.appendChild(show);
    }
  });
  function paintFields() {
    [dep, ret].forEach(function (inp) {
      if (!inp) return; var s = inp.closest("label") && inp.closest("label").querySelector(".sf-date-show");
      if (s) { s.textContent = inp.value ? nice(inp.value) : "Add date"; s.classList.toggle("ph", !inp.value); }
    });
  }
  [dep, ret].forEach(function (i) { if (i) i.addEventListener("change", paintFields); });
  paintFields();

  var sheet = document.createElement("div");
  sheet.className = "sf-sheet"; sheet.hidden = true;
  sheet.setAttribute("role", "dialog"); sheet.setAttribute("aria-modal", "true"); sheet.setAttribute("aria-label", "Choose travel dates");
  sheet.innerHTML =
    '<div class="sf-veil" data-close></div>' +
    '<div class="sf-card">' +
      '<div class="sf-grab" aria-hidden="true"></div>' +
      '<header class="sf-head">' +
        '<button type="button" class="sf-pick" data-which="dep"><small>Departure</small><b id="sfDep">Add date</b></button>' +
        '<span class="sf-nights" id="sfNights"></span>' +
        '<button type="button" class="sf-pick" data-which="ret" id="sfRetBtn"><small>Return</small><b id="sfRet">Add date</b></button>' +
        '<button type="button" class="sf-x" data-close aria-label="Close">×</button>' +
      '</header>' +
      '<div class="sf-week" aria-hidden="true">' + WD.map(function (d) { return "<span>" + d.slice(0, 2) + "</span>"; }).join("") + "</div>" +
      '<div class="sf-months" id="sfMonths"></div>' +
      '<footer class="sf-foot"><p id="sfHint"></p><button type="button" class="sf-done" id="sfDone">Done</button></footer>' +
    "</div>";
  document.body.appendChild(sheet);
  var months = $("sfMonths"), state = { dep: "", ret: "", which: "dep" };

  function renderMonths() {
    var min = parse(todayIso()), start = new Date(Date.UTC(min.getUTCFullYear(), min.getUTCMonth(), 1)), html = "";
    var d0 = parse(state.dep), r0 = parse(state.ret);
    for (var k = 0; k < 12; k++) {
      var first = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + k, 1));
      var y = first.getUTCFullYear(), m = first.getUTCMonth(), days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
      html += '<section class="sf-month" data-ym="' + y + "-" + m + '"><h4>' + MON[m] + " " + y + '</h4><div class="sf-days">';
      for (var b = 0; b < first.getUTCDay(); b++) html += "<span></span>";
      for (var d = 1; d <= days; d++) {
        var day = new Date(Date.UTC(y, m, d)), id = iso(day), cls = [];
        var off = day < min || (state.which === "ret" && d0 && day < d0);
        if (off) cls.push("off");
        if (id === iso(min)) cls.push("today");
        if (d0 && id === state.dep) { cls.push("s"); if (r0 && state.ret !== state.dep) cls.push("has-e"); }
        if (r0 && id === state.ret) cls.push("e");
        if (d0 && r0 && day > d0 && day < r0) cls.push("in");
        if (state.justPicked === id) cls.push("roll");
        html += '<button type="button" data-d="' + id + '" class="' + cls.join(" ") + '"' + (off ? " disabled" : "") + ' aria-label="' + nice(id) + " " + y + '"><span>' + d + "</span></button>";
      }
      html += "</div></section>";
    }
    months.innerHTML = html; state.justPicked = "";
    $("sfDep").textContent = state.dep ? nice(state.dep) : "Add date";
    $("sfRet").textContent = state.ret ? nice(state.ret) : "Add date";
    $("sfRetBtn").hidden = !returnOn();
    sheet.querySelectorAll(".sf-pick").forEach(function (p) { p.classList.toggle("on", p.dataset.which === state.which); });
    var n = d0 && r0 ? Math.round((r0 - d0) / 864e5) : 0;
    $("sfNights").textContent = returnOn() && n > 0 ? n + (n === 1 ? " night" : " nights") : returnOn() && n === 0 && d0 && r0 ? "Same day" : "";
    $("sfHint").textContent = !returnOn() ? "Pick your departure date" : state.which === "dep" ? "Pick your departure date" : "Now pick your return date";
  }
  function scrollToMonth(isoDate) {
    var d = parse(isoDate) || parse(todayIso());
    var sec = months.querySelector('[data-ym="' + d.getUTCFullYear() + "-" + d.getUTCMonth() + '"]');
    if (sec) months.scrollTop = sec.offsetTop - months.offsetTop - 4;
  }
  var lastFocus = null;
  function open(which) {
    lastFocus = document.activeElement;
    state.dep = dep.value; state.ret = ret && returnOn() ? ret.value : "";  // one way: no return date shown state.which = which === "ret" && returnOn() ? "ret" : "dep";
    sheet.hidden = false; document.body.classList.add("sf-open");
    renderMonths();
    requestAnimationFrame(function () { sheet.classList.add("in"); scrollToMonth(state.which === "ret" ? (state.ret || state.dep) : state.dep); var t = months.querySelector(".s,.e") || months.querySelector("button:not([disabled])"); if (t) t.focus({ preventScroll: true }); });
  }
  function close(apply) {
    if (apply) {
      if (state.dep && state.dep !== dep.value) { dep.value = state.dep; dep.dispatchEvent(new Event("input", { bubbles: true })); dep.dispatchEvent(new Event("change", { bubbles: true })); }
      if (ret && returnOn() && state.ret !== ret.value) { ret.value = state.ret; ret.dispatchEvent(new Event("input", { bubbles: true })); ret.dispatchEvent(new Event("change", { bubbles: true })); }
      paintFields();
    }
    sheet.classList.remove("in"); document.body.classList.remove("sf-open");
    setTimeout(function () { sheet.hidden = true; }, 220);
    if (lastFocus && lastFocus.focus) try { lastFocus.focus({ preventScroll: true }); } catch (e) {}
  }
  months.addEventListener("click", function (e) {
    var b = e.target.closest("button[data-d]"); if (!b || b.disabled) return;
    var v = b.dataset.d; state.justPicked = v;
    if (state.which === "dep") {
      state.dep = v;
      if (state.ret && parse(state.ret) < parse(v)) state.ret = "";
      if (returnOn()) { state.which = "ret"; renderMonths(); return; }
      renderMonths(); setTimeout(function () { close(true); }, 180); return;
    }
    state.ret = v; renderMonths(); setTimeout(function () { close(true); }, 260);
  });
  sheet.addEventListener("click", function (e) {
    if (e.target.closest("[data-close]")) close(false);
    var p = e.target.closest(".sf-pick"); if (p) { state.which = p.dataset.which; renderMonths(); }
  });
  $("sfDone").addEventListener("click", function () { close(true); });
  sheet.addEventListener("keydown", function (e) {
    if (e.key === "Escape") { e.preventDefault(); close(false); return; }
    var b = e.target.closest && e.target.closest("button[data-d]");
    if (b && /^Arrow/.test(e.key)) {
      e.preventDefault();
      var step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
      var n = months.querySelector('button[data-d="' + iso(addDays(parse(b.dataset.d), step)) + '"]:not([disabled])');
      if (n) n.focus();
    }
  });
  // open on tap of the field (capture, so the page's own native-picker opener never runs for these two)
  [dep, ret].forEach(function (inp) {
    if (!inp) return;
    var lab = inp.closest("label") || inp;
    lab.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); open(inp === ret ? "ret" : "dep"); }, true);
    inp.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(inp === ret ? "ret" : "dep"); } });
  });
  // a read-only field is skipped by the browser's own "required" check, so check the return date ourselves
  form.addEventListener("submit", function (e) {
    if (returnOn() && ret && !ret.value) { e.preventDefault(); e.stopImmediatePropagation(); open("ret"); }
  }, true);
  // some booking code fills these fields without events (saved searches, the date strip): keep the display in step
  var seen = "";
  setInterval(function () {
    var now = [from.value, to.value, dep.value, ret ? ret.value : "", returnOn()].join("|");
    if (now !== seen) { seen = now; paintRoute(); paintFields(); }
  }, 600);
  /* ---------- 3. Waiting screen: a plane flies a dotted orbit round a small globe behind Sarathi (outfar) ---------- */
  var guide = $("loadingGuide");
  if (guide && !guide.querySelector(".sf-orbit")) {
    var orb = document.createElement("span");
    orb.className = "sf-orbit"; orb.setAttribute("aria-hidden", "true");
    orb.innerHTML = '<svg viewBox="0 0 300 300"><g class="sf-globe"><circle cx="150" cy="150" r="118"/><ellipse cx="150" cy="150" rx="118" ry="44"/><ellipse cx="150" cy="150" rx="118" ry="88"/><ellipse cx="150" cy="150" rx="44" ry="118"/><ellipse cx="150" cy="150" rx="88" ry="118"/></g>' +
      '<path id="sfOrbitPath" class="sf-orbit-path" d="M22 170 C 40 70, 260 40, 280 130 C 296 210, 90 270, 22 170 Z"/>' +
      '<g class="sf-orbit-plane"><path d="M-11-4.5 11 0-11 4.5-7 0z"/></g></svg>';
    guide.insertBefore(orb, guide.firstChild);
  }
  /* ---------- 4. Seats: the seat you tap flies into a small pass at the top (check-in) ---------- */
  var ssr = $("ssrBox");
  if (ssr) {
    var spass = document.createElement("div");
    spass.className = "sf-spass"; spass.hidden = true; spass.setAttribute("aria-live", "polite");
    ssr.insertAdjacentElement("beforebegin", spass);
    var paintPass = function () {
      var sels = ssr.querySelectorAll('select[data-sr="seat"]');
      if (!sels.length) { spass.hidden = true; return; }
      var names = Array.prototype.map.call(ssr.querySelectorAll(".sr-pax > summary b"), function (b) { return b.textContent.trim(); });
      var by = {};
      sels.forEach(function (sl) { var p = sl.dataset.p; (by[p] = by[p] || []).push(sl.value || ""); });
      var keys = Object.keys(by).sort(function (a, b) { return a - b; });
      spass.hidden = false;
      spass.innerHTML = '<div class="sf-spass-head"><span>Your seats</span><small>' + (keys.every(function (k) { return by[k].every(Boolean); }) ? "All chosen" : "Tap a seat on the map") + "</small></div>" +
        '<div class="sf-spass-row">' + keys.map(function (k) {
          var v = by[k].filter(Boolean).join(" · ");
          return '<div class="sf-spass-p" data-p="' + esc(k) + '"><small>' + esc(names[k] || ("Traveller " + (+k + 1))) + '</small><b class="' + (v ? "" : "ph") + '">' + esc(v || "—") + "</b></div>";
        }).join("") + "</div>";
    };
    var setTop = function () { var t = document.querySelector(".top"); var h = 0; if (t && /sticky|fixed/.test(getComputedStyle(t).position)) h = t.getBoundingClientRect().height; document.documentElement.style.setProperty("--sf-top", (h + 6) + "px"); };
    setTop(); addEventListener("resize", setTop);
    var mo = new MutationObserver(function () { clearTimeout(mo.t); mo.t = setTimeout(paintPass, 60); });
    mo.observe(ssr, { childList: true, subtree: true });
    ssr.addEventListener("change", function () { setTimeout(paintPass, 30); });
    ssr.addEventListener("click", function (e) {
      var seat = e.target.closest(".sm-seat"); if (!seat || seat.disabled) return;
      var grid = seat.closest(".sm-grid"), p = grid && grid.dataset.p;
      setTimeout(function () {
        paintPass();
        var slot = spass.querySelector('.sf-spass-p[data-p="' + p + '"] b');
        if (!slot || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        var a = seat.getBoundingClientRect(), z = slot.getBoundingClientRect();
        if (z.bottom < 0 || z.top > innerHeight) return;           // pass is off screen: no flight
        var chip = document.createElement("span");
        chip.className = "sf-chip"; chip.textContent = seat.dataset.code || "";
        chip.style.left = a.left + a.width / 2 + "px"; chip.style.top = a.top + a.height / 2 + "px";
        document.body.appendChild(chip);
        requestAnimationFrame(function () { chip.style.transform = "translate(" + (z.left + 20 - a.left - a.width / 2) + "px," + (z.top + z.height / 2 - a.top - a.height / 2) + "px) scale(.85)"; chip.style.opacity = "0.2"; });
        setTimeout(function () { chip.remove(); slot.classList.add("pop"); setTimeout(function () { slot.classList.remove("pop"); }, 400); }, 620);
      }, 40);
    });
  }
  window.__svSearchFeel = { open: open, paintRoute: paintRoute, paintFields: paintFields };
})();

/* Services board: tiles wave in from the centre the first time the board is shown. */
(function () {
  var box = document.getElementById("options");
  if (!box) return;
  var tiles = box.querySelectorAll(".opts > li");
  var cols = window.matchMedia("(max-width:900px)").matches ? 2 : 4;
  tiles.forEach(function (li, i) {
    var r = Math.floor(i / cols), c = i % cols, cr = 1, cc = (cols - 1) / 2;
    li.style.setProperty("--d", Math.round(Math.abs(r - cr) + Math.abs(c - cc)));
  });
  var done = false;
  function show() { if (done) return; done = true; box.classList.add("tiles-in"); }
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting && e.intersectionRatio > 0.15) { show(); io.disconnect(); } });
    }, { threshold: [0, 0.15, 0.4] });
    io.observe(box);
  } else show();
})();
/* Phones: the arrow capsule never sits on top of a page's tiles or text. On a page you scroll, it shows
   at the end of the page (where there is empty room) and while you scroll back up; on films it always shows. */
(function () {
  if (!window.matchMedia) return;
  var mq = matchMedia("(max-width:760px)"), last = new WeakMap();
  function update(el, up) {
    if (!mq.matches) { document.body.classList.remove("nav-tuck"); return; }
    if (!el || el.scrollHeight <= el.clientHeight + 4) { document.body.classList.remove("nav-tuck"); return; }
    var atEnd = el.scrollTop + el.clientHeight >= el.scrollHeight - 4;
    document.body.classList.toggle("nav-tuck", !(atEnd || up));
  }
  function active() {
    var list = document.querySelectorAll(".scene.scroller");
    for (var i = 0; i < list.length; i++) { var r = list[i].getBoundingClientRect(), cs = getComputedStyle(list[i]);
      if (r.width && r.height && cs.visibility !== "hidden" && cs.opacity !== "0" && list[i].classList.contains("on")) return list[i]; }
    return null;
  }
  document.addEventListener("scroll", function (e) {
    var el = e.target; if (!el || !el.classList || !el.classList.contains("scroller")) return;
    var y = el.scrollTop, prev = last.has(el) ? last.get(el) : y; last.set(el, y);
    update(el, y < prev - 2 && y > 40);
  }, { capture: true, passive: true });
  function check() { update(active(), false); }
  addEventListener("hashchange", function () { document.body.classList.remove("nav-tuck"); setTimeout(check, 700); setTimeout(check, 1500); });
  addEventListener("resize", check);
  setTimeout(check, 1500);
})();
/* Service plan cards: a small live card at the top of each enquiry form that fills in as the customer types
   (after uberdesigner "glass-line", "check-in", "larkway" and "ticket-seller", in Sarvadhara colours). */
(function () {
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var fmtDate = function (v) { if (!v) return ""; var d = new Date(v + "T12:00:00"); return isNaN(d) ? v : d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" }); };
  var CARDS = {
    "car-rentals": {
      kind: "Your ride", cls: "lp-car",
      html: '<div class="lp-route"><span class="lp-stop"><i></i><b data-f="pickup" data-ph="Pickup"></b></span><span class="lp-line"><em></em></span><span class="lp-stop lp-r"><i></i><b data-f="drop" data-ph="Drop"></b></span></div>' +
        '<div class="lp-row"><span><small>Date</small><b data-f="date" data-ph="Pick a date" data-t="date"></b></span><span><small>Car</small><b data-f="car_type" data-ph="Any car"></b></span></div>',
      done: function (f) { return !!(f.pickup && f.drop); }
    },
    "visa": {
      kind: "Application", cls: "lp-visa",
      html: '<div class="lp-pp"><span class="lp-ppic" aria-hidden="true"></span><div><small>Service</small><b data-f="doc_service" data-ph="Tell us what you need"></b></div><span class="lp-scan" aria-hidden="true"></span></div>' +
        '<div class="lp-row"><span><small>Applicants</small><b data-f="doc_applicants" data-ph="1"></b></span><span><small>City</small><b data-f="doc_city" data-ph="Chennai"></b></span></div>',
      done: function (f) { return !!f.doc_service; }
    },
    "holidays": {
      kind: "Holiday plan", cls: "lp-hol",
      html: '<div class="lp-dest"><b data-f="tour_destination" data-ph="Where to?"></b><span class="lp-sun" aria-hidden="true"></span></div>' +
        '<div class="lp-row"><span><small>From</small><b data-f="tour_start" data-ph="Pick a date" data-t="date"></b></span><span><small>Travellers</small><b data-f="tour_pax" data-ph="2"></b></span></div>',
      done: function (f) { return !!f.tour_destination; }
    },
    "export-import": {
      kind: "Shipment", cls: "lp-exp",
      html: '<div class="lp-route"><span class="lp-stop"><i></i><b>India</b></span><span class="lp-line lp-sea"><em></em></span><span class="lp-stop lp-r"><i></i><b data-f="trade_destination" data-ph="Destination"></b></span></div>' +
        '<div class="lp-row"><span><small>Product</small><b data-f="trade_product" data-ph="Your product"></b></span><span><small>Quantity</small><b data-f="trade_qty" data-ph="—"></b></span></div>',
      done: function (f) { return !!(f.trade_product && f.trade_destination); }
    }
  };
  Object.keys(CARDS).forEach(function (key) {
    var sec = document.getElementById("svc-" + key), c = CARDS[key];
    var form = sec && sec.querySelector("form"); if (!form) return;
    var card = form.closest(".card"), sm = card && card.querySelector("p.sm");
    var el = document.createElement("div");
    el.className = "lp " + c.cls; el.setAttribute("aria-hidden", "true");
    el.innerHTML = '<div class="lp-head"><span>' + c.kind + '</span><span class="lp-state">Draft</span></div>' + c.html;
    (sm || card.querySelector("h3")).insertAdjacentElement("afterend", el);
    function paint() {
      var f = {};
      form.querySelectorAll("input[name]").forEach(function (i) { f[i.name] = (i.value || "").trim(); });
      el.querySelectorAll("[data-f]").forEach(function (b) {
        var v = f[b.dataset.f]; if (v && b.dataset.t === "date") v = fmtDate(v);
        b.textContent = v || b.dataset.ph || ""; b.classList.toggle("ph", !v);
      });
      var ok = c.done(f) && f.name && f.phone;
      el.classList.toggle("is-ready", !!c.done(f));
      el.querySelector(".lp-state").textContent = ok ? "Ready to send" : c.done(f) ? "Add your name and phone" : "Draft";
    }
    form.addEventListener("input", paint); form.addEventListener("change", paint); paint();
  });
})();

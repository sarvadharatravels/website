/* Sarathi "Sending, please wait…" animation + celebration for FormSubmit forms.
   - Forms posting to formsubmit.co are sent in the page (fetch) so we know exactly when FormSubmit answers.
   - Forms that call form.submit() themselves (assets/app.js) get the sending animation until the page moves on.
   Opt out on a form with data-sx="off". Needs no other script. */
(function () {
  "use strict";
  if (window.__sxSending) return;
  window.__sxSending = true;
  var reduced = false;
  try { reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) {}
  var SCRIPT = document.currentScript || document.querySelector('script[src*="sarathi-sending.js"]');
  var BASE = (SCRIPT && SCRIPT.src) ? SCRIPT.src.replace(/[^/]+$/, "") : "assets/";
  var VID = BASE + "../3d/sarathi/pilot";
  var AJAX = "https://formsubmit.co/ajax/info@sarvadharatravels.in";
  var PHONE = "+91 99402 99543", TEL = "tel:+919940299543", WA = "https://wa.me/919940299543";
  var root = null, slowTimer = 0, lastForm = null;
  var PORTRAIT = "3d/sarathi/pilot";
  function mountPortrait() {
    if (!root) return;
    var box = root.querySelector(".sx-hero");
    if (!box || box.querySelector(".sx-portrait")) return;
    var el;
    if (reduced) {
      el = document.createElement("img");
      el.src = PORTRAIT + ".jpg?v=pilot1";
    } else {
      el = document.createElement("video");
      el.muted = true;
      el.defaultMuted = true;
      el.loop = true;
      el.autoplay = true;
      el.playsInline = true;
      el.setAttribute("muted", "");
      el.setAttribute("playsinline", "");
      el.poster = PORTRAIT + ".jpg?v=pilot1";
      el.src = PORTRAIT + ".mp4?v=pilot1";
    }
    el.className = "sx-portrait";
    el.setAttribute("aria-hidden", "true");
    el.width = 128;
    el.height = 128;
    box.appendChild(el);
    var sad = document.createElement("img");
    sad.className = "sx-portrait sx-sad";
    sad.src = PORTRAIT + "-sad.jpg?v=pilot1";
    sad.alt = "";
    sad.width = 128;
    sad.height = 128;
    box.appendChild(sad);
    if (el.play) { var p = el.play(); if (p && p.catch) p.catch(function () {}); }
  }

  function isFS(form) {
    return form && form.tagName === "FORM" && /formsubmit\.co/.test(form.getAttribute("action") || "") && form.getAttribute("data-sx") !== "off";
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function medallion(extra) {
    var media = reduced
      ? '<img src="' + VID + '.jpg?v=pilot1" alt="" width="66" height="66">'
      : '<video muted loop autoplay playsinline preload="auto" poster="' + VID + '.jpg?v=pilot1"><source src="' + VID + '.mp4?v=pilot1" type="video/mp4"></video>';
    return '<div class="sx-med" aria-hidden="true">' + media + (extra || "") + "</div>";
  }
  function confetti() { var h = ""; for (var i = 0; i < 22; i++) h += '<i style="left:' + (3 + i * 4.4) + "%;animation-delay:" + ((i % 7) * 0.22).toFixed(2) + "s;animation-duration:" + (1.9 + (i % 5) * 0.3).toFixed(1) + 's"></i>'; return h; }

  function ensure() {
    if (root) return root;
    root = document.createElement("div");
    root.className = "sx-send";
    root.hidden = true;
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-labelledby", "sxTitle");
    root.innerHTML =
      '<div class="sx-send-bd"></div><div class="sx-send-card">' +
      '<div class="sx-hero" aria-hidden="true"><span class="sx-cloud c1"></span><span class="sx-cloud c2"></span><div class="sx-conf">' + confetti() + '</div></div>' +
      '<div class="sx-view v-sending">' +
      '<h2 id="sxTitle" aria-live="polite">Sending, please wait<span class="sx-dots"><span>.</span><span>.</span><span>.</span></span></h2>' +
      '<p class="sx-sub">Sarathi is carrying your message to our desk. This can take up to a minute, so please keep this page open.</p>' +
      '<div class="sx-bar" aria-hidden="true"><i></i></div></div>' +
      '<div class="sx-view v-done">' +
      '<svg class="sx-tick" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="24"/><path d="M15 27.5l7.5 7.5 15-16"/></svg>' +
      '<h2>Thank you! Enquiry received</h2><p>Our desk will call or WhatsApp you shortly.</p>' +
      '<div class="sx-ref" id="sxRef" hidden></div>' +
      '<div class="sx-act"><a class="alt" id="sxWa" href="' + WA + '">WhatsApp us</a><button type="button" id="sxClose">Close</button></div></div>' +
      '<div class="sx-view v-error"><div class="sx-err" aria-hidden="true">!</div><h2>Sorry, we could not send it</h2>' +
      '<p>Please try once more, or call us on <a href="' + TEL + '">' + PHONE + '</a> or message us on <a href="' + WA + '">WhatsApp</a>. Your details are still in the form.</p>' +
      '<div class="sx-act"><button type="button" id="sxRetry">Try again</button><button type="button" class="alt" id="sxClose2">Close</button></div></div>' +
      "</div>";
    document.body.appendChild(root);
    root.querySelector("#sxClose").addEventListener("click", hide);
    root.querySelector("#sxClose2").addEventListener("click", hide);
    root.querySelector("#sxRetry").addEventListener("click", function () { if (lastForm) send(lastForm); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && root.getAttribute("data-state") !== "sending") hide(); });
    return root;
  }
  function show(state) {
    ensure();
    root.hidden = false;
    root.setAttribute("data-state", state);
    mountPortrait();
    document.body.classList.add("sx-lock");
    requestAnimationFrame(function () { root.classList.add("on"); });
    var vids = root.querySelectorAll("video");
    for (var i = 0; i < vids.length; i++) { try { var p = vids[i].play(); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
  }
  function hide() {
    clearTimeout(slowTimer);
    if (!root) return;
    root.classList.remove("on");
    document.body.classList.remove("sx-lock");
    setTimeout(function () { if (root && !root.classList.contains("on")) root.hidden = true; }, 320);
  }
  function setSub(t) { var s = root && root.querySelector(".sx-sub"); if (s) s.textContent = t; }
  function startSending() {
    show("sending");
    setSub("Sarathi is carrying your message to our desk. This can take up to a minute, so please keep this page open.");
    clearTimeout(slowTimer);
    slowTimer = setTimeout(function () { setSub("Still on the way. Thank you for your patience, please do not close this page."); }, 20000);
  }

  function ensureRef(form) {
    var el = form.querySelector('input[name="reference"]');
    if (!el) { el = document.createElement("input"); el.type = "hidden"; el.name = "reference"; form.appendChild(el); }
    if (!el.value) el.value = "SV-" + Date.now().toString(36).toUpperCase();
    return el.value;
  }

  function send(form) {
    lastForm = form;
    var ref = ensureRef(form);
    startSending();
    var fd = new FormData(form);
    fd.set("_captcha", "false");
    fd.delete("_next"); // in-page: we show the celebration ourselves
    fetch(AJAX, { method: "POST", body: fd, headers: { Accept: "application/json" } })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok && j.success !== "false" && j.success !== false, j: j }; }); })
      .then(function (res) {
        clearTimeout(slowTimer);
        if (!res.ok) { show("error"); return; }
        try { sessionStorage.setItem("svt_last_enquiry", JSON.stringify({ reference: ref, at: Date.now() })); } catch (e) {}
        var r = root.querySelector("#sxRef");
        r.textContent = "Reference: " + ref; r.hidden = false;
        root.querySelector("#sxWa").href = WA + "?text=" + encodeURIComponent("Hi Sarvadhara Travels, I submitted an enquiry. Reference: " + ref + ". Please assist. Thank you.");
        show("done");
        try { form.reset(); } catch (e) {}
        var rf = form.querySelector('input[name="reference"]'); if (rf) rf.value = "";
        window.dispatchEvent(new CustomEvent("sx:sent", { detail: { reference: ref } }));
      })
      .catch(function () { clearTimeout(slowTimer); show("error"); });
  }

  // 1) Normal submit: send in the page (runs after the form's own listeners, so they can still add fields / cancel).
  document.addEventListener("submit", function (e) {
    var form = e.target;
    if (!isFS(form) || e.defaultPrevented) return;
    e.preventDefault();
    send(form);
  });

  // 2) Programmatic form.submit() (assets/app.js enquiry flow): show the animation while the browser posts and moves on.
  var nativeSubmit = HTMLFormElement.prototype.submit;
  HTMLFormElement.prototype.submit = function () {
    try { if (isFS(this) || /formsubmit\.co/.test(this.action || "")) startSending(); } catch (e) {}
    return nativeSubmit.apply(this, arguments);
  };
  window.addEventListener("pageshow", function (e) { if (e.persisted) hide(); });
  window.SVSending = { show: startSending, hide: hide };
})();

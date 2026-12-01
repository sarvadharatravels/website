/* Site-upgrade page: Sarathi action cycle + Partner / TBO login gate.
   The gate is a LIGHT, client-side check (salted PBKDF2-SHA256 hash, no password in this file).
   It is not real security: /tbo-uat.html has its own sign-in and its API checks every call. */
(function () {
  "use strict";
  /* ---- Sarathi (lifelike, layered art): fly in -> wave -> point to the form -> work -> thumbs-up ---- */
  var stage = document.getElementById("stage");
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var chip = document.getElementById("actChip");
  var say = document.getElementById("say");
  var mount = document.getElementById("sarMount");
  var ACTS = [
    { n: "fly", sar: "welcome", ms: 3900, label: "Flying in with your upgrade", say: "Flying in with a better website!" },
    { n: "wave", sar: "wave", ms: 3600, label: "Namaste! Waving hello", say: "Namaste! 🙏 We will be back shortly." },
    { n: "point", sar: "present", ms: 3800, label: "Pointing to the enquiry form", say: "Leave an enquiry below, or sign in as a partner." },
    { n: "work", sar: "work", ms: 4600, label: "Working on the website", say: "Polishing your booking desk…" },
    { n: "thumbs", sar: "thumbs", ms: 3300, label: "Almost ready!", say: "All good! Thank you for waiting. 👍" }
  ];
  var sar = null;
  if (stage && mount && window.SVSarathi) {
    sar = SVSarathi.mount(mount, { act: reduced ? "welcome" : "wave", smile: true });
    mount.insertBefore(sar.el, mount.firstChild);
  }
  function setSay(t) { if (!say) return; say.classList.remove("on"); setTimeout(function () { say.textContent = t; say.classList.add("on"); }, 180); }
  if (stage && !reduced) {
    var i = 0;
    (function next() {
      var a = ACTS[i % ACTS.length];
      stage.setAttribute("data-act", a.n);
      if (chip) chip.textContent = a.label;
      if (sar) { sar.act(a.sar); sar.smile(a.sar === "welcome" || a.sar === "wave" || a.sar === "thumbs" || a.sar === "present"); }
      setSay(a.say);
      i++;
      setTimeout(next, a.ms);
    })();
  } else if (stage) {
    stage.setAttribute("data-act", "wave");
    if (chip) chip.textContent = "Back shortly";
    if (say) { say.textContent = "Namaste! 🙏 We will be back shortly."; say.classList.add("on"); }
    var vids = stage.querySelectorAll("video");
    for (var v = 0; v < vids.length; v++) { vids[v].removeAttribute("autoplay"); vids[v].pause(); }
  }

  /* ---- Courier booking request pop-up (sent through FormSubmit with the Sarathi sending animation) ---- */
  var cm = document.getElementById("courierModal");
  if (cm) {
    var lastOpener = null;
    var openC = function (e) {
      if (e) e.preventDefault();
      lastOpener = document.activeElement;
      cm.hidden = false; document.body.style.overflow = "hidden"; window.dispatchEvent(new Event("cx:open"));
      var dt = cm.querySelector('[name=pickup_date]'); if (dt && !dt.min) dt.min = new Date().toISOString().slice(0, 10);
      var f1 = cm.querySelector("input[name=name]"); if (f1) setTimeout(function () { f1.focus(); }, 50);
    };
    var closeC = function () { cm.hidden = true; document.body.style.overflow = ""; if (lastOpener && lastOpener.focus) lastOpener.focus(); };
    Array.prototype.forEach.call(document.querySelectorAll("[data-open-courier]"), function (b) { b.addEventListener("click", openC); });
    Array.prototype.forEach.call(cm.querySelectorAll("[data-close-courier]"), function (b) { b.addEventListener("click", closeC); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !cm.hidden && !document.querySelector(".sx-send.on")) closeC(); });
    window.addEventListener("sx:sent", function () { if (!cm.hidden) setTimeout(closeC, 200); });
    if (location.hash === "#courier") openC();
  }

  /* ---- Partner / TBO login (light gate) ---- */
  var CFG = {"user": "tbo", "salt": "780fe3873b5f540418b53ffa8cde46a4", "iter": 210000, "hash": "6025c05bc2fda3707014fdd68de1c1fea7294548e3bdebd6fd916ed78fe9f18b"};
  var form = document.getElementById("loginForm");
  if (!form) return;
  var err = document.getElementById("loginErr");
  var btn = form.querySelector("button[type=submit]");
  var fails = 0, lockedUntil = 0;
  function hex2buf(h) { var b = new Uint8Array(h.length / 2); for (var k = 0; k < b.length; k++) b[k] = parseInt(h.substr(k * 2, 2), 16); return b; }
  function buf2hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (x) { return ("0" + x.toString(16)).slice(-2); }).join(""); }
  function derive(pw) {
    var enc = new TextEncoder();
    return crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveBits"]).then(function (key) {
      return crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: hex2buf(CFG.salt), iterations: CFG.iter }, key, 256);
    }).then(buf2hex);
  }
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    err.textContent = "";
    var now = Date.now();
    if (now < lockedUntil) { err.textContent = "Too many tries. Please wait " + Math.ceil((lockedUntil - now) / 1000) + " seconds."; return; }
    if (!window.crypto || !crypto.subtle) { err.textContent = "This browser cannot check the login here. Please open the page with https."; return; }
    var u = form.elements.username.value.trim().toLowerCase();
    var p = form.elements.password.value;
    btn.disabled = true; btn.textContent = "Checking…";
    derive(p).then(function (h) {
      var ok = (u === CFG.user) && h === CFG.hash;
      if (ok) {
        try { sessionStorage.setItem("sv_partner_gate", "1"); sessionStorage.setItem("sv_partner_user", u); } catch (x) {}
        btn.textContent = "Welcome! Opening the test desk…";
        if (sar) { sar.act("thumbs"); sar.smile(true); } setSay("Welcome! Opening the test desk…");
        setTimeout(function () { location.href = "/tbo-uat.html"; }, 500);
        return;
      }
      fails++;
      if (fails >= 5) { lockedUntil = Date.now() + 30000; fails = 0; err.textContent = "Too many tries. Please wait 30 seconds and try again."; }
      else err.textContent = "That username or password is not correct. Please check and try again.";
      btn.disabled = false; btn.textContent = "Sign in";
      form.elements.password.value = ""; form.elements.password.focus();
    }).catch(function () { err.textContent = "Could not check the login. Please try again."; btn.disabled = false; btn.textContent = "Sign in"; });
  });
})();

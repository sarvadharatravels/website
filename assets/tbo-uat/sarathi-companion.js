/* Lightweight flying/floating Sarathi. Safe to include on any page.
   Options: window.SV_SARATHI = { bookHref, greeting } */
(function () {
  if (window.__svSarathiCompanion) return;
  window.__svSarathiCompanion = true;
  if (document.getElementById("sarathi")) return; // booking desk has its own companion
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var opt = window.SV_SARATHI || {};
  var bookHref = opt.bookHref || "/tbo-uat.html";
  var hiddenKey = "sv_sarathi_hidden";
  if (sessionStorage.getItem(hiddenKey) === "1") return;

  var el = document.createElement("div");
  el.className = "sv-sarathi is-idle";
  el.setAttribute("aria-live", "polite");
  el.innerHTML = '<button type="button" class="sv-min" title="Hide Sarathi" aria-label="Hide Sarathi">–</button>' +
    '<button type="button" class="sv-orb" title="Sarathi, your journey guide" aria-label="Open Sarathi"></button>' +
    '<div class="sv-bubble" hidden><button type="button" class="sv-x" aria-label="Close">×</button>' +
    '<p class="sv-hello"></p><p><a class="sv-book" href="' + bookHref + '">Book Flights</a></p></div>';
  document.body.appendChild(el);
  var orb = el.querySelector(".sv-orb");
  var bubble = el.querySelector(".sv-bubble");
  var hello = el.querySelector(".sv-hello");
  function greet() {
    var h = new Date().getHours();
    var g = h < 5 ? "Namaste" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
    return (opt.greeting || (g + ". I am Sarathi. I can help you book a test flight, or take you to our booking desk."));
  }
  hello.textContent = greet();

  function settle() {
    el.classList.remove("is-fly");
    el.classList.add("is-idle");
    el.style.transform = "";
    el.style.pointerEvents = "";
  }
  function fly(dx, dy, ms) {
    if (reduced || el.classList.contains("is-min") || document.hidden) return;
    el.classList.remove("is-idle");
    el.classList.add("is-fly");
    el.style.transform = "translate(" + dx + "px," + dy + "px)";
    setTimeout(function () {
      el.style.transform = "translate(0,0)";
      setTimeout(settle, (ms || 1600) + 40);
    }, 40);
  }
  var lastFly = 0;
  function maybeFly(reason) {
    var now = Date.now();
    if (now - lastFly < 8000) return;
    lastFly = now;
    var w = Math.min(140, Math.max(60, window.innerWidth * 0.12));
    var h = Math.min(80, Math.max(30, window.innerHeight * 0.08));
    // Fly along the margin, not across body text.
    var dx = reason === "scroll" ? -w : (Math.random() < 0.5 ? -w : -w * 0.4);
    var dy = reason === "scroll" ? -h * 0.4 : (Math.random() < 0.5 ? -h : h * 0.3);
    fly(dx, dy, 1600);
  }
  if (!reduced) {
    setTimeout(function () { maybeFly("hello"); }, 1800);
    var acc = 0, ticking = false;
    window.addEventListener("scroll", function () {
      acc += 1;
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () {
        ticking = false;
        if (acc > 8) { acc = 0; maybeFly("scroll"); }
      });
    }, { passive: true });
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) setTimeout(function () { maybeFly("return"); }, 400);
    });
  }

  function openBubble() {
    if (el.classList.contains("is-min")) {
      el.classList.remove("is-min");
      return;
    }
    bubble.hidden = !bubble.hidden;
  }
  orb.addEventListener("click", openBubble);
  el.querySelector(".sv-x").addEventListener("click", function () { bubble.hidden = true; });
  el.querySelector(".sv-min").addEventListener("click", function (e) {
    e.stopPropagation();
    el.classList.add("is-min");
    bubble.hidden = true;
    el.classList.remove("is-fly");
    el.style.transform = "";
  });
  el.querySelector(".sv-min").addEventListener("dblclick", function () {
    sessionStorage.setItem(hiddenKey, "1");
    el.remove();
  });
})();

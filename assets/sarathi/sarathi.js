/* Lifelike Sarathi.  SVSarathi.mount(el, {act, smile, cycle:[{act,ms}]}) -> controller { act(name), smile(bool), destroy() }
   Acts: welcome | wave | present | think | work | thumbs.  Eyes blink at random times (also double blinks). */
(function () {
  "use strict";
  if (window.SVSarathi) return;
  var reduced = false;
  try { reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) {}
  var SCRIPT = document.currentScript || document.querySelector('script[src*="sarathi/sarathi.js"]');
  var BASE = (SCRIPT && SCRIPT.src) ? SCRIPT.src.replace(/[^/]+$/, "") : "assets/sarathi/";

  // art-space layout (native 480px art): figure box 360x440 at (60,15); head, hands, smile boxes come from build_layers.py
  var THUMB = '<svg class="s-thumb" viewBox="0 0 64 58" aria-hidden="true"><defs>' +
    '<linearGradient id="svSk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f2c096"/><stop offset="1" stop-color="#d79870"/></linearGradient></defs>' +
    '<g stroke="#a8683f" stroke-width=".7" stroke-linejoin="round" stroke-linecap="round">' +
    '<path d="M14 24 C14 22 17 21 20 21 L33 21 C39 21 42 24 42 29 L42 36 C42 41 39 44 34 44 L21 44 C17 44 14 42 14 39 Z" fill="url(#svSk)"/>' +
    '<path d="M19.5 22 C18 15 18.5 10 21.5 8.6 C24.6 7.4 27 10 27 15 L27.2 22.5 Z" fill="url(#svSk)"/>' +
    '<ellipse cx="22.6" cy="11.4" rx="1.9" ry="2.4" fill="#fbe0c8" stroke="none" opacity=".9"/>' +
    '<path d="M33 24 C38 24 41 25.5 41 28.5 C41 31 38.5 32 34 32 Z" fill="#e5a97e"/>' +
    '<path d="M33 32.4 C38.2 32.4 41.5 33.6 41.5 36.2 C41.5 38.4 38.6 39.4 33.5 39.4 Z" fill="#e0a276"/>' +
    '<path d="M28 39.6 C33 39.6 37 40.2 37 42 C37 43.6 33 44 28 44 Z" fill="#d99a6e"/></g></svg>';

  function mount(el, opts) {
    opts = opts || {};
    var root = document.createElement("div");
    root.className = "sv-sar";
    root.setAttribute("aria-hidden", "true");
    root.innerHTML =
      '<div class="s-glow"></div><div class="s-float"><div class="s-breath">' +
      '<img class="s-body" src="' + BASE + 'body.webp" alt="" decoding="async">' +
      '<div class="s-hand l"><div class="s-hand-in"><img src="' + BASE + 'hand-l.webp" alt="" decoding="async"></div></div>' +
      '<div class="s-hand r"><div class="s-hand-in"><img src="' + BASE + 'hand-r.webp" alt="" decoding="async">' + THUMB + '</div></div>' +
      '<div class="s-head"><div class="s-head-in"><img class="s-face" src="' + BASE + 'head.webp" alt="" decoding="async">' +
      '<div class="s-smile"><img src="' + BASE + 'smile.webp" alt="" decoding="async"></div>' +
      '<svg class="s-eyes" viewBox="194 15 100 101" aria-hidden="true"><defs>' +
      '<linearGradient id="svLid" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cf9873"/><stop offset=".5" stop-color="#e6ae89"/><stop offset="1" stop-color="#f0bd9a"/></linearGradient>' +
      '<filter id="svSoft" x="-20%" y="-30%" width="140%" height="160%"><feGaussianBlur stdDeviation=".45"/></filter></defs>' +
      '<g class="s-lid" data-eye="l"><ellipse cx="234.2" cy="76.9" rx="5.9" ry="3.5" fill="url(#svLid)" filter="url(#svSoft)"/><path d="M228.9 77.2 Q234.2 79.4 239.5 77.2" fill="none" stroke="#4a1d14" stroke-width=".7" stroke-linecap="round" opacity=".85"/></g>' +
      '<g class="s-lid" data-eye="r"><ellipse cx="252.8" cy="77" rx="5.7" ry="3.5" fill="url(#svLid)" filter="url(#svSoft)"/><path d="M247.7 77.3 Q252.8 79.5 258 77.3" fill="none" stroke="#4a1d14" stroke-width=".7" stroke-linecap="round" opacity=".85"/></g>' +
      '</svg></div></div></div></div>';
    el.appendChild(root);
    var lids = root.querySelectorAll(".s-lid");
    var timers = [], dead = false, cycleT = 0, cycleI = 0;

    function blink() {
      if (reduced) return;
      for (var i = 0; i < lids.length; i++) {
        (function (l) { l.classList.remove("blink"); void l.getBoundingClientRect(); l.classList.add("blink"); })(lids[i]);
      }
    }
    function schedule() {
      if (dead || reduced) return;
      var wait = 1800 + Math.random() * 3800;           // natural, uneven rhythm
      timers.push(setTimeout(function () {
        blink();
        if (Math.random() < 0.22) timers.push(setTimeout(blink, 260)); // sometimes a double blink
        schedule();
      }, wait));
    }
    var ctl = {
      el: root,
      act: function (name) { root.setAttribute("data-act", name); root.classList.toggle("is-thumb", name === "thumbs"); if (name === "thumbs" || name === "wave") ctl.smile(true); },
      smile: function (on) { root.classList.toggle("is-smile", !!on); },
      blink: blink,
      pause: function (p) { root.classList.toggle("is-paused", !!p); },
      destroy: function () { dead = true; timers.forEach(clearTimeout); clearTimeout(cycleT); root.remove(); }
    };
    ctl.act(opts.act || "welcome");
    if (opts.smile) ctl.smile(true);
    if (opts.cycle && !reduced) {
      (function next() {
        if (dead) return;
        var s = opts.cycle[cycleI % opts.cycle.length]; cycleI++;
        if (!("smile" in s)) ctl.smile(s.act === "wave" || s.act === "thumbs" || s.act === "welcome");
        ctl.act(s.act);
        if (opts.onAct) opts.onAct(s, cycleI - 1);
        cycleT = setTimeout(next, s.ms);
      })();
    }
    schedule();
    // save battery: pause motion when off-screen or tab hidden
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (en) { ctl.pause(!en[0].isIntersecting); }).observe(root);
    }
    document.addEventListener("visibilitychange", function () { ctl.pause(document.hidden); });
    return ctl;
  }
  window.SVSarathi = { mount: mount, base: BASE };
})();

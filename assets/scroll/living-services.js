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

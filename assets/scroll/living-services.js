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

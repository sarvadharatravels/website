/* Flight search v2: split-flap route board.
   Reads the airport codes the booking script already writes into #arcFrom / #arcTo,
   and shows them on a departures-style flip board. Display only; touches no form logic. */
(function () {
  var hero = document.querySelector("#step-search .hero");
  var from = document.getElementById("arcFrom");
  var to = document.getElementById("arcTo");
  var oIn = document.getElementById("originInput");
  var dIn = document.getElementById("destInput");
  if (!hero || !from || !to) return;

  var still = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }

  function group(side) {
    var g = el("div", "fx-end fx-" + side);
    var tiles = el("div", "fx-tiles");
    for (var i = 0; i < 3; i++) {
      var t = el("span", "fx-flap");
      t.appendChild(el("b", null, ""));
      tiles.appendChild(t);
    }
    g.appendChild(tiles);
    g.appendChild(el("span", "fx-city", side === "from" ? "Leaving from" : "Going to"));
    return g;
  }

  var board = el("div", "fx-board");
  board.setAttribute("aria-hidden", "true");
  var gFrom = group("from"), gTo = group("to");
  var mid = el("div", "fx-mid");
  mid.innerHTML = '<svg viewBox="0 0 120 24" preserveAspectRatio="none" focusable="false"><path d="M2 12 H118" stroke="currentColor" stroke-width="1.6" stroke-dasharray="3 6" fill="none"/></svg>' +
    '<svg class="fx-jet" viewBox="0 0 24 24" focusable="false"><path fill="currentColor" d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z" transform="rotate(90 12 12)"/></svg>';
  board.appendChild(gFrom); board.appendChild(mid); board.appendChild(gTo);
  var sky = hero.querySelector(".hero-sky");
  hero.insertBefore(board, sky ? sky.nextSibling : hero.firstChild);

  function cityOf(input) {
    var v = input && input.value || "";
    var p = v.split(/\s+[—-]\s+/);
    return p.length > 1 ? p[1].split(",")[0] : "";
  }

  function setTile(tile, ch, delay) {
    var b = tile.firstChild;
    if (b.textContent === ch) return;
    if (still || !ch) { b.textContent = ch; return; }
    var spins = 5 + Math.floor(Math.random() * 4), n = 0;
    setTimeout(function step() {
      n++;
      b.textContent = n >= spins ? ch : ABC[Math.floor(Math.random() * 26)];
      tile.classList.remove("flip"); void tile.offsetWidth; tile.classList.add("flip");
      if (n < spins) setTimeout(step, 70);
    }, delay);
  }

  function paint(g, code, input, fallback) {
    var c = (code || "").trim().toUpperCase().slice(0, 3);
    var tiles = g.querySelectorAll(".fx-flap");
    for (var i = 0; i < 3; i++) setTile(tiles[i], c[i] || "", i * 90);
    g.classList.toggle("set", !!c);
    g.querySelector(".fx-city").textContent = (c && cityOf(input)) || fallback;
  }

  function sync() {
    paint(gFrom, from.textContent, oIn, "Leaving from");
    paint(gTo, to.textContent, dIn, "Going to");
  }
  var mo = new MutationObserver(sync);
  mo.observe(from, { childList: true, characterData: true, subtree: true });
  mo.observe(to, { childList: true, characterData: true, subtree: true });
  sync();
})();

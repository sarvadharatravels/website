/* Presentation only: use rendered supplier results. No network request, mock fares or booking-state mutation. */
(() => {
  "use strict";
  const byId = id => document.getElementById(id);
  const from = byId("arcFrom"), to = byId("arcTo"), route = byId("atelierRoute");
  const caption = byId("atelierRouteCaption"), list = byId("resultList");
  const section = byId("atelierDepartures"), hours = byId("atelierHours");
  if (![from,to,route,caption,list,section,hours].every(Boolean)) return;
  const routeUpdate = () => {
    const a = from.textContent.trim(), b = to.textContent.trim();
    const valid = /^[A-Z0-9]{3}$/.test(a) && /^[A-Z0-9]{3}$/.test(b) && a !== b;
    route.textContent = valid ? a + " → " + b : "Where to next?";
    caption.textContent = valid ? "Your selected route" : "Find the flight that suits your journey.";
  };
  const arcObserver = new MutationObserver(routeUpdate);
  for (const e of [from,to]) arcObserver.observe(e,{childList:true,characterData:true,subtree:true});
  routeUpdate();

  const clock = hour => String(hour).padStart(2,"0");
  const rangeLabel = hour => clock(hour) + ":00" + "–" + clock(hour) + ":59";
  let timer = 0;
  function renderDepartureTimeline() {
    const buckets = Array.from({length:24}, () => []);
    const cards = list.querySelectorAll(".fcard.tbo");
    for (const card of cards) {
      const time = card.querySelector(".leg .leg-end:not(.leg-end-arr) time")?.textContent.trim();
      const parsed = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time || "");
      if (parsed) buckets[Number(parsed[1])].push(card);
    }
    const max = Math.max(...buckets.map(x=>x.length));
    section.hidden = max === 0;
    if (!max) { hours.replaceChildren(); return; }
    const fragment = document.createDocumentFragment();
    buckets.forEach((cards, h) => {
      const button = document.createElement("button");
      button.type = "button"; button.className = "atelier-hour"; button.disabled = !cards.length;
      const label = rangeLabel(h) + ": " + cards.length + " displayed " + (cards.length===1?"flight":"flights");
      button.title = label; button.setAttribute("aria-label",label + (cards.length ? ". Jump to first flight." : ""));
      const bar = document.createElement("span");
      bar.style.setProperty("--barheight",cards.length ? Math.max(8, Math.round(42*cards.length/max))+"px" : "2px");
      button.append(bar);
      button.addEventListener("click",() => {
        const target = cards.find(x => x.isConnected); if (!target) return;
        list.querySelectorAll(".atelier-highlight").forEach(x=>x.classList.remove("atelier-highlight"));
        target.classList.add("atelier-highlight");
        const focus = target.querySelector("button[data-pick]");
        if (focus) focus.focus({preventScroll:true});
        target.scrollIntoView({block:"center", behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
        clearTimeout(timer); timer = setTimeout(()=>target.classList.remove("atelier-highlight"),3000);
      });
      fragment.append(button);
    });
    hours.replaceChildren(fragment);
  }
  new MutationObserver(renderDepartureTimeline).observe(list,{childList:true,subtree:true});
  renderDepartureTimeline();
})();

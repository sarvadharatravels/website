/* Presentation only. All searches, fares, payments and tickets remain owned by tbo-uat.js. */
(() => {
  const byId = id => document.getElementById(id);
  const picker = byId("travelPicker"), form = byId("searchForm");
  if (!picker || !form) return;
  const ids = ["adultsSel", "childrenSel", "infantsSel"];
  const counts = () => ids.map(id => Number(byId(id).value || 0));
  const refresh = () => {
    const [adult, child, infant] = counts(), n = adult + child + infant;
    const cabin = form.querySelector('[name="cabin"]');
    const name = cabin?.selectedOptions[0]?.textContent || "All cabins";
    byId("travelSummary").textContent = (n === 1 ? "1 adult" : n + " travellers") + " · " + name;
    byId("groupBookingBtn").setAttribute("aria-pressed", String(n >= 10));
  };
  form.addEventListener("change", refresh);
  for (const id of ids) new MutationObserver(refresh).observe(byId(id), {childList:true});
  byId("closeTravelPicker").addEventListener("click", () => {picker.open = false; picker.querySelector("summary").focus();});
  byId("groupBookingBtn").addEventListener("click", () => {
    const [adult, child, infant] = counts();
    if (adult + child + infant < 10) {
      const select = byId("adultsSel"), want = 10 - child - infant;
      if ([...select.options].some(o => Number(o.value) === want)) {
        select.value = String(want); select.dispatchEvent(new Event("change", {bubbles:true}));
      }
    }
    picker.open = true;
    byId("adultsSel").focus();
    refresh();
  });
  form.addEventListener("submit", () => {picker.open = false;});
  document.addEventListener("pointerdown", event => {if (picker.open && !picker.contains(event.target) && event.target !== byId("groupBookingBtn")) picker.open = false;});
  document.addEventListener("keydown", event => {if(event.key === "Escape" && picker.open){picker.open=false;picker.querySelector("summary").focus();}});
  // Preserve every existing step and user-entered field; the dock stays visible through results.
  const stages = ["step-search","step-results"].map(byId);
  const heading = byId("resultsTitle");
  const lead = byId("resultsLead");
  const resultStep = byId("step-results");
  const scrollResults = () => {
    if (!resultStep.hidden && window.matchMedia("(max-width: 600px)").matches)
      requestAnimationFrame(() => (byId("mSummary")||heading)?.scrollIntoView({block:"start", behavior:"instant"}));
  };
  new MutationObserver(records => {
    if(records.some(r => r.target === resultStep && !resultStep.hidden)) scrollResults();
    refresh();
  }).observe(resultStep,{attributes:true,attributeFilter:["hidden"]});
  refresh();
})();

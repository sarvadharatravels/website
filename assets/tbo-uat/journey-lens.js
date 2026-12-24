/* Journey Lens: presentation enhancement of the actual existing TBO result cards.
 * No network calls, simulated fares, booking mutations, payment or ticket issuance.
 * All numbers are read from the currently displayed supplier-backed booking results.
 */
(() => {
  "use strict";
  const by = id => document.getElementById(id);
  const list = by("resultList"), dates = by("resRow"), area = by("journeyLens");
  if (!list || !dates || !area) return;
  const element = (tag, cls, text) => {
    const e = document.createElement(tag); if (cls) e.className = cls;
    if (text != null) e.textContent = String(text); return e;
  };
  const text = (root, selector) => root.querySelector(selector)?.textContent.trim() || "";
  const amount = s => /^₹\s*[\d,]+(?:\.\d{1,2})?$/.test(s) ? Number(s.replace(/[^\d.]/g,"")) : NaN;
  const fmt = n => "₹" + n.toLocaleString("en-IN", {maximumFractionDigits:2});
  const clock = s => {const m=/^([01]\d|2[0-3]):([0-5]\d)$/.exec(s);return m?+m[1]*60+ +m[2]:null;};
  const mins = s => { const m=/^(?:(\d+)h\s*)?(\d+)m\b/.exec(s);return m?(+m[1]||0)*60+ +m[2]:null; };
  const dur = n => Math.floor(n/60)+"h "+n%60+"m";
  function data(card) {
    const departure=text(card,".leg .leg-end:not(.leg-end-arr) time"), minute=clock(departure);
    const priceText=text(card,".price-amt b"), price=amount(priceText), airline=text(card,".al-meta strong");
    const legs=[...card.querySelectorAll(".leg")], times=legs.map(x=>mins(text(x,".dur")));
    const flightTime=times.length && times.every(x=>x!==null && x>0)?times.reduce((a,b)=>a+b,0):null;
    const nonStop=legs.length>0&&legs.every(l=>/·\s*Non stop\s*$/i.test(text(l,".dur")));
    const arr=text(card,".leg .leg-end-arr time"), flight=text(card,".al-no");
    if(minute===null||!Number.isFinite(price)||price<=0||!airline)return null;
    return {card,departure,minute,price,priceText,airline,flight,arr,flightTime,nonStop,logo:card.querySelector(".al-block .alogo img"),day:text(card,".leg-end-arr .plus1"),legs:legs.length};
  }
  function copyLogo(d) {
    if (!d.logo) return element("span","jl-logo-text",d.airline.slice(0,2));
    const img=element("img","jl-logo");img.src=d.logo.getAttribute("src");img.alt="";
    img.width=32;img.height=32;img.addEventListener("error",()=>img.replaceWith(element("span","jl-logo-text",d.airline.slice(0,2))),{once:true});return img;
  }
  function go(d) {
    if(!d.card.isConnected)return;
    list.querySelectorAll(".atelier-highlight").forEach(e=>e.classList.remove("atelier-highlight"));
    d.card.classList.add("atelier-highlight");
    d.card.querySelector("button[data-pick]")?.focus({preventScroll:true});
    d.card.scrollIntoView({block:"center",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});
  }
  let items=[],selected=null;
  function choose(d,cluster) {
    if(!d.card.isConnected)return;
    selected=d.card.dataset.card;
    const pane=by("jlSelection");pane.replaceChildren();
    const top=element("div","jl-selected-airline");top.append(copyLogo(d),element("div","",d.airline+" · "+d.flight));pane.append(top);
    const label=element("div","jl-selected-route",d.departure+(d.arr?" – "+d.arr+(d.day?" "+d.day:""):""));pane.append(label);
    pane.append(element("p","jl-selection-meta",(d.flightTime===null?"Duration not listed":dur(d.flightTime)+" flying time")+" · "+(d.nonStop?"Non-stop":"See itinerary for stops")));
    pane.append(element("strong","jl-selected-price",d.priceText),element("small","jl-selection-meta","Displayed fare for the selected traveller(s)"));
    if(cluster&&cluster.length>1){
      const box=element("div","jl-cluster-list");
      box.append(element("span","jl-selection-meta",cluster.length+" nearby plotted flights · select one"));
      cluster.forEach(x=>{const b=element("button","jl-cluster-choice",x.airline+" · "+x.departure+" · "+x.priceText);b.type="button";b.addEventListener("click",()=>choose(x,cluster));box.append(b);});pane.append(box);
    }
    let action=element("button","jl-action","View flight and compare fares");action.type="button";
    action.addEventListener("click",()=>go(d));pane.append(action);
    pane.append(element("p","jl-selection-meta","Final fare and availability are rechecked before booking."));
  }
  function recommendation(name,d,description) {
    const b=element("button","jl-recommend");b.type="button";
    const header=element("span","jl-recommend-head");header.append(element("span","",name),copyLogo(d));
    b.append(header,element("strong","",d.priceText),element("span","jl-rec-airline",d.airline+" · "+d.departure),element("small","",description));
    b.addEventListener("click",()=>{choose(d);by("jlSelection").scrollIntoView({block:"nearest",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});});return b;
  }
  function draw() {
    const plot=by("jlPlot"), axis=by("jlAxis"), type=by("jlMetric").value, points=by("jlPoints");
    plot.replaceChildren();axis.replaceChildren();points?.replaceChildren();
    const valid=items.filter(x=>type==="price"||x.flightTime!==null);
    if(!valid.length){plot.append(element("p","jl-no-data","Flight duration is not supplied for these results."));return;}
    const val=x=>type==="price"?x.price:x.flightTime;
    const vals=valid.map(val), lo=Math.min(...vals), hi=Math.max(...vals), range=hi-lo;
    const min=range?lo:Math.max(0,lo-(type==="price"?100:15)), max=range?hi:hi+(type==="price"?100:15);
    const y=x=>100*(max-val(x))/(max-min||1), xx=x=>100*x.minute/1439;
    for(let i=0;i<4;i++){const label=element("span","",type==="price"?fmt(Math.round(max-(max-min)*i/3)):dur(Math.round(max-(max-min)*i/3)));axis.append(label);}
    // Nearby markers are grouped by visual grid cell; each retains a selectable list of actual results.
    const clusters=new Map();
    for(const x of valid){const key=Math.min(31,Math.floor(xx(x)*.32))+"-"+Math.min(9,Math.floor(y(x)*.10));if(!clusters.has(key))clusters.set(key,[]);clusters.get(key).push(x);}
    for(const group of clusters.values()){
      group.sort((a,b)=>a.price-b.price||a.minute-b.minute);
      const x=group[0], b=element("button","jl-point");b.type="button";
      b.style.left="clamp(18px,"+xx(x)+"%,calc(100% - 18px))";b.style.top="clamp(18px,"+y(x)+"%,calc(100% - 18px))";
      b.setAttribute("aria-label",group.length>1?group.length+" nearby flights, from "+x.priceText+", "+x.departure:x.airline+" "+x.departure+" "+x.priceText);
      b.title=b.getAttribute("aria-label");b.append(copyLogo(x));if(group.length>1)b.append(element("small","jl-count",group.length));
      b.addEventListener("click",()=>{plot.querySelectorAll(".jl-point.on").forEach(p=>p.classList.remove("on"));b.classList.add("on");choose(x,group);});
      plot.append(b);
    }
    by("jlGraphNote").textContent=valid.length+" plotted flight options · clustered markers show all nearby flights. "+(type==="duration"?"Flying time as shown, excluding any connection wait.":"All prices match the current selected fares in the results.");
  }
  function render() {
    const cards=[...list.querySelectorAll(".fcard.tbo")];
    // Split return results are independently bookable tickets; avoid comparing different directions.
    items=list.querySelector(".leg-head")?[]:cards.map(data).filter(Boolean);
    area.hidden=!items.length;if(!items.length){selected=null;return;}
    const cheap=[...items].sort((a,b)=>a.price-b.price||a.minute-b.minute)[0];
    const timed=items.filter(x=>x.flightTime!==null),fast=[...timed].sort((a,b)=>a.flightTime-b.flightTime||a.price-b.price)[0];
    const direct=items.filter(x=>x.nonStop).sort((a,b)=>a.price-b.price)[0];
    const rec=by("jlRecommendations");rec.replaceChildren();
    rec.append(recommendation("Lowest displayed fare",cheap,"Compare the airline fare rules"));
    if(fast)rec.append(recommendation("Shortest flying time",fast,dur(fast.flightTime)+" flying time"));
    if(direct)rec.append(recommendation("Lowest non-stop fare",direct,"No connecting flight"));
    const current=items.find(x=>x.card.dataset.card===selected)||cheap;
    by("jlInsight").textContent=items.length+" flight options currently displayed. Select a departure on the chart or a recommendation to inspect the original airline fare. Prices are subject to revalidation.";
    choose(current);
    draw();
  }
  function calendar() {
    const nodes=[...dates.querySelectorAll(".cal-day")];
    const prices=nodes.map(n=>amount(text(n,"b"))).filter(n=>Number.isFinite(n)&&n>0),max=Math.max(...prices);
    for(const n of nodes){
      const p=amount(text(n,"b"));
      if(Number.isFinite(p)&&p>0&&max>0){n.classList.add("jl-priced");n.style.setProperty("--jl-calendar",Math.max(12,Math.round(p/max*100))+"%");}
      else{n.classList.remove("jl-priced");n.style.removeProperty("--jl-calendar");}
    }
  }
  // Existing fare modal values, never inferred benefits or cancellation penalties.
  const cols=by("fmCols");
  function fareDeltas() {
    if(!cols)return;
    const heads=[...cols.querySelectorAll(".fm-hd")], prices=heads.map(h=>amount(text(h,"b")));
    const min=Math.min(...prices.filter(x=>Number.isFinite(x)&&x>0));
    heads.forEach((head,i)=>{
      if(head.querySelector(".jl-fare-delta")||!Number.isFinite(prices[i])||!Number.isFinite(min))return;
      const diff=prices[i]-min;
      head.append(element("small","jl-fare-delta",diff>0?"+"+fmt(diff)+" vs lowest":"Lowest shown"));
    });
  }
  // Keep existing verified-ticket gates. Never interpret a PNR alone as payment or issuance.
  function bookingStatus() {
    const ticket=by("boardPass"), box=by("jlBookingStatus");
    if(!ticket||!box)return;
    const status=text(ticket,".et-ref em");
    box.hidden=!status;
    if(!status)return;
    box.replaceChildren();
    const issued=status==="TICKET ISSUED" && by("printTicket")?.hidden===false;
    const confirmed=status==="TICKET DETAILS PENDING"||issued;
    const rows=[["Booking",confirmed?"Confirmed":"Awaiting confirmation",confirmed],["E-ticket",issued?"Issued · ready to print":"Not yet issued / verified",issued]];
    rows.forEach(([label,value,done])=>{const e=element("div",done?"jl-status done":"jl-status");e.append(element("span","",label),element("strong","",value));box.append(e);});
    if(!issued)box.append(element("p","jl-status-note","Do not pay again while a booking or payment is being checked. Refresh booking details or contact our desk."));
  }
  let pending=false;function schedule(){if(pending)return;pending=true;requestAnimationFrame(()=>{pending=false;render();});}
  new MutationObserver(schedule).observe(list,{childList:true,characterData:true,subtree:true});
  new MutationObserver(calendar).observe(dates,{childList:true,subtree:true});
  if(cols)new MutationObserver(fareDeltas).observe(cols,{childList:true,subtree:true});
  if(by("boardPass"))new MutationObserver(bookingStatus).observe(by("boardPass"),{childList:true,subtree:true});
  if(by("printTicket"))new MutationObserver(bookingStatus).observe(by("printTicket"),{attributes:true,attributeFilter:["hidden"]});
  by("jlMetric").addEventListener("change",draw);
  render();calendar();fareDeltas();bookingStatus();
})();

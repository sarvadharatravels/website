/* Sarathi: local, contextual travel copilot. Browser never reads guest form values,
 * ticket IDs, payment identifiers, credentials, search sessions, or underlying API state.
 * Only displayed, non-personal travel information; users initiate every navigation/action.
 */
(function (root) {
  "use strict";
  const money = s => /^₹\s*[\d,]+(?:\.\d{1,2})?$/.test(String(s||"").trim()) ? Number(s.replace(/[^\d.]/g,"")) : null;
  const rupee = n => "₹" + Number(n).toLocaleString("en-IN",{maximumFractionDigits:2});
  const time = s => {const m=/^([01]\d|2[0-3]):([0-5]\d)$/.exec(s||"");return m?+m[1]*60+ +m[2]:null};
  const duration = s => {const m=/^(?:(\d+)h\s*)?(\d+)m\b/.exec(s||"");return m?(+m[1]||0)*60+ +m[2]:null};
  const langOf = (q,l) => /[\u0B80-\u0BFF]/.test(q)?"ta":/[\u0900-\u097F]/.test(q)?"hi":l||"en";
  const phrases = {
    hello:/\b(hi|hello|hey|good morning|vanakkam|namaste)\b|வணக்கம்|नमस्ते/i,
    thanks:/\b(thank|thanks|thank you|great|awesome)\b|நன்றி|धन्यवाद/i,
    cheap:/\b(cheap(?:est|er)?|low(?:est|er)? (?:price|fare)|budget|affordable|economical|save money)\b|மலிவு|குறைந்த விலை|सस्ता|सस्ती|सस्ते|कम किराया/i,
    direct:/\b(direct|non[ -]?stop|without stops?|no stops?)\b|நேரடி|सीधी|बिना रुके/i,
    quick:/\b(fast(?:est|er)?|shortest|quick(?:est|er)?|less time)\b|விரைவான|सबसे तेज़|जल्दी/i,
    morning:/\b(morning|early|before noon)\b|காலை|सुबह/i,
    evening:/\b(evening|night|late|after 6)\b|மாலை|இரவு|शाम|रात/i,
    dates:/\b(date[s]?|tomorrow|yesterday|next day|previous day|other day|calendar|no flights|flexible date)\b|தேதி|நாளை|तारीख|कल/i,
    fare:/\b(cancell?ation|cancel|refund(?:able)?|reschedule|change fee|change (?:my )?(?:flight|date)|fare rules?|penalt(?:y|ies)|flex(?:ible)?|higher fare|upgrade|benefit[s]?)\b|ரத்து|கட்டணம்|மாற்றம்|रद्द|रिफंड|नियम|शुल्क/i,
    bag:/\b(baggage|bags?|luggage|carry[- ]?on|check[- ]?in bag|extra kg)\b|சாமான்|பேக்கேஜ்|सामान|बैगेज/i,
    extras:/\b(seats?|meals?|food|wheelchair|special assistance|window seat|aisle|add[ -]?ons?|vegetarian)\b|இருக்கை|உணவு|सीट|खाना|भोजन/i,
    payment:/\b(pay(?:ment|ing|ed)?|paid|razorpay|debited|transaction|charge[d]?)\b|பணம்|செலுத்த|भुगतान|पेमेंट/i,
    ticket:/\b(ticket|pnr|booking status|confirmation|download|print|booked|manage booking|e-ticket)\b|டிக்கெட்|பதிவு|टिकट|पीएनआर/i,
    special:/\b(student|senior citizen|group(?: booking)?|armed forces|military|concession)\b|மாணவர்|முதியோர்|किराया|विद्यार्थी|वरिष्ठ/i,
    contact:/\b(contact|human|support|help desk|whatsapp|agent|phone|complaint)\b|உதவி|தொடர்பு|सहायता|संपर्क/i,
    terms:/\b(terms|conditions|agree|agreement|privacy)\b|விதிமுறை|शर्तें/i,
    compare:/\b(compare|best|recommend|which|better|worth|difference|how much more)\b|சிறந்த|ஒப்பிடு|सबसे अच्छा|तुलना/i,
    passenger:/\b(passenger|passport|name|infant|child|traveller|traveler|adult|dob)\b|பயணி|यात्री/i,
    search:/\b(search|find|route|travel to|fly to|flight from|flights from|book a flight|one way|return trip)\b|விமானம்|उड़ान/i
  };
  function intent(q,stage,last) {
    q=String(q||"").trim();
    if(phrases.thanks.test(q))return "thanks";
    if(phrases.terms.test(q))return "terms";
    // Cancellation/refund and payment have different safety handling.
    if(phrases.fare.test(q))return "fare";
    if(phrases.payment.test(q))return "payment";
    if(phrases.ticket.test(q))return "ticket";
    if(phrases.bag.test(q))return "bag";
    if(phrases.extras.test(q))return "extras";
    if(phrases.special.test(q))return "special";
    if(phrases.contact.test(q))return "contact";
    if(phrases.cheap.test(q))return "cheap";
    if(phrases.quick.test(q))return "quick";
    if(phrases.direct.test(q))return "direct";
    if(phrases.morning.test(q))return "morning";
    if(phrases.evening.test(q))return "evening";
    if(phrases.dates.test(q))return "dates";
    if(phrases.compare.test(q))return "compare";
    if(phrases.passenger.test(q))return "passenger";
    if(phrases.search.test(q))return "search";
    if(phrases.hello.test(q))return "hello";
    if(/^(and |what about |how about |tell me more|why|please explain|and then|அடுத்து|और|फिर)/i.test(q)&&last)return last;
    return "unknown";
  }
  const completeDate = (s,base) => {
    const d = new Date(base.getFullYear(),base.getMonth(),base.getDate());
    if(/\b(tomorrow)\b|நாளை|आने वाला कल/i.test(s))d.setDate(d.getDate()+1);
    else if(/\b(today)\b|இன்று|आज/i.test(s)){}
    else {const iso=s.match(/\b(20\d\d)-(\d{2})-(\d{2})\b/);if(!iso)return "";const tryDate=new Date(+iso[1],+iso[2]-1,+iso[3]);if(tryDate.getFullYear()!==+iso[1]||tryDate.getMonth()!==+iso[2]-1||tryDate.getDate()!==+iso[3]||tryDate<d)return "";d.setTime(tryDate.getTime());}
    return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
  };
  const aliases={chennai:"MAA",madras:"MAA",delhi:"DEL","new delhi":"DEL",mumbai:"BOM",bombay:"BOM",bangalore:"BLR",bengaluru:"BLR",hyderabad:"HYD",coimbatore:"CJB",madurai:"IXM",kochi:"COK",cochin:"COK",dubai:"DXB",singapore:"SIN",kolkata:"CCU",guwahati:"GAU",pune:"PNQ",சென்னை:"MAA",டெல்லி:"DEL",மும்பை:"BOM",பெங்களூரு:"BLR",கோயம்புத்தூர்:"CJB",चेन्नई:"MAA",दिल्ली:"DEL",मुंबई:"BOM",बेंगलुरु:"BLR"};
  function draftRoute(q,airports,base=new Date()) {
    if(/\b(return|round[ -]?trip|multi[ -]?city|via|through|back to|connecting)\b|திரும்ப|वापसी/i.test(q))return null;
    const names=new Map(Object.entries(aliases));
    const codes=new Set(airports.map(a=>String(a.code).toUpperCase()));
    for(const a of airports){const city=String(a.city||"").toLowerCase().trim();if(city&&!names.has(city))names.set(city,a.code);else if(city&&names.get(city)!==a.code&&!Object.hasOwn(aliases,city))names.set(city,null);}
    const airport=(s)=>{s=s.trim().toLowerCase().replace(/^the /,"");if(codes.has(s.toUpperCase()))return s.toUpperCase();const c=names.get(s);return c&&codes.has(c)?c:null};
    // Deliberately limited to explicit X to Y, not ambiguous multi-city or multiple routes.
    const match=String(q).match(/(?:\bfrom\s+)?([\p{L}\p{M}][\p{L}\p{M} .'-]{0,48}?)\s+(?:to|→|க்கு|से)\s+([\p{L}\p{M}][\p{L}\p{M} .'-]{0,48}?)(?=\s+(?:today|tomorrow|on|for|with|please|in|next)\b|\s+20\d{2}-|\s*[?.!,]?$)/iu);
    if(!match)return null;
    const from=airport(match[1].replace(/^.*?\bfrom\s+/i,"").replace(/^(?:find|search|book|flights?|fly|a flight)\s+/i,"")),to=airport(match[2]);
    if(!from||!to||from===to)return null;
    return {from,to,date:completeDate(q,base)};
  }
  function ranking(items,kind) {
    const sorted=[...items].filter(x=>Number.isFinite(x.price)&&x.price>0&&x.minute!==null);
    const price=(a,b)=>a.price-b.price||a.minute-b.minute;
    switch(kind){
      case "direct":return sorted.filter(x=>x.nonStop).sort(price);
      case "quick":return sorted.filter(x=>Number.isFinite(x.flightTime)&&x.flightTime>0).sort((a,b)=>a.flightTime-b.flightTime||price(a,b));
      case "morning":return sorted.filter(x=>x.minute<12*60).sort(price);
      case "evening":return sorted.filter(x=>x.minute>=18*60).sort(price);
      default:return sorted.sort(price);
    }
  }
  // Common accidental disclosure patterns; no request carrying these leaves the browser.
  function sensitive(q) {return /\b(?:otp|cvv|cvc|password|passcode|passport|aadhaar|aadhar|pan number|booking id|pnr|card number|account number)\b\s*(?::|=|is\b)?\s*[a-z\d-]*\d|\b[A-Z]{5}\d{4}[A-Z]\b|(?:\d[ -]?){10,}|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|\b(?:my name is|my phone|my mobile|date of birth|dob)\b/i.test(q)}
  const core={money,rupee,time,duration,langOf,intent,draftRoute,ranking,sensitive,completeDate};
  if(typeof module==="object"&&module.exports)module.exports=core;
  if(!root.document)return;
  const doc=root.document, by=id=>doc.getElementById(id), panel=by("sxPanel"), log=by("scLog"), form=by("scForm");
  if(!panel||!log||!form)return;
  const input=by("scInput"), send=by("scSend"), lang=by("scLang"), chips=by("scSuggestions"), phase=by("scContext"), notice=by("scNotice");
  const text=(e,s)=>e?.querySelector(s)?.textContent.trim()||"";
  const tr=(e,t,h,l=lang.value)=>({en:e,ta:t,hi:h}[l]||e);
  const el=(tag,cls,content)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(content!=null)n.textContent=content;return n};
  const current=()=>doc.querySelector(".step:not([hidden])")?.dataset.step||"search";
  const stageLabels={search:["Plan your journey","பயணத்தைத் திட்டமிடுங்கள்","यात्रा की योजना"],results:["Explore flights","விமானங்களை ஒப்பிடுங்கள்","उड़ानों की तुलना"],quote:["Review airline fare","கட்டண விதிகள்","किराया देखें"],ssr:["Personalise your flight","பயண விருப்பங்கள்","अपनी उड़ान चुनें"],pax:["Passenger details","பயணிகள் விவரங்கள்","यात्री विवरण"],review:["Review booking","முன்பதிவு சரிபார்ப்பு","बुकिंग की समीक्षा"],pay:["Secure payment","பாதுகாப்பான கட்டணம்","सुरक्षित भुगतान"],confirm:["Booking status","முன்பதிவு நிலை","बुकिंग की स्थिति"]};
  let last="", lastResult=null, history=[], pending=false, activeReq=null;
  function flightData(card,group){
    const depart=text(card,".leg .leg-end:not(.leg-end-arr) time"), arrive=text(card,".leg .leg-end-arr time"), minute=time(depart), priceText=text(card,".price-amt b"), price=money(priceText), airline=text(card,".al-meta strong"), number=text(card,".al-no");
    if(minute===null||!airline||price===null||price<=0)return null;
    const legs=[...card.querySelectorAll(".leg")], dt=legs.map(l=>duration(text(l,".dur")));
    const flightTime=dt.length&&dt.every(n=>n!==null&&n>0)?dt.reduce((a,b)=>a+b,0):null;
    const nonStop=!!legs.length&&legs.every(l=>/·\s*Non stop\s*$/i.test(text(l,".dur")));
    const selected=card.querySelector(".frow.on")||card.querySelector(".frow:has(input:checked)");
    const baggage=[...selected?.querySelectorAll(".fr-ic")||[]].map(x=>x.textContent.trim());
    const refund=selected?.querySelector(".fr-ref")?.getAttribute("aria-label")||"";
    return {card,group,depart,arrive,minute,price,priceText,airline,number,flightTime,nonStop,baggage,refund,logo:card.querySelector(".al-block img")?.getAttribute("src")};
  }
  function groups() {
    let group="";const map=new Map();
    for(const c of by("resultList")?.children||[]){
      if(c.classList.contains("leg-head"))group=c.textContent.trim();
      if(c.matches(".fcard.tbo")&&!c.hidden){const f=flightData(c,group);if(f){if(!map.has(group))map.set(group,[]);map.get(group).push(f)}}
    }return map;
  }
  const selectedFlight=()=>{if(current()!=="results"||!lastResult)return null;for(const items of groups().values())for(const x of items)if(x.card===lastResult.card)return x;return null};
  const reply=(message,options={})=>({message,...options});
  const local=()=>tr("Current booking page","தற்போதைய முன்பதிவுப் பக்கம்","मौजूदा बुकिंग पेज");
  const support=()=>[{label:tr("WhatsApp our team","WhatsApp உதவி","WhatsApp सहायता"),href:"https://wa.me/919940299543",external:true},{label:tr("Call the desk","அழைக்கவும்","डेस्क को कॉल करें"),href:"tel:+919940299543"}];
  function action(label,id){return {label,run:()=>{const target=by(id);if(!target||target.hidden||target.closest("[hidden]"))return;closePanel();target.scrollIntoView({block:"center",behavior:"auto"});target.focus({preventScroll:true})}}}
  function closePanel(){by("sxClose")?.click()}
  function openFlight(f){
    if(current()!=="results"||!f.card.isConnected){add(reply(tr("Your flight results have changed. Please ask me to compare the current results again.","முடிவுகள் மாறிவிட்டன. தற்போதைய விமானங்களை மீண்டும் ஒப்பிடச் சொல்லுங்கள்.","उड़ान नतीजे बदल गए हैं। मौजूदा नतीजों की फिर तुलना करवाएँ।")));return;}
    lastResult=f;closePanel();f.card.scrollIntoView({block:"center",behavior:"auto"});f.card.querySelector("[data-more], [data-pick]")?.focus({preventScroll:true});
  }
  function dateChoices(){return [...(by("resRow")?.querySelectorAll(".cal-day")||[])].filter(b=>!b.disabled).map(b=>({button:b,label:text(b,"span"),priceText:text(b,"b"),price:money(text(b,"b"))})).filter(d=>d.price!==null&&d.price>0).sort((a,b)=>a.price-b.price)}
  function dateAnswer(){
    if(current()!=="results")return reply(tr("Choose your route and date, then search. I can compare the nearby-day prices returned by the supplier.","வழித்தடம் மற்றும் தேதியைத் தேர்ந்தெடுத்து தேடுங்கள். அருகிலுள்ள தேதிகளின் கட்டணங்களை ஒப்பிட உதவுகிறேன்.","पहले रूट और तारीख चुनकर खोजें। फिर मैं आसपास की तारीखों के किराए दिखाऊँगा।"),{actions:[action(tr("Departure date","புறப்படும் தேதி","प्रस्थान तारीख"),"departInput")]});
    const ds=dateChoices();
    if(!ds.length)return reply(tr("There aren't any priced nearby dates showing yet. Try the date strip or change the date; no price is guaranteed until a new search.","அருகிலுள்ள தேதிகளுக்கான கட்டணங்கள் தற்போது இல்லை. வேறு தேதியில் தேடுங்கள்.","आसपास की तारीखों के किराए अभी नहीं दिख रहे। तारीख बदलकर फिर खोजें।"),{actions:[action(tr("Nearby dates","அருகிலுள்ள தேதிகள்","आसपास की तारीखें"),"resCal")]});
    return reply(tr("Here are the lowest indicative fares among the nearby dates currently shown. Choose a date on the calendar to run a fresh search.","தற்போது காட்டப்படும் அருகிலுள்ள தேதிகளின் குறைந்த மதிப்பீட்டுக் கட்டணங்கள். தேதியைத் தேர்ந்தெடுத்து மீண்டும் தேடுங்கள்.","दिख रही आसपास की तारीखों में ये कम अनुमानित किराए हैं। नई खोज के लिए तारीख चुनें।")+"\n"+ds.slice(0,3).map(d=>d.label+" · "+d.priceText).join("\n"),{source:tr("Displayed calendar · indicative, not a confirmed quote","காட்டப்படும் நாட்காட்டி · மதிப்பீடு மட்டும்","दिखाया गया कैलेंडर · अनुमानित किराया"),actions:ds.slice(0,3).map(d=>({label:d.label,run:()=>{if(current()==="results"&&d.button.isConnected&&!d.button.disabled){closePanel();d.button.scrollIntoView({block:"center"});d.button.focus({preventScroll:true})}}}))});
  }
  function recommend(kind){
    if(current()!=="results")return reply(tr("I'd love to help you compare! First search your route and date; I’ll use the actual fares shown on the page, not made-up prices.","ஒப்பிட உதவுகிறேன்! முதலில் வழித்தடம் மற்றும் தேதியைத் தேடுங்கள்; உண்மையான கட்டணங்களைப் பயன்படுத்துவேன்.","ज़रूर! पहले रूट और तारीख खोजें, मैं दिखाई गई असली कीमतों से तुलना करूँगा।"),{actions:[action(tr("From airport","புறப்படும் விமான நிலையம்","प्रस्थान हवाईअड्डा"),"originInput")]});
    const all=groups(), lists=[...all.entries()].map(([name,a])=>[name,ranking(a,kind)]).filter(([,a])=>a.length);
    if(!lists.length)return reply(tr("I couldn't find a matching flight among the currently displayed results. Check your filters or compare nearby dates; this doesn't necessarily mean the airline has no flights.","தற்போதைய முடிவுகளில் பொருந்தும் விமானம் இல்லை. வடிகட்டிகள் அல்லது அருகிலுள்ள தேதிகளைச் சரிபார்க்கவும்.","दिख रहे नतीजों में कोई मेल नहीं मिला। फ़िल्टर या आसपास की तारीखें देखें।"),{actions:[action(tr("Flight filters","விமான வடிகட்டிகள்","उड़ान फ़िल्टर"),"filters"),action(tr("Nearby dates","அருகிலுள்ள தேதிகள்","आसपास की तारीखें"),"resCal")]});
    const names={cheap:["lowest displayed fare","குறைந்த கட்டணம்","सबसे कम दिखाया किराया"],quick:["shortest displayed flying time","குறைந்த பயண நேரம்","सबसे कम उड़ान समय"],direct:["lowest priced non-stop flight","குறைந்த கட்டண நேரடி விமானம்","सबसे सस्ती सीधी उड़ान"],morning:["lowest priced morning departure","குறைந்த கட்டண காலை விமானம்","सबसे सस्ती सुबह की उड़ान"],evening:["lowest priced evening departure","குறைந்த கட்டண மாலை விமானம்","सबसे सस्ती शाम की उड़ान"],compare:["options worth comparing","ஒப்பிட வேண்டிய விமானங்கள்","तुलना के विकल्प"]};
    const title=names[kind]||names.compare, wording=tr("Here’s what I’d look at first: "+title[0]+".","முதலில் இதைப் பாருங்கள்: "+title[1]+".","पहले मैं ये देखूँगा: "+title[2]+"।");
    let results=[];
    if(kind==="compare"){
      for(const [group,data] of all){const c=ranking(data,"cheap")[0],d=ranking(data,"direct")[0],f=ranking(data,"quick")[0];for(const x of [c,d,f])if(x&&!results.includes(x))results.push(x)}
    }else for(const [,data] of lists)results.push(...data.slice(0,all.size>1?2:3));
    lastResult=results[0];
    let body=wording;
    if(kind==="compare"&&all.size===1){const a=[...all.values()][0],cheap=ranking(a,"cheap")[0],direct=ranking(a,"direct")[0];if(cheap&&direct&&direct!==cheap)body+="\n"+tr("The lowest non-stop option is "+rupee(direct.price-cheap.price)+" more than the lowest displayed fare.","குறைந்த நேரடி விமானக் கட்டணம் "+rupee(direct.price-cheap.price)+" அதிகம்.","सबसे सस्ती सीधी उड़ान सबसे कम किराए से "+rupee(direct.price-cheap.price)+" अधिक है।")}
    return reply(body,{results:results.slice(0,6),source:tr("Current displayed results · final fare checked on selection","தற்போதைய முடிவுகள் · இறுதி கட்டணம் மீண்டும் சரிபார்க்கப்படும்","मौजूदा नतीजे · चयन पर अंतिम किराया जाँचा जाएगा")});
  }
  function ruleAnswer(kind){
    if(current()==="quote"){
      const keys=kind==="bag"?/baggage/i:/cancellation|date change|seat|meal|fare benefits/i;
      const rows=[...by("fareRules")?.querySelectorAll(".frs-row")||[]].map(x=>[text(x,"span"),text(x,"b")]).filter(([k,v])=>keys.test(k)&&v&&!/loading|checking/i.test(v));
      if(rows.length)return reply(tr("Here’s what the booking page shows for your selected fare. Please check the exact rules before you continue.","தேர்ந்தெடுத்த கட்டணத்திற்கான விவரங்கள் இவை. தொடர்வதற்கு முன் விதிகளைப் படியுங்கள்.","आपके चुने किराए की जानकारी नीचे है। आगे बढ़ने से पहले पूरे नियम पढ़ें।")+"\n"+rows.map(([k,v])=>k+": "+v).join("\n"),{source:tr("Selected fare · booking page","தேர்ந்தெடுத்த கட்டணம் · முன்பதிவுப் பக்கம்","चुना किराया · बुकिंग पेज"),actions:[action(tr("Read full fare rules","முழு கட்டண விதிகள்","पूरे किराया नियम"),"fareRules")]});
      return reply(tr("The airline rules are still loading or not available. I won't guess the cancellation amount. Please check the fare rules or contact our team before booking.","விமான விதிகள் இன்னும் கிடைக்கவில்லை. ரத்து கட்டணத்தை ஊகிக்க மாட்டேன். முன்பதிவுக்கு முன் உதவியை அணுகுங்கள்.","एयरलाइन के नियम अभी उपलब्ध नहीं हैं। मैं रद्द करने की राशि का अनुमान नहीं लगाऊँगा।"),{actions:support()});
    }
    const f=selectedFlight();
    if(kind==="bag"&&f&&f.baggage.length)return reply(tr("For the flight you were looking at, these are the allowances visible on the selected fare:","நீங்கள் பார்த்த விமானத்தின் தேர்ந்தெடுத்த கட்டணத்தில் காட்டப்படும் அனுமதி:","आप जो उड़ान देख रहे थे, उसके चुने हुए किराए में यह सामान दिख रहा है:")+"\n"+f.airline+" "+f.number+" · "+f.baggage.join(" · "),{results:[f],source:local()});
    return reply(tr("Cancellation, changes and baggage depend on the airline and individual fare family. A refundable fare can still have substantial cancellation charges. Open Compare fares and rules for the full supplier details; I won't invent a penalty.","ரத்து, தேதி மாற்றம், சாமான் விதிகள் ஒவ்வொரு விமானக் கட்டணத்தையும் பொறுத்தவை. முழு விவரங்களை கட்டண ஒப்பீட்டில் பாருங்கள்.","रद्दीकरण, तारीख बदलने और सामान के नियम हर किराए पर निर्भर हैं। रिफंड वाले किराए पर भी शुल्क लग सकता है। पूरी जानकारी तुलना में देखें।"),{results:f?[f]:[],source:local()});
  }
  function answer(q,k){
    const st=current();
    if(sensitive(q))return reply(tr("For your privacy, please don't type personal IDs, payment details, passwords or booking references here. Use the secure Manage Booking page or contact our team.","தனிப்பட்ட அடையாளம், கட்டண விவரம் அல்லது முன்பதிவு எண்ணை இங்கே பதிவிட வேண்டாம்.","निजी पहचान, भुगतान विवरण, पासवर्ड या बुकिंग नंबर यहाँ न लिखें।"),{actions:[{label:tr("Manage booking","முன்பதிவை நிர்வகிக்க","बुकिंग प्रबंधित करें"),href:"manage-booking.html"},...support()]});
    switch(k){
      case "hello":return reply(tr("Hello! I'm Sarathi, your digital travel guide. Tell me where you're flying, or ask me to compare flight options, fare rules or your ticket status.","வணக்கம்! நான் சாரதி, உங்கள் டிஜிட்டல் பயண வழிகாட்டி. எங்கு செல்ல விரும்புகிறீர்கள்?","नमस्ते! मैं सारथी हूँ, आपका डिजिटल यात्रा सहायक। बताइए कहाँ जाना है या किराए और टिकट के बारे में पूछें।"));
      case "thanks":return reply(tr("You're very welcome! I'm here if you need anything else before your journey.","மகிழ்ச்சி! உங்கள் பயணத்திற்கு மேலும் உதவி தேவைப்பட்டால் கேளுங்கள்.","आपका स्वागत है! यात्रा से पहले कुछ और पूछना हो तो बताइए।"));
      case "cheap":case "direct":case "quick":case "morning":case "evening":case "compare":return recommend(k);
      case "dates":return dateAnswer();
      case "fare":case "bag":return ruleAnswer(k);
      case "extras":{
        if(st==="ssr"){const options=[...by("ssrBox")?.querySelectorAll("select[data-sr]")||[]].filter(s=>["meal","smeal","bag","seat"].includes(s.dataset.sr));const available=options.filter(s=>[...s.options].some(o=>o.value&&!o.disabled));return reply(tr("You're at the extras step. The airline's selections and prices are on the booking page. "+available.length+" selectable service controls are currently showing. Choose what you need; skip optional extras if allowed.","விமான நிறுவனம் காட்டும் இருக்கை, உணவு, கூடுதல் சாமான் விருப்பங்களைத் தேர்ந்தெடுக்கலாம். விருப்பமில்லாவிட்டால் தவிர்க்கலாம்.","आप एक्स्ट्रा के स्टेप पर हैं। एयरलाइन के उपलब्ध विकल्प और शुल्क पेज पर हैं। जो चाहिए चुनें, वैकल्पिक सेवाएँ छोड़ सकते हैं।"),{actions:[action(tr("View airline extras","கூடுதல் விருப்பங்கள்","एक्स्ट्रा देखें"),"ssrBox"),action(tr("Skip optional extras","விருப்பங்களைத் தவிர்க்க","वैकल्पिक सेवाएँ छोड़ें"),"skipExtrasBtn")]})}
        return reply(tr("Seats, meals and extra baggage appear after you choose a fare and enter passenger details, when the airline offers them online. I'll help you review them; I can't promise a particular seat or meal in advance.","கட்டணம் மற்றும் பயணி விவரங்களுக்குப் பின், விமான நிறுவனம் வழங்கும் இருக்கை, உணவு, சாமான் விருப்பங்கள் காட்டப்படும்.","किराया चुनने और यात्री विवरण भरने के बाद एयरलाइन द्वारा उपलब्ध सीट, भोजन और अतिरिक्त सामान दिखेंगे।"));
      }
      case "payment":{
        const total=st==="pay"?text(by("payPanel"),".pay-total strong"):"";
        return reply(tr("Payment and ticket issuance are separate. "+(total?"The displayed payable total is "+total+". ":"")+"If money has been debited or a payment is being checked, don't pay again. Use the current booking status or contact our team.","கட்டணம் செலுத்துதல் மற்றும் டிக்கெட் வழங்குதல் தனித்தனி. பணம் பிடிக்கப்பட்டிருந்தால் மீண்டும் செலுத்த வேண்டாம். முன்பதிவு நிலையைச் சரிபார்க்கவும்.","भुगतान और टिकट जारी होना अलग हैं। "+(total?"दिख रही कुल राशि "+total+" है। ":"")+"यदि पैसा कट गया है, फिर भुगतान न करें। बुकिंग स्थिति जाँचें या टीम से बात करें।"),{source:total?local():undefined,actions:[{label:tr("Manage booking","முன்பதிவை நிர்வகிக்க","बुकिंग प्रबंधित करें"),href:"manage-booking.html"},...support()]});
      }
      case "ticket":{
        const ready=st==="confirm"&&!by("printTicket")?.hidden&&!by("downloadTicket")?.hidden&&!!by("boardPass")?.querySelector(".issued-ticket")&&text(by("boardPass"),".et-ref em")==="TICKET ISSUED";
        return reply(ready?tr("Your e-ticket is marked issued on this page. You can use the existing Download PDF or Print ticket buttons.","உங்கள் இ-டிக்கெட் வழங்கப்பட்டதாகக் காட்டப்படுகிறது. PDF பதிவிறக்கம் அல்லது அச்சிட பயன்படுத்துங்கள்.","आपका ई-टिकट जारी दिख रहा है। PDF डाउनलोड या प्रिंट बटन का उपयोग करें।"):tr("I can only confirm ticket issuance when the airline has returned the verified ticket details. Payment alone isn't confirmation. Open Manage booking to check an existing booking; if payment has happened, please don't pay again.","விமான நிறுவனம் சரிபார்த்த டிக்கெட் விவரங்கள் கிடைத்தால்தான் உறுதிப்படுத்த முடியும். பணம் மட்டும் போதாது.","मैं टिकट जारी होने की पुष्टि तभी कर सकता हूँ जब एयरलाइन के सत्यापित टिकट विवरण मिलें। केवल भुगतान पुष्टि नहीं है।"),{source:st==="confirm"?local():undefined,actions:ready?[action(tr("Download PDF","PDF பதிவிறக்கம்","PDF डाउनलोड"),"downloadTicket"),action(tr("Print ticket","அச்சிட","टिकट प्रिंट"),"printTicket")]:[{label:tr("Manage booking","முன்பதிவை நிர்வகிக்க","बुकिंग प्रबंधित करें"),href:"manage-booking.html"},...support()]});
      }
      case "special":return reply(tr("The fare-type selector offers Regular, Student, Senior citizen and Armed forces. Eligibility, ID requirements and availability depend on the airline. For ten or more passengers, use Group booking. Please select the relevant fare type to check actual availability.","மாணவர், முதியோர், ஆயுதப் படை கட்டணங்கள் மற்றும் குழு முன்பதிவு வசதி உள்ளன. தகுதியும் கிடைப்பும் விமான நிறுவனத்தைப் பொறுத்தது.","छात्र, वरिष्ठ नागरिक, सशस्त्र बल और समूह किराए उपलब्ध होने पर चुने जा सकते हैं। पात्रता और उपलब्धता एयरलाइन पर निर्भर हैं।"),{actions:[action(tr("Fare types","கட்டண வகைகள்","किराया प्रकार"),"fareTypeSel"),action(tr("Group booking","குழு முன்பதிவு","समूह बुकिंग"),"groupBookingBtn")]});
      case "contact":return reply(tr("Of course. You can reach the Sarvadhara Travels desk at +91 99402 99543 or info@sarvadharatravels.in. I'm a digital assistant, not a human agent.","சார்வதாரா டிராவல்ஸ் உதவி: +91 99402 99543 அல்லது info@sarvadharatravels.in. நான் டிஜிட்டல் உதவியாளர்.","Sarvadhara Travels सहायता: +91 99402 99543 या info@sarvadharatravels.in। मैं डिजिटल सहायक हूँ, मानव एजेंट नहीं।"),{actions:support()});
      case "terms":return reply(tr("Take your time to read the terms. You must tick the agreement yourself before continuing to payment; I will never agree or pay on your behalf.","விதிமுறைகளைப் படிக்கவும். பணம் செலுத்துவதற்கு முன் நீங்களே ஒப்புதல் கொடுக்க வேண்டும்.","शर्तें पढ़ें। भुगतान से पहले सहमति आपको खुद देनी होगी।"),{actions:[{label:tr("Read terms and conditions","விதிமுறைகளைப் படிக்க","नियम और शर्तें"),href:"terms.html",external:true}]});
      case "passenger":return reply(tr("Enter passenger names exactly as on their travel ID. Please enter personal details only in the secure passenger form, never here in chat.","பயணி பெயரை அடையாள ஆவணத்தில் உள்ளபடி நிரப்புங்கள். தனிப்பட்ட விவரங்களை உரையாடலில் பதிவிட வேண்டாம்.","यात्री का नाम पहचान दस्तावेज़ के अनुसार भरें। निजी जानकारी केवल सुरक्षित फॉर्म में दें, चैट में नहीं।"),{actions:[action(tr("Passenger form","பயணி படிவம்","यात्री फॉर्म"),"paxForm")]});
      case "search":return reply(tr("Tell me a route like Chennai to Delhi tomorrow, or use the From and To fields. I can prepare an explicit one-way route for you to review, but won't search or book without your action.","சென்னை to டெல்லி என்று வழித்தடம் சொல்லுங்கள், அல்லது From மற்றும் To புலங்களைப் பயன்படுத்துங்கள். நீங்களே சரிபார்த்து தேடலாம்.","Chennai to Delhi tomorrow जैसा रूट लिखें या From और To फ़ील्ड उपयोग करें। आप खुद जाँचकर खोज सकते हैं।"),{actions:[action(tr("Choose departure","புறப்படும் இடம்","प्रस्थान चुनें"),"originInput")]});
      default:return reply(tr("I want to make sure I help correctly. Are you asking about the cheapest flight, a different departure time, fare rules, extras or an existing ticket?","சரியாக உதவ விரும்புகிறேன். குறைந்த கட்டணம், நேரம், கட்டண விதிகள், கூடுதல் வசதிகள் அல்லது டிக்கெட் குறித்து கேட்கிறீர்களா?","मैं सही मदद करना चाहता हूँ। क्या आप सस्ते किराए, उड़ान के समय, नियमों, एक्स्ट्रा या टिकट के बारे में पूछ रहे हैं?"));
    }
  }
  function routeAnswer(route){
    return reply(tr("Got it! I've understood this one-way route. Review the airports and date before applying it to the search form. I won't submit a search or change an active booking.","புரிந்தது! இந்த ஒருவழிப் பயணத்தைப் புரிந்துகொண்டேன். விமான நிலையங்களையும் தேதியையும் சரிபார்த்து பயன்படுத்துங்கள்.","समझ गया! यह एकतरफ़ा रूट है। फ़ॉर्म में भरने से पहले हवाईअड्डे और तारीख जाँचें।")+"\n"+route.from+" → "+route.to+(route.date?" · "+route.date:""),{actions:[{label:tr("Use this route","இந்த வழித்தடத்தைப் பயன்படுத்தவும்","यह रूट भरें"),run:()=>{
      if(current()!=="search"){add(reply(tr("Return to the search page before using this route.","இந்த வழித்தடத்தைப் பயன்படுத்த தேடல் பக்கத்திற்குத் திரும்புங்கள்.","इस रूट को भरने से पहले खोज पेज पर लौटें।")));return;}
      const one=doc.querySelector('input[name="journeyType"][value="1"]');
      if(!one||!by("originInput")||!by("destInput"))return;
      one.checked=true;one.dispatchEvent(new Event("change",{bubbles:true}));
      for(const [id,code] of [["originInput",route.from],["destInput",route.to]]){
        const airport=(root.SARVADHARA_AIRPORTS||[]).find(a=>a.code===code),field=by(id);
        if(!airport)continue;field.value=code+" — "+airport.city+(airport.country?", "+airport.country:"");field.dispatchEvent(new Event("change",{bubbles:true}));
      }
      if(route.date&&by("departInput")&&route.date>=by("departInput").min){by("departInput").value=route.date;by("departInput").dispatchEvent(new Event("change",{bubbles:true}))}
      closePanel();by("searchBtn")?.scrollIntoView({block:"center"});by("searchBtn")?.focus({preventScroll:true});
    }}]});
  }
  function add(result,user=false){
    const m=el("div","sc-message"+(user?" me":""),null);m.append(el("p","",result.message));
    if(result.results?.length){
      const list=el("div","sc-results");
      for(const f of result.results){const b=el("button","sc-result");b.type="button";
        if(f.logo){const im=el("img");im.src=f.logo;im.alt="";im.addEventListener("error",()=>im.remove(),{once:true});b.append(im)}else b.append(el("span","",f.airline.slice(0,2)));
        const content=el("span");content.append(el("strong","",f.airline+" · "+f.number),el("small","",f.depart+" – "+f.arrive+(f.nonStop?" · "+tr("Non-stop","நேரடி","सीधी"):"")+(f.group?" · "+f.group:"")));b.append(content,el("b","",f.priceText));b.title=tr("Find this flight in results","முடிவுகளில் விமானத்தைப் பாருங்கள்","नतीजों में उड़ान देखें");b.addEventListener("click",()=>openFlight(f));list.append(b);
      }m.append(list);
    }
    for(const a of result.actions||[]){if(a.href){const l=el("a","sc-link",a.label);l.href=a.href;if(a.external){l.target="_blank";l.rel="noopener noreferrer"}m.append(l)}else{const b=el("button","sc-card-action",a.label);b.type="button";b.addEventListener("click",a.run);m.append(b)}}
    if(result.source)m.append(el("small","sc-source",result.source));
    if(!user&&"speechSynthesis" in root&&"SpeechSynthesisUtterance" in root){const voiceLang=lang.value,b=el("button","sc-read","◖ "+tr("Read aloud","ஒலியாகப் படியுங்கள்","सुनें"));b.type="button";b.addEventListener("click",()=>{try{root.speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(result.message);u.lang={en:"en-IN",ta:"ta-IN",hi:"hi-IN"}[voiceLang];root.speechSynthesis.speak(u)}catch{}});m.append(b)}
    log.append(m);while(log.children.length>36)log.firstElementChild.remove();log.scrollTop=log.scrollHeight;
  }
  const promptSets={search:[["How do I search?","தேடுவது எப்படி?","कैसे खोजूँ?"],["Student or senior fare?","மாணவர் கட்டணம்?","छात्र किराया?"],["Manage booking","முன்பதிவு நிலை","बुकिंग स्थिति"]],results:[["Cheapest flights","குறைந்த விலை","सस्ती उड़ान"],["Compare options","ஒப்பிடு","तुलना"],["Non-stop flights","நேரடி விமானம்","सीधी उड़ान"],["Other dates","வேறு தேதி","अन्य तारीख"],["Cancellation charges","ரத்து கட்டணம்","रद्द शुल्क"]],quote:[["Cancellation charges","ரத்து கட்டணம்","रद्द शुल्क"],["Baggage allowance","சாமான் அனுமதி","सामान"],["Higher fare benefits","கட்டண நன்மைகள்","किराया लाभ"]],ssr:[["Seats and meals","இருக்கை உணவு","सीट और भोजन"],["Extra baggage","கூடுதல் சாமான்","अतिरिक्त सामान"]],pax:[["Passenger details","பயணி விவரம்","यात्री विवरण"],["Seats and meals","இருக்கை உணவு","सीट और भोजन"]],review:[["Terms and conditions","விதிமுறை","शर्तें"],["Payment","பணம்","भुगतान"]],pay:[["Payment status","பணம் நிலை","भुगतान स्थिति"],["Ticket status","டிக்கெட் நிலை","टिकट स्थिति"]],confirm:[["Download ticket","டிக்கெட் பதிவிறக்கம்","टिकट डाउनलोड"],["Contact support","உதவி","सहायता"]]};
  function context(){
    const st=current(),label=stageLabels[st]||stageLabels.search;const route=st==="results"?by("resultsLead")?.textContent.trim().split(" · ")[0]:"";
    phase.textContent=tr(...label)+(route?" · "+route:"");
    chips.replaceChildren();for(const item of promptSets[st]||promptSets.search){const b=el("button","",tr(...item));b.type="button";b.addEventListener("click",()=>submit(tr(...item),item[0]));chips.append(b)}
    input.placeholder=tr("Ask about flights, fares, tickets…","விமானம், கட்டணம், டிக்கெட் குறித்து கேளுங்கள்…","उड़ान, किराया, टिकट के बारे में पूछें…");
    notice.textContent=tr("Never share card details, passwords or passenger IDs.","அட்டை விவரம் அல்லது அடையாள எண் பகிர வேண்டாம்.","कार्ड विवरण, पासवर्ड या यात्री ID न दें।");
  }
  // Optional hosted conversational model. Disabled unless the owner supplies an HTTPS endpoint
  // and the visitor explicitly opts in. Critical fare / payment data remains deterministic.
  let endpoint="";try{const u=new URL(doc.querySelector('meta[name="sarathi-ai-endpoint"]')?.content||"",root.location.href);if(u.protocol==="https:"&&doc.querySelector('meta[name="sarathi-ai-endpoint"]')?.content)endpoint=u.href}catch{}
  let consent=null;
  if(endpoint){const lab=el("label","sc-consent");consent=el("input");consent.type="checkbox";lab.append(consent,el("span","","Use AI for general travel questions. Your typed message may be sent to our AI provider; don't include personal or booking details."));panel.insertBefore(lab,form);consent.addEventListener("change",()=>{by("scMode").textContent=consent.checked?"Conversational AI · opted in":"Smart guide · on-device"})}
  async function remote(q,k,localReply){
    if(!endpoint||!consent?.checked||sensitive(q)||!["unknown","hello","thanks","search"].includes(k))return null;
    const controller=new AbortController();activeReq=controller;const timer=setTimeout(()=>controller.abort(),10000);
    try {
      const r=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},credentials:"omit",signal:controller.signal,body:JSON.stringify({question:q,language:lang.value,stage:current(),history:history.slice(-4).filter(x=>!sensitive(x.text))})});
      if(!r.ok)return null;const body=await r.json();return typeof body.reply==="string"&&body.reply.trim()?reply(body.reply.slice(0,1100),{source:"AI guidance · verify against the booking page",actions:localReply.actions}):null;
    }catch{return null}finally{clearTimeout(timer);activeReq=null}
  }
  async function submit(q,canonical){
    q=String(q||"").trim().slice(0,320);if(!q||pending)return;
    lang.value=langOf(q,lang.value);input.value="";context();
    // Do not echo accidental personal identifiers, even in local chat.
    const unsafe=sensitive(q);add({message:unsafe?tr("Private information hidden","தனிப்பட்ட தகவல் மறைக்கப்பட்டது","निजी जानकारी छिपाई गई"):q},true);
    const k=intent(canonical||q,current(),last),route=!unsafe&&current()==="search"?draftRoute(q,root.SARVADHARA_AIRPORTS||[]):null;
    const response=route?routeAnswer(route):answer(q,k);
    if(k!=="unknown"&&!unsafe)last=k;
    if(!unsafe&&endpoint&&consent?.checked&&!route&&["unknown","hello","thanks","search"].includes(k)){
      pending=true;send.disabled=true;const wait=el("div","sc-message",tr("Thinking…","யோசிக்கிறேன்…","सोच रहा हूँ…"));log.append(wait);log.scrollTop=log.scrollHeight;
      const ai=await remote(q,k,response);wait.remove();pending=false;send.disabled=false;if(ai){add(ai);history.push({role:"user",text:q},{role:"assistant",text:ai.message});history=history.slice(-8);return}
    }
    add(response);
  }
  form.addEventListener("submit",e=>{e.preventDefault();e.stopPropagation();submit(input.value)});
  form.addEventListener("input",e=>e.stopPropagation());
  lang.addEventListener("change",()=>{context();add(answer("", "hello"))});
  by("scReset").addEventListener("click",()=>{if(pending)return;root.speechSynthesis?.cancel();last="";lastResult=null;history=[];log.replaceChildren();add(answer("", "hello"))});
  doc.addEventListener("keydown",e=>{if(e.key==="Escape"&&!panel.hidden){closePanel();by("sxToggle")?.focus()}});
  const observer=new MutationObserver(()=>context());
  doc.querySelectorAll(".step").forEach(s=>observer.observe(s,{attributes:true,attributeFilter:["hidden"]}));
  if(by("resultsLead"))observer.observe(by("resultsLead"),{childList:true,characterData:true,subtree:true});
  new MutationObserver(()=>{if(panel.hidden){root.speechSynthesis?.cancel()}else{context()}}).observe(panel,{attributes:true,attributeFilter:["hidden"]});
  context();add(answer("", "hello"));
})(typeof window!=="undefined"?window:globalThis);

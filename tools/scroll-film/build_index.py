#!/usr/bin/env python3
"""Builds site/index.html (scroll-film home page) from the live head/JSON-LD in old-home.html + service content reused from the live pages."""
import re, html, json
S='/workspace/scroll-hero/site/'
old=open(S+'old-home.html').read()
ld=re.search(r'  <script type="application/ld\+json">.*?</script>',old,re.S).group(0)
WA='https://wa.me/919940299543?text='
def wa(t): return WA+t.replace(' ','%20').replace(',','%2C').replace('.','%2E').replace('/','%2F')
ICON={
'flights':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 13.5 21 4l-3.5 14-4.8-3.6-2.7 3.1v-4.5L18 7.5l-9.6 5.8z"/></svg>',
'hotels':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 20V9l9-5 9 5v11M3 20h18M9 20v-5h6v5M8 11h.01M12 11h.01M16 11h.01"/></svg>',
'holidays':'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg>',
'car-rentals':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 16v-4l2-5h12l2 5v4M4 16h16M4 16v2h3v-2M20 16v2h-3v-2M7 12h10"/><circle cx="8" cy="14" r=".6"/><circle cx="16" cy="14" r=".6"/></svg>',
'visa':'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/><circle cx="12" cy="10" r="3"/><path d="M9 16h6"/></svg>',
'courier':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5zM3 7.5 12 12l9-4.5M12 12v9"/></svg>',
'export-import':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 16c3 0 3-2 6-2s3 2 6 2 3-2 6-2M5 13l1-5h12l1 5M12 8V4M9 5h6"/></svg>',
}
# id, dir, name, short, sub, headline-html, lead
SV=[
('flights','flights','Flights','Domestic and international','Domestic &amp; international','Take off <em>with care.</em>','Domestic and international flights, arranged by one trusted desk. Tell us your route and dates, or search and book on our flights page.'),
('hotels','hotels','Hotels','Handpicked stays','Handpicked stays','Handpicked stays, <em>arranged with care.</em>','Share your city, dates and guests, and our desk will come back with stays worth your trip.'),
('holidays','holidays','Holidays &amp; Tours','Planned and customised','Planned &amp; customised','Holidays, <em>planned for you.</em>','Planned and customised tours. Tell us where you would like to go and when, and we will shape the journey around you.'),
('car-rentals','car-rentals','Car Rentals','Comfortable travel','Airport · outstation · temples','Land. Drive. <em>Arrive in style.</em>','Airport pickups, outstation trips and temple tours — clean cars, courteous drivers, the route already planned.'),
('visa','passport-visa','Passport &amp; Visa','Application assistance','Application assistance','Your papers, <em>in good hands.</em>','Passport and visa application assistance for the Gulf, Asia, UK, USA and Schengen. We assist with the paperwork; we are not a government office.'),
('courier','courier','Courier','Pickup from your door','Pickup · tracking','Sealed with care. <em>Delivered to the door.</em>','All top carriers in one place. Live prices in seconds, pickup from your door, tracking every kilometre.'),
('export-import','export-import','Export &amp; Import','Spices, textiles, handicrafts','Spices · textiles · handicrafts',"From Indian hands <em>to the world's shelves.</em>",'Sourcing, documentation and freight for growing brands — spices, textiles and handicrafts, lifted onto the world stage.'),
]
def esc(s): return s
def form(title,svc,fields,btn='Send enquiry'):
    f=''.join(f'<label class="{c}">{l}<input name="{n}" {("type="+chr(34)+ty+chr(34)+" ") if ty else ""}{("min="+chr(34)+"1"+chr(34)+" value="+chr(34)+ph+chr(34)) if ty=="number" else ("placeholder="+chr(34)+ph+chr(34))}></label>' for l,n,ph,ty,c in fields)
    return (f'<form action="https://formsubmit.co/info@sarvadharatravels.in" method="POST"><input type="hidden" name="_subject" value="New booking request - {title}"><input type="hidden" name="_captcha" value="false"><input type="hidden" name="_template" value="table"><input type="hidden" name="service" value="{title}"><input type="text" name="_honey" style="display:none" tabindex="-1" autocomplete="off">'
      f'{f}<label>Your name<input name="name" required autocomplete="name"></label><label>Phone / WhatsApp<input name="phone" type="tel" required autocomplete="tel"></label><button class="btn gold full" type="submit">{btn}</button></form>'
      '<p class="note" style="margin-top:12px">Our desk confirms the best price on WhatsApp or a call. Enter names exactly as on the passport or government ID — see our <a href="terms.html#sec-names" style="color:var(--gold-bright)">Terms and Conditions</a>.</p>')
FIELDS={
'flights':('Flight booking',[('From','from','Chennai','','') ,('To','to','Dubai','',''),('Travel date','date','','date',''),('Passengers','passengers','1','number','')]),
'hotels':('Hotel booking',[('City / hotel','hotel_city','Where to stay','','w2'),('Check-in','checkin','','date',''),('Nights','nights','2','number',''),('Guests','guests','2','number',''),('Rooms','rooms','1','number','')]),
'holidays':('Holidays & Tours',[('Destination','tour_destination','Kerala, Dubai, Singapore…','','w2'),('Start date','tour_start','','date',''),('Travellers','tour_pax','2','number','')]),
'car-rentals':('Car rental',[('Pickup','pickup','Chennai Airport','',''),('Drop','drop','Destination','',''),('Date','date','','date',''),('Car type','car_type','Sedan / SUV / Innova','','')]),
'visa':('Passport & Visa assistance',[('Service','doc_service','Visa for UAE, passport renewal…','','w2'),('Applicants','doc_applicants','1','number',''),('City','doc_city','Chennai','','')]),
'export-import':('Export · Import enquiry',[('Product','trade_product','Spices, textiles…','','w2'),('Destination country','trade_destination','UAE, USA…','',''),('Quantity','trade_qty','e.g. 500 kg','','')]),
}
def A(href,t,cls='ghost',ext=False):
    return f'<a class="btn {cls}" href="{href}"'+(' target="_blank" rel="noopener"' if ext else '')+f'>{t}</a>'
RIGHT={
'flights':f'<div class="card"><h3>Search and book flights</h3><p class="sm">Our live flights page — pick your fare, add passenger details and pay securely.</p><div class="links">{A("flights.html","Book flights","gold")}{A(wa("Hi Sarvadhara Travels, I would like to enquire about flights."),"WhatsApp our desk","ghost",True)}</div></div>',
'hotels':f'<div class="card"><h3>Prefer to chat?</h3><p class="sm">Send us the city, dates and number of guests on WhatsApp and our desk will reply with options.</p><div class="links">{A(wa("Hi Sarvadhara Travels, I would like to book a hotel."),"WhatsApp our desk","gold",True)}{A("tel:+919940299543","Call +91 99402 99543")}</div></div>',
'holidays':f'<div class="card"><h3>Prefer to chat?</h3><p class="sm">Tell us where, when and how many travellers on WhatsApp and we will plan around you.</p><div class="links">{A(wa("Hi Sarvadhara Travels, I would like to plan a holiday."),"WhatsApp our desk","gold",True)}{A("tel:+919940299543","Call +91 99402 99543")}</div></div>',
'car-rentals':f'<div class="card"><h3>Book a car on WhatsApp</h3><p class="sm">Send your pickup point, destination and date. Sedans, SUVs and tempo travellers, with courteous drivers.</p><div class="links">{A(wa("Hi Sarvadhara Travels, I would like to book a car."),"Book a car on WhatsApp","gold",True)}{A("tel:+919940299543","Call +91 99402 99543")}</div></div>',
'visa':f'<div class="card"><h3>Before you apply</h3><p class="sm">Check entry requirements, passport validity and what to carry on our travel information page.</p><div class="links">{A("travel-info.html","Travel information &amp; entry checker","gold")}{A(wa("Hi Sarvadhara Travels, I need help with a passport or visa."),"WhatsApp our desk","ghost",True)}</div><p class="note" style="margin-top:14px">We assist with applications. We are not a government office.</p></div>',
'export-import':f'<div class="card"><h3>The full trade desk</h3><p class="sm">Product categories, the enquiry-to-delivery process, documents, Incoterms and FAQs — all on our Export &amp; Import page.</p><div class="links">{A("export-import.html","Export &amp; Import details","gold")}{A(wa("Hi Sarvadhara Travels, I have an export / import enquiry."),"Talk trade on WhatsApp","ghost",True)}</div></div>',
}
COURIER_LEFT='''<div class="card"><h3>Get a live courier quote</h3><p class="sm">Live prices from top carriers, in seconds.</p>
<form id="liveQuote" novalidate autocomplete="off" style="display:block"><div style="display:grid;grid-template-columns:1fr 1fr .7fr;gap:10px;margin-top:14px"><label>From PIN<input id="lqFrom" inputmode="numeric" maxlength="6" placeholder="600001" required></label><label>To PIN<input id="lqTo" inputmode="numeric" maxlength="6" placeholder="110001" required></label><label>Kg<input id="lqKg" type="number" min="0.1" step="0.1" value="1" required></label></div><button class="btn gold" type="submit" style="margin-top:14px">Get live quote</button><p class="lq-msg" id="lqMsg" aria-live="polite">Enter pickup and delivery PIN codes and the parcel weight.</p><ol class="quote-list" id="lqList"></ol></form></div>'''
COURIER_RIGHT=f'<div class="card"><h3>Book, pay and track</h3><p class="sm">Book your parcel with pickup from your door, pay securely online and follow it all the way.</p><div class="links">{A("courier.html#book","Book a courier","gold")}{A("track.html","Track a parcel")}</div></div>'
def pager(i):
    ids=[s[0] for s in SV]+['brand']; names=[s[2] for s in SV]+['About &amp; contact']
    prev='options'; 
    nxt=ids[i+1]; nn=names[i+1]
    return f'<nav class="pager" aria-label="More services"><a class="btn ghost" href="#options">&larr; Back to options</a><a class="nx" href="#{nxt}"><small>Next service &rarr;</small><b>{nn}</b></a></nav>'
secs=[]
for i,(id_,dir_,name,short,sub,head,lead) in enumerate(SV):
    if id_=='courier': L,R=COURIER_LEFT,COURIER_RIGHT
    else:
        t,fl=FIELDS[id_]
        L=f'<div class="card"><h3>Send us your plan</h3><p class="sm">No payment now — our desk replies on WhatsApp or by phone.</p>{form(t,id_,fl)}</div>'; R=RIGHT[id_]
    secs.append(f'<section class="svc" id="svc-{id_}" data-svc="{id_}" aria-labelledby="h-{id_}"><div class="content"><div class="wrap"><p class="eyebrow rv">0{i+1} · {name}</p><h2 id="h-{id_}" class="rv">{head}</h2><p class="lead rv">{lead}</p><div class="grid"><div class="rv">{L}</div><div class="rv stack">{R}</div></div>{pager(i)}</div></div></section>')
brand=f'''<section class="svc" id="svc-brand" data-svc="brand" aria-labelledby="h-brand"><div class="content"><div class="wrap"><p class="eyebrow rv">08 · Sarvadhara Travels</p><h2 id="h-brand" class="tag rv">Holding all your journeys.<em>Your next journey is in good hands.</em></h2>
<div class="grid"><div class="rv"><ul class="contact-list"><li><span>Call</span><a href="tel:+919940299543">+91 99402 99543</a></li><li><span>WhatsApp</span><a href="{wa("Hi Sarvadhara Travels, I would like to enquire about your services.")}" target="_blank" rel="noopener">Message our desk</a></li><li><span>Email</span><a href="mailto:info@sarvadharatravels.in">info@sarvadharatravels.in</a></li><li><span>Visit</span>Sarvadhara Travels, Chennai, Tamil Nadu</li></ul><div class="ent"><img src="3d/img/enterprises-logo-t.png" alt="SarvadharaSai Enterprises logo" width="265" height="320" loading="lazy"><p>Sarvadhara Travels is part of SarvadharaSai Enterprises, Chennai. Udyam: UDYAM-TN-34-0125107.</p></div></div>
<div class="rv"><div class="card"><h3>Every journey starts with a hello</h3><p class="sm">Flights, car rentals, parcels or global trade — tell our desk what you have in mind.</p><form action="https://formsubmit.co/info@sarvadharatravels.in" method="POST"><input type="hidden" name="_subject" value="New enquiry - Sarvadhara Travels"><input type="hidden" name="_captcha" value="false"><input type="hidden" name="_template" value="table"><input type="hidden" name="enquiry_type" value="Homepage enquiry"><input type="text" name="_honey" style="display:none" tabindex="-1" autocomplete="off"><label>Your name<input name="name" required autocomplete="name"></label><label>Phone / WhatsApp<input name="phone" type="tel" required autocomplete="tel"></label><label class="w2">What do you need?<input name="message" placeholder="Flights, car, courier or trade?"></label><button class="btn gold full" type="submit">Send enquiry</button></form></div><div class="links"><a class="btn ghost" href="contact.html">Full contact details</a></div></div></div>
<nav class="pager" aria-label="Navigate"><a class="btn ghost" href="#options">&larr; Back to options</a><a class="nx" href="#flights"><small>Start again &rarr;</small><b>Flights</b></a></nav></div></div></section>'''
secs.append(brand)
opts=''.join(f'<li><a class="opt" href="#{id_}">{ICON[id_]}<span class="n">0{i+1}</span><b>{name}</b><small>{sub}</small><span class="go" aria-hidden="true">&rarr;</span></a></li>' for i,(id_,d,name,sh,sub,h,l) in enumerate(SV))
opts+='<li><a class="opt" href="#brand"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-5.3-7-11a7 7 0 0 1 14 0c0 5.7-7 11-7 11z"/><circle cx="12" cy="10" r="2.4"/></svg><span class="n">08</span><b>About &amp; contact</b><small>Holding all your journeys</small><span class="go" aria-hidden="true">&rarr;</span></a></li>'
menu=''.join(f'<a href="#{id_}" data-nav="{id_}">{name}<small>0{i+1}</small></a>' for i,(id_,d,name,sh,sub,h,l) in enumerate(SV))+'<a href="#brand" data-nav="brand">About &amp; contact<small>08</small></a><a href="#options" data-nav="options">All options<small>&middot;</small></a>'
dots=''.join(f'<a href="#{id_}" data-dot="{id_}" aria-label="{re.sub("&amp;","and",name)}"></a>' for id_,d,name,sh,sub,h,l in SV)+'<a href="#brand" data-dot="brand" aria-label="About and contact"></a>'
head=f'''<!doctype html><html lang="en-IN"><head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <meta name="google-site-verification" content="tMx1ZXSPIdaIU8Jpbs2BGnSeSw_jwKxsvkeBCyzR7Ts" />
  <title>Sarvadhara Travels | Travel Agency for India &amp; Worldwide | Flights, Passport &amp; Visa</title>
  <meta name="description" content="Sarvadhara Travels — trusted travel agency serving customers across India and worldwide. Flight, bus &amp; train tickets; passport &amp; visa assistance (Gulf, Asia, UK, USA, Schengen); tours; cargo; pet transport; export &amp; import. Assistance only — not a government office." />
  <meta name="keywords" content="travel agency India, online travel agency, international flight tickets, travel agency Chennai, flight tickets Chennai, passport assistance, visa assistance, tour packages, car rental Chennai, courier, cargo, pet transport, export import, SarvadharaSai Enterprises" />
  <meta name="robots" content="index, follow, max-image-preview:large" />
  <link rel="canonical" href="https://sarvadharatravels.in/" />
  <link rel="icon" href="/favicon.ico" sizes="any" />
  <link rel="icon" type="image/png" sizes="48x48" href="/favicon-48.png" />
  <link rel="icon" type="image/png" sizes="96x96" href="/favicon-96.png" />
  <link rel="icon" type="image/png" sizes="192x192" href="/favicon-192.png" />
  <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
  <link rel="manifest" href="/site.webmanifest" />
  <meta name="theme-color" content="#120c0e" />
  <link rel="preload" as="image" href="assets/scroll/intro/m/f001.webp" media="(max-width:760px)" fetchpriority="high" />
  <link rel="preload" as="image" href="assets/scroll/intro/frames/f001.webp" media="(min-width:761px)" fetchpriority="high" />
  <link rel="preload" as="font" type="font/woff2" href="assets/scroll/fonts/cormorant-600.woff2" crossorigin />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="Sarvadhara Travels" />
  <meta property="og:title" content="Sarvadhara Travels | Travel Agency for India &amp; Worldwide" />
  <meta property="og:description" content="Tickets, passport &amp; visa assistance, tours, cargo, pet transport, and export &amp; import — Chennai to the world. We assist — we are not a government office." />
  <meta property="og:url" content="https://sarvadharatravels.in/" />
  <meta property="og:image" content="https://sarvadharatravels.in/logo-512.png" />
  <meta property="og:locale" content="en_IN" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="Sarvadhara Travels | Travel Agency for India &amp; Worldwide" />
  <meta name="twitter:description" content="Flights, hotels, holidays, car rentals, passport &amp; visa assistance, courier, export &amp; import — Holding all your journeys." />
{ld}
<link rel="stylesheet" href="assets/scroll/home.css?v=1" />
<link rel="stylesheet" href="3d/sarathi.css?v=1203s1">
<link rel="stylesheet" href="assets/confirm-popup.css?v=1129cp1" />
<link rel="stylesheet" href="assets/sarathi-sending.css?v=1" />
</head><body>
<a class="skip" href="#main">Skip to content</a>
<div class="pbar" id="pbar" aria-hidden="true"></div>
<header class="bar" id="bar"><a class="brand" href="#intro" id="brandLink" aria-label="Sarvadhara Travels — home"><img src="3d/img/logo-emblem-t.png" alt="" width="186" height="184" decoding="async"><span><b>Sarvadhara Travels</b><small>Travel · Cars · Courier · Trade</small></span></a>
<div class="tools"><button type="button" class="pill snd off" id="snd" aria-pressed="false" aria-label="Sound"><i></i><i></i><i></i><i></i><span>Sound on</span></button>
<button type="button" class="pill menu-btn" id="menuBtn" aria-expanded="false" aria-controls="menu"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 8h16M4 16h16"/></svg><span>Services</span></button></div></header>
<nav class="menu" id="menu" aria-label="Services">{menu}</nav>
<div id="stage" aria-hidden="false"><canvas id="film" role="img" aria-label="Cinematic film that plays as you scroll: sunlit sea and clouds, then the scene for the service you choose."></canvas>
<div class="ov" id="introBrand" data-film="intro" data-from=".84" data-to="1.5" data-fx=".5" data-fy=".47"><img src="3d/img/logo-emblem-t.png" alt="Sarvadhara Travels logo — a globe held in hands" width="186" height="184"><div class="nm" role="heading" aria-level="2">Sarvadhara <em>Travels</em></div><div class="tg">Holding all your journeys</div></div>
</div>
<div class="loader" id="loader" role="status" aria-live="polite"><span id="loadTxt">Loading 0%</span><b><i id="loadBar"></i></b></div>
<div class="hint" id="hint" aria-hidden="true"><span id="hintTxt">Scroll</span><i></i></div>
<main id="main">
<div id="view-main">
<section id="intro" aria-label="Opening film — Step through the gateway"><h1 class="sr">Sarvadhara Travels — Holding all your journeys. Flights, hotels, holidays, car rentals, passport and visa assistance, courier, and export and import from Chennai.</h1></section>
<section id="options" aria-labelledby="optH"><p class="eyebrow">Sarvadhara Travels</p><h2 class="h-xl" id="optH">Where shall we <em>take you?</em></h2><p class="lead">Choose a service and step through. Each one opens with its own short film, then everything you need to book or enquire.</p><ul class="opts">{opts}</ul><div class="opts-foot"><a class="btn gold" href="{wa("Hi Sarvadhara Travels, I would like to enquire about your services.")}" target="_blank" rel="noopener">WhatsApp our desk</a><a class="btn ghost" href="tel:+919940299543">Call +91 99402 99543</a></div></section>
</div>
<div id="view-service" hidden>
<div class="film-label" id="filmLabel"><p class="eyebrow" id="flEyebrow"></p><h1 id="flTitle"></h1></div>
<div class="crumbs"><a class="pill back" href="#options" id="backBtn">&larr; Back to options</a></div>
<a class="arrow prev" id="prevBtn" href="#options" aria-label="Previous service"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg><span id="prevTxt">Options</span></a>
<a class="arrow next" id="nextBtn" href="#hotels" aria-label="Next service"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg><span id="nextTxt">Next</span></a>
<nav class="dots" id="dots" aria-label="Service progress">{dots}</nav>
<div class="film-space" id="filmSpace" aria-hidden="true"></div>
{''.join(secs)}
</div>
</main>
<noscript><div class="ns"><h2>Sarvadhara Travels — Holding all your journeys.</h2><p>Flights, hotels, holidays &amp; tours, car rentals, passport &amp; visa assistance, courier, and export &amp; import from Chennai.</p><ul><li><a href="flights.html">Flights</a></li><li><a href="travel-info.html">Passport &amp; Visa — travel information</a></li><li><a href="courier.html">Courier</a></li><li><a href="export-import.html">Export &amp; Import</a></li><li><a href="contact.html">Contact</a></li><li><a href="old-home.html">Previous home page</a></li></ul><p>Call <a href="tel:+919940299543">+91 99402 99543</a> · <a href="mailto:info@sarvadharatravels.in">info@sarvadharatravels.in</a></p></div></noscript>
<footer id="foot"><div><b>Every journey starts with a hello.</b><p>Flights, car rentals, parcels or global trade — tell our desk what you have in mind.</p></div><div class="foot-links"><a href="tel:+919940299543">Call +91 99402 99543</a><a href="{wa("Hi Sarvadhara Travels, I would like to enquire about your services.")}" target="_blank" rel="noopener">WhatsApp</a><a href="mailto:info@sarvadharatravels.in">Email</a><a href="travel-info.html">Travel info</a><a href="courier.html">Courier</a><a href="export-import.html">Export &amp; Import</a><a href="terms.html">Terms</a><a href="privacy.html">Privacy</a><a href="refund.html">Refund &amp; Cancellation</a><a href="shipping.html">Shipping &amp; Delivery</a><a href="contact.html">Contact</a></div><p class="legal">© <span id="fy">2026</span> Sarvadhara Travels (SarvadharaSai Enterprises) · Udyam: UDYAM-TN-34-0125107 · Chennai.</p></footer>
<script>document.getElementById("fy").textContent=new Date().getFullYear()</script>
<script src="assets/scroll/home.js?v=1" defer></script>
<script src="3d/sarathi.js?v=1203s1"></script>
<script src="assets/sv-insights.js?v=1128p"></script>
<script src="assets/confirm-popup.js?v=1129cp1"></script>
<script src="assets/sarathi-sending.js?v=1"></script>
</body></html>'''
open(S+'index.html','w').write(head)
print(len(head))

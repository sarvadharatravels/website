/* Sarathi AI: video avatar launcher, greeting clip, glass panel, personalised greeting, quick-reply chips, streamed local FAQ answers. */
(()=>{const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const WA='https://wa.me/919940299543',TEL='tel:+919940299543';
const FAQ=[
 {k:/flight|ticket|fare|\bfly\b|airline/i,chip:'Flights',a:`We book domestic and international flights. Open the <a href="flights.html">flights page</a>, or send the route and dates on <a href="${WA}?text=Hi%20Sarvadhara%20Travels%2C%20I%20need%20a%20flight." target="_blank" rel="noopener noreferrer">WhatsApp</a>. The desk is open 24×7.`},
 {k:/hotel|stay|room/i,chip:'Hotels',a:`Tell us the city, the dates and how many guests. Our desk replies with stays worth the trip. Message <a href="${WA}?text=Hi%20Sarvadhara%20Travels%2C%20I%20need%20a%20hotel." target="_blank" rel="noopener noreferrer">WhatsApp</a> or call <a href="${TEL}">+91 99402 99543</a>.`},
 {k:/holiday|tour|package|honeymoon/i,chip:'Holidays',a:`Holidays and tours are planned around you: flights, stays and the road in between. Share where you want to go on <a href="${WA}?text=Hi%20Sarvadhara%20Travels%2C%20I%20want%20to%20plan%20a%20holiday." target="_blank" rel="noopener noreferrer">WhatsApp</a>.`},
 {k:/visa|passport/i,chip:'Visa',a:`We help with passport and visa applications. Read the <a href="travel-info.html">travel guide</a>, or tell the desk which country and travel date. We assist — we are not the passport office or an embassy.`},
 {k:/car|cab|taxi|rent|driver|pickup|airport/i,chip:'Cars',a:`Airport transfers, outstation trips and temple tours, with a sedan, SUV or tempo traveller. Send the pickup point and time on <a href="${WA}?text=Hi%20Sarvadhara%20Travels%2C%20I%20need%20a%20car." target="_blank" rel="noopener noreferrer">WhatsApp</a>.`},
 {k:/refund|cancell?ation|\bcancel\b/i,chip:null,a:`Cancellations follow the airline or hotel rules for that fare. Read the <a href="refund.html">refund policy</a>, then send your booking reference on <a href="${WA}?text=Hi%20Sarvadhara%20Travels%2C%20I%20need%20to%20cancel%20or%20change%20a%20booking." target="_blank" rel="noopener noreferrer">WhatsApp</a>. The desk is open 24×7.`},
 {k:/pnr|booking status|manage booking|my ticket|e-?ticket|track (my )?(flight|ticket|booking|pnr)/i,chip:null,a:`To look up or change a flight booking, open <a href="manage-booking.html">Manage booking</a>, or message the desk with your PNR on <a href="${WA}?text=Hi%20Sarvadhara%20Travels%2C%20I%20want%20to%20manage%20a%20booking." target="_blank" rel="noopener noreferrer">WhatsApp</a>.`},
 {k:/courier|parcel|cargo|\btrack\b/i,chip:'Courier',a:`Compare carriers and book on the <a href="courier.html">courier page</a>. Pickup is from your door, and you can track the shipment there.`},
 {k:/export|import|trade|freight|spice/i,chip:'Trade',a:`SarvadharaSai Enterprises handles sourcing, papers and freight. Visit <a href="export-import.html">Export &amp; Import</a> or message the trade desk on <a href="${WA}?text=Hi%20Sarvadhara%20Travels%2C%20I%20have%20a%20trade%20enquiry." target="_blank" rel="noopener noreferrer">WhatsApp</a>.`},
 {k:/where are you|your address|\blocated\b|\boffice\b|based in/i,chip:null,a:`Sarvadhara Travels is based in Chennai, Tamil Nadu. The desk is open 24×7 on <a href="${TEL}">+91 99402 99543</a> and <a href="${WA}" target="_blank" rel="noopener noreferrer">WhatsApp</a>.`},
 {k:/deepak|grievance|complaint/i,chip:null,a:`For a complaint about our website or our booking process, write to Mr Deepak at <a href="mailto:info@sarvadharatravels.in">info@sarvadharatravels.in</a> or call <a href="${TEL}">+91 99402 99543</a>. The desk is open 24×7.`},
 {k:/hour|open|timing|24/i,chip:null,a:`The desk is open 24×7 by phone and WhatsApp on <a href="${TEL}">+91 99402 99543</a>.`},
 {k:/call|phone|contact|number|talk|human|whatsapp/i,chip:'Call',a:`Call <a href="${TEL}">+91 99402 99543</a> or message <a href="${WA}" target="_blank" rel="noopener noreferrer">WhatsApp</a>. The desk is open 24×7.`},
 {k:/name|sarvadhara|mean/i,chip:null,a:`Sarvadhara means “the one who holds all”: <i>Sarva</i>, all, and <i>Dhara</i>, held. Sarvadhara Travels to the World.`}];
const _src=((document.currentScript&&document.currentScript.src)||'').replace(/[^/]+(?:\?.*)?$/,'');const base=(_src||'3d/')+'sarathi/';
const GREET_VOL=.22;
const el=(h)=>{const d=document.createElement('div');d.innerHTML=h.trim();return d.firstChild};
const src=(name,el,types)=>{const s=document.createElement('source');s.src=base+name+'.mp4?v=guide1';s.type=types.mp4;el.append(s)};
const AV='video/mp4',WV='video/webm',types={webm:WV,mp4:AV};
const icMute='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 5V4L8 9H4zm12.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1A7.5 7.5 0 0 1 19.5 12 7.5 7.5 0 0 1 14 18.7v2.1A9.5 9.5 0 0 0 21.5 12 9.5 9.5 0 0 0 14 3.2z"/></svg>';
const icOff='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 5V4L8 9H4zm12.7-.3 1.4 1.4-2.1 2.1 2.1 2.1-1.4 1.4-2.1-2.1-2.1 2.1-1.4-1.4 2.1-2.1-2.1-2.1 1.4-1.4 2.1 2.1 2.1-2.1z"/></svg>';

const orb=el(`<button class="sx-orb" aria-label="Ask Sarathi" aria-expanded="false"><span class="sx-orb-face"><img src="${base}launch.jpg?v=guide1" alt="" width="64" height="64">${reduced?'':'<video class="sx-launch" muted loop playsinline autoplay preload="metadata" aria-hidden="true"></video>'}</span></button>`);
const tip=el('<span class="sx-tip">Ask Sarathi</span>');
const panel=el(`<section class="sx-panel" role="dialog" aria-label="Sarathi AI assistant">
  <div class="sx-hero">
    <img class="sx-poster" src="${base}greet.jpg?v=guide1" alt="Sarathi, AI assistant for Sarvadhara Travels" width="480" height="480">
    ${reduced?'':'<video class="sx-greet" playsinline preload="none" aria-hidden="true"></video>'}
    <button type="button" class="sx-mute" aria-label="Mute greeting music" aria-pressed="false" hidden>${icMute}</button>
  </div>
  <div class="sx-head"><span class="mini"><img src="${base}launch.jpg?v=guide1" alt="" width="36" height="36"></span><div><h3>Sarathi</h3><small>Desk guide · open 24×7</small></div><span class="sx-wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span><button class="sx-x" aria-label="Close">×</button></div>
  <div class="sx-log" aria-live="polite"></div>
  <div class="sx-chips"></div>
  <form class="sx-form"><input placeholder="Ask about a flight, stay, visa or parcel…" aria-label="Your question"><button>Send</button></form>
</section>`);
document.body.append(orb,tip,panel);
const log=panel.querySelector('.sx-log'),chips=panel.querySelector('.sx-chips'),inp=panel.querySelector('input');
const launchVid=orb.querySelector('video'),greet=panel.querySelector('.sx-greet'),muteBtn=panel.querySelector('.sx-mute');
if(launchVid){launchVid.muted=true;launchVid.defaultMuted=true;launchVid.playsInline=true;launchVid.poster=base+'launch.jpg?v=guide1';src('launch',launchVid,types);launchVid.addEventListener('playing',()=>launchVid.classList.add('is-on'));launchVid.addEventListener('error',()=>launchVid.remove());launchVid.play().catch(()=>{})}
FAQ.filter(f=>f.chip).forEach(f=>{const b=document.createElement('button');b.type='button';b.textContent=f.chip;b.onclick=()=>ask(f.chip.replace(/^\S+\s/,''));chips.append(b)});
const visitor=()=>{try{return (JSON.parse(localStorage.getItem('sv-visitor')||'{}').name||'').trim()}catch(e){return ''}};
function typeUnits(html){const parts=String(html).split(/(<a\b[^>]*>[\s\S]*?<\/a>)/i);const units=[];parts.forEach(p=>{if(/^<a\b/i.test(p))units.push(p);else units.push(...p.split(/(\s+)/))});return units}
function say(html,who){const m=document.createElement('div');m.className='sx-m '+who;let target=m;
 if(who==='bot'){const av=document.createElement('img');av.className='sx-av';av.src=base+'launch.jpg?v=guide1';av.alt='';av.width=22;av.height=22;const body=document.createElement('div');body.className='sx-txt';m.append(av,body);target=body}
 log.append(m);
 if(who==='me'||reduced){target.innerHTML=html;log.scrollTop=1e6;return Promise.resolve()}
 panel.classList.add('think');const units=typeUnits(html);let i=0;
 return new Promise(res=>setTimeout(function step(){if(i<units.length&&/^<a\b/i.test(units[i]))i+=1;else i=Math.min(units.length,i+2);target.innerHTML=units.slice(0,i).join('');log.scrollTop=1e6;if(i<units.length)setTimeout(step,38);else{panel.classList.remove('think');res()}},420))}
function ask(q){if(!q.trim())return;say(q.replace(/</g,'&lt;'),'me');if(window.svInsights&&window.svInsights.chatHook(q)){say(`Of course. Leave your number and the reason below, and our desk will call or WhatsApp you.`,'bot');return}const f=FAQ.find(f=>f.k.test(q));
 say(f?f.a:`I'll pass that to our desk. For a quick answer, <a href="${WA}" target="_blank" rel="noopener noreferrer">message us on WhatsApp</a> or call <a href="${TEL}">+91 99402 99543</a>.`,'bot')}

const openingOn=()=>{try{return typeof window.__svOpening==='function'&&!!window.__svOpening()}catch(e){return false}};
let greeted=false,greetReady=false,preferMute=false;
function paintMute(){if(!muteBtn)return;const muted=!greet||greet.muted||preferMute||openingOn();muteBtn.hidden=reduced||!greet;muteBtn.setAttribute('aria-pressed',muted?'true':'false');muteBtn.setAttribute('aria-label',muted?'Unmute greeting music':'Mute greeting music');muteBtn.innerHTML=muted?icOff:icMute}
function loadGreet(){if(!greet||greetReady)return;greet.poster=base+'greet.jpg?v=guide1';src('greet',greet,types);greetReady=true}
function canPlaySound(){return !reduced&&!preferMute&&!openingOn()}
function playGreet(withSound){if(reduced||!greet)return;loadGreet();const sound=!!withSound&&canPlaySound();greet.muted=!sound;greet.volume=GREET_VOL;greet.loop=false;greet.playsInline=true;
 const go=()=>{greet.currentTime=0;const p=greet.play();p&&p.catch(()=>{greet.muted=true;greet.play().catch(()=>{});paintMute()});paintMute()};
 if(greet.readyState>=2)go();else greet.addEventListener('loadeddata',go,{once:true}),greet.load()}
function hushGreet(){if(!greet)return;try{greet.pause();greet.muted=true}catch(e){}paintMute()}
if(muteBtn)muteBtn.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();if(!greet)return;if(greet.muted||preferMute){if(openingOn()){preferMute=false;paintMute();return}preferMute=false;greet.muted=false;greet.volume=GREET_VOL;if(greet.paused)greet.play().catch(()=>{})}else{preferMute=true;greet.muted=true}paintMute()});

function open(v){panel.classList.toggle('open',v);orb.setAttribute('aria-expanded',v);orb.style.visibility=v&&innerWidth<=820?'hidden':'';
 if(v&&!greeted){greeted=true;playGreet(true);const n=visitor();say(`${n?`Vanakkam ${n.replace(/</g,'')}!`:'Vanakkam!'} I'm Sarathi. Ask me about flights, hotels, holidays, visa, cars, courier or trade, or call the desk on <a href="${TEL}">+91 99402 99543</a>. We are open 24×7.`,'bot')}
 else if(v){if(greet&&greet.paused&&greet.currentTime>0&&greet.currentTime<greet.duration-.05){greet.muted=!canPlaySound();greet.play().catch(()=>{})}paintMute()}
 if(!v)hushGreet();
 if(launchVid){if(v&&innerWidth<=820)launchVid.pause();else if(!reduced)launchVid.play().catch(()=>{})}
 if(v&&innerWidth>820)setTimeout(()=>inp.focus({preventScroll:true}),400)}
orb.onclick=()=>open(!panel.classList.contains('open'));panel.querySelector('.sx-x').onclick=()=>open(false);
panel.querySelector('form').onsubmit=e=>{e.preventDefault();ask(inp.value);inp.value=''};
addEventListener('keydown',e=>{if(e.key==='Escape')open(false)});
addEventListener('pointermove',e=>{const r=orb.getBoundingClientRect(),d=Math.hypot(e.clientX-(r.left+r.width/2),e.clientY-(r.top+r.height/2));orb.classList.toggle('near',d<160)},{passive:true});
addEventListener('pointerup',()=>{if(launchVid&&launchVid.paused&&!reduced)launchVid.play().catch(()=>{})},{passive:true,once:true});
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(launchVid)launchVid.pause();hushGreet()}else if(launchVid&&!reduced&&!(panel.classList.contains('open')&&innerWidth<=820))launchVid.play().catch(()=>{})});
setTimeout(()=>{tip.classList.add('show');setTimeout(()=>tip.classList.remove('show'),5200)},2800);
window.__sarathi={open,ask};})();

/* Sarvadhara Travels — home page v2: snap sections.
   One swipe / wheel gesture / key / tap = one section. Each section's film autoplays on its own (rAF),
   independent of scroll distance. Plain JS, no libraries. */
(()=>{
'use strict';
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches; // calms slide/fade effects only; the films ALWAYS play (many phones turn this on via battery saver / remove animations)
const VER='10'; // bump to bust caches for films + player
const isSmall=()=>innerWidth<=760;
/* m = phone (1280 wide), d = computer (1920 wide). The original picture is 1140 wide, so this is as sharp as it can be. */
const tier=()=>innerWidth<=760?'m':'d';
const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v;
const now=()=>performance.now();
const BASE='assets/scroll/';
const ORDER=['flights','hotels','holidays','car-rentals','visa','courier','export-import','brand'];
const DIR={visa:'passport-visa'};
const NAME={intro:'Sarvadhara Travels',flights:'Flights',hotels:'Hotels',holidays:'Holidays & Tours','car-rentals':'Car Rentals',visa:'Passport & Visa',courier:'Courier','export-import':'Export & Import',brand:'About & contact'};
const ALIAS={'passport-visa':'visa',passport:'visa',export:'export-import','import':'export-import',cars:'car-rentals',car:'car-rentals',contact:'brand',about:'brand',tours:'holidays'};
const B=document.body;

/* ---------- linear section list ---------- */
const NODES=[{key:'intro',part:'film'},{key:'options',part:'panel'}];
const BOOK={flights:'flights.html',courier:'courier.html#book'}; // these services open their live booking page itself, nothing else
ORDER.forEach(k=>{NODES.push({key:k,part:'film'});if(!BOOK[k])NODES.push({key:k,part:'content'})});
const nodeIndex=(key,part)=>NODES.findIndex(n=>n.key===key&&(!part||n.part===part));
const filmOf=n=>n.key==='options'?'intro':n.key;
const sceneOf=n=>n.key==='intro'?$('#intro'):n.key==='options'?$('#options'):n.part==='content'?$('#svc-'+n.key):null;

/* ---------- films: one native <video> (H.264, muted, inline) per section ----------
   Phones decode H.264 in hardware. The picture stays still (no scale or slide on the
   video element) and only the current film plus the next one stay loaded. */
const stage=$('#stage'),blurEl=$('#filmBlur');
const VW=1140,VH=627;                       // overlay frame; the files are 1920 (computer) and 1280 (phone) wide
const vurl=(key,suf)=>BASE+'video/'+(DIR[key]||key)+'-'+tier()+suf+'?v='+VER;
const vids={};let W=innerWidth,H=innerHeight;
/* ---------- intro + flights: natural 1x speed, full length, the clip's own soundtrack ---------- */
const OWN=new Set(['intro','flights','hotels','holidays','car-rentals','visa','courier','export-import','brand']);
const ownAudio=(()=>{const fade=new WeakMap();let on=false,key=null;
 function ramp(v,to,sec,done){const id=(fade.get(v)||0)+1;fade.set(v,id);const from=v.volume,t0=now();
  (function tick(){if(fade.get(v)!==id)return;const p=Math.min(1,(now()-t0)/(sec*1000));try{v.volume=from+(to-from)*p}catch(e){}
   if(p<1)requestAnimationFrame(tick);else if(done)done()})()}
 function audible(){return on&&OWN.has(key)}
 function sync(v){ // make one video match the current sound state
  if(!v)return;const want=audible()&&v===front.v&&v.dataset.key===key&&!v.ended;
  if(want){if(v.muted){v.volume=0;v.muted=false;v.removeAttribute('muted')}ramp(v,1,.6)}
  else if(!v.muted){ramp(v,0,.3,()=>{if(!(audible()&&v===front.v&&v.dataset.key===key)){v.muted=true}})}}
 function leave(v){ // section left: fade its own sound out over 0.4 s, then pause
  if(!v)return;const wasAudible=!v.muted;
  const pause=()=>{if(front.v!==v)try{v.pause()}catch(e){}};
  if(wasAudible)ramp(v,0,.4,()=>{if(front.v!==v){v.muted=true;pause()}});else setTimeout(pause,wasAudible?400:800)}
 return{
  isOwn:v=>!!v&&v.tagName==='VIDEO'&&OWN.has(v.dataset.key),
  setSound(x){on=x;sync(front.v)},
  section(k){key=k;Object.values(vids).forEach(v=>{if(OWN.has(v.dataset.key)&&v!==front.v&&!v.muted){ramp(v,0,.4,()=>{if(v!==front.v)v.muted=true})}});sync(front.v)},
  sync,leave}})();
function vid(key){let v=vids[key];if(!v){const pre=stage.querySelector('video[data-key="'+key+'"]');if(pre){v=vids[key]=pre;v.removeAttribute('aria-hidden')}}
 if(!v){v=vids[key]=document.createElement('video');v.className='film';v.muted=true;v.defaultMuted=true;v.playsInline=true;
  v.setAttribute('muted','');v.setAttribute('playsinline','');v.setAttribute('webkit-playsinline','');v.setAttribute('disablepictureinpicture','');v.setAttribute('aria-hidden','true');v.preload='none';v.dataset.key=key;
  stage.insertBefore(v,stage.firstChild)}
 if(!v._wired){v._wired=true;
  v.addEventListener('playing',()=>{const P=painters.get(v);if(P&&P.state!=='end'){P.state='play';P.t0=now()}});
  v.addEventListener('ended',()=>{const P=painters.get(v);if(P)P.finish()})}
 if(!v.dataset.src||v.dataset.tier!==tier()){v.dataset.tier=tier();v.preload=key===filmKey?'auto':'metadata';v.poster=vurl(key,'-first.jpg');v.src=vurl(key,'.mp4');v.dataset.src='1';try{v.load()}catch(e){}}
 return v}
function freeVid(key){const v=vids[key];if(!v||!v.dataset.src)return;try{v.pause()}catch(e){}v.removeAttribute('src');v.dataset.src='';try{v.load()}catch(e){}}
const painters=new Map();
class Painter{ // the film currently on screen (or fading out)
 constructor(key,v){this.key=key;this.v=v;this.state='wait';this.since=now();this.t0=0;this.done=false;painters.set(v,this)}
 start(endState){const v=this.v;
  if(endState){this.state='end';this.done=true;v.poster=vurl(this.key,'-last.jpg');try{v.pause()}catch(e){}
   const seek=()=>{try{v.currentTime=Math.max(0,(v.duration||2.2)-.05)}catch(e){}};if(v.readyState>=1)seek();else v.addEventListener('loadedmetadata',seek,{once:true});return}
  v.poster=vurl(this.key,'-first.jpg');try{if(v.currentTime>0.01)v.currentTime=0}catch(e){}
  this.play();
  const armGuard=()=>{const d=v.duration;const ms=(Number.isFinite(d)&&d>0?Math.min(d*1000+3000,20000):20000);clearTimeout(this.guard);this.guard=setTimeout(()=>{if(this.state==='wait'&&painters.get(v)===this&&front===this)this.finish(true)},ms)};
  armGuard();
  if(!(Number.isFinite(v.duration)&&v.duration>0))v.addEventListener('loadedmetadata',()=>{if(!this.done&&this.state==='wait'&&painters.get(v)===this)armGuard()},{once:true})} // never stuck: if it cannot play, show the last frame after the film's own length
 play(){const v=this.v;v.preload='auto';if(v.playbackRate!==1)v.playbackRate=1;const pr=v.play();if(pr&&pr.catch)pr.catch(()=>{pendingPlay=this})}   // e.g. iOS Low Power Mode blocks autoplay until a tap
 finish(failed){if(this.done)return;this.done=true;this.state='end';clearTimeout(this.guard);if(failed)this.v.poster=vurl(this.key,'-last.jpg');onFilmEnd(this)}
 stop(){clearTimeout(this.guard);this.done=true;const v=this.v;if(OWN.has(this.key)){ownAudio.leave(v);return}setTimeout(()=>{if(front.v!==v)try{v.pause()}catch(e){}},800)}
}
let pendingPlay=null;
['touchend','pointerup','keydown','click'].forEach(t=>addEventListener(t,()=>{const P=pendingPlay;pendingPlay=null;if(P&&P===front&&P.state==='wait')P.play()},{passive:true,capture:true}));
let front={state:'end',key:null,v:null,stop(){}};
function placeCanvas(cv,cls,snap){cv.classList.toggle('snap',!!snap);cv.classList.remove('off-l','off-r','show');if(cls)cv.classList.add(cls);if(snap){void cv.offsetWidth;cv.classList.remove('snap')}}
function layout(){W=innerWidth;H=innerHeight;const port=W/H<.85;B.classList.toggle('film-port',port);let s,ox,oy;
 if(port){s=W/VW;ox=0;oy=(H-VH*s)*.42}else{s=Math.max(W/VW,H/VH);ox=(W-VW*s)/2;oy=(H-VH*s)/2}
 const el=$('#introBrand');el.style.transform='translate('+(ox+.5*VW*s).toFixed(1)+'px,'+(oy+.47*VH*s).toFixed(1)+'px) translate(-50%,-50%)'}
let filmKey=null;
function filmTo(key,dir,instant,endState){ // synchronous, so play() runs inside the swipe/tap gesture
 if(key===filmKey)return;filmKey=key;
 const v=vid(key),out=front,inc=new Painter(key,v);
 blurEl.style.backgroundImage='url("'+vurl(key,'-first.jpg')+'")';
 inc.start(endState);v.removeAttribute('aria-hidden');if(out.v&&out.v!==v)out.v.setAttribute('aria-hidden','true');
 if(instant||reduce){placeCanvas(v,'show',true);if(out.v&&out.v!==v)placeCanvas(out.v,null,true)}
 else{placeCanvas(v,dir>0?'off-r':'off-l',true);requestAnimationFrame(()=>{v.classList.remove('off-r','off-l');v.classList.add('show')});if(out.v&&out.v!==v){out.v.classList.remove('show');out.v.classList.add(dir>0?'off-l':'off-r')}}
 v.style.zIndex=2;if(out.v&&out.v!==v)out.v.style.zIndex=1;
 if(out!==inc&&out.v!==v)out.stop();
 front=inc;B.classList.toggle('film-done',!!endState);
 if(OWN.has(key))ownAudio.sync(v);
}
function onFilmEnd(p){if(p!==front)return;B.classList.add('film-done');
 if(BOOK[p.key]&&NODES[cur]&&NODES[cur].key===p.key&&!noAuto){const at=cur;setTimeout(()=>{if(cur===at&&!noAuto)openBooking(p.key)},450)}}

/* ---------- scenes ---------- */
function swapScene(oldEl,newEl,from,instant){
 const opp={r:'l',l:'r',b:'t',t:'b'}[from];
 if(oldEl&&oldEl!==newEl){oldEl.classList.toggle('snap',!!instant);oldEl.classList.remove('on','off-l','off-r','off-t','off-b');if(!reduce)oldEl.classList.add('off-'+opp);oldEl._left=now();oldEl.setAttribute('aria-hidden','true');oldEl.inert=true}
 if(newEl){const fresh=!newEl._left||now()-newEl._left>1000||instant;newEl.inert=false;newEl.removeAttribute('aria-hidden');
  if(fresh){newEl.classList.add('snap');newEl.classList.remove('off-l','off-r','off-t','off-b','on');if(!reduce&&!instant)newEl.classList.add('off-'+from);void newEl.offsetWidth;newEl.classList.remove('snap')}
  newEl.classList.remove('off-l','off-r','off-t','off-b');newEl.classList.add('on');newEl._left=0}
 if(instant)requestAnimationFrame(()=>oldEl&&oldEl.classList.remove('snap'))}
$$('.scene').forEach(s=>{s.setAttribute('aria-hidden','true');s.inert=true});

/* ---------- HUD ---------- */
function label(n){return n.key==='intro'?'Opening':n.key==='options'?'Options':NAME[n.key]+(n.part==='content'?' details':'')}
function arrowsFor(){const p=NODES[cur-1],q=NODES[cur+1],pb=$('#prevBtn'),nb=$('#nextBtn');
 pb.setAttribute('aria-disabled',String(!p));nb.setAttribute('aria-disabled',String(!q));
 if(p){pb.href='#'+(p.key==='intro'?'intro':p.key);pb.setAttribute('aria-label','Previous: '+label(p))}
 if(q){nb.href='#'+q.key;nb.setAttribute('aria-label','Next: '+label(q))}
 const bk=NODES[cur].key;if(BOOK[bk]){nb.setAttribute('aria-disabled','false');nb.href=BOOK[bk];nb.setAttribute('aria-label','Next: book '+NAME[bk].toLowerCase())}}
function hud(n){const inSvc=ORDER.includes(n.key);B.classList.toggle('in-svc',inSvc);B.classList.toggle('intro',n.key==='intro');B.classList.toggle('part-film',inSvc&&n.part==='film');B.classList.toggle('part-content',inSvc&&n.part==='content');
 ORDER.forEach(k=>B.classList.toggle('svc-'+k,n.key===k));$('#bar').classList.toggle('solid',n.key!=='intro');
 if(n.key!==noAutoKey)noAuto=false;
 $('#hintTxt').textContent=n.key==='flights'?'Book flights now':n.key==='courier'?'Book a courier now':n.key==='intro'?(matchMedia('(pointer:coarse)').matches?'Swipe up':'Scroll'):(matchMedia('(pointer:coarse)').matches?'Swipe up for details':'Scroll for details');
 arrowsFor();
 if(!inSvc){document.title=BASE_TITLE;return}
 $('#flEyebrow').textContent='';$('#flTitle').textContent=NAME[n.key];
$$('#menu a').forEach(a=>a.dataset.nav===n.key?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));
 document.title=NAME[n.key]+' | Sarvadhara Travels';
 const tip=$('#svPilotTip');
 if(tip){
  const T={
   hotels:'For a hotel, fill in the city, check-in, nights and guests. No payment on this page. The desk replies on WhatsApp or by phone.',
   holidays:'Tell us the destination, the start date and how many travellers. The desk shapes the trip and replies on WhatsApp.',
   'car-rentals':'Share the pickup, the drop, the date and the car type. The desk confirms the car on WhatsApp.',
   visa:'Tell us the country and how many applicants. We assist with the papers. We are not a government office.',
   courier:'Courier prices and pickup are on the courier page. Or send the pickup city on WhatsApp.',
   'export-import':'Share the product, the destination country and the quantity. SarvadharaSai Enterprises handles the trade desk.',
   brand:'Call or WhatsApp +91 99402 99543. The desk is open 24×7. For a grievance, ask for Mr Deepak.',
   flights:'Open the flight page. The take-off mark is From and the landing mark is To. More fares shows bags, fees and whether a meal is included.'
  };
  tip.textContent=T[n.key]||'Tell the desk what you need. WhatsApp or call +91 99402 99543. The desk is open 24×7.';
 }}
const BASE_TITLE=document.title;

/* ---------- navigation ---------- */
let cur=-1;
function preload(i){const keys=new Set([filmOf(NODES[i])]);const nxt=NODES[i+1];if(nxt)keys.add(filmOf(nxt));
 setTimeout(()=>{if(cur!==i)return;keys.forEach(key=>{const v=vid(key);v.preload=key===filmKey?'auto':'metadata'});
  for(const key of Object.keys(vids)){if(!keys.has(key)&&key!==filmKey)freeVid(key)}},80)}
function show(i,opt={}){
 i=clamp(i,0,NODES.length-1);if(i===cur&&!opt.force)return;
 const p=cur>=0?NODES[cur]:null,n=NODES[i],fwd=i>=cur;cur=i;
 const same=p&&filmOf(p)===filmOf(n)&&p.key!=='intro'&&n.key!=='intro'?true:p&&p.key===n.key;
 const from=opt.from||(same||(p&&p.key==='intro'&&n.key==='options')||(p&&p.key==='options'&&n.key==='intro')?(fwd?'b':'t'):(fwd?'r':'l'));
 const oldS=p?sceneOf(p):null,newS=sceneOf(n);
 if(newS&&newS.classList.contains('scroller')&&oldS!==newS){const st=()=>{newS.scrollTop=(!fwd&&p&&p.key!==n.key&&n.part==='content')?newS.scrollHeight:0};st();requestAnimationFrame(st)} // again once visible
 swapScene(oldS,newS,from,opt.instant);
 const fk=filmOf(n);if(fk!==filmKey)filmTo(fk,fwd?1:-1,opt.instant||!p,opt.endState||(p&&!fwd&&opt.oneStep));
 hud(n);reveal(newS);
 if(!opt.fromHash){const h=n.key==='intro'?'':n.key;const curH=location.hash.replace(/^#/,'');if(curH!==h&&!(h===''&&curH==='intro')){history.pushState(null,'',h?'#'+h:location.pathname+location.search)}}
 if(newS&&newS.classList.contains('scroller'))newS.focus({preventScroll:true});
 preload(i);sound.level(n);
 lockUntil=now()+520}
let noAuto=false,noAutoKey=null,fromBooking=false;try{const bk=sessionStorage.getItem('svFlightsBack');if(bk){sessionStorage.removeItem('svFlightsBack');noAuto=true;noAutoKey=BOOK[bk]?bk:'flights';fromBooking=/(flights|courier)\.html/.test(document.referrer)}}catch(e){}
addEventListener('pageshow',e=>{if(e.persisted){noAuto=true;noAutoKey=NODES[cur]&&NODES[cur].key;B.classList.add('film-done')}});
function openBooking(k){try{sessionStorage.setItem('svFlightsBack',k)}catch(e){}location.href=BOOK[k]}  // same tab, like Flights
function step(d){const n=NODES[cur];if(n&&BOOK[n.key]&&d>0){openBooking(n.key);return}show(cur+d,{oneStep:true})}
function side(d){const n=NODES[cur];if(!ORDER.includes(n.key))return d>0&&n.key==='options'?show(nodeIndex('flights','film')):undefined;const o=ORDER.indexOf(n.key)+d;if(o<0)return show(nodeIndex('options'),{from:'l'});if(o>=ORDER.length)return show(nodeIndex('options'),{from:'r'});show(nodeIndex(ORDER[o],'film'),{from:d>0?'r':'l'})}
function parse(){let h=decodeURIComponent(location.hash.replace(/^#\/?/,'')).toLowerCase();h=ALIAS[h]||h;if(h==='options')return nodeIndex('options');if(ORDER.includes(h))return nodeIndex(h,'film');return 0}
function route(){closeMenu();const i=parse();
 const n=NODES[i];const c=NODES[cur];show(i,{fromHash:true,force:c&&c.key===n.key&&c.part!=='film',from:c&&ORDER.includes(c.key)&&ORDER.includes(n.key)?(ORDER.indexOf(n.key)>=ORDER.indexOf(c.key)?'r':'l'):undefined})}
addEventListener('hashchange',route);addEventListener('popstate',route);
document.addEventListener('click',e=>{if(e.defaultPrevented)return;const a=e.target.closest('a[href^="#"]');if(!a)return;const h=a.getAttribute('href');
 if(h==='#intro'||h==='#'){e.preventDefault();show(0);return}
 if(h==='#main'){return}
 if(h==='#'+location.hash.replace(/^#/,'')){e.preventDefault();closeMenu();const i=parse();show(i,{force:true})}});
$('#hint').addEventListener('click',()=>step(1));
$('#prevBtn').addEventListener('click',e=>{e.preventDefault();e.stopPropagation();step(-1)});$('#nextBtn').addEventListener('click',e=>{e.preventDefault();e.stopPropagation();step(1)});$('#hint').setAttribute('role','button');$('#hint').tabIndex=0;$('#hint').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();step(1)}});

/* ---------- gestures: exactly one section per gesture ---------- */
let lockUntil=0;
const activeScroller=()=>{const s=sceneOf(NODES[cur]);return s&&s.classList.contains('scroller')?s:null};
const atTop=s=>s.scrollTop<=2,atBottom=s=>s.scrollTop+s.clientHeight>=s.scrollHeight-2;
const ignore=t=>t&&t.closest&&t.closest('.sx-panel,.sx-orb,#menu,.sv-pilot,input,textarea,select,[contenteditable]');
let wLast=0,wAcc=0,wPeak=0,wEdge=false,wLock=0,wFired=0,wDir=0;
addEventListener('wheel',e=>{
 if(ignore(e.target)||e.ctrlKey)return;
 const t=now();let dy=e.deltaY;if(e.deltaMode===1)dy*=16;else if(e.deltaMode===2)dy*=H;
 if(Math.abs(e.deltaX)>Math.abs(dy)*1.5)return;
 const gap=t-wLast;wLast=t;const sc=activeScroller();
 if(gap>200){wAcc=0;wPeak=0;wEdge=!sc||(dy>0?atBottom(sc):atTop(sc))}
 if(t<wLock){ // same gesture or its inertia tail: swallow it, unless a clearly new, stronger flick starts
  if((t-wFired>160&&Math.abs(dy)>Math.max(40,wPeak*1.8))||(t-wFired>110&&Math.sign(dy)===-wDir&&Math.abs(dy)>=20)){ // inertia never reverses: a reversed flick is a new gesture
  wLock=0;wAcc=0;wEdge=!sc||(dy>0?atBottom(sc):atTop(sc))}else{wPeak=Math.max(wPeak*.92,Math.abs(dy));wLock=t+200;e.preventDefault();return}}
 if(sc&&!wEdge)return; // let the content scroll natively
 e.preventDefault();wAcc+=dy;wPeak=Math.max(wPeak,Math.abs(dy));
 if(Math.abs(wAcc)>=(sc?50:18)){const d=wAcc>0?1:-1;wAcc=0;wFired=t;wDir=d;wLock=t+200;step(d)}
},{passive:false});
let ts=null;
const tIgnore=t=>t&&t.closest&&(t.closest('.sx-panel,.sx-orb,#menu,.sv-pilot,select,[contenteditable]')||(t.closest('input,textarea')&&t.closest('input,textarea')===document.activeElement)); // a field being typed in is never hijacked
addEventListener('touchstart',e=>{if(e.touches.length!==1||tIgnore(e.target)){ts=null;return}const sc=activeScroller();const p=e.touches[0];ts={x:p.clientX,y:p.clientY,t:now(),sc,top:sc?atTop(sc):true,bot:sc?atBottom(sc):true}},{passive:true});
addEventListener('touchmove',e=>{if(ts&&!ts.sc&&e.cancelable)e.preventDefault()},{passive:false});
addEventListener('touchend',e=>{if(!ts)return;const p=e.changedTouches[0],dx=ts.x-p.clientX,dy=ts.y-p.clientY,s=ts;ts=null;const ax=Math.abs(dx),ay=Math.abs(dy);
 if(!s.sc){if(ay>34&&ay>ax*1.1)step(dy>0?1:-1);else if(ax>40&&ax>ay*1.1)step(dx>0?1:-1);return}
 if(ay>56&&ay>ax*1.2){if(dy>0&&s.bot&&atBottom(s.sc))step(1);else if(dy<0&&s.top&&atTop(s.sc))step(-1)}else if(ax>70&&ax>ay*1.6)step(dx>0?1:-1)},{passive:true});
addEventListener('keydown',e=>{if(e.key==='Escape')closeMenu();if(ignore(e.target)||e.altKey||e.metaKey||e.ctrlKey)return;if(e.key===' '&&e.target.closest&&e.target.closest('a,button'))return;const sc=activeScroller();
 const down=['ArrowDown','PageDown'].includes(e.key)||(e.key===' '&&!e.shiftKey),up=['ArrowUp','PageUp'].includes(e.key)||(e.key===' '&&e.shiftKey);
 if(down&&(!sc||atBottom(sc))){e.preventDefault();step(1)}else if(up&&(!sc||atTop(sc))){e.preventDefault();step(-1)}
 else if(e.key==='ArrowRight'){e.preventDefault();step(1)}else if(e.key==='ArrowLeft'){e.preventDefault();step(-1)}
 else if(e.key==='Home'&&!sc){show(0)}});

/* ---------- menu ---------- */
const menu=$('#menu'),mb=$('#menuBtn');
function closeMenu(){menu.classList.remove('open');mb.setAttribute('aria-expanded','false')}
mb.addEventListener('click',e=>{e.stopPropagation();const o=!menu.classList.contains('open');menu.classList.toggle('open',o);mb.setAttribute('aria-expanded',o)});
document.addEventListener('click',e=>{if(!e.target.closest('#menu,#menuBtn'))closeMenu()});
menu.addEventListener('click',e=>{if(e.target.closest('a'))closeMenu()});

/* ---------- reveal ---------- */
function reveal(s){if(!s)return;const els=$$('.rv',s);if(reduce){els.forEach(e=>e.classList.add('in'));return}
 els.forEach(e=>e.classList.remove('in'));els.forEach((e,i)=>setTimeout(()=>{if(s.classList.contains('on'))e.classList.add('in')},140+i*70))}

/* ---------- footer inside every scrolling section ---------- */
const foot=$('#foot');if(foot){$$('.svc.scroller').forEach(s=>{const c=foot.cloneNode(true);c.removeAttribute('id');$$('[id]',c).forEach(x=>x.removeAttribute('id'));s.append(c)})}

/* ---------- sound: each section plays its own music; exactly one at a time ---------- */
const sound=(()=>{const btn=$('#snd'),txt=$('span',btn);let pref=localStorage.getItem('sv-sound')!=='off',gesture=false,ac=null,master=null,playing=false,want=null,gen=0;
 const VOL=.42,XF=.7;                       // one steady level; ~0.7 s crossfade
 const bufs=new Map(),live=[];             // live: [{key,src,g}] — at most the current one plus one fading out
 const keyOf=n=>!n?'intro':n.key==='options'?'intro':n.key;
 function ui(){const on=playing&&pref;btn.classList.toggle('off',!on&&!(pref&&!gesture));btn.classList.toggle('wait',pref&&!gesture);btn.setAttribute('aria-pressed',String(on));txt.textContent=on?'Sound on':(pref&&!gesture)?'Tap for sound':'Sound off';btn.setAttribute('aria-label',on?'Sound on — tap to mute':'Sound off — tap to play music')}
 function ctx(){if(!ac){const C=window.AudioContext||window.webkitAudioContext;if(!C)return null;ac=new C();master=ac.createGain();master.gain.value=0;master.connect(ac.destination)}return ac}
 function ramp(g,v,sec){const t=ac.currentTime;g.gain.cancelScheduledValues(t);g.gain.setValueAtTime(g.gain.value,t);g.gain.linearRampToValueAtTime(v,t+sec)}
 function buf(k){if(!bufs.has(k))bufs.set(k,fetch(BASE+'audio/'+k+'.m4a').then(r=>{if(!r.ok)throw 0;return r.arrayBuffer()}).then(a=>new Promise((res,rej)=>ac.decodeAudioData(a,res,rej))).catch(()=>{bufs.delete(k);return null}));
  if(bufs.size>4){for(const kk of bufs.keys()){if(kk!==k&&!live.some(l=>l.key===kk)){bufs.delete(kk);break}}}return bufs.get(k)}
 function kill(l,sec){ramp(l.g,0,sec);const s=l.src;setTimeout(()=>{try{s.stop()}catch(e){}s.disconnect();l.g.disconnect()},sec*1000+60);const i=live.indexOf(l);if(i>=0)live.splice(i,1)}
 async function go(k){want=k;ownAudio.section(NODES[cur]?NODES[cur].key:k);if(OWN.has(k)){ // the film's own soundtrack, never a second track on top
   gen++;live.filter(l=>!l.out).forEach(l=>{l.out=true;ramp(l.g,0,.4);const s=l.src;setTimeout(()=>{if(live.includes(l))kill(l,.05)},440)});return}
  if(!playing||!ctx())return;const my=++gen;
  const top=live[live.length-1];if(top&&top.key===k&&!top.out)return;
  const b=await buf(k);if(my!==gen||!playing||!b)return;       // a newer switch happened: drop this one
  // anything already fading out is stopped quickly; the current one fades out; the new one fades in
  live.filter(l=>l.out).forEach(l=>kill(l,.08));
  live.filter(l=>!l.out).forEach(l=>{l.out=true;ramp(l.g,0,XF);const s=l.src;setTimeout(()=>{if(live.includes(l))kill(l,.05)},XF*1000+40)});
  const g=ac.createGain();g.gain.value=0;g.connect(master);const src=ac.createBufferSource();src.buffer=b;src.loop=true;src.connect(g);src.start();
  const l={key:k,src,g,out:false};live.push(l);ramp(g,1,XF);
  const n=NODES[cur+1];if(n){const nk=keyOf(n);if(nk!==k)buf(nk)}}   // warm the next section's music
 async function on(){ownAudio.setSound(true);if(!ctx())return;playing=true;ui();try{await ac.resume()}catch(e){}ramp(master,VOL,1.5);go(want||keyOf(NODES[cur]));quietOthers()}
 function off(){ownAudio.setSound(false);playing=false;gen++;if(ac){ramp(master,0,.3);setTimeout(()=>{if(!playing)live.slice().forEach(l=>kill(l,.02))},340)}ui()}
 function quietOthers(){$$('audio,video').forEach(m=>{if(!m.muted&&!ownAudio.isOwn(m)){try{m.muted=true;m.pause()}catch(e){}}})}
 document.addEventListener('play',e=>{const m=e.target;if(m&&/AUDIO|VIDEO/.test(m.tagName||'')&&!m.muted&&!ownAudio.isOwn(m))m.muted=true},true);
 document.addEventListener('volumechange',e=>{const m=e.target;if(m&&/AUDIO|VIDEO/.test(m.tagName||'')&&!m.muted&&!m.paused&&!ownAudio.isOwn(m))m.muted=true},true);
 btn.addEventListener('click',e=>{e.stopPropagation();gesture=true;if(playing&&pref){pref=false;localStorage.setItem('sv-sound','off');off()}else{pref=true;localStorage.setItem('sv-sound','on');on()}});
 const unlock=e=>{if(gesture||(e.target.closest&&e.target.closest('#snd')))return;gesture=true;if(pref)on();ui()};
 ['pointerup','touchend','keydown'].forEach(t=>addEventListener(t,unlock,{passive:true}));
 document.addEventListener('visibilitychange',()=>{if(!ac)return;if(document.hidden){ramp(master,0,.3);setTimeout(()=>{if(document.hidden&&ac.state==='running')ac.suspend()},400)}else if(playing&&pref){ac.resume().then(()=>ramp(master,VOL,1.2))}});
 ui();
 return{level(n){go(keyOf(n))},debug:()=>({live:live.length,keys:live.map(l=>l.key+(l.out?'(out)':'')),playing})}})();

/* ---------- loader + layout ---------- */
const loader=$('#loader');
setInterval(()=>{const w=front.state==='wait'&&now()-front.since>700;loader.classList.toggle('wait',w);if(w)$('#loadTxt').textContent='Loading film'},250);
layout();addEventListener('resize',()=>{const was=front.v&&front.v.dataset.tier;layout();if(was!==undefined&&was!==tier()){const k=filmKey;filmKey=null;filmTo(k,1,true,true)}},{passive:true});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&front.v&&front.state==='play')front.v.play().catch(()=>{})});
loader.classList.remove('done');
window.__sv={snd:()=>sound.debug(),node:()=>NODES[cur],idx:()=>cur,film:()=>front.key,state:()=>front.state,films:()=>Object.keys(vids).filter(k=>vids[k].dataset.src),vel:()=>front.v,video:()=>front.v?{t:front.v.currentTime,paused:front.v.paused,rs:front.v.readyState}:null};
if(fromBooking&&!location.hash){history.replaceState(null,'','#options');show(nodeIndex('options'),{fromHash:true,instant:true})}else show(parse(),{fromHash:true,instant:true});  // coming back from the booking page lands on Options
function sarathiKeepClear(host, opt) {
 if (!host) return;
 const btn = opt.button || host;
 const panel = opt.panel || null;
 let raf = 0, px = window.innerWidth - 48, py = window.innerHeight - 48;
 const blocks = "input,textarea,select,button,a,label,.fcard,.fm-col,.frs,.card,.pax-card";
 function armed() { return host.classList.contains("is-follow"); }
 function arm() {
  if (armed()) return true;
  if (getComputedStyle(host).display === "none") return false;
  const r = host.getBoundingClientRect();
  if (r.width < 2) return false;
  host.style.left = r.left + "px";
  host.style.top = r.top + "px";
  host.classList.add("is-follow");
  return true;
 }
 function hitsDetail(x, y) {
  const list = document.elementsFromPoint ? document.elementsFromPoint(x, y) : [document.elementFromPoint(x, y)];
  for (let i = 0; i < list.length; i++) {
   const el = list[i];
   if (!el || el === host || host.contains(el)) continue;
   return !!el.closest(blocks);
  }
  return false;
 }
 function place(x, y) {
  if (!armed()) {
   if (!arm()) return;
   requestAnimationFrame(() => place(x, y));
   return;
  }
  const vw = window.innerWidth, vh = window.innerHeight;
  const pad = 10;
  const topMin = opt.top || pad;
  const botMin = opt.floor ? opt.floor() : pad;
  const br = btn.getBoundingClientRect();
  const hr = host.getBoundingClientRect();
  const bw = br.width || 48, bh = br.height || 48;
  const ox = br.left - hr.left, oy = br.top - hr.top;
  const minL = pad - ox, minT = topMin - oy;
  const maxL = vw - pad - bw - ox, maxT = vh - botMin - bh - oy;
  const loL = Math.min(minL, maxL), hiL = Math.max(minL, maxL);
  const loT = Math.min(minT, maxT), hiT = Math.max(minT, maxT);
  const open = opt.open && opt.open();
  let cover = false;
  if (open && panel) {
   const p = panel.getBoundingClientRect();
   if (p.width > 2) cover = x >= p.left - 16 && x <= p.right + 16 && y >= p.top - 16 && y <= p.bottom + 16;
  }
  const corners = [[loL, loT], [hiL, loT], [loL, hiT], [hiL, hiT]];
  const farthest = () => {
   let best = corners[0], score = -1;
   for (let i = 0; i < corners.length; i++) {
    const c = corners[i];
    const dx = c[0] + ox + bw / 2 - x, dy = c[1] + oy + bh / 2 - y;
    const d = dx * dx + dy * dy;
    if (d > score && !hitsDetail(c[0] + ox + bw / 2, c[1] + oy + bh / 2)) { score = d; best = c; }
   }
   if (score < 0) {
    score = -1;
    for (let i = 0; i < corners.length; i++) {
     const c = corners[i];
     const dx = c[0] + ox + bw / 2 - x, dy = c[1] + oy + bh / 2 - y;
     const d = dx * dx + dy * dy;
     if (d > score) { score = d; best = c; }
    }
   }
   return best;
  };
  let left = (vw - x) - bw / 2 - ox;
  let top = (vh - y) - bh / 2 - oy;
  const cx = left + ox + bw / 2, cy = top + oy + bh / 2;
  const near = Math.hypot(cx - x, cy - y) < 160 || hitsDetail(cx, cy);
  if (open) {
   if (!cover) return;
   const spot = farthest();
   left = spot[0];
   top = spot[1];
  } else if (!near) {
   left = Math.max(loL, Math.min(hiL, left));
   top = Math.max(loT, Math.min(hiT, top));
  } else {
   const spot = farthest();
   left = spot[0];
   top = spot[1];
   const onX = Math.abs(spot[0] - loL) < 2 || Math.abs(spot[0] - hiL) < 2;
   const slideY = Math.max(loT, Math.min(hiT, (vh - y) - bh / 2 - oy));
   const slideX = Math.max(loL, Math.min(hiL, (vw - x) - bw / 2 - ox));
   if (onX && !hitsDetail(left + ox + bw / 2, slideY + oy + bh / 2)) top = slideY;
   else if (!onX && !hitsDetail(slideX + ox + bw / 2, top + oy + bh / 2)) left = slideX;
  }
  host.style.left = Math.round(left) + "px";
  host.style.top = Math.round(top) + "px";
  const midX = left + ox + bw / 2, midY = top + oy + bh / 2;
  host.classList.toggle("edge-left", midX < vw / 2);
  host.classList.toggle("edge-top", midY < vh / 2);
 }
 function queue(x, y) {
  px = x; py = y;
  if (raf) return;
  raf = requestAnimationFrame(() => { raf = 0; place(px, py); });
 }
 window.addEventListener("pointermove", (e) => {
  if (e.pointerType === "touch") return;
  if (host.contains(e.target)) return;
  queue(e.clientX, e.clientY);
 }, { passive: true });
 document.addEventListener("pointerdown", (e) => {
  if (e.pointerType !== "touch" || host.contains(e.target)) return;
  const b = host.getBoundingClientRect();
  if (b.width < 2) return;
  if (Math.hypot(e.clientX - (b.left + b.width / 2), e.clientY - (b.top + b.height / 2)) < 150) queue(e.clientX, e.clientY);
 }, { passive: true });
 if (btn) btn.addEventListener("click", (e) => queue(e.clientX, e.clientY));
 window.addEventListener("resize", () => queue(px, py));
}
(function(){
 const root=$('#svPilot'),btn=$('#svPilotBtn'),card=$('#svPilotCard'),tuck=$('#svPilotTuck');
 if(!root||!btn||!card)return;
 const setMin=on=>{root.classList.toggle('is-min',on);if(on){card.hidden=true;btn.setAttribute('aria-expanded','false')}try{sessionStorage.setItem('sv_pilot_min',on?'1':'0')}catch(e){}};
 try{if(sessionStorage.getItem('sv_pilot_min')==='0')root.classList.remove('is-min')}catch(e){}
 btn.addEventListener('click',()=>{if(root.classList.contains('is-min')){setMin(false);card.hidden=false;btn.setAttribute('aria-expanded','true');return}const open=card.hidden;card.hidden=!open;btn.setAttribute('aria-expanded',open?'true':'false')});
 if(tuck)tuck.addEventListener('click',e=>{e.stopPropagation();setMin(true)});
 const close=$('#svPilotClose');if(close)close.addEventListener('click',()=>setMin(true));
 sarathiKeepClear(root,{button:btn,panel:card,top:78,floor:()=>92,open:()=>!card.hidden&&!root.classList.contains('is-min')});
})();
})();

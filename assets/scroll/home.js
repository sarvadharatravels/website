/* Sarvadhara Travels — home page v2: snap sections.
   One swipe / wheel gesture / key / tap = one section. Each section's film autoplays on its own (rAF),
   independent of scroll distance. Plain JS, no libraries. */
(()=>{
'use strict';
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches; // calms slide/fade effects only; the films ALWAYS play (many phones turn this on via battery saver / remove animations)
const VER='4'; // bump to bust caches for config + frames
const isSmall=()=>innerWidth<=760;
const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v;
const now=()=>performance.now();
const BASE='assets/scroll/';
const ORDER=['flights','hotels','holidays','car-rentals','visa','courier','export-import','brand'];
const DIR={visa:'passport-visa'};
const NAME={intro:'Sarvadhara Travels',flights:'Flights',hotels:'Hotels',holidays:'Holidays & Tours','car-rentals':'Car Rentals',visa:'Passport & Visa',courier:'Courier','export-import':'Export & Import',brand:'About & contact'};
const ALIAS={'passport-visa':'visa',passport:'visa',export:'export-import','import':'export-import',cars:'car-rentals',car:'car-rentals',contact:'brand',about:'brand',tours:'holidays'};
const B=document.body;
let CFG={sections:{}};
const cfgP=fetch(BASE+'config.json?v='+VER,{cache:'no-cache'}).then(r=>r.json()).then(c=>{CFG=c}).catch(()=>{});

/* ---------- linear section list ---------- */
const NODES=[{key:'intro',part:'film'},{key:'options',part:'panel'}];
const BOOK={flights:'flights.html',courier:'courier.html#book'}; // these services open their live booking page itself, nothing else
ORDER.forEach(k=>{NODES.push({key:k,part:'film'});if(!BOOK[k])NODES.push({key:k,part:'content'})});
const nodeIndex=(key,part)=>NODES.findIndex(n=>n.key===key&&(!part||n.part===part));
const filmOf=n=>n.key==='options'?'intro':n.key;
const sceneOf=n=>n.key==='intro'?$('#intro'):n.key==='options'?$('#options'):n.part==='content'?$('#svc-'+n.key):null;

/* ---------- frames: fetch blobs, decode a window, free the rest ---------- */
let decoding=0;const decodeQ=[];
function pumpDecode(){while(decoding<4&&decodeQ.length){const [f,i]=decodeQ.shift();if(f.dead||f.bmp.has(i)||!f.blobs[i]){f.pend.delete(i);continue}decoding++;
 createImageBitmap(f.blobs[i]).then(b=>{if(f.dead){b.close();return}f.bmp.set(i,b);f.fw=b.width;f.fh=b.height}).catch(()=>{}).finally(()=>{f.pend.delete(i);decoding--;pumpDecode()})}}
class Film{
 constructor(key){this.key=key;this.dir=DIR[key]||key;this.small=isSmall();const c=(CFG.sections||{})[this.dir]||{frames:100,mobile:50};
  this.files=this.small?c.mobile:c.frames;this.step=this.small?1:2;           // desktop plays every 2nd frame: half the bytes and decodes, same 2 s
  this.n=Math.max(2,Math.ceil(this.files/this.step));this.path=BASE+this.dir+'/'+(this.small?'m':'frames')+'/';
  this.blobs=new Array(this.n);this.bmp=new Map();this.pend=new Set();this.have=0;this.active=0;this.q=[];this.dead=false;this.prio=0;this.fw=1140;this.fh=627}
 file(k){return Math.min(this.files-1,k===this.n-1?this.files-1:k*this.step)}
 url(k){return this.path+'f'+String(this.file(k)+1).padStart(3,'0')+'.webp?v='+VER}
 poster(){return this.url(0)}
 load(prio){ // prio 2 = playing now, 1 = neighbour
  if(this.dead)return;if(prio<=this.prio&&this.q.length+this.active+this.have>0)return;this.prio=prio;
  const q=[0,this.n-1];for(let k=1;k<this.n-1;k++)q.push(k);this.q=q.filter(k=>!this.blobs[k]);this.pump()}
 pump(){const lim=this.prio>=2?6:2;while(!this.dead&&this.active<lim&&this.q.length){const k=this.q.shift();if(this.blobs[k])continue;this.active++;
  fetch(this.url(k)).then(r=>{if(!r.ok)throw 0;return r.blob()}).then(b=>{if(this.dead)return;this.blobs[k]=b;this.have++;if(k<6||k===this.n-1)this.want(k)}).catch(()=>{}).finally(()=>{this.active--;this.pump()})}}
 want(k){if(this.dead||k<0||k>=this.n||this.bmp.has(k)||this.pend.has(k)||!this.blobs[k])return;this.pend.add(k);decodeQ.push([this,k]);pumpDecode()}
 window(k,ahead){for(let i=k;i<=Math.min(this.n-1,k+ahead);i++)this.want(i);this.want(this.n-1)}
 trim(keep){for(const [i,b] of this.bmp){if(!keep(i)){b.close();this.bmp.delete(i)}}}
 nearest(k){if(this.bmp.has(k))return this.bmp.get(k);for(let d=1;d<this.n;d++){const a=this.bmp.get(k-d);if(a)return a;}return this.bmp.get(this.n-1)&&k>=this.n-1?this.bmp.get(this.n-1):null}
 ready(k){return this.bmp.has(k)}
 free(){this.dead=true;this.q=[];for(const b of this.bmp.values())b.close();this.bmp.clear();this.blobs=[]}
}
const films={};
async function film(key,prio){await cfgP;let f=films[key];if(f&&f.small!==isSmall()){f.free();delete films[key];f=null}if(!f)f=films[key]=new Film(key);f.load(prio);return f}

/* ---------- two canvases, crossfaded on the GPU ---------- */
let W=innerWidth,H=innerHeight,DPR=1;
const tiny=document.createElement('canvas');tiny.width=10;tiny.height=22;const tctx=tiny.getContext('2d');
class Painter{
 constructor(cv){this.cv=cv;this.ctx=cv.getContext('2d');this.f=null;this.key=null;this.state='idle';this.k=-1;this.drawnB=null;this.t0=0;this.since=0}
 size(){this.cv.width=Math.round(W*DPR);this.cv.height=Math.round(H*DPR);this.drawnB=null}
 set(f,instantEnd){this.f=f;this.key=f.key;this.k=-1;this.drawnB=null;this.state=instantEnd?'end':'wait';this.since=now();
  this.cv.style.backgroundImage='url("'+f.poster()+'")';const port=W/H<.85;this.cv.style.backgroundSize=port?'100% auto':'cover';this.cv.style.backgroundPosition=port?'center 42%':'center';
  const c=this.ctx;c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,this.cv.width,this.cv.height)}
 layout(b){const port=W/H<.85;let s,ox,oy;if(port){s=W/b.width;ox=0;oy=(H-b.height*s)*.42}else{s=Math.max(W/b.width,H/b.height);ox=(W-b.width*s)/2;oy=(H-b.height*s)/2}return{s,ox,oy,port}}
 draw(b){if(b===this.drawnB)return;this.drawnB=b;const L=this.layout(b),c=this.ctx;c.setTransform(DPR,0,0,DPR,0,0);c.imageSmoothingQuality='high';
  if(L.port){const cw=b.height*10/22;tctx.drawImage(b,(b.width-cw)/2,0,cw,b.height,0,0,10,22);c.drawImage(tiny,0,0,W,H);c.fillStyle='rgba(12,7,9,.5)';c.fillRect(0,0,W,H)}
  c.drawImage(b,L.ox,L.oy,b.width*L.s,b.height*L.s);this.L=L}
 tick(t,isFront){const f=this.f;if(!f||f.dead)return;
  if(this.state==='wait'){f.window(0,8);const ok=f.ready(0)&&(f.ready(Math.min(5,f.n-1))||t-this.since>700);
   if(f.ready(0))this.draw(f.bmp.get(0));
   if(ok&&isFront){this.state='play';this.t0=t}else return}
  if(this.state==='play'){const dur=(isSmall()?1700:2100);const p=clamp((t-this.t0)/dur);const e=p<.5?4*p*p*p:1-Math.pow(-2*p+2,3)/2;const k=Math.round(e*(f.n-1));
   f.window(k,14);const b=f.nearest(k);if(b)this.draw(b);this.k=k;
   if(p>=1){if(f.ready(f.n-1)){this.draw(f.bmp.get(f.n-1));this.state='end';f.trim(i=>i===0||i===f.n-1);onFilmEnd(this)}}
   return}
  if(this.state==='end'){f.want(f.n-1);const b=f.bmp.get(f.n-1);if(b)this.draw(b);else{f.want(0);const a=f.bmp.get(0);if(a)this.draw(a)}}}
}
const PA=new Painter($('#filmA')),PB=new Painter($('#filmB'));let front=PA,back=PB;
function size(){W=innerWidth;H=innerHeight;DPR=Math.min(devicePixelRatio||1,1.5);PA.size();PB.size();
 [PA,PB].forEach(p=>{if(p.f){p.drawnB=null;const port=W/H<.85;p.cv.style.backgroundSize=port?'100% auto':'cover';p.cv.style.backgroundPosition=port?'center 42%':'center'}})}
function placeCanvas(cv,cls,snap){cv.classList.toggle('snap',!!snap);cv.classList.remove('off-l','off-r','show');if(cls)cv.classList.add(cls);if(snap){void cv.offsetWidth;cv.classList.remove('snap')}}
let filmKey=null;
async function filmTo(key,dir,instant,endState){
 if(key===filmKey)return;filmKey=key;
 const f=await film(key,2);if(filmKey!==key)return;
 // incoming canvas starts slightly to the side, outgoing drifts the other way: eased transform + crossfade
 const inc=back,out=front;inc.set(f,endState);
 if(instant||reduce){placeCanvas(inc.cv,'show',true);placeCanvas(out.cv,null,true)}
 else{placeCanvas(inc.cv,dir>0?'off-r':'off-l',true);requestAnimationFrame(()=>{inc.cv.classList.remove('off-r','off-l');inc.cv.classList.add('show')});out.cv.classList.remove('show');out.cv.classList.add(dir>0?'off-l':'off-r')}
 inc.cv.setAttribute('aria-hidden','false');out.cv.setAttribute('aria-hidden','true');inc.cv.style.zIndex=2;out.cv.style.zIndex=1;
 front=inc;back=out;B.classList.toggle('film-done',!!endState);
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
 if(!BOOK[n.key])noAuto=false;
 $('#hintTxt').textContent=n.key==='flights'?'Book flights now':n.key==='courier'?'Book a courier now':n.key==='intro'?(matchMedia('(pointer:coarse)').matches?'Swipe up':'Scroll'):(matchMedia('(pointer:coarse)').matches?'Swipe up for details':'Scroll for details');
 arrowsFor();
 if(!inSvc){document.title=BASE_TITLE;return}
 const i=ORDER.indexOf(n.key),prev=ORDER[i-1],next=ORDER[i+1];
 $('#flEyebrow').textContent=String(i+1).padStart(2,'0')+' · '+NAME[n.key];$('#flTitle').textContent=NAME[n.key];
$$('#menu a').forEach(a=>a.dataset.nav===n.key?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));
 document.title=NAME[n.key]+' | Sarvadhara Travels'}
const BASE_TITLE=document.title;

/* ---------- navigation ---------- */
let cur=-1;
function preload(i){const keys=new Set([filmOf(NODES[i])]);[i-1,i+1,i+2].forEach(j=>{if(NODES[j])keys.add(filmOf(NODES[j]))});
 const k=NODES[i].key;if(ORDER.includes(k)){const o=ORDER.indexOf(k);if(ORDER[o-1])keys.add(ORDER[o-1]);if(ORDER[o+1])keys.add(ORDER[o+1])}
 keys.forEach(key=>{if(key!==filmKey)film(key,1)});
 for(const key of Object.keys(films)){if(!keys.has(key)&&key!==filmKey&&key!==(back.f&&back.f.key)){films[key].free();delete films[key]}}}
function show(i,opt={}){
 i=clamp(i,0,NODES.length-1);if(i===cur&&!opt.force)return;
 const p=cur>=0?NODES[cur]:null,n=NODES[i],fwd=i>=cur;cur=i;
 const same=p&&filmOf(p)===filmOf(n)&&p.key!=='intro'&&n.key!=='intro'?true:p&&p.key===n.key;
 const from=opt.from||(same||(p&&p.key==='intro'&&n.key==='options')||(p&&p.key==='options'&&n.key==='intro')?(fwd?'b':'t'):(fwd?'r':'l'));
 const oldS=p?sceneOf(p):null,newS=sceneOf(n);
 if(newS&&newS.classList.contains('scroller')&&oldS!==newS){const st=()=>{newS.scrollTop=(!fwd&&p&&p.key!==n.key&&n.part==='content')?newS.scrollHeight:0};st();requestAnimationFrame(st)} // again once visible
 swapScene(oldS,newS,from,opt.instant);
 const fk=filmOf(n);if(fk!==filmKey)filmTo(fk,fwd?1:-1,opt.instant||!p,opt.endState||(p&&!fwd));
 hud(n);reveal(newS);
 if(!opt.fromHash){const h=n.key==='intro'?'':n.key;const curH=location.hash.replace(/^#/,'');if(curH!==h&&!(h===''&&curH==='intro')){history.pushState(null,'',h?'#'+h:location.pathname+location.search)}}
 if(newS&&newS.classList.contains('scroller'))newS.focus({preventScroll:true});
 preload(i);sound.level(n);
 lockUntil=now()+520}
let noAuto=false,fromBooking=false;try{if(sessionStorage.getItem('svFlightsBack')==='1'){sessionStorage.removeItem('svFlightsBack');noAuto=true;fromBooking=/(flights|courier)\.html/.test(document.referrer)}}catch(e){}
addEventListener('pageshow',e=>{if(e.persisted){noAuto=true;B.classList.add('film-done')}});
function openBooking(k){try{sessionStorage.setItem('svFlightsBack','1')}catch(e){}location.href=BOOK[k]}  // same tab, like Flights
function step(d){const n=NODES[cur];if(n&&BOOK[n.key]&&d>0){openBooking(n.key);return}show(cur+d)}
function side(d){const n=NODES[cur];if(!ORDER.includes(n.key))return d>0&&n.key==='options'?show(nodeIndex('flights','film')):undefined;const o=ORDER.indexOf(n.key)+d;if(o<0)return show(nodeIndex('options'),{from:'l'});if(o>=ORDER.length)return show(nodeIndex('options'),{from:'r'});show(nodeIndex(ORDER[o],'film'),{from:d>0?'r':'l'})}
function parse(){let h=decodeURIComponent(location.hash.replace(/^#\/?/,'')).toLowerCase();h=ALIAS[h]||h;if(h==='options')return nodeIndex('options');if(ORDER.includes(h))return nodeIndex(h,'film');return 0}
function route(){closeMenu();const i=parse();
 const n=NODES[i];const c=NODES[cur];show(i,{fromHash:true,force:c&&c.key===n.key&&c.part!=='film',from:c&&ORDER.includes(c.key)&&ORDER.includes(n.key)?(ORDER.indexOf(n.key)>=ORDER.indexOf(c.key)?'r':'l'):undefined})}
addEventListener('hashchange',route);addEventListener('popstate',route);
document.addEventListener('click',e=>{const a=e.target.closest('a[href^="#"]');if(!a)return;const h=a.getAttribute('href');
 if(h==='#intro'||h==='#'){e.preventDefault();show(0);return}
 if(h==='#main'){return}
 if(h==='#'+location.hash.replace(/^#/,'')){e.preventDefault();closeMenu();const i=parse();show(i,{force:true})}});
$('#hint').addEventListener('click',()=>step(1));
$('#prevBtn').addEventListener('click',e=>{e.preventDefault();step(-1)});$('#nextBtn').addEventListener('click',e=>{e.preventDefault();step(1)});$('#hint').setAttribute('role','button');$('#hint').tabIndex=0;$('#hint').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();step(1)}});

/* ---------- gestures: exactly one section per gesture ---------- */
let lockUntil=0;
const activeScroller=()=>{const s=sceneOf(NODES[cur]);return s&&s.classList.contains('scroller')?s:null};
const atTop=s=>s.scrollTop<=2,atBottom=s=>s.scrollTop+s.clientHeight>=s.scrollHeight-2;
const ignore=t=>t&&t.closest&&t.closest('.sx-panel,.sx-orb,#menu,input,textarea,select,[contenteditable]');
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
const tIgnore=t=>t&&t.closest&&(t.closest('.sx-panel,.sx-orb,#menu,select,[contenteditable]')||(t.closest('input,textarea')&&t.closest('input,textarea')===document.activeElement)); // a field being typed in is never hijacked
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

/* ---------- reveal ---------- */
function reveal(s){if(!s)return;const els=$$('.rv',s);if(reduce){els.forEach(e=>e.classList.add('in'));return}
 els.forEach(e=>e.classList.remove('in'));els.forEach((e,i)=>setTimeout(()=>{if(s.classList.contains('on'))e.classList.add('in')},140+i*70))}

/* ---------- footer inside every scrolling section ---------- */
const foot=$('#foot');if(foot){$$('.svc.scroller').forEach(s=>{const c=foot.cloneNode(true);c.removeAttribute('id');$$('[id]',c).forEach(x=>x.removeAttribute('id'));s.append(c)})}

/* ---------- sound: each section plays its own music; exactly one at a time ---------- */
const sound=(()=>{const btn=$('#snd'),txt=$('span',btn);let pref=localStorage.getItem('sv-sound')==='on',gesture=false,ac=null,master=null,playing=false,want=null,gen=0;
 const VOL=.42,XF=.7;                       // one steady level; ~0.7 s crossfade
 const bufs=new Map(),live=[];             // live: [{key,src,g}] — at most the current one plus one fading out
 const keyOf=n=>!n?'intro':n.key==='options'?'intro':n.key;
 function ui(){const on=playing&&pref;btn.classList.toggle('off',!on&&!(pref&&!gesture));btn.classList.toggle('wait',pref&&!gesture);btn.setAttribute('aria-pressed',String(on));txt.textContent=on?'Sound on':(pref&&!gesture)?'Tap for sound':'Sound off';btn.setAttribute('aria-label',on?'Sound on — tap to mute':'Sound off — tap to play music')}
 function ctx(){if(!ac){const C=window.AudioContext||window.webkitAudioContext;if(!C)return null;ac=new C();master=ac.createGain();master.gain.value=0;master.connect(ac.destination)}return ac}
 function ramp(g,v,sec){const t=ac.currentTime;g.gain.cancelScheduledValues(t);g.gain.setValueAtTime(g.gain.value,t);g.gain.linearRampToValueAtTime(v,t+sec)}
 function buf(k){if(!bufs.has(k))bufs.set(k,fetch(BASE+'audio/'+k+'.m4a').then(r=>{if(!r.ok)throw 0;return r.arrayBuffer()}).then(a=>new Promise((res,rej)=>ac.decodeAudioData(a,res,rej))).catch(()=>{bufs.delete(k);return null}));
  if(bufs.size>4){for(const kk of bufs.keys()){if(kk!==k&&!live.some(l=>l.key===kk)){bufs.delete(kk);break}}}return bufs.get(k)}
 function kill(l,sec){ramp(l.g,0,sec);const s=l.src;setTimeout(()=>{try{s.stop()}catch(e){}s.disconnect();l.g.disconnect()},sec*1000+60);const i=live.indexOf(l);if(i>=0)live.splice(i,1)}
 async function go(k){want=k;if(!playing||!ctx())return;const my=++gen;
  const top=live[live.length-1];if(top&&top.key===k&&!top.out)return;
  const b=await buf(k);if(my!==gen||!playing||!b)return;       // a newer switch happened: drop this one
  // anything already fading out is stopped quickly; the current one fades out; the new one fades in
  live.filter(l=>l.out).forEach(l=>kill(l,.08));
  live.filter(l=>!l.out).forEach(l=>{l.out=true;ramp(l.g,0,XF);const s=l.src;setTimeout(()=>{if(live.includes(l))kill(l,.05)},XF*1000+40)});
  const g=ac.createGain();g.gain.value=0;g.connect(master);const src=ac.createBufferSource();src.buffer=b;src.loop=true;src.connect(g);src.start();
  const l={key:k,src,g,out:false};live.push(l);ramp(g,1,XF);
  const n=NODES[cur+1];if(n){const nk=keyOf(n);if(nk!==k)buf(nk)}}   // warm the next section's music
 async function on(){if(!ctx())return;playing=true;ui();try{await ac.resume()}catch(e){}ramp(master,VOL,1.5);go(want||keyOf(NODES[cur]));quietOthers()}
 function off(){playing=false;gen++;if(ac){ramp(master,0,.3);setTimeout(()=>{if(!playing)live.slice().forEach(l=>kill(l,.02))},340)}ui()}
 function quietOthers(){$$('audio,video').forEach(m=>{if(!m.muted){try{m.muted=true;m.pause()}catch(e){}}})}
 document.addEventListener('play',e=>{const m=e.target;if(m&&/AUDIO|VIDEO/.test(m.tagName||'')&&!m.muted)m.muted=true},true);
 document.addEventListener('volumechange',e=>{const m=e.target;if(m&&/AUDIO|VIDEO/.test(m.tagName||'')&&!m.muted&&!m.paused)m.muted=true},true);
 btn.addEventListener('click',e=>{e.stopPropagation();gesture=true;if(playing&&pref){pref=false;localStorage.setItem('sv-sound','off');off()}else{pref=true;localStorage.setItem('sv-sound','on');on()}});
 const unlock=e=>{if(gesture||(e.target.closest&&e.target.closest('#snd')))return;gesture=true;if(pref)on();ui()};
 ['pointerup','touchend','keydown'].forEach(t=>addEventListener(t,unlock,{passive:true}));
 document.addEventListener('visibilitychange',()=>{if(!ac)return;if(document.hidden){ramp(master,0,.3);setTimeout(()=>{if(document.hidden&&ac.state==='running')ac.suspend()},400)}else if(playing&&pref){ac.resume().then(()=>ramp(master,VOL,1.2))}});
 ui();
 return{level(n){go(keyOf(n))},debug:()=>({live:live.length,keys:live.map(l=>l.key+(l.out?'(out)':'')),playing})}})();

/* ---------- render loop ---------- */
const loader=$('#loader');
function frame(t){front.tick(t,true);if(back.state==='wait'||back.state==='play')back.tick(t,false);
 const w=front.state==='wait'&&t-front.since>450;loader.classList.toggle('wait',w);if(w)$('#loadTxt').textContent='Loading film';
 if(B.classList.contains('intro')&&front.L){const el=$('#introBrand'),L=front.L,b=front.drawnB;if(b){el.style.transform='translate('+(L.ox+.5*b.width*L.s).toFixed(1)+'px,'+(L.oy+.47*b.height*L.s).toFixed(1)+'px) translate(-50%,-50%)'}}
 requestAnimationFrame(frame)}
$('#introBrand').style.left=0;$('#introBrand').style.top=0;
size();addEventListener('resize',()=>{const was=films[filmKey]&&films[filmKey].small;size();if(was!==undefined&&was!==isSmall()){const k=filmKey;filmKey=null;filmTo(k,1,true,true)}},{passive:true});
loader.classList.remove('done');
window.__sv={snd:()=>sound.debug(),node:()=>NODES[cur],idx:()=>cur,film:()=>front.f&&front.f.key,state:()=>front.state,films:()=>Object.keys(films)};
requestAnimationFrame(frame);
if(fromBooking&&!location.hash){history.replaceState(null,'','#options');show(nodeIndex('options'),{fromHash:true,instant:true})}else show(parse(),{fromHash:true,instant:true});  // coming back from the booking page lands on Options
})();

/* Sarvadhara Travels — scroll-film home page.  Plain JS, no libraries. */
(()=>{
'use strict';
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const isSmall=()=>innerWidth<=760;
const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v;
const BASE='assets/scroll/';
const ORDER=['flights','hotels','holidays','car-rentals','visa','courier','export-import','brand'];
const DIR={visa:'passport-visa'};
const NAME={flights:'Flights',hotels:'Hotels','holidays':'Holidays & Tours','car-rentals':'Car Rentals',visa:'Passport & Visa',courier:'Courier','export-import':'Export & Import',brand:'About & contact'};
const ALIAS={'passport-visa':'visa','passport':'visa','export':'export-import','import':'export-import','cars':'car-rentals','car':'car-rentals','contact':'brand','about':'brand','tours':'holidays'};
let CFG={sections:{}};
const cfgP=fetch(BASE+'config.json').then(r=>r.json()).then(c=>{CFG=c}).catch(()=>{});

/* ---------------- film: lazy frame loader + canvas painter ---------------- */
const canvas=$('#film'),ctx=canvas.getContext('2d',{alpha:false});
let W=0,H=0,DPR=1;
function size(){DPR=Math.min(devicePixelRatio||1,isSmall()?1.5:1.5);W=innerWidth;H=innerHeight;canvas.width=Math.round(W*DPR);canvas.height=Math.round(H*DPR);lastKey='';}
class Film{
 constructor(key){this.key=key;this.dir=DIR[key]||key;this.small=isSmall();const c=(CFG.sections||{})[this.dir]||{frames:100,mobile:50};this.count=this.small?c.mobile:c.frames;this.path=BASE+this.dir+'/'+(this.small?'m':'frames')+'/';
  this.blobs=new Array(this.count);this.bmp=new Map();this.pending=new Set();this.have=0;this.queue=[];this.active=0;this.started=false;this.coarseOnly=false;this.fw=1140;this.fh=627;this.dead=false}
 url(i){return this.path+'f'+String(i+1).padStart(3,'0')+'.webp'}
 plan(coarseOnly){ // coarse-to-fine order so scrubbing works early
  const seen=new Set(),q=[];const add=i=>{if(i>=0&&i<this.count&&!seen.has(i)){seen.add(i);q.push(i)}};
  add(0);add(this.count-1);const strides=this.small?[10,5,2,1]:[8,4,2,1];
  strides.forEach((s,k)=>{if(coarseOnly&&k>0)return;for(let i=0;i<this.count;i+=s)add(i)});
  return q}
 start(coarseOnly){if(this.dead)return;if(this.started&&(!this.coarseOnly||coarseOnly))return;this.coarseOnly=!!coarseOnly;this.started=true;this.queue=this.plan(coarseOnly).filter(i=>!this.blobs[i]);this.pump()}
 pump(){const lim=this.coarseOnly?2:4;while(!this.dead&&this.active<lim&&this.queue.length){const i=this.queue.shift();if(this.blobs[i])continue;this.active++;
   fetch(this.url(i)).then(r=>r.blob()).then(b=>{if(this.dead)return;this.blobs[i]=b;this.have++;if(i===0||i===this.count-1)this.makeBmp(i);this.onload&&this.onload(this)}).catch(()=>{}).finally(()=>{this.active--;this.pump()})}}
 makeBmp(i){if(this.dead||this.bmp.has(i)||this.pending.has(i)||!this.blobs[i]||this.pending.size>=3)return;this.pending.add(i);
  createImageBitmap(this.blobs[i]).then(b=>{this.pending.delete(i);if(this.dead){b.close();return}this.bmp.set(i,b);this.fw=b.width;this.fh=b.height;dirty=true}).catch(()=>this.pending.delete(i))}
 keep(center,dir){ // decode a window around the playhead, keep coarse frames, free the rest
  const R=this.small?14:10,lo=Math.max(0,center-R-(dir<0?4:0)),hi=Math.min(this.count-1,center+R+(dir>0?4:0));
  const st=this.small?10:8;
  for(let i=lo;i<=hi;i++)this.makeBmp(i);
  for(const [i,b] of this.bmp){if((i<lo||i>hi)&&i%st!==0&&i!==this.count-1){b.close();this.bmp.delete(i)}}}
 nearest(i){for(let d=0;d<this.count;d++){const a=this.bmp.get(i-d);if(a)return a;const b=this.bmp.get(i+d);if(b)return b}return null}
 free(){this.dead=true;this.queue=[];for(const b of this.bmp.values())b.close();this.bmp.clear();this.blobs=[];}
}
const films={};let film=null,filmKey=null;
async function getFilm(key,coarse){await cfgP;let f=films[key];if(f&&(f.small!==isSmall())){f.free();delete films[key];f=null}if(!f){f=films[key]=new Film(key)}f.start(coarse);return f}
function dropOthers(keep){for(const k of Object.keys(films)){if(!keep.includes(k)){films[k].free();delete films[k]}}}

/* ---------------- painter ---------------- */
let cur=0,target=0,lastT=performance.now(),dirty=true,lastKey='',lastDir=1,prog=0;
let fx=.5,fy=.5,tx=0,ty=0,ts=1,ox=0,oy=0;
let contain=false;const tiny=document.createElement('canvas');tiny.width=10;tiny.height=22;const tctx=tiny.getContext('2d');
function layout(b){contain=W/H<.85;if(contain){ts=W/b.width;ox=0;oy=(H-b.height*ts)*.42}else{ts=Math.max(W/b.width,H/b.height);ox=(W-b.width*ts)*.5;oy=(H-b.height*ts)*.5}}
function paint(){
 if(!film)return;const i=clamp(Math.round(cur),0,film.count-1);
 film.keep(i,lastDir);
 const b=film.nearest(i);if(!b)return;
 const key=film.key+':'+(b.width)+':'+i+':'+(film.bmp.get(i)?1:0)+':'+W+'x'+H;if(key===lastKey)return;lastKey=key;
 layout(b);ctx.setTransform(DPR,0,0,DPR,0,0);ctx.imageSmoothingQuality='high';
 if(contain){{const cw=b.height*10/22;tctx.drawImage(b,(b.width-cw)/2,0,cw,b.height,0,0,10,22)}ctx.drawImage(tiny,0,0,W,H);ctx.fillStyle='rgba(12,7,9,.5)';ctx.fillRect(0,0,W,H)}
 ctx.drawImage(b,ox,oy,b.width*ts,b.height*ts);
}
function overlays(){
 const k=filmKey;
 $$('.ov').forEach(el=>{
  if(el.dataset.film!==k){el.style.opacity=0;el.classList.remove('on');return}
  const a=+el.dataset.from,z=+el.dataset.to;const v=clamp((prog-a)/.1);
  el.style.opacity=reduce?(prog>=a?1:0):v.toFixed(3);el.classList.toggle('on',v>.5);
  const b=film&&film.nearest(Math.round(cur));if(b){const px=ox+(+el.dataset.fx)*b.width*ts,py=oy+(+el.dataset.fy)*b.height*ts;
   el.style.transform='translate('+px.toFixed(1)+'px,'+(py+(1-v)*14).toFixed(1)+'px) translate(-50%,-50%)';el.style.left=0;el.style.top=0}
 });
}

/* ---------------- progress from scroll ---------------- */
let progEl=null;
function readProgress(){
 if(!progEl)return 0;const r=progEl.getBoundingClientRect();const span=Math.max(1,r.height-innerHeight);return clamp(-r.top/span)}
function tick(now){
 const dt=Math.min(.1,(now-lastT)/1000);lastT=now;
 if(film){
  prog=reduce?1:readProgress();const t=prog*(film.count-1);
  if(Math.abs(t-target)>.001){lastDir=t>=target?1:-1;target=t}
  const d=target-cur;
  if(reduce){cur=target}else if(Math.abs(d)>.02){cur+=d*Math.min(1,dt*(Math.abs(d)>20?10:7));dirty=true}else if(cur!==target){cur=target;dirty=true}
  if(dirty||film.bmp.size<3){paint();overlays();dirty=false}else overlays();
  $('#pbar').style.transform='scaleX('+prog.toFixed(4)+')';
  const hint=$('#hint');hint.style.opacity=prog<.04?1:0;if(filmKey!=='intro'){const o=prog>.9?0:1;$('#filmLabel').style.opacity=o;const cr=$('.crumbs');cr.style.opacity=o;cr.style.pointerEvents=o?'auto':'none'}
 }
 requestAnimationFrame(tick)}

/* ---------------- loader ---------------- */
const loader=$('#loader'),lt=$('#loadTxt'),lb=$('#loadBar');
function onload(f){if(f!==film)return;const p=Math.round(f.have/f.count*100);lt.textContent='Loading '+p+'%';lb.style.width=p+'%';loader.classList.toggle('done',p>=100||f.coarseOnly&&f.have>=f.queueSize);dirty=true}

/* ---------------- routing ---------------- */
const main=$('#view-main'),vs=$('#view-service'),bar=$('#bar'),stage=$('#stage'),fspace=$('#filmSpace');
let route='intro',busy=false;
function parse(){let h=decodeURIComponent(location.hash.replace(/^#\/?/,'')).toLowerCase();h=ALIAS[h]||h;if(h==='options')return'options';if(ORDER.includes(h))return h;return'intro'}
function setFilm(key,pe){filmKey=key;progEl=pe;cur=target=0;lastKey='';dirty=true;stage.classList.toggle('svc-stage',key!=='intro');}
async function showIntro(scrollToOptions){
 vs.hidden=true;main.hidden=false;$('#hint').hidden=false;$('#hintTxt').textContent='Scroll';
 canvas.classList.remove('fade');
 setFilm('intro',$('#intro'));dropOthers(['intro']);
 film=await getFilm('intro');film.onload=onload;onload(film);
 film.queueSize=film.count;
 loader.classList.toggle('done',film.have>=film.count);
 if(scrollToOptions){const o=$('#options');scrollTo(0,o.offsetTop)}else scrollTo(0,0);
 document.title=BASE_TITLE;
}
function svcIndex(k){return ORDER.indexOf(k)}
async function showService(key,dirn){
 const first=vs.hidden;
 main.hidden=true;vs.hidden=false;$('#hint').hidden=false;
 const idx=svcIndex(key);
 $$('.svc').forEach(s=>s.classList.toggle('active',s.dataset.svc===key));
 const f=await getFilm(key);const prevKey=filmKey;
 setFilm(key,fspace);
 // dropOthers keeps current + next in line (next only loaded in coarse mode)
 const next=ORDER[idx+1];dropOthers([key,next].filter(Boolean));
 film=f;film.onload=onload;film.queueSize=f.queue.length+f.have;onload(film);
 canvas.classList.remove('fade');
 scrollTo(0,0);
 // labels
 $('#flEyebrow').textContent=String(idx+1).padStart(2,'0')+' · '+NAME[key];$('#flTitle').textContent=NAME[key];
 const label=$('#filmLabel');label.style.display=(key==='brand')?'none':'flex';
 const prev=ORDER[idx-1];
 const pb=$('#prevBtn'),nb=$('#nextBtn');
 pb.href='#'+(prev||'options');$('#prevTxt').textContent=prev?NAME[prev]:'Options';pb.setAttribute('aria-label','Previous: '+(prev?NAME[prev]:'back to options'));
 if(next){nb.hidden=false;nb.href='#'+next;$('#nextTxt').textContent=NAME[next];nb.setAttribute('aria-label','Next service: '+NAME[next])}else{nb.hidden=false;nb.href='#options';$('#nextTxt').textContent='Options';nb.setAttribute('aria-label','Back to options')}
 $$('#dots a').forEach(a=>a.toggleAttribute('aria-current',a.dataset.dot===key)||(a.dataset.dot===key?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current')));
 $$('#dots a').forEach(a=>{if(a.dataset.dot===key)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
 $$('#menu a').forEach(a=>{if(a.dataset.nav===key)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
 document.title=NAME[key]+' | Sarvadhara Travels';
 revealWatch();
 // next in line: only a light coarse pass
 if(next)setTimeout(()=>{if(filmKey===key)getFilm(next,true)},2500);
}
let BASE_TITLE=document.title;
async function go(){
 const r=parse();closeMenu();
 const was=route;route=r;
 if(r==='intro'||r==='options'){
  if(!vs.hidden||!main.hidden===false||true){await showIntro(r==='options')}
  setAria(r);return}
 // service
 const fromSvc=!vs.hidden&&ORDER.includes(was);
 if(fromSvc&&!reduce){
  const d=svcIndex(r)>svcIndex(was)?1:-1;vs.classList.add(d>0?'out-l':'out-r');canvas.classList.add('fade');
  await new Promise(res=>setTimeout(res,260));
  await showService(r,d);
  vs.classList.remove('out-l','out-r');vs.classList.add(d>0?'pre-l':'pre-r');void vs.offsetWidth;vs.classList.remove('pre-l','pre-r');
 }else{await showService(r,1)}
 setAria(r)}
function setAria(r){bar.classList.toggle('solid',r!=='intro');}
addEventListener('hashchange',go);

/* ---------------- menu ---------------- */
const menu=$('#menu'),mb=$('#menuBtn');
function closeMenu(){menu.classList.remove('open');mb.setAttribute('aria-expanded','false')}
mb.addEventListener('click',e=>{e.stopPropagation();const o=!menu.classList.contains('open');menu.classList.toggle('open',o);mb.setAttribute('aria-expanded',o)});
document.addEventListener('click',e=>{if(!e.target.closest('#menu,#menuBtn'))closeMenu()});
addEventListener('keydown',e=>{if(e.key==='Escape')closeMenu();
 if(!vs.hidden&&!/INPUT|TEXTAREA|SELECT/.test((document.activeElement||{}).tagName||'')){const i=svcIndex(route);if(e.key==='ArrowRight'&&e.altKey)location.hash=ORDER[i+1]||'options';if(e.key==='ArrowLeft'&&e.altKey)location.hash=ORDER[i-1]||'options'}});
// same-hash clicks (e.g. clicking the current service) should still reset
document.addEventListener('click',e=>{const a=e.target.closest('a[href^="#"]');if(!a)return;const h=a.getAttribute('href');if(h==='#intro'||h==='#'){e.preventDefault();if(location.hash!=='#intro'){location.hash='#intro'}else{go()}}else if(h==='#'+route){e.preventDefault();scrollTo({top:0})}});
$('#intro').addEventListener('click',()=>{});

/* ---------------- reveal on scroll ---------------- */
let io=null;
function revealWatch(){if(io)io.disconnect();const els=$$('.svc.active .rv');
 if(reduce||!('IntersectionObserver' in window)){els.forEach(e=>e.classList.add('in'));return}
 els.forEach(e=>e.classList.remove('in'));
 io=new IntersectionObserver(es=>es.forEach(en=>{if(en.isIntersecting){setTimeout(()=>en.target.classList.add('in'),en.target.dataset.d||0);io.unobserve(en.target)}}),{rootMargin:'0px 0px -8% 0px'});
 els.forEach((e,i)=>io.observe(e))}

/* ---------------- sound (one cohesive soundtrack, lazy, muted by default) ---------------- */
const snd=$('#snd'),sndTxt=$('span',snd);
let pref=localStorage.getItem('sv-sound')==='on',armed=false,ac=null,gain=null,srcN=null,buf=null,loading=false,playing=false,gesture=false;
function sui(){const on=playing&&pref;snd.classList.toggle('off',!on&&!(pref&&!gesture));snd.classList.toggle('wait',pref&&!gesture);snd.setAttribute('aria-pressed',String(on));sndTxt.textContent=on?'Sound on':(pref&&!gesture)?'Tap for sound':'Sound off';snd.setAttribute('aria-label',on?'Sound on — tap to mute':'Sound off — tap to play music')}
async function loadBuf(){if(buf||loading)return;loading=true;try{const r=await fetch(BASE+'audio/soundtrack.m4a');const a=await r.arrayBuffer();buf=await ac.decodeAudioData(a)}catch(e){}loading=false}
const levelFor=()=>route==='intro'?.5:route==='options'?.55:route==='brand'?.7:.62;
function setGain(v,t=1.2){if(gain)gain.gain.setTargetAtTime(v,ac.currentTime,t/3)}
async function soundOn(){
 if(!ac){const C=window.AudioContext||window.webkitAudioContext;if(!C)return;ac=new C();gain=ac.createGain();gain.gain.value=0;gain.connect(ac.destination)}
 try{await ac.resume()}catch(e){}
 await loadBuf();if(!buf)return;
 if(!srcN){srcN=ac.createBufferSource();srcN.buffer=buf;srcN.loop=true;srcN.connect(gain);srcN.start(0)}
 playing=true;setGain(levelFor(),2.4);sui()}
function soundOff(){playing=false;setGain(0,.6);sui()}
snd.addEventListener('click',e=>{e.stopPropagation();gesture=true;if(playing&&pref){pref=false;localStorage.setItem('sv-sound','off');soundOff()}else{pref=true;localStorage.setItem('sv-sound','on');soundOn()}sui()});
const unlock=()=>{if(gesture)return;gesture=true;if(pref)soundOn();sui()};
['pointerup','touchend','keydown'].forEach(t=>addEventListener(t,e=>{if(e.target.closest&&e.target.closest('#snd'))return;unlock()},{passive:true,once:false}));
document.addEventListener('visibilitychange',()=>{if(!ac)return;if(document.hidden){setGain(0,.4);setTimeout(()=>{if(document.hidden&&ac.state==='running')ac.suspend()},700)}else{ac.resume().then(()=>{if(playing&&pref)setGain(levelFor(),1.2)})}});
addEventListener('hashchange',()=>{if(playing&&pref)setGain(levelFor(),1.6)});
sui();

/* ---------------- courier live quote (same API as the live site) ---------------- */
(()=>{const f=$('#liveQuote');if(!f)return;const g=i=>document.getElementById(i),msg=g('lqMsg'),list=g('lqList'),btn=f.querySelector('button');
 const API='https://shiprocket-rates.sarvadhara.workers.dev/rates';const esc=t=>String(t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
 f.addEventListener('submit',async e=>{e.preventDefault();const a=g('lqFrom').value.trim(),b=g('lqTo').value.trim(),w=parseFloat(g('lqKg').value);list.innerHTML='';
  if(!/^\d{6}$/.test(a)){msg.textContent='Enter a 6-digit pickup PIN.';g('lqFrom').focus();return}
  if(!/^\d{6}$/.test(b)){msg.textContent='Enter a 6-digit delivery PIN.';g('lqTo').focus();return}
  if(!(w>0)){msg.textContent='Enter the parcel weight in kg.';g('lqKg').focus();return}
  msg.textContent='Fetching live prices…';btn.disabled=true;
  try{const r=await fetch(API+'?'+new URLSearchParams({pickup:a,delivery:b,weight:String(w),cod:'0'}),{headers:{Accept:'application/json'}});const d=await r.json();
   if(!r.ok||!d.couriers||!d.couriers.length)throw 0;
   const c=d.couriers.slice().sort((x,y)=>x.price-y.price).slice(0,4);msg.textContent='Best live prices for '+w+' kg, '+a+' to '+b+':';
   list.innerHTML=c.map(x=>{const q=new URLSearchParams({pickup:a,delivery:b,weight:w});return '<li><b>₹'+Math.round(x.price)+'</b><span>'+esc(x.name)+(x.etd?'<small>Est. delivery '+esc(x.etd)+'</small>':'')+'</span><a href="courier.html?'+q+'#book">Book →</a></li>'}).join('');
  }catch(_){msg.innerHTML='Live prices are busy right now. <a href="courier.html#book">Get a quote on the courier page</a> or <a href="https://wa.me/919940299543">WhatsApp us</a>.'}
  finally{btn.disabled=false}});})();

/* ---------------- boot ---------------- */
size();addEventListener('resize',()=>{size();dirty=true;if(film&&film.small!==isSmall()){go()}},{passive:true});
addEventListener('scroll',()=>{dirty=true},{passive:true});
document.addEventListener('visibilitychange',()=>{dirty=true});
requestAnimationFrame(tick);
go();
})();

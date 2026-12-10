/* Home page enquiry forms: submit in place to FormSubmit (AJAX) and show a calm inline confirmation.
   Registered after sv-insights.js so its own submit listener still records the enquiry first. */
(()=>{'use strict';
const ICON_OK='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M7.5 12.5l3 3 6-6.5"/></svg>';
const ICON_ERR='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M12 7.5v6M12 16.5h.01"/></svg>';
const ref=()=>'SV'+Date.now().toString(36).toUpperCase().slice(-6);
addEventListener('submit',e=>{
 const f=e.target;if(!f||f.tagName!=='FORM')return;const act=f.getAttribute('action')||'';if(!/formsubmit\.co\//.test(act))return;
 if(e.defaultPrevented)return;
 if(!f.checkValidity()){return}
 e.preventDefault();
 const btn=f.querySelector('button[type=submit],button:not([type])');const label=btn&&btn.textContent;
 if(btn){btn.disabled=true;btn.textContent='Sending…'}
 const fd=new FormData(f);const r=ref();fd.set('reference',r);fd.set('_captcha','false');fd.delete('_next');
 const old=f.parentNode.querySelector('.sent');if(old)old.remove();
 fetch(act.replace('formsubmit.co/','formsubmit.co/ajax/'),{method:'POST',body:fd,headers:{Accept:'application/json'}})
  .then(res=>res.json().catch(()=>({})).then(j=>({ok:res.ok&&j.success!=='false'&&j.success!==false})))
  .then(({ok})=>{
   const box=document.createElement('div');box.setAttribute('role','status');
   if(ok){box.className='sent';box.innerHTML=ICON_OK+'<div><b>Sent — our desk will contact you.</b><small>We usually reply on WhatsApp or by phone. Reference '+r+'.</small></div>';try{f.reset()}catch(_){}}
   else{box.className='sent err';box.innerHTML=ICON_ERR+'<div><b>That did not go through.</b><small>Please try again, or WhatsApp us on <a href="https://wa.me/919940299543" style="color:var(--gold-bright)">+91 99402 99543</a>.</small></div>'}
   f.insertAdjacentElement('afterend',box);
  })
  .catch(()=>{const box=document.createElement('div');box.className='sent err';box.setAttribute('role','status');box.innerHTML=ICON_ERR+'<div><b>No connection right now.</b><small>Please try again, or WhatsApp us on <a href="https://wa.me/919940299543" style="color:var(--gold-bright)">+91 99402 99543</a>.</small></div>';f.insertAdjacentElement('afterend',box)})
  .finally(()=>{if(btn){btn.disabled=false;btn.textContent=label}});
});
})();

// Isolated, coach-only read-only review. Reuses verified directory tokens.
// Profile-specific visual parity is not asserted yet. No live editing or media payloads.
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const refPattern=/^[a-f0-9]{64}$/;
export async function profileReferences(rows,token){
  if(!Array.isArray(rows)||typeof token!=='string'||!token)throw Error('Invalid context');
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(token),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const map=new Map();
  for(const r of rows){
    if(typeof r.id!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(r.id)||['__proto__','constructor','prototype'].includes(r.id)||map.has(r.id))throw Error('Invalid roster');
    const bytes=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode('icare-profile-review-v1:'+r.id));
    map.set(r.id,Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join(''));
  }
  return map;
}
export function renderProfileReview(data){
  const p=data?.profile,c=data?.counts,n=data?.sessionsRecorded;
  if(!p||!c||typeof p.name!=='string'||!p.name.trim()||!Number.isSafeInteger(n)||n<0)throw Error('Invalid profile');
  const metrics=[['Calendar',c.events],['Notes',c.notes],['Resources',c.resources],['Progress',c.progress],['Forms',c.forms],['Recorded training sessions',n]];
  if(metrics.some(([,v])=>!Number.isSafeInteger(v)||v<0))throw Error('Invalid profile counts');
  const details=[['Program',p.program],['Support',p.support],['Program start',p.startDate],['Program end',p.endDate],['Journey status',p.health],['Photo permission',p.photoConsent],['Goal',p.goal]];
  const fields=[['Email',p.email],['Mobile',p.phone],['Preferred contact',p.preferredContact]];
  for(const [,v] of [...details,...fields])if(v!==undefined&&typeof v!=='string')throw Error('Invalid profile field');
  const card=(title,values)=>'<article class="panel contact-card"><div class="contact-head"><div><h3 class="ws-client-link">'+esc(title)+'</h3></div></div><dl class="profile-fields">'+values.map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v===undefined||v===''?'Not recorded':v)+'</dd></div>').join('')+'</dl></article>';
  return '<section class="contacts-directory" aria-label="Client profile read only"><div class="titleline"><div><div class="eyebrow">Client workspace</div><h2>'+esc(p.name)+'</h2><p class="muted">Read-only profile review · '+esc(p.status)+'</p></div></div><div class="contact-grid">'+card('Program & goals',details)+card('Contact information',fields)+card('Saved client records',metrics)+'</div><p class="review-caption">Record counts only. Individual module contents, photos, attachments and editing are not enabled in this review.</p></section>';
}
export function validProfileReference(value){return typeof value==='string'&&refPattern.test(value);}

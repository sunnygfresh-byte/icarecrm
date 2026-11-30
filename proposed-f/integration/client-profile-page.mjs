// Isolated, coach-only read-only review. Reuses verified directory tokens.
// Profile-specific visual parity is not asserted yet. No live editing or media payloads.
import {moduleNames,validReviewModule} from './client-module-projection.mjs';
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
export function renderAvatar(avatar,name){
 if(!avatar)return '';
 const status=avatar.status;
 if(status==='available'&&typeof avatar.url==='string'&&/^\/api\/auth\?directory=(light|dark)&profiles=1&profile=[a-f0-9]{64}&module=media&file=[a-f0-9]{64}&inline-avatar=1$/.test(avatar.url))
  return '<div class="review-avatar"><img src="'+esc(avatar.url)+'" alt="'+esc(name)+' profile photograph" width="64" height="64" referrerpolicy="no-referrer"></div>';
 const labels={'not-saved':'No saved profile photo','permission-required':'Photo permission required','unavailable':'Saved photo unavailable'};
 return '<span class="review-avatar-status">'+esc(labels[status]||'Photo unavailable')+'</span>';
}
export function renderProfileReview(data,context=null){
  if(context&&(!validProfileReference(context.reference)||!['light','dark'].includes(context.mode)))throw Error('Invalid context');
  if(data?.module)return renderModuleReview(data,context);
  const p=data?.profile,c=data?.counts,n=data?.sessionsRecorded;
  if(!p||!c||typeof p.name!=='string'||!p.name.trim()||!Number.isSafeInteger(n)||n<0)throw Error('Invalid profile');
  const metrics=[['Calendar',c.events],['Notes',c.notes],['Resources',c.resources],['Progress',c.progress],['Forms',c.forms],['Recorded training sessions',n]];
  if(metrics.some(([,v])=>!Number.isSafeInteger(v)||v<0))throw Error('Invalid profile counts');
  const details=[['Program',p.program],['Support',p.support],['Program start',p.startDate],['Program end',p.endDate],['Journey status',p.health],['Photo permission',p.photoConsent],['Goal',p.goal]];
  const fields=[['Email',p.email],['Mobile',p.phone],['Preferred contact',p.preferredContact]];
  for(const [,v] of [...details,...fields])if(v!==undefined&&typeof v!=='string')throw Error('Invalid profile field');
  const card=(title,values)=>'<article class="panel contact-card"><div class="contact-head"><div><h3 class="ws-client-link">'+esc(title)+'</h3></div></div><dl class="profile-fields">'+values.map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v===undefined||v===''?'Not recorded':v)+'</dd></div>').join('')+'</dl></article>';
  return '<section class="contacts-directory" aria-label="Client profile read only"><div class="titleline"><div><div class="eyebrow">Client workspace</div>'+(context?renderAvatar(context.avatar,p.name):'')+'<h2>'+esc(p.name)+'</h2><p class="muted">Read-only profile review · '+esc(p.status)+'</p></div></div><div class="contact-grid">'+card('Program & goals',details)+card('Contact information',fields)+card('Saved client records',metrics)+'</div><p class="review-caption">'+(context?'Select a module below to review its saved records. Photos and files use a separate consent-checked download view. Editing remains disabled.':'Record counts only.')+'</p>'+(context?moduleNavigation(context):'')+'</section>';
}
export function validProfileReference(value){return typeof value==='string'&&refPattern.test(value);}

function moduleNavigation(context,active=null){
 const base='/api/auth?directory='+context.mode+'&amp;profiles=1&amp;profile='+context.reference;
 return '<nav class="review-bar" aria-label="Client modules"><a href="'+base+'"'+(active===null?' aria-current="page"':'')+'>Overview</a>'+Object.entries(moduleNames).map(([k,v])=>'<a href="'+base+'&amp;module='+k+'"'+(active===k?' aria-current="page"':'')+'>'+esc(v)+'</a>').join('')+'</nav>';
}
function renderModuleReview(data,context){
 if(!context||!validReviewModule(data.module)||!Array.isArray(data.records)||typeof data.profile?.name!=='string')throw Error('Invalid module view');
 const cards=data.records.map(r=>{
  if(typeof r.title!=='string'||!Array.isArray(r.fields))throw Error('Invalid module record');
  return '<article class="panel contact-card"><div class="contact-head"><div><h3 class="ws-client-link">'+esc(r.title)+'</h3></div></div><dl class="profile-fields">'+r.fields.map(pair=>{
   if(!Array.isArray(pair)||pair.length!==2||typeof pair[0]!=='string'||(pair[1]!==null&&!['string','number','boolean'].includes(typeof pair[1])))throw Error('Invalid module field');
   const v=pair[1];return '<div><dt>'+esc(pair[0])+'</dt><dd>'+esc(v===null||v===''?'Not recorded':typeof v==='boolean'?(v?'Yes':'No'):v)+'</dd></div>';
  }).join('')+'</dl>'+(data.module==='media'&&validProfileReference(r.fileRef)?'<p><a class="ws-client-link" href="/api/auth?directory='+context.mode+'&amp;profiles=1&amp;profile='+context.reference+'&amp;module=media&amp;file='+r.fileRef+'">Download private file</a></p>':'')+'</article>';
 });
 return '<section class="contacts-directory" aria-label="Client module read only"><div class="titleline"><div><div class="eyebrow">'+esc(data.profile.name)+'</div><h2>'+esc(moduleNames[data.module])+'</h2><p class="muted">'+(data.module==='events'?'Saved appointments and generated program schedule':'Saved records only')+' · read-only staging review</p></div></div>'+moduleNavigation(context,data.module)+'<p class="muted smalltext">'+cards.length+(data.module==='events'?' calendar items':' saved records')+'</p><div class="contact-grid">'+(cards.join('')||'<p>No saved records in this module.</p>')+'</div><p class="review-caption">'+(data.module==='media'?'Private downloads are saved on your device. Do not share them. Images require recorded photo permission; unavailable or withdrawn cloud copies are not offered.':'No editing in this review. Generated calendar items are calculated, not saved to Firebase.')+'</p></section>';
}

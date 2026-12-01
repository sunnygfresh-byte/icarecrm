// Local synthetic accounts only; no production configuration, credentials or records.
import {syncAdapter} from '../../sync/firebase-sync.mjs';
import {createSyncController} from '../../sync/controller.mjs';
if(location.origin!=='http://127.0.0.1:4176')throw Error('Loopback only');
const $=id=>document.getElementById(id),frame=$('approved'),adapter=syncAdapter();
const expected={'demo-client-a':'demo-a','demo-client-b':'demo-b'};
const fields={profile:['clientId','displayName','program','startDate'],contact:['clientId','phone','goal'],programs:['id','title'],workouts:['id','title'],calendar:['id','title','date','time'],trainingLogs:['id','workoutId','reps','weightKg','rpe'],measurements:['id','weightKg'],checkins:['id','energy','reflection','pain'],checkinReviews:['id','checkinId','response'],messages:['id','senderRole','text'],nutritionLogs:['id','meal','description'],appointmentRequests:['id','preferredDate','details'],sharedNotes:['id','authorRole','text'],photoConsent:['granted'],photoUploads:['id','filename','mime'],documentUploads:['id','filename','mime']};
const actions=new Set(['editContact','logTraining','recordWeight','submitCheckin','send','uploadPhoto','uploadDocument','logNutrition','requestAppointment','submitNote']);
let own=null,busy=false,generation=0;
function inner(){
 try{return frame.contentWindow.document.querySelector('#stage iframe')?.contentDocument?.querySelector('#mod')?.contentWindow||null;}catch{return null;}
}
function clear(){
 generation++;own=null;busy=false;frame.style.visibility='hidden';frame.removeAttribute('src');
 $('signout').hidden=true;$('login').hidden=false;
}
function project(rows,cid){
 const result={};
 for(const [kind,keys] of Object.entries(fields)){
  if(!Array.isArray(rows[kind]))continue;
  result[kind]=rows[kind].slice(0,100).filter(r=>r&&typeof r==='object'&&(!Object.hasOwn(r,'clientId')||r.clientId===cid)).map(r=>Object.fromEntries(keys.flatMap(k=>{
   const v=r[k];return typeof v==='string'&&v.length<=3000||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v)?[[k,v]]:[];
  })));
 }
 return result;
}
function render(session,rows,target,flags={}){
 const p=rows.profile?.[0];
 if(session?.role!=='client'||session.permissions?.viewProfile!==true||target!==session.clientId||expected[session.identity.uid]!==target||!p||p.clientId!==target||typeof p.displayName!=='string'||typeof p.program!=='string'||typeof p.startDate!=='string'){clear();return;}
 const next={clientId:target,displayName:p.displayName,program:p.program,startDate:p.startDate,permissions:{...session.permissions},canSend:flags.canSend===true,rows:project(rows,target)};
 if(JSON.stringify(own)===JSON.stringify(next))return;
 const changed=own?.clientId!==target;
 own=Object.freeze(next);$('login').hidden=true;$('signout').hidden=false;
 if(changed||!frame.getAttribute('src')){frame.style.visibility='hidden';frame.src='/approved-client.html';return;}
 try{inner()?.__icareRefresh?.();}catch{frame.style.visibility='hidden';}
}
window.__icareOwnProfile=()=>own?structuredClone(own):null;
window.__icareProfileLoading=source=>{if(source===frame.contentWindow)frame.style.visibility='hidden';};
window.__icareProfileReady=(source,cid)=>{
 if(!own||cid!==own.clientId||inner()!==source)return;
 try{if(source.document.body.dataset.icareProfile===cid)frame.style.visibility='visible';}catch{}
};
window.__icareClientSubmit=async(source,kind,input)=>{
 if(!own||inner()!==source||!actions.has(kind)||busy||c.session?.clientId!==own.clientId)throw Error('Access denied');
 const g=generation,s=c.session;
 busy=true;
 try{
  // Controller and Firestore rules separately enforce scope, permission and consent.
  const result=await c.write(kind,structuredClone(input));
  if(g!==generation||s!==c.session)throw Error('Session changed');
  return result??true;
 }finally{if(g===generation)busy=false;}
};
const status=s=>{$('status').textContent=s};
window.__icareClientStatus=(source,message)=>{if(own&&inner()===source)status(message);};
const c=createSyncController({adapter,render,status});c.start();
$('login').onsubmit=async e=>{
 e.preventDefault();const f=e.currentTarget;
 try{await c.login(f.elements.email.value,f.elements.password.value,false);}
 catch{status('Sign-in failed');}
 finally{f.elements.password.value='';}
};
$('signout').onclick=async()=>{clear();await c.logout();};
window.addEventListener('pagehide',()=>{clear();c.dispose();});

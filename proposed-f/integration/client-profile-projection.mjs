// Server-side read-only profile projection for the existing CRM schema v1.
// No migration, defaults written to storage, URLs, attachment payloads or cloud credentials.
// UI integration is intentionally separate from the locked Proposal F design.
import {projectModule,validReviewModule} from './client-module-projection.mjs';
const safeId=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(s)&&!['__proto__','constructor','prototype'].includes(s);
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const fields=['name','email','phone','program','goal','startDate','endDate','status','health','support','photoConsent','address','unit','city','province','postalCode','country','homePhone','workPhone','workEmail','company','occupation','instagram','facebook','linkedin','otherSocial','preferredContact','contactNotes'];
const required=new Set(['name','email','phone','program','goal','startDate','status','health','support','photoConsent']);
const lists=['events','notes','resources','progress','forms'];
function invalid(){throw Error('Existing client profile is unavailable or incompatible.');}
export function projectClientProfile(state,clientId,module=null){
  if(module!==null&&!validReviewModule(module))invalid();
  if(!object(state)||state.schemaVersion!==1||!safeId(clientId)||!Array.isArray(state.clients)||!object(state.training))invalid();
  const clients=new Set();
  for(const c of state.clients){if(!object(c)||!safeId(c.id)||clients.has(c.id))invalid();clients.add(c.id);}
  if(!clients.has(clientId))return null;
  const c=state.clients.find(c=>c.id===clientId);
  const profile={};
  for(const k of fields){
    if(!Object.hasOwn(c,k)){if(required.has(k))invalid();continue;}
    if(typeof c[k]!=='string')invalid();
    profile[k]=c[k];
  }
  if(!profile.name.trim()||!['Lead','Onboarding','Active','Paused','Completed'].includes(profile.status)||
    !['On track','Needs attention','At risk','Not assessed'].includes(profile.health)||
    !['Self-guided','Supported','Premium'].includes(profile.support)||
    !['Not recorded','Granted','Declined'].includes(profile.photoConsent))invalid();
  const counts={}, ids=new Set(clients);
  for(const k of lists){
    if(!Array.isArray(state[k]))invalid();
    let count=0;
    for(const item of state[k]){
      if(!object(item)||!safeId(item.id)||ids.has(item.id)||!clients.has(item.clientId))invalid();
      ids.add(item.id);if(item.clientId===clientId)count++;
    }
    counts[k]=count;
  }
  let sessionsRecorded=0;
  if(Object.hasOwn(state.training,clientId)){
    const training=state.training[clientId];
    if(!object(training)||!object(training.logs)||!object(training.assess))invalid();
    for(const [key,log] of Object.entries(training.logs)){
      if(!/^(?:[1-9]|1[0-6])-[01345]$/.test(key)||!object(log))invalid();
      if(['Complete','Modified'].includes(log.status))sessionsRecorded++;
    }
  }
  return module===null?{profile,counts,sessionsRecorded}:{profile:{name:profile.name,status:profile.status},module,records:projectModule(state,clientId,module)};
}

// Staged only: not a Pages route, not imported by the approved preview.
import { authorize } from '../../lib/pages-cloudinary.mjs';
import { readManifest, decodeWorkspace } from '../../firebase-sync.mjs';
import { projectClientProfile } from './client-profile-projection.mjs';
import {validReviewModule} from './client-module-projection.mjs';
import {readMediaProjection,avatarReview,portraitByteReview} from './client-media-review.mjs';
const project = 'icare-crm';
const safeId = /^[A-Za-z0-9_-]{1,128}$/;
const statuses = new Set(['Lead','Onboarding','Active','Paused','Completed']);
const denied = new Set(['__proto__','constructor','prototype']);
function invalid() { throw Error('Existing CRM workspace is unavailable or incompatible.'); }
function manifest(doc) {
  const f = doc?.fields;
  const integer = v => typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : NaN;
  return readManifest({format:integer(f?.format?.integerValue), revision:f?.revision?.stringValue,
    count:integer(f?.count?.integerValue), byteLength:integer(f?.byteLength?.integerValue)});
}
function roster(state) {
  if (state?.schemaVersion !== 1 || !Array.isArray(state.clients)) invalid();
  const ids = new Set();
  return state.clients.map(c => {
    if (!c || typeof c.id !== 'string' || c.id.length > 100 || !safeId.test(c.id) || denied.has(c.id) || ids.has(c.id) ||
        typeof c.name !== 'string' || !c.name.trim() || typeof c.program !== 'string' || !statuses.has(c.status)) invalid();
    ids.add(c.id);
    return {id:c.id, name:c.name, program:c.program, status:c.status};
  });
}
function createWorkspaceReader({verify = authorize, fetcher = fetch} = {}) {
  return async function readWorkspace(request, env) {
    if (request.method !== 'GET' || env.FIREBASE_PROJECT_ID !== project) invalid();
    const session = await verify(request, env, fetcher);
    if (session?.project !== project || !safeId.test(session.uid || '') || session.uid !== env.CRM_COACH_UID ||
        typeof session.token !== 'string' || !session.token) invalid();
    const base = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/users/${encodeURIComponent(session.uid)}/crm/current`;
    async function get(suffix = '') {
      const r = await fetcher(base + suffix, {method:'GET', headers:{Authorization:`Bearer ${session.token}`},
        redirect:'error', cache:'no-store', signal:AbortSignal.timeout(15000)});
      if (!r.ok) invalid();
      return r.json();
    }
    const m = manifest(await get());
    const chunks = await Promise.all(Array.from({length:m.count}, async (_, i) => {
      const f = (await get(`/chunks/${i}`))?.fields;
      if (f?.revision?.stringValue !== m.revision || typeof f?.payload?.bytesValue !== 'string' || f.payload.bytesValue.length > 524288) invalid();
      return Uint8Array.from(atob(f.payload.bytesValue), c => c.charCodeAt(0));
    }));
    const end = manifest(await get());
    if (end.revision !== m.revision || end.count !== m.count || end.byteLength !== m.byteLength) invalid();
    return decodeWorkspace(chunks,m);
  };
}
export function createCoachRosterReader(options={}) {
  const read=createWorkspaceReader(options);
  return async (request,env,includeAvatars=false)=>{
    const state=await read(request,env),rows=roster(state);
    if(includeAvatars==='inventory')return portraitInventory(state.clients);
    if(includeAvatars==='verify-portraits'){
      const token=request.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_.-]+)$/)?.[1];
      if(!token)invalid();
      return {...portraitInventory(state.clients),byteReview:await portraitByteReview(state.clients,token,{request,env,cloudDownload:options.cloudDownload})};
    }
    if(includeAvatars!==true)return rows;
    const token=request.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_.-]+)$/)?.[1];
    if(!token)invalid();
    return Promise.all(rows.map(async (row,i)=>({...row,avatar:await avatarReview(state.clients[i],token)})));
  };
}
// No route is registered yet. The reader returns a projection for one verified coach's client.
export function createCoachProfileReader(options={}) {
  const read=createWorkspaceReader(options);
  return async (request,env,clientId,module=null)=>{
    if(module!==null&&!validReviewModule(module))invalid();
    if(typeof clientId!=='string'||clientId.length>100||!safeId.test(clientId)||denied.has(clientId))invalid();
    const state=await read(request,env);
    roster(state); // Verify every client ID is unique before selecting a profile.
    return projectClientProfile(state,clientId,module);
  };
}
export function createCoachMediaReader(options={}){
 const read=createWorkspaceReader(options);
 return async(request,env,clientId,fileRef=null)=>{
   const state=await read(request,env);roster(state);
   const p=projectClientProfile(state,clientId);if(!p)return null;
   const token=request.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_.-]+)$/)?.[1];
   if(!token)invalid();
   const result=await readMediaProjection(state,clientId,token,fileRef,{request,env,cloudDownload:options.cloudDownload});
   return fileRef===null?{profile:{name:p.profile.name,status:p.profile.status},module:'media',records:result}:result;
 };
}
export const readCoachRoster = createCoachRosterReader();

 // Aggregate metadata from the committed snapshot only. No retrieval of cloud
 // bytes, no public URL, no individual consent or asset identifiers returned.
 export function portraitInventory(clients){
   const result={clientCount:clients.length,embeddedPortraits:0,cloudPortraitReferences:0,cloudConsentRecorded:0,cloudPendingOrRetired:0,portraitsBlockedByCurrentReview:0,portraitsWithoutProgressConsent:0,invalidEmbeddedPortraits:0};
   for(const c of clients){
     const local=typeof c.profilePhoto==='string'&&c.profilePhoto.length>0;
     const embedded=local&&c.profilePhoto.length<=500000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(c.profilePhoto);
     const copy=c.cloudCopy;
     const cloud=!!copy&&typeof copy.asset==='string'&&/^[a-f0-9]{64}$/.test(copy.asset);
     const active=cloud&&!copy.revokedAt&&!copy.stale&&Number.isFinite(Date.parse(copy.consentAt));
     if(embedded)result.embeddedPortraits++;
     if(local&&!embedded)result.invalidEmbeddedPortraits++;
     if(cloud)result.cloudPortraitReferences++;
     if(active)result.cloudConsentRecorded++;
     if(c.cloudPending||c.cloudRetired)result.cloudPendingOrRetired++;
     if((local||copy||c.cloudPending||c.cloudRetired)&&c.photoConsent!=='Granted')result.portraitsBlockedByCurrentReview++;
     if((embedded||active)&&c.photoConsent!=='Granted')result.portraitsWithoutProgressConsent++;
   }
   return result;
 }

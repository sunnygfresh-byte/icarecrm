// Preview-only manifest check. No document chunks, client records, media, or writes.
import {validateManifest} from './preflight.mjs';
const PROJECT='icare-crm';
const UID=/^[A-Za-z0-9_-]{1,128}$/;
export async function verifyCoachManifest({uid,token},fetcher=fetch){
  if(!UID.test(uid||'')||typeof token!=='string'||!/^[-\w]+\.[-\w]+\.[-\w]+$/.test(token)||token.length>3600)throw Error('Invalid verified session.');
  const url=`https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/users/${encodeURIComponent(uid)}/crm/current`;
  const get=(headers)=>fetcher(url,{method:'GET',headers,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
  // Stop if the unauthenticated request is not explicitly denied; never decode its body.
  const anonymous=await get({});
  if(![401,403].includes(anonymous.status)){
    await anonymous.body?.cancel().catch(()=>{});
    return {anonymousDenied:false,coachManifestCompatible:false,readyForRoster:false};
  }
  await anonymous.body?.cancel().catch(()=>{});
  const coach=await get({Authorization:'Bearer '+token});
  if(!coach.ok){await coach.body?.cancel().catch(()=>{});return {anonymousDenied:true,coachManifestCompatible:false,readyForRoster:false};}
  validateManifest(await coach.json());
  // This check cannot prove isolation from another authenticated user. Never enable the roster automatically.
  return {anonymousDenied:true,coachManifestCompatible:true,readyForRoster:false};
}

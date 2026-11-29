// Preview-only manifest check. No document chunks, client records, media, or writes.
import {validateManifest} from './preflight.mjs';
const PROJECT='icare-crm';
const UID=/^[A-Za-z0-9_-]{1,128}$/;
export async function verifyCoachManifest({uid,token},fetcher=fetch){
  if(!UID.test(uid||'')||typeof token!=='string'||!/^[-\w]+\.[-\w]+\.[-\w]+$/.test(token)||token.length>3600)throw Error('Invalid verified session.');
  const url=`https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/users/${encodeURIComponent(uid)}/crm/current`;
  const get=(headers)=>fetcher(url,{method:'GET',headers,redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(15000)});
  const report=(anonymousDenied,coachManifestCompatible,diagnostic)=>({anonymousDenied,coachManifestCompatible,readyForRoster:false,diagnostic});
  const discard=async response=>{try{await response.body?.cancel();}catch{}};
  let anonymous;
  try{anonymous=await get({});}catch{return report(false,false,'Anonymous Firestore request failed or timed out.');}
  if(![401,403].includes(anonymous.status)){
    await discard(anonymous);
    if(anonymous.ok)return report(false,false,'Anonymous request unexpectedly succeeded; verification stopped.');
    if(anonymous.status===404)return report(false,false,'Anonymous request returned not found; access denial not verified.');
    return report(false,false,'Anonymous Firestore response did not establish access denial.');
  }
  await discard(anonymous);
  let coach;
  try{coach=await get({Authorization:'Bearer '+token});}catch{return report(true,false,'Authenticated Firestore request failed or timed out.');}
  if(!coach.ok){
    await discard(coach);
    if(coach.status===401)return report(true,false,'Firestore rejected the authenticated token.');
    if(coach.status===403)return report(true,false,'Firestore denied coach workspace access.');
    if(coach.status===404)return report(true,false,'Coach workspace manifest not found at the expected path.');
    return report(true,false,'Firestore returned an unsuccessful response for the coach workspace.');
  }
  let manifest;
  try{manifest=await coach.json();}catch{return report(true,false,'Firestore returned an unreadable workspace metadata response.');}
  try{validateManifest(manifest);}catch{return report(true,false,'Workspace metadata did not match the supported format-1 manifest.');}
  return report(true,true,'Read-only workspace metadata check passed.');
}

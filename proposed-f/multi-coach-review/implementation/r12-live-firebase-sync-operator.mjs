// Explicit authorized local operator only. Creates only new synthetic records; never touches existing records or changes live rules.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash,randomBytes} from 'node:crypto';
import {resolve,join} from 'node:path';
import {initializeApp,applicationDefault,deleteApp} from 'firebase-admin/app';
import {project,safeId,fields,recordPaths,checkClaims,validateActors,clientReadExpected,checkReadStatus} from './r12-live-firebase-domain.mjs';
import {clientGroups,coachGroups,requiredFlags,recordPath,createWrite,revisionWrite,coachData,clientData,verifyFields} from './r12-live-sync-domain.mjs';
const [mode,folder]=process.argv.slice(2);
assert(mode==='VERIFY-R12-CREATE-ONLY-SYNTHETIC-SYNC'&&folder&&process.argv.length===4);
assert(!process.env.FIRESTORE_EMULATOR_HOST&&!process.env.FIREBASE_AUTH_EMULATOR_HOST);
const root=resolve(folder),sha=b=>createHash('sha256').update(b).digest('hex');
const m=JSON.parse(await readFile(join(root,'release-review-manifest.json'),'utf8'));
assert(m.status==='HOLD'&&m.releaseEligible===false&&m.targetProject===project&&m.targetPages==='icare-beta-v4-multi');
assert.match(m.sourceCommit,/^[a-f0-9]{40}$/);
assert.equal(sha(await readFile(join(root,'multi-coach-pages.REVIEW-ONLY.zip'))),m.archiveSHA256);
assert.equal(sha(await readFile(join(root,'candidate.rules'))),m.candidateRulesSHA256);
const chunks=[];let bytes=0;
for await(const chunk of process.stdin){const b=Buffer.from(chunk);bytes+=b.length;assert(bytes<=20000);chunks.push(b);}
let tokens;try{tokens=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw Error('Invalid local token input');}chunks.length=0;
assert.equal(Object.keys(tokens).sort().join(','),'clientA,clientB,coachA,coachB');
assert.equal(new Set(Object.values(tokens)).size,4);
const cred=applicationDefault(),app=initializeApp({projectId:project,credential:cred});
let stage='live environment preflight',count=0;
const request=async(url,token)=>fetch(url,{method:'GET',headers:token?{Authorization:'Bearer '+token}:{},redirect:'error',signal:AbortSignal.timeout(15000)});
const base='https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents/';
const read=async(token,path)=>{const r=await request(base+path,token);assert.equal(r.status,200);return r.json();};
try{
 const {access_token}=await cred.getAccessToken();
 const admin=async url=>{const r=await request(url,access_token);assert.equal(r.status,200);return r.json();};
 assert.equal((await admin('https://firebase.googleapis.com/v1beta1/projects/'+project)).projectId,project);
 assert.equal((await admin('https://cloudbilling.googleapis.com/v1/projects/'+project+'/billingInfo')).billingEnabled,false);
 const release=await admin('https://firebaserules.googleapis.com/v1/projects/'+project+'/releases/cloud.firestore');
 assert.match(release.rulesetName,/^projects\/icare-beta-v4\/rulesets\/[A-Za-z0-9_-]+$/);
 const rules=await admin('https://firebaserules.googleapis.com/v1/'+release.rulesetName);
 assert.equal(rules.source?.files?.length,1);
 assert.equal(sha(rules.source.files[0].content),m.candidateRulesSHA256,'Authorized candidate rules must already be active');
 stage='synthetic account verification';
 const actors={};
 for(const [name,token] of Object.entries(tokens)){
  const uid=checkClaims(token);
  const identity=await read(token,'icareV4Identities/'+uid);
  const role=name.startsWith('coach')?'coach':'client',tenant=fields(identity,'tenantId');
  assert.equal(fields(identity,'role'),role);assert.equal(fields(identity,'status'),'active');assert(safeId(tenant));
  const a={uid,role,tenant,token};actors[name]=a;
  if(role==='client'){
   const prefix='icareV4Tenants/'+tenant+'/';
   const account=await read(token,prefix+'accounts/'+uid),cid=fields(account,'clientId');
   assert(safeId(cid));assert.equal(fields(account,'uid'),uid);assert.equal(fields(account,'status'),'active');
   const reverse=await read(token,prefix+'clientAccountIndex/'+cid);
   assert.equal(fields(reverse,'uid'),uid);assert.equal(fields(reverse,'clientId'),cid);
   const profile=await read(token,prefix+'clients/'+cid+'/profile/current');
   assert.equal(fields(profile,'clientId'),cid);assert(/^Synthetic\b/i.test(fields(profile,'displayName')||''));
   a.cid=cid;a.permissions=await read(token,prefix+'clients/'+cid+'/permissions/current');
   const communication=await request(base+prefix+'clients/'+cid+'/communicationAccess/current',token);
   assert([200,404].includes(communication.status));
   a.communication=communication.status===200?await communication.json():null;
  }
 }
 validateActors(actors);

 // Validate every account and permission before the first write. Never enable flags.
 for(const suffix of ['A','B']){
  const a=actors['client'+suffix];
  for(const flag of requiredFlags)assert.equal(a.permissions?.fields?.[flag]?.booleanValue,true,'Dedicated fixture requires enabled '+flag);
  assert(a.communication?.fields?.read?.booleanValue===true&&a.communication?.fields?.send?.booleanValue===true,'Dedicated fixture requires existing messaging permission');
 }
 const nonce=randomBytes(12).toString('hex');
 const commit=async(actor,write,expected)=>{
  const res=await fetch(base.slice(0,-1)+':commit',{method:'POST',headers:{'Content-Type':'application/json',...(actor?{Authorization:'Bearer '+actor.token}:{})},body:JSON.stringify({writes:[write]}),redirect:'error',signal:AbortSignal.timeout(15000)});
  assert.equal(res.status,expected);count++;await res.body?.cancel();
 };
 const readRecord=async(actor,path,expected,data,managed=false)=>{
  const res=await request(base+path,actor?.token);assert.equal(res.status,expected);count++;
  if(expected===200)verifyFields(await res.json(),data,managed);else await res.body?.cancel();
 };
 let created=0,updated=0;
 for(const suffix of ['A','B']){
  const client=actors['client'+suffix],coach=actors['coach'+suffix],other=suffix==='A'?'B':'A';
  const foreignCoach=actors['coach'+other],foreignClient=actors['client'+other];
  const ids=Object.fromEntries([...coachGroups,...clientGroups].map(group=>[group,'synthetic-r12-'+nonce+'-'+group]));
  const path=group=>recordPath(client.tenant,client.cid,group,ids[group]);
  const verifyBoth=async(group,data,managed=false)=>{
   for(const a of [coach,client])await readRecord(a,path(group),200,data,managed);
   for(const a of [foreignCoach,foreignClient,null])await readRecord(a,path(group),403);
  };
  for(const group of coachGroups){
   stage='create and persist synthetic '+group;
   const data=coachData(group,coach.uid,client.cid),p=path(group);
   await commit(coach,createWrite(p,data,true),200);created++;
   await verifyBoth(group,data,true);
   stage='revise and persist synthetic '+group;
   const title=data.title+' revised';
   await commit(coach,revisionWrite(p,title,2),200);updated++;
   await verifyBoth(group,{...data,title,revision:2},true);
   // Stale revision, non-Coach and foreign Coach may not change this new fixture.
   await commit(coach,revisionWrite(p,'Synthetic stale update',2),403);
   await commit(client,revisionWrite(p,'Synthetic unauthorized update',2),403);
   await commit(foreignCoach,revisionWrite(p,'Synthetic foreign update',2),403);
  }
  for(const group of clientGroups){
   stage='create and persist synthetic '+group;
   const data=clientData(group,client.uid,client.cid,ids.workouts),p=path(group);
   await commit(client,createWrite(p,data),200);created++;
   await verifyBoth(group,data);
   const foreignPath=recordPath(client.tenant,client.cid,group,ids[group]+'-denied');
   const forged={...data,createdByUid:foreignClient.uid};
   await commit(foreignClient,createWrite(foreignPath,forged),403);
   await commit(null,createWrite(foreignPath,data),403);
  }
 }
 stage='recheck active rules';
 const after=await admin('https://firebaserules.googleapis.com/v1/projects/'+project+'/releases/cloud.firestore');
 assert.equal(after.rulesetName,release.rulesetName);
 assert.equal(created,20);assert.equal(updated,6);assert.equal(count,202);
 const evidence={scope:'actual Firebase create-only synthetic fixtures and revision updates; direct REST, not browser sync',sourceCommit:m.sourceCommit,archiveSHA256:m.archiveSHA256,candidateRulesSHA256:m.candidateRulesSHA256,synchronization:'PASS',assertions:count,created,updated,syntheticFixturesRetained:true,releaseEligible:false,deployment:'NOT EXECUTED'};
 await writeFile(join(root,'live-firebase-sync-evidence.json'),JSON.stringify(evidence,null,2)+'\n',{flag:'wx',mode:0o600});
 console.log(JSON.stringify(evidence));
}catch(e){console.error('BLOCKED at '+stage+' ('+(e?.name||'Error')+'). Only dedicated synthetic records may have been created; inspect locally. No deployment or rules change.');process.exitCode=1;}
finally{await deleteApp(app);}

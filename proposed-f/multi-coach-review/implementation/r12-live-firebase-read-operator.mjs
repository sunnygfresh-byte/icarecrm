// Local operator only; read-only actual Firebase verification. No provider writes.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,join} from 'node:path';
import {initializeApp,applicationDefault,deleteApp} from 'firebase-admin/app';
import {project,safeId,fields,recordPaths,checkClaims,validateActors,clientReadExpected,checkReadStatus} from './r12-live-firebase-domain.mjs';
const [mode,folder]=process.argv.slice(2);
assert(mode==='VERIFY-R12-DEDICATED-SYNTHETIC-READS'&&folder&&process.argv.length===4);
assert(!process.env.FIRESTORE_EMULATOR_HOST&&!process.env.FIREBASE_AUTH_EMULATOR_HOST);
const root=resolve(folder),sha=b=>createHash('sha256').update(b).digest('hex');
const m=JSON.parse(await readFile(join(root,'release-review-manifest.json'),'utf8'));
assert(m.status==='HOLD'&&m.releaseEligible===false&&m.targetProject===project&&m.targetPages==='icare-beta-v4-multi');
assert.match(m.sourceCommit,/^[a-f0-9]{40}$/);
assert.equal(sha(await readFile(join(root,'multi-coach-pages.REVIEW-ONLY.zip'))),m.archiveSHA256);
assert.equal(sha(await readFile(join(root,'candidate.rules'))),m.candidateRulesSHA256);
const chunks=[];let bytes=0;
for await(const chunk of process.stdin){const b=Buffer.from(chunk);bytes+=b.length;assert(bytes<=20000);chunks.push(b);}
const tokens=JSON.parse(Buffer.concat(chunks).toString('utf8'));chunks.length=0;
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
 const confirmed={coach:0,client:0};
 for(const suffix of ['A','B']){
  const client=actors['client'+suffix],coach=actors['coach'+suffix],other=suffix==='A'?'B':'A';
  const foreignCoach=actors['coach'+other],foreignClient=actors['client'+other];
  const prefix='icareV4Tenants/'+client.tenant+'/clients/'+client.cid+'/';
  for(const [path,flag,collection] of recordPaths){
   stage='synthetic record authorization '+path.split('/')[0];
   for(const [actor,allowed] of [[coach,true],[client,clientReadExpected(flag,client.permissions,client.communication)],[foreignCoach,false],[foreignClient,false],[null,false]]){
    const res=await request(base+prefix+path+(collection?'?pageSize=1':''),actor?.token);
    const confirmedAccess=checkReadStatus(res.status,allowed,collection);count++;
    if(confirmedAccess&&actor){confirmed[actor.role]++;}
    // No actual record contents are retained or printed.
    await res.body?.cancel();
   }
  }
  stage='identity and account isolation';
  for(const [actor,path] of [[foreignCoach,'icareV4Identities/'+client.uid],[foreignClient,'icareV4Tenants/'+client.tenant+'/accounts/'+client.uid],[null,'icareV4Identities/'+client.uid]]){
   const res=await request(base+path,actor?.token);checkReadStatus(res.status,false,false);await res.body?.cancel();count++;
  }
 }
 // Detect concurrent rules change during the run, never alter active rules.
 stage='recheck active candidate rules';
 const after=await admin('https://firebase.googleapis.com/v1/projects/'+project+'/releases/cloud.firestore');
 assert.equal(after.rulesetName,release.rulesetName);
 const evidence={scope:'actual Firebase read-only synthetic access; no writes or hosted browser verification',sourceCommit:m.sourceCommit,archiveSHA256:m.archiveSHA256,candidateRulesSHA256:m.candidateRulesSHA256,readAuthorization:'PASS',assertions:count,authorizedResponses:confirmed,releaseEligible:false,deployment:'NOT EXECUTED'};
 await writeFile(join(root,'live-firebase-read-evidence.json'),JSON.stringify(evidence,null,2)+'\n',{flag:'wx',mode:0o600});
 console.log(JSON.stringify(evidence));
}catch(e){console.error('BLOCKED at '+stage+' ('+(e?.name||'Error')+'). No provider writes performed.');process.exitCode=1;}
finally{await deleteApp(app);}

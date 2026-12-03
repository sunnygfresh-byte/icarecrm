// Explicit local operator execution only. Uses the exact packaged Worker with real authorized providers.
// Never log tokens, rules, identities or provider credentials. Never deploy or change rules.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {resolve,join} from 'node:path';
import {initializeApp,applicationDefault,deleteApp} from 'firebase-admin/app';
import {syntheticFiles} from './r12-live-media-fixtures.mjs';
const [mode,folder]=process.argv.slice(2);
assert(mode==='VERIFY-R12-DEDICATED-SYNTHETIC-MEDIA'&&folder&&process.argv.length===4,'Explicit synthetic verification command and private review folder required');
assert(!process.env.FIRESTORE_EMULATOR_HOST&&!process.env.FIREBASE_AUTH_EMULATOR_HOST,'No emulators in live verification');
const project='icare-beta-v4',origin='https://icare-beta-v4-multi.pages.dev';
const sha=b=>createHash('sha256').update(b).digest('hex');
const root=resolve(folder),archive=join(root,'multi-coach-pages.REVIEW-ONLY.zip');
const m=JSON.parse(await readFile(join(root,'release-review-manifest.json'),'utf8'));
assert(m.status==='HOLD'&&m.releaseEligible===false&&m.targetProject===project&&m.targetPages==='icare-beta-v4-multi');
assert.match(m.sourceCommit,/^[a-f0-9]{40}$/);
assert.equal(sha(await readFile(archive)),m.archiveSHA256);
assert.equal(sha(await readFile(join(root,'candidate.rules'))),m.candidateRulesSHA256);
const extraction=spawnSync(process.env.ICARE_PYTHON||'python',['-c','import sys,zipfile;sys.stdout.buffer.write(zipfile.ZipFile(sys.argv[1]).read("_worker.js"))',archive],{maxBuffer:20_000_000});
assert.equal(extraction.status,0);assert.equal(sha(extraction.stdout),m.pages['_worker.js']);
const workerCode=extraction.stdout.toString('utf8');
assert(!workerCode.includes('synthetic-offline-only')&&!workerCode.includes('__BETA_FIREBASE_WEB_KEY__'));
const worker=(await import('data:text/javascript;base64,'+extraction.stdout.toString('base64'))).default;
const env=Object.fromEntries(['CLOUDINARY_CLOUD_NAME','CLOUDINARY_API_KEY','CLOUDINARY_API_SECRET'].map(k=>[k,process.env[k]]));
assert(Object.values(env).every(x=>typeof x==='string'&&x.trim()),'Use existing authorized local provider environment');
const chunks=[];let inputSize=0;
for await(const part of process.stdin){
 const b=Buffer.from(part);inputSize+=b.length;
 if(inputSize>20000)throw Error('Synthetic token input too large');
 chunks.push(b);
}
let input;try{input=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw Error('Invalid local token JSON');}
chunks.length=0;
assert(input&&Object.keys(input).sort().join(',')==='clientA,clientB,coachA,coachB');
for(const v of Object.values(input))assert(typeof v==='string'&&/^[\w.-]{1,4096}$/.test(v),'Provide short-lived ID tokens from the dedicated synthetic operator accounts through stdin only');
assert.equal(new Set(Object.values(input)).size,4);
const cred=applicationDefault(),app=initializeApp({projectId:project,credential:cred});
let step='read-only live environment preflight';
try{
 const {access_token}=await cred.getAccessToken();
 const adminGet=async url=>{const r=await fetch(url,{headers:{Authorization:'Bearer '+access_token},redirect:'error',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Admin read failed');return r.json();};
 assert.equal((await adminGet('https://firebase.googleapis.com/v1beta1/projects/'+project)).projectId,project);
 assert.equal((await adminGet('https://cloudbilling.googleapis.com/v1/projects/'+project+'/billingInfo')).billingEnabled,false);
 const release=await adminGet('https://firebaserules.googleapis.com/v1/projects/'+project+'/releases/cloud.firestore');
 assert.match(release.rulesetName,/^projects\/icare-beta-v4\/rulesets\/[A-Za-z0-9_-]+$/);
 const active=await adminGet('https://firebaserules.googleapis.com/v1/'+release.rulesetName);
 assert.equal(active.source?.files?.length,1);
 assert.equal(sha(active.source.files[0].content),m.candidateRulesSHA256,'Candidate rules must already be authorized and active; this runner never changes them');
 const read=async(token,path)=>{const r=await fetch('https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents/'+path,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Synthetic identity read denied');return(await r.json()).fields;};
 const str=(d,k)=>d?.[k]?.stringValue;
 const bool=(d,k)=>d?.[k]?.booleanValue;
 const safe=/^synthetic-[A-Za-z0-9_-]{1,89}$/;
 const actors={};
 for(const [name,token] of Object.entries(input)){
  step='verify dedicated synthetic identities';
  const claims=JSON.parse(Buffer.from(token.split('.')[1],'base64url'));
  assert(claims.aud===project&&claims.iss==='https://securetoken.google.com/'+project&&claims.exp>Math.floor(Date.now()/1000)&&claims.email_verified===true);
  assert(safe.test(claims.sub),'Only dedicated synthetic UID namespace accepted');
  const d=await read(token,'icareV4Identities/'+claims.sub);
  const role=name.startsWith('coach')?'coach':'client',tenant=str(d,'tenantId');
  assert.equal(str(d,'role'),role);assert.equal(str(d,'status'),'active');assert(safe.test(tenant));
  const a={token,uid:claims.sub,tenant,role};
  if(role==='client'){
   const account=await read(token,'icareV4Tenants/'+tenant+'/accounts/'+a.uid);
   const cid=str(account,'clientId');assert(safe.test(cid));assert.equal(str(account,'uid'),a.uid);assert.equal(str(account,'status'),'active');
   const reverse=await read(token,'icareV4Tenants/'+tenant+'/clientAccountIndex/'+cid);
   assert.equal(str(reverse,'uid'),a.uid);assert.equal(str(reverse,'clientId'),cid);
   const profile=await read(token,'icareV4Tenants/'+tenant+'/clients/'+cid+'/profile/current');
   assert.equal(str(profile,'clientId'),cid);assert(/^Synthetic\b/i.test(str(profile,'displayName')||''));
   a.cid=cid;a.permissions=await read(token,'icareV4Tenants/'+tenant+'/clients/'+cid+'/permissions/current');
  }
  actors[name]=a;
 }
 assert.equal(actors.coachA.tenant,actors.clientA.tenant);assert.equal(actors.coachB.tenant,actors.clientB.tenant);
 assert.notEqual(actors.coachA.tenant,actors.coachB.tenant);assert.notEqual(actors.clientA.cid,actors.clientB.cid);
 const cid=actors.clientA.cid;
 const call=(kind,suffix,actor,method='GET',body,mime,from=origin)=>worker.fetch(new Request(origin+'/api/media/'+cid+'/'+kind+(suffix?'/'+suffix:''),{method,headers:{...(actor?{Authorization:'Bearer '+actor.token}:{}),...(method==='POST'?{Origin:from}:{}),...(mime?{'Content-Type':mime}:{})},body}),env);
 const status=async(p,expected)=>{const r=await p;assert.equal(r.status,expected);return r;};
 for(const f of syntheticFiles()){
  const {kind,mime,bytes,upload,read:readPermission}=f,id=sha(bytes);
  const a=actors.clientA,c=actors.coachA;
  assert(bool(a.permissions,upload)===true&&bool(a.permissions,readPermission)===true,'Dedicated test account needs existing upload/read permission');
  step=kind+' initial consent and isolation';
  const initial=await(await status(call(kind,'consent',a),200)).json();assert.equal(initial.granted,false,'Use dedicated test account with consent initially off');
  await status(call(kind,id,null),403);
  await status(call(kind,id,actors.coachB),403);
  await status(call(kind,id,actors.clientB),403);
  await status(call(kind,id,a,'POST',bytes,mime),403);
  let revokeNeeded=false;
  try{
   step=kind+' grant consent';
   await status(call(kind,'consent',c,'POST','true','application/json'),403);
   revokeNeeded=true;
   await status(call(kind,'consent',a,'POST','true','application/json'),204);
   assert.equal((await(await status(call(kind,'consent',a),200)).json()).granted,true);
   step=kind+' actual Cloudinary upload';
   await status(call(kind,id,a,'POST',bytes,mime,'https://invalid.example'),403);
   await status(call(kind,id,a,'POST',bytes,mime),204);
   step=kind+' actual private retrieval and listing';
   for(const actor of [a,c]){
    const r=await status(call(kind,id,actor),200);assert.equal(r.headers.get('Content-Type'),mime);assert.equal(r.headers.get('Cache-Control'),'private, no-store');
    assert.equal(sha(Buffer.from(await r.arrayBuffer())),id,'Provider bytes differ from uploaded file');
    const list=await(await status(call(kind,'',actor),200)).json();assert(list.items.includes(id));
   }
   for(const actor of [null,actors.coachB,actors.clientB])await status(call(kind,id,actor),403);
  }finally{
   if(revokeNeeded){
    const failedStep=step;
    step=kind+' withdraw consent';
    await status(call(kind,'consent',a,'POST','false','application/json'),204);
    assert.equal((await(await status(call(kind,'consent',a),200)).json()).granted,false);
    step=failedStep;
   }
  }
  step=kind+' verify access denied after withdrawal';
  for(const actor of [a,c]){
   await status(call(kind,id,actor),403);await status(call(kind,'',actor),403);
  }
  await status(call(kind,id,a,'POST',bytes,mime),403);
  console.log('PASS actual provider '+kind+' upload/retrieval/listing and consent revocation; synthetic asset retained for authorized cleanup');
 }
 console.log(JSON.stringify({scope:'local execution of exact packaged Worker against real authorized Firebase and Cloudinary',sourceCommit:m.sourceCommit,archiveSHA256:m.archiveSHA256,candidateRulesSHA256:m.candidateRulesSHA256,mediaConsent:'PASS',deployment:'NOT TESTED',releaseEligible:false}));
}catch(e){console.error('BLOCKED at '+step+' ('+(e?.name||'Error')+'). No approval or deployment performed. Verify synthetic consent is off before retrying.');process.exitCode=1;}
finally{await deleteApp(app);}

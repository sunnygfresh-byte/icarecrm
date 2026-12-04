// Read-only, owner-local activation prerequisites. No rule activation, writes or deployment.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const PROJECT='icare-beta-v4',SOURCE='41982ac855a4744eee1239e3541dc732c5c20c2a';
const REGISTRY='icareR12AcceptanceTenants';
const safe=x=>typeof x==='string'&&/^synthetic-[A-Za-z0-9_-]{1,89}$/.test(x);
const hash=b=>createHash('sha256').update(b).digest('hex');
const required=['viewProfile','viewPrograms','viewWorkouts','viewCalendar','logTraining','viewProgress','viewCheckins','submitCheckins','recordMeasurements','viewNutrition','logNutrition','requestAppointment','viewSharedNotes','submitNotes','uploadPhotos','viewPhotos','uploadDocuments','viewResources'];
export function inventory(rows){
 const groups=new Map();
 for(const row of rows){
  if(!safe(row.tenantId))continue;
  const g=groups.get(row.tenantId)||{tenant:row.tenantId,total:0,activeCoach:0,activeClient:0,nonSyntheticUid:0};
  g.total++;
  if(!safe(row.uid))g.nonSyntheticUid++;
  if(row.status==='active'&&row.role==='coach')g.activeCoach++;
  if(row.status==='active'&&row.role==='client')g.activeClient++;
  groups.set(row.tenantId,g);
 }
 return [...groups.values()].sort((a,b)=>a.tenant.localeCompare(b.tenant)).map(g=>({...g,pairShape:g.total===2&&g.activeCoach===1&&g.activeClient===1&&g.nonSyntheticUid===0}));
}
export function checkMemberships(rows){
 assert.equal(rows.length,4,'Exactly four dedicated identities required');
 const groups=new Map();
 for(const row of rows){
  assert(safe(row.uid)&&safe(row.tenantId)&&['coach','client'].includes(row.role)&&row.status==='active','Unexpected dedicated identity');
  const group=groups.get(row.tenantId)||[];group.push(row);groups.set(row.tenantId,group);
 }
 assert.equal(new Set(rows.map(x=>x.uid)).size,4);assert.equal(groups.size,2);
 for(const g of groups.values())assert.deepEqual(g.map(x=>x.role).sort(),['client','coach']);
 return [...groups.entries()].sort(([a],[b])=>a.localeCompare(b));
}
export function checkFixture({uid,account,index,profile,permissions,communication,cid,roster,indexCount,clientRoots,consents}){
 assert(safe(uid)&&safe(cid),'Non-synthetic fixture identifier');
 assert.equal(roster,1,'Unexpected roster size');assert.equal(indexCount,1,'Unexpected account index size');
 assert.deepEqual(clientRoots,[cid],'Unexpected client roots');
 assert(account?.uid===uid&&account?.clientId===cid&&account?.status==='active');
 assert(index?.uid===uid&&index?.clientId===cid);
 assert(profile?.clientId===cid&&/^Synthetic\b/i.test(profile.displayName||''));
 const missing=required.filter(k=>permissions?.[k]!==true);
 if(communication?.read!==true||communication?.send!==true)missing.push('communicationReadSend');
 assert(consents.every(c=>!c||c.granted===false),'Consent must initially be off');
 return missing;
}
async function main(){
 const [mode,batchArg,reviewArg,...selected]=process.argv.slice(2);
 assert(batchArg&&reviewArg);
 assert(mode==='LIST-SCOPED-SYNTHETIC-TENANTS'&&selected.length===0||mode==='CHECK-SCOPED-LIVE-PREREQUISITES'&&selected.length===2&&selected.every(safe)&&new Set(selected).size===2,'Choose two explicitly identified synthetic tenants or run inventory first');
 assert(!process.env.FIRESTORE_EMULATOR_HOST&&!process.env.FIREBASE_AUTH_EMULATOR_HOST);
 const batch=resolve(batchArg),review=resolve(reviewArg);
 assert(review.startsWith(batch+ (process.platform==='win32'?'\\':'/')));
 const packageRoot=join(batch,'source','proposed-f');
 const m=JSON.parse(await readFile(join(review,'release-review-manifest.json'),'utf8'));
 const e=JSON.parse(await readFile(join(review,'scoped-rules-emulator-evidence.json'),'utf8'));
 assert(m.sourceCommit===SOURCE&&m.targetProject===PROJECT&&m.targetPages==='icare-beta-v4-multi'&&m.status==='HOLD'&&m.releaseEligible===false);
 assert.equal(m.rulesScope,'administrator-only tenant registry; synthetic acceptance only');
 for(const [file,key] of [['candidate.rules','candidateRulesSHA256'],['previous.rules','previousRulesSHA256'],['multi-coach-pages.REVIEW-ONLY.zip','archiveSHA256']])assert.equal(hash(await readFile(join(review,file))),m[key]);
 for(const k of ['sourceCommit','archiveSHA256','candidateRulesSHA256','previousRulesSHA256','scopeGeneratorSHA256'])assert.equal(e[k],m[k]);
 assert(e.releaseEligible===false&&e.suites?.length===8&&e.suites.every(s=>s.status==='PASS'&&s.rulesSHA256===m.candidateRulesSHA256));
 console.log('PASS: exact scoped candidate, archive and eight emulator evidence entries.');
 const require=createRequire(join(packageRoot,'package.json'));
 const {initializeApp,applicationDefault,deleteApp}=require('firebase-admin/app');
 const {getFirestore}=require('firebase-admin/firestore');
 const {getAuth}=require('firebase-admin/auth');
 const credential=applicationDefault(),app=initializeApp({projectId:PROJECT,credential});
 try{
  const token=(await credential.getAccessToken()).access_token;
  const get=async url=>{const r=await fetch(url,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(15000)});assert(r.ok,'Google read-only API HTTP '+r.status);return r.json()};
  assert.equal((await get('https://firebase.googleapis.com/v1beta1/projects/'+PROJECT)).projectId,PROJECT);
  assert.equal((await get('https://cloudbilling.googleapis.com/v1/projects/'+PROJECT+'/billingInfo')).billingEnabled,false);
  const release=await get('https://firebaserules.googleapis.com/v1/projects/'+PROJECT+'/releases/cloud.firestore');
  assert.match(release.rulesetName,/^projects\/icare-beta-v4\/rulesets\/[A-Za-z0-9_-]+$/);
  const rules=await get('https://firebaserules.googleapis.com/v1/'+release.rulesetName);
  assert.equal(rules.source?.files?.length,1);assert.equal(hash(rules.source.files[0].content),m.previousRulesSHA256,'Live baseline changed');
  console.log('PASS: beta project, billing disabled, active recovery rules match.');
  const db=getFirestore(app),auth=getAuth(app);
  const registry=await db.collection(REGISTRY).limit(1).get();
  assert(registry.empty,'Registry is not empty; reconcile prior entries before activation');
  const identities=db.collection('icareV4Identities');
  if(mode==='LIST-SCOPED-SYNTHETIC-TENANTS'){
   const ids=await identities.where('tenantId','>=','synthetic-').where('tenantId','<','synthetic.').select('tenantId','role','status').limit(101).get();
   assert(ids.size<=100,'Synthetic inventory exceeds 100 identities; explicit tenant IDs required');
   console.log('Synthetic identity count: '+ids.size);
   const rows=inventory(ids.docs.map(d=>({...d.data(),uid:d.id})));
   for(const row of rows)console.log(JSON.stringify(row));
   console.log('INVENTORY ONLY - HOLD. No tenant selected or registered; no rules or records changed.');
   return;
  }
  const rows=[];
  for(const tenant of selected){
   const snap=await identities.where('tenantId','==',tenant).limit(3).get();
   assert.equal(snap.size,2,'Selected tenant must contain exactly two identities');
   rows.push(...snap.docs.map(d=>({...d.data(),uid:d.id})));
  }
  const groups=checkMemberships(rows);
  const missing=[];
  let index=0;
  for(const [tenant,actors] of groups){
   index++;
   for(const a of actors){const u=await auth.getUser(a.uid);assert(u.emailVerified&&!u.disabled&&u.email,'Synthetic Auth account not ready')}
   const membership=await db.collection('icareV4Identities').where('tenantId','==',tenant).limit(3).get();
   assert.equal(membership.size,2,'Unexpected additional membership');
   const client=actors.find(a=>a.role==='client'),root=db.collection('icareV4Tenants').doc(tenant);
   const roster=await root.collection('accounts').limit(2).get(),indexes=await root.collection('clientAccountIndex').limit(2).get();
   const account=(await root.collection('accounts').doc(client.uid).get()).data(),cid=account?.clientId;
   assert(safe(cid),'Unexpected client mapping');
   const prefix=root.collection('clients').doc(cid);
   const [profile,permissions,communication,reverse,photo,document,roots]=await Promise.all([
    prefix.collection('profile').doc('current').get(),prefix.collection('permissions').doc('current').get(),prefix.collection('communicationAccess').doc('current').get(),root.collection('clientAccountIndex').doc(cid).get(),prefix.collection('privateMediaConsent').doc('client-photo').get(),prefix.collection('privateMediaConsent').doc('client-document').get(),root.collection('clients').listDocuments()
   ]);
   const absent=checkFixture({uid:client.uid,cid,account,index:reverse.data(),profile:profile.data(),permissions:permissions.data(),communication:communication.data(),roster:roster.size,indexCount:indexes.size,clientRoots:roots.map(x=>x.id).sort(),consents:[photo.data(),document.data()]});
   missing.push(...absent.map(x=>'tenant '+index+': '+x));
  }
  const after=await get('https://firebaserules.googleapis.com/v1/projects/'+PROJECT+'/releases/cloud.firestore');
  assert.equal(after.rulesetName,release.rulesetName,'Concurrent rules change');
  console.log('PASS: exactly two dedicated synthetic coach/client pairs; no registered acceptance tenants.');
  if(missing.length)console.log('PENDING permission flags: '+missing.join(', '));
  else console.log('PASS: required synthetic permission flags and initially-off consent.');
  const evidence={status:'HOLD',scope:'read-only live activation prerequisites; no rules or records changed',sourceCommit:SOURCE,archiveSHA256:m.archiveSHA256,candidateRulesSHA256:m.candidateRulesSHA256,previousRulesSHA256:m.previousRulesSHA256,selectedSyntheticTenants:groups.map(([tenant])=>tenant),verifiedSyntheticTenants:2,verifiedSyntheticAccounts:4,registryEmpty:true,missingPermissions:missing,liveActivation:'NOT EXECUTED',credentialSignIn:'NOT TESTED',cloudinary:'NOT TESTED',releaseEligible:false};
  await writeFile(join(review,'live-activation-prerequisites.HOLD.json'),JSON.stringify(evidence,null,2)+'\n',{flag:'wx',mode:0o600});
  console.log('READ-ONLY PREFLIGHT COMPLETE - HOLD. No rules activated. Fresh sign-ins and Cloudinary credential validation remain.');
 }finally{await deleteApp(app);}
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1]))main().catch(e=>{console.error('BLOCKED: '+(e instanceof assert.AssertionError?String(e.message).split('\n')[0]:'read-only preflight could not complete')+'. No live mutation.');process.exitCode=1;});

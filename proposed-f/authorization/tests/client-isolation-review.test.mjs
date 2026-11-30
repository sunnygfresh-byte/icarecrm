// Synthetic Firestore emulator only. Never use real accounts or workspace data.
import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,collection,getDocFromServer,getDocsFromServer,setDoc,updateDoc,deleteDoc,serverTimestamp} from 'firebase/firestore';
import {preset} from '../policy.mjs';

let env;
const projectId='demo-icare-v4';
const ids=['a','b'];
const uid=c=>'isolation-user-'+c;
const cid=c=>'isolation-client-'+c;
const db=(u,verified=true)=>env.authenticatedContext(u,{email_verified:verified}).firestore();
const ref=(d,c,kind,id='sample')=>doc(d,'clients',cid(c),kind,id);
const account=(d,c)=>doc(d,'accounts',uid(c));
const index=(d,c)=>doc(d,'clientAccountIndex',cid(c));
const singleton=['profile','contact','permissions','communicationAccess','photoConsent'];
const modules=['programs','workouts','calendar','trainingLogs','messages','checkins','checkinReviews','measurements','photoUploads','documentUploads'];
const full=preset('Full Coaching Client');
const identity=(c)=>({clientId:cid(c),createdByUid:uid(c),createdAt:serverTimestamp()});
const actual=(c)=>({
  profile:{clientId:cid(c),displayName:'Fictional '+c,program:'Demo',startDate:'2026-01-01'},
  contact:{clientId:cid(c),phone:'',goal:'Fictional',updatedAt:new Date()},
  permissions:{...full},
  communicationAccess:{read:true,send:true},
  photoConsent:{granted:true,updatedAt:new Date()}
});
const payloads=c=>({
 trainingLogs:{...identity(c),workoutId:'sample',reps:8,weightKg:15,rpe:7},
 messages:{...identity(c),senderRole:'client',text:'Synthetic message'},
 checkins:{...identity(c),energy:8,reflection:'Synthetic',pain:''},
 measurements:{...identity(c),weightKg:75},
 photoUploads:{...identity(c),filename:'test.jpg',mime:'image/jpeg',base64:'/9j/'},
 documentUploads:{...identity(c),filename:'test.pdf',mime:'application/pdf',base64:'JVBERi0xLjQ='}
});
async function denied(p){const e=await assertFails(p);assert.equal(e.code,'permission-denied');}
before(async()=>{
 if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080')throw Error('Local emulator required');
 env=await initializeTestEnvironment({projectId,firestore:{rules:readFileSync(new URL('../firestore.emulator.rules',import.meta.url),'utf8')}});
 await env.clearFirestore();
 await env.withSecurityRulesDisabled(async ctx=>{
  const d=ctx.firestore();
  for(const c of ids){
   await setDoc(account(d,c),{uid:uid(c),clientId:cid(c),status:'active',createdAt:new Date(),updatedAt:new Date()});
   await setDoc(index(d,c),{uid:uid(c),clientId:cid(c)});
   for(const [kind,data] of Object.entries(actual(c)))await setDoc(ref(d,c,kind,'current'),data);
   for(const kind of modules)await setDoc(ref(d,c,kind),{clientId:cid(c),marker:'synthetic-'+c});
   await setDoc(doc(d,'adminClients',cid(c),'privateNotes','sample'),{text:'Synthetic private note'});
  }
  await setDoc(doc(d,'users','demo-coach','crm','current'),{marker:'Synthetic legacy workspace'});
 });
});
after(async()=>{await env?.cleanup();});

test('two active clients: own records readable, other client reads and queries denied; coach reads both',async()=>{
 const coach=db('demo-coach');
 for(const c of ids){
  const d=db(uid(c)),other=c==='a'?'b':'a';
  for(const kind of singleton){
   assert.equal((await assertSucceeds(getDocFromServer(ref(d,c,kind,'current')))).exists(),true);
   await denied(getDocFromServer(ref(d,other,kind,'current')));
   assert.equal((await assertSucceeds(getDocFromServer(ref(coach,c,kind,'current')))).exists(),true);
  }
  for(const kind of modules){
   assert.equal((await assertSucceeds(getDocFromServer(ref(d,c,kind)))).exists(),true);
   assert.equal((await assertSucceeds(getDocsFromServer(collection(d,'clients',cid(c),kind)))).size,1);
   await denied(getDocFromServer(ref(d,other,kind)));
   await denied(getDocsFromServer(collection(d,'clients',cid(other),kind)));
   assert.equal((await assertSucceeds(getDocFromServer(ref(coach,c,kind)))).exists(),true);
  }
  await denied(getDocFromServer(account(d,other)));
  await denied(getDocFromServer(index(d,other)));
  await denied(getDocsFromServer(collection(d,'accounts')));
  await denied(getDocsFromServer(collection(d,'clientAccountIndex')));
  await denied(getDocFromServer(doc(d,'adminClients',cid(c),'privateNotes','sample')));
  assert.equal((await assertSucceeds(getDocFromServer(doc(coach,'adminClients',cid(c),'privateNotes','sample')))).exists(),true);
  await denied(getDocFromServer(doc(d,'users','demo-coach','crm','current')));
 }
});

test('own authorized submissions succeed; foreign creates, edits, deletes, role spoofing and permission escalation denied',async()=>{
 for(const c of ids){
  const d=db(uid(c)),other=c==='a'?'b':'a';
  const contact={clientId:cid(c),phone:'555-0100',goal:'Synthetic edit',updatedAt:serverTimestamp()};
  await assertSucceeds(setDoc(ref(d,c,'contact','current'),contact));
  await denied(setDoc(ref(d,other,'contact','current'),{...contact,clientId:cid(other)}));
  await denied(setDoc(ref(d,c,'contact','current'),{...contact,clientId:cid(other)}));
  for(const [kind,data] of Object.entries(payloads(c))){
   await assertSucceeds(setDoc(ref(d,c,kind,'own-new'),data));
   await denied(setDoc(ref(d,other,kind,'foreign-new'),{...data,clientId:cid(other)}));
   await denied(updateDoc(ref(d,c,kind,'own-new'),{extra:'tamper'}));
   await denied(deleteDoc(ref(d,c,kind,'own-new')));
  }
  await denied(setDoc(ref(d,c,'messages','spoof'),{...payloads(c).messages,senderRole:'coach'}));
  await denied(updateDoc(account(d,c),{clientId:cid(other),updatedAt:serverTimestamp()}));
  await denied(updateDoc(ref(d,c,'permissions','current'),{uploadPhotos:false}));
  await denied(setDoc(ref(d,c,'photoConsent','current'),{granted:false,updatedAt:serverTimestamp()}));
  for(const kind of ['profile','programs','workouts','calendar','checkinReviews']){
   const id=kind==='profile'?'current':'sample';
   await denied(updateDoc(ref(d,c,kind,id),{marker:'unauthorized'}));
  }
 }
});

test('anonymous, unknown and unverified identities denied; suspension, mismatched association and consent revocation enforced on fresh reads',async()=>{
 const coach=db('demo-coach'),a=db(uid('a')),b=db(uid('b'));
 for(const d of [env.unauthenticatedContext().firestore(),db('unknown-synthetic'),db(uid('a'),false)]){
  for(const kind of ['profile','messages','photoUploads'])await denied(getDocFromServer(ref(d,'a',kind,kind==='profile'?'current':'sample')));
 }
 await assertSucceeds(updateDoc(account(coach,'a'),{status:'suspended',updatedAt:serverTimestamp()}));
 for(const kind of singleton.concat(modules))await denied(getDocFromServer(ref(a,'a',kind,singleton.includes(kind)?'current':'sample')));
 await denied(setDoc(ref(a,'a','messages','suspended'),payloads('a').messages));
 assert.equal((await assertSucceeds(getDocFromServer(ref(b,'b','profile','current')))).exists(),true);
 await assertSucceeds(updateDoc(account(coach,'a'),{status:'active',updatedAt:serverTimestamp()}));
 await env.withSecurityRulesDisabled(async ctx=>{await updateDoc(index(ctx.firestore(),'a'),{uid:uid('b')});});
 await denied(getDocFromServer(ref(a,'a','profile','current')));
 await denied(getDocFromServer(ref(b,'a','profile','current')));
 await env.withSecurityRulesDisabled(async ctx=>{await updateDoc(index(ctx.firestore(),'a'),{uid:uid('a')});});
 await assertSucceeds(getDocFromServer(ref(a,'a','profile','current')));
 await assertSucceeds(updateDoc(ref(coach,'a','photoConsent','current'),{granted:false,updatedAt:serverTimestamp()}));
 await denied(getDocFromServer(ref(a,'a','photoUploads')));
 await denied(getDocFromServer(ref(coach,'a','photoUploads')));
 await denied(setDoc(ref(a,'a','photoUploads','withdrawn'),payloads('a').photoUploads));
 await assertSucceeds(getDocFromServer(ref(b,'b','photoUploads')));
 await assertSucceeds(updateDoc(ref(coach,'a','permissions','current'),{viewCalendar:false}));
 await denied(getDocsFromServer(collection(a,'clients',cid('a'),'calendar')));
 await assertSucceeds(getDocFromServer(ref(b,'b','calendar')));
});

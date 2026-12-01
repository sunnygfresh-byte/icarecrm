// Isolated composition test only. Never deploy the generated rules.
import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,getDoc,setDoc,updateDoc,deleteDoc,collection,getDocs,serverTimestamp,Bytes} from 'firebase/firestore';
import {preset} from '../../authorization/policy.mjs';
let env;
const coach='synthetic-coach',a='synthetic-client-a',b='synthetic-client-b';
const prefix=['icareV4','workspace'];
const db=uid=>uid?env.authenticatedContext(uid,{email_verified:true}).firestore():env.unauthenticatedContext().firestore();
const v=(d,...p)=>doc(d,...prefix,...p);
const legacy=d=>doc(d,'users',coach,'crm','current');
const chunk=d=>doc(d,'users',coach,'crm','current','chunks','0');
const profile=(d,cid)=>v(d,'clients',cid,'profile','current');
const log=(d,cid,id)=>v(d,'clients',cid,'trainingLogs',id);
before(async()=>{
 if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080')throw Error('Loopback emulator required');
 const source=readFileSync(new URL('../../../firestore.rules',import.meta.url),'utf8');
 const fragment=readFileSync(new URL('../../production-candidate/firestore-v4.rules.fragment',import.meta.url),'utf8');
 const base=source.replaceAll('REPLACE_WITH_COACH_AUTH_UID',coach);
 const marker='  match /databases/{database}/documents {';
 assert.equal(base.split(marker).length,2);
 assert.ok(fragment.includes('__V4_REVIEWED_COACH_UID__'));
 const candidate=fragment.replaceAll('__V4_REVIEWED_COACH_UID__',coach);
 // A replacement string interprets $ followed by a quote as a substitution.
 // Insert literal rule text via a callback, preserving regex end anchors.
 const rules=base.replace(marker,()=>marker+'\n'+candidate);
 assert.equal(rules.replace('\n'+candidate,''),base,'Legacy rule source must remain byte-identical');
 assert.equal(rules.split(candidate).length,2,'Candidate must be inserted exactly once');
 env=await initializeTestEnvironment({projectId:'demo-icare-v4',firestore:{rules}});
 await env.clearFirestore();
 await env.withSecurityRulesDisabled(async ctx=>{
  const d=ctx.firestore();
  await setDoc(legacy(d),{format:1,count:1,byteLength:3,revision:'original-synthetic',updatedAt:new Date()});
  await setDoc(chunk(d),{revision:'original-synthetic',payload:Bytes.fromUint8Array(new Uint8Array([1,2,3]))});
  for(const [uid,cid] of [[a,'a'],[b,'b']]){
   await setDoc(v(d,'accounts',uid),{uid,clientId:cid,status:'active',createdAt:new Date(),updatedAt:new Date()});
   await setDoc(v(d,'clientAccountIndex',cid),{uid,clientId:cid});
   await setDoc(v(d,'clients',cid,'permissions','current'),preset('Full Coaching Client'));
   await setDoc(profile(d,cid),{clientId:cid,displayName:'Synthetic '+cid,program:'Demo',startDate:'2026-01-01'});
   await setDoc(v(d,'clients',cid,'workouts','w1'),{title:'Synthetic workout '+cid});
  }
 });
});
after(async()=>await env?.cleanup());
test('legacy manifest and chunks remain coach-only under composed candidate',async()=>{
 for(const d of [db(a),db(b),db(null),db('unknown')]){
  await assertFails(getDoc(legacy(d)));
  await assertFails(getDoc(chunk(d)));
  await assertFails(getDocs(collection(d,'users',coach,'crm','current','chunks')));
  await assertFails(updateDoc(legacy(d),{revision:'unauthorized'}));
  await assertFails(deleteDoc(chunk(d)));
 }
 assert.equal((await assertSucceeds(getDoc(legacy(db(coach))))).data().revision,'original-synthetic');
 assert.ok((await assertSucceeds(getDoc(chunk(db(coach))))).exists());
});
test('V4 scoped submissions do not mutate legacy data and cannot cross clients',async()=>{
 const client=db(a),other=db(b),admin=db(coach);
 await assertSucceeds(getDoc(profile(client,'a')));
 await assertFails(getDoc(profile(client,'b')));
 await assertFails(getDoc(profile(other,'a')));
 const payload={clientId:'a',createdByUid:a,workoutId:'w1',reps:8,weightKg:15,rpe:7,createdAt:serverTimestamp()};
 await assertSucceeds(setDoc(log(client,'a','new'),payload));
 await assertFails(setDoc(log(client,'b','foreign'),{...payload,clientId:'b'}));
 await assertFails(updateDoc(log(client,'a','new'),{reps:9}));
 await assertFails(deleteDoc(log(client,'a','new')));
 assert.equal((await assertSucceeds(getDoc(log(admin,'a','new')))).data().reps,8);
 assert.equal((await assertSucceeds(getDoc(legacy(admin)))).data().revision,'original-synthetic');
 assert.deepEqual(Array.from((await assertSucceeds(getDoc(chunk(admin)))).data().payload.toUint8Array()),[1,2,3]);
});
test('unimplemented candidate channels and old unnamespaced paths stay denied',async()=>{
 for(const d of [db(a),db(coach)]){
  for(const k of ['photoUploads','documentUploads','nutrition','privateNotes']){
   await assertFails(setDoc(v(d,'clients','a',k,'new'),{test:true}));
   await assertFails(getDoc(v(d,'clients','a',k,'new')));
  }
  await assertFails(setDoc(doc(d,'clients','a','profile','current'),{test:true}));
 }
});

test('Phase 5 nutrition, appointment requests and shared notes enforce scope, permission, and immutable ownership',async()=>{
 const client=db(a),foreign=db(b),admin=db(coach),anon=db(null);
 const stamped={clientId:'a',createdByUid:a,createdAt:serverTimestamp()};
 const payloads={nutritionLogs:{meal:'Lunch',description:'Synthetic lunch'},appointmentRequests:{preferredDate:'2026-12-04',details:'Synthetic request'},sharedNotes:{authorRole:'client',text:'Synthetic shared note'}};
 for(const [kind,fields] of Object.entries(payloads)){
  const own=d=>v(d,'clients','a',kind,'phase5');
  await assertSucceeds(setDoc(own(client),{...stamped,...fields}));
  await assertSucceeds(getDoc(own(client)));await assertSucceeds(getDoc(own(admin)));
  for(const d of [foreign,anon]){await assertFails(getDoc(own(d)));await assertFails(getDocs(collection(d,...prefix,'clients','a',kind)));await assertFails(setDoc(v(d,'clients','a',kind,'foreign'),{...stamped,...fields}));}
  await assertFails(setDoc(v(client,'clients','b',kind,'foreign'),{...stamped,...fields,clientId:'b'}));
  await assertFails(setDoc(v(client,'clients','a',kind,'forged'),{...stamped,...fields,createdByUid:b}));
  await assertFails(setDoc(v(client,'clients','a',kind,'extra'),{...stamped,...fields,extra:true}));
  await assertFails(updateDoc(own(client),{clientId:'b'}));await assertFails(deleteDoc(own(client)));
 }
 await assertFails(setDoc(v(client,'clients','a','sharedNotes','spoof'),{...stamped,authorRole:'coach',text:'spoof'}));
 await assertSucceeds(setDoc(v(admin,'clients','a','sharedNotes','coach-note'),{clientId:'a',createdByUid:coach,createdAt:serverTimestamp(),authorRole:'coach',text:'Synthetic coach note'}));
 const permissions=v(admin,'clients','a','permissions','current');
 await assertSucceeds(updateDoc(permissions,{viewNutrition:false,logNutrition:false,requestAppointment:false,viewSharedNotes:false,submitNotes:false}));
 try{for(const [kind,fields] of Object.entries(payloads)){await assertFails(getDoc(v(client,'clients','a',kind,'phase5')));await assertFails(setDoc(v(client,'clients','a',kind,'revoked'),{...stamped,...fields}));}}finally{await assertSucceeds(setDoc(permissions,preset('Full Coaching Client')));}
 assert.equal((await assertSucceeds(getDoc(legacy(admin)))).data().revision,'original-synthetic');
});

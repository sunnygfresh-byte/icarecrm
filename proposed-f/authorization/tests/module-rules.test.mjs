// Isolated emulator only. Exercises the existing module rules; never connects to production.
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,getDoc,setDoc,updateDoc,deleteDoc,collection,getDocs,serverTimestamp} from 'firebase/firestore';
import {preset} from '../policy.mjs';
let env;
const projectId='demo-icare-v4';
const db=(uid,verified=true)=>env.authenticatedContext(uid,{email_verified:verified}).firestore();
const ref=(d,cid,kind,id)=>doc(d,'clients',cid,kind,id);
const profile=(cid)=>({clientId:cid,displayName:'Synthetic '+cid,program:'Foundation',startDate:'2026-12-01'});
before(async()=>{
  if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080')throw Error('Loopback emulator required');
  env=await initializeTestEnvironment({projectId,firestore:{rules:readFileSync(new URL('../firestore.emulator.rules',import.meta.url),'utf8')}});
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async context=>{
    const d=context.firestore();
    for(const [uid,cid,policy] of [['synthetic-a','test-a','Full Coaching Client'],['synthetic-b','test-b','Standard Client'],['synthetic-c','test-c','Read-Only Client']]){
      await setDoc(doc(d,'accounts',uid),{uid,clientId:cid,status:'active',createdAt:new Date(),updatedAt:new Date()});
      await setDoc(doc(d,'clientAccountIndex',cid),{uid,clientId:cid});
      await setDoc(ref(d,cid,'permissions','current'),preset(policy));
      await setDoc(ref(d,cid,'profile','current'),profile(cid));
      await setDoc(ref(d,cid,'contact','current'),{clientId:cid,phone:'',goal:'Synthetic goal',updatedAt:new Date()});
      for(const kind of ['programs','workouts','calendar'])await setDoc(ref(d,cid,kind,'item-1'),{title:'Synthetic '+kind});
    }
  });
});
after(async()=>{await env?.cleanup()});
test('coach can read and assign programs, workouts and calendar events; clients see only their own',async()=>{
 const coach=db('demo-coach'),a=db('synthetic-a'),b=db('synthetic-b');
 for(const kind of ['programs','workouts','calendar']){
   await assertSucceeds(setDoc(ref(coach,'test-a',kind,'item-2'),{title:'Updated synthetic '+kind}));
   const actual=await assertSucceeds(getDoc(ref(a,'test-a',kind,'item-2')));
   assert.equal(actual.data().title,'Updated synthetic '+kind);
   await assertFails(getDoc(ref(b,'test-a',kind,'item-2')));
   await assertFails(getDocs(collection(b,'clients','test-a',kind)));
   await assertFails(setDoc(ref(a,'test-a',kind,'client-write'),{title:'Unauthorized'}));
   await assertFails(updateDoc(ref(a,'test-a',kind,'item-2'),{title:'Unauthorized'}));
   await assertFails(deleteDoc(ref(a,'test-a',kind,'item-2')));
 }
});
test('profile and contact are separate; permitted contact edit cannot change client identity',async()=>{
 const coach=db('demo-coach'),a=db('synthetic-a'),b=db('synthetic-b'),c=db('synthetic-c');
 await assertSucceeds(setDoc(ref(coach,'test-a','profile','current'),{...profile('test-a'),displayName:'Synthetic renamed'}));
 assert.equal((await assertSucceeds(getDoc(ref(a,'test-a','profile','current')))).data().displayName,'Synthetic renamed');
 await assertFails(updateDoc(ref(a,'test-a','profile','current'),{displayName:'Unauthorized'}));
 const change={clientId:'test-a',phone:'555-0100',goal:'Synthetic revised',updatedAt:serverTimestamp()};
 await assertSucceeds(setDoc(ref(a,'test-a','contact','current'),change));
 assert.equal((await assertSucceeds(getDoc(ref(coach,'test-a','contact','current')))).data().goal,'Synthetic revised');
 await assertFails(setDoc(ref(a,'test-a','contact','current'),{...change,clientId:'test-b'}));
 await assertFails(getDoc(ref(b,'test-a','contact','current')));
 await assertFails(setDoc(ref(c,'test-c','contact','current'),{...change,clientId:'test-c'}));
});
test('permission revocation blocks module reads without changing other clients',async()=>{
 const coach=db('demo-coach'),a=db('synthetic-a'),b=db('synthetic-b');
 await assertSucceeds(getDoc(ref(a,'test-a','calendar','item-1')));
 await assertSucceeds(updateDoc(ref(coach,'test-a','permissions','current'),{viewCalendar:false}));
 await assertFails(getDoc(ref(a,'test-a','calendar','item-1')));
 await assertFails(getDocs(collection(a,'clients','test-a','calendar')));
 await assertSucceeds(getDoc(ref(a,'test-a','workouts','item-1')));
 await assertSucceeds(getDoc(ref(b,'test-b','calendar','item-1')));
});
test('unimplemented nutrition, attachments and original workspace remain denied',async()=>{
 const coach=db('demo-coach'),a=db('synthetic-a');
 for(const kind of ['nutrition','photos','resources','documents','onboarding']){
   await assertFails(setDoc(ref(a,'test-a',kind,'item-1'),{synthetic:true}));
   await assertFails(getDoc(ref(coach,'test-a',kind,'item-1')));
 }
 for(const d of [coach,a])await assertFails(getDoc(doc(d,'users','demo-coach','crm','current')));
});

test('client uploads require explicit permission and photo consent; payloads are immutable and isolated',async()=>{
 const coach=db('demo-coach'),a=db('synthetic-a'),b=db('synthetic-b'),anonymous=env.unauthenticatedContext().firestore();
 const photo=(d,cid,id)=>ref(d,cid,'photoUploads',id),file=(d,cid,id)=>ref(d,cid,'documentUploads',id),consent=(d,cid)=>ref(d,cid,'photoConsent','current');
 const base={clientId:'test-a',createdByUid:'synthetic-a',createdAt:serverTimestamp(),filename:'test.jpg',mime:'image/jpeg',base64:'/9j/'};
 await assertFails(setDoc(photo(a,'test-a','p1'),base));
 await assertFails(setDoc(consent(a,'test-a'),{granted:true,updatedAt:serverTimestamp()}));
 await assertSucceeds(setDoc(consent(coach,'test-a'),{granted:true,updatedAt:serverTimestamp()}));
 await assertSucceeds(setDoc(photo(a,'test-a','p1'),base));
 assert.equal((await assertSucceeds(getDoc(photo(coach,'test-a','p1')))).data().base64,base.base64);
 await assertSucceeds(getDoc(photo(a,'test-a','p1')));
 await assertFails(getDoc(photo(b,'test-a','p1')));
 await assertFails(getDocs(collection(b,'clients','test-a','photoUploads')));
 await assertFails(getDoc(photo(anonymous,'test-a','p1')));
 await assertFails(setDoc(photo(a,'test-b','p2'),{...base,clientId:'test-b'}));
 await assertFails(updateDoc(photo(a,'test-a','p1'),{base64:'AAAA'}));
 await assertFails(deleteDoc(photo(a,'test-a','p1')));
 await assertFails(setDoc(photo(a,'test-a','p2'),{...base,base64:'A'.repeat(174765)}));
 await assertFails(setDoc(photo(a,'test-a','p3'),{...base,createdByUid:'someone-else'}));
 const pdf={...base,filename:'report.pdf',mime:'application/pdf',base64:'JVBERi0xLjQ='};
 await assertSucceeds(setDoc(file(a,'test-a','d1'),pdf));
 await assertSucceeds(getDoc(file(coach,'test-a','d1')));
 await assertFails(getDoc(file(b,'test-a','d1')));
 await assertFails(setDoc(file(b,'test-b','d2'),{...pdf,clientId:'test-b',createdByUid:'synthetic-b'}));
 await assertFails(setDoc(file(a,'test-a','d3'),{...pdf,filename:'report.html'}));
 await assertSucceeds(updateDoc(consent(coach,'test-a'),{granted:false,updatedAt:serverTimestamp()}));
 await assertFails(getDoc(photo(a,'test-a','p1')));
 await assertFails(getDoc(photo(coach,'test-a','p1')));
 await assertFails(setDoc(photo(a,'test-a','p4'),base));
 await assertSucceeds(updateDoc(ref(coach,'test-a','permissions','current'),{uploadDocuments:false,viewResources:false}));
 await assertFails(setDoc(file(a,'test-a','d4'),pdf));
 await assertFails(getDoc(file(a,'test-a','d1')));
 await assertSucceeds(getDoc(file(coach,'test-a','d1')));
});

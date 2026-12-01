import {before,after,test} from 'node:test';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,getDoc,setDoc,updateDoc,collection,getDocs,serverTimestamp} from 'firebase/firestore';
import {betaRules} from './rules.mjs';
import {preset} from '../authorization/policy.mjs';
const config={origin:'https://icare-beta-test.pages.dev',firebase:{projectId:'icare-beta-test',authDomain:'icare-beta-test.firebaseapp.com',appId:'1:123:web:abcdef',apiKey:'AIza012345678901234567890123456789'},coachUid:'coach-test',clientAUid:'client-test-a',clientBUid:'client-test-b'};
let env;
const db=(uid,verified=true)=>uid?env.authenticatedContext(uid,{email_verified:verified}).firestore():env.unauthenticatedContext().firestore();
const path=(d,...p)=>doc(d,'icareV4','workspace',...p);
const profile=(d,cid)=>path(d,'clients',cid,'profile','current');
before(async()=>{
 if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080')throw Error('Loopback emulator required');
 env=await initializeTestEnvironment({projectId:'demo-icare-v4',firestore:{rules:await betaRules(config)}});await env.clearFirestore();
 await env.withSecurityRulesDisabled(async ctx=>{
  const d=ctx.firestore();
  for(const [uid,cid] of [[config.clientAUid,'demo-a'],[config.clientBUid,'demo-b'],['uninvited','other']]){
   await setDoc(path(d,'accounts',uid),{uid,clientId:cid,status:'active',createdAt:new Date(),updatedAt:new Date()});
   await setDoc(path(d,'clientAccountIndex',cid),{uid,clientId:cid});
   await setDoc(path(d,'clients',cid,'permissions','current'),preset('Full Coaching Client'));
   await setDoc(profile(d,cid),{clientId:cid,displayName:'Synthetic',program:'Demo',startDate:'2026-12-01'});
   await setDoc(path(d,'clients',cid,'communicationAccess','current'),{read:true,send:true});
  }
  await setDoc(doc(d,'users','legacy','crm','current'),{synthetic:true});
 });
});
after(async()=>await env?.cleanup());
test('exact generated beta rules isolate invited identities, even from seeded out-of-scope records',async()=>{
 const coach=db(config.coachUid),a=db(config.clientAUid),b=db(config.clientBUid);
 await assertSucceeds(getDoc(profile(a,'demo-a')));await assertSucceeds(getDoc(profile(b,'demo-b')));
 await assertSucceeds(getDoc(profile(coach,'demo-a')));await assertSucceeds(getDoc(profile(coach,'demo-b')));
 for(const [d,cid] of [[a,'demo-b'],[b,'demo-a'],[db(null),'demo-a'],[db('uninvited'),'other'],[db(config.clientAUid,false),'demo-a'],[coach,'other']])await assertFails(getDoc(profile(d,cid)));
 await assertFails(getDoc(doc(coach,'users','legacy','crm','current')));
 await assertFails(getDoc(path(coach,'accounts','uninvited')));
 await assertFails(getDocs(collection(coach,'icareV4','workspace','accounts')));
 await assertFails(setDoc(profile(coach,'other'),{clientId:'other',displayName:'X',program:'X',startDate:'2026-12-01'}));
});
test('beta synchronization writes, media denial and permission revocation',async()=>{
 const coach=db(config.coachUid),a=db(config.clientAUid),b=db(config.clientBUid);
 const note=(d,cid,id)=>path(d,'clients',cid,'sharedNotes',id);
 const payload={clientId:'demo-a',createdByUid:config.clientAUid,authorRole:'client',text:'Synthetic note',createdAt:serverTimestamp()};
 await assertSucceeds(setDoc(note(a,'demo-a','n1'),payload));
 await assertSucceeds(getDoc(note(coach,'demo-a','n1')));
 await assertFails(getDoc(note(b,'demo-a','n1')));
 await assertFails(setDoc(note(a,'demo-b','n2'),{...payload,clientId:'demo-b'}));
 await assertFails(setDoc(path(a,'clients','demo-a','photoUploads','p'),{synthetic:true}));
 await assertFails(setDoc(path(coach,'clients','demo-a','documentUploads','p'),{synthetic:true}));
 const p=path(coach,'clients','demo-a','permissions','current');
 await assertSucceeds(updateDoc(p,{submitNotes:false,viewSharedNotes:false}));
 await assertFails(getDoc(note(a,'demo-a','n1')));
 await assertFails(setDoc(note(a,'demo-a','n3'),payload));
 await assertSucceeds(updateDoc(p,{submitNotes:true,viewSharedNotes:true}));
 await assertSucceeds(updateDoc(path(coach,'accounts',config.clientAUid),{status:'suspended',updatedAt:serverTimestamp()}));
 await assertFails(getDoc(profile(a,'demo-a')));
});

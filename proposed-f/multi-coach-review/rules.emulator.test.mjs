import {before,after,test} from 'node:test';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,collection,getDocs,getDoc,setDoc,updateDoc,serverTimestamp} from 'firebase/firestore';
import {combinedRules} from './release-package.mjs';
import {betaRules} from '../private-beta/rules.mjs';
const oldConfig={origin:'https://icare-beta-v4.pages.dev',firebase:{projectId:'icare-beta-v4',authDomain:'icare-beta-v4.firebaseapp.com',appId:'1:123:web:abcdef',apiKey:'AIza012345678901234567890123456789'},coachUid:'old-coach',clientAUid:'old-a',clientBUid:'old-b'};
import {preset} from '../authorization/policy.mjs';
let env;
const db=(uid,verified=true)=>uid?env.authenticatedContext(uid,{email_verified:verified}).firestore():env.unauthenticatedContext().firestore();
const root=(d,t,...p)=>doc(d,'icareV4Tenants',t,...p);
const profile=(d,t,c)=>root(d,t,'clients',c,'profile','current');
const identity=(d,u)=>doc(d,'icareV4Identities',u);
before(async()=>{
 if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080')throw Error('Loopback emulator required');
 env=await initializeTestEnvironment({projectId:'demo-icare-multicoach',firestore:{rules:await combinedRules(oldConfig,(await betaRules(oldConfig)).replace("request.auth.uid == 'old-coach' && request.auth.token.email_verified == true","request.auth.uid in ['old-coach','old-second'] && request.auth.token.email_verified == true").replace("uid != 'old-coach'","!(uid in ['old-coach','old-second'])"))}});
 await env.clearFirestore();
 await env.withSecurityRulesDisabled(async ctx=>{
  const d=ctx.firestore();
  for(const [u,t,r,status] of [['coach-a','tenant-a','coach','active'],['coach-b','tenant-b','coach','active'],['coach-a2','tenant-a','coach','active'],['client-a1','tenant-a','client','active'],['client-a2','tenant-a','client','active'],['client-b1','tenant-b','client','active'],['revoked','tenant-a','coach','suspended']]){
   await setDoc(identity(d,u),{tenantId:t,role:r,status});
   if(r==='client'){
    const c=u;
    await setDoc(root(d,t,'accounts',u),{uid:u,clientId:c,status:'active',createdAt:new Date(),updatedAt:new Date()});
    await setDoc(root(d,t,'clientAccountIndex',c),{uid:u,clientId:c});
    await setDoc(root(d,t,'clients',c,'permissions','current'),preset('Full Coaching Client'));
    await setDoc(profile(d,t,c),{clientId:c,displayName:'Synthetic',program:'Demo',startDate:'2026-12-01'});
   }
  }
  await setDoc(doc(d,'users','legacy','crm','current'),{synthetic:true});
 });
});
after(async()=>await env?.cleanup());
test('coaches and clients are isolated by tenant; clients are isolated within tenant',async()=>{
 for(const [u,t,c] of [['coach-a','tenant-a','client-a1'],['coach-a2','tenant-a','client-a2'],['coach-b','tenant-b','client-b1'],['client-a1','tenant-a','client-a1'],['client-a2','tenant-a','client-a2'],['client-b1','tenant-b','client-b1']])await assertSucceeds(getDoc(profile(db(u),t,c)));
 for(const [u,t,c] of [['coach-a','tenant-b','client-b1'],['coach-b','tenant-a','client-a1'],['client-a1','tenant-a','client-a2'],['client-a1','tenant-b','client-b1'],['revoked','tenant-a','client-a1'],['unknown','tenant-a','client-a1'],[null,'tenant-a','client-a1']])await assertFails(getDoc(profile(db(u),t,c)));
 await assertFails(getDoc(profile(db('coach-a',false),'tenant-a','client-a1')));
 await assertFails(getDoc(doc(db('coach-a'),'users','legacy','crm','current')));
});
test('roles and tenant memberships cannot be self-assigned; cross-tenant writes fail',async()=>{
 const a=db('client-a1'),coach=db('coach-a');
 await assertFails(updateDoc(identity(a,'client-a1'),{role:'coach'}));
 await assertFails(setDoc(identity(coach,'unknown'),{tenantId:'tenant-a',role:'coach',status:'active'}));
 await assertFails(updateDoc(identity(coach,'coach-a'),{tenantId:'tenant-b'}));
 await assertFails(getDoc(identity(a,'client-b1')));
 await assertFails(setDoc(profile(coach,'tenant-b','client-b1'),{clientId:'client-b1',displayName:'X',program:'X',startDate:'2026-12-01'}));
 await assertFails(setDoc(root(a,'tenant-a','clients','client-a2','sharedNotes','n'),{clientId:'client-a2',createdByUid:'client-a1',authorRole:'client',text:'X',createdAt:serverTimestamp()}));
 await assertSucceeds(setDoc(root(a,'tenant-a','clients','client-a1','sharedNotes','n'),{clientId:'client-a1',createdByUid:'client-a1',authorRole:'client',text:'Synthetic',createdAt:serverTimestamp()}));
});

test('rosters are scoped; membership revocation denies subsequent access',async()=>{
 const coach=db('coach-a'),client=db('client-a1');
 const roster=t=>collection(coach,'icareV4Tenants',t,'accounts');
 const snap=await assertSucceeds(getDocs(roster('tenant-a')));
 if(snap.size!==2)throw Error('Unexpected tenant roster size');
 await assertFails(getDocs(roster('tenant-b')));
 await assertFails(getDocs(collection(client,'icareV4Tenants','tenant-a','accounts')));
 await assertFails(getDocs(collection(coach,'icareV4Identities')));
 await env.withSecurityRulesDisabled(async ctx=>updateDoc(identity(ctx.firestore(),'client-a1'),{status:'suspended'}));
 try{await assertFails(getDoc(profile(client,'tenant-a','client-a1')));await assertFails(getDoc(root(client,'tenant-a','accounts','client-a1')));}
 finally{await env.withSecurityRulesDisabled(async ctx=>updateDoc(identity(ctx.firestore(),'client-a1'),{status:'active'}));}
});

test('combined rules preserve the original beta and deny access between old and new workspaces',async()=>{
 const old=(d,...p)=>doc(d,'icareV4','workspace',...p);
 const path=['clients','demo-a','profile','current'];
 await env.withSecurityRulesDisabled(async ctx=>{
  const d=ctx.firestore();
  await setDoc(old(d,'accounts','old-a'),{uid:'old-a',clientId:'demo-a',status:'active',createdAt:new Date(),updatedAt:new Date()});
  await setDoc(old(d,'clientAccountIndex','demo-a'),{uid:'old-a',clientId:'demo-a'});
  await setDoc(old(d,'clients','demo-a','permissions','current'),preset('Full Coaching Client'));
  await setDoc(old(d,...path),{clientId:'demo-a',displayName:'Old synthetic',program:'Demo',startDate:'2026-12-01'});
 });
 await assertSucceeds(getDoc(old(db('old-coach'),...path)));
 await assertSucceeds(getDoc(old(db('old-second'),...path)));
 await assertFails(getDoc(profile(db('old-second'),'tenant-a','client-a1')));
 await assertSucceeds(getDoc(old(db('old-a'),...path)));
 await assertFails(getDoc(old(db('old-b'),...path)));
 await assertFails(getDoc(old(db('coach-a'),...path)));
 await assertFails(getDoc(profile(db('old-coach'),'tenant-a','client-a1')));
 await assertFails(getDoc(profile(db('old-a'),'tenant-a','client-a1')));
});

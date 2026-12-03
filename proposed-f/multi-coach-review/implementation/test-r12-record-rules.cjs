const {createRequire}=require('node:module');
const fs=require('node:fs');
const local=createRequire(process.argv[2]);
const {initializeTestEnvironment,assertSucceeds,assertFails}=local('@firebase/rules-unit-testing');
const {doc,setDoc,updateDoc,getDoc,deleteDoc,serverTimestamp}=local('firebase/firestore');
const path='icareV4Tenants/tenant-a/clients/client-1/calendar/';
(async()=>{
 const env=await initializeTestEnvironment({projectId:'demo-icare-r12-records',firestore:{host:'127.0.0.1',port:18412,rules:fs.readFileSync(process.argv[3],'utf8')}});
 try{
  await env.withSecurityRulesDisabled(async ctx=>{
   for(const [uid,tenantId] of [['coach-a','tenant-a'],['coach-b','tenant-b']]){
    await setDoc(doc(ctx.firestore(),'icareV4Identities',uid),{tenantId,role:'coach',status:'active'});
   }
   await setDoc(doc(ctx.firestore(),path+'legacy'),{title:'Legacy synthetic'});
  });
  const own=env.authenticatedContext('coach-a',{email_verified:true}).firestore();
  const foreign=env.authenticatedContext('coach-b',{email_verified:true}).firestore();
  const managed=doc(own,path+'new');
  const newData={title:'Synthetic',date:'2026-12-16',time:'10:00',editorOrigin:'r12-coach-editor',revision:1,clientId:'client-1',createdByUid:'coach-a',createdAt:serverTimestamp(),updatedAt:serverTimestamp()};
  await assertFails(setDoc(doc(foreign,path+'new'),newData));
  await assertFails(setDoc(doc(own,path+'invalid'),{...newData,createdByUid:'coach-b'}));
  await assertSucceeds(setDoc(managed,newData));
  await assertFails(updateDoc(managed,{title:'Stale',revision:1,updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(managed,{title:'Fake owner',revision:2,createdByUid:'coach-b',updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(managed,{editorOrigin:'removed',revision:2,updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(managed,{time:'29:00',revision:2,updatedAt:serverTimestamp()}));
  await assertSucceeds(updateDoc(managed,{title:'Updated synthetic',revision:2,updatedAt:serverTimestamp()}));
  const result=await getDoc(managed);
  if(result.data().revision!==2)throw Error('Revision did not persist');
  await assertFails(deleteDoc(managed));
  await assertFails(updateDoc(doc(own,path+'legacy'),{editorOrigin:'r12-coach-editor'}));
  await assertSucceeds(updateDoc(doc(own,path+'legacy'),{title:'Legacy existing behavior'}));
  console.log('PASS: managed-record updates reject stale revisions, owner changes, deletion and cross-tenant writes; legacy record behavior preserved.');
 }finally{await env.cleanup();}
})().catch(error=>{console.error('Managed-record rules integration failed:',String(error?.message??error).slice(0,1000));process.exitCode=1;});


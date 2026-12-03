const {createRequire}=require('node:module');
const fs=require('node:fs');
const r=createRequire(process.argv[2]);
const {initializeTestEnvironment,assertSucceeds,assertFails}=r('@firebase/rules-unit-testing');
const {doc,setDoc,getDoc,serverTimestamp}=r('firebase/firestore');
const path='icareV4Tenants/tenant-a/';
(async()=>{
 const env=await initializeTestEnvironment({projectId:'demo-icare-r12-contact',firestore:{host:'127.0.0.1',port:18412,rules:fs.readFileSync(process.argv[3],'utf8')}});
 try{
  await env.withSecurityRulesDisabled(async c=>{
   const db=c.firestore();
   for(const [uid,tenantId,role] of [['coach-a','tenant-a','coach'],['coach-b','tenant-b','coach'],['client-a','tenant-a','client']])await setDoc(doc(db,'icareV4Identities',uid),{tenantId,role,status:'active'});
   await setDoc(doc(db,path+'accounts/client-a'),{uid:'client-a',clientId:'client-1',status:'active'});
   await setDoc(doc(db,path+'clientAccountIndex/client-1'),{uid:'client-a',clientId:'client-1'});
   await setDoc(doc(db,path+'clients/client-1/permissions/current'),{viewProfile:true,editContact:true});
  });
  const ctx=id=>env.authenticatedContext(id,{email_verified:true}).firestore();
  const own=ctx('coach-a'),foreign=ctx('coach-b'),client=ctx('client-a'),guest=env.unauthenticatedContext().firestore();
  const contact=(db,cid='client-1')=>doc(db,path+'clients/'+cid+'/contact/current');
  const data=(goal='Synthetic goal')=>({clientId:'client-1',phone:'5550100',goal,updatedAt:serverTimestamp()});
  await assertFails(setDoc(contact(foreign),data()));
  await assertFails(setDoc(contact(guest),data()));
  await assertFails(setDoc(contact(own),{...data(),role:'coach'}));
  await assertSucceeds(setDoc(contact(own),data()));
  await assertSucceeds(getDoc(contact(client)));
  await assertSucceeds(setDoc(contact(client),data('Client update')));
  await assertFails(setDoc(contact(client,'client-2'),{...data(),clientId:'client-2'}));
  await env.withSecurityRulesDisabled(c=>setDoc(doc(c.firestore(),path+'clients/client-1/permissions/current'),{viewProfile:true,editContact:false}));
  await assertFails(setDoc(contact(client),data()));
  console.log('PASS: contact edits scoped by tenant, client and permission; invalid fields denied.');
 }finally{await env.cleanup();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});

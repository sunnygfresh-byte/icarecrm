const {createRequire}=require('node:module');
const fs=require('node:fs');
const r=createRequire(process.argv[2]);
const {initializeTestEnvironment,assertSucceeds,assertFails}=r('@firebase/rules-unit-testing');
const {doc,setDoc,getDoc,serverTimestamp}=r('firebase/firestore');
const base='icareV4Tenants/tenant-a/';
(async()=>{
 const env=await initializeTestEnvironment({projectId:'demo-icare-r12-admin',firestore:{host:'127.0.0.1',port:18412,rules:fs.readFileSync(process.argv[3],'utf8')}});
 try{
  await env.withSecurityRulesDisabled(async c=>{
   const db=c.firestore();
   for(const [uid,tenantId,role] of [['coach-a','tenant-a','coach'],['coach-b','tenant-b','coach'],['client-a','tenant-a','client']])await setDoc(doc(db,'icareV4Identities',uid),{tenantId,role,status:'active'});
   await setDoc(doc(db,base+'accounts/client-a'),{uid:'client-a',clientId:'client-1',status:'active'});
   await setDoc(doc(db,base+'clientAccountIndex/client-1'),{uid:'client-a',clientId:'client-1'});
  });
  const ctx=id=>env.authenticatedContext(id,{email_verified:true}).firestore();
  const coach=ctx('coach-a'),foreign=ctx('coach-b'),client=ctx('client-a'),guest=env.unauthenticatedContext().firestore();
  const settings=db=>doc(db,base+'clients/client-1/communicationAccess/current');
  const message=(db,id)=>doc(db,base+'clients/client-1/messages/'+id);
  const data={clientId:'client-1',createdByUid:'client-a',senderRole:'client',text:'Synthetic test message',createdAt:serverTimestamp()};
  await assertFails(setDoc(settings(foreign),{read:true,send:true}));
  await assertFails(setDoc(settings(client),{read:true,send:true}));
  await assertFails(setDoc(settings(guest),{read:true,send:true}));
  await assertFails(setDoc(settings(coach),{read:false,send:true}));
  await assertFails(setDoc(settings(coach),{read:true,send:true,role:'coach'}));
  await assertSucceeds(setDoc(settings(coach),{read:true,send:true}));
  await assertSucceeds(getDoc(settings(client)));
  await assertSucceeds(setDoc(message(client,'first'),data));
  await assertSucceeds(setDoc(settings(coach),{read:true,send:false}));
  await assertFails(setDoc(message(client,'second'),data));
  await assertSucceeds(getDoc(message(client,'first')));
  await assertSucceeds(setDoc(settings(coach),{read:false,send:false}));
  await assertFails(getDoc(message(client,'first')));
  await assertFails(getDoc(message(foreign,'first')));
  console.log('PASS: communication administration and actual message read/write revocation enforced by candidate Firestore emulator rules.');
 }finally{await env.cleanup();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});

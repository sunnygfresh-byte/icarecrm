const {createRequire}=require('node:module');
const fs=require('node:fs');
const r=createRequire(process.argv[2]);
const {initializeTestEnvironment,assertSucceeds,assertFails}=r('@firebase/rules-unit-testing');
const {doc,setDoc,getDoc,serverTimestamp}=r('firebase/firestore');
const projectId='demo-icare-r12-media';
const base='icareV4Tenants/tenant-a/';
(async()=>{
 const env=await initializeTestEnvironment({projectId,firestore:{host:'127.0.0.1',port:18412,rules:fs.readFileSync(process.argv[3],'utf8')}});
 const client=env.authenticatedContext('client-a',{email_verified:true}).firestore();
 const coach=env.authenticatedContext('coach-a',{email_verified:true}).firestore();
 const foreign=env.authenticatedContext('coach-b',{email_verified:true}).firestore();
 const guest=env.unauthenticatedContext().firestore();
 const consent=(d,k='client-photo',c='client-1')=>doc(d,base+'clients/'+c+'/privateMediaConsent/'+k);
 const data=(granted,extra={})=>({uid:'client-a',clientId:'client-1',granted,updatedAt:serverTimestamp(),...extra});
 try{
  await env.withSecurityRulesDisabled(async c=>{
   const d=c.firestore();
   for(const [uid,tenantId,role] of [['client-a','tenant-a','client'],['coach-a','tenant-a','coach'],['coach-b','tenant-b','coach']]){
    await setDoc(doc(d,'icareV4Identities',uid),{tenantId,role,status:'active'});
   }
   await setDoc(doc(d,base+'accounts/client-a'),{uid:'client-a',clientId:'client-1',status:'active'});
   await setDoc(doc(d,base+'clientAccountIndex/client-1'),{uid:'client-a',clientId:'client-1'});
   await setDoc(doc(d,base+'clients/client-1/permissions/current'),{uploadPhotos:true,uploadDocuments:false});
  });
  await assertSucceeds(setDoc(consent(client),data(true)));
  await assertSucceeds(getDoc(consent(coach)));
  await assertFails(getDoc(consent(foreign)));
  await assertFails(getDoc(consent(guest)));
  await assertFails(setDoc(consent(coach),data(true)));
  await assertFails(setDoc(consent(client,'client-document'),data(true)));
  await assertFails(setDoc(consent(client,'client-photo','client-2'),data(true,{clientId:'client-2'})));
  await assertFails(setDoc(consent(client),data(true,{uid:'other'})));
  await assertFails(setDoc(consent(client),data(true,{unexpected:true})));
  await env.withSecurityRulesDisabled(async c=>setDoc(doc(c.firestore(),base+'clients/client-1/permissions/current'),{uploadPhotos:false}));
  await assertSucceeds(setDoc(consent(client),data(false)));
  await assertFails(setDoc(consent(client),data(true)));
  console.log('PASS: consent can only be granted by the mapped, authorized Client; revocation remains available after upload permission is removed.');
 }finally{await env.cleanup();}
})().catch(()=>{console.error('Consent rules integration failed');process.exitCode=1;});


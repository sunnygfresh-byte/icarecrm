const {createRequire}=require('node:module');
const fs=require('node:fs');
const r=createRequire(process.argv[2]);
const {initializeTestEnvironment,assertSucceeds,assertFails}=r('@firebase/rules-unit-testing');
const {doc,setDoc,getDoc,updateDoc}=r('firebase/firestore');
const keys=['viewProfile','editContact','viewCalendar','requestAppointment','viewPrograms','viewWorkouts','logTraining','completeWorkout','recordMeasurements','viewProgress','uploadPhotos','viewPhotos','uploadDocuments','viewResources','completeOnboarding','submitCheckins','viewCheckins','viewNutrition','logNutrition','viewSharedNotes','submitNotes','exportOwn'];
const base='icareV4Tenants/tenant-a/';
(async()=>{
 const env=await initializeTestEnvironment({projectId:'demo-icare-r12-media-admin',firestore:{host:'127.0.0.1',port:18412,rules:fs.readFileSync(process.argv[3],'utf8')}});
 try{
  await env.withSecurityRulesDisabled(async c=>{
   const db=c.firestore();
   for(const [uid,tenantId,role] of [['coach-a','tenant-a','coach'],['coach-b','tenant-b','coach'],['client-a','tenant-a','client']])await setDoc(doc(db,'icareV4Identities',uid),{tenantId,role,status:'active'});
   await setDoc(doc(db,base+'accounts/client-a'),{uid:'client-a',clientId:'client-1',status:'active'});
   await setDoc(doc(db,base+'clientAccountIndex/client-1'),{uid:'client-a',clientId:'client-1'});
   await setDoc(doc(db,base+'clients/client-1/permissions/current'),Object.fromEntries(keys.map(k=>[k,k==='viewProfile'])));
  });
  const ctx=id=>env.authenticatedContext(id,{email_verified:true}).firestore();
  const coach=ctx('coach-a'),foreign=ctx('coach-b'),client=ctx('client-a'),guest=env.unauthenticatedContext().firestore();
  const perm=db=>doc(db,base+'clients/client-1/permissions/current');
  await assertSucceeds(updateDoc(perm(coach),{viewResources:true,uploadDocuments:true}));
  const result=(await assertSucceeds(getDoc(perm(client)))).data();
  if(!result.viewProfile||!result.viewResources||!result.uploadDocuments||result.uploadPhotos)throw Error('Unexpected permission changes');
  await assertFails(updateDoc(perm(client),{uploadPhotos:true}));
  await assertFails(updateDoc(perm(foreign),{uploadPhotos:true}));
  await assertFails(updateDoc(perm(guest),{uploadPhotos:true}));
  await assertFails(updateDoc(perm(coach),{uploadPhotos:'yes'}));
  await assertFails(updateDoc(perm(coach),{granted:true}));
  await assertSucceeds(updateDoc(perm(coach),{viewResources:false,uploadDocuments:false}));
  const revoked=(await assertSucceeds(getDoc(perm(client)))).data();
  if(revoked.viewResources||revoked.uploadDocuments||!revoked.viewProfile)throw Error('Incorrect permission revocation');
  console.log('PASS: media permission administration, unrelated setting preservation and direct client/foreign write denial.');
 }finally{await env.cleanup();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});

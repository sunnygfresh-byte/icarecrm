const {createRequire}=require('node:module');
const fs=require('node:fs');
const r=createRequire(process.argv[2]);
const {initializeTestEnvironment,assertSucceeds,assertFails}=r('@firebase/rules-unit-testing');
const {doc,setDoc,getDoc,updateDoc,onSnapshot}=r('firebase/firestore');
const base='icareV4Tenants/tenant-a/';
(async()=>{
 const env=await initializeTestEnvironment({projectId:'demo-icare-r12-profile',firestore:{host:'127.0.0.1',port:18412,rules:fs.readFileSync(process.argv[3],'utf8')}});
 try{
  await env.withSecurityRulesDisabled(async c=>{
   const db=c.firestore();
   for(const [uid,tenantId,role] of [['coach-a','tenant-a','coach'],['coach-b','tenant-b','coach'],['client-a','tenant-a','client']])await setDoc(doc(db,'icareV4Identities',uid),{tenantId,role,status:'active'});
   await setDoc(doc(db,base+'accounts/client-a'),{uid:'client-a',clientId:'client-1',status:'active'});
   await setDoc(doc(db,base+'clientAccountIndex/client-1'),{uid:'client-a',clientId:'client-1'});
   await setDoc(doc(db,base+'clients/client-1/permissions/current'),{viewProfile:true});
   await setDoc(doc(db,base+'clients/client-1/profile/current'),{clientId:'client-1',displayName:'Synthetic',program:'Foundation',startDate:'2026-12-01'});
  });
  const ctx=id=>env.authenticatedContext(id,{email_verified:true}).firestore();
  const coach=ctx('coach-a'),foreign=ctx('coach-b'),client=ctx('client-a');
  const profile=db=>doc(db,base+'clients/client-1/profile/current');
  await assertSucceeds(updateDoc(profile(coach),{displayName:'Synthetic updated'}));
  const updated=await assertSucceeds(getDoc(profile(client)));
  if(updated.data().displayName!=='Synthetic updated')throw Error('Client did not see persisted profile update');
  await assertFails(updateDoc(profile(client),{displayName:'Client override'}));
  await assertFails(updateDoc(profile(foreign),{displayName:'Foreign override'}));
  await assertFails(updateDoc(profile(coach),{clientId:'other'}));
  await assertFails(updateDoc(profile(coach),{role:'coach'}));
  const schedule={program:'New',startDate:'2026-12-01',durationWeeks:16,pausedDays:0,pauseStartDate:'',programTimezone:'America/Toronto'};
  await assertFails(updateDoc(profile(client),schedule));await assertFails(updateDoc(profile(foreign),schedule));await assertFails(updateDoc(profile(coach),{durationWeeks:16}));
  await assertSucceeds(updateDoc(profile(coach),schedule));const scheduled=await assertSucceeds(getDoc(profile(client)));if(scheduled.data().durationWeeks!==16)throw Error('Client schedule not synchronized');
  await assertFails(updateDoc(profile(coach),{durationWeeks:0}));
  // Independent authenticated readers must both observe committed updates, not local pending/cache writes.
  const watch=(db,want)=>{let stop=()=>{},timer;const promise=new Promise((resolve,reject)=>{timer=setTimeout(()=>{stop();reject(Error('Confirmed schedule snapshot timed out'));},15000);stop=onSnapshot(profile(db),{includeMetadataChanges:true},s=>{if(!s.metadata.fromCache&&!s.metadata.hasPendingWrites&&s.exists()&&Object.entries(want).every(([k,v])=>s.data()[k]===v)){clearTimeout(timer);stop();resolve(s.data());}},e=>{clearTimeout(timer);stop();reject(e);});});return {promise,close(){clearTimeout(timer);stop();}};};
  const next={program:'Reassigned program',durationWeeks:20,pausedDays:7};
  const observers=[watch(coach,next),watch(client,next)];
  try{await assertSucceeds(updateDoc(profile(coach),next));await Promise.all(observers.map(x=>x.promise));}finally{observers.forEach(x=>x.close());}
  await assertFails(updateDoc(profile(client),{durationWeeks:30}));await assertFails(updateDoc(profile(foreign),{durationWeeks:30}));
  console.log('PASS: profile persistence and coach/client/tenant authorization against candidate emulator rules.');
 }finally{await env.cleanup();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});

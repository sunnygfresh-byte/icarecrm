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
  const watch=(db,label,before,want)=>{
   let stop=()=>{},timer,readyResolve,readyReject,doneResolve,doneReject,ready=false,last=null;
   const readyPromise=new Promise((a,b)=>{readyResolve=a;readyReject=b});
   const promise=new Promise((a,b)=>{doneResolve=a;doneReject=b});
   // Attach rejection handlers now; the test still awaits and fails on either rejection.
   readyPromise.catch(()=>{});promise.catch(()=>{});
   const matches=(s,v)=>Object.entries(v).every(([k,x])=>s.data()[k]===x);
   const fail=e=>{clearTimeout(timer);stop();readyReject(e);doneReject(e);};
   timer=setTimeout(()=>fail(Error(label+' confirmed snapshot timeout; ready='+ready+' last='+JSON.stringify(last))),30000);
   stop=onSnapshot(profile(db),{includeMetadataChanges:true},s=>{
    last={cache:s.metadata.fromCache,pending:s.metadata.hasPendingWrites,exists:s.exists(),program:s.exists()?s.data().program:null};
    if(s.metadata.fromCache||s.metadata.hasPendingWrites||!s.exists())return;
    if(!ready&&matches(s,before)){ready=true;readyResolve();}
    if(ready&&matches(s,want)){clearTimeout(timer);stop();doneResolve(s.data());}
   },fail);
   return {ready:readyPromise,promise,close(){clearTimeout(timer);stop();}};
  };
  const next={program:'Reassigned program',durationWeeks:20,pausedDays:7};
  // A distinct coach reader models another device, and avoids observing its own local write.
  const observers=[watch(ctx('coach-a'),'coach reader',schedule,next),watch(ctx('client-a'),'client reader',schedule,next)];
  try{
   await Promise.all(observers.map(x=>x.ready));
   await assertSucceeds(updateDoc(profile(coach),next));
   await Promise.all(observers.map(x=>x.promise));
  }finally{observers.forEach(x=>x.close());}
  await assertFails(updateDoc(profile(client),{durationWeeks:30}));await assertFails(updateDoc(profile(foreign),{durationWeeks:30}));
  console.log('PASS: profile persistence and coach/client/tenant authorization against candidate emulator rules.');
 }finally{await env.cleanup();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});

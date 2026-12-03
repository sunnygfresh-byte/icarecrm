// Candidate rules only, localhost emulator only. Exercise direct SDK access,
// independently of the portal UI. All fixtures are synthetic and disposable.
const assert=require('node:assert/strict');
const {createRequire}=require('node:module');
const fs=require('node:fs');
const r=createRequire(process.argv[2]);
const {initializeTestEnvironment,assertSucceeds,assertFails}=r('@firebase/rules-unit-testing');
const {doc,setDoc,getDoc,collection,getDocs,updateDoc,deleteDoc,serverTimestamp}=r('firebase/firestore');
const flags=['viewProfile','editContact','viewCalendar','requestAppointment','viewPrograms','viewWorkouts','logTraining','completeWorkout','recordMeasurements','viewProgress','uploadPhotos','viewPhotos','uploadDocuments','viewResources','completeOnboarding','submitCheckins','viewCheckins','viewNutrition','logNutrition','viewSharedNotes','submitNotes','exportOwn'];
const permissions=on=>Object.fromEntries(flags.map(k=>[k,on]));
const prefix='icareV4Tenants/tenant-a/clients/client-1/';
const paths=[
 ['profile/current','viewProfile',false],['contact/current','viewProfile',false],
 ['programs/record','viewPrograms',true],['workouts/record','viewWorkouts',true],
 ['calendar/record','viewCalendar',true],['trainingLogs/record','logTraining',true],
 ['messages/record','communication',true],['checkins/record','viewCheckins',true],
 ['checkinReviews/record','viewCheckins',true],['measurements/record','viewProgress',true],
 ['nutritionLogs/record','viewNutrition',true],['appointmentRequests/record','requestAppointment',true],
 ['sharedNotes/record','viewSharedNotes',true]
];
const stamp=(uid,cid='client-1')=>({clientId:cid,createdByUid:uid,createdAt:serverTimestamp()});
const createCases=[
 ['messages','communication',uid=>({...stamp(uid),senderRole:'client',text:'Synthetic message'}),{text:''}],
 ['checkins','submitCheckins',uid=>({...stamp(uid),energy:7,reflection:'Synthetic reflection',pain:''}),{energy:11}],
 ['measurements','recordMeasurements',uid=>({...stamp(uid),weightKg:75}),{weightKg:401}],
 ['trainingLogs','logTraining',uid=>({...stamp(uid),workoutId:'record',reps:8,weightKg:25,rpe:7}),{workoutId:'missing'}],
 ['nutritionLogs','logNutrition',uid=>({...stamp(uid),meal:'Breakfast',description:'Synthetic meal'}),{meal:'Invalid'}],
 ['appointmentRequests','requestAppointment',uid=>({...stamp(uid),preferredDate:'2026-12-16',details:'Synthetic request'}),{preferredDate:'invalid'}],
 ['sharedNotes','submitNotes',uid=>({...stamp(uid),authorRole:'client',text:'Synthetic note'}),{authorRole:'coach'}]
];
(async()=>{
 assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:18412');
 const env=await initializeTestEnvironment({projectId:'demo-icare-r12-permission-matrix',firestore:{host:'127.0.0.1',port:18412,rules:fs.readFileSync(process.argv[3],'utf8')}});
 let passed=0;
 const allow=async p=>{await assertSucceeds(p);passed++};
 const deny=async p=>{await assertFails(p);passed++};
 const auth=(id,verified=true)=>env.authenticatedContext(id,{email_verified:verified}).firestore();
 const own=auth('client-a'),coach=auth('coach-a'),foreign=auth('coach-b'),other=auth('client-other'),unverified=auth('client-a',false),suspended=auth('client-suspended'),anonymous=env.unauthenticatedContext().firestore();
 const admin=fn=>env.withSecurityRulesDisabled(c=>fn(c.firestore()));
 const put=(d,path,value)=>setDoc(doc(d,path),value);
 const perms=p=>admin(d=>put(d,prefix+'permissions/current',p));
 const comm=(read,send)=>admin(d=>put(d,prefix+'communicationAccess/current',{read,send}));
 try{
  await admin(async d=>{
   for(const [uid,tenantId,role,status] of [['coach-a','tenant-a','coach','active'],['coach-b','tenant-b','coach','active'],['client-a','tenant-a','client','active'],['client-other','tenant-a','client','active'],['client-suspended','tenant-a','client','suspended']]){
    await put(d,'icareV4Identities/'+uid,{tenantId,role,status});
   }
   for(const [uid,cid] of [['client-a','client-1'],['client-other','client-2'],['client-suspended','client-3']]){
    await put(d,'icareV4Tenants/tenant-a/accounts/'+uid,{uid,clientId:cid,status:'active',createdAt:new Date(),updatedAt:new Date()});
    await put(d,'icareV4Tenants/tenant-a/clientAccountIndex/'+cid,{uid,clientId:cid});
   }
   for(const [path] of paths)await put(d,prefix+path,{clientId:'client-1',title:'Synthetic fixture'});
   await put(d,prefix+'permissions/current',permissions(true));
   await put(d,prefix+'communicationAccess/current',{read:true,send:true});
  });
  // Full permission mode: every document and query checks seven identities.
  for(const [path,flag,list] of paths){
   for(const db of [own,coach])await allow(getDoc(doc(db,prefix+path)));
   for(const db of [foreign,other,unverified,suspended,anonymous])await deny(getDoc(doc(db,prefix+path)));
   if(list){
    const group=path.split('/')[0];
    for(const db of [own,coach])await allow(getDocs(collection(db,prefix+group)));
    for(const db of [foreign,other,unverified,suspended,anonymous])await deny(getDocs(collection(db,prefix+group)));
   }
  }
  // Independently withdraw each read capability and verify the specific channel.
  for(const [path,flag,list] of paths){
   await perms(permissions(true));await comm(true,true);
   if(flag==='communication')await comm(false,false);
   else await perms({...permissions(true),[flag]:false,...(flag==='logTraining'?{viewProgress:false}:{})});
   await deny(getDoc(doc(own,prefix+path)));await allow(getDoc(doc(coach,prefix+path)));
   if(list){await deny(getDocs(collection(own,prefix+path.split('/')[0])));await allow(getDocs(collection(coach,prefix+path.split('/')[0])));}
  }
  await perms(permissions(true));await comm(true,true);
  // Validate independent write permissions, malformed fields, ownership and
  // immutable historical submissions. Each record uses a unique synthetic ID.
  for(const [group,flag,payload,invalid] of createCases){
   const at=(d,id)=>doc(d,prefix+group+'/'+id);
   await allow(setDoc(at(own,'accepted'),payload('client-a')));
   await deny(setDoc(at(own,'malformed'),{...payload('client-a'),...invalid}));
   await deny(setDoc(at(own,'foreign-owner'),{...payload('client-a'),createdByUid:'client-other'}));
   await deny(setDoc(at(own,'foreign-client'),{...payload('client-a'),clientId:'client-2'}));
   await deny(setDoc(at(own,'extra-field'),{...payload('client-a'),unreviewed:true}));
   for(const [d,uid] of [[foreign,'coach-b'],[other,'client-other'],[unverified,'client-a'],[suspended,'client-suspended']])await deny(setDoc(at(d,'forbidden-'+uid),payload(uid)));
   await deny(setDoc(at(anonymous,'anonymous'),payload('client-a')));
   for(const d of [own,coach]){await deny(updateDoc(at(d,'accepted'),{clientId:'changed'}));await deny(deleteDoc(at(d,'accepted')));}
   if(flag==='communication')await comm(true,false);
   else await perms({...permissions(true),[flag]:false});
   await deny(setDoc(at(own,'revoked'),payload('client-a')));
   await perms(permissions(true));await comm(true,true);
  }
  // Mapped account status and reciprocal mapping are mandatory, even with flags enabled.
  for(const [path] of paths){
   await admin(d=>updateDoc(doc(d,'icareV4Tenants/tenant-a/accounts/client-a'),{status:'suspended'}));
   await deny(getDoc(doc(own,prefix+path)));
   await admin(d=>updateDoc(doc(d,'icareV4Tenants/tenant-a/accounts/client-a'),{status:'active'}));
  }
  await admin(d=>put(d,'icareV4Tenants/tenant-a/clientAccountIndex/client-1',{uid:'client-other',clientId:'client-1'}));
  for(const [path] of paths)await deny(getDoc(doc(own,prefix+path)));
  await admin(d=>put(d,'icareV4Tenants/tenant-a/clientAccountIndex/client-1',{uid:'client-a',clientId:'client-1'}));
  for(const [path] of paths)await allow(getDoc(doc(own,prefix+path)));
  console.log('PASS candidate direct-access authorization matrix: '+passed+' independent read, query, write, revocation and isolation assertions.');
 }finally{await env.cleanup();}
})().catch(e=>{console.error('Candidate authorization matrix failed:',String(e?.message||e).slice(0,1200));process.exitCode=1;});

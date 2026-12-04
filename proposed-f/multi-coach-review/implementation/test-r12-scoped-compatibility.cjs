// Loopback demo only. Compare legacy behavior, scoped activation, and restoration.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {createRequire}=require('node:module');
const r=createRequire(process.argv[2]);
const {initializeTestEnvironment,assertSucceeds,assertFails}=r('@firebase/rules-unit-testing');
const {doc,setDoc,getDoc,updateDoc,serverTimestamp}=r('firebase/firestore');
const addr=process.env.FIRESTORE_EMULATOR_HOST||'';
assert.match(addr,/^127\.0\.0\.1:\d{4,5}$/);
const port=Number(addr.split(':')[1]);assert(port>1023&&port<65536);
const projectId='demo-icare-r12-scoped-compatibility';
const previous=fs.readFileSync(process.argv[3],'utf8'),scoped=fs.readFileSync(process.argv[4],'utf8');
async function phase(rules,on){
 const env=await initializeTestEnvironment({projectId,firestore:{host:'127.0.0.1',port,rules}});
 let n=0;
 const allow=async p=>{await assertSucceeds(p);n++};
 const deny=async p=>{await assertFails(p);n++};
 const auth=uid=>env.authenticatedContext(uid,{email_verified:true}).firestore();
 const guests=env.unauthenticatedContext().firestore();
 const root=t=>'icareV4Tenants/'+t+'/clients/client-1/';
 const registry=t=>'icareR12AcceptanceTenants/'+t;
 try{
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async c=>{
   const d=c.firestore();
   for(const t of ['tenant-a','tenant-b','tenant-c']){
    for(const role of ['coach','client'])await setDoc(doc(d,'icareV4Identities',role+'-'+t),{tenantId:t,role,status:'active'});
    await setDoc(doc(d,'icareV4Tenants/'+t+'/accounts/client-'+t),{uid:'client-'+t,clientId:'client-1',status:'active'});
    await setDoc(doc(d,'icareV4Tenants/'+t+'/clientAccountIndex/client-1'),{uid:'client-'+t,clientId:'client-1'});
    await setDoc(doc(d,root(t)+'permissions/current'),{uploadPhotos:true,uploadDocuments:true,viewPrograms:true});
   }
   await setDoc(doc(d,registry('tenant-a')),{enabled:true});
   await setDoc(doc(d,registry('tenant-c')),{enabled:'true'});
  });
  for(const t of ['tenant-a','tenant-b','tenant-c']){
   const coach=auth('coach-'+t),client=auth('client-'+t),foreign=auth('coach-'+(t==='tenant-a'?'tenant-b':'tenant-a'));
   for(const db of [coach,client,foreign,guests]){
    await deny(getDoc(doc(db,registry(t))));
    await deny(setDoc(doc(db,registry(t)),{enabled:true}));
   }
   const active=on&&t==='tenant-a';
   for(const group of ['programs','workouts','calendar']){
    const at=(db,id)=>doc(db,root(t)+group+'/'+id);
    const data={title:'Synthetic',editorOrigin:'r12-coach-editor',revision:1,clientId:'client-1',createdByUid:'coach-'+t,createdAt:serverTimestamp(),updatedAt:serverTimestamp(),...(group==='calendar'?{date:'2026-12-16',time:'10:00'}:{})};
    await allow(setDoc(at(coach,'legacy'),{title:'Legacy'}));
    await allow(updateDoc(at(coach,'legacy'),{title:'Legacy update'}));
    await deny(setDoc(at(foreign,'foreign'),data));
    await allow(setDoc(at(coach,'managed'),data));
    await (active?deny:allow)(setDoc(at(coach,'invalid'),{...data,createdByUid:'wrong'}));
    await (active?deny:allow)(updateDoc(at(coach,'managed'),{revision:1,title:'Stale',updatedAt:serverTimestamp()}));
    await allow(updateDoc(at(coach,'managed'),{revision:2,title:'New',updatedAt:serverTimestamp()}));
   }
   for(const kind of ['client-photo','client-document']){
    const at=db=>doc(db,root(t)+'privateMediaConsent/'+kind);
    const data={uid:'client-'+t,clientId:'client-1',granted:true,updatedAt:serverTimestamp()};
    await (active?allow:deny)(setDoc(at(client),data));
    await (active?allow:deny)(getDoc(at(coach)));
    await deny(getDoc(at(foreign)));
    await deny(setDoc(at(coach),data));
    await (active?allow:deny)(setDoc(at(client),{...data,granted:false}));
   }
  }
  if(on){
   await env.withSecurityRulesDisabled(c=>setDoc(doc(c.firestore(),registry('tenant-a')),{enabled:false}));
   const c=auth('client-tenant-a');
   await deny(getDoc(doc(c,root('tenant-a')+'privateMediaConsent/client-photo')));
   await deny(setDoc(doc(c,root('tenant-a')+'privateMediaConsent/client-photo'),{uid:'client-tenant-a',clientId:'client-1',granted:true,updatedAt:serverTimestamp()}));
  }
  return n;
 }finally{await env.cleanup();}
}
(async()=>{
 const a=await phase(previous,false),b=await phase(scoped,true),c=await phase(previous,false);
 assert.equal(a,c);assert.equal(b,a+2);
 console.log('PASS: legacy baseline '+a+', scoped '+b+', restored baseline '+c+' emulator assertions; administrator registry denial, unregistered and malformed entries, cross-tenant denial, managed revisions and consent.');
})().catch(e=>{console.error('Scoped comparison failed:',String(e.message).slice(0,1000));process.exitCode=1;});

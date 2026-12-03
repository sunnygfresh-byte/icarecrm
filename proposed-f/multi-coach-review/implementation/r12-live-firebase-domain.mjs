import assert from 'node:assert/strict';
export const project='icare-beta-v4';
export const safeId=v=>typeof v==='string'&&/^synthetic-[A-Za-z0-9_-]{1,89}$/.test(v);
export const fields=(doc,key)=>doc?.fields?.[key]?.stringValue;
export const permitted=(doc,key)=>doc?.fields?.[key]?.booleanValue===true;
export const recordPaths=[
 ['profile/current','viewProfile',false],['contact/current','viewProfile',false],
 ['programs','viewPrograms',true],['workouts','viewWorkouts',true],
 ['calendar','viewCalendar',true],['trainingLogs','training',true],
 ['messages','communication',true],['checkins','viewCheckins',true],
 ['checkinReviews','viewCheckins',true],['measurements','viewProgress',true],
 ['nutritionLogs','viewNutrition',true],['appointmentRequests','requestAppointment',true],
 ['sharedNotes','viewSharedNotes',true]
];
export function checkClaims(token,now=Math.floor(Date.now()/1000)){
 assert(typeof token==='string'&&/^[\w.-]{1,4096}$/.test(token));
 const parts=token.split('.');assert.equal(parts.length,3);
 const c=JSON.parse(Buffer.from(parts[1],'base64url').toString('utf8'));
 assert(c.aud===project&&c.iss==='https://securetoken.google.com/'+project&&c.email_verified===true);
 assert(safeId(c.sub)&&Number.isSafeInteger(c.exp)&&c.exp>now&&Number.isSafeInteger(c.auth_time)&&c.auth_time<=now);
 return c.sub;
}
export function validateActors(actors){
 const a=actors;
 for(const name of ['coachA','coachB','clientA','clientB']){
  assert(safeId(a[name]?.uid)&&safeId(a[name]?.tenant));
  assert.equal(a[name].role,name.startsWith('coach')?'coach':'client');
  if(name.startsWith('client'))assert(safeId(a[name].cid));
 }
 assert.equal(new Set(Object.values(a).map(x=>x.uid)).size,4);
 assert.equal(a.coachA.tenant,a.clientA.tenant);assert.equal(a.coachB.tenant,a.clientB.tenant);
 assert.notEqual(a.coachA.tenant,a.coachB.tenant);assert.notEqual(a.clientA.cid,a.clientB.cid);
}
export function clientReadExpected(flag,p,comm){
 return flag==='training'?permitted(p,'logTraining')||permitted(p,'viewProgress'):flag==='communication'?permitted(comm,'read'):permitted(p,flag);
}
export function checkReadStatus(status,allowed,collection){
 // A missing permitted document is acceptable for a capability check, but
 // it cannot count as persisted-data evidence. Queries must succeed (200).
 if(allowed)assert(collection?status===200:[200,404].includes(status));
 else assert.equal(status,403);
 return allowed&&status===200;
}

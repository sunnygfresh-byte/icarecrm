// Only synthetic emulator fixtures. No production data or credentials.
import {initializeApp} from 'firebase-admin/app';
import {getFirestore,FieldValue} from 'firebase-admin/firestore';
import {preset} from '../../authorization/policy.mjs';
if(process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099'||process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080')throw Error('Both loopback emulators required');
const db=getFirestore(initializeApp({projectId:'demo-icare-v4'}));
const a='clients/demo-a/', b='clients/demo-b/';
const mode=process.argv[2];
if(mode==='revoke'){
 await db.doc(a+'photoConsent/current').update({granted:false,updatedAt:FieldValue.serverTimestamp()});
 await db.doc(a+'communicationAccess/current').update({read:false,send:false});
 await db.doc(a+'permissions/current').update({viewCalendar:false});
}else if(mode==='suspend'){
 await db.doc('accounts/demo-client-a').update({status:'suspended',updatedAt:FieldValue.serverTimestamp()});
}else if(mode==='seed'){
 const p=preset('Full Coaching Client'); await db.doc(a+'permissions/current').set(p);
 await db.doc(a+'photoConsent/current').set({granted:true,updatedAt:FieldValue.serverTimestamp()});
 await db.doc(a+'communicationAccess/current').set({read:true,send:true});
 for(const [root,label] of [[a,'Alpha'],[b,'Beta']]){
  await db.doc(root+'calendar/event-1').set({title:label+' appointment',date:'2026-12-01'});
  await db.doc(root+'workouts/workout-1').set({title:label+' workout'});
 }
 await db.doc(a+'messages/coach-greeting').set({clientId:'demo-a',createdByUid:'demo-coach',senderRole:'coach',text:'Alpha private greeting',createdAt:FieldValue.serverTimestamp()});
}else if(mode==='verify'){
 const read=async (root,k)=> (await db.collection(root+k).get()).docs.map(d=>d.data());
 const has=(records,fn)=>records.some(fn);
 const checks=[
  has(await read(a,'trainingLogs'),r=>r.workoutId==='workout-1'&&r.reps===9&&r.weightKg===26&&r.createdByUid==='demo-client-a'),
  has(await read(a,'measurements'),r=>r.weightKg===78.5&&r.createdByUid==='demo-client-a'),
  has(await read(a,'checkins'),r=>r.reflection==='Alpha check-in'&&r.createdByUid==='demo-client-a'),
  has(await read(a,'messages'),r=>r.text==='Alpha private reply'&&r.createdByUid==='demo-client-a'),
  has(await read(a,'photoUploads'),r=>r.filename==='alpha.jpg'&&r.createdByUid==='demo-client-a'),
  has(await read(a,'documentUploads'),r=>r.filename==='alpha.pdf'&&r.createdByUid==='demo-client-a'),
  (await db.doc(a+'contact/current').get()).data().goal==='Alpha contact goal'
 ];
 if(!checks.every(Boolean))throw Error('Expected synthetic writes missing: '+JSON.stringify(checks));
 for(const kind of ['trainingLogs','measurements','checkins','messages','photoUploads','documentUploads'])if((await read(b,kind)).length)throw Error('Unexpected foreign write '+kind);
 console.log('PASS: confirmed native form writes stored only under client A');
}else throw Error('Unknown test operation');

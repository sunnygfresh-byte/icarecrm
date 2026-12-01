// Synthetic fixture changes, only inside the local Auth and Firestore emulators.
import {initializeApp} from 'firebase-admin/app';
import {getFirestore,FieldValue} from 'firebase-admin/firestore';
import {preset} from '../../authorization/policy.mjs';
if(process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099'||process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080')throw Error('Loopback required');
const db=getFirestore(initializeApp({projectId:'demo-icare-v4'}));
const a='clients/demo-a/',b='clients/demo-b/';
const now=()=>FieldValue.serverTimestamp();
switch(process.argv[2]){
 case 'phase5':{
  await db.doc(a+'permissions/current').update({viewNutrition:true,logNutrition:true,requestAppointment:true,viewSharedNotes:true,submitNotes:true,uploadDocuments:true,viewResources:true});
  break;
 }
 case 'phase5-revoke':{
  await db.doc(a+'permissions/current').update({viewNutrition:false,logNutrition:false,requestAppointment:false,viewSharedNotes:false,submitNotes:false,uploadDocuments:false,viewResources:false});
  break;
 }
 case 'prepare':{
  const batch=db.batch();
  batch.set(db.doc(a+'permissions/current'),preset('Full Coaching Client'));
  batch.set(db.doc(b+'permissions/current'),preset('Read-Only Client'));
  batch.set(db.doc(a+'communicationAccess/current'),{read:true,send:true});
  batch.set(db.doc(a+'photoConsent/current'),{granted:true,updatedAt:now()});
  batch.update(db.doc(a+'calendar/event-1'),{title:'Appointment A only'});
  batch.update(db.doc(b+'calendar/event-1'),{title:'Appointment B only'});
  batch.update(db.doc(a+'workouts/workout-1'),{title:'Workout A only'});
  batch.update(db.doc(b+'workouts/workout-1'),{title:'Workout B only'});
  batch.set(db.doc(a+'messages/coach-note'),{clientId:'demo-a',createdByUid:'demo-coach',senderRole:'coach',text:'Private synthetic coach note A',createdAt:now()});
  await batch.commit();break;
 }
 case 'revoke':{
  const batch=db.batch();
  batch.update(db.doc(a+'photoConsent/current'),{granted:false,updatedAt:now()});
  batch.update(db.doc(a+'communicationAccess/current'),{read:false,send:false});
  batch.update(db.doc(a+'permissions/current'),{viewCalendar:false,uploadDocuments:false,viewResources:false});
  await batch.commit();break;
 }
 case 'suspend':
  await db.doc('accounts/demo-client-a').update({status:'suspended',updatedAt:now()});break;
 default:throw Error('Unknown synthetic fixture command');
}

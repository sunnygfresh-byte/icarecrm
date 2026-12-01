// Staged live V4 adapter; NOT imported by any deployed preview or production entry.
import {initializeApp} from 'firebase/app';
import {initializeAuth,inMemoryPersistence,signInWithEmailAndPassword,signOut,onAuthStateChanged,reload,getIdTokenResult} from 'firebase/auth';
import {initializeFirestore,memoryLocalCache} from 'firebase/firestore';
import {idValid} from '../authorization/policy.mjs';
import {betaConfig} from '../private-beta/config.mjs';
import {collection,doc,query,orderBy,limit,onSnapshot,getDocFromServer,runTransaction,serverTimestamp} from 'firebase/firestore';
import {scope,message,checkin,measurement,review,communications} from '../authorization/workflow-model.mjs';
import {contactInput,trainingLogInput,nutritionInput,appointmentInput,sharedNoteInput} from '../sync/module-input.mjs';
export function createProductionCandidateAdapter({firebase,coachUid,expectedOrigin,releaseAuthorized=false}){
 if(releaseAuthorized!==true||location.protocol!=='https:'||location.origin!==expectedOrigin||location.hostname==='v4-proposed-f.icarecrm.pages.dev'||firebase?.projectId!=='icare-crm'||firebase?.authDomain!=='icare-crm.firebaseapp.com'||firebase?.appId!=='1:810573682570:web:501c06f852f0ff91291a73'||!idValid(coachUid)||coachUid==='demo-coach')throw Error('Live V4 configuration not authorized');
 return createAdapter(firebase,coachUid,'icare-v4-live');
}
export function createPrivateBetaAdapter(input){
 const c=betaConfig(input);
 if(location.protocol!=='https:'||location.origin!==c.origin)throw Error('Beta origin mismatch');
 return createAdapter(c.firebase,c.coachUid,'icare-v4-beta',new Set([c.coachUid,c.clientAUid,c.clientBUid]));
}
function createAdapter(firebase,coachUid,appName,allowed=null){
 const app=initializeApp(firebase,appName),auth=initializeAuth(app,{persistence:inMemoryPersistence}),db=initializeFirestore(app,{localCache:memoryLocalCache()});
 const prefix=['icareV4','workspace'];
 const ref=(...segments)=>doc(db,...prefix,...segments);
 const get=async (...segments)=>{const s=await getDocFromServer(ref(...segments));return s.exists()?s.data():null;};
 const a={coachUid,currentUser:()=>auth.currentUser,observe:fn=>onAuthStateChanged(auth,fn),
 login:(email,password)=>signInWithEmailAndPassword(auth,email,password),logout:()=>signOut(auth),
 verify:async user=>{if(allowed&&!allowed.has(user.uid))throw Error('Beta account not invited');await reload(user);const token=await getIdTokenResult(user,true);return {uid:user.uid,emailVerified:token.claims.email_verified===true};},
 accountFromServer:uid=>get('accounts',uid),reverseFromServer:cid=>get('clientAccountIndex',cid),permissionsFromServer:cid=>get('clients',cid,'permissions','current')};
 const comm=cid=>ref('clients',cid,'communicationAccess','current');
 const col=(cid,kind)=>collection(db,...prefix,'clients',cid,kind);
 const watchDoc=(ref,ok,err)=>{let confirmed=false;return onSnapshot(ref,{includeMetadataChanges:true},s=>{if(s.metadata.fromCache){if(confirmed)err(Error('Connection unavailable'));return;}if(!s.metadata.hasPendingWrites){confirmed=true;ok(s.exists()?s.data():null);}},err);};
 const validKinds=new Set(['messages','checkins','checkinReviews','measurements','trainingLogs','nutritionLogs','appointmentRequests','sharedNotes']);
 const singletons=new Set(['profile','contact']);
 const lists=new Set(['programs','workouts','calendar']);
 return {...a,
  communicationFromServer:async cid=>{const s=await getDocFromServer(comm(cid));return s.exists()?s.data():null;},
  watchAccount:(uid,ok,err)=>watchDoc(ref('accounts',uid),ok,err),
  watchReverse:(cid,ok,err)=>watchDoc(ref('clientAccountIndex',cid),ok,err),
  watchPermissions:(cid,ok,err)=>watchDoc(ref('clients',cid,'permissions','current'),ok,err),
  watchCommunication:(cid,ok,err)=>watchDoc(comm(cid),ok,err),
  watchRows(cid,kind,ok,err){
   if(singletons.has(kind))return onSnapshot(ref('clients',cid,kind,'current'),{includeMetadataChanges:true},s=>ok(s.exists()?[{...s.data(),id:s.id}]:[],s.metadata),err);
   if(lists.has(kind))return onSnapshot(query(col(cid,kind),limit(100)),{includeMetadataChanges:true},s=>ok(s.docs.map(d=>({...d.data(),id:d.id})),s.metadata),err);
   if(!validKinds.has(kind))throw Error('Unknown channel');
   return onSnapshot(query(col(cid,kind),orderBy('createdAt','desc'),limit(100)),{includeMetadataChanges:true},s=>ok(s.docs.map(d=>({...d.data(),id:d.id})),s.metadata),err);
  },
  async write(s,cid,kind,input){if(auth.currentUser?.uid!==s.identity.uid)throw Error('Session changed');scope(s,cid,undefined,coachUid);let fields,name;
   switch(kind){case 'send':name='messages';fields={...message(input),senderRole:s.role};break;
    case 'submitCheckin':if(s.role!=='client')throw Error('Access denied');scope(s,cid,'submitCheckins',coachUid);name='checkins';fields=checkin(input);break;
    case 'recordWeight':scope(s,cid,'recordMeasurements',coachUid);name='measurements';fields=measurement(input);break;
    case 'reviewCheckin':if(s.role!=='coach')throw Error('Access denied');name='checkinReviews';fields=review(input);break;
    case 'editContact':scope(s,cid,'editContact',coachUid);fields=contactInput(input);await runTransaction(db,async tx=>{if(auth.currentUser?.uid!==s.identity.uid)throw Error('Session changed');tx.set(ref('clients',cid,'contact','current'),{...fields,clientId:cid,updatedAt:serverTimestamp()});});return;
    case 'logNutrition':if(s.role!=='client')throw Error('Access denied');scope(s,cid,'logNutrition',coachUid);name='nutritionLogs';fields=nutritionInput(input);break;
    case 'requestAppointment':if(s.role!=='client')throw Error('Access denied');scope(s,cid,'requestAppointment',coachUid);name='appointmentRequests';fields=appointmentInput(input);break;
    case 'submitNote':scope(s,cid,'submitNotes',coachUid);name='sharedNotes';fields={...sharedNoteInput(input),authorRole:s.role};break;
    case 'logTraining':scope(s,cid,'logTraining',coachUid);name='trainingLogs';fields=trainingLogInput(input);break;
    case 'setMessaging':if(s.role!=='coach')throw Error('Access denied');await runTransaction(db,async tx=>{if(auth.currentUser?.uid!==s.identity.uid)throw Error('Session changed');tx.set(comm(cid),communications(input));});return;
    default:throw Error('Unknown action');}
   const recordRef=doc(col(cid,name));await runTransaction(db,async tx=>{if(auth.currentUser?.uid!==s.identity.uid)throw Error('Session changed');tx.set(recordRef,{...fields,clientId:cid,createdByUid:s.identity.uid,createdAt:serverTimestamp()});});return recordRef.id;
  }
 };
}

// Review only; not imported by any deployed preview or production entry.
import {initializeApp} from 'firebase/app';
import {initializeAuth,inMemoryPersistence,signInWithEmailAndPassword,signOut,onAuthStateChanged,reload,getIdTokenResult} from 'firebase/auth';
import {initializeFirestore,memoryLocalCache} from 'firebase/firestore';
import {idValid} from '../authorization/policy.mjs';
import {collection,doc,query,orderBy,documentId,startAfter,limit,onSnapshot,getDocFromServer,getDocsFromServer,runTransaction,serverTimestamp} from 'firebase/firestore';
import {scope,message,checkin,measurement,review,communications} from '../authorization/workflow-model.mjs';
import {contactInput,trainingLogInput,nutritionInput,appointmentInput,sharedNoteInput} from '../sync/module-input.mjs';
export function createMultiCoachReviewAdapter({firebase,origin}){
 if(!/^icare-beta-[a-z0-9-]+$/.test(firebase?.projectId)||firebase.authDomain!==firebase.projectId+'.firebaseapp.com'||!/^https:\/\/icare-beta-[a-z0-9-]+\.pages\.dev$/.test(origin)||location.origin!==origin)throw Error('Separate beta origin/project required');
 const appName='icare-v4-multi-coach-review';
 let membership=null,coachUid='unverified-coach',generation=0;
 const app=initializeApp(firebase,appName),auth=initializeAuth(app,{persistence:inMemoryPersistence}),db=initializeFirestore(app,{localCache:memoryLocalCache()});
 const prefix=()=>{if(!membership||auth.currentUser?.uid!==membership.uid)throw Error('Membership unavailable');return ['icareV4Tenants',membership.tenantId];};
 const ref=(...segments)=>doc(db,...prefix(),...segments);
 const identityRef=uid=>doc(db,'icareV4Identities',uid);
 const reset=()=>{generation++;membership=null;coachUid='unverified-coach';};
 const get=async (...segments)=>{const s=await getDocFromServer(ref(...segments));return s.exists()?s.data():null;};
 const a={get coachUid(){return coachUid;},currentUser:()=>auth.currentUser,observe:fn=>onAuthStateChanged(auth,u=>{reset();fn(u);}),
 login:(email,password)=>{reset();return signInWithEmailAndPassword(auth,email,password);},logout:()=>{reset();return signOut(auth);},
 verify:async user=>{reset();const g=generation;await reload(user);const token=await getIdTokenResult(user,true);if(token.claims.email_verified!==true)throw Error('Verification required');const snap=await getDocFromServer(identityRef(user.uid));const m=snap.data();if(g!==generation||auth.currentUser?.uid!==user.uid||!idValid(user.uid)||!idValid(m?.tenantId)||!['coach','client'].includes(m?.role)||m.status!=='active')throw Error('Membership denied');membership=Object.freeze({uid:user.uid,tenantId:m.tenantId,role:m.role,status:m.status});if(m.role==='coach')coachUid=user.uid;return {uid:user.uid,emailVerified:true,tenantId:m.tenantId,role:m.role};},
 accountFromServer:uid=>get('accounts',uid),reverseFromServer:cid=>get('clientAccountIndex',cid),permissionsFromServer:cid=>get('clients',cid,'permissions','current')};
 const comm=cid=>ref('clients',cid,'communicationAccess','current');
 const col=(cid,kind)=>collection(db,...prefix(),'clients',cid,kind);
 const watchDoc=(ref,ok,err)=>{let confirmed=false;return onSnapshot(ref,{includeMetadataChanges:true},s=>{if(s.metadata.fromCache){if(confirmed)err(Error('Connection unavailable'));return;}if(!s.metadata.hasPendingWrites){confirmed=true;ok(s.exists()?s.data():null);}},err);};
 const validKinds=new Set(['messages','checkins','checkinReviews','measurements','trainingLogs','nutritionLogs','appointmentRequests','sharedNotes']);
 const singletons=new Set(['profile','contact']);
 const lists=new Set(['programs','workouts','calendar']);
 return {...a,get coachUid(){return coachUid;},
  invalidate:reset,
  watchMembership:(uid,ok,err)=>watchDoc(identityRef(uid),ok,err),
  async roster(){if(membership?.role!=='coach')throw Error('Coach required');const g=generation,base=collection(db,...prefix(),'accounts'),out=[];let cursor=null;do{const snap=await getDocsFromServer(query(base,orderBy(documentId()),...(cursor?[startAfter(cursor)]:[]),limit(100)));if(g!==generation||membership?.role!=='coach')throw Error('Session changed');for(const d of snap.docs){const x=d.data();if(x.status==='active'&&idValid(x.clientId))out.push(x.clientId);}cursor=snap.docs.length===100?snap.docs.at(-1):null;}while(cursor);return [...new Set(out)];},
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
  async write(s,cid,kind,input){if(auth.currentUser?.uid!==s.identity.uid||membership?.tenantId!==s.identity.tenantId||membership?.role!==s.role)throw Error('Session changed');scope(s,cid,undefined,coachUid);let fields,name;
   switch(kind){case 'send':name='messages';fields={...message(input),senderRole:s.role};break;
    case 'submitCheckin':if(s.role!=='client')throw Error('Access denied');scope(s,cid,'submitCheckins',coachUid);name='checkins';fields=checkin(input);break;
    case 'recordWeight':scope(s,cid,'recordMeasurements',coachUid);name='measurements';fields=measurement(input);break;
    case 'reviewCheckin':if(s.role!=='coach')throw Error('Access denied');name='checkinReviews';fields=review(input);break;
    case 'editContact':scope(s,cid,'editContact',coachUid);fields=contactInput(input);await runTransaction(db,async tx=>{if(auth.currentUser?.uid!==s.identity.uid||membership?.tenantId!==s.identity.tenantId||membership?.role!==s.role)throw Error('Session changed');tx.set(ref('clients',cid,'contact','current'),{...fields,clientId:cid,updatedAt:serverTimestamp()});});return;
    case 'logNutrition':if(s.role!=='client')throw Error('Access denied');scope(s,cid,'logNutrition',coachUid);name='nutritionLogs';fields=nutritionInput(input);break;
    case 'requestAppointment':if(s.role!=='client')throw Error('Access denied');scope(s,cid,'requestAppointment',coachUid);name='appointmentRequests';fields=appointmentInput(input);break;
    case 'submitNote':scope(s,cid,'submitNotes',coachUid);name='sharedNotes';fields={...sharedNoteInput(input),authorRole:s.role};break;
    case 'logTraining':scope(s,cid,'logTraining',coachUid);name='trainingLogs';fields=trainingLogInput(input);break;
    case 'setMessaging':if(s.role!=='coach')throw Error('Access denied');await runTransaction(db,async tx=>{if(auth.currentUser?.uid!==s.identity.uid||membership?.tenantId!==s.identity.tenantId||membership?.role!==s.role)throw Error('Session changed');tx.set(comm(cid),communications(input));});return;
    default:throw Error('Unknown action');}
   const recordRef=doc(col(cid,name));await runTransaction(db,async tx=>{if(auth.currentUser?.uid!==s.identity.uid||membership?.tenantId!==s.identity.tenantId||membership?.role!==s.role)throw Error('Session changed');tx.set(recordRef,{...fields,clientId:cid,createdByUid:s.identity.uid,createdAt:serverTimestamp()});});return recordRef.id;
  }
 };
}

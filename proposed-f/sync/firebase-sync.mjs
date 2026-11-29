// Emulator-only live snapshots and online-only transactions. No production configuration.
import {emulatorAdapter} from '../authorization/firebase-adapter.mjs';
import {collection,doc,query,orderBy,limit,onSnapshot,getDocFromServer,runTransaction,serverTimestamp} from 'firebase/firestore';
import {scope,message,checkin,measurement,review,communications} from '../authorization/workflow-model.mjs';
import {contactInput,trainingLogInput} from './module-input.mjs';
export function syncAdapter(){
 const a=emulatorAdapter(),{db,auth}=a;
 const comm=cid=>doc(db,'clients',cid,'communicationAccess','current');
 const col=(cid,kind)=>collection(db,'clients',cid,kind);
 const watchDoc=(ref,ok,err)=>{let confirmed=false;return onSnapshot(ref,{includeMetadataChanges:true},s=>{if(s.metadata.fromCache){if(confirmed)err(Error('Connection unavailable'));return;}if(!s.metadata.hasPendingWrites){confirmed=true;ok(s.exists()?s.data():null);}},err);};
 const validKinds=new Set(['messages','checkins','checkinReviews','measurements','trainingLogs']);
 const singletons=new Set(['profile','contact']);
 const lists=new Set(['programs','workouts','calendar']);
 return {...a,
  communicationFromServer:async cid=>{const s=await getDocFromServer(comm(cid));return s.exists()?s.data():null;},
  watchAccount:(uid,ok,err)=>watchDoc(doc(db,'accounts',uid),ok,err),
  watchReverse:(cid,ok,err)=>watchDoc(doc(db,'clientAccountIndex',cid),ok,err),
  watchPermissions:(cid,ok,err)=>watchDoc(doc(db,'clients',cid,'permissions','current'),ok,err),
  watchCommunication:(cid,ok,err)=>watchDoc(comm(cid),ok,err),
  watchRows(cid,kind,ok,err){
   if(singletons.has(kind))return onSnapshot(doc(db,'clients',cid,kind,'current'),{includeMetadataChanges:true},s=>ok(s.exists()?[{...s.data(),id:s.id}]:[],s.metadata),err);
   if(lists.has(kind))return onSnapshot(query(col(cid,kind),limit(100)),{includeMetadataChanges:true},s=>ok(s.docs.map(d=>({...d.data(),id:d.id})),s.metadata),err);
   if(!validKinds.has(kind))throw Error('Unknown channel');
   return onSnapshot(query(col(cid,kind),orderBy('createdAt','desc'),limit(100)),{includeMetadataChanges:true},s=>ok(s.docs.map(d=>({...d.data(),id:d.id})),s.metadata),err);
  },
  async write(s,cid,kind,input){if(auth.currentUser?.uid!==s.identity.uid)throw Error('Session changed');scope(s,cid);let fields,name;
   switch(kind){case 'send':name='messages';fields={...message(input),senderRole:s.role};break;
    case 'submitCheckin':if(s.role!=='client')throw Error('Access denied');scope(s,cid,'submitCheckins');name='checkins';fields=checkin(input);break;
    case 'recordWeight':scope(s,cid,'recordMeasurements');name='measurements';fields=measurement(input);break;
    case 'reviewCheckin':if(s.role!=='coach')throw Error('Access denied');name='checkinReviews';fields=review(input);break;
    case 'editContact':scope(s,cid,'editContact');fields=contactInput(input);await runTransaction(db,async tx=>{if(auth.currentUser?.uid!==s.identity.uid)throw Error('Session changed');tx.set(doc(db,'clients',cid,'contact','current'),{...fields,clientId:cid,updatedAt:serverTimestamp()});});return;
    case 'logTraining':scope(s,cid,'logTraining');name='trainingLogs';fields=trainingLogInput(input);break;
    case 'setMessaging':if(s.role!=='coach')throw Error('Access denied');await runTransaction(db,async tx=>{if(auth.currentUser?.uid!==s.identity.uid)throw Error('Session changed');tx.set(comm(cid),communications(input));});return;
    default:throw Error('Unknown action');}
   const ref=doc(col(cid,name));await runTransaction(db,async tx=>{if(auth.currentUser?.uid!==s.identity.uid)throw Error('Session changed');tx.set(ref,{...fields,clientId:cid,createdByUid:s.identity.uid,createdAt:serverTimestamp()});});return ref.id;
  }
 };
}

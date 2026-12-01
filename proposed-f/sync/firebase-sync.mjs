// Emulator-only live snapshots and online-only transactions. No production configuration.
import {emulatorAdapter} from '../authorization/firebase-adapter.mjs';
import {collection,doc,query,orderBy,limit,onSnapshot,getDocFromServer,runTransaction,serverTimestamp} from 'firebase/firestore';
import {scope,message,checkin,measurement,review,communications} from '../authorization/workflow-model.mjs';
import {contactInput,trainingLogInput,nutritionInput,appointmentInput,sharedNoteInput} from './module-input.mjs';
import {uploadInput,uploadPermissionInput} from './upload-input.mjs';
export function syncAdapter(){
 const a=emulatorAdapter(),{db,auth}=a;
 const comm=cid=>doc(db,'clients',cid,'communicationAccess','current');
 const col=(cid,kind)=>collection(db,'clients',cid,kind);
 const watchDoc=(ref,ok,err)=>{let confirmed=false;return onSnapshot(ref,{includeMetadataChanges:true},s=>{if(s.metadata.fromCache){if(confirmed)err(Error('Connection unavailable'));return;}if(!s.metadata.hasPendingWrites){confirmed=true;ok(s.exists()?s.data():null);}},err);};
 const validKinds=new Set(['messages','checkins','checkinReviews','measurements','trainingLogs','nutritionLogs','appointmentRequests','sharedNotes']);
 const singletons=new Set(['profile','contact']);
 const lists=new Set(['programs','workouts','calendar']);
 const photoConsent=cid=>doc(db,'clients',cid,'photoConsent','current');
 const mediaRows=(cid,kind,ok,err)=>onSnapshot(query(col(cid,kind),orderBy('createdAt','desc'),limit(20)),{includeMetadataChanges:true},s=>ok(s.docs.map(d=>{const {filename,mime,createdAt,createdByUid,clientId}=d.data();return {id:d.id,filename,mime,createdAt,createdByUid,clientId};}),s.metadata),err);
 return {...a,mediaEnabled:true,
  communicationFromServer:async cid=>{const s=await getDocFromServer(comm(cid));return s.exists()?s.data():null;},
  watchAccount:(uid,ok,err)=>watchDoc(doc(db,'accounts',uid),ok,err),
  watchReverse:(cid,ok,err)=>watchDoc(doc(db,'clientAccountIndex',cid),ok,err),
  watchPermissions:(cid,ok,err)=>watchDoc(doc(db,'clients',cid,'permissions','current'),ok,err),
  watchCommunication:(cid,ok,err)=>watchDoc(comm(cid),ok,err),
  watchRows(cid,kind,ok,err){
   if(kind==='photoConsent')return onSnapshot(photoConsent(cid),{includeMetadataChanges:true},s=>ok(s.exists()?[{granted:s.data().granted===true}]:[],s.metadata),err);
   if(kind==='documentUploads')return mediaRows(cid,kind,ok,err);
   if(kind==='photoUploads'){
    let active=true,stop=()=>{},epoch=0;
    const consent=onSnapshot(photoConsent(cid),{includeMetadataChanges:true},s=>{if(!active)return;const e=++epoch;stop();stop=()=>{};ok([],s.metadata);if(s.metadata.fromCache||s.metadata.hasPendingWrites||!s.exists()||s.data().granted!==true)return;stop=mediaRows(cid,kind,(rows,meta)=>{if(active&&e===epoch)ok(rows,meta);},async error=>{
      if(!active||e!==epoch)return;
      // Consent withdrawal can invalidate the query before its consent
      // listener runs. Clear metadata immediately and verify server consent;
      // suppress only that expected denial, not other access failures.
      ok([],{fromCache:false,hasPendingWrites:false});
      if(error?.code!=='permission-denied'){err(error);return;}
      try{const current=await getDocFromServer(photoConsent(cid));if(active&&e===epoch&&current.exists()&&current.data().granted===true)err(error);}
      catch{if(active&&e===epoch)err(error);}
     });},err);
    return ()=>{active=false;epoch++;stop();consent();};
   }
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
    case 'logNutrition':if(s.role!=='client')throw Error('Access denied');scope(s,cid,'logNutrition');name='nutritionLogs';fields=nutritionInput(input);break;
    case 'requestAppointment':if(s.role!=='client')throw Error('Access denied');scope(s,cid,'requestAppointment');name='appointmentRequests';fields=appointmentInput(input);break;
    case 'submitNote':scope(s,cid,'submitNotes');name='sharedNotes';fields={...sharedNoteInput(input),authorRole:s.role};break;
    case 'logTraining':scope(s,cid,'logTraining');name='trainingLogs';fields=trainingLogInput(input);break;
    case 'uploadPhoto':case 'uploadDocument':if(s.role!=='client')throw Error('Access denied');scope(s,cid,kind==='uploadPhoto'?'uploadPhotos':'uploadDocuments');name=kind==='uploadPhoto'?'photoUploads':'documentUploads';fields=uploadInput(input,kind);break;
    case 'setUploadPermissions':if(s.role!=='coach')throw Error('Access denied');fields=uploadPermissionInput(input);await runTransaction(db,async tx=>{const r=doc(db,'clients',cid,'permissions','current');const p=await tx.get(r);if(!p.exists()||auth.currentUser?.uid!==s.identity.uid)throw Error('Access denied');tx.update(r,fields);});return;
    case 'setPhotoConsent':if(s.role!=='coach'||typeof input?.granted!=='boolean'||Object.keys(input).length!==1)throw Error('Access denied');await runTransaction(db,async tx=>{if(auth.currentUser?.uid!==s.identity.uid)throw Error('Session changed');tx.set(photoConsent(cid),{granted:input.granted,updatedAt:serverTimestamp()});});return;
    case 'setMessaging':if(s.role!=='coach')throw Error('Access denied');await runTransaction(db,async tx=>{if(auth.currentUser?.uid!==s.identity.uid)throw Error('Session changed');tx.set(comm(cid),communications(input));});return;
    default:throw Error('Unknown action');}
   const ref=doc(col(cid,name));await runTransaction(db,async tx=>{if(auth.currentUser?.uid!==s.identity.uid)throw Error('Session changed');tx.set(ref,{...fields,clientId:cid,createdByUid:s.identity.uid,createdAt:serverTimestamp()});});return ref.id;
  }
 };
}

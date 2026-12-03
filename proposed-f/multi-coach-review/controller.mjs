// Framework-independent fail-closed controller; identity and scope come from the configured adapter.
import {idValid,validPermissions} from '../authorization/policy.mjs';
import {scope} from '../authorization/workflow-model.mjs';
const channels={messages:null,checkins:'viewCheckins',checkinReviews:'viewCheckins',measurements:'viewProgress',profile:'viewProfile',contact:'viewProfile',programs:'viewPrograms',workouts:'viewWorkouts',calendar:'viewCalendar',trainingLogs:['logTraining','viewProgress'],nutritionLogs:'viewNutrition',appointmentRequests:'requestAppointment',sharedNotes:'viewSharedNotes'};
export function createMultiCoachReviewController({adapter,render,status=()=>{}}){
 const activeChannels=adapter.mediaEnabled?{...channels,photoConsent:null,photoUploads:'viewPhotos',documentUploads:'viewResources'}:channels;
 const coachUid=()=>adapter.coachUid;
 let epoch=0,session=null,target=null,rows={},stops=[],authStop=()=>{},closed=false,comm=null,streamStops=[],streamEpoch=0;
 const safeStop=f=>{try{f()}catch{}};
 function stopStreams(){streamEpoch++;streamStops.splice(0).forEach(safeStop);rows={};}
 function clear(){epoch++;stopStreams();stops.splice(0).forEach(safeStop);session=null;target=null;comm=null;adapter.invalidate?.();render(null,{},null);}
 const current=(e,uid)=>!closed&&e===epoch&&adapter.currentUser()?.uid===uid;
 const fail=(e,uid)=>{if(current(e,uid)){clear();status('Access or connection unavailable. Sign in again.');}};
 function publish(){if(session)render(session,{...rows},target,{canSend:session.role==='coach'||(comm?.read===true&&comm?.send===true)});}
 function subscribe(e,uid,cid){stopStreams();const se=streamEpoch;const active=()=>current(e,uid)&&target===cid&&se===streamEpoch;
  for(const [kind,perm] of Object.entries(activeChannels)){
   if(session.role==='client'&&(kind==='messages'?comm?.read!==true:kind==='photoConsent'?false:!(Array.isArray(perm)?perm:[perm]).some(p=>session.permissions[p]===true)))continue;
   const stop=adapter.watchRows(cid,kind,(data,meta)=>{if(!active())return;if(meta.fromCache||meta.hasPendingWrites){if(meta.fromCache){delete rows[kind];publish();}return;}rows[kind]=data;publish();},()=>{if(active())fail(e,uid)});
   if(active())streamStops.push(stop);else safeStop(stop);
  }publish();
 }
 async function selectClient(cid){const s=session;if(!s||s.role!=='coach'||!idValid(cid))throw Error('Access denied');scope(s,cid,undefined,coachUid());const e=epoch,uid=s.identity.uid;
  // Target change invalidates all earlier callbacks, including same-target reselects.
  target=cid;comm=null;stopStreams();publish();
  if(s.role==='coach'){subscribe(e,uid,cid);return;}
  throw Error('Client target is fixed');
 }
 async function authenticate(user){clear();if(!user||closed){status('Signed out');return;}const e=epoch,uid=user.uid;status('Verifying account…');
  try{const identity=await adapter.verify(user);if(!current(e,uid))return;if(!identity?.emailVerified||identity.uid!==uid||!idValid(uid))throw Error('Identity');
   if(!idValid(identity.tenantId)||!['coach','client'].includes(identity.role))throw Error('Membership');
   const memberStop=adapter.watchMembership(uid,m=>{if(current(e,uid)&&(!m||m.tenantId!==identity.tenantId||m.role!==identity.role||m.status!=='active'))fail(e,uid);},()=>fail(e,uid));
   if(current(e,uid))stops.push(memberStop);else safeStop(memberStop);
   if(!current(e,uid))return;
   if(identity.role==='coach'&&uid===coachUid()){session=Object.freeze({role:'coach',identity:Object.freeze({...identity})});status('Coach verified — select a client');publish();return;}
   if(identity.role!=='client')throw Error('Role');const a=await adapter.accountFromServer(uid);if(!current(e,uid))return;if(a?.uid!==uid||a.status!=='active'||!idValid(a.clientId))throw Error('Account');const cid=a.clientId;
   const r=await adapter.reverseFromServer(cid);if(!current(e,uid))return;if(r?.uid!==uid||r.clientId!==cid)throw Error('Association');
   const p=await adapter.permissionsFromServer(cid);if(!current(e,uid))return;if(!validPermissions(p))throw Error('Permissions');
   const c=await adapter.communicationFromServer(cid);if(!current(e,uid))return;
   session=Object.freeze({role:'client',identity:Object.freeze({...identity}),clientId:cid,permissions:Object.freeze({...p})});target=cid;comm=c;
   const watch=(fn,expected)=>{const stop=fn(value=>{if(current(e,uid)&&JSON.stringify(value)!==JSON.stringify(expected))void authenticate(user);},()=>fail(e,uid));if(current(e,uid))stops.push(stop);else safeStop(stop);};
   watch((ok,err)=>adapter.watchAccount(uid,ok,err),a);watch((ok,err)=>adapter.watchReverse(cid,ok,err),r);watch((ok,err)=>adapter.watchPermissions(cid,ok,err),p);watch((ok,err)=>adapter.watchCommunication(cid,ok,err),c);
   if(!current(e,uid))return;status('Client verified');subscribe(e,uid,cid);
  }catch{fail(e,uid)}
 }
 async function write(kind,input){const s=session,cid=target,e=epoch,se=streamEpoch;if(!s||!cid||!current(e,s.identity.uid))throw Error('Access denied');
  const permissions={send:null,submitCheckin:'submitCheckins',recordWeight:'recordMeasurements',reviewCheckin:null,setMessaging:null,editContact:'editContact',logTraining:'logTraining',logNutrition:'logNutrition',requestAppointment:'requestAppointment',submitNote:'submitNotes',...(adapter.mediaEnabled?{uploadPhoto:'uploadPhotos',uploadDocument:'uploadDocuments',setUploadPermissions:null,setPhotoConsent:null}:{})};if(!Object.hasOwn(permissions,kind))throw Error('Unknown action');scope(s,cid,permissions[kind],coachUid());
  if(s.role==='client'&&((kind==='send'&&!(comm?.read&&comm?.send))||['reviewCheckin','setMessaging','setUploadPermissions','setPhotoConsent'].includes(kind)))throw Error('Access denied');if(s.role==='coach'&&['submitCheckin','uploadPhoto','uploadDocument','logNutrition','requestAppointment'].includes(kind))throw Error('Access denied');
  const result=await adapter.write(s,cid,kind,input);if(!current(e,s.identity.uid)||session!==s||target!==cid||streamEpoch!==se)throw Error('Session changed; refresh to check server result');return result;
 }
 return {start(){if(closed)throw Error('Closed');authStop();authStop=adapter.observe(u=>void authenticate(u));},async login(email,pw,remember=false){clear();await adapter.login(email,pw,remember);},async logout(){clear();await adapter.logout();},selectClient,write,dispose(){closed=true;clear();safeStop(authStop);},get session(){return session;},get target(){return target;}};
}

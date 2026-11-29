// Candidate only. Use with emulatorAdapter() and a verified session from session.mjs.
// The Firestore rules, not the session object or these checks, enforce permissions.
import {collection,doc,addDoc,setDoc,getDocsFromServer,serverTimestamp,query,orderBy,limit} from 'firebase/firestore';
import {scope,message,checkin,measurement,review,communications} from './workflow-model.mjs';
export function workflowAdapter(adapter,getSession){
 const {db,auth}=adapter;
 if(!['localhost','127.0.0.1','[::1]'].includes(location.hostname)||db.app.options.projectId!=='demo-icare-v4'||auth.app!==db.app)throw Error('Isolated emulator required');
 const verified=(target,perm)=>{const s=getSession();if(!s||auth.currentUser?.uid!==s.identity?.uid)throw Error('Access denied');return {s,cid:scope(s,target,perm)};};
 const col=(cid,name)=>collection(db,'clients',cid,name);
 const append=async(target,name,fields,permission,role)=>{const {s,cid}=verified(target,permission);if(role&&s.role!==role)throw Error('Access denied');return (await addDoc(col(cid,name),{...fields,clientId:cid,createdByUid:s.identity.uid,createdAt:serverTimestamp()})).id;};
 return {
  async send(target,input){const {s}=verified(target);return append(target,'messages',{...message(input),senderRole:s.role});},
  submitCheckin:(target,input)=>append(target,'checkins',checkin(input),'submitCheckins','client'),
  recordWeight:(target,input)=>append(target,'measurements',measurement(input),'recordMeasurements'),
  reviewCheckin:(target,input)=>append(target,'checkinReviews',review(input),null,'coach'),
  async setMessaging(target,input){const {s,cid}=verified(target);if(s.role!=='coach')throw Error('Access denied');await setDoc(doc(db,'clients',cid,'communicationAccess','current'),communications(input));},
  async list(target,kind){const perms={messages:null,checkins:'viewCheckins',checkinReviews:'viewCheckins',measurements:'viewProgress'};if(!Object.hasOwn(perms,kind))throw Error('Unknown workflow');const {s,cid}=verified(target,perms[kind]);const rows=await getDocsFromServer(query(col(cid,kind),orderBy('createdAt','desc'),limit(100)));if(getSession()!==s||auth.currentUser?.uid!==s.identity.uid)throw Error('Session changed');return rows.docs.map(d=>({...d.data(),id:d.id}));}
 };
}

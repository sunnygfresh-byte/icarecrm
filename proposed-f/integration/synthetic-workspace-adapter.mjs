// Local development only. The test environment supplies an authenticated
// Firestore emulator instance. Never import from a deployed Pages route.
import {doc,runTransaction,Bytes,serverTimestamp,onSnapshot} from 'firebase/firestore';
import {encodeWorkspace,decodeWorkspace,readManifest,checkRevision} from '../../firebase-sync.mjs';
import {prepareCoachEdit,prepareCoachCreate,prepareCoachAttachment} from './offline-coach-edit.mjs';
const COACH='synthetic-coach';
const commands=Object.freeze({edit:prepareCoachEdit,create:prepareCoachCreate,attach:prepareCoachAttachment});
export function createSyntheticWorkspaceAdapter(db){
 // Rules-unit-testing can return a compat wrapper. Unwrap for modular SDK.
 db=db?._delegate??db;
 // Verify emulator configuration, not a caller-supplied release flag.
 if(db?.app?.options?.projectId!=='demo-icare-v4'||db?._getSettings?.().host!=='127.0.0.1:8080'||db?._getSettings?.().ssl!==false)throw Error('Loopback emulator only');
 const root=doc(db,'users',COACH,'crm','current'),chunk=i=>doc(root,'chunks',String(i));
 async function read(tx){
  const snap=await tx.get(root),m=readManifest(snap.exists()?snap.data():null);
  if(!m.revision)throw Error('Synthetic workspace unavailable');
  const rows=await Promise.all(Array.from({length:m.count},(_,i)=>tx.get(chunk(i))));
  const bytes=rows.map(c=>{const v=c.data();if(!c.exists()||v.revision!==m.revision||!(v.payload instanceof Bytes))throw Error('Incomplete workspace');return v.payload.toUint8Array();});
  return {state:decodeWorkspace(bytes,m),revision:m.revision,count:m.count};
 }
 return {
  async pull(){const {state,revision}=await runTransaction(db,read);return {state,revision};},
  async submit(command,input,expectedRevision){
   if(!Object.hasOwn(commands,command)||!input||Object.getPrototypeOf(input)!==Object.prototype||typeof expectedRevision!=='string'||!expectedRevision)throw Error('Invalid edit request');
   // Derive record IDs and timestamps for append operations; ignore supplied identity/state.
   const allowed=command==='edit'?['clientId','module','recordId','patch']:command==='create'?['clientId','module','patch']:['clientId','parentModule','parentId','filename','mime','bytes'];
   if(Object.keys(input).some(k=>!allowed.includes(k)))throw Error('Unexpected edit field');
   const args=structuredClone(input),revision=crypto.randomUUID(),at=new Date().toISOString();
   if(command!=='edit')args.recordId=crypto.randomUUID();
   await runTransaction(db,async tx=>{
    const old=await read(tx);checkRevision(old.revision,expectedRevision);
    // Actual access is enforced by the emulator's Firestore rules. This helper
    // is intentionally coach-only; it is not a client permission boundary.
    const out=commands[command]({...args,state:old.state,actualRevision:old.revision,expectedRevision,actor:{role:'coach',uid:COACH},coachUid:COACH,at});
    const encoded=encodeWorkspace(out.next);
    encoded.chunks.forEach((v,i)=>tx.set(chunk(i),{revision,payload:Bytes.fromUint8Array(v)}));
    for(let i=encoded.chunks.length;i<old.count;i++)tx.delete(chunk(i));
    tx.set(root,{format:1,revision,count:encoded.chunks.length,byteLength:encoded.byteLength,updatedAt:serverTimestamp()});
   });
   return {revision,recordId:args.recordId};
  },
  watch(onRevision,onError){return onSnapshot(root,{includeMetadataChanges:true},s=>{
   if(s.metadata.fromCache||s.metadata.hasPendingWrites)return;
   try{const m=readManifest(s.exists()?s.data():null);onRevision(m.revision);}catch(e){onError(e);}
  },onError);}
 };
}

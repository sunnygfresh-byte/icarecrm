// Synthetic legacy workspace round-trip on loopback only. Never use real Firebase.
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertFails} from '@firebase/rules-unit-testing';
import {doc,getDocFromServer,runTransaction,Bytes,serverTimestamp,setDoc,deleteDoc} from 'firebase/firestore';
import {randomUUID} from 'node:crypto';
import {encodeWorkspace,decodeWorkspace,readManifest,checkRevision} from '../../firebase-sync.mjs';
import {prepareCoachEdit} from './offline-coach-edit.mjs';
const coach='synthetic-coach',projectId='demo-icare-v4';
let env;
const client={id:'a',name:'Synthetic A',email:'a@example.invalid',phone:'',program:'Strength',goal:'',startDate:'',status:'Active',health:'On track',support:'Supported',photoConsent:'Declined'};
const fixture={schemaVersion:1,clients:[client,{...client,id:'b',name:'Synthetic B'}],events:[],notes:[{id:'n1',clientId:'a',title:'Synthetic note',body:'Original',category:'General'},{id:'n2',clientId:'b',title:'Other note',body:'Never change',category:'General'}],resources:[],progress:[],forms:[],training:{}};
const refs=d=>{const root=doc(d,'users',coach,'crm','current');return {root,chunk:i=>doc(root,'chunks',String(i))};};
const db=uid=>env.authenticatedContext(uid).firestore();
async function read(tx,r){
 const m=readManifest((await tx.get(r.root)).data());
 const chunks=await Promise.all(Array.from({length:m.count},(_,i)=>tx.get(r.chunk(i))));
 return {revision:m.revision,count:m.count,state:decodeWorkspace(chunks.map(c=>{const v=c.data();assert.equal(v.revision,m.revision);return v.payload.toUint8Array();}),m)};
}
function write(tx,r,state,oldCount,revision){
 const e=encodeWorkspace(state);e.chunks.forEach((v,i)=>tx.set(r.chunk(i),{revision,payload:Bytes.fromUint8Array(v)}));
 for(let i=e.chunks.length;i<oldCount;i++)tx.delete(r.chunk(i));
 tx.set(r.root,{format:1,revision,count:e.chunks.length,byteLength:e.byteLength,updatedAt:serverTimestamp()});
}
before(async()=>{
 if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080')throw Error('Loopback emulator required');
 const original=readFileSync(new URL('../../firestore.rules',import.meta.url),'utf8');
 assert.equal(original.split('REPLACE_WITH_COACH_AUTH_UID').length,2);
 env=await initializeTestEnvironment({projectId,firestore:{rules:original.replace('REPLACE_WITH_COACH_AUTH_UID',coach)}});
 await env.clearFirestore();
 await env.withSecurityRulesDisabled(async c=>{const d=c.firestore();await runTransaction(d,async tx=>write(tx,refs(d),fixture,0,'r1'));});
});
after(async()=>{await env?.cleanup();});
async function pull(d){return runTransaction(d,tx=>read(tx,refs(d)));}
async function edit(d,expected,body){
 const r=refs(d),revision=randomUUID();
 await runTransaction(d,async tx=>{
  const old=await read(tx,r);checkRevision(old.revision,expected);
  const candidate=prepareCoachEdit({state:old.state,actualRevision:old.revision,expectedRevision:expected,actor:{role:'coach',uid:coach},coachUid:coach,clientId:'a',module:'notes',recordId:'n1',patch:{body}});
  write(tx,r,candidate.next,old.count,revision);
 });
 return revision;
}
test('two independent synthetic coach sessions commit atomically; stale edits are rejected',async()=>{
 const a=db(coach),b=db(coach);
 const first=await pull(a),second=await pull(b);assert.equal(first.revision,second.revision);
 const results=await Promise.allSettled([edit(a,first.revision,'Device A'),edit(b,second.revision,'Device B')]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 assert.equal(results.filter(r=>r.status==='rejected').length,1);
 const failed=results.find(r=>r.status==='rejected');assert.equal(failed.reason.code,'crm/conflict');
 const latest=await pull(b);assert.ok(['Device A','Device B'].includes(latest.state.notes[0].body));assert.deepEqual(latest.state.notes[1],fixture.notes[1]);assert.deepEqual(latest.state.clients,fixture.clients);
 await edit(b,latest.revision,'Reconciled');assert.equal((await pull(a)).state.notes[0].body,'Reconciled');
});
test('anonymous and other identities cannot read or modify the legacy manifest or chunks',async()=>{
 for(const d of [env.unauthenticatedContext().firestore(),db('synthetic-client'),db('other-coach')]){
  const r=refs(d);await assertFails(getDocFromServer(r.root));await assertFails(getDocFromServer(r.chunk(0)));await assertFails(setDoc(r.root,{format:1,revision:'bad',count:1,byteLength:1,updatedAt:serverTimestamp()}));await assertFails(deleteDoc(r.chunk(0)));
 }
 assert.equal((await pull(db(coach))).state.notes[1].body,'Never change');
});

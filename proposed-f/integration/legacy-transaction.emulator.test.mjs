// Synthetic legacy workspace round-trip on loopback only. Never use real Firebase.
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {initializeTestEnvironment,assertFails} from '@firebase/rules-unit-testing';
import {doc,getDocFromServer,runTransaction,Bytes,serverTimestamp,setDoc,deleteDoc} from 'firebase/firestore';
import {randomUUID} from 'node:crypto';
import {encodeWorkspace,decodeWorkspace,readManifest,checkRevision} from '../../firebase-sync.mjs';
import {prepareCoachEdit} from './offline-coach-edit.mjs';
import {createSyntheticWorkspaceAdapter} from './synthetic-workspace-adapter.mjs';
import {readMediaProjection} from './client-media-review.mjs';
const coach='synthetic-coach',projectId='demo-icare-v4';
let env;
const client={id:'a',createdAt:'2026-01-01T00:00:00Z',updatedAt:'2026-01-01T00:00:00Z',name:'Synthetic A',email:'a@example.invalid',phone:'',program:'Strength',goal:'',startDate:'',status:'Active',health:'On track',support:'Supported',photoConsent:'Declined'};
const fixture={schemaVersion:1,clients:[client,{...client,id:'b',name:'Synthetic B'}],events:[],notes:[{id:'n1',clientId:'a',createdAt:'2026-01-01T00:00:00Z',updatedAt:'2026-01-01T00:00:00Z',date:'2026-01-01',title:'Synthetic note',body:'Original',category:'General'},{id:'n2',clientId:'b',createdAt:'2026-01-01T00:00:00Z',updatedAt:'2026-01-01T00:00:00Z',date:'2026-01-01',title:'Other note',body:'Never change',category:'General'}],resources:[],progress:[{id:'p1',clientId:'a',createdAt:'2026-01-01T00:00:00Z',updatedAt:'2026-01-01T00:00:00Z',date:'2026-01-01',week:1,weight:72,weightUnit:'kg',waist:80,chest:null,hips:null,arm:null,thigh:null,adherence:90,sleep:8,energy:8,wins:'Synthetic win',barriers:'',review:'',nextSteps:''}],forms:[{id:'f1',clientId:'a',createdAt:'2026-01-01T00:00:00Z',updatedAt:'2026-01-01T00:00:00Z',date:'2026-01-01',title:'Synthetic pending form',type:'Weekly check-in',status:'Pending',summary:'Synthetic summary',answers:{}}],training:{}};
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

test('expanded edit and file operations persist in real emulator, preserve other clients and sync to second session',async()=>{
 const a=createSyntheticWorkspaceAdapter(db(coach)),b=createSyntheticWorkspaceAdapter(db(coach));
 let latest=await a.pull();
 const initial=structuredClone(latest.state);
 const revs=[];
 let listenerError=null;
 const stop=b.watch(r=>revs.push(r),e=>{listenerError=e;});
 try{
  const run=async(kind,args)=>{const previous=latest.revision,out=await a.submit(kind,args,previous);latest=await b.pull();assert.equal(latest.revision,out.revision);assert.notEqual(out.revision,previous);return out;};
  await run('edit',{clientId:'a',module:'clients',recordId:'a',patch:{phone:'555-0100'}});
  const note=await run('create',{clientId:'a',module:'notes',patch:{title:'Persisted note',body:'Synthetic body',category:'General',date:'2026-01-01'}});
  const appointment=await run('create',{clientId:'a',module:'events',patch:{title:'Synthetic appointment',date:'2026-01-02',time:'09:30',type:'Consultation',status:'Scheduled',details:'Synthetic'}});
  await run('edit',{clientId:'a',module:'progress',recordId:'p1',patch:{weight:73.4}});
  await run('edit',{clientId:'a',module:'forms',recordId:'f1',patch:{title:'Synthetic reviewed form',status:'Reviewed'}});
  assert.equal(latest.state.progress[0].weight,73.4);
  assert.equal(latest.state.forms[0].status,'Reviewed');
  const file=await run('attach',{clientId:'a',parentModule:'notes',parentId:note.recordId,filename:'test.pdf',mime:'application/pdf',bytes:new TextEncoder().encode('%PDF-1.4 synthetic')});
  assert.equal(latest.state.clients[0].phone,'555-0100');
  assert.equal(latest.state.events.find(r=>r.id===appointment.recordId).time,'09:30');
  assert.equal(latest.state.resources.find(r=>r.id===file.recordId).noteId,note.recordId);
  const list=await readMediaProjection(latest.state,'a','synthetic-token');
  const download=await readMediaProjection(latest.state,'a','synthetic-token',list.find(x=>x.title==='test.pdf').fileRef);
  assert.equal(new TextDecoder().decode(download.bytes),'%PDF-1.4 synthetic');
  assert.deepEqual(latest.state.clients[1],initial.clients[1]);assert.deepEqual(latest.state.notes.find(r=>r.id==='n2'),initial.notes.find(r=>r.id==='n2'));
  await assert.rejects(a.submit('edit',{clientId:'a',module:'notes',recordId:'n2',patch:{body:'Foreign'}},latest.revision));
  await assert.rejects(a.submit('edit',{clientId:'a',module:'clients',recordId:'a',patch:{phone:'stale'}},'r1'),{code:'crm/conflict'});
  await assert.rejects(a.submit('attach',{clientId:'a',parentModule:'notes',parentId:note.recordId,filename:'photo.jpg',mime:'image/jpeg',bytes:new Uint8Array([255,216,255])},latest.revision));
  await assert.rejects(a.submit('edit',{clientId:'a',module:'clients',recordId:'a',patch:{phone:'x'},actor:{uid:coach}},latest.revision));
  const end=Date.now()+10000;while(!revs.includes(latest.revision)&&!listenerError&&Date.now()<end)await new Promise(r=>setTimeout(r,50));
  assert.equal(listenerError,null);assert.ok(revs.includes(latest.revision),'Second session did not receive committed revision');
  assert.deepEqual(await a.pull(),latest);
  // Optional CI handoff to locked renderer tests. Contains only seeded demo data.
  if(process.env.ICARE_SYNTHETIC_SNAPSHOT)writeFileSync(process.env.ICARE_SYNTHETIC_SNAPSHOT,JSON.stringify({format:'synthetic-test-v1',state:latest.state}),{mode:0o600});
 }finally{stop();}
});
test('adapter rejects non-emulator configuration and real emulator denies client legacy reads and writes',async()=>{
 assert.throws(()=>createSyntheticWorkspaceAdapter({app:{options:{projectId:'icare-crm'}}}));
 const client=createSyntheticWorkspaceAdapter(db('synthetic-client'));
 await assertFails(client.pull());
 await assertFails(client.submit('edit',{clientId:'a',module:'clients',recordId:'a',patch:{phone:'unauthorized'}},'r1'));
});

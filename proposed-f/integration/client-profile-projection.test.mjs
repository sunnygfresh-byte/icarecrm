import test from 'node:test';
import assert from 'node:assert/strict';
import {projectClientProfile} from './client-profile-projection.mjs';
import {createCoachProfileReader} from './coach-roster-read.mjs';
import {encodeWorkspace} from '../../firebase-sync.mjs';
const env={FIREBASE_PROJECT_ID:'icare-crm',CRM_COACH_UID:'coach-1'};
const request=new Request('https://preview.example.test/profile');
const client={id:'a',name:'Synthetic A',email:'a@example.invalid',phone:'000',program:'Stronger 50+',goal:'Synthetic goal',startDate:'2026-01-05',status:'Active',health:'On track',support:'Supported',photoConsent:'Declined',profilePhoto:'PRIVATE_IMAGE',cloudCopy:{url:'PRIVATE_URL'}};
const other={...client,id:'b',name:'OTHER_CLIENT',email:'OTHER_EMAIL'};
function state(){return {schemaVersion:1,clients:[client,other],events:[{id:'e1',clientId:'a'},{id:'e2',clientId:'b'}],notes:[{id:'n1',clientId:'a',body:'PRIVATE_NOTE'},{id:'n2',clientId:'b'}],resources:[{id:'r1',clientId:'a',data:'PRIVATE_ATTACHMENT'}],progress:[],forms:[],training:{a:{logs:{'1-0':{status:'Complete'},'1-1':{status:'Modified'},'1-3':{status:'Missed'}},assess:{}},b:{logs:{'1-0':{status:'Complete'}},assess:{}}}};}
test('only the selected profile, scoped counts and recorded sessions; no mutation or media payload',()=>{
 const s=state(), before=JSON.stringify(s), p=projectClientProfile(s,'a');
 assert.equal(p.profile.name,'Synthetic A');assert.equal(p.profile.email,'a@example.invalid');
 assert.deepEqual(p.counts,{events:1,notes:1,resources:1,progress:0,forms:0});
 assert.equal(p.sessionsRecorded,2);assert.doesNotMatch(JSON.stringify(p),/OTHER_|PRIVATE_|"id":/);
 assert.equal(JSON.stringify(s),before);
 assert.equal(projectClientProfile(s,'b').counts.resources,0);
 assert.equal(projectClientProfile(s,'missing'),null);
});
test('fails closed on malformed identities or ownership',()=>{
 for(const mutate of [s=>s.clients.push(client),s=>s.notes.push({id:'n1',clientId:'b'}),s=>s.notes[0].clientId='missing',s=>delete s.forms,s=>s.training={a:{logs:{'99-0':{}},assess:{}}}]){
  const s=state();mutate(s);assert.throws(()=>projectClientProfile(s,'a'));
 }
 for(const id of ['__proto__','constructor','../a','',null])assert.throws(()=>projectClientProfile(state(),id));
});
function fixture({uid='coach-1',end='r1'}={}){
 const data=encodeWorkspace(state());let reads=0;const calls=[];
 const reader=createCoachProfileReader({verify:async()=>({project:'icare-crm',uid,token:'synthetic'}),fetcher:async(url,opts)=>{
  calls.push([url,opts.method]);assert.equal(opts.headers.Authorization,'Bearer synthetic');
  const m=url.match(/\/chunks\/(\d+)$/);if(m)return Response.json({fields:{revision:{stringValue:'r1'},payload:{bytesValue:Buffer.from(data.chunks[Number(m[1])]).toString('base64')}}});
  return Response.json({fields:{format:{integerValue:'1'},revision:{stringValue:reads++===0?'r1':end},count:{integerValue:String(data.chunks.length)},byteLength:{integerValue:String(data.byteLength)}}});
 }});
 return {reader,calls};
}
test('profile reader uses the verified coach workspace and only GET operations',async()=>{
 const f=fixture();const p=await f.reader(request,env,'a');assert.equal(p.profile.name,'Synthetic A');assert.equal(f.calls.length,3);assert.ok(f.calls.every(([u,m])=>u.includes('/users/coach-1/crm/current')&&m==='GET'));
});
test('wrong identity, project, method, malformed ID or changed revision fail closed',async()=>{
 for(const [f,req,e,id] of [[fixture({uid:'client-1'}),request,env,'a'],[fixture(),request,{...env,FIREBASE_PROJECT_ID:'other'},'a'],[fixture(),new Request(request.url,{method:'POST'}),env,'a'],[fixture(),request,env,'../a']]){
  await assert.rejects(f.reader(req,e,id));assert.equal(f.calls.length,0);
 }
 await assert.rejects(fixture({end:'r2'}).reader(request,env,'a'));
});

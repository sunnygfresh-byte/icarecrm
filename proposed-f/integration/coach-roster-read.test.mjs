import test from 'node:test';
import assert from 'node:assert/strict';
import {createCoachRosterReader} from './coach-roster-read.mjs';
import {encodeWorkspace} from '../../firebase-sync.mjs';
const env={FIREBASE_PROJECT_ID:'icare-crm',CRM_COACH_UID:'coach-1'};
const request=new Request('https://preview.example.test/roster');
const client={id:'client-1',name:'Synthetic Client',program:'Strength',status:'Active',email:'private@example.test',profilePhoto:'private'};
function fixture({clients=[client],revision='r1',endRevision=revision,chunkRevision=revision,denied=false,uid='coach-1',schemaVersion=1,notes='private'}={}) {
  const data=encodeWorkspace({schemaVersion,clients,notes});
  const manifest=r=>({fields:{format:{integerValue:'1'},revision:{stringValue:r},count:{integerValue:String(data.chunks.length)},byteLength:{integerValue:String(data.byteLength)}}});
  let reads=0;const calls=[];
  const reader=createCoachRosterReader({verify:async()=>{if(denied)throw Error('denied');return {project:'icare-crm',uid,token:'synthetic'};},fetcher:async(url,options)=>{
    calls.push([url,options.method]);assert.equal(options.headers.Authorization,'Bearer synthetic');
    const m=url.match(/\/chunks\/(\d+)$/);
    if(m)return Response.json({fields:{revision:{stringValue:chunkRevision},payload:{bytesValue:Buffer.from(data.chunks[Number(m[1])]).toString('base64')}}});
    return Response.json(manifest(reads++===0?revision:endRevision));
  }});return {reader,calls};
}
test('reads actual format, returns only permitted roster fields, only GETs coach path',async()=>{const f=fixture();assert.deepEqual(await f.reader(request,env),[{id:client.id,name:client.name,program:client.program,status:client.status}]);assert.equal(f.calls.length,3);assert.ok(f.calls.every(([url,method])=>url.includes('/users/coach-1/crm/current')&&method==='GET'));});
test('valid empty workspace never returns demo records',async()=>{assert.deepEqual(await fixture({clients:[]}).reader(request,env),[]);});
test('denied authentication never reads Firestore',async()=>{const f=fixture({denied:true});await assert.rejects(f.reader(request,env));assert.equal(f.calls.length,0);});
test('other UID never reads coach data',async()=>{const f=fixture({uid:'client-1'});await assert.rejects(f.reader(request,env));assert.equal(f.calls.length,0);});
test('wrong project fails closed',async()=>{const f=fixture();await assert.rejects(f.reader(request,{...env,FIREBASE_PROJECT_ID:'other'}));assert.equal(f.calls.length,0);});
test('non-GET rejected before reads',async()=>{const f=fixture();await assert.rejects(f.reader(new Request(request.url,{method:'POST'}),env));assert.equal(f.calls.length,0);});
test('concurrent workspace change rejected',async()=>{await assert.rejects(fixture({endRevision:'r2'}).reader(request,env));});
test('wrong chunk revision rejected',async()=>{await assert.rejects(fixture({chunkRevision:'r2'}).reader(request,env));});
test('duplicate IDs rejected',async()=>{await assert.rejects(fixture({clients:[client,client]}).reader(request,env));});
test('unsupported workspace version rejected',async()=>{await assert.rejects(fixture({schemaVersion:2}).reader(request,env));});
test('multi-chunk workspace reconstructed without exposing other data',async()=>{const f=fixture({notes:'x'.repeat(400000)});assert.equal((await f.reader(request,env)).length,1);assert.equal(f.calls.length,4);});

test('portrait metadata is opt-in and does not reveal bytes',async()=>{
 const c={...client,profilePhoto:'data:image/jpeg;base64,/9j/AA==',photoConsent:'Granted'};
 const f=fixture({clients:[c]});
 const r=await f.reader(new Request(request.url,{headers:{Authorization:'Bearer synthetic'}}),env,true);
 assert.equal(r[0].avatar.status,'available');assert.match(r[0].avatar.ref,/^[a-f0-9]{64}$/);
 assert.doesNotMatch(JSON.stringify(r),/base64|private@example/);
});

test('authenticated portrait inventory contains counts only and does not read Cloudinary',async()=>{
 const c={...client,photoConsent:'Not recorded',profilePhoto:'data:image/jpeg;base64,/9j/AA=='};
 const c2={...client,id:'client-2',profilePhoto:'',photoConsent:'Granted',cloudCopy:{asset:'a'.repeat(64),consentAt:'2026-01-01T00:00:00Z'}};
 const c3={...client,id:'client-3',photoConsent:'Declined',profilePhoto:'',cloudRetired:{asset:'b'.repeat(64)}};
 const f=fixture({clients:[c,c2,c3]});
 const r=await f.reader(request,env,'inventory');
 assert.deepEqual(r,{clientCount:3,embeddedPortraits:1,cloudPortraitReferences:1,cloudConsentRecorded:1,cloudPendingOrRetired:1,portraitsBlockedByCurrentReview:2,portraitsWithoutProgressConsent:1,invalidEmbeddedPortraits:0});
 assert.equal(f.calls.length,3);
 assert.ok(f.calls.every(([url,method])=>url.includes('firestore.googleapis.com')&&method==='GET'));
 assert.doesNotMatch(JSON.stringify(r),/base64|Synthetic|client-1|aaaaaa/);
 const denied=fixture({denied:true});await assert.rejects(denied.reader(request,env,'inventory'));assert.equal(denied.calls.length,0);
});

test('verification mode reads only the committed workspace and returns permitted embedded signature counts',async()=>{
 const c={...client,photoConsent:'Granted',profilePhoto:'data:image/jpeg;base64,/9j/AA=='};
 const clients=[c,{...c,id:'client-2',photoConsent:'Declined'},{...c,id:'client-3',profilePhoto:'data:image/jpeg;base64,AAAA'}];
 const signed=new Request(request.url,{headers:{Authorization:'Bearer synthetic'}});
 const f=fixture({clients});
 const result=await f.reader(signed,env,'verify-portraits');
 assert.equal(result.clientCount,3);
 assert.equal(result.embeddedPortraits,3);
 assert.equal(result.portraitsBlockedByCurrentReview,1);
 assert.deepEqual(result.byteReview,{embeddedEligible:2,embeddedSignatureMatched:1,cloudEligible:0,cloudAttempted:0,cloudHashMatched:0});
 assert.equal(f.calls.length,3);assert.ok(f.calls.every(([url,method])=>url.includes('firestore.googleapis.com')&&method==='GET'));
 assert.doesNotMatch(JSON.stringify(result),/base64|Synthetic|client-1|private@example/);
 const denied=fixture({clients,denied:true});
 await assert.rejects(denied.reader(signed,env,'verify-portraits'));assert.equal(denied.calls.length,0);
 const foreign=fixture({clients,uid:'client-1'});
 await assert.rejects(foreign.reader(signed,env,'verify-portraits'));assert.equal(foreign.calls.length,0);
 await assert.rejects(fixture({clients}).reader(request,env,'verify-portraits'));
});

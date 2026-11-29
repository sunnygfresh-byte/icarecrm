import test from 'node:test';import assert from 'node:assert/strict';import {validateConfig,validateManifest,preflight} from './preflight.mjs';
const config={projectId:'icare-crm',appId:'1:810573682570:web:501c06f852f0ff91291a73',authDomain:'icare-crm.firebaseapp.com',storageBucket:'icare-crm.firebasestorage.app',messagingSenderId:'810573682570',apiKey:'AIza'+'x'.repeat(35)};
const args={config,token:'aaa.bbb.ccc',testUid:'test-client',coachUid:'coach'};
const doc={fields:{format:{integerValue:'1'},revision:{stringValue:'test'},count:{integerValue:'1'},byteLength:{integerValue:'100'}}};
const mock=(status=403,uid='test-client',verified=true,disabled=false)=>{const calls=[];return {calls,fetcher:async(url,o)=>{calls.push({url,o});if(calls.length===1)return Response.json({users:[{localId:uid,emailVerified:verified,disabled}]});return Response.json(doc,{status});}};};
test('exact project config',()=>assert.equal(validateConfig(config),true));
test('other project rejected',()=>assert.throws(()=>validateConfig({...config,projectId:'other'})));
test('wrong app rejected',()=>assert.throws(()=>validateConfig({...config,appId:'other'})));
test('valid legacy manifest',()=>assert.deepEqual(validateManifest(doc),{format:1,manifestCompatible:true}));
test('inconsistent chunk count rejected',()=>assert.throws(()=>validateManifest({fields:{...doc.fields,count:{integerValue:'2'}}})));
test('client denial verified with no writes or chunk reads',async()=>{const m=mock();assert.equal((await preflight(args,m.fetcher)).coachWorkspaceDenied,true);assert.equal(m.calls.length,2);assert.equal(m.calls[1].o.method,'GET');assert.match(m.calls[1].url,/users\/coach\/crm\/current$/);assert.equal(m.calls[0].o.method,'POST');assert.match(m.calls[0].url,/accounts:lookup/);});
for(const status of [200,401,404,500])test('client isolation fails closed on '+status,async()=>{const m=mock(status);await assert.rejects(preflight(args,m.fetcher));});
test('mismatched identity no Firestore call',async()=>{const m=mock(403,'other');await assert.rejects(preflight(args,m.fetcher));assert.equal(m.calls.length,1);});
test('unverified test identity rejected',async()=>{const m=mock(403,'test-client',false);await assert.rejects(preflight(args,m.fetcher));assert.equal(m.calls.length,1);});
test('disabled test identity rejected',async()=>{const m=mock(403,'test-client',true,true);await assert.rejects(preflight(args,m.fetcher));assert.equal(m.calls.length,1);});
test('real coach refused by default',async()=>{const m=mock();await assert.rejects(preflight({...args,testUid:'coach'},m.fetcher));assert.equal(m.calls.length,0);});
test('explicit coach read-only manifest opt-in',async()=>{const m=mock(200,'coach');const r=await preflight({...args,testUid:'coach',allowCoachManifest:true},m.fetcher);assert.equal(r.manifestCompatible,true);assert.equal(m.calls[1].o.method,'GET');assert.equal(Object.hasOwn(r,'revision'),false);});
test('client cannot use coach opt-in',async()=>{const m=mock();await assert.rejects(preflight({...args,allowCoachManifest:true},m.fetcher));assert.equal(m.calls.length,0);});
test('network error fails closed',async()=>await assert.rejects(preflight(args,async()=>{throw Error('offline')})));

import {verifyCoachManifest} from './coach-manifest-preview.mjs';
const checkpointCases=[{"responses":[302],"expected":"did not establish","calls":1},{"responses":[403,302],"expected":"unsuccessful","calls":2},{"responses":[403,200],"data":{"fields":{"format":{"integerValue":"1"},"revision":{"stringValue":"synthetic"},"count":{"integerValue":"1"},"byteLength":{"integerValue":"100"}}},"expected":"passed","calls":2,"compatible":true},{"responses":[403,200],"data":{"fields":{}},"expected":"format-1","calls":2},{"responses":[403,200],"invalidJson":true,"expected":"unreadable","calls":2},{"responses":[403,403],"expected":"denied coach","calls":2},{"responses":[403,401],"expected":"rejected","calls":2},{"responses":[403,404],"expected":"manifest not found","calls":2},{"responses":[403,500],"expected":"unsuccessful","calls":2},{"responses":[200],"expected":"unexpectedly succeeded","calls":1},{"responses":[404],"expected":"access denial not verified","calls":1},{"responses":[500],"expected":"did not establish","calls":1},{"responses":[null],"expected":"Anonymous Firestore request failed","calls":1},{"responses":[403,null],"expected":"Authenticated Firestore request failed","calls":2}];
for(const c of checkpointCases)test('checkpoint diagnostic: '+c.expected,async()=>{
 let calls=0,reads=0;
 const result=await verifyCoachManifest({uid:'coach',token:'aaa.bbb.ccc'},async(url,opts)=>{
  assert.equal(opts.method,'GET');assert.equal(opts.redirect,'manual');assert.match(url,/\/users\/coach\/crm\/current$/);assert.equal(url.includes('/chunks/'),false);
  const i=calls++;assert.equal(opts.headers.Authorization,i===0?undefined:'Bearer aaa.bbb.ccc');
  const status=c.responses[i];if(status===null)throw Error('mock outage');
  return {status,ok:status>=200&&status<300,body:{cancel:async()=>{}},json:async()=>{reads++;if(c.invalidJson)throw Error('bad JSON');return c.data;}};
 });
 assert.ok(result.diagnostic.includes(c.expected));assert.equal(calls,c.calls);assert.equal(result.readyForRoster,false);assert.equal(result.coachManifestCompatible,!!c.compatible);assert.equal(reads,c.responses[0]===403&&c.responses[1]===200?1:0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {checkClaims,validateActors,recordPaths,clientReadExpected,checkReadStatus} from './r12-live-firebase-domain.mjs';
const now=1000;
const claims={sub:'synthetic-client-a',aud:'icare-beta-v4',iss:'https://securetoken.google.com/icare-beta-v4',email_verified:true,exp:1100,auth_time:900};
const jwt=c=>'test.'+Buffer.from(JSON.stringify(c)).toString('base64url')+'.test';
test('dedicated verified short-lived identity only',()=>{
 assert.equal(checkClaims(jwt(claims),now),claims.sub);
 for(const change of [{sub:'real-client'},{aud:'other'},{email_verified:false},{exp:1000},{auth_time:1001},{iss:'https://other.example'}])assert.throws(()=>checkClaims(jwt({...claims,...change}),now));
});
const actors={coachA:{uid:'synthetic-coach-a',tenant:'synthetic-tenant-a',role:'coach'},coachB:{uid:'synthetic-coach-b',tenant:'synthetic-tenant-b',role:'coach'},clientA:{uid:'synthetic-client-a',tenant:'synthetic-tenant-a',cid:'synthetic-a',role:'client'},clientB:{uid:'synthetic-client-b',tenant:'synthetic-tenant-b',cid:'synthetic-b',role:'client'}};
test('reject same tenant and non-synthetic actor',()=>{
 validateActors(actors);
 for(const v of [{...actors,clientB:{...actors.clientB,tenant:actors.clientA.tenant}},{...actors,clientA:{...actors.clientA,cid:'real-record'}},{...actors,coachA:{...actors.coachA,role:'client'}}])assert.throws(()=>validateActors(v));
});
test('permission model and strict provider denial status',()=>{
 assert.equal(recordPaths.length,13);
 const bool=v=>({booleanValue:v});
 assert.equal(clientReadExpected('training',{fields:{viewProgress:bool(true)}},null),true);
 assert.equal(clientReadExpected('communication',null,{fields:{read:bool(false)}}),false);
 assert.equal(clientReadExpected('viewProfile',{fields:{viewProfile:bool(true)}},null),true);
 assert.equal(checkReadStatus(200,true,true),true);
 assert.equal(checkReadStatus(404,true,false),false);
 assert.equal(checkReadStatus(403,false,false),false);
 for(const [s,a,c] of [[200,false,false],[404,false,false],[401,false,false],[404,true,true],[503,true,false]])assert.throws(()=>checkReadStatus(s,a,c));
});

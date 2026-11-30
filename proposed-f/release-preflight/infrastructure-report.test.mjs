import test from 'node:test';import assert from 'node:assert/strict';import {infrastructureReport} from './infrastructure-report.mjs';
const good={manifest:async()=>({anonymousDenied:true,coachManifestCompatible:true}),cloud:async()=>({cloudinaryConfigured:true,cloudinaryReachable:true}),roster:async()=>[{id:'synthetic-a',name:'Synthetic A'}],verifyAgain:async()=>true};
test('only aggregate metadata returned; no names, IDs or claims of untested capabilities',async()=>{const r=await infrastructureReport(good);assert.equal(r.passed,true);assert.equal(r.clientCount,1);assert.equal(r.otherAccountIsolationVerified,false);assert.equal(r.liveMediaWriteVerified,false);assert.equal(r.productionDeploymentVerified,false);assert.ok(!JSON.stringify(r).includes('Synthetic'));assert.ok(!JSON.stringify(r).includes('synthetic-a'));});
test('failed manifest stops roster; outage cannot pass',async()=>{const r=await infrastructureReport({...good,manifest:async()=>({anonymousDenied:false,coachManifestCompatible:true}),roster:async()=>{assert.fail('Roster must not run')}});assert.equal(r.rosterCompatible,false);assert.equal(r.passed,false);});
test('cloud unavailable and roster failure remain distinct',async()=>{const r=await infrastructureReport({...good,cloud:async()=>{throw Error('secret')},roster:async()=>{throw Error('private')}});assert.equal(r.passed,false);assert.equal(r.clientCount,null);assert.ok(!JSON.stringify(r).includes('secret'));assert.ok(!JSON.stringify(r).includes('private'));});
test('expired authentication prevents disclosure',async()=>{let calls=0;await assert.rejects(infrastructureReport({...good,verifyAgain:async()=>++calls===1}));});

test('aggregate portrait inventory is sanitized and never treated as verified cloud bytes',async()=>{
 const raw={clientCount:1,embeddedPortraits:1,cloudPortraitReferences:0,cloudConsentRecorded:0,cloudPendingOrRetired:0,portraitsBlockedByCurrentReview:1,portraitsWithoutProgressConsent:1,invalidEmbeddedPortraits:0};
 const r=await infrastructureReport({...good,inventory:async()=>({...raw,name:'PRIVATE',asset:'secret'})});
 assert.deepEqual(r.portraitCounts,raw);assert.equal(r.portraitBytesVerified,false);assert.doesNotMatch(JSON.stringify(r),/PRIVATE|secret/);
 assert.equal((await infrastructureReport({...good,inventory:async()=>({...raw,clientCount:2})})).portraitCounts,null);
});

test('byte check counts are bounded and never imply complete backup coverage',async()=>{
 const raw={clientCount:1,embeddedPortraits:1,cloudPortraitReferences:1,cloudConsentRecorded:1,cloudPendingOrRetired:0,portraitsBlockedByCurrentReview:0,portraitsWithoutProgressConsent:0,invalidEmbeddedPortraits:0};
 const byteReview={embeddedEligible:1,embeddedSignatureMatched:1,cloudEligible:1,cloudAttempted:1,cloudHashMatched:1};
 const r=await infrastructureReport({...good,inventory:async()=>({...raw,byteReview:{...byteReview,private:'NO_DISCLOSURE'}})});
 assert.deepEqual(r.portraitByteCounts,byteReview);assert.equal(r.portraitBytesVerified,false);assert.doesNotMatch(JSON.stringify(r),/NO_DISCLOSURE/);
 const bad=await infrastructureReport({...good,inventory:async()=>({...raw,byteReview:{...byteReview,cloudAttempted:0}})});
 assert.equal(bad.portraitByteCounts,null);
});

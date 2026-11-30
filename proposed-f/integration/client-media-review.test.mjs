import test from 'node:test';
import assert from 'node:assert/strict';
import {readMediaProjection,downloadResponse,avatarReview,avatarResponse,portraitByteReview} from './client-media-review.mjs';
import {assetId} from '../../lib/pages-cloudinary.mjs';
const token='synthetic-coach-token';
const b=Buffer.from('%PDF-1.4 synthetic');
const state=()=>({clients:[{id:'a',photoConsent:'Granted',profilePhoto:'data:image/jpeg;base64,/9j/AA=='},{id:'b',photoConsent:'Granted'}],notes:[{id:'n',clientId:'b'}],forms:[],resources:[{id:'r',clientId:'a',title:'Document',mime:'application/pdf',filename:'test.pdf',size:b.length,data:b.toString('base64')},{id:'foreign',clientId:'b',title:'OTHER',mime:'application/pdf',size:b.length,data:b.toString('base64')},{id:'bad-parent',clientId:'a',noteId:'n',title:'BAD',mime:'application/pdf',size:b.length,data:b.toString('base64')},{id:'active',clientId:'a',title:'BAD',mime:'text/html',size:b.length,data:b.toString('base64')}]});
test('only selected, authorized file candidates; exact bytes and attachment-only headers',async()=>{
 const s=state(),before=JSON.stringify(s),list=await readMediaProjection(s,'a',token);
 assert.equal(list.length,2);assert.doesNotMatch(JSON.stringify(list),/OTHER|BAD|base64|test.pdf/);
 const doc=list.find(x=>x.title==='Document');
 const f=await readMediaProjection(s,'a',token,doc.fileRef);assert.deepEqual(Buffer.from(f.bytes),b);
 const r=downloadResponse(f);assert.equal(r.headers.get('Content-Type'),'application/octet-stream');assert.match(r.headers.get('Content-Disposition'),/^attachment/);assert.match(r.headers.get('Cache-Control'),/no-store/);
 assert.equal(await readMediaProjection(s,'b',token,doc.fileRef),null);assert.equal(await readMediaProjection(s,'a','new-token',doc.fileRef),null);
 assert.equal(JSON.stringify(s),before);
 const photo=list.find(x=>x.title==='Profile photograph');s.clients[0].photoConsent='Declined';assert.equal(await readMediaProjection(s,'a',token,photo.fileRef),null);
 s.resources[0].data=Buffer.from('not a PDF content').toString('base64');await assert.rejects(readMediaProjection(s,'a',token,doc.fileRef));
});
test('cloud requires active consent and verifies exact response bytes; no public URLs',async()=>{
 const s=state(),bytes=Buffer.from('RIFFxxxxWEBPsynthetic'),asset=await assetId('a',bytes);
 s.clients[0].cloudCopy={asset,consentAt:'2026-01-01T00:00:00Z',mime:'image/webp',size:bytes.length};
 const list=await readMediaProjection(s,'a',token),cloud=list.find(r=>r.title.includes('cloud copy'));assert.ok(cloud);assert.doesNotMatch(JSON.stringify(list),new RegExp(asset));
 const options={request:new Request('https://preview.example.invalid/api/auth'),env:{},cloudDownload:async(r,e,action)=>{assert.equal(action,'download');assert.equal((await r.json()).recordId,'a');return new Response(bytes,{headers:{'Content-Type':'image/webp'}});}};
 const result=await readMediaProjection(s,'a',token,cloud.fileRef,options);assert.deepEqual(Buffer.from(result.bytes),bytes);
 s.clients[0].cloudCopy.revokedAt='2026-01-02T00:00:00Z';assert.equal(await readMediaProjection(s,'a',token,cloud.fileRef,options),null);
});

test('portrait metadata and inline delivery remain consent and session scoped',async()=>{
 const s=state(),a=s.clients[0],before=JSON.stringify(s);
 const review=await avatarReview(a,token);
 assert.equal(review.status,'available');assert.match(review.ref,/^[a-f0-9]{64}$/);
 assert.notEqual((await avatarReview(a,'different')).ref,review.ref);
 const file=await readMediaProjection(s,'a',token,review.ref);
 const response=avatarResponse(file);
 assert.equal(response.headers.get('Content-Type'),'image/jpeg');
 assert.equal(response.headers.get('Content-Disposition'),'inline');
 assert.match(response.headers.get('Cache-Control'),/no-store/);
 assert.equal(response.headers.get('Cross-Origin-Resource-Policy'),'same-origin');
 assert.throws(()=>avatarResponse({...file,kind:'resource'}));
 assert.throws(()=>avatarResponse({...file,bytes:new Uint8Array([1,2,3,4])}));
 assert.equal(await readMediaProjection(s,'b',token,review.ref),null);
 assert.equal(JSON.stringify(s),before);
 a.photoConsent='Not recorded';assert.deepEqual(await avatarReview(a,token),{status:'permission-required'});
 assert.equal(await readMediaProjection(s,'a',token,review.ref),null);
 a.photoConsent='Granted';a.profilePhoto='';assert.deepEqual(await avatarReview(a,token),{status:'not-saved'});
 a.cloudPending={asset:'c'.repeat(64)};assert.deepEqual(await avatarReview(a,token),{status:'unavailable'});
});

test('count-only byte check never fetches blocked, stale or withdrawn portraits; exact remote hash required',async()=>{
 const bytes=Buffer.from('RIFFxxxxWEBPsynthetic'),asset=await assetId('a',bytes);
 const c={id:'a',photoConsent:'Granted',profilePhoto:'data:image/jpeg;base64,/9j/AA==',cloudCopy:{asset,consentAt:'2026-01-01T00:00:00Z'}};
 const clients=[c,{...c,id:'b',photoConsent:'Declined'},{...c,id:'c',profilePhoto:'',cloudCopy:{...c.cloudCopy,revokedAt:'2026-01-02T00:00:00Z'}},{...c,id:'d',profilePhoto:'',cloudCopy:{...c.cloudCopy,stale:true}}];
 let calls=0;const opts={request:new Request('https://preview.example.invalid/api/auth'),env:{},cloudDownload:async(r,e,action)=>{calls++;assert.equal(action,'download');assert.equal((await r.json()).recordId,'a');return new Response(bytes,{headers:{'Content-Type':'image/webp'}});}};
 const before=JSON.stringify(clients);
 assert.deepEqual(await portraitByteReview(clients,token,opts),{embeddedEligible:1,embeddedSignatureMatched:1,cloudEligible:1,cloudAttempted:1,cloudHashMatched:1});
 assert.equal(calls,1);assert.equal(JSON.stringify(clients),before);
 const mismatch=await portraitByteReview([c],token,{...opts,cloudDownload:async()=>new Response(Buffer.from('RIFFxxxxWEBPwrong'),{headers:{'Content-Type':'image/webp'}})});
 assert.equal(mismatch.cloudAttempted,1);assert.equal(mismatch.cloudHashMatched,0);
 const capped=await portraitByteReview(['a','b','c'].map(id=>({...c,id})),token,{...opts,cloudDownload:async()=>new Response(bytes,{headers:{'Content-Type':'image/webp'}})});
 assert.equal(capped.cloudEligible,3);assert.equal(capped.cloudAttempted,2);assert.equal(capped.cloudHashMatched,1);
});

import {reviewLegacyPortraitCandidate} from './portrait-compatibility-candidate.mjs';
import {sourceHash} from '../../lib/cloud-consent.mjs';
test('inactive compatibility candidate requires explicit approval, verified coach and exact image confirmation; does not grant progress photo access',async()=>{
 const c={id:'a',photoConsent:'Not recorded',profilePhoto:'data:image/jpeg;base64,/9j/AA=='};
 const hash=await sourceHash(c.profilePhoto);
 c.cloudCopy={asset:'a'.repeat(64),sourceHash:hash,consentAt:'2026-01-01T00:00:00Z',mime:'image/webp',size:32};
 const before=JSON.stringify(c),confirmation={clientId:'a',sourceHash:hash,confirmed:true};
 const opts={coachVerified:true,policyApproved:true,embeddedConfirmation:confirmation};
 assert.deepEqual(await reviewLegacyPortraitCandidate(c),{embedded:false,cloud:false});
 assert.deepEqual(await reviewLegacyPortraitCandidate(c,{...opts,policyApproved:false}),{embedded:false,cloud:false});
 assert.deepEqual(await reviewLegacyPortraitCandidate(c,{...opts,coachVerified:false}),{embedded:false,cloud:false});
 assert.deepEqual(await reviewLegacyPortraitCandidate(c,opts),{embedded:true,cloud:true});
 assert.deepEqual(await reviewLegacyPortraitCandidate(c,{...opts,embeddedConfirmation:{...confirmation,clientId:'b'}}),{embedded:false,cloud:true});
 assert.deepEqual(await reviewLegacyPortraitCandidate({...c,profilePhoto:'data:image/jpeg;base64,/9j/AB=='},opts),{embedded:false,cloud:false});
 for(const bad of [{revokedAt:'2026-01-02T00:00:00Z'},{stale:true},{consentAt:''},{sourceHash:'b'.repeat(64)}])assert.equal((await reviewLegacyPortraitCandidate({...c,cloudCopy:{...c.cloudCopy,...bad}},opts)).cloud,false);
 assert.equal((await reviewLegacyPortraitCandidate({...c,cloudRetired:{asset:c.cloudCopy.asset}},opts)).cloud,false);
 assert.equal((await reviewLegacyPortraitCandidate({...c,cloudPending:{asset:c.cloudCopy.asset}},opts)).cloud,false);
 // Current deployed policy remains strict; candidate does not change it.
 assert.deepEqual(await avatarReview(c,token),{status:'permission-required'});
 assert.equal(JSON.stringify(c),before);
});

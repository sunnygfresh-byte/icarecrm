import test from 'node:test';
import assert from 'node:assert/strict';
import {readMediaProjection,downloadResponse} from './client-media-review.mjs';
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

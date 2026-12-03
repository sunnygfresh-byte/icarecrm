import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {serveMultiMedia} from './multi-media-provider.mjs';
import {syntheticFiles} from './r12-live-media-fixtures.mjs';
const env={CLOUDINARY_CLOUD_NAME:'synthetic',CLOUDINARY_API_KEY:'123',CLOUDINARY_API_SECRET:'fixture-secret'};
const sha=b=>createHash('sha256').update(b).digest('hex');
const req=(method,body,type)=>new Request('https://offline.example.test/',{method,...(body?{body}:{}),headers:type?{'Content-Type':type}:{}});
const target=['synthetic-tenant','synthetic-client'];
for(const f of syntheticFiles('a'.repeat(24))){
 const id=sha(f.bytes);
 const resource=f.mime==='application/pdf'?'raw':'image';
 const publicId=['icare-beta-v4-multi',...target,f.kind,id].join('/')+(resource==='raw'?'.pdf':'');
 test(f.kind+' rejects unsupported content, digest mismatch and oversize uploads before provider',async()=>{
  const fail=()=>{throw Error('Unexpected provider request');};
  const run=(body,type,digest=id)=>serveMultiMedia(req('POST',body,type),env,fail,...target,f.kind,digest);
  assert.equal((await run(f.bytes,'text/plain')).status,415);
  assert.equal((await run(Buffer.from('not a media file'),f.mime)).status,415);
  assert.equal((await run(f.bytes,f.mime,'0'.repeat(64))).status,400);
  assert.equal((await run(Buffer.alloc(6*1024*1024),f.mime)).status,413);
 });
 test(f.kind+' provider response must confirm private resource and exact identifier',async()=>{
  for(const saved of [{public_id:'wrong',type:'authenticated',resource_type:resource},{public_id:publicId,type:'upload',resource_type:resource},{public_id:publicId,type:'authenticated',resource_type:'video'}]){
   const r=await serveMultiMedia(req('POST',f.bytes,f.mime),env,async(url,opt)=>{
    assert(url.endsWith('/upload'));assert.equal(opt.redirect,'manual');assert.equal(opt.body.get('overwrite'),'false');assert.equal(opt.body.get('type'),'authenticated');return Response.json(saved);
   },...target,f.kind,id);
   assert.equal(r.status,502);
  }
 });
 test(f.kind+' download rejects provider redirects and unexpected content type',async()=>{
  for(const response of [new Response(null,{status:302,headers:{Location:'https://example.test/'}}),new Response('bad',{headers:{'Content-Type':'text/html'}})]){
   const r=await serveMultiMedia(req('GET'),env,async(url,opt)=>{assert.equal(opt.redirect,'manual');return response;},...target,f.kind,id);
   assert.equal(r.status,502);
  }
  for(const response of [
   new Response(new Uint8Array([1,2,3]),{headers:{'Content-Type':f.mime}}),
   new Response(f.bytes,{headers:{'Content-Type':f.mime,'Content-Length':'1'}}),
   new Response(f.bytes,{headers:{'Content-Type':f.mime,'Content-Length':'99999999'}}),
   new Response(new Uint8Array(6*1024*1024),{headers:{'Content-Type':f.mime}}),
   new Response(null,{headers:{'Content-Type':f.mime}})
  ]){
   const bad=await serveMultiMedia(req('GET'),env,async()=>response,...target,f.kind,id);
   assert.equal(bad.status,502);assert.equal(await bad.text(),'');
  }
  const good=await serveMultiMedia(req('GET'),env,async()=>new Response(f.bytes,{headers:{'Content-Type':f.mime}}),...target,f.kind,id);
  assert.equal(good.status,200);assert.equal(good.headers.get('Cache-Control'),'private, no-store');
  assert.equal(sha(Buffer.from(await good.arrayBuffer())),id);
 });
}

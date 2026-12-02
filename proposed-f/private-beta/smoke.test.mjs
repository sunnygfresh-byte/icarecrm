import {test} from 'node:test';
import assert from 'node:assert/strict';
import {smokeBeta} from './smoke-core.mjs';
const c={origin:'https://icare-beta-test.pages.dev',firebase:{projectId:'icare-beta-test',authDomain:'icare-beta-test.firebaseapp.com',appId:'1:123:web:abcdef',apiKey:'AIza012345678901234567890123456789'},coachUid:'coach-test',clientAUid:'client-test-a',clientBUid:'client-test-b'};
const nonce='01234567-1234-1234-1234-0123456789ab';
function fake(){
 const writes=[];
 const uid={coach:c.coachUid,a:c.clientAUid,b:c.clientBUid};
 const io={identity:async role=>({uid:uid[role],emailVerified:true}),read:async(role,path)=>{
  const cid=role==='a'?'demo-a':'demo-b';
  if(path[0]==='accounts')return {uid:uid[role],clientId:cid,status:'active'};
  if(path[0]==='clientAccountIndex')return {uid:uid[role],clientId:cid};
  if(path[0]==='clients'&&(role==='coach'&&['demo-a','demo-b'].includes(path[1])||['a','b'].includes(role)&&path[1]===cid)){
   if(path[2]==='profile')return {clientId:path[1],displayName:'Synthetic '+path[1]};
   if(path[2]==='permissions')return {viewProfile:true,submitNotes:true,viewSharedNotes:true,uploadPhotos:false,viewPhotos:false,uploadDocuments:false,viewResources:false};
  }
  throw Object.assign(Error('denied'),{code:'permission-denied'});
 },createAndObserve:async(...args)=>{writes.push(args);}};
 return {io,writes};
}
test('read-only live smoke contract checks both identities and cross-client/media/anonymous denial without writes',async()=>{
 const {io,writes}=fake();const result=await smokeBeta(c,io);
 assert.equal(result.writeVerified,false);assert.equal(writes.length,0);assert(result.checks.length>=15);
});
test('explicit write smoke uses only unique synthetic notes in two opposite directions',async()=>{
 const {io,writes}=fake();const result=await smokeBeta(c,io,{write:true,nonce});assert.equal(result.writeVerified,true);
 assert.deepEqual(writes.map(w=>w.slice(0,3)),[['a','coach',['clients','demo-a','sharedNotes','smoke-'+nonce+'-a']],['coach','b',['clients','demo-b','sharedNotes','smoke-'+nonce+'-b']]]);
 assert(writes.every(w=>w[3].text.startsWith('Synthetic beta smoke ')));
});
test('wrong identity, unexpected access, unavailable network and old project all block before writes',async()=>{
 for(const variant of ['identity','access','network','project']){
  const {io,writes}=fake();let cfg=c;
  if(variant==='identity')io.identity=async()=>({uid:'uninvited',emailVerified:true});
  if(variant==='access'){const read=io.read;io.read=(r,p)=>r==='anonymous'?Promise.resolve(null):read(r,p);}
  if(variant==='network'){const read=io.read;io.read=(r,p)=>r==='anonymous'?Promise.reject(Object.assign(Error(),{code:'unavailable'})):read(r,p);}
  if(variant==='project')cfg={...c,firebase:{...c.firebase,projectId:'icare-crm',authDomain:'icare-crm.firebaseapp.com'}};
  await assert.rejects(smokeBeta(cfg,io,{write:true,nonce}));assert.equal(writes.length,0);
 }
});

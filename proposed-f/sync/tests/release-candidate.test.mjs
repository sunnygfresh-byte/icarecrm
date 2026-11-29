import {test} from 'node:test';
import assert from 'node:assert/strict';
import {encryptedWorkspaceBackup,validateBackupState} from '../../release-preflight/encrypted-backup.mjs';
import {mediaCanary} from '../../release-preflight/media-canary.mjs';
import {scope} from '../../authorization/workflow-model.mjs';
import {readFileSync} from 'node:fs';
const state={schemaVersion:1,clients:[{id:'synthetic-1',name:'Fictional record'}],events:[],notes:[{id:'n1',clientId:'synthetic-1'}],resources:[],progress:[],forms:[],training:{}};
const session={project:'icare-crm',uid:'synthetic-coach',token:'not-real'};
const env={CLOUDINARY_CLOUD_NAME:'synthetic',CLOUDINARY_API_KEY:'12345',CLOUDINARY_API_SECRET:'synthetic-secret'};
test('read-only backup wraps a real AES key with ephemeral 3072-bit RSA; decrypts exactly and rejects tampering',async()=>{
 const pair=await crypto.subtle.generateKey({name:'RSA-OAEP',modulusLength:3072,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},false,['encrypt','decrypt']);
 const publicKey=await crypto.subtle.exportKey('jwk',pair.publicKey);
 const box=await encryptedWorkspaceBackup(session,publicKey,{read:async(s)=>{assert.equal(s,session);return state;}});
 assert.deepEqual(Object.keys(box).sort(),['ciphertext','format','iv','wrapped']);
 assert(!JSON.stringify(box).includes('Fictional record'));
 const raw=await crypto.subtle.decrypt({name:'RSA-OAEP'},pair.privateKey,Buffer.from(box.wrapped,'base64'));
 const key=await crypto.subtle.importKey('raw',raw,{name:'AES-GCM'},false,['decrypt']);
 const ciphertext=Buffer.from(box.ciphertext,'base64'),parameters={name:'AES-GCM',iv:Buffer.from(box.iv,'base64'),additionalData:new TextEncoder().encode(box.format)};
 const plaintext=await crypto.subtle.decrypt(parameters,key,ciphertext);
 assert.deepEqual(JSON.parse(new TextDecoder().decode(plaintext)).workspace,state);
 ciphertext[0]^=1;await assert.rejects(crypto.subtle.decrypt(parameters,key,ciphertext));
});
test('invalid or orphaned backup records and private key parameters fail closed',async()=>{
 assert.throws(()=>validateBackupState({...state,notes:[{id:'n',clientId:'other'}]}));
 let read=false;await assert.rejects(encryptedWorkspaceBackup(session,{kty:'RSA',n:'bad',e:'AQAB',d:'private'},{read:async()=>{read=true;return state}}));assert.equal(read,false);
});
test('Cloudinary synthetic canary uploads one private asset, checks anonymous denial and exact bytes, then deletes only its own ID',async()=>{
 let id,original,urls=[];
 const result=await mediaCanary(env,async(url,opts)=>{
  urls.push(url);
  if(url.endsWith('/image/upload')){id=opts.body.get('public_id');assert.match(id,/^icare-v4-release-canary-[0-9a-f-]{36}$/);assert.equal(opts.body.get('overwrite'),'false');assert.equal(opts.body.get('type'),'authenticated');original=await opts.body.get('file').arrayBuffer();return Response.json({public_id:id,type:'authenticated'});}
  if(url.endsWith('/image/destroy')){assert.equal(opts.body.get('public_id'),id);assert.equal(opts.body.get('type'),'authenticated');return Response.json({result:'ok'});}
  if(url.includes('/image/authenticated/s--'))return new Response(original,{headers:{'Content-Type':'image/png'}});
  return new Response(null,{status:404});
 });
 assert.equal(urls.length,4);assert.deepEqual(result,{configured:true,uploaded:true,anonymousDenied:true,retrieved:true,removed:true,cleanupUncertain:false});
});
test('ambiguous canary upload is never followed by deletion of an unconfirmed asset',async()=>{
 let calls=0;const result=await mediaCanary(env,async()=>{calls++;return Response.json({public_id:'other',type:'authenticated',existing:true});});
 assert.equal(calls,1);assert.equal(result.uploaded,false);assert.equal(result.removed,false);assert.equal(result.cleanupUncertain,true);
});
test('namespaced candidate rules contain no access to the legacy workspace',()=>{
 const rules=readFileSync(new URL('../../production-candidate/firestore-v4.rules.fragment',import.meta.url),'utf8');
 assert.match(rules,/match \/icareV4\/workspace/);assert(rules.includes('__V4_REVIEWED_COACH_UID__'));
 const paths=rules.match(/\/databases\/\$\(database\)\/documents\/[^;\s,)]+/g)||[];
 assert(paths.length>=4);assert(paths.every(p=>p.startsWith('/databases/$(database)/documents/icareV4/workspace/')));
 assert.equal(scope({role:'coach',identity:{uid:'configured-coach',emailVerified:true}},'c1',undefined,'configured-coach'),'c1');
 assert.throws(()=>scope({role:'coach',identity:{uid:'demo-coach',emailVerified:true}},'c1',undefined,'configured-coach'));
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {betaConfig} from './config.mjs';
import {betaRules} from './rules.mjs';
import {buildBeta} from './build.mjs';
const c={origin:'https://icare-beta-test.pages.dev',firebase:{projectId:'icare-beta-test',authDomain:'icare-beta-test.firebaseapp.com',appId:'1:123:web:abcdef',apiKey:'AIza012345678901234567890123456789'},coachUid:'coach-test',clientAUid:'client-test-a',clientBUid:'client-test-b'};
test('reject production, invalid origin, duplicate UIDs, extra secrets',()=>{
 assert.deepEqual(betaConfig(c),c);
 for(const v of [{...c,origin:'https://icarecrm.pages.dev'},{...c,origin:'https://icare-beta-test.pages.dev.invalid.test'},{...c,clientAUid:c.coachUid},{...c,firebase:{...c.firebase,projectId:'icare-crm',authDomain:'icare-crm.firebaseapp.com'}},{...c,firebase:{...c.firebase,apiSecret:'not-allowed'}}])assert.throws(()=>betaConfig(v));
});
test('new beta rules remain scoped and coach-bound',async()=>{const s=await betaRules(c);assert.match(s,/match \/icareV4\/workspace/);assert.match(s,/request.auth.uid == 'coach-test'/);assert(!s.includes('__V4_REVIEWED_COACH_UID__'));assert(!/match \/users\//.test(s));});
test('build separate static beta package from locked template, using fictional config only',async()=>{
 const base=await mkdtemp(join(tmpdir(),'icare-beta-test-'));
 try{const out=join(base,'dist');await buildBeta(c,out);
 const names=await readdir(out);assert.equal(names.length,10);assert(names.includes('_headers'));
 for(const name of ['coach.js','client.js'])assert((await readFile(join(out,name),'utf8')).includes(c.origin));
 for(const name of ['scoped-coach.html','approved-client.html'])assert((await readFile(join(out,name),'utf8')).includes(c.origin));
 const h=await readFile(join(out,'_headers'),'utf8');assert(h.includes("connect-src 'none'"));assert(h.includes('https://firestore.googleapis.com'));
 await assert.rejects(buildBeta(c,out));
 }finally{await rm(base,{recursive:true,force:true});}
});

test('combined package emits only deployable pages, separate rules and integrity manifest',async()=>{
 const {packageBeta,verifyPackage}=await import('./package.mjs');
 const {writeFile}=await import('node:fs/promises');
 const base=await mkdtemp(join(tmpdir(),'icare-beta-package-'));
 try{
  const out=join(base,'release');await packageBeta(c,out);
  assert.deepEqual((await readdir(out)).sort(),['beta.rules','manifest.json','pages']);
  assert.equal(await verifyPackage(out),true);
  await assert.rejects(packageBeta(c,out));
  await writeFile(join(out,'pages','index.html'),'tampered');
  await assert.rejects(verifyPackage(out),/integrity mismatch/);
 }finally{await rm(base,{recursive:true,force:true});}
});

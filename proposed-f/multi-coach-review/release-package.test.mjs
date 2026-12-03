import {test} from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {betaRules} from '../private-beta/rules.mjs';import {combinedRules,preparePackage,verifyPackage,reviewedOldRules} from './release-package.mjs';
const c={origin:'https://icare-beta-v4.pages.dev',firebase:{projectId:'icare-beta-v4',authDomain:'icare-beta-v4.firebaseapp.com',appId:'1:123:web:abcdef',apiKey:'AIza012345678901234567890123456789'},coachUid:'old-coach',clientAUid:'old-a',clientBUid:'old-b'};
test('merged rules retain old workspace and refuse unexpected live rules',async()=>{const old=await betaRules(c),newRules=await combinedRules(c,old);assert.match(newRules,/match \/icareV4\/workspace/);assert.match(newRules,/match \/icareV4Tenants\/\{tenantId\}/);assert.match(newRules,/old-coach/);assert.ok(newRules.includes(old.trim().slice(old.indexOf('match /icareV4/workspace'),old.lastIndexOf('\n }'))));await assert.rejects(combinedRules(c,old.replace('old-coach','different')));await assert.rejects(combinedRules(c,newRules));});
test('local synthetic package is target-scoped, complete and tamper evident',async()=>{const dir=await mkdtemp(join(tmpdir(),'icare-live-package-'));try{const out=join(dir,'release'),old=await betaRules(c);await preparePackage(c,old,out);assert.equal(await verifyPackage(out),true);assert.equal(await readFile(join(out,'previous.rules'),'utf8'),old);await writeFile(join(out,'pages','index.html'),'tamper');await assert.rejects(verifyPackage(out));}finally{await rm(dir,{recursive:true,force:true});}});

test('preserve reviewed extra legacy coach without broadening any old permissions',async()=>{
 const base=await betaRules(c);
 const two=base.replace("request.auth.uid == 'old-coach' && request.auth.token.email_verified == true","request.auth.uid in ['old-coach','old-second'] && request.auth.token.email_verified == true").replace("uid != 'old-coach'","!(uid in ['old-coach','old-second'])");
 const result=await reviewedOldRules({...c,coachUid:'old-second'},two);
 assert.deepEqual(result.coachUids,['old-coach','old-second']);
 assert.match(await combinedRules(c,two),/old-second/);
 await assert.rejects(combinedRules(c,two.replace("allow list: if false;","allow list: if true;")));
 await assert.rejects(combinedRules({...c,coachUid:'unknown'},two));
});

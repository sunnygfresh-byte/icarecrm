import test from 'node:test';import assert from 'node:assert/strict';import {assessMediaCoverage} from './media-coverage.mjs';
const revision='a'.repeat(64),asset='b'.repeat(64),sourceHash='c'.repeat(64);
const a={asset,sourceHash,bytes:32,currentConsent:true,currentAssociation:true};
const receipt={asset,sourceHash,bytes:32,revision,authenticatedExactBytes:true,encryptedBackupVerified:true};
const input={inventoryComplete:true,revision,assets:[a],receipts:[receipt]};
test('matching evidence yields aggregate coverage only, never authorization',()=>{
 const result=assessMediaCoverage(input);assert.deepEqual(result,{inventoryComplete:true,referencedAssets:1,verified:1,blocked:0,missing:0,coverageComplete:true,productionAuthorized:false});
 assert.ok(!JSON.stringify(result).includes(asset));assert.ok(!JSON.stringify(result).includes(sourceHash));
});
test('zero references only establishes coverage for complete inventory',()=>{
 assert.equal(assessMediaCoverage({...input,assets:[],receipts:[],inventoryComplete:false}).coverageComplete,false);
 assert.equal(assessMediaCoverage({...input,assets:[],receipts:[]}).coverageComplete,true);
});
test('withdrawn consent, stale association and incomplete inventory fail closed',()=>{
 for(const patch of [{currentConsent:false},{currentAssociation:false}]){
  const result=assessMediaCoverage({...input,assets:[{...a,...patch}]});assert.equal(result.blocked,1);assert.equal(result.coverageComplete,false);
 }
 assert.equal(assessMediaCoverage({...input,inventoryComplete:false}).coverageComplete,false);
});
test('retrieval alone, stale revision, missing bytes or hash mismatch cannot prove backup',()=>{
 for(const patch of [{encryptedBackupVerified:false},{authenticatedExactBytes:false},{revision:'d'.repeat(64)},{bytes:31},{sourceHash:'e'.repeat(64)}]){
  const result=assessMediaCoverage({...input,receipts:[{...receipt,...patch}]});assert.equal(result.missing,1);assert.equal(result.coverageComplete,false);
 }
 assert.equal(assessMediaCoverage({...input,receipts:[]}).missing,1);
});
test('duplicate and out-of-inventory receipt rejected; no ambiguous evidence',()=>{
 assert.throws(()=>assessMediaCoverage({...input,assets:[a,a]}));
 assert.throws(()=>assessMediaCoverage({...input,receipts:[receipt,receipt]}));
 assert.throws(()=>assessMediaCoverage({...input,receipts:[{...receipt,asset:'f'.repeat(64)}]}));
});

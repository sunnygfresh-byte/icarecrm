import test from 'node:test';
import assert from 'node:assert/strict';
import {blankEvidence,runLaunchCheck} from './phase5-launch-check.mjs';
const commit='a'.repeat(40), now=new Date('2026-12-01T21:00:00.000Z');
const check=evidence=>runLaunchCheck(['check',commit,'local.json'],{now,read:()=>JSON.stringify(evidence)});
test('template is intentionally unverified and blocks launch',()=>{
 const r=runLaunchCheck(['template',commit]);assert.equal(r.exitCode,0);
 const c=check(r.output);assert.equal(c.exitCode,2);assert.equal(c.output.outstanding,27);assert.equal(c.output.productionAuthorized,false);
});
test('all fresh attestations only permit an owner decision, never deployment',()=>{
 const e=blankEvidence(commit);for(const s of Object.values(e)){s.verifiedAt=now.toISOString();for(const k of Object.keys(s.checks))s.checks[k]=true;}
 const r=check(e);assert.equal(r.exitCode,0);assert.equal(r.output.readyForOwnerLaunchDecision,true);assert.equal(r.output.productionAuthorized,false);
 e.firebase.source='ci';assert.equal(check(e).exitCode,2);
 e.firebase.source='live-owner-review';e.release.commit='b'.repeat(40);assert.equal(check(e).exitCode,2);
});
test('invalid inputs fail closed without exposing file contents or exception text',()=>{
 const r=runLaunchCheck(['check',commit,'local.json'],{now,read:()=>{throw Error('private');}});
 assert.equal(r.exitCode,1);assert.equal(r.output.productionAuthorized,false);assert.doesNotMatch(JSON.stringify(r),/private/);
 assert.equal(runLaunchCheck(['template','bad']).exitCode,1);
});

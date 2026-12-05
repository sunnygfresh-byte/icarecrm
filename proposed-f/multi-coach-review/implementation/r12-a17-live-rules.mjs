// Local, authorized read-only Firebase baseline retrieval. Never changes rules.
// This file is invoked by the A17 local operator using the exact tested checkout.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const PROJECT='icare-beta-v4';
const PIN='f7834c74dd6a22ca2d103ae03a39726c4b6b14bfdb21dc47abfc8ed67de56efd';
const hash=x=>createHash('sha256').update(x).digest('hex');
const [mode,tested,folder]=process.argv.slice(2);
let app,deleteApp;
async function main(){
 assert(mode==='READ-ONLY-A17'&&tested&&folder&&process.argv.length===5);
 assert(!process.env.FIRESTORE_EMULATOR_HOST&&!process.env.FIREBASE_AUTH_EMULATOR_HOST,'Live provider checks cannot use emulator');
 const root=resolve(tested),out=resolve(folder);
 const require=createRequire(join(root,'proposed-f/package.json'));
 const firebase=require('firebase-admin/app');
 deleteApp=firebase.deleteApp;
 const credential=firebase.applicationDefault();
 app=firebase.initializeApp({projectId:PROJECT,credential});
 const {access_token}=await credential.getAccessToken();
 const get=async(url)=>{
  const r=await fetch(url,{headers:{Authorization:'Bearer '+access_token},redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!r.ok){const error=new Error('Read-only request failed');error.safeStatus=r.status;error.safeHost=new URL(url).hostname;throw error;}
  return r.json();
 };
 assert.equal((await get('https://firebase.googleapis.com/v1beta1/projects/'+PROJECT)).projectId,PROJECT);
 const billing=await get('https://cloudbilling.googleapis.com/v1/projects/'+PROJECT+'/billingInfo');
 assert.equal(billing.billingEnabled,false,'Free-only billing status not confirmed');
 const url='https://firebaserules.googleapis.com/v1/projects/'+PROJECT+'/releases/cloud.firestore';
 const first=await get(url);
 assert.match(first.rulesetName,/^projects\/icare-beta-v4\/rulesets\/[A-Za-z0-9_-]+$/);
 const rules=await get('https://firebaserules.googleapis.com/v1/'+first.rulesetName);
 assert.equal(rules.source?.files?.length,1);
 const active=rules.source.files[0].content;
 assert.equal(typeof active,'string');assert(active.length>0&&active.length<200000);
 assert.equal((await get(url)).rulesetName,first.rulesetName,'Active rules changed during read');
 const previous=await import(pathToFileURL(join(root,'proposed-f/multi-coach-review/rules.mjs')).href);
 const reconstructed=await previous.multiCoachRules();
 const liveHash=hash(active),offlineHash=hash(reconstructed);
 // Only retain the private exact text locally. No stdout, upload or repository copy.
 await writeFile(join(out,'active-live.rules'),active,{flag:'wx',mode:0o600});
 await writeFile(join(out,'reconstructed-offline.rules'),reconstructed,{flag:'wx',mode:0o600});
 const evidence={scope:'read-only authorized Firebase rules and billing; no provider writes',projectId:PROJECT,activeRulesSHA256:liveHash,expectedPreviousRulesSHA256:PIN,reconstructedOfflineRulesSHA256:offlineHash,previousPinMatch:liveHash===PIN,offlineBaselineMatch:liveHash===offlineHash,billingEnabled:false,activeRulesStable:true,status:'HOLD',releaseEligible:false,deployment:'NOT EXECUTED'};
 await writeFile(join(out,'a17-live-rules.HOLD.json'),JSON.stringify(evidence,null,2)+'\n',{flag:'wx',mode:0o600});
 console.log('A17 read-only rules retrieval: '+(evidence.previousPinMatch?'PIN MATCH':'PIN MISMATCH; reconciliation required')+'. No changes made.');
}
main().catch(e=>{console.error('BLOCKED: Firebase read-only preflight '+(e.safeStatus?'HTTP '+e.safeStatus+' '+e.safeHost:e.name)+'. No rules changed.');process.exitCode=1;}).finally(async()=>{if(app)await deleteApp(app);});

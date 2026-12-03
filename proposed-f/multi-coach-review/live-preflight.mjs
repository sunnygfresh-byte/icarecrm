// Run locally under existing Google ADC; read-only. Never logs tokens, rules, or identities.
import {readFile} from 'node:fs/promises';
import {initializeApp,applicationDefault,deleteApp} from 'firebase-admin/app';
import {betaConfig} from '../private-beta/config.mjs';
import {preparePackage,verifyPackage} from './release-package.mjs';
const [op,configPath,out]=process.argv.slice(2);
if(op!=='PREPARE-SYNTHETIC' || !configPath || !out || process.argv.length!==5)throw Error('Usage: node multi-coach-review/live-preflight.mjs PREPARE-SYNTHETIC /private/old-config.json /private/new-package');
if(process.env.FIRESTORE_EMULATOR_HOST||process.env.FIREBASE_AUTH_EMULATOR_HOST)throw Error('Live preflight cannot use emulator');
const c=betaConfig(JSON.parse(await readFile(configPath,'utf8')));
if(c.firebase.projectId!=='icare-beta-v4')throw Error('Wrong project');
const credential=applicationDefault(),app=initializeApp({projectId:c.firebase.projectId,credential});
try{
 const access=await credential.getAccessToken();
 async function get(url){
  const r=await fetch(url,{headers:{Authorization:'Bearer '+access.access_token},redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error('Provider read failed: HTTP '+r.status+' at '+new URL(url).hostname);
  return r.json();
 }
 const p=c.firebase.projectId;
 const project=await get('https://firebase.googleapis.com/v1beta1/projects/'+p);
 if(project.projectId!==p)throw Error('Project mismatch');
 const billing=await get('https://cloudbilling.googleapis.com/v1/projects/'+p+'/billingInfo');
 if(billing.billingEnabled!==false)throw Error('Free-only billing status not confirmed; no changes');
 const release=await get('https://firebaserules.googleapis.com/v1/projects/'+p+'/releases/cloud.firestore');
 if(typeof release.rulesetName!=='string'||!release.rulesetName.startsWith('projects/'+p+'/rulesets/'))throw Error('Unexpected live ruleset');
 const rules=await get('https://firebaserules.googleapis.com/v1/'+release.rulesetName);
 if(rules.source?.files?.length!==1||typeof rules.source.files[0].content!=='string')throw Error('Unexpected rules files');
 await preparePackage(c,rules.source.files[0].content,out);await verifyPackage(out);
 console.log('PASS: exact beta project, disabled billing, reviewed existing rules, local release integrity.');
 console.log('Prepared synthetic-only package; no rules or hosting changes made.');
 console.log('Cloudflare project, free hosting, live account smoke and final approval remain unverified.');
}catch(e){console.error('BLOCKED: '+e.message);process.exitCode=2;}finally{await deleteApp(app);}

// Operator-only read-only Firebase verification and review-package build. No provider writes.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {join,resolve,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtemp} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {initializeApp,applicationDefault,deleteApp} from 'firebase-admin/app';
const [mode,zip,publicConfig,out]=process.argv.slice(2);
assert(mode==='PREPARE-R12-REVIEW'&&zip&&publicConfig&&out&&process.argv.length===6,'Use PREPARE-R12-REVIEW <prior ZIP> <public config> <new output directory>');
assert(!process.env.FIRESTORE_EMULATOR_HOST&&!process.env.FIREBASE_AUTH_EMULATOR_HOST,'Live operator preflight cannot use an emulator');
const p='icare-beta-v4';
const config=JSON.parse(await readFile(publicConfig,'utf8'));
assert.equal(config.projectId,p);
const credential=applicationDefault(),app=initializeApp({projectId:p,credential});
const temp=await mkdtemp(join(tmpdir(),'icare-r12-operator-'));
try{
 const {access_token}=await credential.getAccessToken();
 const get=async(url)=>{
  const r=await fetch(url,{headers:{Authorization:'Bearer '+access_token},redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error('Read-only preflight HTTP '+r.status+' at '+new URL(url).hostname);
  return r.json();
 };
 assert.equal((await get('https://firebase.googleapis.com/v1beta1/projects/'+p)).projectId,p);
 assert.equal((await get('https://cloudbilling.googleapis.com/v1/projects/'+p+'/billingInfo')).billingEnabled,false,'Free-only billing status not confirmed');
 const release=await get('https://firebaserules.googleapis.com/v1/projects/'+p+'/releases/cloud.firestore');
 assert.match(release.rulesetName,/^projects\/icare-beta-v4\/rulesets\/[A-Za-z0-9_-]+$/);
 const rules=await get('https://firebaserules.googleapis.com/v1/'+release.rulesetName);
 assert.equal(rules.source?.files?.length,1);
 const content=rules.source.files[0].content;
 assert.equal(typeof content,'string');
 assert.equal(createHash('sha256').update(content).digest('hex'),'f7834c74dd6a22ca2d103ae03a39726c4b6b14bfdb21dc47abfc8ed67de56efd','Live rules changed: reconcile rather than forcing package');
 const path=join(temp,'active.rules');await writeFile(path,content,{mode:0o600});
 const here=dirname(fileURLToPath(import.meta.url));
 const run=spawnSync(process.env.ICARE_PYTHON||'python',[join(here,'prepare-r12-review-package.py'),'--prior-zip',resolve(zip),'--public-config',resolve(publicConfig),'--active-rules',path,'--out',resolve(out)],{stdio:'inherit'});
 if(run.error)throw run.error;assert.equal(run.status,0,'Packaging failed');
 console.log('PASS read-only beta rules and free billing preflight; review archive generated. HOLD, not approved or deployed.');
}catch(e){console.error('BLOCKED: '+(e?.code||e?.name||'preflight failure'));process.exitCode=1;}
finally{await rm(temp,{recursive:true,force:true});await deleteApp(app);}

// Explicit operator-only, create-only synthetic memberships. No Auth user creation or rule publishing.
import {readFile} from 'node:fs/promises';
import {initializeApp,applicationDefault,deleteApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getFirestore,FieldValue} from 'firebase-admin/firestore';
import {betaConfig} from '../private-beta/config.mjs';
import {provisionPlan} from './provision-plan.mjs';
import {reviewedOldRules} from './release-package.mjs';
const [op,configPath,membershipPath]=process.argv.slice(2);
if(op!=='CREATE-SYNTHETIC-MEMBERSHIPS'||!configPath||!membershipPath||process.argv.length!==5||process.env.FIRESTORE_EMULATOR_HOST||process.env.FIREBASE_AUTH_EMULATOR_HOST)throw Error('Explicit isolated beta operator invocation required');
const c=betaConfig(JSON.parse(await readFile(configPath,'utf8')));
if(c.firebase.projectId!=='icare-beta-v4')throw Error('Wrong project');
const memberships=JSON.parse(await readFile(membershipPath,'utf8'));
const plan=provisionPlan(memberships);
const tenants=new Set(memberships.filter(m=>m.role==='coach').map(m=>m.tenantId));
if(tenants.size<2||memberships.some(m=>!m.tenantId.startsWith('synthetic-')||[c.coachUid,c.clientAUid,c.clientBUid].includes(m.uid)||m.role==='client'&&!m.clientId.startsWith('synthetic-'))||[...tenants].some(t=>!memberships.some(m=>m.tenantId===t&&m.role==='client')))throw Error('At least two separate synthetic coach/client workspaces and dedicated new UIDs required');
for(const m of memberships.filter(x=>x.role==='client')){
 const p='icareV4Tenants/'+m.tenantId+'/clients/'+m.clientId+'/';
 plan.push({path:p+'profile/current',data:{clientId:m.clientId,displayName:'Synthetic '+m.clientId,program:'Foundation',startDate:'2026-12-02'}},{path:p+'workouts/synthetic-workout',data:{title:'Synthetic workout'}});
}
if(plan.length>400)throw Error('Synthetic setup too large for one atomic transaction');
const credential=applicationDefault(),app=initializeApp({projectId:c.firebase.projectId,credential});
try{
 const access=await credential.getAccessToken();
 const res=await fetch('https://cloudbilling.googleapis.com/v1/projects/'+c.firebase.projectId+'/billingInfo',{headers:{Authorization:'Bearer '+access.access_token},redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!res.ok||(await res.json()).billingEnabled!==false)throw Error('Free-only billing not confirmed');
 // The prepared rollback copy is required to exclude all previous coach UIDs.
 const rollback=process.env.ICARE_PREVIOUS_RULES_FILE;
 if(!rollback)throw Error('Set ICARE_PREVIOUS_RULES_FILE to the locally prepared previous.rules path');
 const {coachUids}=await reviewedOldRules(c,await readFile(rollback,'utf8'));
 if(memberships.some(m=>coachUids.includes(m.uid)))throw Error('Existing coach UID cannot be used for synthetic tests');
 const auth=getAuth(app),db=getFirestore(app);
 for(const m of memberships){const u=await auth.getUser(m.uid);if(!u.emailVerified||u.disabled)throw Error('Every synthetic account must be enabled and verified');}
 await db.runTransaction(async tx=>{
  const refs=plan.map(x=>db.doc(x.path));const snapshots=await tx.getAll(...refs);
  if(snapshots.some(s=>s.exists))throw Error('Existing synthetic records found: no writes or overwrites');
  plan.forEach((x,i)=>tx.create(refs[i],x.timestamps?{...x.data,createdAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()}:x.data));
 });
 console.log('Created synthetic membership records atomically; no existing records overwritten.');
}catch(e){console.error('BLOCKED: '+e.message);process.exitCode=2;}finally{await deleteApp(app);}

// Owner-run only. No production project or overwrites.
import {initializeApp,applicationDefault} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getFirestore,FieldValue} from 'firebase-admin/firestore';
import {readFile} from 'node:fs/promises';
import {betaConfig} from './config.mjs';
import {preset} from '../authorization/policy.mjs';
if(process.argv.length!==4||process.argv[3]!=='CREATE-SYNTHETIC-BETA'||process.env.FIRESTORE_EMULATOR_HOST||process.env.FIREBASE_AUTH_EMULATOR_HOST)throw Error('Explicit beta setup required');
const c=betaConfig(JSON.parse(await readFile(process.argv[2],'utf8')));
const app=initializeApp({projectId:c.firebase.projectId,credential:applicationDefault()}),auth=getAuth(app),db=getFirestore(app);
for(const uid of [c.coachUid,c.clientAUid,c.clientBUid]){const u=await auth.getUser(uid);if(!u.emailVerified||u.disabled)throw Error('All test accounts must be enabled and verified');}
const root=db.doc('icareV4/workspace'),ref=p=>db.doc(root.path+'/'+p);
await db.runTransaction(async tx=>{
 if((await tx.get(root)).exists)throw Error('Already seeded; no overwrite');
 tx.create(root,{synthetic:true,createdAt:FieldValue.serverTimestamp()});
 for(const [uid,cid] of [[c.clientAUid,'demo-a'],[c.clientBUid,'demo-b']]){
  const p=preset('Full Coaching Client');for(const k of ['uploadPhotos','viewPhotos','uploadDocuments','viewResources','exportOwn'])p[k]=false;
  tx.create(ref('accounts/'+uid),{uid,clientId:cid,status:'active',createdAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()});
  tx.create(ref('clientAccountIndex/'+cid),{uid,clientId:cid});
  tx.create(ref('clients/'+cid+'/permissions/current'),p);
  tx.create(ref('clients/'+cid+'/communicationAccess/current'),{read:true,send:true});
  tx.create(ref('clients/'+cid+'/profile/current'),{clientId:cid,displayName:'Synthetic '+cid,program:'Foundation',startDate:'2026-12-01'});
  tx.create(ref('clients/'+cid+'/contact/current'),{clientId:cid,phone:'',goal:'Synthetic goal',updatedAt:FieldValue.serverTimestamp()});
  tx.create(ref('clients/'+cid+'/programs/foundation'),{title:'Foundation'});
  tx.create(ref('clients/'+cid+'/workouts/workout-1'),{title:'Synthetic strength session'});
  tx.create(ref('clients/'+cid+'/calendar/event-1'),{title:'Synthetic appointment',date:'2026-12-01',time:'10:00'});
 }
});
console.log('Synthetic beta seeded; no legacy data accessed.');

// Explicitly local, synthetic accounts. No production credentials are used.
import {initializeApp} from 'firebase-admin/app';import {getAuth} from 'firebase-admin/auth';import {getFirestore,FieldValue} from 'firebase-admin/firestore';import {preset} from '../authorization/policy.mjs';
if(process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099'||process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080')throw Error('Both loopback emulator hosts required');
const app=initializeApp({projectId:'demo-icare-v4'}),auth=getAuth(app),db=getFirestore(app);
for(const [uid,email,cid] of [['demo-coach','coach@example.test',null],['demo-client-a','client-a@example.test','demo-a'],['demo-client-b','client-b@example.test','demo-b']]){try{await auth.createUser({uid,email,password:'DemoOnly-123456',emailVerified:true});}catch(e){if(e.code!=='auth/uid-already-exists')throw e;}
 if(cid){const a=db.doc('accounts/'+uid),i=db.doc('clientAccountIndex/'+cid),p=db.doc('clients/'+cid+'/permissions/current');await db.runTransaction(async tx=>{const existing=await tx.get(a);if(existing.exists)return;tx.create(a,{uid,clientId:cid,status:'active',createdAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()});tx.create(i,{uid,clientId:cid});tx.create(p,preset('Standard Client'));});}}
console.log('Seeded local synthetic accounts. Messaging defaults denied.');

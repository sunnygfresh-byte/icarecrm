// Trusted operator machine only. Never run against the legacy Firebase project.
// Credentials entered interactively without echo and kept only in process memory.
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createInterface} from 'node:readline/promises';
import {Writable} from 'node:stream';
import {initializeApp,deleteApp} from 'firebase/app';
import {initializeAuth,inMemoryPersistence,signInWithEmailAndPassword,signOut,reload,getIdTokenResult} from 'firebase/auth';
import {initializeFirestore,memoryLocalCache,doc,getDocFromServer,runTransaction,onSnapshot,serverTimestamp,terminate} from 'firebase/firestore';
import {betaConfig} from './config.mjs';
import {smokeBeta} from './smoke-core.mjs';
if(!process.stdin.isTTY||!process.stdout.isTTY||process.env.FIRESTORE_EMULATOR_HOST||process.env.FIREBASE_AUTH_EMULATOR_HOST||process.argv.length!==4||!['READ-ONLY','WRITE-SYNTHETIC-NOTES'].includes(process.argv[3]))throw Error('Interactive beta operator only. Usage: smoke.mjs config.json READ-ONLY or WRITE-SYNTHETIC-NOTES');
const config=betaConfig(JSON.parse(await readFile(process.argv[2],'utf8')));
const write=process.argv[3]==='WRITE-SYNTHETIC-NOTES';
let muted=false;
const output=new Writable({write(chunk,encoding,cb){if(!muted)process.stdout.write(chunk,encoding);cb();}});
const rl=createInterface({input:process.stdin,output,terminal:true});
const accounts={};
const deadline=async(p,ms=20000)=>{let t;try{return await Promise.race([p,new Promise((_,reject)=>{t=setTimeout(()=>reject(Error('Operation timed out; not verified')),ms);})]);}finally{clearTimeout(t);}};
const ref=(role,path)=>doc(accounts[role].db,'icareV4','workspace',...path);
try{
 console.log('Target:',config.firebase.projectId,config.origin);
 if(write)console.log('Creates two permanent, clearly labelled fictional test notes only.');
 if(await rl.question('Type the exact beta project ID to confirm: ')!==config.firebase.projectId)throw Error('Target not confirmed');
 for(const role of ['coach','a','b','anonymous']){
  const app=initializeApp(config.firebase,'smoke-'+role+'-'+randomUUID());
  const auth=initializeAuth(app,{persistence:inMemoryPersistence}),db=initializeFirestore(app,{localCache:memoryLocalCache()});
  accounts[role]={app,auth,db};
  if(role==='anonymous')continue;
  const email=await rl.question(role+' test email: ');
  process.stdout.write(role+' test password (hidden): ');muted=true;
  let password;
  try{password=await rl.question('');}finally{muted=false;process.stdout.write('\n');}
  try{await deadline(signInWithEmailAndPassword(auth,email,password));}finally{password=undefined;}
 }
 const io={
  async identity(role){const user=accounts[role].auth.currentUser;await deadline(reload(user));const token=await deadline(getIdTokenResult(user,true));return {uid:user.uid,emailVerified:token.claims.email_verified===true};},
  async read(role,path){const s=await deadline(getDocFromServer(ref(role,path)));return s.exists()?s.data():null;},
  async createAndObserve(sender,receiver,path,data){
   let stop,timer,seen;
   const confirmed=new Promise((resolve,reject)=>{
    timer=setTimeout(()=>reject(Error('Peer synchronization not confirmed')),20000);
    stop=onSnapshot(ref(receiver,path),{includeMetadataChanges:true},s=>{
     if(s.exists()&&!s.metadata.fromCache&&!s.metadata.hasPendingWrites){
      const row=s.data();seen=true;
      if(Object.entries(data).every(([k,v])=>row[k]===v))resolve(true);else reject(Error('Peer payload mismatch'));
     }
    },reject);
   });
   // Attach a rejection handler immediately, including if the write fails first.
   confirmed.catch(()=>{});
   try{
    await deadline(runTransaction(accounts[sender].db,async tx=>{
     const target=ref(sender,path);
     if((await tx.get(target)).exists()||seen)throw Error('Existing test record; no overwrite');
     tx.set(target,{...data,createdAt:serverTimestamp()});
    }));
    await confirmed;
   }finally{clearTimeout(timer);stop?.();}
  }
 };
 const result=await smokeBeta(config,io,{write,nonce:randomUUID()});
 for(const label of result.checks)console.log('PASS:',label);
 console.log(write?'Synthetic Firebase live smoke passed.':'Read-only Firebase smoke passed; synchronization writes not tested.');
 console.log('Browser access, Cloudflare headers, media and visual approval remain separate.');
}catch(e){console.error('BLOCKED: live smoke not verified. Check test accounts, rules and connectivity.');process.exitCode=2;}
finally{rl.close();for(const {app,auth,db} of Object.values(accounts)){try{await deadline(signOut(auth),5000);}catch{}try{await deadline(terminate(db),5000);}catch{}try{await deadline(deleteApp(app),5000);}catch{}}}

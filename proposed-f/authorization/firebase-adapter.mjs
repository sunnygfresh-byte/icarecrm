// Emulator-only integration. NEVER point this adapter at a real project.
import {initializeApp} from 'firebase/app';
import {initializeAuth,connectAuthEmulator,inMemoryPersistence,browserLocalPersistence,setPersistence,signInWithEmailAndPassword,signOut,onAuthStateChanged,sendPasswordResetEmail,sendEmailVerification,reload,getIdTokenResult} from 'firebase/auth';
import {initializeFirestore,memoryLocalCache,connectFirestoreEmulator,doc,getDocFromServer,onSnapshot} from 'firebase/firestore';
export function emulatorAdapter(){
 if(!['localhost','127.0.0.1','[::1]'].includes(location.hostname))throw Error('Emulator adapter is local-only');
 const app=initializeApp({projectId:'demo-icare-v4',apiKey:'demo-only',authDomain:'demo-icare-v4.firebaseapp.com'},'icare-client-emulator');
 const auth=initializeAuth(app,{persistence:inMemoryPersistence});connectAuthEmulator(auth,'http://127.0.0.1:9099');
 const db=initializeFirestore(app,{localCache:memoryLocalCache()});connectFirestoreEmulator(db,'127.0.0.1',8080);
 const ref=(...parts)=>doc(db,...parts),get=async r=>{const s=await getDocFromServer(r);return s.exists()?s.data():null;};
 const watch=(r,ok,err)=>onSnapshot(r,{includeMetadataChanges:true},s=>{if(s.metadata.fromCache||s.metadata.hasPendingWrites){err(Error('Server verification unavailable'));return;}ok(s.exists()?s.data():null);},err);
 const account=uid=>ref('accounts',uid),reverse=cid=>ref('clientAccountIndex',cid),perms=cid=>ref('clients',cid,'permissions','current');
 return {db,auth,currentUser:()=>auth.currentUser,observe:fn=>onAuthStateChanged(auth,fn),login:async(email,pw,remember)=>{await setPersistence(auth,remember?browserLocalPersistence:inMemoryPersistence);return signInWithEmailAndPassword(auth,email,pw);},logout:()=>signOut(auth),verify:async u=>{await reload(u);const token=await getIdTokenResult(u,true);return {uid:u.uid,emailVerified:token.claims.email_verified===true};},accountFromServer:uid=>get(account(uid)),reverseFromServer:cid=>get(reverse(cid)),permissionsFromServer:cid=>get(perms(cid)),watchAccount:(uid,ok,err)=>watch(account(uid),ok,err),watchReverse:(cid,ok,err)=>watch(reverse(cid),ok,err),watchPermissions:(cid,ok,err)=>watch(perms(cid),ok,err),reset:email=>sendPasswordResetEmail(auth,email),verifyEmail:()=>sendEmailVerification(auth.currentUser)};
}

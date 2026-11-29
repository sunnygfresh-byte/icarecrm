// Read-only compatibility check. No Firebase admin SDK, secrets, writes, chunk reads or media requests.
// Run on a trusted local machine; tokens must never be pasted into chat or committed.
const PROJECT='icare-crm';
const APP='1:810573682570:web:501c06f852f0ff91291a73';
const ID=/^[A-Za-z0-9_-]{1,128}$/;
const MAX=6*1024*1024, CHUNK=384*1024;
function fail(message){throw Error(message);}
export function validateConfig(c){
 if(!c||c.projectId!==PROJECT||c.appId!==APP||c.authDomain!==`${PROJECT}.firebaseapp.com`||c.storageBucket!==`${PROJECT}.firebasestorage.app`||c.messagingSenderId!=='810573682570'||typeof c.apiKey!=='string'||!/^AIza[\w-]{20,100}$/.test(c.apiKey))fail('Firebase configuration does not match the supplied existing project/app.');
 return true;
}
export function validateManifest(doc){
 const f=doc?.fields; if(!f)fail('Workspace manifest has no fields.');
 const revision=f.revision?.stringValue,format=f.format?.integerValue,count=f.count?.integerValue,bytes=f.byteLength?.integerValue;
 const integer=x=>typeof x==='string'&&/^\d+$/.test(x)&&Number.isSafeInteger(Number(x));
 if(typeof revision!=='string'||!revision||format!=='1'||!integer(count)||!integer(bytes)||Number(count)<1||Number(count)>16||Number(bytes)<1||Number(bytes)>MAX||Math.ceil(Number(bytes)/CHUNK)!==Number(count))fail('Existing workspace format is incompatible or damaged.');
 return {format:1,manifestCompatible:true}; // no revision, count, size or client data in report
}
async function request(fetcher,url,options){try{return await fetcher(url,{...options,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});}catch{fail('Network verification unavailable.');}}
export async function preflight({config,token,testUid,coachUid,allowCoachManifest=false},fetcher=fetch){
 validateConfig(config);
 if(!ID.test(testUid||'')||!ID.test(coachUid||'')||typeof token!=='string'||token.length>12000||!/^[-\w]+\.[-\w]+\.[-\w]+$/.test(token))fail('Invalid local test identity configuration.');
 if(testUid===coachUid&&!allowCoachManifest)fail('Real coach manifest check requires explicit local opt-in.');
 if(testUid!==coachUid&&allowCoachManifest)fail('Coach opt-in does not match test identity.');
 // Google validates the existing token. Claims are not used as proof of identity.
 const auth=await request(fetcher,'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+encodeURIComponent(config.apiKey),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:token})});
 if(!auth.ok)fail('Firebase token verification failed.');
 const users=(await auth.json()).users;
 if(!Array.isArray(users)||users.length!==1||users[0].localId!==testUid||users[0].disabled)fail('Firebase account mismatch or disabled account.');
 if(users[0].emailVerified!==true)fail('Test email is not verified.');
 // Only the configured coach manifest is addressed; no chunk reads or document enumeration.
 const url=`https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/users/${encodeURIComponent(coachUid)}/crm/current`;
 const res=await request(fetcher,url,{method:'GET',headers:{Authorization:'Bearer '+token}});
 if(testUid!==coachUid){if(res.status!==403)fail('Coach workspace isolation NOT verified: expected permission denied.');return {project:PROJECT,identityVerified:true,coachWorkspaceDenied:true,manifestRead:false};}
 if(res.status===404)return {project:PROJECT,identityVerified:true,manifestExists:false,manifestCompatible:false};
 if(!res.ok)fail('Coach manifest read failed.');
 return {project:PROJECT,identityVerified:true,manifestExists:true,...validateManifest(await res.json())};
}

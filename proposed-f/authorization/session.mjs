// Inject Firebase adapter. No credentials, browser storage, network calls or live config in this module.
// Consumer must render protected data only through this controller and remove it on clear.
export function createSession({adapter,clear,onReady,onError=()=>{}}){
 let epoch=0,stopAuth=()=>{},stopAccount=()=>{},stopReverse=()=>{},stopPermissions=()=>{},state=null,closed=false;
 const reset=()=>{epoch++;stopAccount();stopReverse();stopPermissions();stopAccount=stopReverse=stopPermissions=()=>{};state=null;clear();};
 const reject=()=>{reset();onError('Access unavailable. Sign in again or contact your coach.');};
 const current=(e,u)=>!closed&&epoch===e&&adapter.currentUser()?.uid===u.uid;
 async function authenticate(user){reset();const e=epoch;if(!user||closed)return;
  try{const identity=await adapter.verify(user);if(!current(e,user))return;if(!identity.emailVerified)throw Error('verify');
   const account=await adapter.accountFromServer(user.uid);if(!current(e,user))return;
   if(account?.uid!==user.uid||account.status!=='active'||!account.clientId)throw Error('inactive');
   const reverse=await adapter.reverseFromServer(account.clientId);if(!current(e,user))return;
   if(reverse?.uid!==user.uid||reverse.clientId!==account.clientId)throw Error('association');
   const permissions=await adapter.permissionsFromServer(account.clientId);if(!current(e,user))return;
   const valid=await import('./policy.mjs');if(!current(e,user))return;if(!valid.validPermissions(permissions))throw Error('permissions');
   // A permissions change clears the previous protected view and re-verifies online.
   const changed=(value,expected)=>JSON.stringify(value)!==JSON.stringify(expected);
   const watch=(subscribe,expected)=>subscribe(value=>{if(current(e,user)&&changed(value,expected))void authenticate(user);},()=>{if(current(e,user))reject();});
   stopAccount=watch((ok,err)=>adapter.watchAccount(user.uid,ok,err),account);
   stopReverse=watch((ok,err)=>adapter.watchReverse(account.clientId,ok,err),reverse);
   stopPermissions=watch((ok,err)=>adapter.watchPermissions(account.clientId,ok,err),permissions);
   if(!current(e,user))return;
   state=Object.freeze({role:'client',identity:Object.freeze({...identity}),clientId:account.clientId,permissions:Object.freeze({...permissions})});onReady(state);
  }catch{if(current(e,user))reject();}
 }
 return {start(){if(closed)throw Error('Closed');stopAuth();stopAuth=adapter.observe(u=>void authenticate(u));},async login(email,password,remember=false){reset();await adapter.login(email,password,remember);},async logout(){reset();await adapter.logout();},dispose(){closed=true;reset();stopAuth();},get session(){return state;}};
}

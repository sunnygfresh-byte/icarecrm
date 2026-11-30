// Synthetic, read-only browser review. No live endpoint or persistence.
import {emulatorAdapter} from '../../authorization/firebase-adapter.mjs';
import {validPermissions} from '../../authorization/policy.mjs';
import {doc,getDocFromServer,onSnapshot} from 'firebase/firestore';
if(location.origin!=='http://127.0.0.1:4176')throw Error('Loopback only');
const adapter=emulatorAdapter(),{db}=adapter,$=id=>document.getElementById(id);
const frame=$('approved'),login=$('login');
let epoch=0,scope=null,stops=[],ready=false;
function clear(){
 epoch++;scope=null;ready=false;stops.splice(0).forEach(stop=>stop());
 frame.hidden=true;frame.removeAttribute('src');$('logout').hidden=true;login.hidden=false;
}
function send(){
 if(scope&&ready)frame.contentWindow?.postMessage({type:'icare-profile-snapshot',scope},location.origin);
}
window.addEventListener('message',e=>{if(scope&&e.origin===location.origin&&e.source===frame.contentWindow&&e.data?.type==='icare-profile-shell-ready'){ready=true;send();}});
const status=s=>$('status').textContent=s;
const normalize=o=>JSON.stringify(o,(k,v)=>typeof v?.toMillis==='function'?v.toMillis():v);
async function open(user){
 clear();const g=epoch;if(!user){status('Signed out');return;}
 status('Verifying synthetic account…');
 try{
  const identity=await adapter.verify(user);
  if(g!==epoch)return;
  const match=/^demo-client-([ab])$/.exec(identity.uid);
  if(!identity.emailVerified||!match||user.email!=='client-'+match[1]+'@example.test')throw Error('Invalid identity');
  const cid='demo-'+match[1];
  const refs=[doc(db,'accounts',identity.uid),doc(db,'clientAccountIndex',cid),doc(db,'clients',cid,'permissions','current'),doc(db,'clients',cid,'profile','current')];
  const snapshots=await Promise.all(refs.map(getDocFromServer));if(g!==epoch)return;
  if(!snapshots.every(s=>s.exists()&&!s.metadata.fromCache&&!s.metadata.hasPendingWrites))throw Error('Missing server data');
  const [a,i,p,profile]=snapshots.map(s=>s.data());
  if(a.uid!==identity.uid||a.clientId!==cid||a.status!=='active'||i.uid!==identity.uid||i.clientId!==cid||!validPermissions(p)||p.viewProfile!==true||profile.clientId!==cid||typeof profile.displayName!=='string'||!profile.displayName.length||profile.displayName.length>120)throw Error('Access denied');
  // Only the exact native fields are delivered to the design; no account
  // roster, permissions, other modules, record bytes or auth tokens.
  scope=Object.freeze({clientId:cid,displayName:profile.displayName,email:user.email});
  for(let n=0;n<refs.length;n++){
   let confirmed=false;const expected=normalize(snapshots[n].data());
   const stop=onSnapshot(refs[n],{includeMetadataChanges:true},s=>{
    if(g!==epoch)return;
    if(s.metadata.fromCache||s.metadata.hasPendingWrites){if(confirmed){clear();status('Server confirmation lost. Sign in again.');}return;}
    confirmed=true;
    if(!s.exists()||normalize(s.data())!==expected){clear();status('Access or profile changed. Sign in again.');}
   },()=>{if(g===epoch){clear();status('Access unavailable. Sign in again.');}});
   if(g===epoch)stops.push(stop);else stop();
  }
  if(g!==epoch)return;
  login.hidden=true;$('logout').hidden=false;frame.hidden=false;frame.src='/approved-client.html';status('Verified read-only profile');
 }catch{if(g===epoch){clear();status('Profile access denied');await adapter.logout().catch(()=>{});}}
}
adapter.observe(user=>void open(user));
login.onsubmit=async e=>{e.preventDefault();clear();const f=new FormData(login);try{await adapter.login(f.get('email'),f.get('password'),false);}catch{status('Sign-in failed');}finally{login.elements.password.value='';}};
$('logout').onclick=()=>{clear();status('Signed out');void adapter.logout();};
window.addEventListener('pagehide',()=>{clear();void adapter.logout();});

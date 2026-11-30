// Local synthetic accounts only; no production configuration, credentials or writes.
import {syncAdapter} from '../../sync/firebase-sync.mjs';
import {createSyncController} from '../../sync/controller.mjs';
if(location.origin!=='http://127.0.0.1:4176')throw Error('Loopback only');
const $=id=>document.getElementById(id),frame=$('approved');
const adapter=syncAdapter();
const watch=adapter.watchRows.bind(adapter);
// Only subscribe to the profile module. Other channels are explicitly unavailable.
adapter.watchRows=(cid,kind,ok,err)=>kind==='profile'?watch(cid,kind,ok,err):()=>{};
adapter.write=async()=>{throw Error('Read-only')};
let own=null;
function clear(){
 own=null;frame.style.visibility='hidden';frame.removeAttribute('src');
 $('signout').hidden=true;$('login').hidden=false;
}
function render(session,rows,target){
 const p=rows.profile?.[0];
 const expected={'demo-client-a':'demo-a','demo-client-b':'demo-b'};
 if(session?.role!=='client'||session.permissions?.viewProfile!==true||target!==session.clientId||expected[session.identity.uid]!==target||!p||p.clientId!==target||typeof p.displayName!=='string'||typeof p.program!=='string'||typeof p.startDate!=='string'){clear();return;}
 const next={clientId:target,displayName:p.displayName,program:p.program,startDate:p.startDate};
 if(JSON.stringify(own)===JSON.stringify(next))return;
 own=Object.freeze(next);$('login').hidden=true;$('signout').hidden=false;
 frame.style.visibility='hidden';frame.src='/approved-client.html';
}
window.__icareOwnProfile=()=>own?structuredClone(own):null;
window.__icareProfileLoading=source=>{if(source===frame.contentWindow)frame.style.visibility='hidden';};
window.__icareProfileReady=(source,cid)=>{
 if(!own||cid!==own.clientId)return;
 try{
  const outer=frame.contentWindow.document.querySelector('#stage iframe');
  const inner=outer?.contentDocument?.querySelector('#mod');
  if(inner?.contentWindow!==source||source.document.body.dataset.icareProfile!==cid)return;
  frame.style.visibility='visible';
 }catch{}
};
const status=s=>{$('status').textContent=s};
const c=createSyncController({adapter,render,status});
c.start();
$('login').onsubmit=async e=>{
 e.preventDefault();const f=e.currentTarget;
 try{await c.login(f.elements.email.value,f.elements.password.value,false);}
 catch{status('Sign-in failed');}
 finally{f.elements.password.value='';}
};
$('signout').onclick=async()=>{clear();await c.logout();};
window.addEventListener('pagehide',()=>{clear();c.dispose();});

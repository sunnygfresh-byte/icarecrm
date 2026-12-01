// Separate loopback-only authenticated coach integration. No deployed imports.
import {initializeApp} from 'firebase/app';
import {initializeAuth,inMemoryPersistence,connectAuthEmulator,signInWithEmailAndPassword,signOut,onAuthStateChanged,reload,getIdTokenResult} from 'firebase/auth';
import {initializeFirestore,memoryLocalCache,connectFirestoreEmulator} from 'firebase/firestore';
import {createSyntheticWorkspaceAdapter} from '../synthetic-workspace-adapter.mjs';
if(location.origin!=='http://127.0.0.1:4175')throw Error('Loopback only');
const app=initializeApp({projectId:'demo-icare-v4',apiKey:'demo-only',authDomain:'demo-icare-v4.firebaseapp.com'});
const auth=initializeAuth(app,{persistence:inMemoryPersistence});connectAuthEmulator(auth,'http://127.0.0.1:9099');
const db=initializeFirestore(app,{localCache:memoryLocalCache()});connectFirestoreEmulator(db,'127.0.0.1',8080);
const adapter=createSyntheticWorkspaceAdapter(db),$=id=>document.getElementById(id);
let generation=0,confirmed=null,dirty=false,busy=false,stop=()=>{},coach=false,loadEpoch=0;
const approved=$('approvedFrame');let approvedReady=false;
function publishApproved(){if(!coach||!confirmed||!approvedReady||!approved.contentWindow)return;const s=confirmed.state;if(JSON.stringify(s.clients.map(c=>[c.id,c.name]))!==JSON.stringify([['a','Synthetic A'],['b','Synthetic B']])){closeApproved();return;}approved.contentWindow.postMessage({type:'icare-synthetic-snapshot',state:s,revision:confirmed.revision},location.origin);}
function closeApproved(){approvedReady=false;approved.hidden=true;approved.removeAttribute('src');}
window.addEventListener('message',e=>{if(!coach||e.source!==approved.contentWindow||e.origin!==location.origin||e.data?.type!=='icare-synthetic-ready')return;approvedReady=true;publishApproved();});
$('openApproved').onclick=()=>{if(!coach||!confirmed)return;approved.hidden=false;approved.src='/approved-coach.html';};
const status=s=>{$('status').textContent=s;};
// Loopback synthetic-only bridge. The source must be the current approved shell,
// and the existing transaction adapter independently enforces owner and revision.
window.__icareNativeSubmit=async(source,command,args,revision)=>{
 if(location.origin!=='http://127.0.0.1:4175'||source!==approved.contentWindow||!approvedReady||!coach||busy||dirty||!confirmed||!['edit','create','attach'].includes(command)||!['a','b'].includes(args?.clientId))return 'denied';
 if(command==='attach'){if(!['notes','forms'].includes(args.parentModule))return 'denied';}else if(!['clients','notes','events','progress','forms'].includes(args.module))return 'denied';
 if(args.module==='clients'&&(command!=='edit'||args.recordId!==args.clientId||!args.patch||!Object.keys(args.patch).length||Object.keys(args.patch).some(k=>!['email','phone'].includes(k))))return 'denied';
 const g=generation;busy=true;loadEpoch++;
 try{await adapter.submit(command,structuredClone(args),revision);if(g!==generation)return 'denied';await refresh(g,true);if(g!==generation)return 'denied';status('Saved and confirmed');return 'saved';}
 catch(e){if(g===generation)status(e?.code==='crm/conflict'?'Conflict: newer records preserved. Close the native editor and reopen it.':'Save not confirmed. Check the record or connection.');return e?.code==='crm/conflict'?'conflict':'failed';}
 finally{if(g===generation)busy=false;}
};
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const allowed={clients:['name','email','phone','program','goal'],notes:['title','body','category','date'],events:['title','date','time','type','status','details'],progress:['weight','weightUnit','review','nextSteps'],forms:['title','status','summary']};
const options={type:['Consultation','Check-in','Training','Review','Follow-up','Other'],status:['Scheduled','Complete','Cancelled'],weightUnit:['kg','lb']};
function clear(){closeApproved();generation++;loadEpoch++;stop();stop=()=>{};coach=false;confirmed=null;dirty=false;busy=false;$('view').replaceChildren();$('client').replaceChildren();$('workspace').hidden=true;$('logout').hidden=true;$('login').hidden=false;}
async function refresh(g=generation,force=false){
 const seq=++loadEpoch;
 const data=await adapter.pull();
 if(g!==generation||seq!==loadEpoch||!coach)return;
 if(dirty&&!force){if(data.revision!==confirmed?.revision)status('New saved revision available. Refresh to discard your draft or save to check for a conflict.');return;}
 const previous=$('client').value;
 confirmed=data;dirty=false;
 $('client').replaceChildren(...data.state.clients.map(c=>{const o=el('option',c.name);o.value=c.id;return o;}));
 if(data.state.clients.some(c=>c.id===previous))$('client').value=previous;
 render();publishApproved();status('Saved records confirmed');
}
function formFor(module,row,create=false){
 const form=el('form');form.className='panel contact-card';form.dataset.record=row?.id||'new';form.append(el('h3',create?'Add '+(module==='notes'?'note':'appointment'):row?.title||'Contact information'));
 const revision=confirmed.revision,cid=$('client').value;
 const fields=allowed[module];
 for(const key of fields){
  const label=el('label',key),values=key==='status'&&module==='forms'?['Pending','Received','Reviewed']:options[key];
  const input=values?el('select'):['body','details','goal','review','summary','nextSteps'].includes(key)?el('textarea'):el('input');
  input.name=key;
  if(values)for(const v of values){const o=el('option',v);o.value=v;input.append(o);}
  else if(key==='date'||key==='time')input.type=key;
  else if(key==='weight'){input.type='number';input.step='any';input.min='0';input.max='1500';}
  if(row&&row[key]!=null)input.value=String(row[key]);else if(key==='date')input.value='2026-01-01';
  if(key==='title'||key==='name'||key==='date')input.required=true;
  label.append(input);form.append(label);
 }
 const save=el('button',create?'Create record':'Save changes');save.className='primary';form.append(save);
 form.addEventListener('input',()=>{dirty=true;});
 form.addEventListener('submit',e=>{e.preventDefault();const patch=Object.fromEntries(new FormData(form));if(module==='progress')patch.weight=patch.weight===''?null:Number(patch.weight);void submit(create?'create':'edit',{clientId:cid,module,...(!create?{recordId:row.id}:{}),patch},revision);});
 return form;
}
function render(){
 if(!coach||!confirmed)return;
 const cid=$('client').value,module=$('module').value,s=confirmed.state,root=$('view');
 const client=s.clients.find(c=>c.id===cid);root.replaceChildren();if(!client)return;
 root.append(el('h2',client.name));
 const grid=el('div');grid.className='contact-grid';root.append(grid);
 if(module==='resources'){
  for(const r of s.resources.filter(r=>r.clientId===cid)){const card=el('article');card.className='panel contact-card';card.append(el('h3',r.title),el('p',r.filename+' · '+r.mime));grid.append(card);}
  for(const parent of [...s.notes.filter(r=>r.clientId===cid).map(r=>({...r,module:'notes'})),...s.forms.filter(r=>r.clientId===cid).map(r=>({...r,module:'forms'}))]){
   const form=el('form');form.className='panel contact-card';form.dataset.parent=parent.id;form.append(el('h3','Attach to '+parent.title));const input=el('input');input.type='file';input.name='attachment';input.accept='.pdf,.jpg,.jpeg,.png,.webp';input.required=true;form.append(input);const button=el('button','Save attachment');button.className='primary';form.append(button);const revision=confirmed.revision;
   input.onchange=()=>{dirty=true;};
   form.onsubmit=async e=>{e.preventDefault();const f=input.files[0],g=generation;if(!f||f.size>2*1024*1024){status('Choose a file under 2 MiB.');return;}const bytes=new Uint8Array(await f.arrayBuffer());if(g!==generation)return;void submit('attach',{clientId:cid,parentModule:parent.module,parentId:parent.id,filename:f.name,mime:f.type,bytes},revision);};grid.append(form);
  }
 }else if(module==='clients')grid.append(formFor(module,client));
 else{for(const row of s[module].filter(r=>r.clientId===cid))grid.append(formFor(module,row));if(['notes','events'].includes(module))grid.append(formFor(module,null,true));}
}
async function submit(command,args,revision){
 if(!coach||busy||!confirmed)return;
 const g=generation;busy=true;loadEpoch++;$('view').querySelectorAll('button').forEach(b=>b.disabled=true);
 try{await adapter.submit(command,args,revision);if(g!==generation)return;dirty=false;await refresh(g,true);if(g===generation)status('Saved and confirmed');}
 catch(e){if(g===generation)status(e?.code==='crm/conflict'?'Conflict: newer records preserved. Refresh before retrying.':'Save not confirmed. Check permission, file type, consent or connection.');}
 finally{if(g===generation){busy=false;$('view').querySelectorAll('button').forEach(b=>b.disabled=false);}}
}
onAuthStateChanged(auth,async user=>{
 clear();if(!user)return;
 const g=generation;
 try{await reload(user);const token=await getIdTokenResult(user,true);if(g!==generation)return;if(user.uid!=='synthetic-coach'||token.claims.email_verified!==true)throw Error('Denied');coach=true;$('login').hidden=true;$('workspace').hidden=false;$('logout').hidden=false;await refresh(g,true);if(g!==generation)return;stop=adapter.watch(rev=>{if(g===generation&&!busy&&rev!==confirmed?.revision)void refresh(g).catch(()=>{if(g===generation){clear();status('Connection unavailable. Sign in again.');}});},()=>{if(g===generation){clear();status('Access unavailable. Sign in again.');}});}
 catch{if(g===generation){clear();status('Coach access denied');await signOut(auth);}}
});
$('login').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget,d=new FormData(f);try{await signInWithEmailAndPassword(auth,d.get('email'),d.get('password'));}catch{status('Sign-in failed');}finally{f.elements.password.value='';}};
$('logout').onclick=()=>{clear();void signOut(auth);status('Signed out');};
$('refresh').onclick=()=>{if(!busy)void refresh(generation,true).catch(()=>{clear();status('Connection unavailable');});};
for(const id of ['client','module'])$(id).onchange=()=>{dirty=false;render();};
$('themeToggle').onclick=()=>{const mode=document.documentElement.dataset.mode==='light'?'dark':'light';document.documentElement.dataset.mode=mode;$('theme').href='/'+mode+'.css';$('themeToggle').textContent=mode==='light'?'Dark mode':'Light mode';};
window.addEventListener('pagehide',()=>{clear();void signOut(auth);});

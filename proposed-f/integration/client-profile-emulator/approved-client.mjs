// Loopback-only derivative. The approved original is never edited.
import {createHash} from 'node:crypto';
const HASH='cd9775fbd93d79510d5b2492b51023382299ac378862814f1351a774c740efef';
function exact(s,from,to){
 if(s.split(from).length!==2)throw Error('Locked template anchor changed: '+from.slice(0,80));
 return s.replace(from,()=>to);
}
function jsonScript(html,id,fn){
 const re=new RegExp('(<script id="'+id+'" type="application/json">)([\\s\\S]*?)(</script>)');
 const match=html.match(re);if(!match)throw Error('Missing approved '+id);
 return exact(html,match[0],match[1]+JSON.stringify(fn(JSON.parse(match[2]))).replace(/</g,'\\u003c').replace(/>/g,'\\u003e')+match[3]);
}
function insert(s,code){return exact(s,'</body>','<script>'+code+'</script></body>');}
const nativeGuard=`(()=>{
 const scope=parent.parent.__icareProfile;
 if(parent.parent.location.origin!=='http://127.0.0.1:4176'||!scope)throw Error('No authenticated synthetic scope');
 document.addEventListener('click',e=>{e.preventDefault();e.stopImmediatePropagation();},true);
 document.addEventListener('submit',e=>{e.preventDefault();e.stopImmediatePropagation();},true);
 document.body.dataset.icareProfile=scope.clientId;
 parent.parent.postMessage({type:'icare-native-profile-ready',clientId:scope.clientId},parent.parent.location.origin);
})();`;
function nativeProfile(s){
 s=exact(s,"contact:{name:'Alex Morgan',email:'alex@example.test'}","contact:{name:parent.parent.__icareProfile.displayName,email:parent.parent.__icareProfile.email}");
 s=exact(s,"role='client',page='home'","role='client',page='profile'");
 s=exact(s,"Manage your sample contact information.","Verified account · read-only integration review.");
 s=exact(s,'name="name" required value="','name="name" readonly value="');
 s=exact(s,'name="email" type="email" required value="','name="email" type="email" readonly value="');
 s=exact(s,'<button class="btn">Save demo profile</button>','<button class="btn" type="button" disabled>Save profile</button>');
 s=exact(s,'Your production login, email and account are not connected to this preview.','Synthetic account only. Editing is not enabled in this review.');
 s=exact(s,"const bus=parent.parent.r12Local;if(!bus)return;","const bus=null;if(!bus)return;");
 return insert(s,nativeGuard);
}
const shellGuard=`(()=>{
 if(location.origin!=='http://127.0.0.1:4176'||window===parent)throw Error('Loopback profile review only');
 const stage=$('stage'),nativeDraw=draw;
 const scopeValid=s=>s&&['demo-a','demo-b'].includes(s.clientId)&&s.email===('client-'+s.clientId.slice(-1)+'@example.test')&&typeof s.displayName==='string'&&s.displayName.length>0&&s.displayName.length<=120;
 stage.style.visibility='hidden';
 $('role').value='client';routes();$('route').value='clients';$('view').value='single';
 if(innerWidth<650)$('device').value='390,844';
 for(const id of ['role','route','view','reset'])$(id).disabled=true;
 draw=function(){stage.style.visibility='hidden';if(!scopeValid(window.__icareProfile))return;$('role').value='client';$('route').value='clients';$('view').value='single';nativeDraw();};
 window.addEventListener('message',e=>{
  if(e.origin!==location.origin)return;
  if(e.source===parent&&e.data?.type==='icare-profile-snapshot'&&scopeValid(e.data.scope)){
   window.__icareProfile=Object.freeze({...e.data.scope});draw();return;
  }
  const outer=stage.querySelector('iframe');
  const inner=outer?.contentDocument?.querySelector('#mod');
  if(e.source===inner?.contentWindow&&e.data?.type==='icare-native-profile-ready'&&e.data.clientId===window.__icareProfile?.clientId){
   stage.style.visibility='visible';fit();document.body.dataset.icareReady=e.data.clientId;
  }
 });
 parent.postMessage({type:'icare-profile-shell-ready'},location.origin);
})();`;
export function approvedClientProfile(bytes){
 if(createHash('sha256').update(bytes).digest('hex')!==HASH)throw Error('Approved design checksum mismatch');
 let html=bytes.toString('utf8');
 html=jsonScript(html,'legacy',legacy=>({...legacy,clientJourney:nativeProfile(legacy.clientJourney),clientMonthJourney:nativeProfile(legacy.clientMonthJourney)}));
 html=jsonScript(html,'app',app=>insert(exact(app,'function route(id){',"function route(id){id='clients';"),"document.addEventListener('click',e=>{e.preventDefault();e.stopImmediatePropagation();},true);document.addEventListener('submit',e=>{e.preventDefault();e.stopImmediatePropagation();},true);"));
 return exact(html,"if(innerWidth<650){$('device').value='390,844';$('view').value='single'}draw();",shellGuard);
}

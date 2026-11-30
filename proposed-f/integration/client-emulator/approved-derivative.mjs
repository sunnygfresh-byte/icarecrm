// Read-only synthetic profile derivative. The approved master bytes are never rewritten here.
import {createHash} from 'node:crypto';
const HASH='cd9775fbd93d79510d5b2492b51023382299ac378862814f1351a774c740efef';
const moduleCode=`(()=>{
 if(window===parent || parent.parent.location.origin!=='http://127.0.0.1:4176')return;
 const host=parent.parent.parent;
 const read=()=>host.__icareOwnProfile?.();
 const nativeRender=render;
 pages.profile=()=>{
  const p=read();
  if(!p)return heading('Your profile','Profile unavailable');
  const field=(label,value)=>'<label class="field">'+label+'<input readonly value="'+esc(value)+'"></label>';
  return heading('Your profile','Your verified account information · isolated test')+
   card('Contact details','<div class="formgrid">'+field('Full name',p.displayName)+field('Program',p.program)+field('Start date',p.startDate)+'</div><div class="notice">Read-only synthetic profile. No changes are saved.</div>');
 };
 render=function(...args){
  const p=read();
  role='client';page='profile';
  if(!p){main.replaceChildren();return;}
  data.contact={name:p.displayName,email:''};
  nativeRender(...args);
  document.body.dataset.icareProfile=p.clientId;
  host.__icareProfileReady?.(window,p.clientId);
 };
 document.addEventListener('submit',e=>{e.preventDefault();e.stopImmediatePropagation()},true);
 document.addEventListener('click',e=>{if(e.target.closest('button,a,[data-action],[data-page]')){e.preventDefault();e.stopImmediatePropagation()}},true);
 render();
})();`;
const appCode=`(()=>{
 if(window===parent || parent.location.origin!=='http://127.0.0.1:4176')return;
 const nativeRoute=route;
 route=function(id){if(id==='clients')return nativeRoute('clients')};
 home=function(){return route('clients')};
 document.addEventListener('click',e=>{
  const el=e.target.closest('[data-route]');
  if(el&&el.dataset.route!=='clients'){e.preventDefault();e.stopImmediatePropagation()}
 },true);
})();`;
const shellCode=`(()=>{
 if(location.origin!=='http://127.0.0.1:4176')return;
 for(const id of ['role','view','route','reset']){const e=document.getElementById(id);if(e)e.disabled=true;}
 document.addEventListener('change',e=>{if(['mode','device'].includes(e.target.id))parent.__icareProfileLoading?.(window)},true);
})();`;
function append(html,code){const marker='</body>';if(html.split(marker).length!==2)throw Error('Unexpected template body');return html.replace(marker,'<script>'+code+'</script>'+marker);}
function replaceJson(html,id,fn){
 const re=new RegExp('(<script id="'+id+'" type="application/json">)([\\s\\S]*?)(</script>)');
 if(!re.test(html))throw Error('Missing locked component: '+id);
 return html.replace(re,(_,start,body,end)=>start+JSON.stringify(fn(JSON.parse(body))).replace(/</g,'\\u003c').replace(/>/g,'\\u003e')+end);
}
export function createApprovedClientDerivative(bytes){
 if(createHash('sha256').update(bytes).digest('hex')!==HASH)throw Error('Locked design checksum mismatch');
 let html=bytes.toString('utf8');
 html=replaceJson(html,'legacy',value=>{
  for(const key of ['clientJourney','clientMonthJourney']){
   if(typeof value[key]!=='string')throw Error('Missing native profile layout');
   value[key]=append(value[key],moduleCode);
  }
  return value;
 });
 html=replaceJson(html,'app',value=>append(value,appCode));
 const marker="routes();$('route').value='home';";
 if(html.split(marker).length!==2)throw Error('Unexpected locked route selector');
 html=html.replace(marker,"$('role').value='client';$('view').value='single';routes();$('route').value='clients';");
 return append(html,shellCode);
}

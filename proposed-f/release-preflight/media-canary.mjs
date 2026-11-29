// Explicit coach-authorized synthetic media canary. Never accepts a record or asset ID.
import {cloudConfig} from '../../lib/config.mjs';
import {signedDelivery} from '../../lib/pages-cloudinary.mjs';
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGPYUlEMAAODAaD1kGCZAAAAAElFTkSuQmCC';
const enc=new TextEncoder();
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
export async function mediaCanary(env,fetcher=fetch){
 const cfg=cloudConfig(env);const result={configured:cfg.configured,uploaded:false,anonymousDenied:false,retrieved:false,removed:false,cleanupUncertain:false};
 if(!cfg.configured)return result;
 const id='icare-v4-release-canary-'+crypto.randomUUID();
 const bytes=Uint8Array.from(atob(png),c=>c.charCodeAt(0));
 const digest=async b=>hex(await crypto.subtle.digest('SHA-256',b));
 const call=async(action,params,file)=>{
  const fields={...params,timestamp:String(Math.floor(Date.now()/1000))};
  const signature=hex(await crypto.subtle.digest('SHA-1',enc.encode(Object.keys(fields).sort().map(k=>k+'='+fields[k]).join('&')+cfg.secret)));
  const form=new FormData();for(const [k,v] of Object.entries({...fields,signature,api_key:cfg.key}))form.append(k,v);
  if(file)form.append('file',file,'synthetic-canary.png');
  const r=await fetcher('https://api.cloudinary.com/v1_1/'+cfg.cloud+'/image/'+action,{method:'POST',body:form,redirect:'manual',signal:AbortSignal.timeout(20000)});
  if(!r.ok)throw Error('Canary operation rejected');return r.json();
 };
 let attempted=false,owned=false;
 try{
  attempted=true;const up=await call('upload',{public_id:id,type:'authenticated',overwrite:'false'},new Blob([bytes],{type:'image/png'}));
  if(up.public_id!==id||up.type!=='authenticated'||up.existing===true)throw Error('Canary asset not confirmed');
  owned=true;result.uploaded=true;
  const anon=await fetcher('https://res.cloudinary.com/'+cfg.cloud+'/image/authenticated/'+id,{redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(15000)});
  result.anonymousDenied=[401,403,404].includes(anon.status);await anon.body?.cancel().catch(()=>{});
  const r=await fetcher(await signedDelivery(cfg.cloud,cfg.secret,id),{redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(15000)});
  if(!r.ok||!(r.headers.get('Content-Type')||'').startsWith('image/png'))throw Error('Unexpected canary delivery');
  const reader=r.body?.getReader();if(!reader)throw Error('Missing canary bytes');let parts=[],n=0;
  try{while(true){const {value,done}=await reader.read();if(done)break;n+=value.byteLength;if(n>65536){await reader.cancel();throw Error('Unexpected media size');}parts.push(value);}}finally{reader.releaseLock();}
  const actual=await new Blob(parts).arrayBuffer();
  result.retrieved=await digest(actual)===await digest(bytes);
 }catch{}finally{
  if(owned){try{const del=await call('destroy',{public_id:id,type:'authenticated',invalidate:'true'});result.removed=['ok','not found'].includes(del.result);}catch{}}
  result.cleanupUncertain=attempted&&!result.removed;
  if(result.cleanupUncertain)result.canaryId=id;
 }
 return result;
}

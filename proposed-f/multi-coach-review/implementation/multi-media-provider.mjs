const HEX = /^[a-f0-9]{64}$/;
const ID = /^[A-Za-z0-9_-]{1,100}$/;
const kinds = new Set(['avatar','attachment','client-photo','client-document']);
const mime = {avatar:'image/png',progress:'image/webp',attachment:'application/pdf','client-photo':'image/png','client-document':'application/pdf'};
const limit = {avatar:2<<20,progress:4<<20,attachment:5<<20,'client-photo':4<<20,'client-document':5<<20};
const privateHeaders={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const reply=status=>new Response(null,{status,headers:privateHeaders});

async function sha256(bytes){
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
}
async function signature(params,secret){
  const canonical=Object.keys(params).sort().map(k=>k+'='+params[k]).join('&');
  return sha256(new TextEncoder().encode(canonical+secret));
}
async function readFile(request,kind){
  if(request.headers.get('Content-Type')!==mime[kind])return reply(415);
  const stream=request.body?.getReader();
  if(!stream)return reply(400);
  const parts=[];
  let size=0;
  try{
    while(true){
      const {value,done}=await stream.read();
      if(done)break;
      size+=value.length;
      if(size>limit[kind]){await stream.cancel();return reply(413);}
      parts.push(value);
    }
  }finally{stream.releaseLock();}
  const file=new Blob(parts,{type:mime[kind]});
  const magic=String.fromCharCode(...new Uint8Array(await file.slice(0,12).arrayBuffer()));
  const valid=(kind==='attachment'||kind==='client-document')?magic.startsWith('%PDF-'):magic.startsWith(String.fromCharCode(137,80,78,71,13,10,26,10));
  return valid?file:reply(415);
}
export async function serveMultiMedia(request,env,fetcher,owner,clientId,kind,digest){
  if(!ID.test(owner)||!ID.test(clientId)||!kinds.has(kind)||!HEX.test(digest))return reply(404);
  if(!['GET','POST'].includes(request.method))return reply(405);
  const writing=request.method==='POST';
  const cloud=env.CLOUDINARY_CLOUD_NAME?.trim(), key=env.CLOUDINARY_API_KEY?.trim(), secret=env.CLOUDINARY_API_SECRET?.trim();
  if(!/^[a-z0-9_-]+$/i.test(cloud||'')||!key||!secret)return reply(503);
  const resource=(kind==='attachment'||kind==='client-document')?'raw':'image', ext=resource==='raw'?'pdf':'png';
  const id=['icare-beta-v4-multi',owner,clientId,kind,digest].join('/')+(resource==='raw'?'.pdf':'');
  const base='https://api.cloudinary.com/v1_1/'+cloud+'/'+resource;
  if(writing){
    const file=await readFile(request,kind);
    if(file instanceof Response)return file;
    if(await sha256(await file.arrayBuffer())!==digest)return reply(400);
    const params={asset_folder:'icare-beta-v4-multi',overwrite:'false',public_id:id,type:'authenticated',timestamp:String(Math.floor(Date.now()/1000))};
    if(resource==='image')params.format=ext;
    const form=new FormData();
    for(const [k,v] of Object.entries(params))form.set(k,v);
    form.set('signature',await signature(params,secret));form.set('api_key',key);form.set('file',file,'file.'+ext);
    const result=await fetcher(base+'/upload',{method:'POST',body:form,redirect:'manual',signal:AbortSignal.timeout(30000)});
    if(!result.ok){
      const error=await result.json().catch(()=>null);
      const msg=String(error?.error?.message||'').toLowerCase();
      let type=msg.includes('signature')?'signature':/api.?key/.test(msg)?'api-key':/invalid image|invalid file|unsupported format/.test(msg)?'media-format':/disabled|not allowed|not supported|blocked/.test(msg)?'provider-policy':'rejected';
      if(result.status===401){
        const ping=await fetcher('https://api.cloudinary.com/v1_1/'+cloud+'/ping',{headers:{Authorization:'Basic '+btoa(key+':'+secret)},redirect:'manual',signal:AbortSignal.timeout(10000)});
        if(ping.status===200)type='credentials-valid';
        if(ping.status===401 || ping.status===403)type='credentials-rejected';
      }
      return new Response(null,{status:502,headers:{...privateHeaders,'X-Beta-Media-Stage':'cloudinary-'+result.status+'-'+type}});
    }
    const saved=await result.json();
    return reply(saved.public_id===id&&saved.type==='authenticated'&&saved.resource_type===resource?204:502);
  }
  const now=Math.floor(Date.now()/1000);
  const params={timestamp:String(now),expires_at:String(now+60),type:'authenticated',public_id:id,format:ext};
  const query=new URLSearchParams({...params,api_key:key,signature:await signature(params,secret)});
  const result=await fetcher(base+'/download?'+query,{redirect:'manual',signal:AbortSignal.timeout(15000)});
  if(!result.ok)return reply(result.status===404?404:502);
  const contentType=result.headers.get('Content-Type')?.split(';')[0];
  if(contentType!==mime[kind] && !(resource==='raw'&&contentType==='application/octet-stream'))return reply(502);
  // The digest is the private asset identity. Never deliver different bytes,
  // even if a provider returns a successful status and plausible MIME type.
  const declared=result.headers.get('Content-Length');
  if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>limit[kind])){await result.body?.cancel();return reply(502);}
  const reader=result.body?.getReader();if(!reader)return reply(502);
  const parts=[];let total=0;
  try{
    for(;;){const {value,done}=await reader.read();if(done)break;total+=value.byteLength;
      if(total>limit[kind]){await reader.cancel();return reply(502);}parts.push(value);}
  }catch{return reply(502);}finally{reader.releaseLock();}
  if(!total||(declared!==null&&Number(declared)!==total))return reply(502);
  const bytes=new Uint8Array(total);let offset=0;
  for(const part of parts){bytes.set(part,offset);offset+=part.byteLength;}
  if(await sha256(bytes)!==digest)return reply(502);
  return new Response(bytes,{headers:{...privateHeaders,'Content-Type':mime[kind],...(resource==='raw'?{'Content-Disposition':'attachment; filename="attachment.pdf"'}:{})}});
}


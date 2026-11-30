// Read-only, explicit downloads from the selected coach's committed workspace.
// Never return source identifiers or cloud delivery URLs to the browser.
import {checkAsset} from '../../lib/cloud-consent.mjs';
import {assetId,handleCloudinary} from '../../lib/pages-cloudinary.mjs';
const imageTypes=new Set(['image/jpeg','image/png','image/webp','image/gif','image/bmp','image/avif']);
const fileTypes=new Set([...imageTypes,'application/pdf','text/plain','text/csv','application/msword','application/vnd.ms-excel','application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.openxmlformats-officedocument.presentationml.presentation']);
const fail=()=>{throw Error('Saved file unavailable or permission not established.');};
const validId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(id)&&!['constructor','prototype','__proto__'].includes(id);
export const validFileRef=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
async function reference(token,clientId,kind,id){
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(token),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode('icare-media-v1:'+clientId+':'+kind+':'+id))),v=>v.toString(16).padStart(2,'0')).join('');
}
function eligible(state,clientId){
 const client=state.clients.find(x=>x.id===clientId);if(!client)fail();
 const candidates=[];
 const photoConsent=client.photoConsent==='Granted';
 // Profile photos are also gated on explicit permission in this staging review.
 if(photoConsent&&typeof client.profilePhoto==='string'&&client.profilePhoto.startsWith('data:image/jpeg;base64,'))candidates.push({kind:'avatar',record:client,mime:'image/jpeg',name:'Profile photograph',filename:'profile.jpg',data:client.profilePhoto.slice(23)});
 for(const r of state.resources.filter(r=>r.clientId===clientId)){
   if(!validId(r.id)||!fileTypes.has(r.mime))continue;
   if(r.noteId&&r.formId)continue;
   if(r.noteId&&!state.notes.some(n=>n.id===r.noteId&&n.clientId===clientId))continue;
   if(r.formId&&!state.forms.some(f=>f.id===r.formId&&f.clientId===clientId))continue;
   if((imageTypes.has(r.mime)||r.type==='Progress photo'||r.photoKind==='Progress')&&!photoConsent)continue;
   if(typeof r.data==='string'&&r.data.length&&Number.isSafeInteger(r.size)&&r.size>0)candidates.push({kind:'resource',record:r,mime:r.mime,name:String(r.title),filename:String(r.filename||'attachment'),data:r.data});
   // Cloud copies must have recorded, unwithdrawn consent. Never offer a pending or retired asset.
   if(imageTypes.has(r.mime)&&r.cloudCopy&&validFileRef(r.cloudCopy.asset)&&!r.cloudCopy.revokedAt&&!r.cloudCopy.stale&&Number.isFinite(Date.parse(r.cloudCopy.consentAt)))candidates.push({kind:'cloud-resource',record:r,mime:'image/webp',name:String(r.title)+' · cloud copy',filename:'cloud-image.webp'});
 }
 if(photoConsent&&client.cloudCopy&&validFileRef(client.cloudCopy.asset)&&!client.cloudCopy.revokedAt&&!client.cloudCopy.stale&&Number.isFinite(Date.parse(client.cloudCopy.consentAt)))candidates.push({kind:'cloud-avatar',record:client,mime:'image/webp',name:'Profile photograph · cloud copy',filename:'profile-cloud.webp'});
 return candidates;
}
// Metadata only: no source bytes or cloud identifiers leave this projection.
export async function avatarReview(client,token){
 const hasEmbedded=typeof client.profilePhoto==='string'&&client.profilePhoto.length>0;
 const hasCloud=!!(client.cloudCopy||client.cloudPending||client.cloudRetired);
 if(!hasEmbedded&&!hasCloud)return {status:'not-saved'};
 if(client.photoConsent!=='Granted')return {status:'permission-required'};
 const candidates=eligible({clients:[client],resources:[],notes:[],forms:[]},client.id);
 const selected=candidates.find(c=>c.kind==='avatar')||candidates.find(c=>c.kind==='cloud-avatar');
 if(!selected)return {status:'unavailable'};
 return {status:'available',ref:await reference(token,client.id,selected.kind,client.id)};
}
function decode(data,mime,size){
 if(typeof data!=='string'||data.length>8*1024*1024||data.length%4!==0||!/^[A-Za-z0-9+/]*={0,2}$/.test(data))fail();
 const b=Uint8Array.from(atob(data),c=>c.charCodeAt(0));if(!b.length||(size!==undefined&&b.length!==size))fail();
 const starts=(...v)=>v.every((x,i)=>b[i]===x),ascii=(i,n)=>String.fromCharCode(...b.slice(i,i+n));
 const ok=mime==='image/jpeg'?starts(255,216,255):mime==='image/png'?starts(137,80,78,71,13,10,26,10):mime==='image/webp'?ascii(0,4)==='RIFF'&&ascii(8,4)==='WEBP':mime==='image/gif'?['GIF87a','GIF89a'].includes(ascii(0,6)):mime==='image/bmp'?ascii(0,2)==='BM':mime==='image/avif'?ascii(4,4)==='ftyp':mime==='application/pdf'?ascii(0,5)==='%PDF-':mime.includes('openxmlformats')?starts(80,75,3,4):mime.startsWith('text/')?!b.includes(0):starts(208,207,17,224,161,177,26,225);
 if(!ok)fail();return b;
}
export async function readMediaProjection(state,clientId,token,fileRef=null,{request,env,cloudDownload=handleCloudinary}={}){
 const candidates=eligible(state,clientId);
 const refs=await Promise.all(candidates.map(async c=>({...c,ref:await reference(token,clientId,c.kind,c.record.id)})));
 if(fileRef===null)return refs.map(c=>({title:c.name,fields:[['File type',c.mime],['Location',c.kind.startsWith('cloud-')?'Authenticated cloud copy':'Saved workspace file']],fileRef:c.ref}));
 if(!validFileRef(fileRef))fail();
 const c=refs.find(c=>c.ref===fileRef);if(!c)return null;
 let bytes;
 if(c.kind.startsWith('cloud-')){
  const kind=c.kind==='cloud-avatar'?'avatar':'resource',asset=c.record.cloudCopy.asset;
  await checkAsset(state,{kind,recordId:c.record.id,asset,action:'download'},assetId);
  if(!request||!env)fail();
  const origin=new URL(request.url).origin;
  const internal=new Request(origin+'/api/auth',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+token,'Sec-Fetch-Site':'same-origin','Content-Type':'application/json'},body:JSON.stringify({kind,recordId:c.record.id,asset})});
  // The existing handler rechecks the committed workspace and downloads exact authenticated bytes.
  const response=await cloudDownload(internal,env,'download');if(!response.ok||response.headers.get('Content-Type')!=='image/webp')fail();
  bytes=new Uint8Array(await response.arrayBuffer());if(bytes.length<12||bytes.length>15*1024*1024||await assetId(c.record.id,bytes)!==asset)fail();
 }else bytes=decode(c.data,c.mime,c.kind==='resource'?c.record.size:undefined);
 return {bytes,mime:c.mime,filename:c.filename,kind:c.kind};
}
export function downloadResponse(file){
 if(!file||!(file.bytes instanceof Uint8Array)||!fileTypes.has(file.mime))fail();
 const name=String(file.filename).replace(/[^A-Za-z0-9._-]/g,'_').slice(0,120).replace(/^\.+/,'')||'attachment';
 return new Response(file.bytes,{headers:{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="'+name+'"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; sandbox"}});
}

export function avatarResponse(file){
 if(!file||!(file.bytes instanceof Uint8Array)||!['avatar','cloud-avatar'].includes(file.kind)||!['image/jpeg','image/webp'].includes(file.mime)||file.bytes.length<4)fail();
 const b=file.bytes;
 if(file.mime==='image/jpeg'&&!(b[0]===255&&b[1]===216&&b[2]===255))fail();
 if(file.mime==='image/webp'&&!(String.fromCharCode(...b.slice(0,4))==='RIFF'&&String.fromCharCode(...b.slice(8,12))==='WEBP'))fail();
 return new Response(b,{headers:{'Content-Type':file.mime,'Content-Disposition':'inline','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; sandbox"}});
}

// Explicit, bounded count-only verification. Never expose image bytes or IDs.
 // Keep the existing review permission; a missing progress-photo grant is not
 // interpreted as portrait consent. This is NOT a backup or a full image decode.
export async function portraitByteReview(clients,token,options={}){
 const counts={embeddedEligible:0,embeddedSignatureMatched:0,cloudEligible:0,cloudAttempted:0,cloudHashMatched:0};
 for(const client of clients){
  if(client.photoConsent!=='Granted')continue;
  const state={clients:[client],resources:[],notes:[],forms:[]};
  for(const candidate of eligible(state,client.id)){
   if(candidate.kind==='avatar'){
    counts.embeddedEligible++;
    try{decode(candidate.data,candidate.mime);counts.embeddedSignatureMatched++;}catch{}
   }else if(candidate.kind==='cloud-avatar'){
    counts.cloudEligible++;
    // Limit remote requests in one authenticated checkpoint; no background retries.
    if(counts.cloudAttempted>=2)continue;
    counts.cloudAttempted++;
    try{
     const ref=await reference(token,client.id,candidate.kind,client.id);
     const file=await readMediaProjection(state,client.id,token,ref,options);
     if(file?.kind==='cloud-avatar'&&file.mime==='image/webp'&&
       String.fromCharCode(...file.bytes.slice(0,4))==='RIFF'&&
       String.fromCharCode(...file.bytes.slice(8,12))==='WEBP')counts.cloudHashMatched++;
    }catch{}
   }
  }
 }
 return counts;
}

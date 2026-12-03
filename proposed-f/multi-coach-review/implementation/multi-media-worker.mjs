import {serveMultiMedia} from './multi-media-provider.mjs';

const origin='https://icare-beta-v4-multi.pages.dev';
const db='https://firestore.googleapis.com/v1/projects/icare-beta-v4/databases/(default)/documents/';
const pathPattern=/^\/api\/media\/([A-Za-z0-9_-]{1,100})\/(avatar|attachment|client-photo|client-document)(?:\/([a-f0-9]{64}|consent))?$/;
const isDocument=kind=>kind==='attachment'||kind==='client-document';
const clientOwned=kind=>kind==='client-photo'||kind==='client-document';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const deny=(status,stage)=>new Response(null,{status,headers:stage?{...headers,'X-Beta-Media-Stage':stage}:headers});
const value=(doc,key)=>doc?.fields?.[key]?.stringValue;
async function json(url, options){
  const r=await fetch(url,{...options,redirect:'manual',signal:AbortSignal.timeout(12000)});
  return r.ok ? r.json() : null;
}
export default {async fetch(request,env){
  const url=new URL(request.url);
  if(!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
  const match=url.pathname.match(pathPattern);
  if(url.origin!==origin || !match)return deny(404);
  if(!['GET','POST'].includes(request.method))return deny(405);
  if(request.method==='POST' && !match[3])return deny(405);
  if(request.method==='POST' && request.headers.get('Origin')!==origin)return deny(403,'origin');
  const token=request.headers.get('Authorization')?.match(/^Bearer ([\w.-]{1,4096})$/)?.[1];
  if(!token)return deny(403,'authorization');
  const [,,kind,digest]=match, cid=match[1];
  try{
    const segments=token.split('.');
    if(segments.length!==3)return deny(403,'firebase-session');
    let payload;
    try{payload=JSON.parse(atob(segments[1].replaceAll('-','+').replaceAll('_','/')));}
    catch{return deny(403,'firebase-session');}
    const now=Math.floor(Date.now()/1000);
    if(payload?.aud!=='icare-beta-v4'||payload.iss!=='https://securetoken.google.com/icare-beta-v4'||
       !/^[\w-]{1,100}$/.test(payload.sub??'')||!Number.isSafeInteger(payload.exp)||payload.exp<=now||
       !Number.isSafeInteger(payload.auth_time)||payload.auth_time>now)return deny(403,'firebase-session');
    const account=await json('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=__BETA_FIREBASE_WEB_KEY__',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:token})});
    const user=account?.users?.[0];
    const validSince=Number(user?.validSince??0);
    if(account?.users?.length!==1 || user.emailVerified!==true || user.disabled===true || user.localId!==payload.sub ||
       !Number.isSafeInteger(validSince)||validSince<0||payload.auth_time<validSince)return deny(403,'firebase-session');
    const read=path=>json(db+path,{headers:{Authorization:'Bearer '+token}});
    const member=await read('icareV4Identities/'+user.localId);
    const tenant=value(member,'tenantId'), role=value(member,'role');
    if(!/^[\w-]{1,100}$/.test(tenant ?? '') || value(member,'status')!=='active' || !['coach','client'].includes(role))return deny(403,'membership');
    const root='icareV4Tenants/'+tenant+'/clients/'+cid+'/';
    if(role==='coach'){
      const profile=await read(root+'profile/current');
      if(value(profile,'clientId')!==cid)return deny(403,'profile');
    }else{
      // Independent of viewProfile: a mapped client must be able to withdraw consent
      // even when profile viewing or media upload permission has been revoked.
      const mapping=await read('icareV4Tenants/'+tenant+'/accounts/'+user.localId);
      const reverse=await read('icareV4Tenants/'+tenant+'/clientAccountIndex/'+cid);
      if(value(mapping,'uid')!==user.localId||value(mapping,'clientId')!==cid||value(mapping,'status')!=='active'||
         value(reverse,'uid')!==user.localId||value(reverse,'clientId')!==cid)return deny(403,'association');
    }
    if(clientOwned(kind)){
      const permissionPath=root+'permissions/current';
      const consentPath=root+'privateMediaConsent/'+kind;
      const uploadPermission=isDocument(kind)?'uploadDocuments':'uploadPhotos';
      const readPermission=isDocument(kind)?'viewResources':'viewPhotos';
      const permission=role==='client'?await read(permissionPath):null;
      if(digest==='consent'){
        if(role!=='client')return deny(403);
        const consent=await read(consentPath);
        const granted=consent?.fields?.granted?.booleanValue===true && value(consent,'uid')===user.localId && value(consent,'clientId')===cid;
        if(request.method==='GET')return Response.json({granted},{headers});
        if(request.headers.get('Content-Type')!=='application/json')return deny(415);
        const body=request.body?.getReader();
        if(!body)return deny(400);
        let raw='';
        try{
          for(;;){
            const {done,value}=await body.read();
            if(done)break;
            if(raw.length+value.length>5){await body.cancel();return deny(400);}
            raw+=String.fromCharCode(...value);
          }
        }finally{body.releaseLock();}
        if(!/^(true|false)$/.test(raw))return deny(400);
        const enabled=raw==='true';
        if(enabled&&permission?.fields?.[uploadPermission]?.booleanValue!==true)return deny(403);
        const document=db.split('/v1/')[1]+consentPath;
        const fields={uid:{stringValue:user.localId},clientId:{stringValue:cid},granted:{booleanValue:enabled}};
        const write=await json(db.slice(0,-1)+':commit',{
          method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
          body:JSON.stringify({writes:[{update:{name:document,fields},updateTransforms:[{fieldPath:'updatedAt',setToServerValue:'REQUEST_TIME'}]}]})
        });
        return deny(write?204:403);
      }
      const record=await read(consentPath);
      if(record?.fields?.granted?.booleanValue!==true||value(record,'clientId')!==cid)return deny(403);
      // The current reciprocal account must still own the consent, including for Coach reads.
      const reverse=await read('icareV4Tenants/'+tenant+'/clientAccountIndex/'+cid);
      const consentingUid=value(record,'uid');
      if(!/^[\w-]{1,100}$/.test(consentingUid??'')||value(reverse,'uid')!==consentingUid||value(reverse,'clientId')!==cid)return deny(403);
      const account=await read('icareV4Tenants/'+tenant+'/accounts/'+consentingUid);
      if(value(account,'uid')!==consentingUid||value(account,'clientId')!==cid||value(account,'status')!=='active')return deny(403);
      if(role==='client'){
        if(consentingUid!==user.localId)return deny(403);
        const required=request.method==='POST'?uploadPermission:readPermission;
        if(permission?.fields?.[required]?.booleanValue!==true)return deny(403);
      }else if(request.method!=='GET')return deny(403);
    }else if(digest==='consent'){
      return deny(404);
    }else if(role==='client'){
      if(request.method!=='GET')return deny(403);
      const permissions=await read(root+'permissions/current');
      const required=kind==='avatar'?'viewProfile':'viewResources';
      if(permissions?.fields?.[required]?.booleanValue!==true)return deny(403);
    }
    // The Cloudinary account never receives a user-supplied prefix or a Firebase token.
    if(!digest){
      const cloud=env.CLOUDINARY_CLOUD_NAME?.trim(), key=env.CLOUDINARY_API_KEY?.trim(), secret=env.CLOUDINARY_API_SECRET?.trim();
      if(!/^[\w-]+$/.test(cloud??'')||!key||!secret)return deny(503);
      const resource=isDocument(kind)?'raw':'image';
      const prefix=['icare-beta-v4-multi',tenant,cid,kind].join('/')+'/';
      const query=new URLSearchParams({prefix,max_results:'50'});
      const result=await json('https://api.cloudinary.com/v1_1/'+cloud+'/resources/'+resource+'/authenticated?'+query,{
        headers:{Authorization:'Basic '+btoa(key+':'+secret)}
      });
      if(!Array.isArray(result?.resources))return deny(502);
      const ids=result.resources.map(r=>typeof r?.public_id==='string'&&r.public_id.startsWith(prefix)?r.public_id.slice(prefix.length):'')
        .map(id=>resource==='raw'&&id.endsWith('.pdf')?id.slice(0,-4):id)
        .filter(id=>/^[a-f0-9]{64}$/.test(id));
      return Response.json({items:[...new Set(ids)]},{headers});
    }
    return await serveMultiMedia(request, env, fetch, tenant,cid,kind,digest);
  }catch{return deny(503);}
}};


// Preview-only authentication checkpoint. No Firestore, Storage, media, or demo-frame access.
import { firebaseConfig, json } from '../../lib/config.mjs';
import { verifySession } from './session.js';
import { verifyCoachManifest } from '../../proposed-f/release-preflight/coach-manifest-preview.mjs';
import { probeCloudinary } from '../../proposed-f/release-preflight/cloudinary-probe.mjs';
import { infrastructureReport } from '../../proposed-f/release-preflight/infrastructure-report.mjs';
import { encryptedWorkspaceBackup } from '../../proposed-f/release-preflight/encrypted-backup.mjs';
import { mediaCanary } from '../../proposed-f/release-preflight/media-canary.mjs';
import { createCoachRosterReader, createCoachProfileReader, createCoachMediaReader } from '../../proposed-f/integration/coach-roster-read.mjs';
import { renderDirectoryPage } from '../../proposed-f/integration/directory-page.mjs';
import {profileReferences,validProfileReference} from '../../proposed-f/integration/client-profile-page.mjs';
import {validReviewModule} from '../../proposed-f/integration/client-module-projection.mjs';
import {validFileRef,downloadResponse,avatarResponse} from '../../proposed-f/integration/client-media-review.mjs';
const previewMediaReader=createCoachMediaReader({fetcher:(url,options)=>fetch(url,{...options,redirect:'manual'})});
const previewProfileReader=createCoachProfileReader({fetcher:(url,options)=>fetch(url,{...options,redirect:'manual'})});
const previewRosterReader = createCoachRosterReader({fetcher:(url,options)=>fetch(url,{...options,redirect:'manual'})});

const PROJECT = 'icare-crm';
const APP = '1:810573682570:web:501c06f852f0ff91291a73';
const UID = /^[A-Za-z0-9_-]{1,128}$/;
const PATH = '/api/auth';
const COOKIE = '__Host-icare-preview';
const clearCookie = COOKIE+'=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Strict';
const issueCookie = (token,seconds) => COOKIE+'='+token+'; Path=/; Max-Age='+seconds+'; Secure; HttpOnly; SameSite=Strict';
function cookieToken(request) {
  const values=(request.headers.get('Cookie')||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(COOKIE+'='));
  if(values.length!==1)return '';
  const t=values[0].slice(COOKIE.length+1);
  return t.length<=3600 && /^[A-Za-z0-9_.-]+$/.test(t)?t:'';
}
function sessionResponse(data,status,cookie) {
  const r=json(data,status);
  if(cookie)r.headers.set('Set-Cookie',cookie);
  return r;
}
export async function checkPreviewSession(request,env,{verify=verifySession,now=()=>Date.now()/1000}={}) {
  try {
    config(env);
    const token=cookieToken(request);
    if(!recentPasswordToken('Bearer '+token,now()))return false;
    const origin=new URL(request.url).origin;
    const internal=new Request(origin+PATH,{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+token,'Sec-Fetch-Site':'same-origin'}});
    const r=await verify(internal,env);
    return r.ok && (await r.json()).authorized===true;
  } catch {return false;}
}
const deny = (message, status) => json({error:message},status);
function config(env) {
  const c = firebaseConfig(env);
  if (c.projectId !== PROJECT || c.appId !== APP || c.authDomain !== PROJECT+'.firebaseapp.com' ||
      !/^AIza[\w-]{20,100}$/.test(c.apiKey) || !UID.test(env.CRM_COACH_UID || '') ||
      env.CRM_COACH_UID.startsWith('replace_')) throw Error('Preview Firebase configuration is unavailable or does not match the existing CRM.');
  return c;
}
function recentPasswordToken(header, now) {
  try {
    const token = /^Bearer ([A-Za-z0-9_.-]+)$/.exec(header || '')?.[1];
    if (!token || token.length > 12000) return false;
    const part = token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');
    const claims = JSON.parse(atob(part));
    return Number.isFinite(claims.auth_time) && claims.auth_time >= now-300 &&
      claims.auth_time <= now+60 && claims.firebase?.sign_in_provider === 'password';
  } catch { return false; }
}
export async function handleAuth(request, env, {verify=verifySession, now=()=>Date.now()/1000, manifestCheck=verifyCoachManifest, cloudCheck=probeCloudinary, backup=encryptedWorkspaceBackup, canary=mediaCanary, rosterReader=previewRosterReader,profileReader=previewProfileReader,mediaReader=previewMediaReader}={}) {
  const url = new URL(request.url);
  if (url.protocol !== 'https:' || url.pathname !== PATH) return deny('Not found.',404);
  if (!['GET','POST'].includes(request.method)) return deny('Unsupported operation.',405);
  if(request.method==='POST'){
    if (request.headers.get('Origin') !== url.origin || !['same-origin',null].includes(request.headers.get('Sec-Fetch-Site'))) return deny('Same-origin requests only.',403);
    if(request.headers.get('X-iCare-Action')==='signout')return sessionResponse({signedOut:true,databaseEnabled:false},200,clearCookie);
  }
  let cfg;
  try { cfg = config(env); } catch { return sessionResponse({error:'Preview Firebase configuration missing or mismatched. Check Preview environment variables.'},503,clearCookie); }
  if (request.method === 'POST') {
    if(request.headers.get('X-iCare-Action')==='infrastructure-check'){
      if(!/^[a-z0-9-]+\.icarecrm\.pages\.dev$/.test(url.hostname))return deny('Infrastructure check restricted to staging.',403);
      const verifyAgain=()=>checkPreviewSession(request,env,{verify,now});
      if(!await verifyAgain())return deny('Fresh coach sign-in required.',401);
      try{
        const internal=new Request(url.origin+PATH,{method:'GET',headers:{Authorization:'Bearer '+cookieToken(request)}});
        return json(await infrastructureReport({
          manifest:()=>manifestCheck({uid:env.CRM_COACH_UID,token:cookieToken(request)}),
          cloud:()=>cloudCheck(env),
          roster:()=>rosterReader(internal,env),
          inventory:()=>rosterReader(internal,env,'verify-portraits'),
          verifyAgain
        }));
      }catch{return deny('Read-only infrastructure check unavailable or session expired.',503);}
    }
    if(request.headers.get('X-iCare-Action')==='read-only-roster'){
      // Explicit coach-only staging check; no changes to Firestore or portal state.
      if(!/^[a-z0-9-]+\.icarecrm\.pages\.dev$/.test(url.hostname))return deny('Roster review is restricted to staging.',403);
      if(!await checkPreviewSession(request,env,{verify,now}))return deny('Fresh coach sign-in required for roster review.',401);
      try{
        const check=await manifestCheck({uid:env.CRM_COACH_UID,token:cookieToken(request)});
        if(check.anonymousDenied!==true||check.coachManifestCompatible!==true)return deny('Workspace protection or compatibility check did not pass.',403);
        const internal=new Request(url.origin+'/api/auth',{method:'GET',headers:{Authorization:'Bearer '+cookieToken(request)}});
        const rows=await rosterReader(internal,env);
        return json({rows,count:rows.length,readOnly:true,databaseEnabled:false});
      }catch{return deny('Live roster could not be validated. No records were modified.',503);}
    }
    if(request.headers.get('X-iCare-Action')==='encrypted-backup'){
      if(!await checkPreviewSession(request,env,{verify,now}))return deny('Fresh coach sign-in required for backup.',401);
      if((request.headers.get('Content-Type')||'').split(';')[0]!=='application/json')return deny('Expected a backup public key.',415);
      try{
        const reader=request.body?.getReader();if(!reader)throw Error('Missing key');
        let size=0,parts=[];try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>4096){await reader.cancel();throw Error('Key too large');}parts.push(value);}}finally{reader.releaseLock();}
        const key=JSON.parse(await new Blob(parts).text());
        const sealed=await backup({project:cfg.projectId,uid:env.CRM_COACH_UID,token:cookieToken(request)},key);
        return json(sealed);
      }catch{return deny('Backup could not be verified. No records were modified.',503);}
    }
    if(request.headers.get('X-iCare-Action')==='media-canary'){
      if(!await checkPreviewSession(request,env,{verify,now}))return deny('Fresh coach sign-in required for media verification.',401);
      try{return json(await canary(env));}catch{return deny('Synthetic media verification unavailable.',503);}
    }
    if(request.headers.get('X-iCare-Action')==='connection-check'){
      if(!await checkPreviewSession(request,env,{verify,now}))return deny('Sign in again to verify service connectivity.',401);
      try{
        const result=await cloudCheck(env);
        return json({firebaseIdentityVerified:true,cloudinaryConfigured:result.cloudinaryConfigured===true,cloudinaryReachable:result.cloudinaryReachable===true,databaseEnabled:false});
      }catch{return deny('Connectivity check unavailable. No client records or media were accessed.',503);}
    }
    if(request.headers.get('X-iCare-Action')==='permission-check'){
      if(!await checkPreviewSession(request,env,{verify,now}))return deny('Sign in again to verify your workspace permissions.',401);
      try{
        const result=await manifestCheck({uid:env.CRM_COACH_UID,token:cookieToken(request)});
        return json({...result,databaseEnabled:false});
      }catch{return deny('Workspace permission or format check could not be completed. No client records were loaded.',503);}
    }
    // Claims are only used to reject stale/non-password tokens; existing server verifier establishes identity.
    const token=request.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_.-]+)$/)?.[1];
    if (!token || token.length>3600 || !recentPasswordToken('Bearer '+token,now())) return deny('Fresh coach password sign-in required.',401);
    const verified = await verify(request,env);
    const result = await verified.json().catch(()=>({}));
    if (!verified.ok || result.authorized !== true) return deny('Coach verification failed. Check account or preview configuration.',verified.ok?403:verified.status);
    const claims=JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));
    const seconds=Math.floor(Math.min(claims.auth_time+300,claims.exp)-now());
    if(!Number.isFinite(seconds)||seconds<1)return deny('Session expired. Sign in again.',401);
    return sessionResponse({verified:true,databaseEnabled:false},200,issueCookie(token,seconds));
  }
  const active=await checkPreviewSession(request,env,{verify,now});
  // New isolated GET view: no changes to demo CSP, client portals, Firebase or production.
  if(url.searchParams.has('directory')){
    const mode=url.searchParams.get('directory');
    if(!/^[a-z0-9-]+\.icarecrm\.pages\.dev$/.test(url.hostname))return deny('Directory review is restricted to staging.',403);
    if(!['same-origin','none',null].includes(request.headers.get('Sec-Fetch-Site')))return deny('Same-origin directory review only.',403);
    if(!['light','dark'].includes(mode)||url.searchParams.getAll('directory').length!==1)return deny('Invalid directory appearance.',400);
    const profiles=url.searchParams.has('profiles'), reference=url.searchParams.get('profile'), module=url.searchParams.get('module'), file=url.searchParams.get('file');
    const inlineAvatar=url.searchParams.has('inline-avatar');
    if(inlineAvatar&&(url.searchParams.getAll('inline-avatar').length!==1||url.searchParams.get('inline-avatar')!=='1'||!file||module!=='media'))return deny('Invalid portrait request.',400);
    if(url.searchParams.has('file')&&(module!=='media'||url.searchParams.getAll('file').length!==1||!validFileRef(file)))return deny('Invalid file review request.',400);
    if(url.searchParams.has('module')&&(!profiles||!reference||url.searchParams.getAll('module').length!==1||!validReviewModule(module)))return deny('Invalid module review request.',400);
    if((profiles&&(url.searchParams.getAll('profiles').length!==1||url.searchParams.get('profiles')!=='1'))||(url.searchParams.has('profile')&&(!profiles||url.searchParams.getAll('profile').length!==1||!validProfileReference(reference))))return deny('Invalid profile review request.',400);
    if(!active)return new Response(null,{status:303,headers:{Location:'/api/auth','Cache-Control':'no-store'}});
    try{
      const check=await manifestCheck({uid:env.CRM_COACH_UID,token:cookieToken(request)});
      if(check.anonymousDenied!==true||check.coachManifestCompatible!==true)return deny('Workspace protection or compatibility check did not pass.',403);
      const internal=new Request(url.origin+PATH,{method:'GET',headers:{Authorization:'Bearer '+cookieToken(request)}});
      const rows=await rosterReader(internal,env,true);
      const references=await profileReferences(rows,cookieToken(request));
      const avatars=new Map(rows.filter(r=>r.avatar).map(r=>{
        const a=r.avatar;
        return [r.id,{status:a.status,...(a.status==='available'&&validFileRef(a.ref)?{url:PATH+'?directory='+mode+'&profiles=1&profile='+references.get(r.id)+'&module=media&file='+a.ref+'&inline-avatar=1'}:{})}];
      }));
      let review=null;
      if(profiles){
        review={references};
        if(reference){
          const match=[...references].find(([,ref])=>ref===reference);
          if(!match)return deny('Client profile not available.',404);
          if(inlineAvatar){const a=rows.find(r=>r.id===match[0])?.avatar;if(a?.status!=='available'||a.ref!==file)return deny('Profile photo not available.',404);}
          const profile=module==='media'?await mediaReader(internal,env,match[0],file):await profileReader(internal,env,match[0],module);
          if(file){
            if(!profile)return deny('Saved file not available.',404);
            if(!await checkPreviewSession(request,env,{verify,now}))return deny('Fresh coach sign-in required.',401);
            return inlineAvatar?avatarResponse(profile):downloadResponse(profile);
          }
          if(!profile)return deny('Client profile not available.',404);
          if((module!==null&&profile.module!==module)||(module===null&&profile.module!==undefined))throw Error('Unexpected profile projection');
          review={profile,reference,avatar:avatars.get(match[0])};
        }
      }
      if(!await checkPreviewSession(request,env,{verify,now}))return deny('Fresh coach sign-in required for directory review.',401);
      const claims=JSON.parse(atob(cookieToken(request).split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));
      const seconds=Math.floor(Math.min(60,claims.auth_time+300-now(),claims.exp-now()));
      if(!Number.isFinite(seconds)||seconds<1)return deny('Session expired. Sign in again.',401);
      const nonce=Array.from(crypto.getRandomValues(new Uint8Array(24)),n=>n.toString(16).padStart(2,'0')).join('');
      const html=renderDirectoryPage(rows,mode,seconds,nonce,review,avatars);
      return new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','X-Robots-Tag':'noindex, nofollow','Cross-Origin-Resource-Policy':'same-origin','Referrer-Policy':'no-referrer','Permissions-Policy':'camera=(), microphone=(), geolocation=()','Content-Security-Policy':"default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'nonce-"+nonce+"'; img-src 'self'; connect-src 'none'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'"}});
    }catch{return deny('Live directory could not be validated. No records were modified.',503);}
  }
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(24)),n=>n.toString(16).padStart(2,'0')).join('');
  const direct=url.searchParams.get('open')==='workspace'&&url.searchParams.getAll('open').length===1&&/^[a-z0-9-]+\.icarecrm\.pages\.dev$/.test(url.hostname);
  if(active&&direct)return new Response(null,{status:303,headers:{Location:'/api/auth?directory=light&profiles=1','Cache-Control':'no-store'}});
  const key = JSON.stringify(cfg.apiKey);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>iCare CRM — Coach authentication checkpoint</title>
<style nonce="${nonce}">*{box-sizing:border-box}body{margin:0;padding:24px;font:16px/1.5 system-ui,sans-serif;color:#29211e;background:#f0e3d9;min-height:100vh;display:grid;place-items:center}main{max-width:480px;width:100%;padding:24px;border:1px solid #b9a29a;border-radius:16px;background:#fff}h1{font-size:24px;margin:8px 0}p{margin:8px 0 16px}label{display:block;margin:16px 0 8px}input,button{font:inherit;width:100%;min-height:48px;padding:8px 16px;border:1px solid #8a7470;border-radius:8px}button{margin-top:16px;background:#603e40;color:#fff;cursor:pointer}button:disabled{opacity:.65}a{color:#603e40}small{color:#5d514d}#result{min-height:48px} [hidden]{display:none!important}</style></head>
<body><main><small>iCare Fitness · Preview authentication only</small><h1>Verify your coach account</h1><p>Use your existing Firebase coach login. No client data is loaded or changed.</p>
<form id="login" ${active?'hidden':''}><label for="email">Coach email</label><input id="email" type="email" autocomplete="username" required><label for="password">Password</label><input id="password" type="password" autocomplete="current-password" required><button id="submit" type="submit">Verify coach sign-in</button></form>
<p id="result" role="status" aria-live="polite">${active?'Coach identity verified. Database disabled.':'Waiting for sign-in.'}</p><div id="success" ${active?'':'hidden'}><p>Coach identity verified. Database remains disabled. The design preview contains fictional data only.</p><p><a href="/">Open unchanged Proposal F design preview</a></p><p><a href="/api/auth?directory=light">Open Proposal F — live read-only client directory</a></p><p><a href="/api/auth?directory=light&amp;profiles=1">Open client profile review (read-only)</a></p><p><a href="/api/auth?open=workspace">Direct staging workspace entry</a> — bookmark this link to bypass release checks after sign-in.</p><button id="infrastructure" type="button">Run combined read-only infrastructure and permitted portrait check</button><p id="infraResult" role="status" aria-live="polite"></p><button id="permissions" type="button">Check Firebase workspace permissions</button><p id="permissionResult" role="status" aria-live="polite"></p><button id="connections" type="button">Check Firebase and Cloudinary connections</button><p id="connectionResult" role="status" aria-live="polite"></p><button id="mediaCanary" type="button">Verify isolated Cloudinary test image</button><p>Creates and removes one new synthetic image. Existing assets remain untouched.</p><p id="mediaResult" role="status" aria-live="polite"></p><section aria-label="Read-only client roster"><h2>Verify live client roster</h2><p>Coach-only staging review. Shows saved client names, programs and statuses for comparison with your original roster. No editing, restore, sync or import. Results clear after one minute.</p><button id="rosterReview" type="button">Check live client roster</button><button id="rosterClear" type="button" hidden>Clear private roster</button><p id="rosterResult" role="status" aria-live="polite"></p><ul id="rosterList"></ul></section><section aria-label="Encrypted backup"><h2>Secure workspace backup</h2><p>Read-only committed Firebase records and embedded files. No restore or overwrite. Separately stored media and unsynchronized device changes are not included. Choose a unique backup passphrase of at least 16 characters; keep it separately in your password manager.</p><label for="backupPass">Backup passphrase</label><input id="backupPass" type="password" autocomplete="new-password" minlength="16" maxlength="1024"><label for="backupConfirm">Repeat backup passphrase</label><input id="backupConfirm" type="password" autocomplete="new-password" minlength="16" maxlength="1024"><button id="backupCreate" type="button">Create encrypted backup</button><p id="backupCreateResult" role="status" aria-live="polite">Ready to create a read-only encrypted backup.</p><label for="backupFile">Verify saved encrypted backup (select file)</label><input id="backupFile" type="file" accept=".icarebackup,application/json"><label for="verifyPass">Passphrase used to create this saved backup</label><input id="verifyPass" type="password" autocomplete="off" minlength="16" maxlength="1024"><button id="backupVerify" type="button">Verify saved backup</button><p id="backupResult" role="status" aria-live="polite"></p></section><button id="again" type="button">Sign out of preview</button></div><small>Preview session expires within five minutes. No refresh token is retained. Signing out does not sign out your production CRM.</small></main>
<script nonce="${nonce}">(() => {'use strict'; const key=${key}; const el=id=>document.getElementById(id),form=el('login'),status=el('result'),button=el('submit');
el('infrastructure').addEventListener('click',async()=>{
 const b=el('infrastructure'),out=el('infraResult');b.disabled=true;out.textContent='Checking authenticated services and workspace compatibility…';
 try{const r=await fetch('/api/auth',{method:'POST',headers:{'X-iCare-Action':'infrastructure-check'},credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(90000)});const j=await r.json();if(!r.ok)throw Error('Check unavailable');
 out.textContent='Firebase anonymous denial: '+(j.anonymousDenied?'passed':'NOT verified')+'. Workspace format: '+(j.coachManifestCompatible?'passed':'NOT verified')+'. Client roster: '+(j.rosterCompatible?j.clientCount+' saved records':'NOT verified')+'. Cloudinary connection: '+(j.cloudinaryReachable?'passed':'NOT verified')+'. Read-only check only. Separate account isolation, media writes, backup coverage and production deployment still require verification.';
 if(j.portraitCounts){const c=j.portraitCounts;out.textContent+=' Portrait inventory: '+c.embeddedPortraits+' embedded, '+c.cloudPortraitReferences+' Cloudinary references, '+c.cloudConsentRecorded+' current cloud-consent records, '+c.portraitsBlockedByCurrentReview+' blocked by existing review policy.'; const b=j.portraitByteCounts;if(b)out.textContent+=' Permitted portraits: '+b.embeddedSignatureMatched+'/'+b.embeddedEligible+' embedded JPEG signatures matched; '+b.cloudHashMatched+'/'+b.cloudAttempted+' authenticated cloud hash checks matched ('+b.cloudEligible+' eligible, maximum two attempted). No permission changes or media backup; untested/blocked files remain unverified.';else out.textContent+=' Byte verification unavailable; inventory counts only.';}
 }catch{out.textContent='Check unavailable or session expired. Sign in again. No records were modified.';}finally{b.disabled=false;}
});
const rosterButton=el('rosterReview'),rosterList=el('rosterList'),rosterStatus=el('rosterResult'),rosterClear=el('rosterClear');let rosterTimer,rosterEpoch=0;
function clearRoster(){rosterEpoch++;clearTimeout(rosterTimer);rosterList.replaceChildren();rosterStatus.textContent='';rosterClear.hidden=true;}
rosterClear.addEventListener('click',clearRoster);
window.addEventListener('pagehide',clearRoster);
document.addEventListener('visibilitychange',()=>{if(document.hidden)clearRoster();});
el('again').addEventListener('click',clearRoster);
rosterButton.addEventListener('click',async()=>{
 clearRoster();const epoch=rosterEpoch;rosterButton.disabled=true;rosterStatus.textContent='Checking authenticated, read-only roster…';
 try{
   const r=await fetch('/api/auth',{method:'POST',headers:{'X-iCare-Action':'read-only-roster'},credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(90000)});
   const j=await r.json();if(epoch!==rosterEpoch)return;if(!r.ok)throw Error(j.error||'Roster review unavailable.');
   if(j.readOnly!==true||j.databaseEnabled!==false||!Array.isArray(j.rows)||j.count!==j.rows.length)throw Error('Unexpected roster response.');
   for(const row of j.rows){const li=document.createElement('li');li.textContent=row.name+' — '+(row.program||'No program')+' — '+row.status;rosterList.append(li);}
   rosterStatus.textContent='Live client records: '+j.count+'. Read-only check passed. Compare privately with your original roster. No records changed.';
   rosterClear.hidden=false;rosterTimer=setTimeout(clearRoster,60000);
 }catch(e){if(epoch===rosterEpoch)rosterStatus.textContent=e.message||'Roster review unavailable.';}finally{rosterButton.disabled=false;}
});
el('permissions').addEventListener('click',async()=>{
 const b=el('permissions'),out=el('permissionResult');b.disabled=true;out.textContent='Checking read-only workspace metadata…';
 try{const r=await fetch('/api/auth',{method:'POST',headers:{'X-iCare-Action':'permission-check'},credentials:'same-origin',cache:'no-store',redirect:'error',referrerPolicy:'same-origin',signal:AbortSignal.timeout(40000)});const j=await r.json();if(!r.ok)throw Error(j.error||'Permission check unavailable.');
 out.textContent='Anonymous access: '+(j.anonymousDenied===true?'denied':'NOT verified')+'. Coach workspace manifest: '+(j.coachManifestCompatible===true?'readable and compatible':'NOT verified')+'. '+(typeof j.diagnostic==='string'?j.diagnostic+' ':'')+'Other signed-in accounts still require isolation testing. Client records remain disabled.';
 }catch(e){out.textContent=e.message||'Permission check unavailable.';}finally{b.disabled=false;}
});
el('connections').addEventListener('click',async()=>{
 const b=el('connections'),out=el('connectionResult');b.disabled=true;out.textContent='Checking authenticated service connectivity…';
 try{const r=await fetch('/api/auth',{method:'POST',headers:{'X-iCare-Action':'connection-check'},credentials:'same-origin',cache:'no-store',redirect:'error',referrerPolicy:'same-origin',signal:AbortSignal.timeout(40000)});const j=await r.json();if(!r.ok)throw Error(j.error||'Connection check unavailable.');
 out.textContent='Firebase identity: '+(j.firebaseIdentityVerified===true?'verified':'NOT verified')+'. Cloudinary configuration: '+(j.cloudinaryConfigured===true?'present':'missing')+'. Cloudinary authenticated ping: '+(j.cloudinaryReachable===true?'passed':'NOT verified')+'. No client records or media were accessed.';
 }catch(e){out.textContent=e.message||'Connectivity check unavailable.';}finally{b.disabled=false;}
});
el('mediaCanary').addEventListener('click',async()=>{
 const b=el('mediaCanary'),out=el('mediaResult');b.disabled=true;out.textContent='Checking isolated test image…';
 try{const r=await fetch('/api/auth',{method:'POST',headers:{'X-iCare-Action':'media-canary'},credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(90000)});const j=await r.json();if(!r.ok)throw Error(j.error||'Media verification unavailable.');
 out.textContent='Authenticated upload: '+(j.uploaded?'passed':'NOT verified')+'. Anonymous denial: '+(j.anonymousDenied?'passed':'NOT verified')+'. Exact retrieval: '+(j.retrieved?'passed':'NOT verified')+'. Test asset cleanup: '+(j.removed?'passed':'NOT verified')+(j.cleanupUncertain?'. Cleanup may be required for synthetic asset '+j.canaryId:'')+'.';
 }catch(e){out.textContent=e.message||'Media verification unavailable.';}finally{b.disabled=false;}
});
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
const b64=bytes=>{let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);};
const un64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const aad=enc.encode('icare-encrypted-backup-v1');
async function backupKey(pass,salt){const k=await crypto.subtle.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},k,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
function checkPlain(bytes){const j=JSON.parse(dec.decode(bytes));const s=j.workspace;if(j.format!=='icare-committed-workspace-v1'||j.project!=='icare-crm'||!s||s.schemaVersion!==1||!['clients','events','notes','resources','progress','forms'].every(k=>Array.isArray(s[k]))||!s.training||typeof s.training!=='object'||Array.isArray(s.training))throw Error('Backup format invalid.');return j;}
async function openBackup(box,pass){if(box.format!=='icare-encrypted-backup-v1'||box.iterations!==600000||typeof box.ciphertext!=='string'||box.ciphertext.length>12000000)throw Error('Backup format invalid.');const salt=un64(box.salt),iv=un64(box.iv);if(salt.length!==16||iv.length!==12)throw Error('Backup format invalid.');const bytes=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:aad},await backupKey(pass,salt),un64(box.ciphertext)));try{checkPlain(bytes);return bytes;}catch(e){bytes.fill(0);throw e;}}
const backupStatus=el('backupResult'),createStatus=el('backupCreateResult');
el('backupCreate').addEventListener('click',async()=>{let pass=el('backupPass').value,confirm=el('backupConfirm').value,plain,opened,raw;const b=el('backupCreate');let stage='passphrase validation';createStatus.textContent='Starting backup: '+stage+'…';
 if(pass.length<16){createStatus.textContent='First passphrase is shorter than 16 characters.';el('backupPass').focus();pass='';confirm='';return;}if(pass.length>1024){createStatus.textContent='First passphrase exceeds the maximum length.';el('backupPass').focus();pass='';confirm='';return;}if(!confirm){createStatus.textContent='Repeat your passphrase in the second field.';el('backupConfirm').focus();pass='';confirm='';return;}if(pass!==confirm){createStatus.textContent='The two passphrases do not match. Check the second field.';el('backupConfirm').focus();pass='';confirm='';return;}el('backupPass').value='';el('backupConfirm').value='';b.disabled=true;el('backupVerify').disabled=true;
 try{confirm='';stage='browser encryption key generation';createStatus.textContent='Backup step: '+stage+'…';
 const pair=await crypto.subtle.generateKey({name:'RSA-OAEP',modulusLength:3072,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},false,['encrypt','decrypt']);
 stage='browser public key export';createStatus.textContent='Backup step: '+stage+'…';const publicKey=await crypto.subtle.exportKey('jwk',pair.publicKey);
 stage='secure workspace request';createStatus.textContent='Backup step: '+stage+'…';const response=await fetch('/api/auth',{method:'POST',headers:{'X-iCare-Action':'encrypted-backup','Content-Type':'application/json'},body:JSON.stringify(publicKey),credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(90000)});
 if(!response.ok){stage='secure workspace request (HTTP '+response.status+')';throw Error('Backup request failed.');}const transport=await response.json();if(transport.format!=='icare-backup-transport-v1')throw Error('Backup unavailable.');stage='decrypting encrypted transport in browser';createStatus.textContent='Backup step: '+stage+'…';
 raw=new Uint8Array(await crypto.subtle.decrypt({name:'RSA-OAEP'},pair.privateKey,un64(transport.wrapped)));
 const sessionKey=await crypto.subtle.importKey('raw',raw,{name:'AES-GCM'},false,['decrypt']);raw.fill(0);
 plain=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(transport.iv),additionalData:enc.encode(transport.format)},sessionKey,un64(transport.ciphertext)));
 stage='workspace validation and local encryption';createStatus.textContent='Backup step: '+stage+'…';const snapshot=checkPlain(plain),salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),key=await backupKey(pass,salt);
 const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},key,plain));
 const box={format:'icare-encrypted-backup-v1',iterations:600000,salt:b64(salt),iv:b64(iv),ciphertext:b64(cipher)};
 stage='local integrity verification';createStatus.textContent='Backup step: '+stage+'…';opened=await openBackup(box,pass);if(opened.length!==plain.length||!opened.every((v,i)=>v===plain[i]))throw Error('Backup round-trip mismatch.');
 stage='encrypted file download';createStatus.textContent='Backup step: '+stage+'…';const url=URL.createObjectURL(new Blob([JSON.stringify(box)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='icare-committed-'+snapshot.createdAt.slice(0,10)+'.icarebackup';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
 createStatus.textContent='Encrypted backup generated and checked in memory. Confirm the file appears in Downloads, then verify the saved file below. No records changed.';
 }catch(e){createStatus.textContent=stage==='passphrase validation'?'Enter the same unique passphrase twice (16+ characters).':'Backup stopped at '+stage+'. No records were modified.';}finally{pass='';confirm='';plain?.fill(0);opened?.fill(0);raw?.fill(0);b.disabled=false;el('backupVerify').disabled=false;}});
el('backupVerify').addEventListener('click',async()=>{const b=el('backupVerify'),file=el('backupFile').files[0],field=el('verifyPass');let pass=field.value,bytes,stage='file reading';if(!file){backupStatus.textContent='Choose the saved .icarebackup file first.';return;}if(file.size===0||file.size>13000000){backupStatus.textContent='The selected file is empty or exceeds the backup size limit.';return;}if(pass.length<16||pass.length>1024){backupStatus.textContent='Enter the original backup passphrase (16–1024 characters) in the verification field.';field.focus();return;}field.value='';b.disabled=true;el('backupCreate').disabled=true;backupStatus.textContent='Reading saved encrypted backup…';try{const raw=await file.text();stage='file format';const box=JSON.parse(raw);if(!box||box.format!=='icare-encrypted-backup-v1'||box.iterations!==600000||typeof box.salt!=='string'||typeof box.iv!=='string'||typeof box.ciphertext!=='string'||box.ciphertext.length>12000000||un64(box.salt).length!==16||un64(box.iv).length!==12)throw Error('Invalid encrypted backup format.');stage='authenticated decryption and workspace validation';backupStatus.textContent='Checking saved file integrity…';bytes=await openBackup(box,pass);const count=checkPlain(bytes).workspace.clients.length;backupStatus.textContent='Saved file verified: decryption, authenticated integrity and workspace format passed. Client records in this saved backup: '+count+'. No data restored.';}catch{backupStatus.textContent=stage==='file reading'?'Unable to read the selected file.':stage==='file format'?'Selected file is not a valid iCare encrypted backup.':'Saved file could not be decrypted or validated. The passphrase may differ or the file may be damaged. No data restored.';}finally{pass='';bytes?.fill(0);b.disabled=false;el('backupCreate').disabled=false;}});
el('again').addEventListener('click',async()=>{el('again').disabled=true;try{const r=await fetch('/api/auth',{method:'POST',headers:{'X-iCare-Action':'signout'},credentials:'same-origin',cache:'no-store',redirect:'error',referrerPolicy:'same-origin'});if(!r.ok||!(await r.json()).signedOut)throw Error('Sign-out could not be confirmed.');location.replace('/api/auth');}catch(e){status.textContent=e.message;}finally{el('again').disabled=false;}});window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
form.addEventListener('submit',async e=>{e.preventDefault();if(button.disabled)return;button.disabled=true;status.textContent='Verifying with Firebase…';let password=el('password').value;el('password').value='';let token=null;try{
const auth=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key='+encodeURIComponent(key),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:el('email').value.trim(),password,returnSecureToken:true}),credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(20000)});password='';
if(!auth.ok)throw Error('Sign-in was not accepted. Check your credentials or Firebase sign-in configuration.');
let response=await auth.json();token=response.idToken;response=null;if(typeof token!=='string')throw Error('Additional sign-in verification may be required. No session was opened.');
const check=await fetch('/api/auth',{method:'POST',headers:{Authorization:'Bearer '+token},credentials:'same-origin',cache:'no-store',redirect:'error',referrerPolicy:'same-origin',signal:AbortSignal.timeout(20000)});token=null;const data=await check.json();if(!check.ok||data.verified!==true||data.databaseEnabled!==false)throw Error(data.error||'Coach permission verification failed.');
form.reset();status.textContent='Coach identity verified. Opening workspace…';location.replace(${direct?JSON.stringify('/api/auth?directory=light&profiles=1'):JSON.stringify('/api/auth')});
}catch(e){status.textContent=e.message||'Verification unavailable.';}finally{password='';token=null;button.disabled=false;}});})();</script></body></html>`;
  return new Response(html,{headers:{...(!active?{'Set-Cookie':clearCookie}:{}),'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Permissions-Policy':'camera=(), microphone=(), geolocation=()','Content-Security-Policy':"default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'nonce-"+nonce+"'; connect-src 'self' https://identitytoolkit.googleapis.com; form-action 'none'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'"}});
}
export const onRequest=({request,env})=>handleAuth(request,env);

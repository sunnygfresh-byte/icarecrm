// Preview-only authentication checkpoint. No Firestore, Storage, media, or demo-frame access.
import { firebaseConfig, json } from '../../lib/config.mjs';
import { verifySession } from './session.js';
import { verifyCoachManifest } from '../../proposed-f/release-preflight/coach-manifest-preview.mjs';
import { probeCloudinary } from '../../proposed-f/release-preflight/cloudinary-probe.mjs';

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
export async function handleAuth(request, env, {verify=verifySession, now=()=>Date.now()/1000, manifestCheck=verifyCoachManifest, cloudCheck=probeCloudinary}={}) {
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
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(24)),n=>n.toString(16).padStart(2,'0')).join('');
  const key = JSON.stringify(cfg.apiKey);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>iCare CRM — Coach authentication checkpoint</title>
<style nonce="${nonce}">*{box-sizing:border-box}body{margin:0;padding:24px;font:16px/1.5 system-ui,sans-serif;color:#29211e;background:#f0e3d9;min-height:100vh;display:grid;place-items:center}main{max-width:480px;width:100%;padding:24px;border:1px solid #b9a29a;border-radius:16px;background:#fff}h1{font-size:24px;margin:8px 0}p{margin:8px 0 16px}label{display:block;margin:16px 0 8px}input,button{font:inherit;width:100%;min-height:48px;padding:8px 16px;border:1px solid #8a7470;border-radius:8px}button{margin-top:16px;background:#603e40;color:#fff;cursor:pointer}button:disabled{opacity:.65}a{color:#603e40}small{color:#5d514d}#result{min-height:48px} [hidden]{display:none!important}</style></head>
<body><main><small>iCare Fitness · Preview authentication only</small><h1>Verify your coach account</h1><p>Use your existing Firebase coach login. No client data is loaded or changed.</p>
<form id="login" ${active?'hidden':''}><label for="email">Coach email</label><input id="email" type="email" autocomplete="username" required><label for="password">Password</label><input id="password" type="password" autocomplete="current-password" required><button id="submit" type="submit">Verify coach sign-in</button></form>
<p id="result" role="status" aria-live="polite">${active?'Coach identity verified. Database disabled.':'Waiting for sign-in.'}</p><div id="success" ${active?'':'hidden'}><p>Coach identity verified. Database remains disabled. The design preview contains fictional data only.</p><p><a href="/">Open unchanged Proposal F design preview</a></p><button id="permissions" type="button">Check Firebase workspace permissions</button><p id="permissionResult" role="status" aria-live="polite"></p><button id="connections" type="button">Check Firebase and Cloudinary connections</button><p id="connectionResult" role="status" aria-live="polite"></p><button id="again" type="button">Sign out of preview</button></div><small>Preview session expires within five minutes. No refresh token is retained. Signing out does not sign out your production CRM.</small></main>
<script nonce="${nonce}">(() => {'use strict'; const key=${key}; const el=id=>document.getElementById(id),form=el('login'),status=el('result'),button=el('submit');
el('permissions').addEventListener('click',async()=>{
 const b=el('permissions'),out=el('permissionResult');b.disabled=true;out.textContent='Checking read-only workspace metadata…';
 try{const r=await fetch('/api/auth',{method:'POST',headers:{'X-iCare-Action':'permission-check'},credentials:'same-origin',cache:'no-store',redirect:'error',referrerPolicy:'same-origin',signal:AbortSignal.timeout(40000)});const j=await r.json();if(!r.ok)throw Error(j.error||'Permission check unavailable.');
 out.textContent='Anonymous access: '+(j.anonymousDenied===true?'denied':'NOT verified')+'. Coach workspace manifest: '+(j.coachManifestCompatible===true?'readable and compatible':'NOT verified')+'. Other signed-in accounts still require isolation testing. Client records remain disabled.';
 }catch(e){out.textContent=e.message||'Permission check unavailable.';}finally{b.disabled=false;}
});
el('connections').addEventListener('click',async()=>{
 const b=el('connections'),out=el('connectionResult');b.disabled=true;out.textContent='Checking authenticated service connectivity…';
 try{const r=await fetch('/api/auth',{method:'POST',headers:{'X-iCare-Action':'connection-check'},credentials:'same-origin',cache:'no-store',redirect:'error',referrerPolicy:'same-origin',signal:AbortSignal.timeout(40000)});const j=await r.json();if(!r.ok)throw Error(j.error||'Connection check unavailable.');
 out.textContent='Firebase identity: '+(j.firebaseIdentityVerified===true?'verified':'NOT verified')+'. Cloudinary configuration: '+(j.cloudinaryConfigured===true?'present':'missing')+'. Cloudinary authenticated ping: '+(j.cloudinaryReachable===true?'passed':'NOT verified')+'. No client records or media were accessed.';
 }catch(e){out.textContent=e.message||'Connectivity check unavailable.';}finally{b.disabled=false;}
});
el('again').addEventListener('click',async()=>{el('again').disabled=true;try{const r=await fetch('/api/auth',{method:'POST',headers:{'X-iCare-Action':'signout'},credentials:'same-origin',cache:'no-store',redirect:'error',referrerPolicy:'same-origin'});if(!r.ok||!(await r.json()).signedOut)throw Error('Sign-out could not be confirmed.');location.replace('/api/auth');}catch(e){status.textContent=e.message;}finally{el('again').disabled=false;}});window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
form.addEventListener('submit',async e=>{e.preventDefault();if(button.disabled)return;button.disabled=true;status.textContent='Verifying with Firebase…';let password=el('password').value;el('password').value='';let token=null;try{
const auth=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key='+encodeURIComponent(key),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:el('email').value.trim(),password,returnSecureToken:true}),credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(20000)});password='';
if(!auth.ok)throw Error('Sign-in was not accepted. Check your credentials or Firebase sign-in configuration.');
let response=await auth.json();token=response.idToken;response=null;if(typeof token!=='string')throw Error('Additional sign-in verification may be required. No session was opened.');
const check=await fetch('/api/auth',{method:'POST',headers:{Authorization:'Bearer '+token},credentials:'same-origin',cache:'no-store',redirect:'error',referrerPolicy:'same-origin',signal:AbortSignal.timeout(20000)});token=null;const data=await check.json();if(!check.ok||data.verified!==true||data.databaseEnabled!==false)throw Error(data.error||'Coach permission verification failed.');
form.reset();status.textContent='Coach identity verified. Opening Proposal F…';location.replace('/');
}catch(e){status.textContent=e.message||'Verification unavailable.';}finally{password='';token=null;button.disabled=false;}});})();</script></body></html>`;
  return new Response(html,{headers:{...(!active?{'Set-Cookie':clearCookie}:{}),'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Permissions-Policy':'camera=(), microphone=(), geolocation=()','Content-Security-Policy':"default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'nonce-"+nonce+"'; connect-src 'self' https://identitytoolkit.googleapis.com; form-action 'none'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'"}});
}
export const onRequest=({request,env})=>handleAuth(request,env);

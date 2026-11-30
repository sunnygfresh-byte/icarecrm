// Development-only data boundary for the locked Proposal F client profile.
// Designed to be supplied ONLY by createSyncController's verified render callback.
// No database writes, live config, network, persistence or client-supplied target.
import {idValid,validPermissions} from '../../authorization/policy.mjs';
const safe=(v,max)=>typeof v==='string'&&v.length<=max;
const empty=()=>null;
export function projectOwnProfile(session,rows,target){
 if(session?.role!=='client'||session.identity?.emailVerified!==true||!idValid(session.identity.uid)||!idValid(session.clientId)||target!==session.clientId||!validPermissions(session.permissions)||session.permissions.viewProfile!==true)return empty();
 const list=rows?.profile;
 if(!Array.isArray(list)||list.length!==1)return empty();
 const p=list[0];
 if(!p||p.id!=='current'||p.clientId!==target||!safe(p.displayName,120)||!p.displayName.trim()||!safe(p.program,120)||!safe(p.startDate,10))return empty();
 // Do not forward contact email, private notes, attachments, raw rows or other clients.
 return Object.freeze({clientId:target,displayName:p.displayName,program:p.program,startDate:p.startDate});
}
// Binds only the existing native profile form, not the master HTML or CSS.
// No submit allowed in this first vertical slice. Email is not in the authorized
// profile record, so its demo value is removed rather than invented.
export function bindReadOnlyNativeProfile(form,profile){
 if(!form||form.getAttribute('data-form')!=='profile')throw Error('Approved native profile form required');
 const controls=Array.from(form.querySelectorAll('input,select,textarea,button'));
 for(const e of controls){
  e.disabled=true;
  if(e.tagName==='INPUT'){
   if(e.type==='checkbox'||e.type==='radio')e.checked=false;
   else if(e.type!=='button'&&e.type!=='submit'&&e.type!=='reset')e.value='';
  }else if(e.tagName==='TEXTAREA'||e.tagName==='SELECT')e.value='';
 }
 const name=form.querySelector('input[name="name"]'),email=form.querySelector('input[name="email"]');
 if(!name||!email)throw Error('Approved native profile fields missing');
 if(profile)name.value=profile.displayName;
 form.dataset.icareProfile=profile?'verified-read-only':'unavailable';
 // The host must suppress other fictional routes and remove the derived frame on
 // sign-out, scope changes or revocation; this function is not a security rule.
 return profile!==null;
}

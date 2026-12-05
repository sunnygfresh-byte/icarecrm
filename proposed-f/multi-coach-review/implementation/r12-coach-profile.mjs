import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
export function connectCoachProfile(directory,reference){
 const locked=readFileSync(reference,'utf8');
 assert.equal(createHash('sha256').update(locked).digest('hex'),'c1ac059bc18d09c3b6b289356800b91320c7a07e403360def7b99d172bed4289');
 const original=JSON.parse(locked.match(/<script id="coach-legacy" type="application\/json">([\s\S]*?)<\/script>/)[1]);
 const editor=original.match(/<form id="editorForm">[\s\S]*?<\/form>/)?.[0];assert(editor);
 const markup=editor.replace('<button type="button" id="editorDelete">Delete</button>','');
 const exact=(s,a,b)=>{assert.equal(s.split(a).length,2,'Profile integration anchor changed: '+a);return s.replace(a,()=>b);};
 const edit=(name,fn)=>{const p=join(directory,name);writeFileSync(p,fn(readFileSync(p,'utf8')));};
 edit('coach.js',s=>{
  s=exact(s,'case "setMessaging":',[
   'case "editProfile": {',
   ' if(s2.role!=="coach")throw Error("Access denied");',
   ' const command=profileEdit(input);',
   ' const record=doc(col(cid,"profile"),"current");',
   ' await runTransaction(db,async tx=>{',
   '  if(auth.currentUser?.uid!==s2.identity.uid||membership?.tenantId!==s2.identity.tenantId||membership?.role!=="coach")throw Error("Session changed");',
   '  const current=await tx.get(record);if(!current.exists())throw Error("Profile unavailable");',
   '  tx.update(record,profileChanges(command,current.data(),cid));',
   ' });return;',
   '}',
   'case "setMessaging":'].join('\n'));
  s=exact(s,'if (!Object.hasOwn(permissions, kind)) throw Error("Unknown action");',
   'if(kind==="editProfile"){if(s2.role!=="coach")throw Error("Access denied");permissions.editProfile=null;}\nif (!Object.hasOwn(permissions, kind)) throw Error("Unknown action");');
  s=exact(s,'"updateAppointment","editContact"].includes(kind)','"updateAppointment","editContact","editProfile"].includes(kind)');
  s=exact(s,'profile: ["displayName", "program", "startDate"]','profile: ["displayName", "program", "startDate", "durationWeeks", "pausedDays", "pauseStartDate", "programTimezone"]');
  return s+'\n'+readFileSync(new URL('r12-profile-domain.mjs',import.meta.url),'utf8');
 });
 edit('client.js',s=>exact(s,'profile: ["clientId", "displayName", "program", "startDate"]','profile: ["clientId", "displayName", "program", "startDate", "durationWeeks", "pausedDays", "pauseStartDate", "programTimezone"]'));
 edit('scoped-coach.html',s=>{
  const re=/(<script id="coach-app" type="application\/json">)([\s\S]*?)(<\/script>)/;assert(re.test(s));
  return s.replace(re,(_,a,b,c)=>{
   let code=JSON.parse(b);
   const additions=[
    'const profileTargets=new WeakMap();',
    'function openNativeProfile(){',
    ' const d=read(),row=d?.rows?.profile?.[0];if(!row)return;',
    ' openDetail("Edit client profile",'+JSON.stringify(markup)+');',
    ' const form=document.getElementById("editorForm"),body=form.querySelector("#editorBody");',
    ' form.dataset.scopedAction="editProfile";profileTargets.set(form,d.clientId);',
    ' for(const [name,label,max] of [["displayName","Display name",120],["program","Program",120],["startDate","Start date",10],["durationWeeks","Program duration (weeks)",3],["pausedDays","Previously paused days (enter 0 if none)",4],["pauseStartDate","Current pause start (optional)",10],["programTimezone","Program time zone (e.g. America/Toronto)",80]]){',
    '  const f=node("label",label,"field"),input=node("input");input.name=name;input.maxLength=max;input.value=String(row[name]??"");if(name==="startDate"||name==="pauseStartDate")input.type="date";if(name==="durationWeeks"||name==="pausedDays"){input.type="number";input.min=name==="durationWeeks"?"1":"0";input.max=name==="durationWeeks"?"520":"3650";input.step="1";}if(name==="displayName")input.required=true;f.append(input);body.append(f);',
    '  const old=node("input");old.type="hidden";old.name="expected"+name[0].toUpperCase()+name.slice(1);old.value=String(row[name]??"");form.append(old);',
    ' }',
    '}'
   ].join('\n');
   code=exact(code,'function show(){',additions+'\nfunction show(){');
   code=exact(code,'const rows=data.rows[kind];if(kind==="contact"','const rows=data.rows[kind];if(kind==="profile"&&selected==="clients"&&Array.isArray(rows)&&rows.length){const btn=node("button","Edit client profile","pill");btn.type="button";btn.dataset.r12Profile="1";card.append(btn);}if(kind==="contact"');
   code=exact(code,'if(t.dataset.r12Contact){','if(t.dataset.r12Profile){e.preventDefault();e.stopImmediatePropagation();openNativeProfile();return;}if(t.dataset.r12Contact){');
   code=exact(code,'(kind==="editContact"&&contactTargets.get(form)!==data.clientId)','(kind==="editContact"&&contactTargets.get(form)!==data.clientId)||(kind==="editProfile"&&profileTargets.get(form)!==data.clientId)');
   code=exact(code,'if(kind==="editContact"||Object.hasOwn(editorSpec,kind)','if(kind==="editProfile"||kind==="editContact"||Object.hasOwn(editorSpec,kind)');
   return a+JSON.stringify(code).replace(/</g,'\\u003c').replace(/>/g,'\\u003e')+c;
  });
 });
 console.log('Staged existing-client Coach profile editor with stale-value checks; browser verification required.');
}

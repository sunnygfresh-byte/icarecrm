import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
export function connectDashboardAdmin(directory){
 const edit=(name,fn)=>{const p=join(directory,name);writeFileSync(p,fn(readFileSync(p,'utf8')));};
 const exact=(s,a,b)=>{assert.equal(s.split(a).length,2,'Dashboard/admin anchor changed: '+a);return s.replace(a,()=>b);};
 const local=name=>readFileSync(new URL(name,import.meta.url),'utf8');
 const helpers=local('r12-dashboard-admin-domain.mjs').replaceAll('export function ','function ');
 edit('coach.js',s=>{
  s=exact(s,'"updateAppointment","editContact","editProfile"].includes(kind)','"updateAppointment","editContact","editProfile","setMessaging"].includes(kind)');
  s=exact(s,'const data = structuredClone(input);','const data = kind==="setMessaging"?messagingInput(structuredClone(input)):structuredClone(input);');
  const anchor='window.__icareScopedCoachWrite = async (source, cid, kind, input) => {';
  s=exact(s,anchor,local('r12-admin-bridge.js')+anchor);
  return s+'\n'+helpers;
 });
 edit('scoped-coach.html',s=>{
  const re=/(<script id="coach-app" type="application\/json">)([\s\S]*?)(<\/script>)/;
  assert(re.test(s));
  return s.replace(re,(_,a,b,c)=>{
   let js=JSON.parse(b);
   js=exact(js,'function show(){',helpers+'\n'+local('r12-dashboard-motion-ui.js')+'\n'+local('r12-dashboard-admin-ui.js')+'\nfunction show(){');
   js=exact(js,"root.append(node('h2','Coaching workspace · '+data.clientId));","if(selected==='home')dashboardSummary(data,root);else root.append(node('h2','Coaching workspace · '+data.clientId));");
   js=exact(js,"if(selected==='backups')root.append(node('p','Backup administration is unavailable in this synthetic view.'));","if(selected==='backups'){messagingSettings(data,root);root.append(node('p','Backup and restore remain operator-only.'));}");
   js=exact(js,'(kind==="editProfile"&&profileTargets.get(form)!==data.clientId)','(kind==="editProfile"&&profileTargets.get(form)!==data.clientId)||(kind==="setMessaging"&&adminTargets.get(form)!==data.clientId)');
   return a+JSON.stringify(js).replace(/</g,'\\u003c').replace(/>/g,'\\u003e')+c;
  });
 });
 console.log('Staged selected-client dashboard metrics and scoped communication administration; live browser verification pending.');
}

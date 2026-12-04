import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
export function connectReleaseModules(directory){
 const exact=(s,a,b)=>{assert.equal(s.split(a).length,2,'Release module anchor changed: '+a);return s.replace(a,()=>b);};
 const local=name=>readFileSync(new URL(name,import.meta.url),'utf8');
 const edit=(file,fn)=>{const p=join(directory,file);writeFileSync(p,fn(readFileSync(p,'utf8')));};
 const helpers=local('r12-media-admin-domain.mjs').replaceAll('export const ','const ').replaceAll('export function ','function ');
 edit('coach.js',s=>{
  s=exact(s,'case "setMessaging":',[
   'case "setR12MediaPermissions": {',
   ' if(s2.role!=="coach")throw Error("Access denied");',
   ' const command=r12MediaPermissionCommand(input);',
   ' const record=doc(col(cid,"permissions"),"current");',
   ' await runTransaction(db,async tx=>{',
   '  if(auth.currentUser?.uid!==s2.identity.uid||membership?.tenantId!==s2.identity.tenantId||membership?.role!=="coach")throw Error("Session changed");',
   '  const current=await tx.get(record);if(!current.exists())throw Error("Permissions unavailable");',
   '  const changes=r12MediaPermissionChanges(current.data(),command);if(Object.keys(changes).length)tx.update(record,changes);',
   ' });return;',
   '}',
   'case "setMessaging":'].join('\n'));
  s=exact(s,'if (!Object.hasOwn(permissions, kind)) throw Error("Unknown action");','if(kind==="setR12MediaPermissions"){if(s2.role!=="coach")throw Error("Access denied");permissions.setR12MediaPermissions=null;}\nif (!Object.hasOwn(permissions, kind)) throw Error("Unknown action");');
  s=exact(s,'"editProfile","setMessaging"].includes(kind)','"editProfile","setMessaging","setR12MediaPermissions"].includes(kind)');
  const anchor='window.__icareScopedCoachWrite = async (source, cid, kind, input) => {';
  s=exact(s,anchor,local('r12-media-admin-bridge.js')+anchor);
  return s+'\n'+helpers;
 });
 edit('scoped-coach.html',s=>{
  const re=/(<script id="coach-app" type="application\/json">)([\s\S]*?)(<\/script>)/;assert(re.test(s));
  return s.replace(re,(_,a,b,c)=>{
   let js=JSON.parse(b);
   js=exact(js,'function show(){',local('r12-media-admin-ui.js')+'\nfunction show(){');
   js=exact(js,'messagingSettings(data,root);','messagingSettings(data,root);r12MediaSettings(data,root);');
   js=exact(js,'(kind==="setMessaging"&&adminTargets.get(form)!==data.clientId)','(kind==="setMessaging"&&adminTargets.get(form)!==data.clientId)||(kind==="setR12MediaPermissions"&&mediaAdminTargets.get(form)!==data.clientId)');
   return a+JSON.stringify(js).replace(/</g,'\\u003c').replace(/>/g,'\\u003e')+c;
  });
 });
 edit('approved-client.html',s=>{
  const re=/(<script id="legacy" type="application\/json">)([\s\S]*?)(<\/script>)/;assert(re.test(s));
  return s.replace(re,(_,a,b,c)=>{
   const data=JSON.parse(b);
   for(const key of ['clientJourney','clientMonthJourney']){
    let js=data[key];assert.equal(typeof js,'string');
    const replacePage=(name,next,source)=>{
     const start=' pages.'+name+'=guard(',end=' pages.'+next+'=guard(';
     assert.equal(js.split(start).length,2);const i=js.indexOf(start),j=js.indexOf(end,i+start.length);assert(j>i);
     js=js.slice(0,i)+' '+source.trim()+'\n'+js.slice(j);
    };
    replacePage('home','calendar',local('r12-client-home.js'));
    replacePage('photos','nutrition',local('r12-client-media-page.js'));
    js=exact(js,"if(kind==='submitCheckin')input={...d,energy:Number(d.energy)};","if(kind==='submitCheckin')input={energy:Number(d.energy),reflection:typeof d.reflection==='string'?d.reflection:'',pain:new FormData(f).getAll('pain').filter(v=>typeof v==='string').join(', ')};");
    js=exact(js,'</head>','<style id="r12-connected-client-home">.r12-connected-client-hero{display:grid;grid-template-columns:minmax(0,1fr) minmax(88px,136px);align-items:center;gap:24px;padding:24px;border:1px solid #ad8d7a;border-radius:var(--radius-feature,24px);background:linear-gradient(110deg,#302522,#574035 52%,#745244);color:#fff8f2;min-height:192px;overflow-wrap:anywhere}.r12-connected-client-hero h2{font:italic 500 29px/1.1 Georgia,serif;color:inherit;margin:8px 0}.r12-connected-client-hero p,.r12-connected-client-hero small{color:inherit}.r12-connected-client-hero>span{text-align:center;font-size:12px}@media(max-width:480px){.r12-connected-client-hero{grid-template-columns:minmax(0,1fr);gap:8px;padding:16px;min-height:0}.r12-connected-client-hero>span{text-align:left}}</style></head>');
    data[key]=js;
   }
   return a+JSON.stringify(data).replace(/</g,'\\u003c').replace(/>/g,'\\u003e')+c;
  });
 });
 console.log('Staged Client home data bindings, private media-only upload interface and scoped Coach media administration.');
}

import {cpSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const [source,oldRules,output,newRules]=process.argv.slice(2);
const domain=readFileSync(new URL('r12-coach-records.mjs',import.meta.url),'utf8');
const exact=(s,a,b)=>{
  assert.equal(s.split(a).length,2,'Expected one integration anchor');
  return s.replace(a,()=>b);
};
cpSync(source,output,{recursive:true,errorOnExist:true,force:false});
function edit(file,fn){
  const name=join(output,file);
  writeFileSync(name,fn(readFileSync(name,'utf8')));
}
edit('coach.js',s=>{
  const start=s.indexOf('      case "createProgram":');
  const end=s.indexOf('      case "setMessaging":',start);
  assert(start>=0 && end>start && start===s.lastIndexOf('      case "createProgram":'));
  s=s.slice(0,start)+`      case "createProgram": case "createWorkout": case "createAppointment":
      case "updateProgram": case "updateWorkout": case "updateAppointment": {
        if(s2.role!=="coach")throw Error("Access denied");
        const command=coachRecordCommand(kind,input);
        const record=command.id?doc(col(cid,command.collection),command.id):doc(col(cid,command.collection));
        await runTransaction(db,async tx=>{
          if(auth.currentUser?.uid!==s2.identity.uid||membership?.tenantId!==s2.identity.tenantId||membership?.role!=="coach")throw Error("Session changed");
          if(command.id){
            const current=await tx.get(record);
            if(!current.exists())throw Error("Record unavailable");
            tx.update(record,{...coachRecordUpdate(command,current.data(),cid),updatedAt:serverTimestamp()});
          }else{
            tx.set(record,{...command.fields,clientId:cid,createdByUid:s2.identity.uid,createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
          }
        });
        return record.id;
      }
`+s.slice(end);
  s=exact(s,'["createProgram","createWorkout","createAppointment"]','["createProgram","createWorkout","createAppointment","updateProgram","updateWorkout","updateAppointment"]');
  s=exact(s,'"logTraining","createProgram","createWorkout","createAppointment"].includes(kind)',
    '"logTraining","createProgram","createWorkout","createAppointment","updateProgram","updateWorkout","updateAppointment"].includes(kind)');
  const startFields=s.indexOf('var nativeFields = ');
  const endFields=s.indexOf(';',startFields);
  assert(startFields>=0&&endFields>startFields);
  let fields=s.slice(startFields,endFields);
  fields=fields.replace('programs: ["title"]','programs: ["title","id","editorOrigin","revision"]')
    .replace('workouts: ["id", "title"]','workouts: ["id","title","editorOrigin","revision"]')
    .replace('calendar: ["title", "date", "time"]','calendar: ["title","date","time","id","editorOrigin","revision"]');
  return s.slice(0,startFields)+fields+s.slice(endFields)+'\n'+domain;
});
edit('scoped-coach.html',html=>{
  const re=/(<script id="coach-app" type="application\/json">)([\s\S]*?)(<\/script>)/;
  assert(re.test(html));
  return html.replace(re,(_,a,b,c)=>{
    let js=JSON.parse(b);
    js=exact(js,'function openNativeEditor(action){',`const editorUpdates={createProgram:'updateProgram',createWorkout:'updateWorkout',createAppointment:'updateAppointment'};
 const editorsByButton=new WeakMap(),editorTargets=new WeakMap();
 function openNativeEditor(action,row){`);
    js=exact(js,'form.dataset.scopedAction=action;',`form.dataset.scopedAction=row?editorUpdates[action]:action;
  editorTargets.set(form,read().clientId);
  if(row){
   for(const name of ['id','revision']){const field=node('input');field.type='hidden';field.name=name;field.value=String(row[name]);form.append(field);}
  }`);
    js=exact(js,"if(type==='text')input.maxLength=120;","if(type==='text')input.maxLength=120;if(row)input.value=row[name]??'';");
    js=exact(js,"card.append(item);}","if(editorChannels[kind]&&row.editorOrigin==='r12-coach-editor'&&Number.isSafeInteger(row.revision)&&typeof row.id==='string'){const edit=node('button','Edit','pill');edit.type='button';edit.dataset.r12Editor=editorChannels[kind];edit.setAttribute('aria-label','Edit '+row.title);editorsByButton.set(edit,row);item.append(edit);}card.append(item);}");
    js=exact(js,"if(kind==='send'&&fields.get('client')!==data.clientId)return;const input=kind==='send'?{text:fields.get('entry')}:Object.fromEntries(fields);",
      "if(kind==='send'&&fields.get('client')!==data.clientId)return;const input=kind==='send'?{text:fields.get('entry')}:Object.fromEntries(fields);if(kind.startsWith('update'))input.revision=Number(input.revision);");
    js=exact(js,'openNativeEditor(t.dataset.r12Editor);','openNativeEditor(t.dataset.r12Editor,editorsByButton.get(t));');
    js=exact(js,"if(kind==='send'&&fields.get('client')!==data.clientId)return;","if((Object.hasOwn(editorSpec,kind)||Object.values(editorUpdates).includes(kind))&&editorTargets.get(form)!==data.clientId)return;if(kind==='send'&&fields.get('client')!==data.clientId)return;");
    js=exact(js,"if(Object.hasOwn(editorSpec,kind))document.getElementById('detail').close();","if(Object.hasOwn(editorSpec,kind)||Object.values(editorUpdates).includes(kind))document.getElementById('detail').close();");
    return a+JSON.stringify(js).replace(/</g,'\\u003c').replace(/>/g,'\\u003e')+c;
  });
});
const before=readFileSync(oldRules,'utf8');
const tenant=before.lastIndexOf('  match /icareV4Tenants/{tenantId} {');
assert(tenant>0);
let tenantRules=before.slice(tenant);
tenantRules=exact(tenantRules,"request.resource.data.keys().hasOnly(['clientId','displayName','program','startDate'])","request.resource.data.keys().hasOnly(['clientId','displayName','program','startDate','durationWeeks','pausedDays','pauseStartDate','programTimezone']) && (!request.resource.data.keys().hasAny(['durationWeeks','pausedDays','pauseStartDate','programTimezone']) || (request.resource.data.keys().hasAll(['durationWeeks','pausedDays','pauseStartDate','programTimezone']) && request.resource.data.program.size() > 0 && request.resource.data.startDate.matches('^[0-9]{4}-[0-9]{2}-[0-9]{2}$') && request.resource.data.durationWeeks is int && request.resource.data.durationWeeks >= 1 && request.resource.data.durationWeeks <= 520 && request.resource.data.pausedDays is int && request.resource.data.pausedDays >= 0 && request.resource.data.pausedDays <= 3650 && request.resource.data.pauseStartDate is string && (request.resource.data.pauseStartDate == '' || request.resource.data.pauseStartDate.matches('^[0-9]{4}-[0-9]{2}-[0-9]{2}$')) && request.resource.data.programTimezone is string && request.resource.data.programTimezone.size() > 0 && request.resource.data.programTimezone.size() <= 80))");
const helpers=`
  function r12Managed(data) { return data.get('editorOrigin','') == 'r12-coach-editor'; }
  function r12RecordShape(data,cid,calendar) {
   return data.keys().hasAll(['title','editorOrigin','revision','clientId','createdByUid','createdAt','updatedAt'])
     && data.keys().hasOnly(calendar?['title','editorOrigin','revision','clientId','createdByUid','createdAt','updatedAt','date','time']:['title','editorOrigin','revision','clientId','createdByUid','createdAt','updatedAt'])
     && data.title is string && data.title.size() > 0 && data.title.size() <= 120
     && data.clientId == cid && data.revision is int && data.revision > 0
     && data.updatedAt == request.time && data.createdAt is timestamp
     && (!calendar || (data.date is string && data.date.matches('^[0-9]{4}-[0-9]{2}-[0-9]{2}$') && data.time is string && data.time.matches('^([01][0-9]|2[0-3]):[0-5][0-9]$')));
  }
  function r12Create(cid,calendar) {
   let data = request.resource.data;
   return !r12Managed(data) || (r12RecordShape(data,cid,calendar) && data.revision == 1 && data.createdAt == request.time && data.createdByUid == request.auth.uid);
  }
  function r12Update(cid,calendar) {
   let data = request.resource.data;
   return (!r12Managed(resource.data) && !r12Managed(data)) ||
     (r12Managed(resource.data) && r12Managed(data) && r12RecordShape(data,cid,calendar) &&
      data.revision == resource.data.revision + 1 &&
      data.diff(resource.data).affectedKeys().hasOnly(['title','date','time','revision','updatedAt']));
  }
`;
tenantRules=exact(tenantRules,'  match /clients/{cid}/programs/',helpers+'  match /clients/{cid}/programs/');
for(const [kind,parameter] of [['programs','assignmentId'],['workouts','workoutId'],['calendar','eventId']]){
  const block=new RegExp('(match /clients/\\{cid\\}/'+kind+'/\\{'+parameter+'\\} \\{[\\s\\S]*?)allow create, update: if coach\\(\\);');
  assert(block.test(tenantRules));
  const isCalendar=String(kind==='calendar');
  tenantRules=tenantRules.replace(block,(_,start)=>start+'allow create: if coach() && r12Create(cid,'+isCalendar+');\n   allow update: if coach() && r12Update(cid,'+isCalendar+');');
}
writeFileSync(newRules,before.slice(0,tenant)+tenantRules,{flag:'wx'});
console.log('Staged native edits with optimistic revisions and managed-record rules.');


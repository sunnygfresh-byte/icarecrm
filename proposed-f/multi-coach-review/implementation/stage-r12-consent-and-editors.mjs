import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

const [root,locked,previousRules,outRules]=process.argv.slice(2);
const local=file=>readFileSync(new URL(file,import.meta.url),'utf8');
const template=readFileSync(locked,'utf8');
assert.equal(createHash('sha256').update(template).digest('hex'),'c1ac059bc18d09c3b6b289356800b91320c7a07e403360def7b99d172bed4289');
const original=JSON.parse(template.match(/<script id="coach-legacy" type="application\/json">([\s\S]*?)<\/script>/)[1]);
const editor=original.match(/<form id="editorForm">[\s\S]*?<\/form>/)?.[0];
assert(editor,'Approved editor template missing');
const exact=(s,a,b)=>{
  if(s.split(a).length!==2)throw Error('Unexpected integration anchor: '+a);
  return s.replace(a,()=>b);
};
function edit(file,fn){
  const path=join(root,file);
  writeFileSync(path,fn(readFileSync(path,'utf8')));
}
const mediaCode=local('multi-native-media.js').trimEnd();
for(const role of ['coach','client']){
  edit(role+'.js',s=>{
    const start=s.lastIndexOf('function mountNativeMedia(');
    assert(start>=0,'Missing media mount hook');
    return s.slice(0,start)+mediaCode+'\n';
  });
}
const actions={
  createProgram:{title:'Add program',collection:'programs'},
  createWorkout:{title:'Add workout',collection:'workouts'},
  createAppointment:{title:'Add appointment',collection:'calendar'}
};
edit('coach.js',s=>{
  s=exact(s,'case "setMessaging":',`case "createProgram":
      case "createWorkout":
      case "createAppointment": {
        if (s2.role !== "coach") throw Error("Access denied");
        const allowed = ${JSON.stringify(actions)};
        const title = typeof input.title === "string" ? input.title.trim() : "";
        if (!title || title.length > 120) throw Error("Invalid title");
        fields = {title};
        if (kind === "createAppointment") {
          if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(input.date) ||
              !/^([01]\\d|2[0-3]):[0-5]\\d$/.test(input.time)) throw Error("Invalid appointment");
          const parsed = new Date(input.date+"T00:00:00Z");
          if (isNaN(parsed.getTime()) || parsed.toISOString().slice(0,10) !== input.date) throw Error("Invalid date");
          fields = {...fields,date:input.date,time:input.time};
        }
        name4 = allowed[kind].collection;
        break;
      }
      case "setMessaging":`);
  s=exact(s,'if (!Object.hasOwn(permissions, kind)) throw Error("Unknown action");',
    'for(const action of ["createProgram","createWorkout","createAppointment"]){if(kind===action&&s2.role!=="coach")throw Error("Access denied");permissions[action]=null;}\n    if (!Object.hasOwn(permissions, kind)) throw Error("Unknown action");');
  return exact(s,'["send", "submitNote", "reviewCheckin", "recordWeight", "logTraining"].includes(kind)',
    '["send", "submitNote", "reviewCheckin", "recordWeight", "logTraining","createProgram","createWorkout","createAppointment"].includes(kind)');
});
edit('scoped-coach.html',html=>{
  const pattern=/(<script id="coach-app" type="application\/json">)([\s\S]*?)(<\/script>)/;
  assert(pattern.test(html),'Locked coach shell missing');
  return html.replace(pattern,(_,a,b,c)=>{
    let js=JSON.parse(b);
    const markup=editor.replace('<button type="button" id="editorDelete">Delete</button>','');
    const controls=`const editorSpec=${JSON.stringify(actions)};
 const editorChannels={programs:'createProgram',workouts:'createWorkout',calendar:'createAppointment'};
 function openNativeEditor(action){
  if(!Object.hasOwn(editorSpec,action)||!read())return;
  openDetail(editorSpec[action].title,${JSON.stringify(markup)});
  const form=document.getElementById('editorForm');
  const body=form.querySelector('#editorBody');
  form.dataset.scopedAction=action;
  const appendField=(name,label,type)=>{
   const field=node('label',label,'field');
   const input=node('input');input.type=type;input.name=name;input.required=true;
   if(type==='text')input.maxLength=120;
   field.append(input);body.append(field);
  };
  appendField('title','Title','text');
  if(action==='createAppointment'){appendField('date','Date','date');appendField('time','Time','time');}
 }
 `;
    js=exact(js,'function show(){',controls+'function show(){');
    js=exact(js,"const card=node('section',undefined,'card');card.append(node('h3',labels[kind]));",
      "const card=node('section',undefined,'card');card.append(node('h3',labels[kind]));if(editorChannels[kind]){const action=editorChannels[kind];const btn=node('button',editorSpec[action].title,'pill');btn.type='button';btn.dataset.r12Editor=action;card.append(btn);}");
    js=exact(js,"const form=t.closest('form[data-scoped-action]');",
      "if(t.dataset.r12Editor){e.preventDefault();e.stopImmediatePropagation();openNativeEditor(t.dataset.r12Editor);return;}const form=t.closest('form[data-scoped-action]');");
    js=exact(js,"host.__icareScopedCoachStatus(window,'Native coach save confirmed');","host.__icareScopedCoachStatus(window,'Native coach save confirmed');if(Object.hasOwn(editorSpec,kind))document.getElementById('detail').close();");
    return a+JSON.stringify(js).replace(/</g,'\\u003c').replace(/>/g,'\\u003e')+c;
  });
});
const current=readFileSync(previousRules,'utf8');
const anchor="  match /clients/{cid}/permissions/current {";
const index=current.lastIndexOf(anchor);
assert(current.indexOf('match /icareV4Tenants/{tenantId}')<index&&index>=0);
const candidate=current.slice(0,index)+local('r12-media-consent.rules.fragment')+current.slice(index);
writeFileSync(outRules,candidate,{flag:'wx'});
console.log('Staged three Coach editors and additive client media consent integration.');


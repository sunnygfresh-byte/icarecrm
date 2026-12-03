import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
export function connectCoachContact(directory,reference){
 const locked=readFileSync(reference,'utf8');
 assert.equal(createHash('sha256').update(locked).digest('hex'),'c1ac059bc18d09c3b6b289356800b91320c7a07e403360def7b99d172bed4289');
 const source=JSON.parse(locked.match(/<script id="coach-legacy" type="application\/json">([\s\S]*?)<\/script>/)[1]);
 const editor=source.match(/<form id="editorForm">[\s\S]*?<\/form>/)?.[0];
 assert(editor);
 const markup=editor.replace('<button type="button" id="editorDelete">Delete</button>','');
 const exact=(s,a,b)=>{assert.equal(s.split(a).length,2,'Contact integration anchor changed: '+a);return s.replace(a,()=>b);};
 const edit=(name,fn)=>{const p=join(directory,name);writeFileSync(p,fn(readFileSync(p,'utf8')));};
 // Use the existing authenticated controller, strict editContact adapter and current rules.
 edit('coach.js',s=>exact(s,'"updateWorkout","updateAppointment"].includes(kind)','"updateWorkout","updateAppointment","editContact"].includes(kind)'));
 edit('scoped-coach.html',s=>{
  const re=/(<script id="coach-app" type="application\/json">)([\s\S]*?)(<\/script>)/;
  assert(re.test(s));
  return s.replace(re,(_,a,b,c)=>{
   let code=JSON.parse(b);
   const additions=[
    'const contactTargets=new WeakMap();',
    'function openNativeContact(){',
    ' const d=read();if(!d||!Array.isArray(d.rows.contact))return;',
    ' openDetail("Edit contact details",'+JSON.stringify(markup)+');',
    ' const form=document.getElementById("editorForm"),body=form.querySelector("#editorBody");',
    ' form.dataset.scopedAction="editContact";contactTargets.set(form,d.clientId);',
    ' const current=d.rows.contact[0]||{};',
    ' for(const [name,label,limit] of [["phone","Phone",40],["goal","Goal",1000]]){',
    '  const field=node("label",label,"field"),input=node(name==="goal"?"textarea":"input");',
    '  input.name=name;input.maxLength=limit;if(name==="phone")input.type="tel";input.value=current[name]||"";field.append(input);body.append(field);',
    ' }',
    '}'
   ].join('\n');
   code=exact(code,'function show(){',additions+'\nfunction show(){');
   code=exact(code,'const rows=data.rows[kind];if(!Array.isArray(rows))','const rows=data.rows[kind];if(kind==="contact"&&Array.isArray(rows)){const btn=node("button","Edit contact details","pill");btn.type="button";btn.dataset.r12Contact="1";card.append(btn);}if(!Array.isArray(rows))');
   code=exact(code,'if(t.dataset.r12Editor){','if(t.dataset.r12Contact){e.preventDefault();e.stopImmediatePropagation();openNativeContact();return;}if(t.dataset.r12Editor){');
   code=exact(code,'const data=read();if(!data)return;','const data=read();if(!data||(kind==="editContact"&&contactTargets.get(form)!==data.clientId))return;');
   code=exact(code,'if(Object.hasOwn(editorSpec,kind)||Object.values(editorUpdates).includes(kind))','if(kind==="editContact"||Object.hasOwn(editorSpec,kind)||Object.values(editorUpdates).includes(kind))');
   return a+JSON.stringify(code).replace(/</g,'\\u003c').replace(/>/g,'\\u003e')+c;
  });
 });
 console.log('Staged scoped native Coach contact editor. Live browser verification still required.');
}
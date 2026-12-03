import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
// Guard ordinary Coach forms as well as the native editors. A pending save
// must not keep the previous client's rendered records visible after a switch.
export function connectSessionGuards(directory){
 const path=join(directory,'scoped-coach.html'),html=readFileSync(path,'utf8');
 const re=/(<script id="coach-app" type="application\/json">)([\s\S]*?)(<\/script>)/;
 assert(re.test(html));
 const exact=(s,a,b)=>{assert.equal(s.split(a).length,2,'Session guard integration anchor '+a);return s.replace(a,()=>b);};
 const next=html.replace(re,(_,a,b,c)=>{
  let js=JSON.parse(b);
  js=exact(js,'function formFor(kind,label,fields){','const ordinaryTargets=new WeakMap();let lastRenderedClient=null;\n function formFor(kind,label,fields){');
  js=exact(js,"const form=node('form');form.dataset.scopedAction=kind;","const form=node('form');form.dataset.scopedAction=kind;ordinaryTargets.set(form,read()?.clientId??null);");
  js=exact(js,'if(data&&root.querySelector(\'form[data-pending="1"]\'))return;',[
   'const nextClient=data?.clientId??null;',
   'if(nextClient!==lastRenderedClient){document.getElementById("detail")?.close();lastRenderedClient=nextClient;}',
   'else if(data&&root.querySelector(\'form[data-pending="1"]\'))return;'
  ].join('\n  '));
  js=exact(js,'root.replaceChildren();document.body.dataset.scopedRoute=selected;',"root.replaceChildren();document.body.dataset.scopedRoute=selected;delete document.body.dataset.scopedClient;if(data)document.body.dataset.scopedClient=data.clientId;");
  js=exact(js,'const data=read();if(!data||','const data=read();if(!data||(ordinaryTargets.has(form)&&ordinaryTargets.get(form)!==data.clientId)||');
  js=exact(js,"host.__icareScopedCoachStatus(window,'Native coach save confirmed');","if(read()?.clientId!==data.clientId)return;host.__icareScopedCoachStatus(window,'Native coach save confirmed');");
  js=exact(js,"catch{host.__icareScopedCoachStatus?.(window,'Native coach save not confirmed');}","catch{if(read()?.clientId===data.clientId)host.__icareScopedCoachStatus?.(window,'Native coach save not confirmed');}");
  return a+JSON.stringify(js).replace(/</g,'\\u003c').replace(/>/g,'\\u003e')+c;
 });
 writeFileSync(path,next);
 console.log('Staged ordinary form client guards, cross-client pending-state teardown and stale save status suppression.');
}

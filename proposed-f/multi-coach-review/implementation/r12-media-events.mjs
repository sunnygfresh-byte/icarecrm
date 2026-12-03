import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
export function connectMediaEvents(directory){
 const edit=(name,fn)=>{const p=join(directory,name);writeFileSync(p,fn(readFileSync(p,'utf8')));};
 const exact=(s,a,b)=>{assert.equal(s.split(a).length,2,'Media event anchor changed: '+a);return s.replace(a,()=>b);};
 const guard="if(e.target?.closest?.('[data-private-media]'))return;";
 const coach=code=>{
  code=exact(code,"window.addEventListener('click',e=>{","window.addEventListener('click',e=>{"+guard);
  return exact(code,"window.addEventListener('submit',e=>{","window.addEventListener('submit',e=>{"+guard);
 };
 edit('scoped-coach.html',html=>{
  const re=/(<script id="coach-app" type="application\/json">)([\s\S]*?)(<\/script>)/;
  assert(re.test(html));return html.replace(re,(_,a,b,c)=>a+JSON.stringify(coach(JSON.parse(b))).replace(/</g,'\\u003c').replace(/>/g,'\\u003e')+c);
 });
 edit('approved-client.html',html=>{
  const re=/(<script id="legacy" type="application\/json">)([\s\S]*?)(<\/script>)/;
  assert(re.test(html));return html.replace(re,(_,a,b,c)=>{
   const data=JSON.parse(b);
   for(const key of ['clientJourney','clientMonthJourney']){
    let code=data[key];assert.equal(typeof code,'string');
    // Select only the connected client's event listener, not unrelated preview handlers.
    const click="document.addEventListener('click',e=>{\n  const t=e.target.closest('button,a,[data-action],[data-page]');";
    const submit="document.addEventListener('submit',async e=>{\n  e.preventDefault();e.stopImmediatePropagation();";
    code=exact(code,click,"document.addEventListener('click',e=>{"+guard+"\n  const t=e.target.closest('button,a,[data-action],[data-page]');");
    code=exact(code,submit,"document.addEventListener('submit',async e=>{"+guard+"\n  e.preventDefault();e.stopImmediatePropagation();");
    data[key]=code;
   }
   return a+JSON.stringify(data).replace(/</g,'\\u003c').replace(/>/g,'\\u003e')+c;
  });
 });
 console.log('Staged private media click and submit event routing for both portals.');
}

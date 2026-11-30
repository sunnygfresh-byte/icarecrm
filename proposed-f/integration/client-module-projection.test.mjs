
import test from 'node:test';
import assert from 'node:assert/strict';
import {projectClientProfile} from './client-profile-projection.mjs';
import {renderProfileReview} from './client-profile-page.mjs';
const a={id:'a',name:'Selected',email:'private-contact@example.invalid',phone:'',program:'Strength',goal:'',startDate:'',status:'Active',health:'On track',support:'Supported',photoConsent:'Declined'};
const row=(id,clientId,extra)=>({id,clientId,date:'2026-01-01',...extra});
const state={schemaVersion:1,clients:[a,{...a,id:'b',name:'OTHER_CLIENT'}],events:[row('e1','a',{title:'Selected appointment',details:'Saved details'}),row('e2','b',{title:'OTHER_EVENT'})],notes:[row('n1','a',{title:'Selected note',body:'<img src=x onerror=alert(1)>'}),row('n2','b',{title:'OTHER_NOTE'})],resources:[row('r1','a',{title:'Selected attachment',filename:'test.pdf',data:'PRIVATE_BYTES',url:'PRIVATE_URL',cloudCopy:{asset:'PRIVATE_ASSET'}}),row('r2','b',{title:'OTHER_RESOURCE'})],progress:[row('p1','a',{weight:0,waist:null,wins:'Selected wins'}),row('p2','b',{wins:'OTHER_PROGRESS'})],forms:[row('f1','a',{title:'Selected form',answers:{question:'Selected answer'}}),row('f2','b',{title:'OTHER_FORM',answers:{}})],training:{a:{logs:{'1-0':{status:'Complete',notes:'Selected log',e0s0d:false}},assess:{balance:'Selected assessment'}},b:{logs:{'1-0':{status:'Complete',notes:'OTHER_TRAINING'}},assess:{}}}};
const context={mode:'light',reference:'a'.repeat(64)};
test('all module projections are scoped, inert, read-only and omit unselected data',()=>{
 const before=JSON.stringify(state);
 for(const [module,expected] of Object.entries({events:'Selected appointment',notes:'Selected note',resources:'Selected attachment',progress:'Selected wins',forms:'Selected answer',training:'Selected log'})){
  const p=projectClientProfile(state,'a',module);
  const html=renderProfileReview(p,context);
  assert.match(html,new RegExp(expected));assert.doesNotMatch(html,/OTHER_|PRIVATE_|private-contact@example.invalid|<img|<form|<input|<iframe/);
  if(module==='notes')assert.match(html,/&lt;img/);
  if(module==='training')assert.match(html,/>No</);
  if(module==='progress')assert.match(html,/>0</);
 }
 assert.equal(JSON.stringify(state),before);
 assert.throws(()=>projectClientProfile(state,'a','constructor'));
 assert.equal(projectClientProfile(state,'missing','notes'),null);
 const invalid=structuredClone(state);invalid.notes[0].clientId='unknown';assert.throws(()=>projectClientProfile(invalid,'a','notes'));
});

test('legacy program schedule is derived for selected client, uses saved status, and does not write',()=>{
 const s=structuredClone(state);s.clients[0].program='Stronger 50+';s.clients[0].startDate='2026-01-05';s.progress[0].week=1;
 const before=JSON.stringify(s),p=projectClientProfile(s,'a','events');
 assert.equal(p.records.length,97);
 const find=t=>p.records.find(r=>r.title===t);
 assert.deepEqual(find('W1 · Lower A').fields.find(x=>x[0]==='Date'),['Date','2026-01-05']);
 assert.deepEqual(find('W1 · Lower A').fields.find(x=>x[0]==='Status'),['Status','Complete']);
 assert.deepEqual(find('Week 1 check-in').fields.find(x=>x[0]==='Status'),['Status','Complete']);
 assert.deepEqual(find('Week 16 review').fields.find(x=>x[0]==='Date'),['Date','2026-04-26']);
 assert.doesNotMatch(JSON.stringify(p),/OTHER_EVENT/);
 assert.equal(JSON.stringify(s),before);
});

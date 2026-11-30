import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareCoachEdit,prepareCoachCreate,prepareCoachAttachment} from './offline-coach-edit.mjs';
import {encodeWorkspace,decodeWorkspace,checkRevision} from '../../firebase-sync.mjs';
const a={id:'a',name:'Synthetic A',email:'a@example.invalid',phone:'',program:'Strength',goal:'',startDate:'',status:'Active',health:'On track',support:'Supported',photoConsent:'Declined'};
const state={schemaVersion:1,clients:[a,{...a,id:'b',name:'Synthetic B'}],events:[{id:'e1',clientId:'a',title:'Appointment',date:'2026-01-01',status:'Scheduled'}],notes:[{id:'n1',clientId:'a',title:'A note',body:'Old'},{id:'n2',clientId:'b',title:'B note',body:'Unchanged'}],resources:[],progress:[],forms:[],training:{}};
const args={state,actualRevision:'r1',expectedRevision:'r1',actor:{role:'coach',uid:'coach-test'},coachUid:'coach-test',clientId:'a',module:'notes',recordId:'n1',patch:{body:'New'}};
test('offline edit preserves input and other clients; workspace round trips',()=>{
 const before=structuredClone(state),out=prepareCoachEdit(args);
 assert.deepEqual(state,before);assert.equal(out.next.notes[0].body,'New');assert.deepEqual(out.next.notes[1],state.notes[1]);
 const encoded=encodeWorkspace(out.next);assert.equal(out.byteLength,encoded.byteLength);
 assert.deepEqual(decodeWorkspace(encoded.chunks,{format:1,revision:'r2',count:encoded.chunks.length,byteLength:encoded.byteLength}),out.next);
 const event=prepareCoachEdit({...args,module:'events',recordId:'e1',patch:{details:'Updated'}});assert.equal(event.next.events[0].details,'Updated');
});
test('wrong identities, cross-client records and unsupported fields fail closed',()=>{
 for(const change of [{actor:{role:'client',uid:'coach-test'}},{actor:{role:'coach',uid:'other'}},{actor:null},{clientId:'b'},{recordId:'n2'},{module:'resources'},{patch:{clientId:'b'}},{patch:{id:'x'}},{patch:{body:123}},{patch:{}},{patch:JSON.parse('{"__proto__":"x"}')}])assert.throws(()=>prepareCoachEdit({...args,...change}));
 assert.equal(state.notes[0].body,'Old');
});
test('two synthetic devices cannot blindly overwrite a newer revision',()=>{
 const first=prepareCoachEdit(args);
 assert.throws(()=>prepareCoachEdit({...args,state:first.next,actualRevision:'r2'}),{code:'crm/conflict'});
 assert.throws(()=>checkRevision('r2','r1'),{code:'crm/conflict'});
 assert.throws(()=>prepareCoachEdit({...args,actualRevision:null}));
 const second=prepareCoachEdit({...args,state:first.next,actualRevision:'r2',expectedRevision:'r2',patch:{title:'Second edit'}});
 assert.equal(second.next.notes[0].body,'New');assert.equal(second.next.notes[0].title,'Second edit');
});

test('invalid appointment times, status and empty titles cannot be saved',()=>{
 for(const patch of [{time:'25:00'},{status:'Invalid'},{title:'  '},{time:123}])assert.throws(()=>prepareCoachEdit({...args,module:'events',recordId:'e1',patch}));
 assert.equal(prepareCoachEdit({...args,module:'events',recordId:'e1',patch:{time:'09:30',status:'Complete'}}).next.events[0].time,'09:30');
});

test('profile, progress and form edits preserve original, unselected records and protected fields',()=>{
 const s=structuredClone(state);
 s.progress=[{id:'p1',clientId:'a',date:'2026-01-01',weight:70,weightUnit:'kg'}];
 s.forms=[{id:'f1',clientId:'a',date:'2026-01-01',title:'Check-in',status:'Received',answers:{original:'preserve'}}];
 const before=JSON.stringify(s);
 const edit=(module,recordId,patch)=>prepareCoachEdit({...args,state:s,module,recordId,patch}).next;
 assert.equal(edit('clients','a',{phone:'555-0100'}).clients[0].phone,'555-0100');
 assert.equal(edit('progress','p1',{weight:72.5}).progress[0].weight,72.5);
 assert.deepEqual(edit('forms','f1',{status:'Reviewed'}).forms[0].answers,{original:'preserve'});
 for(const [m,r,p] of [['clients','a',{photoConsent:'Granted'}],['clients','b',{name:'Other'}],['progress','p1',{weight:-1}],['progress','p1',{sleep:25}],['forms','f1',{answers:{}}]])assert.throws(()=>edit(m,r,p));
 assert.equal(JSON.stringify(s),before);
});
test('append-only note and attachment candidates enforce ownership, type, consent and workspace capacity',()=>{
 const at='2026-01-01T00:00:00Z',p={...args,recordId:'new-note',module:'notes',patch:{title:'New note',body:'Synthetic',category:'General',date:'2026-01-01'},at};
 const note=prepareCoachCreate(p).next;
 assert.equal(note.notes.length,state.notes.length+1);
 assert.throws(()=>prepareCoachCreate({...p,recordId:'n1'}));
 const f={...args,state:note,recordId:'new-file',parentModule:'notes',parentId:'new-note',filename:'file.pdf',mime:'application/pdf',bytes:new TextEncoder().encode('%PDF-1.4 synthetic'),at};
 const next=prepareCoachAttachment(f).next;
 assert.equal(next.resources[0].noteId,'new-note');assert.equal(next.resources[0].clientId,'a');
 assert.equal(atob(next.resources[0].data),'%PDF-1.4 synthetic');
 for(const x of [{parentId:'n2'},{recordId:'n1'},{filename:'../file.pdf'},{filename:'file.html'},{bytes:new Uint8Array([1,2,3])},{filename:'photo.jpg',mime:'image/jpeg',bytes:new Uint8Array([255,216,255])}])assert.throws(()=>prepareCoachAttachment({...f,...x}));
 assert.equal(note.resources.length,0);assert.equal(state.resources.length,0);
});

test('create complete progress and empty-answer form without touching existing records or permissions',()=>{
 const at='2026-01-01T00:00:00Z',progress={date:'2026-01-01',week:1,weight:73.4,weightUnit:'kg',waist:null,chest:null,hips:null,arm:null,thigh:null,adherence:90,sleep:8,energy:7,wins:'Synthetic',barriers:'',review:'',nextSteps:''};
 const form={date:'2026-01-01',title:'New check-in',type:'Weekly check-in',status:'Pending',summary:''};
 const a=prepareCoachCreate({...args,recordId:'new-progress',module:'progress',patch:progress,at}).next;
 const b=prepareCoachCreate({...args,state:a,recordId:'new-form',module:'forms',patch:form,at}).next;
 assert.equal(b.progress[0].weight,73.4);assert.deepEqual(b.forms[0].answers,{});assert.deepEqual(b.clients,state.clients);
 assert.throws(()=>prepareCoachCreate({...args,recordId:'bad',module:'progress',patch:{...progress,weight:-1},at}));
 assert.throws(()=>prepareCoachCreate({...args,recordId:'bad',module:'forms',patch:{...form,answers:{x:'y'}},at}));
 assert.equal(state.progress.length,0);assert.equal(state.forms.length,0);
});

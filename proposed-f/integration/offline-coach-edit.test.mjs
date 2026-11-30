import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareCoachEdit} from './offline-coach-edit.mjs';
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

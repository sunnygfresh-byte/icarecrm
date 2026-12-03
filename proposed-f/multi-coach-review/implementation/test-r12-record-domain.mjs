import {test} from 'node:test';
import assert from 'node:assert/strict';
import {coachRecordCommand,coachRecordUpdate} from './r12-coach-records.mjs';

test('managed Coach records validate date, scope and revision without changing ownership',()=>{
  const start=coachRecordCommand('createAppointment',{title:' Session ',date:'2026-12-16',time:'10:00'});
  assert.equal(start.collection,'calendar');
  assert.equal(start.fields.title,'Session');
  assert.equal(start.fields.revision,1);
  assert.throws(()=>coachRecordCommand('createAppointment',{title:'Bad',date:'2026-02-30',time:'10:00'}));
  assert.throws(()=>coachRecordCommand('createWorkout',{title:'Bad',createdByUid:'foreign'}));
  const command=coachRecordCommand('updateAppointment',{title:'Moved',date:'2026-12-17',time:'11:15',id:'synthetic-test',revision:1});
  const stored={...start.fields,clientId:'client-a',createdByUid:'coach-a'};
  assert.deepEqual(coachRecordUpdate(command,stored,'client-a'),{title:'Moved',date:'2026-12-17',time:'11:15',revision:2});
  assert.throws(()=>coachRecordUpdate(command,stored,'client-b'));
  assert.throws(()=>coachRecordUpdate(command,{...stored,revision:2},'client-a'));
  assert.throws(()=>coachRecordUpdate(command,{...stored,editorOrigin:undefined},'client-a'));
});


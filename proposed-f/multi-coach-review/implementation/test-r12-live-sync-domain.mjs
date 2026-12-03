import test from 'node:test';
import assert from 'node:assert/strict';
import {clientGroups,coachGroups,recordPath,createWrite,revisionWrite,coachData,clientData,verifyFields,typedFields} from './r12-live-sync-domain.mjs';
const t='synthetic-tenant',c='synthetic-client',u='synthetic-uid',id='synthetic-record';
test('all ten record types restricted to synthetic tenant and create-only precondition',()=>{
 for(const g of [...coachGroups,...clientGroups]){
  const p=recordPath(t,c,g,id),managed=coachGroups.includes(g),data=managed?coachData(g,u,c):clientData(g,u,c,id);
  const w=createWrite(p,data,managed);
  assert.equal(w.currentDocument.exists,false);
  assert.equal(w.update.name,'projects/icare-beta-v4/databases/(default)/documents/'+p);
  assert.equal(w.updateTransforms.length,managed?2:1);
  assert.throws(()=>recordPath('real-tenant',c,g,id));
  assert.throws(()=>recordPath(t,'real-client',g,id));
  assert.throws(()=>recordPath(t,c,g,'existing-record'));
  assert.throws(()=>createWrite('users/real/crm/current',data));
  assert.throws(()=>recordPath(t,c,'permissions',id));
  verifyFields({fields:{...typedFields(data),createdAt:{timestampValue:'2026-12-03T20:00:00Z'},updatedAt:{timestampValue:'2026-12-03T20:00:00Z'}}},data,managed);
  assert.throws(()=>verifyFields({fields:typedFields(data)},data,managed));
 }
});
test('revision updates limited to new synthetic managed records',()=>{
 const p=recordPath(t,c,'programs',id),w=revisionWrite(p,'Synthetic new title',2);
 assert.deepEqual(w.updateMask.fieldPaths,['title','revision']);assert.equal(w.currentDocument.exists,true);
 assert.throws(()=>revisionWrite(p,'Synthetic',0));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {profileEdit,profileChanges} from './r12-profile-domain.mjs';
test('profile edit validates fields and rejects stale or foreign client data',()=>{
 const raw={displayName:' Synthetic update ',program:'Foundation',startDate:'2026-12-03',expectedDisplayName:'Old',expectedProgram:'Foundation',expectedStartDate:'2026-12-02'};
 const current={clientId:'synthetic-1',displayName:'Old',program:'Foundation',startDate:'2026-12-02'};
 const input=profileEdit(raw);
 assert.deepEqual(profileChanges(input,current,'synthetic-1'),{displayName:'Synthetic update',program:'Foundation',startDate:'2026-12-03'});
 for(const bad of [{...raw,role:'coach'},{...raw,startDate:'2026-02-30'},{...raw,displayName:''},{...raw,program:'a'.repeat(121)}])assert.throws(()=>profileEdit(bad));
 assert.throws(()=>profileChanges(input,{...current,program:'changed'},'synthetic-1'));
 assert.throws(()=>profileChanges(input,current,'synthetic-2'));
 assert.throws(()=>profileChanges(input,null,'synthetic-1'));
});

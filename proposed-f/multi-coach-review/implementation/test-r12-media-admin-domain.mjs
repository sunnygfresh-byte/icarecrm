import test from 'node:test';
import assert from 'node:assert/strict';
import {r12MediaPermissionKeys as keys,r12MediaPermissionSnapshot as snapshot,r12MediaPermissionCommand as command,r12MediaPermissionChanges as changes} from './r12-media-admin-domain.mjs';
const base=Object.fromEntries(keys.map(k=>[k,false]));
const raw=Object.fromEntries(keys.flatMap(k=>[[k,k==='viewResources'?'yes':'no'],['expected_'+k,'no']]));
test('partial permission update preserves unrelated fields',()=>{
 assert.deepEqual(changes({...base,viewProfile:true,submitCheckins:true},command(raw)),{viewResources:true});
 assert.deepEqual(changes(base,command({...raw,viewResources:'no'})),{});
});
test('reject malformed input, missing flags, stale edits and privilege escalation',()=>{
 assert.throws(()=>command({...raw,viewProfile:'yes'}));
 assert.throws(()=>command({...raw,viewPhotos:true}));
 const incomplete={...raw};delete incomplete.expected_viewPhotos;
 assert.throws(()=>command(incomplete));
 assert.throws(()=>changes({...base,viewPhotos:true},command(raw)));
 assert.throws(()=>snapshot({...base,uploadDocuments:null}));
 assert.throws(()=>snapshot({}));
});

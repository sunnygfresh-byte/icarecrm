import test from 'node:test';
import assert from 'node:assert/strict';
import {checkMemberships,checkFixture,inventory} from './r12-live-activation-prerequisites.mjs';
const rows=['a','b'].flatMap(t=>['coach','client'].map(role=>({uid:'synthetic-'+t+'-'+role,tenantId:'synthetic-'+t,role,status:'active'})));
test('only two exact active pairs',()=>{assert.equal(checkMemberships(rows).length,2);for(const bad of [rows.slice(1),[...rows,rows[0]],rows.map((r,i)=>i===0?{...r,uid:'real'}:r),rows.map((r,i)=>i===0?{...r,role:'client'}:r)])assert.throws(()=>checkMemberships(bad));});
const f={uid:'synthetic-client',cid:'synthetic-cid',account:{uid:'synthetic-client',clientId:'synthetic-cid',status:'active'},index:{uid:'synthetic-client',clientId:'synthetic-cid'},profile:{clientId:'synthetic-cid',displayName:'Synthetic fixture'},permissions:{},communication:{},roster:1,indexCount:1,clientRoots:['synthetic-cid'],consents:[undefined,{granted:false}]};
test('deny mixed or active-consent fixtures',()=>{assert(checkFixture(f).length>0);for(const bad of [{...f,roster:2},{...f,clientRoots:['synthetic-cid','real']},{...f,consents:[{granted:true}]},{...f,profile:{...f.profile,displayName:'Real client'}}])assert.throws(()=>checkFixture(bad));});

test('inventory distinguishes extra identities and non-synthetic account IDs without selecting a pair',()=>{const results=inventory([...rows,{uid:'real-id',tenantId:'synthetic-a',role:'client',status:'active'},{uid:'real-id',tenantId:'real-tenant',role:'client',status:'active'}]);assert.equal(results.length,2);assert.equal(results[0].total,3);assert.equal(results[0].pairShape,false);assert.equal(results[0].nonSyntheticUid,1);assert.equal(results[1].pairShape,true);assert(!JSON.stringify(results).includes('real-id'));});

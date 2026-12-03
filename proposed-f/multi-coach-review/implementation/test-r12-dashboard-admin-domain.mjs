import test from 'node:test';
import assert from 'node:assert/strict';
import {dashboardMetrics,messagingInput} from './r12-dashboard-admin-domain.mjs';
test('dashboard reports only scoped confirmed bounded rows',()=>{
 const m=dashboardMetrics({workouts:[{},{}],calendar:[],messages:Array(100).fill({})});
 assert.deepEqual(m.map(x=>x.value),['2','0','—','100+']);
 assert.deepEqual(m.map(x=>x.route),['training','calendar','forms','messages']);
});
test('strict messaging permissions reject invalid combinations',()=>{
 assert.deepEqual(messagingInput({read:'yes',send:'no'}),{read:true,send:false});
 assert.deepEqual(messagingInput({read:'no',send:'no'}),{read:false,send:false});
 for(const v of [{read:'no',send:'yes'},{read:true,send:false},{read:'yes',send:'yes',tenant:'other'},null])assert.throws(()=>messagingInput(v));
});

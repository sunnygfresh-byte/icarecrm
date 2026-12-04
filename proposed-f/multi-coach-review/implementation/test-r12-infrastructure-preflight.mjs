import test from 'node:test';
import assert from 'node:assert/strict';
import {validatePolicy,validatePages,validateRollback} from './r12-infrastructure-preflight.mjs';
const policy={can_admins_bypass:false,deployment_branch_policy:{custom_branch_policies:true},protection_rules:[{type:'required_reviewers',prevent_self_review:false,reviewers:[{type:'User',reviewer:{login:'sunnygfresh-byte'}}]}]};
const branches={total_count:1,branch_policies:[{name:'v4-multi-coach-beta-review',type:'branch'}]};
test('reject owner-policy bypass and wrong branch',()=>{
 validatePolicy(policy,branches);
 for(const bad of [{...policy,can_admins_bypass:true},{...policy,protection_rules:[]},{...policy,deployment_branch_policy:{custom_branch_policies:false}}])assert.throws(()=>validatePolicy(bad,branches));
 assert.throws(()=>validatePolicy(policy,{total_count:1,branch_policies:[{name:'main',type:'branch'}]}));
});
const id='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',pages={name:'icare-beta-v4-multi',subdomain:'icare-beta-v4-multi.pages.dev',production_branch:'synthetic-beta',source:null,canonical_deployment:{id}};
test('reject wrong Pages target or rollback record',()=>{
 assert.equal(validatePages(pages),id);
 const absent={...pages};delete absent.source;assert.equal(validatePages(absent),id);
 assert.equal(validatePages({...pages,source:undefined}),id);
 for(const source of [false,'',0,{type:'github'}])assert.throws(()=>validatePages({...pages,source}));
 for(const bad of [{...pages,name:'production'},{...pages,production_branch:'main'},{...pages,source:{}},{...pages,canonical_deployment:null}])assert.throws(()=>validatePages(bad));
 const record={id,environment:'production',latest_stage:{status:'success'}};validateRollback(record,id);
 for(const bad of [{...record,id:'other'},{...record,environment:'preview'},{...record,latest_stage:{status:'failure'}}])assert.throws(()=>validateRollback(bad,id));
});

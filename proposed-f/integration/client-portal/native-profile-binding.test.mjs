import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {preset} from '../../authorization/policy.mjs';
import {projectOwnProfile,bindReadOnlyNativeProfile} from './native-profile-binding.mjs';
const session=(cid,permissions=preset('Full Coaching Client'))=>({role:'client',identity:{uid:'synthetic-'+cid,emailVerified:true},clientId:cid,permissions});
const row=cid=>({id:'current',clientId:cid,displayName:'Synthetic '+cid,program:'Foundation',startDate:'2026-12-01',privateNote:'never forward',email:'not-in-profile@example.test'});
test('verified own profile only; exact field projection',()=>{
 for(const cid of ['a','b']){
  const model=projectOwnProfile(session(cid),{profile:[row(cid)],notes:[{body:'private'}]},cid);
  assert.deepEqual(model,{clientId:cid,displayName:'Synthetic '+cid,program:'Foundation',startDate:'2026-12-01'});
  assert.ok(Object.isFrozen(model));
 }
});
test('cross-account, mixed data, missing permission, session loss and malformed data fail closed',()=>{
 const a=session('a'),rows={profile:[row('a')]};
 for(const [s,r,t] of [[a,{profile:[row('b')]},'a'],[a,rows,'b'],[a,{profile:[row('a'),row('b')]},'a'],[null,rows,'a'],[{...a,role:'coach'},rows,'a'],[{...a,identity:{uid:'synthetic-a',emailVerified:false}},rows,'a'],[session('a',{...a.permissions,viewProfile:false}),rows,'a'],[session('a',{viewProfile:true}),rows,'a'],[a,{},'a'],[a,{profile:[{...row('a'),id:'other'}]},'a'],[a,{profile:[{...row('a'),displayName:'x'.repeat(121)}]},'a']])assert.equal(projectOwnProfile(s,r,t),null);
});
function fixture(){
 const name={tagName:'INPUT',type:'text',value:'Alex Morgan'},email={tagName:'INPUT',type:'email',value:'alex@example.test'},button={tagName:'BUTTON'},other={tagName:'TEXTAREA',value:'demo'};
 const form={dataset:{},getAttribute:k=>k==='data-form'?'profile':null,querySelectorAll:()=>[name,email,button,other],querySelector:s=>s.includes('"name"')?name:s.includes('"email"')?email:null};
 return {form,name,email,button,other};
}
test('native profile binding clears fictional data, disables changes and clears on sign-out',()=>{
 const {form,name,email,button,other}=fixture();
 const model=projectOwnProfile(session('a'),{profile:[row('a')]},'a');
 assert.equal(bindReadOnlyNativeProfile(form,model),true);
 assert.equal(name.value,'Synthetic a');assert.equal(email.value,'');assert.equal(other.value,'');assert.equal(button.disabled,true);
 assert.equal(form.dataset.icareProfile,'verified-read-only');
 assert.equal(bindReadOnlyNativeProfile(form,null),false);assert.equal(name.value,'');assert.equal(form.dataset.icareProfile,'unavailable');
});
test('locked approved desktop and mobile source contains native profile contract',()=>{
 const bytes=readFileSync(new URL('../../../public/index.html',import.meta.url));
 assert.equal(createHash('sha256').update(bytes).digest('hex'),'cd9775fbd93d79510d5b2492b51023382299ac378862814f1351a774c740efef');
 const match=bytes.toString('utf8').match(/<script id="legacy" type="application\/json">([\s\S]*?)<\/script>/);
 assert.ok(match,'locked legacy source missing');
 const legacy=JSON.parse(match[1]);
 for(const variant of ['clientJourney','clientMonthJourney']){
  const html=legacy[variant];assert.equal(typeof html,'string');
  const profile=html.match(/function profile\(\)\{[\s\S]*?(?=\nfunction )/)?.[0];
  assert.ok(profile,'native profile function missing: '+variant);
  for(const marker of ['data-form="profile"','name="name"','name="email"'])assert.ok(profile.includes(marker),variant+' '+marker);
 }
});

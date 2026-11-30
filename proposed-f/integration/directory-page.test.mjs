import test from 'node:test';
import assert from 'node:assert/strict';
import {handleAuth} from '../../functions/api/auth.js';
const t=1800000000,uid='coach-test';
const env={FIREBASE_PROJECT_ID:'icare-crm',FIREBASE_APP_ID:'1:810573682570:web:501c06f852f0ff91291a73',FIREBASE_AUTH_DOMAIN:'icare-crm.firebaseapp.com',FIREBASE_API_KEY:'AIza'+ 'x'.repeat(32),CRM_COACH_UID:uid};
const token='header.'+Buffer.from(JSON.stringify({auth_time:t,exp:t+300,firebase:{sign_in_provider:'password'}})).toString('base64url')+'.sig';
const url='https://test.icarecrm.pages.dev/api/auth?directory=light';
const cookie='__Host-icare-preview='+token;
const rows=Array.from({length:9},(_,i)=>({id:'test-'+i,name:i===0?'Test <img src=x onerror=alert(1)>':'Test '+i,program:'Strength & mobility',status:'Active',email:'never-render@example.invalid',notes:'PRIVATE_NOTE'}));
let reads=0;
const deps={now:()=>t,verify:async r=>Response.json({authorized:r.headers.get('Authorization')==='Bearer '+token}),manifestCheck:async()=>({anonymousDenied:true,coachManifestCompatible:true}),rosterReader:async r=>{assert.equal(r.method,'GET');assert.equal(r.headers.get('Authorization'),'Bearer '+token);reads++;return rows;}};
const req=(u=url,c=cookie,site='same-origin')=>new Request(u,{headers:{Cookie:c,'Sec-Fetch-Site':site}});
test('authenticated staging view: exact scope, escaped data, no editable controls or connections',async()=>{
  const res=await handleAuth(req(),env,deps);assert.equal(res.status,200);assert.equal(reads,1);
  const html=await res.text(),csp=res.headers.get('Content-Security-Policy');
  assert.match(html,/9 of 9 contacts/);assert.match(html,/&lt;img src=x onerror=alert\(1\)&gt;/);assert.match(html,/Strength &amp; mobility/);assert.doesNotMatch(html,/<img|<form|<input|<iframe|PRIVATE_NOTE|never-render@example.invalid|test-0/);
  assert.match(csp,/connect-src 'none'/);assert.match(csp,/frame-ancestors 'none'/);assert.match(csp,/form-action 'none'/);assert.doesNotMatch(csp,/unsafe-inline|unsafe-eval/);assert.match(res.headers.get('Cache-Control'),/no-store/);
  assert.match(html,/rgb\(255, 243, 235\)/);
});
test('dark mode uses extracted dark styles',async()=>{const res=await handleAuth(req(url.replace('light','dark')),env,deps);assert.equal(res.status,200);assert.match(await res.text(),/rgb\(43, 32, 27\)/);});
test('anonymous, wrong host, cross-site, invalid theme, failed permissions and expired sessions never read records',async()=>{
  const before=reads;
  assert.equal((await handleAuth(req(url,''),env,deps)).status,303);
  assert.equal((await handleAuth(req(url.replace('test.icarecrm','icarecrm')),env,deps)).status,403);
  assert.equal((await handleAuth(req(url,cookie,'cross-site'),env,deps)).status,403);
  assert.equal((await handleAuth(req(url.replace('light','invalid')),env,deps)).status,400);
  assert.equal((await handleAuth(req(),env,{...deps,manifestCheck:async()=>({anonymousDenied:false,coachManifestCompatible:true})})).status,403);
  assert.equal((await handleAuth(req(),env,{...deps,now:()=>t+301})).status,303);
  assert.equal(reads,before);
});
test('reader failures and invalid rows fail closed',async()=>{for(const rosterReader of [async()=>{throw Error('private')},async()=>[{...rows[0],name:''}]]){const r=await handleAuth(req(),env,{...deps,rosterReader});assert.equal(r.status,503);assert.doesNotMatch(await r.text(),/PRIVATE_NOTE|private|Test/);}});

test('profile navigation is separately enabled, opaque, read-only and scoped',async()=>{
 const directory=await handleAuth(req(url+'&profiles=1'),env,deps);assert.equal(directory.status,200);
 const markup=await directory.text();assert.doesNotMatch(markup,/test-0|PRIVATE_NOTE|never-render@example.invalid/);
 const links=[...markup.matchAll(/&amp;profile=([a-f0-9]{64})/g)];assert.equal(links.length,9);
 const reference=links[0][1];
 let called=0;
 const profileReader=async(r,e,id)=>{called++;assert.equal(id,'test-0');assert.equal(r.method,'GET');return {profile:{name:'Test <img src=x>',status:'Active',program:'Strength',email:'selected@example.invalid',goal:'<script>bad</script>'},counts:{events:1,notes:2,resources:3,progress:4,forms:5},sessionsRecorded:6};};
 const view=await handleAuth(req(url+'&profiles=1&profile='+reference),env,{...deps,profileReader});
 assert.equal(view.status,200);const html=await view.text();
 assert.match(html,/selected@example.invalid/);assert.match(html,/&lt;script&gt;bad&lt;\/script&gt;/);assert.doesNotMatch(html,/<img|<form|<input|PRIVATE_NOTE|test-0|never-render@example.invalid/);
 assert.match(view.headers.get('Content-Security-Policy'),/form-action 'none'/);assert.match(view.headers.get('Cache-Control'),/no-store/);
 assert.equal(called,1);
 for(const [u,c,s,status] of [[url+'&profiles=1&profile='+reference,'','same-origin',303],[url+'&profiles=1&profile='+reference,cookie,'cross-site',403],[url+'&profiles=1&profile='+'0'.repeat(64),cookie,'same-origin',404],[url+'&profile='+reference,cookie,'same-origin',400]]){
  assert.equal((await handleAuth(req(u,c,s),env,{...deps,profileReader})).status,status);
 }
 assert.equal(called,1);
});

test('module navigation checks session, reference and allowlist before selected module read',async()=>{
 const d=await handleAuth(req(url+'&profiles=1'),env,deps);
 const reference=(await d.text()).match(/&amp;profile=([a-f0-9]{64})/)[1];
 const path=url+'&profiles=1&profile='+reference;
 let calls=0;
 const profileReader=async(r,e,id,module)=>{calls++;assert.equal(id,'test-0');assert.equal(module,'notes');assert.equal(r.method,'GET');return {profile:{name:'Selected',status:'Active'},module,records:[{title:'Saved note',fields:[['Note','<script>private</script>']]}]};};
 const result=await handleAuth(req(path+'&module=notes'),env,{...deps,profileReader});
 assert.equal(result.status,200);assert.match(await result.text(),/&lt;script&gt;private/);assert.match(result.headers.get('Content-Security-Policy'),/connect-src 'none'/);
 for(const [u,c,s,status] of [[path+'&module=constructor',cookie,'same-origin',400],[path+'&module=notes&module=training',cookie,'same-origin',400],[url+'&module=notes',cookie,'same-origin',400],[path+'&module=notes','','same-origin',303],[path+'&module=notes',cookie,'cross-site',403],[url+'&profiles=1&profile='+'0'.repeat(64)+'&module=notes',cookie,'same-origin',404]])assert.equal((await handleAuth(req(u,c,s),env,{...deps,profileReader})).status,status);
 assert.equal(calls,1);
});

test('media route requires the verified coach, selected client and opaque file reference',async()=>{
 const d=await handleAuth(req(url+'&profiles=1'),env,deps);
 const reference=(await d.text()).match(/&amp;profile=([a-f0-9]{64})/)[1],path=url+'&profiles=1&profile='+reference+'&module=media';
 let calls=0;
 const file='b'.repeat(64);
 const mediaReader=async(r,e,id,f)=>{calls++;assert.equal(id,'test-0');return f?{bytes:new Uint8Array([1,2,3]),mime:'application/pdf',filename:'test.pdf'}:{profile:{name:'Selected'},module:'media',records:[{title:'File',fields:[],fileRef:file}]};};
 const view=await handleAuth(req(path),env,{...deps,mediaReader});assert.equal(view.status,200);assert.match(await view.text(),/Download private file/);
 const download=await handleAuth(req(path+'&file='+file),env,{...deps,mediaReader});assert.equal(download.status,200);assert.equal(download.headers.get('Content-Type'),'application/octet-stream');assert.match(download.headers.get('Cache-Control'),/no-store/);
 for(const [u,c,s,status] of [[path+'&file='+file,'','same-origin',303],[path+'&file=bad',cookie,'same-origin',400],[path+'&file='+file,cookie,'cross-site',403]])assert.equal((await handleAuth(req(u,c,s),env,{...deps,mediaReader})).status,status);
 assert.equal(calls,2);
});
test('direct workspace entry is opt-in and retains normal release checks',async()=>{
 const r=await handleAuth(req('https://test.icarecrm.pages.dev/api/auth?open=workspace'),env,deps);assert.equal(r.status,303);assert.equal(r.headers.get('Location'),'/api/auth?directory=light&profiles=1');
 const anonymous=await handleAuth(req('https://test.icarecrm.pages.dev/api/auth?open=workspace',''),env,deps);assert.equal(anonymous.status,200);assert.match(await anonymous.text(),/Verify your coach account/);
});

test('combined infrastructure checkpoint returns only aggregate metadata and is staging/session/origin scoped',async()=>{
 const host='https://test.icarecrm.pages.dev',make=(origin=host,c=cookie,site='same-origin',target=host)=>new Request(target+'/api/auth',{method:'POST',headers:{Origin:origin,Cookie:c,'Sec-Fetch-Site':site,'X-iCare-Action':'infrastructure-check'}});
 let cloud=0,inventoryReads=0;
 const inventory={clientCount:9,embeddedPortraits:6,cloudPortraitReferences:2,cloudConsentRecorded:2,cloudPendingOrRetired:0,portraitsBlockedByCurrentReview:4,portraitsWithoutProgressConsent:4,invalidEmbeddedPortraits:0};
 const byteReview={embeddedEligible:2,embeddedSignatureMatched:2,cloudEligible:1,cloudAttempted:1,cloudHashMatched:1};
 const scoped={...deps,cloudCheck:async()=>{cloud++;return {cloudinaryConfigured:true,cloudinaryReachable:true}},
  rosterReader:async(r,e,mode)=>{
   if(mode==='verify-portraits'){
    assert.equal(r.method,'GET');assert.equal(r.headers.get('Authorization'),'Bearer '+token);
    inventoryReads++;
    return {...inventory,byteReview:{...byteReview,privateMarker:'PRIVATE_NOTE'},privateMarker:'PRIVATE_NOTE',asset:'test-0'};
   }
   assert.equal(mode,undefined);
   return deps.rosterReader(r,e);
  }
 };
 const before=reads;const res=await handleAuth(make(),env,scoped);assert.equal(res.status,200);
 const body=await res.json();assert.equal(body.clientCount,9);assert.equal(body.passed,true);assert.equal(body.otherAccountIsolationVerified,false);assert.deepEqual(body.portraitCounts,inventory);assert.deepEqual(body.portraitByteCounts,byteReview);assert.equal(body.portraitBytesVerified,false);assert.doesNotMatch(JSON.stringify(body),/PRIVATE_NOTE|test-0|never-render/);
 for(const [r,status] of [[make(host,''),401],[make('https://foreign.example'),403],[make(host,cookie,'cross-site'),403],[make('https://icarecrm.pages.dev',cookie,'same-origin','https://icarecrm.pages.dev'),403]])assert.equal((await handleAuth(r,env,scoped)).status,status);
 assert.equal(reads,before+1);assert.equal(inventoryReads,1);assert.equal(cloud,1);
 // A failed workspace protection check must not cause either reader to run.
 const denied=await handleAuth(make(),env,{...scoped,manifestCheck:async()=>({anonymousDenied:false,coachManifestCompatible:true})});
 assert.equal(denied.status,200);const blocked=await denied.json();assert.equal(blocked.passed,false);assert.equal(blocked.portraitCounts,null);assert.equal(blocked.portraitByteCounts,null);
 assert.equal(reads,before+1);assert.equal(inventoryReads,1);
});

test('inline avatar request is staging-only and requires the current selected consented portrait reference',async()=>{
 const file='c'.repeat(64);
 const rosterReader=async()=>rows.map((r,i)=>({...r,avatar:i===0?{status:'available',ref:file}:{status:'permission-required'}}));
 let calls=0;
 const mediaReader=async(r,e,id,f)=>{calls++;assert.equal(id,'test-0');assert.equal(f,file);return {bytes:new Uint8Array([255,216,255,0]),mime:'image/jpeg',filename:'profile.jpg',kind:'avatar'};};
 const scoped={...deps,rosterReader,mediaReader};
 const d=await handleAuth(req(url+'&profiles=1'),env,scoped);assert.equal(d.status,200);
 const html=await d.text(),ref=html.match(/&amp;profile=([a-f0-9]{64})/)[1];
 assert.match(html,/<img src="\/api\/auth\?directory=light&amp;profiles=1&amp;profile=/);
 assert.match(html,/Photo permission required/);assert.match(d.headers.get('Content-Security-Policy'),/img-src 'self'/);
 const path=url+'&profiles=1&profile='+ref+'&module=media&file='+file+'&inline-avatar=1';
 const ok=await handleAuth(req(path),env,scoped);assert.equal(ok.status,200);assert.equal(ok.headers.get('Content-Type'),'image/jpeg');assert.equal(ok.headers.get('Content-Disposition'),'inline');
 for(const [u,c,s,status] of [[path,'','same-origin',303],[path,cookie,'cross-site',403],[path.replace('test.icarecrm','icarecrm'),cookie,'same-origin',403],[path.replace(file,'d'.repeat(64)),cookie,'same-origin',404],[path+'&inline-avatar=1',cookie,'same-origin',400]])assert.equal((await handleAuth(req(u,c,s),env,scoped)).status,status);
 assert.equal(calls,1);
 const blocked=await handleAuth(req(path),env,{...scoped,rosterReader:async()=>rows.map(r=>({...r,avatar:{status:'permission-required'}}))});assert.equal(blocked.status,404);assert.equal(calls,1);
});

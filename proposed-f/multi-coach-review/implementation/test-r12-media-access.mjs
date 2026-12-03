import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const code=readFileSync(process.argv[2],'utf8');
const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const origin='https://icare-beta-v4-multi.pages.dev';
const root=origin+'/api/media/client-1/client-photo/';
const fixture={CLOUDINARY_CLOUD_NAME:'synthetic',CLOUDINARY_API_KEY:'123',CLOUDINARY_API_SECRET:'fixture-secret'};
const image=Uint8Array.from([137,80,78,71,13,10,26,10,1]);
const hash=createHash('sha256').update(image).digest('hex');
let allowUpload=false, granted=false, active=true, viewProfile=true, mapped=true, cloud=0;
const field=stringValue=>({stringValue});
const permit=booleanValue=>({booleanValue});
const uid=token=>JSON.parse(Buffer.from(token.split('.')[1],'base64url')).sub;
const now=Math.floor(Date.now()/1000);
const claims=(u,override={})=>'test.'+Buffer.from(JSON.stringify({sub:u,aud:'icare-beta-v4',iss:'https://securetoken.google.com/icare-beta-v4',auth_time:now-10,exp:now+300,...override})).toString('base64url')+'.test';
const doc=fields=>Response.json({fields});
globalThis.fetch=async(url,options)=>{
  if(url.startsWith('https://identitytoolkit.googleapis.com/'))return Response.json({users:[{localId:uid(JSON.parse(options.body).idToken),emailVerified:true,validSince:'10'}]});
  if(url.startsWith('https://firestore.googleapis.com/')){
    const actor=uid(options.headers.Authorization.slice(7));
    if(url.endsWith('/icareV4Identities/'+actor))return doc({tenantId:field(actor==='foreign'?'other':'tenant-a'),role:field(actor==='client'?'client':'coach'),status:field('active')});
    if(url.includes('/other/')||url.includes('/client-2/'))return new Response(null,{status:403});
    if(url.endsWith('/profile/current'))return actor==='client'&&!viewProfile?new Response(null,{status:403}):doc({clientId:field('client-1')});
    if(url.endsWith('/permissions/current'))return doc({uploadPhotos:permit(allowUpload),viewPhotos:permit(true)});
    if(url.endsWith('/privateMediaConsent/client-photo'))return doc({granted:permit(granted),uid:field('client'),clientId:field('client-1')});
    if(url.endsWith('/documents:commit')){
      assert.equal(actor,'client');
      const {writes:[write]}=JSON.parse(options.body);
      assert.match(write.update.name,/\/tenant-a\/clients\/client-1\/privateMediaConsent\/client-photo$/);
      assert.equal(write.updateTransforms[0].setToServerValue,'REQUEST_TIME');
      granted=write.update.fields.granted.booleanValue;
      return Response.json({writeResults:[{}]});
    }
    if(url.endsWith('/clientAccountIndex/client-1'))return doc({uid:field(mapped?'client':'reassigned'),clientId:field('client-1')});
    if(url.endsWith('/accounts/client'))return doc({uid:field('client'),clientId:field('client-1'),status:field(active?'active':'suspended')});
  }
  assert(url.startsWith('https://api.cloudinary.com/'));
  cloud++;
  if(url.endsWith('/upload')){
    assert.equal(options.body.get('type'),'authenticated');
    assert.equal(options.body.get('asset_folder'),'icare-beta-v4-multi');
    assert.equal(options.body.get('public_id'),'icare-beta-v4-multi/tenant-a/client-1/client-photo/'+hash);
    return Response.json({public_id:options.body.get('public_id'),type:'authenticated',resource_type:'image'});
  }
  return new Response(image,{headers:{'Content-Type':'image/png'}});
};
const req=(path,user,type,body)=>worker.fetch(new Request(root+path,{
  method:type?'POST':'GET',
  headers:{Origin:origin,...(user?{Authorization:'Bearer '+claims(user)}:{}),...(type?{'Content-Type':type}:{})},
  body
}),fixture);
assert.equal((await req(hash,null)).status,403);
for (const value of [{exp:now-1},{aud:'other-project'},{auth_time:now+100}]){
  const rejected=await worker.fetch(new Request(root+hash,{headers:{Authorization:'Bearer '+claims('client',value)}}),fixture);
  assert.equal(rejected.status,403);
}
assert.equal((await req(hash,'foreign')).status,403);
assert.equal((await req('consent','coach','application/json','true')).status,403);
assert.equal((await req('consent','client','application/json','true')).status,403);
assert.equal((await req(hash,'client','image/png',image)).status,403);
assert.equal(cloud,0);
allowUpload=true;
assert.equal((await req('consent','client','application/json','true')).status,204);
assert.deepEqual(await (await req('consent','client')).json(),{granted:true});
assert.equal((await req(hash,'client','image/png',image)).status,204);
assert.equal((await req(hash,'coach')).status,200);
active=false;
assert.equal((await req(hash,'coach')).status,403);
active=true;
mapped=false;
assert.equal((await req(hash,'coach')).status,403);
assert.equal((await req('consent','client','application/json','false')).status,403);
mapped=true;
allowUpload=false;
viewProfile=false;
assert.deepEqual(await(await req('consent','client')).json(),{granted:true});
assert.equal((await req(hash,'client','image/png',image)).status,403);
assert.equal((await req('consent','client','application/json','false')).status,204);
assert.equal((await req(hash,'coach')).status,403);
assert.equal((await req(hash,'client')).status,403);
assert.equal(cloud,2);
console.log('PASS: staged media Worker enforces tenant, consent, uploader permission and revocation before provider access.');


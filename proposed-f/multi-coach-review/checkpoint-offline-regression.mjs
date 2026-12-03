// Offline recovery regression only. Never publishes a candidate or changes live rules.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {multiCoachRules} from './rules.mjs';
const here=dirname(fileURLToPath(import.meta.url));
const checkpoint=JSON.parse(readFileSync(join(here,'checkpoint-r12-consent-editors.json'),'utf8'));
assert.equal(checkpoint.state,'partial integration; never deploy this checkpoint');
const f=checkpoint.files;
const tmp=mkdtempSync(join(tmpdir(),'icare-r12-review-'));
const run=(command,args,opts={})=>{
 const r=spawnSync(command,args,{stdio:'inherit',...opts});
 if(r.error)throw r.error;
 assert.equal(r.status,0,'Regression command failed');
};
const exact=(s,a,b)=>{assert.equal(s.split(a).length,2,'Missing/duplicate recovery anchor: '+a);return s.replace(a,()=>b)};
try{
 if(process.argv[2]==='--rules'){
   const original=await multiCoachRules();
   const anchor="  match /clients/{cid}/permissions/current {";
   const rules=exact(original,anchor,f['r12-media-consent.rules.fragment']+anchor);
   const rulePath=join(tmp,'candidate.rules');
   writeFileSync(rulePath,rules);
   writeFileSync(join(tmp,'firebase.json'),JSON.stringify({firestore:{rules:'candidate.rules'},emulators:{firestore:{host:'127.0.0.1',port:18412},ui:{enabled:false},singleProjectMode:true}}));
   const test=join(tmp,'test-r12-consent-rules.cjs');
   writeFileSync(test,f['test-r12-consent-rules.cjs']);
   const packagePath=resolve(here,'../package.json');
   const cli=resolve(here,'../node_modules/firebase-tools/lib/bin/firebase.js');
   const quote=s=>"'"+s.replaceAll("'","'\\''")+"'";
   run(process.execPath,[cli,'emulators:exec','--project','demo-icare-r12-media','--config',join(tmp,'firebase.json'),'--only','firestore',[process.execPath,test,packagePath,rulePath].map(quote).join(' ')]);
 }else{
   for(const name of ['stage-r12-consent-and-editors.mjs','multi-media-worker.mjs','multi-native-media.js','test-r12-media-access.mjs']){
      const p=join(tmp,name);writeFileSync(p,f[name]);run(process.execPath,['--check',p]);
   }
   // Recreate only the provider transformation used by the saved PowerShell recipe.
   // Uses a fake web key and mocked fetch. No secrets, Firebase or Cloudinary calls.
   let provider=f['beta-v4/proposed-f/private-beta/personal-media.mjs'];
   const start=provider.indexOf('export async function servePersonalMedia');
   const end=provider.indexOf('  const cloud=env.CLOUDINARY_CLOUD_NAME',start);
   assert(start>=0&&end>start);
   provider=provider.slice(0,start)+"async function serveMultiMedia(request,env,fetcher,owner,clientId,kind,digest){\n  const writing=request.method==='POST';\n"+provider.slice(end);
   for(const [a,b] of [
     ["['icare-beta-v4',owner,clientId,kind,digest]","['icare-beta-v4-multi',owner,clientId,kind,digest]"],
     ["const params={overwrite:'false',public_id:id,type:'authenticated'","const params={asset_folder:'icare-beta-v4-multi',overwrite:'false',public_id:id,type:'authenticated'"],
     ['const cloud=env.CLOUDINARY_CLOUD_NAME, key=env.CLOUDINARY_API_KEY, secret=env.CLOUDINARY_API_SECRET;','const cloud=env.CLOUDINARY_CLOUD_NAME?.trim(), key=env.CLOUDINARY_API_KEY?.trim(), secret=env.CLOUDINARY_API_SECRET?.trim();'],
     ["avatar:'image/webp'","avatar:'image/png'"],["?'pdf':'webp'","?'pdf':'png'"],
     ["attachment:'application/pdf'","attachment:'application/pdf','client-photo':'image/png','client-document':'application/pdf'"],
     ['attachment:5<<20',"attachment:5<<20,'client-photo':4<<20,'client-document':5<<20"],
     ["kind==='attachment'","(kind==='attachment'||kind==='client-document')"],
     ["magic.startsWith('RIFF')&&magic.slice(8)==='WEBP'","magic.startsWith(String.fromCharCode(137,80,78,71,13,10,26,10))"]
   ]){assert(provider.includes(a),'Missing provider anchor: '+a);provider=provider.replaceAll(a,b);}
   // Preserve the exact saved diagnostic branch rather than a fabricated implementation.
   const diagnostic=f['stage-multi-media.ps1'].match(/\$provider=\$provider\.Replace\(\$uploadFailure,@'\r?\n([\s\S]*?)\r?\n'@\)/);
   assert(diagnostic,'Missing saved diagnostic branch');
   provider=exact(provider,'if(!result.ok)return reply(502);',diagnostic[1]);
   let worker=exact(f['multi-media-worker.mjs'],"import {serveMultiMedia} from './multi-media-provider.mjs';",'');
   worker=exact(worker,'__BETA_FIREBASE_WEB_KEY__','synthetic-offline-key');
   const bundled=join(tmp,'worker.mjs');writeFileSync(bundled,provider+'\n'+worker);
   run(process.execPath,['--check',bundled]);
   const photo=f['test-r12-media-access.mjs'];
   const test=join(tmp,'photo.mjs');writeFileSync(test,photo);run(process.execPath,[test,bundled]);
   // Repeat the saved security assertions for the PDF path, including raw resource IDs.
   let pdf=photo.replaceAll('client-photo','client-document').replaceAll('uploadPhotos','uploadDocuments').replaceAll('viewPhotos','viewResources').replaceAll('image/png','application/pdf').replaceAll("resource_type:'image'","resource_type:'raw'");
   pdf=exact(pdf,'Uint8Array.from([137,80,78,71,13,10,26,10,1])','new TextEncoder().encode("%PDF-1.4\\nsynthetic")');
   pdf=exact(pdf,"'icare-beta-v4-multi/tenant-a/client-1/client-document/'+hash","'icare-beta-v4-multi/tenant-a/client-1/client-document/'+hash+'.pdf'");
   const pdfTest=join(tmp,'pdf.mjs');writeFileSync(pdfTest,pdf);run(process.execPath,[pdfTest,bundled]);
   console.log('PASS: saved checkpoint syntax and mocked PNG/PDF media authorization paths. NOT a live release check.');
 }
}finally{rmSync(tmp,{recursive:true,force:true});}

import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join,resolve,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {build} from 'esbuild';
import {multiCoachRules} from '../rules.mjs';
import {connectCoachContact} from './r12-coach-contact.mjs';
import {connectCoachProfile} from './r12-coach-profile.mjs';
import {connectDashboardAdmin} from './r12-dashboard-admin.mjs';
import {connectMediaEvents} from './r12-media-events.mjs';
import {connectViewport} from './r12-connected-viewport.mjs';
import {connectReleaseModules} from './r12-release-modules.mjs';
import {connectSessionGuards} from './r12-session-guards.mjs';
import {connectSessionPresentation} from './r12-session-presentation.mjs';
const here=dirname(fileURLToPath(import.meta.url));
const archive=resolve(process.argv[2]);
const digest=b=>createHash('sha256').update(b).digest('hex');
assert.equal(digest(readFileSync(archive)),'2fafb6367ff9eebca54ab43a2c064498dbae1c7d3657be7cc239f46878901707');
const tmp=mkdtempSync(join(tmpdir(),'r12-combined-'));
const run=(cmd,args)=>{const r=spawnSync(cmd,args,{stdio:'inherit'});if(r.error)throw r.error;assert.equal(r.status,0,'Failed: '+args[0]);};
const node=(file,...args)=>run(process.execPath,[file,...args]);
const failures=[];
const check=(label,fn)=>{try{fn();console.log('SUITE PASS: '+label);}catch(e){failures.push(label);console.error('SUITE FAIL: '+label+' ('+String(e?.message||e).slice(0,250)+')');}};
const expected='404.html _headers _routes.json _worker.js approved-client.html client.html client.js coach.html coach.js harness.css index.html scoped-coach.html'.split(' ').sort();
try{
 const base=join(tmp,'base');
 run('python3',['-c', 'from pathlib import Path\nfrom zipfile import ZipFile\nimport sys\np=Path(sys.argv[2]);p.mkdir()\nwith ZipFile(sys.argv[1]) as z:\n assert sorted(z.namelist())==sorted(sys.argv[3:]);assert all(i.file_size<20000000 and not i.is_dir() for i in z.infolist())\n for n in z.namelist(): (p/n).write_bytes(z.read(n))',archive,base,...expected]);
 const ref=join(tmp,'reference');
 node(join(here,'../restore-r12-reference.mjs'),ref);
 const locked=join(ref,'comparison.html');
 const prev=join(tmp,'previous.rules'),consent=join(tmp,'consent.rules'),candidate=join(tmp,'candidate'),rules=join(tmp,'candidate.rules'),checkpoint=join(tmp,'checkpoint');
 writeFileSync(prev,await multiCoachRules());
 node(join(here,'../checkpoint-revision12.mjs'),base,locked,checkpoint);
 node(join(here,'stage-r12-consent-and-editors.mjs'),checkpoint,locked,prev,consent);
 node(join(here,'stage-r12-record-edits.mjs'),checkpoint,consent,candidate,rules);
 connectCoachContact(candidate,locked);
 connectCoachProfile(candidate,locked);
 connectDashboardAdmin(candidate);
 connectMediaEvents(candidate);
 connectReleaseModules(candidate);
 connectSessionGuards(candidate);
 connectViewport(candidate);
 connectSessionPresentation(candidate);
 const worker=readFileSync(join(here,'multi-media-worker.mjs'),'utf8').replace('__BETA_FIREBASE_WEB_KEY__','synthetic-offline-only');
 await build({stdin:{contents:worker,resolveDir:here,sourcefile:'multi-media-worker.mjs'},bundle:true,platform:'browser',format:'esm',outfile:join(candidate,'_worker.js')});
 for(const name of ['coach.js','client.js','_worker.js'])node('--check',join(candidate,name));
 const html=readFileSync(join(candidate,'scoped-coach.html'),'utf8');
 const coach=JSON.parse(html.match(/<script id="coach-app" type="application\/json">([\s\S]*?)<\/script>/)[1]);
 assert(coach.includes('contactTargets.get(form)!==data.clientId')&&coach.includes('openNativeContact')&&coach.includes('profileTargets.get(form)!==data.clientId')&&coach.includes('openNativeProfile'));
 assert(coach.includes('dashboardSummary(data,root)')&&coach.includes('adminTargets.get(form)!==data.clientId'));
 assert(readFileSync(join(candidate,'coach.js'),'utf8').includes('__icareScopedCoachCommunication'));
 assert.deepEqual(readdirSync(candidate).sort(),expected);
 // Early A2 review is intentionally separate from full acceptance.
 if(process.env.ICARE_VISUAL_A2==='1'){
  assert(process.env.ICARE_VISUAL_GALLERY_PATH,'A2 requires a gallery destination');
  node('--test',join(here,'test-r12-analytics-contract.mjs'),join(here,'test-r12-dashboard-motion.mjs'),join(here,'test-r12-profile-domain.mjs'),join(here,'test-r12-program-schedule.mjs'));
  run('python3',[join(here,'test-r12-release-modules-browser.py'),candidate]);
  run('python3',[join(here,'test-r12-dashboard-admin-browser.py'),candidate]);
  run('python3',[join(here,'test-r12-connected-shell-matrix.py'),candidate]);
  const profileConfig=join(tmp,'firebase-profile.json');
  writeFileSync(profileConfig,JSON.stringify({firestore:{rules:'candidate.rules'},emulators:{firestore:{host:'127.0.0.1',port:18412},ui:{enabled:false},singleProjectMode:true}}));
  const packagePath=resolve(here,'../../package.json'),cli=resolve(here,'../../node_modules/firebase-tools/lib/bin/firebase.js');
  const command=[process.execPath,join(here,'test-r12-profile-rules.cjs'),packagePath,rules].map(s=>"'"+s.replaceAll("'","'\\''")+"'").join(' ');
  node(cli,'emulators:exec','--project','demo-icare-r12-profile','--config',profileConfig,'--only','firestore',command);
  writeFileSync(join(resolve(process.env.ICARE_VISUAL_GALLERY_PATH),'program-sync-emulator.json'),JSON.stringify({scope:'isolated Firestore emulator; not live Firebase',confirmedCoachAndClientSnapshots:true,foreignAndClientWriteDenied:true,sourceCommit:process.env.GITHUB_SHA||null},null,2));
  console.log('A2 home structural check complete; visual owner approval pending. No release eligibility.');
  process.exitCode=0;
 }else{
 // Run all independent regressions after a successful candidate build.
 for(const file of ['test-r12-dashboard-motion-browser.py','test-r12-client-native-browser.py','test-r12-media-browser.py','test-r12-dashboard-admin-browser.py','test-r12-cross-browser-media.py','test-r12-coach-editor-browser.py','test-r12-release-modules-browser.py','test-r12-connected-shell-matrix.py','test-r12-session-presentation.py'])check(file,()=>run('python3',[join(here,file),candidate]));
 check('PNG Worker',()=>node(join(here,'test-r12-media-access.mjs'),join(candidate,'_worker.js')));
 let pdf=readFileSync(join(here,'test-r12-media-access.mjs'),'utf8').replaceAll('client-photo','client-document').replaceAll('uploadPhotos','uploadDocuments').replaceAll('viewPhotos','viewResources').replaceAll('image/png','application/pdf').replaceAll("resource_type:'image'","resource_type:'raw'");
 pdf=pdf.replace('Uint8Array.from([137,80,78,71,13,10,26,10,1])','new TextEncoder().encode("%PDF-1.4\\nsynthetic")').replace("'icare-beta-v4-multi/tenant-a/client-1/client-document/'+hash","'icare-beta-v4-multi/tenant-a/client-1/client-document/'+hash+'.pdf'");
 const pdfTest=join(tmp,'pdf.mjs');writeFileSync(pdfTest,pdf);check('PDF Worker',()=>node(pdfTest,join(candidate,'_worker.js')));
 check('Domain and provider regressions',()=>node('--test',join(here,'test-r12-record-domain.mjs'),join(here,'test-r12-provider-guard.mjs'),join(here,'test-r12-profile-domain.mjs'),join(here,'test-r12-dashboard-admin-domain.mjs'),join(here,'test-r12-provider-failures.mjs'),join(here,'test-r12-media-admin-domain.mjs'),join(here,'test-r12-analytics-contract.mjs'),join(here,'test-r12-dashboard-motion.mjs'),join(here,'test-r12-program-schedule.mjs')));
 const config=join(tmp,'firebase.json');
 writeFileSync(config,JSON.stringify({firestore:{rules:'candidate.rules'},emulators:{firestore:{host:'127.0.0.1',port:18412},ui:{enabled:false},singleProjectMode:true}}));
 const packagePath=resolve(here,'../../package.json'),cli=resolve(here,'../../node_modules/firebase-tools/lib/bin/firebase.js');
 for(const [test,project] of [['test-r12-consent-rules.cjs','demo-icare-r12-media'],['test-r12-record-rules.cjs','demo-icare-r12-records'],['test-r12-contact-rules.cjs','demo-icare-r12-contact'],['test-r12-admin-rules.cjs','demo-icare-r12-admin'],['test-r12-profile-rules.cjs','demo-icare-r12-profile'],['test-r12-media-admin-rules.cjs','demo-icare-r12-media-admin'],['test-r12-permission-matrix.cjs','demo-icare-r12-permission-matrix']]){
  const command=[process.execPath,join(here,test),packagePath,rules].map(s=>"'"+s.replaceAll("'","'\\''")+"'").join(' ');
  check(test,()=>node(cli,'emulators:exec','--project',project,'--config',config,'--only','firestore',command));
 }
 const diagnostic={sourceCommit:process.env.GITHUB_SHA||null,status:failures.length?'FAIL':'PASS',failedSuites:failures,releaseEligible:false,liveProvider:'NOT TESTED',designApproval:'LOCKED BY OWNER',deployment:'NOT EXECUTED'};
 if(process.env.ICARE_DIAGNOSTIC_PATH)writeFileSync(process.env.ICARE_DIAGNOSTIC_PATH,JSON.stringify(diagnostic,null,2)+'\n',{flag:'wx'});
 assert.deepEqual(failures,[],'Independent regression suites failed: '+failures.join(', '));
 // Inventory and checksum of an offline-only package. No release or deployment is created.
 const zip=join(tmp,'offline-candidate.zip');
 run('python3',['-c','from pathlib import Path\nfrom zipfile import ZipFile, ZipInfo, ZIP_DEFLATED\nimport sys\np=Path(sys.argv[1])\nwith ZipFile(sys.argv[2],"w",ZIP_DEFLATED) as z:\n for f in sorted(p.iterdir()):\n  info=ZipInfo(f.name,(1980,1,1,0,0,0));info.compress_type=ZIP_DEFLATED;info.create_system=3;info.external_attr=0o100644<<16;z.writestr(info,f.read_bytes())\nwith ZipFile(sys.argv[2]) as z: assert z.testzip() is None',candidate,zip]);
 const report={scope:'offline-only; not deployable',releaseEligible:false,sourceCommit:process.env.GITHUB_SHA||null,designSHA256:digest(readFileSync(locked)),zipSHA256:digest(readFileSync(zip)),files:expected,individualFileSHA256:Object.fromEntries(expected.map(name=>[name,digest(readFileSync(join(candidate,name)))])),rulesSHA256:digest(readFileSync(rules)),liveProvider:'NOT TESTED',nativeFullParity:'NOT VERIFIED',ownerApproval:'NOT REQUESTED',deployment:'NOT EXECUTED'};
 console.log(JSON.stringify(report));
 if(process.env.ICARE_OFFLINE_EVIDENCE_PATH)writeFileSync(process.env.ICARE_OFFLINE_EVIDENCE_PATH,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
 }
}finally{rmSync(tmp,{recursive:true,force:true});}

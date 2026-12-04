import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,writeFileSync,rmSync,existsSync} from 'node:fs';
import {join,resolve,basename,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {build} from 'esbuild';
import {connectViewport} from './r12-connected-viewport.mjs';
import {connectCoachContact} from './r12-coach-contact.mjs';
import {connectCoachProfile} from './r12-coach-profile.mjs';
import {connectDashboardAdmin} from './r12-dashboard-admin.mjs';
import {connectMediaEvents} from './r12-media-events.mjs';
import {connectReleaseModules} from './r12-release-modules.mjs';
import {connectSessionGuards} from './r12-session-guards.mjs';
import {connectSessionPresentation} from './r12-session-presentation.mjs';

const here=dirname(fileURLToPath(import.meta.url));
const args=process.argv.slice(2);
assert.equal(args.length,4,'Usage: node build-r12-integrated.mjs <verified ZIP> <beta Firebase public config JSON> <exact active beta rules file> <new staging directory>');
const [archive,configFile,existingRules,output]=args.map(x=>resolve(x));
assert(!existsSync(output)&&!existsSync(output+'.rules'));
const digest=b=>createHash('sha256').update(b).digest('hex');
assert.equal(digest(readFileSync(archive)),'2fafb6367ff9eebca54ab43a2c064498dbae1c7d3657be7cc239f46878901707','Prior approved beta archive mismatch');
assert.equal(digest(readFileSync(existingRules)),'f7834c74dd6a22ca2d103ae03a39726c4b6b14bfdb21dc47abfc8ed67de56efd','Existing beta rules have changed; reconcile before building');
const cfg=JSON.parse(readFileSync(configFile,'utf8'));
assert.deepEqual(Object.keys(cfg).sort(),['apiKey','appId','authDomain','projectId']);
assert.equal(cfg.projectId,'icare-beta-v4');
assert.equal(cfg.authDomain,'icare-beta-v4.firebaseapp.com');
assert.match(cfg.apiKey,/^AIza[A-Za-z0-9_-]{20,60}$/);
assert.match(cfg.appId,/^1:\d+:web:[a-f0-9]+$/);
const tmp=mkdtempSync(join(tmpdir(),'icare-r12-source-'));
function run(command,cmdArgs){
  const result=spawnSync(command,cmdArgs,{stdio:'inherit'});
  if(result.error)throw result.error;
  assert.equal(result.status,0,'Build stage failed: '+basename(cmdArgs[0]));
}
try{
  const dir=join(tmp,'baseline');
  const unpack=`
import sys
from zipfile import ZipFile
from pathlib import Path
names=set('404.html _headers _routes.json _worker.js approved-client.html client.html client.js coach.html coach.js harness.css index.html scoped-coach.html'.split())
with ZipFile(sys.argv[1]) as z:
    assert set(z.namelist())==names and len(z.namelist())==len(names)
    p=Path(sys.argv[2])
    p.mkdir()
    for n in names:
        (p/n).write_bytes(z.read(n))
`;
  run(process.env.ICARE_PYTHON||'python',['-c',unpack,archive,dir]);
  const baselineClient=readFileSync(join(dir,'client.js'),'utf8');
  assert(baselineClient.includes(cfg.apiKey)&&baselineClient.includes(cfg.appId),'Supplied Firebase config differs from the reviewed beta bundle');
  const design=join(tmp,'approved');
  const assembled=join(design,'comparison.html');
  run(process.execPath,[join(here,'../restore-r12-reference.mjs'),design]);
  const checkpoint=join(tmp,'checkpoint');
  run(process.execPath,[join(here,'../checkpoint-revision12.mjs'),dir,assembled,checkpoint]);
  const consentRules=join(tmp,'consent.rules');
  run(process.execPath,[join(here,'stage-r12-consent-and-editors.mjs'),checkpoint,assembled,existingRules,consentRules]);
  run(process.execPath,[join(here,'stage-r12-record-edits.mjs'),checkpoint,consentRules,output,output+'.rules']);
  connectCoachContact(output,assembled);
  connectCoachProfile(output,assembled);
  connectDashboardAdmin(output);
  connectMediaEvents(output);
  connectReleaseModules(output);
  connectSessionGuards(output);
  connectViewport(output);
 connectSessionPresentation(output);
  const worker=readFileSync(join(here,'multi-media-worker.mjs'),'utf8');
  assert.equal(worker.split('__BETA_FIREBASE_WEB_KEY__').length,2,'Missing or duplicate Worker configuration marker');
  await build({
    stdin:{contents:worker.replace('__BETA_FIREBASE_WEB_KEY__',cfg.apiKey),resolveDir:here,sourcefile:'multi-media-worker.mjs'},
    bundle:true,platform:'browser',format:'esm',outfile:join(output,'_worker.js'),logLevel:'warning'
  });
  console.log('Built staged Pages files and separate Firestore rules. No services changed.');
}finally{rmSync(tmp,{recursive:true,force:true});}


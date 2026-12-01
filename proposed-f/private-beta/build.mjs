import {readFile,mkdir,realpath,writeFile} from 'node:fs/promises';
import {resolve,dirname,basename,join,relative,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {betaConfig} from './config.mjs';
import {createScopedCoachDerivative} from '../sync/approved-coach-scoped.mjs';
import {createApprovedClientDerivative} from '../integration/client-emulator/approved-derivative.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const read=p=>readFile(join(root,p),'utf8');
const swap=(s,a,b)=>{if(s.split(a).length!==2)throw Error('Unexpected source: '+a);return s.replace(a,()=>b);};
export async function buildBeta(input,output){
 const c=betaConfig(input),dest=resolve(output),canonical=join(await realpath(dirname(dest)),basename(dest));
 const rel=relative(await realpath(root),canonical);
 if(!rel||!(rel==='..'||rel.startsWith('../')||rel.startsWith('..\\')||isAbsolute(rel)))throw Error('Use new output directory outside repository');
 const bytes=await readFile(join(root,'public/index.html'));
 const coachHtml=createScopedCoachDerivative(bytes,c.origin),clientHtml=createApprovedClientDerivative(bytes,c.origin);
 const cfg=JSON.stringify(c);
 let coach=await read('proposed-f/sync/main.mjs');
 for(const [a,b] of [
 ["import {syncAdapter} from './firebase-sync.mjs';","import {createPrivateBetaAdapter} from '../production-candidate/firebase-adapter.mjs';"],
 ['adapter:syncAdapter()','adapter:createPrivateBetaAdapter('+cfg+')'],
 ["$('uploadPermissions').hidden=!coach;","$('uploadPermissions').hidden=true;"],
 ["$('photoConsent').hidden=!coach;","$('photoConsent').hidden=true;"],
 ["status('Local Firebase adapter unavailable. Start the demo emulator and build the bundle.');","status('Beta configuration unavailable.');"],
 ["bind('target',d=>c.selectClient(d.cid))","bind('target',d=>{if(!['demo-a','demo-b'].includes(d.cid))throw Error('Synthetic client only');return c.selectClient(d.cid);})"]
 ])coach=swap(coach,a,b);
 let client=await read('proposed-f/integration/client-emulator/main.mjs');
 for(const [a,b] of [
 ["import {syncAdapter} from '../../sync/firebase-sync.mjs';","import {createPrivateBetaAdapter} from '../../production-candidate/firebase-adapter.mjs';"],
 ["if(location.origin!=='http://127.0.0.1:4176')throw Error('Loopback only');","if(location.origin!=="+JSON.stringify(c.origin)+")throw Error('Beta origin mismatch');"],
 ['adapter=syncAdapter()','adapter=createPrivateBetaAdapter('+cfg+')'],
 ["const expected={'demo-client-a':'demo-a','demo-client-b':'demo-b'};","const expected="+JSON.stringify({[c.clientAUid]:'demo-a',[c.clientBUid]:'demo-b'})+";"]
 ])client=swap(client,a,b);
 const bundle=async(source,path)=>(await build({stdin:{contents:source,resolveDir:join(root,path),sourcefile:'beta-entry.mjs',loader:'js'},bundle:true,platform:'browser',format:'esm',write:false})).outputFiles[0].text;
 const [coachJS,clientJS]=await Promise.all([bundle(coach,'proposed-f/sync'),bundle(client,'proposed-f/integration/client-emulator')]);
 let ce=await read('proposed-f/sync/index.html'),cl=await read('proposed-f/integration/client-emulator/index.html');
 for(const [a,b] of [['iCare V4 · Sync development test','iCare V4 · Private beta'],['Loopback emulator only. Synthetic records only. Not the approved CRM interface.','Private beta · fictional data only. Select demo-a or demo-b and open Proposal F.'],['Open the unchanged approval preview separately for design review.','Media disabled. Do not enter personal information.'],['Waiting for local Firebase test bundle.','Sign in with your dedicated verified beta account.'],['./bundle.js','/coach.js']])ce=swap(ce,a,b);
 cl=swap(swap(cl,'Sign in to a fictional emulator account.','Sign in with your dedicated verified beta account. Fictional data only.'),'/bundle.js','/client.js');
 const entry="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com https://www.googleapis.com; frame-src 'self'; base-uri 'none'; object-src 'none'; form-action 'none'; frame-ancestors 'none'";
 const frame="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; style-src 'unsafe-inline'; img-src data: blob: 'self'; font-src data: 'self'; connect-src 'none'; frame-src 'self' blob: data: about:; worker-src blob:; base-uri 'none'; object-src 'none'; form-action 'none'; frame-ancestors 'self'";
 const headers=['/*','  Cache-Control: no-store','  X-Content-Type-Options: nosniff','  Referrer-Policy: no-referrer','  X-Robots-Tag: noindex, nofollow',...['/','/coach','/coach.html','/client','/client.html'].flatMap(p=>[p,'  Content-Security-Policy: '+entry]),...['/scoped-coach','/scoped-coach.html','/approved-client','/approved-client.html'].flatMap(p=>[p,'  Content-Security-Policy: '+frame])].join('\n')+'\n';
 const css='*{box-sizing:border-box}body{font:16px system-ui;margin:16px}form{display:flex;flex-wrap:wrap;gap:8px;align-items:center}input,button{font:inherit;padding:8px}iframe{display:block;width:100%;height:1000px;border:0;visibility:hidden;margin-top:16px}[hidden]{display:none!important}';
 const landing='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>iCare private beta</title><h1>iCare Fitness · Private beta</h1><p>Verified test accounts and fictional records only. Media unavailable.</p><p><a href="/coach.html">Coach portal</a></p><p><a href="/client.html">Client portal</a></p></html>';
 await mkdir(canonical);
 for(const [name,data] of Object.entries({'index.html':landing,'coach.html':ce,'client.html':cl,'coach.js':coachJS,'client.js':clientJS,'scoped-coach.html':coachHtml,'approved-client.html':clientHtml,'harness.css':css,'_headers':headers,'404.html':'<!doctype html><title>Not found</title><p>Not found.</p>'}))await writeFile(join(canonical,name),data,{flag:'wx'});
 return canonical;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 if(process.argv.length!==4)throw Error('Usage: node private-beta/build.mjs config.json /new/output');
 console.log(await buildBeta(JSON.parse(await readFile(process.argv[2],'utf8')),process.argv[3]));
}

// Local release preparation only. No provider mutations, deployment, or credentials in output.
import {readFile,writeFile,mkdir,readdir,realpath} from 'node:fs/promises';
import {resolve,dirname,basename,join,relative,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {betaRules} from '../private-beta/rules.mjs';
import {betaConfig} from '../private-beta/config.mjs';
import {multiCoachRules} from './rules.mjs';
import {buildLiveSynthetic,liveSyntheticConfig} from './build.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const hash=b=>createHash('sha256').update(b).digest('hex');
const normalize=s=>s.replace(/\r\n/g,'\n').trim();
const header="rules_version = '2';\nservice cloud.firestore {\n match /databases/{database}/documents {\n";
function body(s){const n=normalize(s);if(!n.startsWith(header)||!n.endsWith('\n }\n}'))throw Error('Unexpected rules wrapper');return n.slice(header.length,-5);}
// Accept only the original generated rule set or the exact two-coach variant.
export async function reviewedOldRules(oldConfig,deployed){
 const c=betaConfig(oldConfig);
 if(c.firebase.projectId!=='icare-beta-v4'||c.origin==='https://icare-beta-v4-multi.pages.dev')throw Error('Existing separate beta config required');
 const original=await betaRules(c);
 if(normalize(deployed)===normalize(original))return {rules:deployed,coachUids:[c.coachUid]};
 const coachLine=/function coach\(\) \{ return request\.auth != null && request\.auth\.uid in \['([A-Za-z0-9_-]{1,100})','([A-Za-z0-9_-]{1,100})'\] && request\.auth\.token\.email_verified == true; \}/.exec(deployed);
 if(!coachLine)throw Error('Unrecognized existing beta rules');
 const [,primary,secondary]=coachLine;
 if(primary===secondary||![primary,secondary].includes(c.coachUid)||[c.clientAUid,c.clientBUid].some(uid=>uid===primary||uid===secondary))throw Error('Existing coach identities do not match approved beta configuration');
 let expected=await betaRules({...c,coachUid:primary});
 const replace=(a,b)=>{if(expected.split(a).length!==2)throw Error('Legacy rule anchor mismatch');expected=expected.replace(a,()=>b);};
 const pair="['"+primary+"','"+secondary+"']";
 replace("request.auth.uid == '"+primary+"' && request.auth.token.email_verified == true","request.auth.uid in "+pair+" && request.auth.token.email_verified == true");
 replace("uid != '"+primary+"'","!(uid in "+pair+")");
 if(normalize(expected)!==normalize(deployed))throw Error('Live rules differ from reviewed two-coach variant; manual reconciliation required');
 return {rules:deployed,coachUids:[primary,secondary]};
}
export async function combinedRules(oldConfig,deployed){
 const {rules:expected}=await reviewedOldRules(oldConfig,deployed);
 const addition=body(await multiCoachRules());
 if(/icareV4Tenants|icareV4Identities/.test(deployed))throw Error('Already contains multi-coach namespaces');
 return header+body(expected)+'\n'+addition+'\n }\n}\n';
}
const names=['404.html','_headers','approved-client.html','client.html','client.js','coach.html','coach.js','harness.css','index.html','scoped-coach.html'].sort();
export async function inventory(out){
 const found=(await readdir(join(out,'pages'))).sort();if(JSON.stringify(found)!==JSON.stringify(names))throw Error('Unexpected pages');
 const files={};for(const n of names)files['pages/'+n]=hash(await readFile(join(out,'pages',n)));
 files['candidate.rules']=hash(await readFile(join(out,'candidate.rules')));
 files['previous.rules']=hash(await readFile(join(out,'previous.rules')));
 return files;
}
export async function preparePackage(oldConfig,deployed,output){
 const candidate=await combinedRules(oldConfig,deployed);
 const config=liveSyntheticConfig({firebase:oldConfig.firebase,origin:'https://icare-beta-v4-multi.pages.dev'});
 const dest=resolve(output),canonical=join(await realpath(dirname(dest)),basename(dest)),rel=relative(await realpath(root),canonical);
 if(!rel||!(rel==='..'||rel.startsWith('../')||rel.startsWith('..\\')||isAbsolute(rel)))throw Error('Output must be outside Git');
 await mkdir(canonical,{mode:0o700});
 await buildLiveSynthetic(config,join(canonical,'pages'));
 await writeFile(join(canonical,'candidate.rules'),candidate,{flag:'wx',mode:0o600});
 await writeFile(join(canonical,'previous.rules'),deployed,{flag:'wx',mode:0o600});
 await writeFile(join(canonical,'manifest.json'),JSON.stringify({format:1,projectId:config.firebase.projectId,origin:config.origin,syntheticOnly:true,files:await inventory(canonical)},null,2)+'\n',{flag:'wx',mode:0o600});
 return canonical;
}
export async function verifyPackage(out){
 const m=JSON.parse(await readFile(join(out,'manifest.json'),'utf8'));
 if(m.format!==1||m.projectId!=='icare-beta-v4'||m.origin!=='https://icare-beta-v4-multi.pages.dev'||m.syntheticOnly!==true||JSON.stringify(m.files)!==JSON.stringify(await inventory(out)))throw Error('Package integrity mismatch');
 return true;
}

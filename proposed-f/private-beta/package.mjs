// Offline packaging only; never publishes or contacts providers.
import {readFile,writeFile,mkdir,readdir,realpath} from 'node:fs/promises';
import {resolve,dirname,basename,join,relative,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {betaConfig} from './config.mjs';
import {betaRules} from './rules.mjs';
import {buildBeta} from './build.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const sha=b=>createHash('sha256').update(b).digest('hex');
const names=['404.html','_headers','approved-client.html','client.html','client.js','coach.html','coach.js','harness.css','index.html','scoped-coach.html'].sort();
async function inventory(output){
 const dist=join(output,'pages'),found=(await readdir(dist)).sort();
 if(JSON.stringify(found)!==JSON.stringify(names))throw Error('Unexpected Pages package files');
 const hashes={};
 for(const name of names)hashes['pages/'+name]=sha(await readFile(join(dist,name)));
 hashes['beta.rules']=sha(await readFile(join(output,'beta.rules')));
 return hashes;
}
export async function packageBeta(input,output){
 const config=betaConfig(input),dest=resolve(output),canonical=join(await realpath(dirname(dest)),basename(dest)),rel=relative(await realpath(root),canonical);
 if(!rel||!(rel==='..'||rel.startsWith('../')||rel.startsWith('..\\')||isAbsolute(rel)))throw Error('Output must be outside Git');
 await mkdir(canonical);
 await buildBeta(config,join(canonical,'pages'));
 await writeFile(join(canonical,'beta.rules'),await betaRules(config),{flag:'wx'});
 const hashes=await inventory(canonical);
 await writeFile(join(canonical,'manifest.json'),JSON.stringify({format:1,origin:config.origin,projectId:config.firebase.projectId,files:hashes},null,2)+'\n',{flag:'wx'});
 return canonical;
}
export async function verifyPackage(output){
 const manifest=JSON.parse(await readFile(join(output,'manifest.json'),'utf8'));
 if(manifest.format!==1||!/^https:\/\/icare-beta-[a-z0-9-]+\.pages\.dev$/.test(manifest.origin)||!/^icare-beta-[a-z0-9-]{3,19}$/.test(manifest.projectId))throw Error('Invalid manifest');
 if(JSON.stringify(manifest.files)!==JSON.stringify(await inventory(output)))throw Error('Package integrity mismatch');
 return true;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [op,arg,out]=process.argv.slice(2);
 if(op==='build'&&arg&&out){console.log(await packageBeta(JSON.parse(await readFile(arg,'utf8')),out));}
 else if(op==='verify'&&arg&&!out){await verifyPackage(arg);console.log('Local package integrity verified; no deployment or live verification performed.');}
 else throw Error('Usage: package.mjs build config.json /new/output OR package.mjs verify /output');
}

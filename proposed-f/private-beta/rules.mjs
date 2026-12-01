import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {betaConfig} from './config.mjs';
export async function betaRules(input){
 const c=betaConfig(input),s=await readFile(new URL('../production-candidate/firestore-v4.rules.fragment',import.meta.url),'utf8');
 if(!s.includes('__V4_REVIEWED_COACH_UID__'))throw Error('Missing coach placeholder');
 return "rules_version = '2';\nservice cloud.firestore {\n match /databases/{database}/documents {\n"+s.replaceAll('__V4_REVIEWED_COACH_UID__',c.coachUid)+"\n }\n}\n";
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 if(process.argv.length!==4)throw Error('Usage: node private-beta/rules.mjs config.json /new/rules');
 await writeFile(process.argv[3],await betaRules(JSON.parse(await readFile(process.argv[2],'utf8'))),{flag:'wx'});
}

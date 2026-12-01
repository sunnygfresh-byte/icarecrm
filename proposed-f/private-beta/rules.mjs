import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {betaConfig} from './config.mjs';
export async function betaRules(input){
 const c=betaConfig(input),s=await readFile(new URL('../production-candidate/firestore-v4.rules.fragment',import.meta.url),'utf8');
 if(!s.includes('__V4_REVIEWED_COACH_UID__'))throw Error('Missing coach placeholder');
 // Constrain this separately generated beta rule set; never change the commercial fragment.
 const invited="request.auth.uid in ['"+c.clientAUid+"','"+c.clientBUid+"','"+c.coachUid+"']";
 let fragment=s.replaceAll('__V4_REVIEWED_COACH_UID__',c.coachUid);
 const exact=(a,b)=>{if(fragment.split(a).length!==2)throw Error('Beta rule anchor changed: '+a);fragment=fragment.replace(a,()=>b);};
 exact("function signed() { return request.auth != null && request.auth.token.email_verified == true; }","function signed() { return request.auth != null && request.auth.token.email_verified == true && "+invited+"; }\n  function betaPair(uid,cid) { return (uid == '"+c.clientAUid+"' && cid == 'demo-a') || (uid == '"+c.clientBUid+"' && cid == 'demo-b'); }\n  function betaClient(cid) { return cid in ['demo-a','demo-b']; }");
 exact("function active(cid) { return signed() &&","function active(cid) { return signed() && betaPair(request.auth.uid,cid) &&");
 exact("allow get: if coach() || (request.auth != null && request.auth.uid == uid);","allow get: if uid in ['"+c.clientAUid+"','"+c.clientBUid+"'] && (coach() || (signed() && request.auth.uid == uid));");
 // Account and reverse mappings are seeded by the authorized operator, not provisioned from the beta UI.
 exact("allow create: if coach() && validAccount(request.resource.data,uid) && request.resource.data.status == 'pending' && request.resource.data.createdAt == request.time && !exists(indexPath(request.resource.data.clientId)) && getAfter(indexPath(request.resource.data.clientId)).data.uid == uid && getAfter(indexPath(request.resource.data.clientId)).data.clientId == request.resource.data.clientId && permissionShape(getAfter(permissionPath(request.resource.data.clientId)).data);","allow create: if false;");
 exact("allow update: if coach() && validAccount(request.resource.data,uid)","allow update: if coach() && betaPair(uid,resource.data.clientId) && validAccount(request.resource.data,uid)");
 exact("allow create: if coach() && validId(cid) && request.resource.data.keys().hasOnly(['uid','clientId']) && request.resource.data.clientId == cid && validId(request.resource.data.uid) && !exists(accountPath(request.resource.data.uid)) && getAfter(accountPath(request.resource.data.uid)).data.clientId == cid && getAfter(accountPath(request.resource.data.uid)).data.uid == request.resource.data.uid;","allow create: if false;");
 fragment=fragment.replaceAll('allow list: if coach();','allow list: if false;');
 let scoped=0,within=false;
 fragment=fragment.split('\n').map(line=>{
  if(/^  match \//.test(line))within=/\{cid\}/.test(line);
  if(within&&/\ballow .*: if /.test(line)){
   scoped++;
   return line.replace(/(\ballow [^:]+: if )([^;]+);/,(m,p,expr)=>p+'betaClient(cid) && ('+expr+');');
  }
  return line;
 }).join('\n');
 if(scoped<20)throw Error('Incomplete beta rule scope');
 return "rules_version = '2';\nservice cloud.firestore {\n match /databases/{database}/documents {\n"+fragment+"\n }\n}\n";
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 if(process.argv.length!==4)throw Error('Usage: node private-beta/rules.mjs config.json /new/rules');
 await writeFile(process.argv[3],await betaRules(JSON.parse(await readFile(process.argv[2],'utf8'))),{flag:'wx'});
}

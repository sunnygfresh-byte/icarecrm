// Local-only release evidence helper. No network calls, writes or deployment.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {gates,assessPhase5} from './phase5-readiness.mjs';
export function blankEvidence(commit){
 if(!/^[a-f0-9]{40}$/.test(commit??''))throw Error('Invalid candidate commit');
 return Object.fromEntries(Object.entries(gates).map(([section,checks])=>[section,{commit,verifiedAt:null,source:section==='automated'?'ci':'live-owner-review',checks:Object.fromEntries(checks.map(key=>[key,false]))}]));
}
export function runLaunchCheck(args,{read=readFileSync,now=new Date()}={}){
 try{
  if(args.length===2&&args[0]==='template')return {exitCode:0,output:blankEvidence(args[1])};
  if(args.length!==3||args[0]!=='check')throw Error('Invalid arguments');
  const candidateCommit=args[1];
  if(!/^[a-f0-9]{40}$/.test(candidateCommit))throw Error('Invalid candidate commit');
  const raw=read(args[2],'utf8');
  if(typeof raw!=='string'||raw.length>65536)throw Error('Invalid evidence file');
  const result=assessPhase5({candidateCommit,evidence:JSON.parse(raw),now});
  return {exitCode:result.readyForOwnerLaunchDecision?0:2,output:result};
 }catch{return {exitCode:1,output:{error:'Invalid arguments or local evidence. Use template <commit> or check <commit> <local-evidence.json>.',productionAuthorized:false}};}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const {exitCode,output}=runLaunchCheck(process.argv.slice(2));
 console.log(JSON.stringify(output,null,2));process.exitCode=exitCode;
}

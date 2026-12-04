// Authorized local operator only. Read-only provider and GitHub checks; no rules or deployments changed.
import assert from 'node:assert/strict';
import {writeFile,readFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const project='icare-beta-v4-multi',repo='sunnygfresh-byte/icarecrm',branch='v4-multi-coach-beta-review';
export function validatePolicy(env,policies){
 assert.equal(env.can_admins_bypass,false);
 assert.equal(env.deployment_branch_policy?.custom_branch_policies,true);
 const reviewers=env.protection_rules?.filter(r=>r.type==='required_reviewers');
 assert.equal(reviewers?.length,1);assert.equal(reviewers[0].prevent_self_review,false);
 assert.equal(reviewers[0].reviewers?.length,1);
 assert.equal(reviewers[0].reviewers[0].type,'User');assert.equal(reviewers[0].reviewers[0].reviewer?.login,'sunnygfresh-byte');
 assert.equal(policies.total_count,1);assert.equal(policies.branch_policies?.length,1);
 assert.equal(policies.branch_policies[0].name,branch);assert.equal(policies.branch_policies[0].type,'branch');
}
export function validatePages(result){
 assert.equal(result.name,project);assert.equal(result.subdomain,project+'.pages.dev');
 assert.equal(result.production_branch,'synthetic-beta');assert(result.source===null||result.source===undefined,'Expected no source-control integration');
 const id=result.canonical_deployment?.id;assert.match(id||'',/^[a-f0-9-]{16,64}$/);
 return id;
}
export function validateRollback(record,id){
 assert.equal(record.id,id);assert.equal(record.environment,'production');
 assert.equal(record.latest_stage?.status,'success');
}
let stage='argument validation';
async function main(){
 const [mode,folder]=process.argv.slice(2);assert(mode==='CHECK-R12-READONLY-RELEASE'&&folder&&process.argv.length===4);
 stage='exact review archive';
 const root=resolve(folder);
 const manifest=JSON.parse(await readFile(join(root,'release-review-manifest.json'),'utf8'));
 assert.equal(manifest.status,'HOLD');assert.equal(manifest.releaseEligible,false);assert.equal(manifest.targetPages,project);
 const archive=await readFile(join(root,'multi-coach-pages.REVIEW-ONLY.zip'));
 assert.equal(createHash('sha256').update(archive).digest('hex'),manifest.archiveSHA256);
 stage='local credential presence and account ID format';
 const account=process.env.CLOUDFLARE_ACCOUNT_ID,token=process.env.CLOUDFLARE_API_TOKEN;
 assert.match(account||'',/^[a-f0-9]{32}$/);assert(token);
 const gh=path=>{const r=spawnSync('gh',['api','repos/'+repo+'/'+path],{encoding:'utf8',maxBuffer:1000000});assert.equal(r.status,0);return JSON.parse(r.stdout);};
 stage='GitHub owner and branch policy';
 validatePolicy(gh('environments/'+project),gh('environments/'+project+'/deployment-branch-policies'));
 const api='https://api.cloudflare.com/client/v4/accounts/'+account+'/pages/projects/'+project;
 const get=async path=>{const r=await fetch(api+path,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(15000)});assert(r.ok);const json=await r.json();assert.equal(json.success,true);return json.result;};
 stage='Cloudflare project identity and source configuration';
 const first=await get(''),id=validatePages(first);
 stage='Cloudflare existing successful rollback target';
 validateRollback(await get('/deployments/'+id),id);
 stage='Cloudflare canonical deployment stability';
 assert.equal(validatePages(await get('')),id,'Canonical deployment changed during preflight');
 stage='private evidence creation';
 const evidence={scope:'read-only configuration and rollback target existence; rollback execution not tested',sourceCommit:manifest.sourceCommit,archiveSHA256:manifest.archiveSHA256,targetPages:project,rollbackDeploymentId:id,ownerPolicy:'PASS',pagesTarget:'PASS',rollbackTarget:'EXISTS',rollbackExecution:'NOT TESTED',deployment:'NOT EXECUTED',releaseEligible:false};
 await writeFile(join(root,'read-only-infrastructure-evidence.json'),JSON.stringify(evidence,null,2)+'\n',{flag:'wx',mode:0o600});
 console.log('PASS: beta project, existing successful canonical deployment and owner-only policy. No restore or deployment executed.');
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1]))main().catch(()=>{console.error('BLOCKED at '+stage+'. No live changes performed.');process.exitCode=1;});

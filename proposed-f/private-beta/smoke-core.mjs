// Live smoke contract, independently testable without provider credentials.
// No production target is accepted. Writes are explicitly requested synthetic notes only.
import {betaConfig} from './config.mjs';
export async function smokeBeta(input,io,{write=false,nonce}={}){
 const c=betaConfig(input);
 if(write&&(!/^[a-f0-9-]{36}$/.test(nonce??'')))throw Error('Invalid synthetic test ID');
 const checks=[];
 const check=(ok,label)=>{if(!ok)throw Error('Failed: '+label);checks.push(label);};
 const denied=async(actor,path,label)=>{
  try{await io.read(actor,path);}catch(e){if(e?.code==='permission-denied'){checks.push(label);return;}throw Error('Unable to confirm denial: '+label);}
  throw Error('Unexpected access: '+label);
 };
 const profile=cid=>['clients',cid,'profile','current'];
 for(const [role,uid] of [['coach',c.coachUid],['a',c.clientAUid],['b',c.clientBUid]]){
  const identity=await io.identity(role);
  check(identity?.uid===uid&&identity.emailVerified===true,'Verified '+role+' identity');
 }
 for(const [role,cid,uid,other] of [['a','demo-a',c.clientAUid,'demo-b'],['b','demo-b',c.clientBUid,'demo-a']]){
  const account=await io.read(role,['accounts',uid]);
  check(account?.uid===uid&&account.clientId===cid&&account.status==='active','Active '+role+' association');
  const index=await io.read(role,['clientAccountIndex',cid]);
  check(index?.uid===uid&&index.clientId===cid,'Reverse '+role+' association');
  const p=await io.read(role,profile(cid));
  check(p?.clientId===cid&&p.displayName==='Synthetic '+cid,'Own synthetic profile '+role);
  const cp=await io.read('coach',profile(cid));
  check(cp?.clientId===cid&&cp.displayName===p.displayName,'Coach scoped profile '+role);
  await denied(role,profile(other),'Cross-client read denied '+role);
  const perm=await io.read(role,['clients',cid,'permissions','current']);
  check(perm?.viewProfile===true&&perm?.submitNotes===true&&perm?.viewSharedNotes===true&&['uploadPhotos','viewPhotos','uploadDocuments','viewResources'].every(k=>perm[k]===false),'Beta permissions '+role);
  await denied(role,['clients',cid,'photoUploads','smoke-probe'],'Media access denied '+role);
 }
 await denied('anonymous',profile('demo-a'),'Anonymous profile denied');
 await denied('coach',profile('outside-beta'),'Coach out-of-scope denied');
 if(write){
  // Never modify an existing document. The two immutable, uniquely identified notes
  // stay as visibly labelled fictional test evidence in the dedicated beta project.
  for(const [sender,receiver,cid,uid,role,suffix] of [['a','coach','demo-a',c.clientAUid,'client','a'],['coach','b','demo-b',c.coachUid,'coach','b']]){
   const path=['clients',cid,'sharedNotes','smoke-'+nonce+'-'+suffix],text='Synthetic beta smoke '+nonce+' '+suffix;
   await io.createAndObserve(sender,receiver,path,{clientId:cid,createdByUid:uid,authorRole:role,text});
   checks.push('Server-confirmed two-way sync '+sender+' to '+receiver);
  }
 }
 return {checks,writeVerified:write};
}

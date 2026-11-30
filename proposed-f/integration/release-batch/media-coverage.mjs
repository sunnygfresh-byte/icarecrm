// Offline release evidence classifier; not an authorization or deployment mechanism.
// Only non-identifying aggregate results leave this function. No network or writes.
const hash=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
export function assessMediaCoverage({inventoryComplete=false,revision,assets,receipts}={}){
 if(!Array.isArray(assets)||!Array.isArray(receipts)||assets.length>10000||receipts.length>10000||!hash(revision))throw Error('Invalid evidence');
 const seen=new Set(),proof=new Map();
 for(const a of assets){
  if(!hash(a?.asset)||!hash(a?.sourceHash)||!Number.isSafeInteger(a.bytes)||a.bytes<=0||seen.has(a.asset))throw Error('Invalid or ambiguous inventory');
  seen.add(a.asset);
 }
 for(const r of receipts){
  if(!hash(r?.asset)||!seen.has(r.asset)||proof.has(r.asset))throw Error('Invalid or duplicate receipt');
  proof.set(r.asset,r);
 }
 let verified=0,blocked=0,missing=0;
 for(const a of assets){
  if(a.currentConsent!==true||a.currentAssociation!==true){blocked++;continue;}
  const p=proof.get(a.asset);
  if(p?.revision===revision&&p.sourceHash===a.sourceHash&&p.bytes===a.bytes&&p.authenticatedExactBytes===true&&p.encryptedBackupVerified===true)verified++;
  else missing++;
 }
 return {inventoryComplete:inventoryComplete===true,referencedAssets:assets.length,verified,blocked,missing,coverageComplete:inventoryComplete===true&&verified===assets.length&&blocked===0&&missing===0,productionAuthorized:false};
}

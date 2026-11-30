// Read-only, authenticated staging infrastructure report. Never returns records,
// identifiers, tokens, secrets, raw provider errors or asset metadata.
export async function infrastructureReport({manifest,cloud,roster,inventory,verifyAgain}){
 const result={firebaseIdentityVerified:true,anonymousDenied:false,coachManifestCompatible:false,rosterCompatible:false,clientCount:null,cloudinaryConfigured:false,cloudinaryReachable:false,readOnly:true,databaseEnabled:false};
 const [m,c]=await Promise.allSettled([Promise.resolve().then(manifest),Promise.resolve().then(cloud)]);
 if(m.status==='fulfilled'){result.anonymousDenied=m.value?.anonymousDenied===true;result.coachManifestCompatible=result.anonymousDenied&&m.value?.coachManifestCompatible===true;}
 if(c.status==='fulfilled'){result.cloudinaryConfigured=c.value?.cloudinaryConfigured===true;result.cloudinaryReachable=result.cloudinaryConfigured&&c.value?.cloudinaryReachable===true;}
 if(result.coachManifestCompatible&&await verifyAgain()){
  try{const rows=await roster();if(Array.isArray(rows)&&rows.every(r=>typeof r?.id==='string'&&typeof r?.name==='string')&&new Set(rows.map(r=>r.id)).size===rows.length){result.rosterCompatible=true;result.clientCount=rows.length;}}catch{}
 }
 let portraitCounts=null;
 if(result.rosterCompatible&&typeof inventory==='function'&&await verifyAgain()){
  try{
   const raw=await inventory(),keys=['clientCount','embeddedPortraits','cloudPortraitReferences','cloudConsentRecorded','cloudPendingOrRetired','portraitsBlockedByCurrentReview','portraitsWithoutProgressConsent','invalidEmbeddedPortraits'];
   if(raw?.clientCount===result.clientCount&&keys.every(k=>Number.isSafeInteger(raw[k])&&raw[k]>=0&&raw[k]<=result.clientCount))portraitCounts=Object.fromEntries(keys.map(k=>[k,raw[k]]));
  }catch{}
 }
 if(!await verifyAgain())throw Error('Session expired');
 return {...result,portraitCounts,portraitBytesVerified:false,passed:result.anonymousDenied&&result.coachManifestCompatible&&result.rosterCompatible&&result.cloudinaryReachable,otherAccountIsolationVerified:false,liveMediaWriteVerified:false,productionDeploymentVerified:false};
}

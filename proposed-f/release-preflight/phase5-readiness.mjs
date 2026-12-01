// Offline release checklist only. Never calls providers or authorizes deployment.
// Evidence is a local operator attestation, not cryptographic proof of live verification.
export const gates=Object.freeze({
  automated:Object.freeze(['exactCommitCiPassed','lockedDesignPassed','nativeCoachCoveragePassed','nativeClientCoveragePassed']),
  firebase:Object.freeze(['existingProjectVerified','deployedRulesInspected','anonymousDenied','clientALegacyDenied','clientBLegacyDenied','crossClientReadsDenied','crossClientWritesDenied','revocationVerified','liveScopedSyncVerified']),
  cloudinary:Object.freeze(['privateCanaryUploaded','anonymousDeliveryDenied','exactBytesVerified','canaryRemoved','cleanupCertain','clientMediaAuthorizationVerified','consentPolicyResolved']),
  release:Object.freeze(['authenticatedCandidateReviewed','committedBackupVerified','separateMediaCoverageVerified','unsyncedRecordsReconciled','productionRollbackVerified','productionBranchUnchanged','releaseOwnerReviewed'])
});
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const validTime=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
export function assessPhase5({candidateCommit,evidence,now=new Date(),maxAgeHours=24}={}){
 if(!sha(candidateCommit)||!(now instanceof Date)||!Number.isFinite(+now)||!Number.isFinite(maxAgeHours)||maxAgeHours<=0||maxAgeHours>24)throw Error('Invalid release context');
 const sections={};let outstanding=0;
 for(const [section,checks] of Object.entries(gates)){
  const e=evidence?.[section];
  const fresh=validTime(e?.verifiedAt)&&Date.parse(e.verifiedAt)<=+now&&+now-Date.parse(e.verifiedAt)<=maxAgeHours*3600000;
  const matching=e?.commit===candidateCommit;
  const sourceCorrect=e?.source===(section==='automated'?'ci':'live-owner-review');
  const missing=checks.filter(k=>!fresh||!matching||!sourceCorrect||!Object.hasOwn(e?.checks??{},k)||e.checks[k]!==true);
  outstanding+=missing.length;sections[section]={passed:missing.length===0,missing};
 }
 return {candidateCommit,sections,outstanding,readyForOwnerLaunchDecision:outstanding===0,productionAuthorized:false};
}

// INACTIVE candidate only. Not imported by any hosted route or live adapter.
// Review of the original Main consent model. Never modifies a record, grants
// permission, returns bytes/URLs, or substitutes for real authorization.
// A future authenticated server caller must bind confirmations to the exact
// client and image and obtain owner approval before enabling this policy.
import {sourceHash} from '../../lib/cloud-consent.mjs';
const hashPattern=/^[a-f0-9]{64}$/;
const validStamp=x=>typeof x==='string'&&Number.isFinite(Date.parse(x));
const idValid=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(x)&&!['__proto__','constructor','prototype'].includes(x);
export async function reviewLegacyPortraitCandidate(client,{coachVerified=false,policyApproved=false,embeddedConfirmation=null}={}){
 const result={embedded:false,cloud:false};
 if(coachVerified!==true||policyApproved!==true||!idValid(client?.id))return result;
 const source=client.profilePhoto;
 if(typeof source!=='string'||source.length>500000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(source))return result;
 const data=source.slice(23);
 if(data.length%4!==0)return result;
 try{const b=atob(data);if(b.length<4||b.charCodeAt(0)!==255||b.charCodeAt(1)!==216||b.charCodeAt(2)!==255)return result;}catch{return result;}
 const hash=await sourceHash(source);
 // The old editor's notice is evidence of a permission workflow, not proof
 // that each historical image was saved with genuine permission.
 result.embedded=embeddedConfirmation?.clientId===client.id&&embeddedConfirmation.sourceHash===hash&&embeddedConfirmation.confirmed===true;
 const copy=client.cloudCopy;
 // Explicit per-image cloud consent, a current source association, and no
 // pending/retired collision or withdrawal. Does not verify actual cloud bytes.
 result.cloud=!!copy&&typeof copy.asset==='string'&&hashPattern.test(copy.asset)&&validStamp(copy.consentAt)&&copy.sourceHash===hash&&copy.mime==='image/webp'&&Number.isSafeInteger(copy.size)&&copy.size>0&&copy.size<=15*1024*1024&&!copy.revokedAt&&!copy.stale&&client.cloudPending?.asset!==copy.asset&&client.cloudRetired?.asset!==copy.asset;
 return result;
}

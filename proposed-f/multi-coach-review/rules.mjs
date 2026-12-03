// REVIEW ONLY: isolated multi-coach candidate; not wired into builds or deployments.
import {readFile} from 'node:fs/promises';
export async function multiCoachRules(){
 let s=await readFile(new URL('../production-candidate/firestore-v4.rules.fragment',import.meta.url),'utf8');
 const exact=(a,b)=>{if(s.split(a).length!==2)throw Error('Unexpected candidate rule structure: '+a);s=s.replace(a,()=>b);};
 exact('match /icareV4/workspace {','match /icareV4Tenants/{tenantId} {');
 s=s.replaceAll('/documents/icareV4/workspace/','/documents/icareV4Tenants/$(tenantId)/');
 exact("function coach() { return request.auth != null && request.auth.uid == '__V4_REVIEWED_COACH_UID__' && request.auth.token.email_verified == true; }",`function identityPath() { return /databases/$(database)/documents/icareV4Identities/$(request.auth.uid); }
  function member(role) { return request.auth != null && request.auth.token.email_verified == true && exists(identityPath()) && get(identityPath()).data.tenantId == tenantId && get(identityPath()).data.role == role && get(identityPath()).data.status == 'active'; }
  function coach() { return member('coach'); }`);
 exact("function signed() { return request.auth != null && request.auth.token.email_verified == true; }","function signed() { return member('client'); }");
 exact("d.uid != '__V4_REVIEWED_COACH_UID__' && ","");
 exact("allow get: if coach() || (request.auth != null && request.auth.uid == uid);","allow get: if coach() || (signed() && request.auth.uid == uid);");
 // Trusted beta operator provisions memberships and reciprocal account mappings.
 exact("allow create: if coach() && validAccount(request.resource.data,uid) && request.resource.data.status == 'pending' && request.resource.data.createdAt == request.time && !exists(indexPath(request.resource.data.clientId)) && getAfter(indexPath(request.resource.data.clientId)).data.uid == uid && getAfter(indexPath(request.resource.data.clientId)).data.clientId == request.resource.data.clientId && permissionShape(getAfter(permissionPath(request.resource.data.clientId)).data);","allow create: if false;");
 exact("allow create: if coach() && validId(cid) && request.resource.data.keys().hasOnly(['uid','clientId']) && request.resource.data.clientId == cid && validId(request.resource.data.uid) && !exists(accountPath(request.resource.data.uid)) && getAfter(accountPath(request.resource.data.uid)).data.clientId == cid && getAfter(accountPath(request.resource.data.uid)).data.uid == request.resource.data.uid;","allow create: if false;");
 // Remove obsolete review comments before checking for unresolved placeholders.
 s=s.split('\n').filter(line=>!line.trimStart().startsWith('//')).join('\n');
 if(s.includes('__V4_REVIEWED_COACH_UID__')||s.includes('/documents/icareV4/workspace/'))throw Error('Unconverted single-coach scope');
 return `rules_version = '2';
service cloud.firestore {
 match /databases/{database}/documents {
  match /icareV4Identities/{uid} {
   allow get: if request.auth != null && request.auth.token.email_verified == true && request.auth.uid == uid;
   allow list, create, update, delete: if false;
  }
  ${s}
  match /{document=**} { allow read, write: if false; }
 }
}
`;
}

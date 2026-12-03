// Pure validation and create-only document plan. No Firebase Admin calls.
import {idValid,preset} from '../authorization/policy.mjs';
export function provisionPlan(input){
 if(!Array.isArray(input)||!input.length)throw Error('Memberships required');
 const seen=new Set(),clients=new Set(),coaches=new Set(),out=[];
 for(const m of input){
  if(!idValid(m?.uid)||!idValid(m?.tenantId)||!['coach','client'].includes(m.role)||seen.has(m.uid))throw Error('Invalid or duplicate membership');
  seen.add(m.uid);
  if(m.role==='coach'){if(m.clientId!==undefined)throw Error('Coach cannot have client mapping');coaches.add(m.tenantId);}
  else {const key=m.tenantId+'/'+m.clientId;if(!idValid(m.clientId)||clients.has(key))throw Error('Invalid or duplicate client association');clients.add(key);}
 }
 for(const m of input){
  if(!coaches.has(m.tenantId))throw Error('Every tenant requires a coach');
  out.push({path:'icareV4Identities/'+m.uid,data:{tenantId:m.tenantId,role:m.role,status:'active'}});
  if(m.role==='client'){
   const p='icareV4Tenants/'+m.tenantId+'/',cid=m.clientId;
   const permissions=preset('Standard Client');
   for(const k of ['uploadPhotos','viewPhotos','uploadDocuments','viewResources','exportOwn'])permissions[k]=false;
   out.push({path:p+'accounts/'+m.uid,data:{uid:m.uid,clientId:cid,status:'active'},timestamps:true},{path:p+'clientAccountIndex/'+cid,data:{uid:m.uid,clientId:cid}},{path:p+'clients/'+cid+'/permissions/current',data:permissions},{path:p+'clients/'+cid+'/communicationAccess/current',data:{read:false,send:false}});
  }
 }
 return out;
}

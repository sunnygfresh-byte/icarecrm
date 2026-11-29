// Review-only; no hosting or database mutations. Unknown evidence fails closed.
export const original=Object.freeze({version:'V3.3 Academy',commit:'cc1ff1bab63ef319aba822617d7d19a40087b22e',source:'https://github.com/sunnygfresh-byte/icarecrm/tree/cc1ff1bab63ef319aba822617d7d19a40087b22e'});
export function recoveryReview({admin=false,reauthenticated=false,isolatedPreview=false,originalDeploymentVerified=false,schemaCompatible=false,backupVerified=false,reconciliationVerified=false,maintenanceVerified=false,ownerConfirmed=false}={}){
 if(!admin)return {allowed:false,reason:'Administrator only'};
 if(isolatedPreview&&originalDeploymentVerified&&schemaCompatible)return {allowed:true,action:'open-original',mutates:false};
 const ready=reauthenticated&&originalDeploymentVerified&&schemaCompatible&&backupVerified&&reconciliationVerified&&maintenanceVerified&&ownerConfirmed;
 return {allowed:false,action:ready?'request-reviewed-rollback':'blocked',mutates:false,reason:ready?'Separate hosting operation and authorization required':'Verify deployment, schema compatibility, backups, reconciliation, maintenance, reauthentication and owner confirmation'};
}

// Existing media permissions only. Preserve unrelated settings and reject stale edits.
export const r12MediaPermissionKeys=['uploadPhotos','viewPhotos','uploadDocuments','viewResources'];
export function r12MediaPermissionSnapshot(value){
 if(!value||typeof value!=='object'||!r12MediaPermissionKeys.every(k=>typeof value[k]==='boolean'))throw Error('Media permission state unavailable');
 return Object.fromEntries(r12MediaPermissionKeys.map(k=>[k,value[k]]));
}
export function r12MediaPermissionCommand(input){
 const expectedKeys=r12MediaPermissionKeys.flatMap(k=>[k,'expected_'+k]);
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==8||!expectedKeys.every(k=>Object.hasOwn(input,k)&&['yes','no'].includes(input[k])))throw Error('Invalid permission command');
 return {desired:Object.fromEntries(r12MediaPermissionKeys.map(k=>[k,input[k]==='yes'])),expected:Object.fromEntries(r12MediaPermissionKeys.map(k=>[k,input['expected_'+k]==='yes']))};
}
export function r12MediaPermissionChanges(current,command){
 const snapshot=r12MediaPermissionSnapshot(current);
 if(r12MediaPermissionKeys.some(k=>snapshot[k]!==command.expected[k]))throw Error('Permissions changed; refresh and retry');
 return Object.fromEntries(r12MediaPermissionKeys.filter(k=>snapshot[k]!==command.desired[k]).map(k=>[k,command.desired[k]]));
}

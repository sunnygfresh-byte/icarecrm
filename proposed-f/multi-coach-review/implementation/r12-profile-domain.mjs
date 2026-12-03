// Pure validation for coach-owned existing profile fields. Do not create a new client or change its ID.
export function profileEdit(input){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).sort().join(',')!=='displayName,expectedDisplayName,expectedProgram,expectedStartDate,program,startDate')throw Error('Unexpected profile fields');
 const result={};
 for(const [key,max] of [['displayName',120],['program',120],['startDate',10],['expectedDisplayName',120],['expectedProgram',120],['expectedStartDate',10]]){
  const value=input[key];if(typeof value!=='string'||value.length>max)throw Error('Invalid profile field');
  result[key]=key.startsWith('expected')?value:value.trim();
 }
 if(!result.displayName)throw Error('Display name required');
 if(result.startDate){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(result.startDate))throw Error('Invalid start date');
  const parsed=new Date(result.startDate+'T00:00:00Z');
  if(!Number.isFinite(+parsed)||parsed.toISOString().slice(0,10)!==result.startDate)throw Error('Invalid start date');
 }
 return result;
}
export function profileChanges(input,current,cid){
 if(!current||current.clientId!==cid||current.displayName!==input.expectedDisplayName||current.program!==input.expectedProgram||current.startDate!==input.expectedStartDate)throw Error('Profile changed; refresh before saving');
 return {displayName:input.displayName,program:input.program,startDate:input.startDate};
}

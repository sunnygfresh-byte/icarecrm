// Pure validation for coach-owned existing profile fields. Do not create a new client or change its ID.
export function profileEdit(input){
 const base=['displayName','expectedDisplayName','expectedProgram','expectedStartDate','program','startDate'],extra=['durationWeeks','pausedDays','pauseStartDate','programTimezone'];const scheduleKeys=extra.flatMap(k=>[k,'expected'+k[0].toUpperCase()+k.slice(1)]);
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Unexpected profile fields');
 const keys=Object.keys(input);const scheduled=scheduleKeys.every(k=>Object.hasOwn(input,k));if(base.some(k=>!Object.hasOwn(input,k))||keys.length!==(scheduled?base.length+scheduleKeys.length:base.length)||keys.some(k=>!base.includes(k)&&!(scheduled&&scheduleKeys.includes(k))))throw Error('Unexpected profile fields');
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
 if(scheduled){
  for(const k of extra){const expected='expected'+k[0].toUpperCase()+k.slice(1);if(typeof input[k]!=='string'||typeof input[expected]!=='string'||input[k].length>80||input[expected].length>80)throw Error('Invalid schedule field');result[k]=input[k].trim();result[expected]=input[expected];}
  const d=result.durationWeeks,paused=result.pausedDays,zone=result.programTimezone,pause=result.pauseStartDate;
  if(d===''&&paused===''&&zone===''&&pause===''){result.schedule=null;}
  else{
   if(!result.program||!result.startDate||!/^\d{1,3}$/.test(d)||+d<1||+d>520||!/^\d{1,4}$/.test(paused)||+paused>3650||!zone)throw Error('Provide program, start date, duration, paused days and timezone');
   try{new Intl.DateTimeFormat('en-CA',{timeZone:zone}).format();}catch{throw Error('Invalid program timezone');}
   if(pause){const date=new Date(pause+'T00:00:00Z');if(!/^\d{4}-\d{2}-\d{2}$/.test(pause)||!Number.isFinite(+date)||date.toISOString().slice(0,10)!==pause||pause<result.startDate)throw Error('Invalid pause start date');}
   result.schedule={durationWeeks:+d,pausedDays:+paused,pauseStartDate:pause,programTimezone:zone};
  }
 }
 return result;
}
export function profileChanges(input,current,cid){
 if(!current||current.clientId!==cid||current.displayName!==input.expectedDisplayName||current.program!==input.expectedProgram||current.startDate!==input.expectedStartDate)throw Error('Profile changed; refresh before saving');
 const changes={displayName:input.displayName,program:input.program,startDate:input.startDate};
 const keys=['durationWeeks','pausedDays','pauseStartDate','programTimezone'];const hasSchedule=keys.some(k=>Object.hasOwn(current,k));
 if(!Object.hasOwn(input,'schedule')){if(hasSchedule&&(current.program!==input.program||current.startDate!==input.startDate))throw Error('Update program schedule together with assignment');return changes;}
 for(const k of keys){const old='expected'+k[0].toUpperCase()+k.slice(1);if(String(current[k]??'')!==input[old])throw Error('Program schedule changed; refresh before saving');}
 if(input.schedule)return {...changes,...input.schedule};
 if(hasSchedule)throw Error('Enter a complete schedule for this assigned program; existing schedule cannot be silently removed');
 return changes;
}

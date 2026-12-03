export function dashboardMetrics(rows){
 return [['workouts','Workouts','training'],['calendar','Appointments','calendar'],['checkins','Check-ins','forms'],['messages','Messages','messages']].map(([key,label,route])=>{
  const data=rows?.[key];
  return {label,route,value:!Array.isArray(data)?'—':data.length>=100?'100+':String(data.length),caption:!Array.isArray(data)?'Awaiting server confirmation':'Selected client · recent records'};
 });
}
export function messagingInput(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).sort().join(',')!=='read,send'||!['yes','no'].includes(value.read)||!['yes','no'].includes(value.send)||(value.send==='yes'&&value.read!=='yes'))throw Error('Invalid messaging permissions');
 return {read:value.read==='yes',send:value.send==='yes'};
}

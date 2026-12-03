pages.home=guard(p=>{
 const groups=[['programs','Programs','train'],['workouts','Workouts','train'],['calendar','Appointments','calendar'],['checkins','Check-ins','checkin'],['messages','Messages','messages'],['nutritionLogs','Nutrition logs','nutrition']];
 const tiles=groups.map(([key,label,route])=>{
  const data=p.rows?.[key],count=Array.isArray(data)?(data.length>=100?'100+':String(data.length)):'—';
  return '<button type="button" class="item" data-page="'+route+'"><span class="grow"><strong>'+h(label)+'</strong><span class="muted small">'+(Array.isArray(data)?'Confirmed records':'Access unavailable or awaiting confirmation')+'</span></span><strong>'+count+'</strong></button>';
 }).join('');
 return heading('Welcome, '+h(p.displayName),'Your verified coaching workspace')+card('Your program',line(p.program,p.startDate))+card('Your coaching overview',tiles);
});
// Calendar weeks are elapsed scheduled days, not proof of completed workouts.
function r12ProgramSchedule(row,now=new Date()){
 const name=typeof row?.program==='string'?row.program.trim():'';
 const none={label:name||'Your coaching journey',week:null,total:null,state:'unconfirmed'};
 const day=v=>{if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return null;const d=new Date(v+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===v?+d/86400000:null;};
 const start=day(row?.startDate),total=row?.durationWeeks,paused=row?.pausedDays,zone=row?.programTimezone,pause=row?.pauseStartDate;
 if(!name||start===null||!Number.isSafeInteger(total)||total<1||total>520||!Number.isSafeInteger(paused)||paused<0||paused>3650||typeof zone!=='string'||!zone||typeof pause!=='string'||!Number.isFinite(+now))return none;
 let today;try{const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(x=>[x.type,x.value]));today=day(p.year+'-'+p.month+'-'+p.day);}catch{return none;}
 const frozen=pause?day(pause):null;
 if(today===null||pause&&(frozen===null||frozen<start||frozen>today||paused>frozen-start)||(!pause&&paused>Math.max(0,today-start)))return none;
 if(today<start)return {label:name+' · Starts '+row.startDate,total,week:null,state:'scheduled'};
 const elapsed=(frozen??today)-start-paused,week=Math.min(total,Math.floor(elapsed/7)+1);
 if(elapsed<0)return none;
 const state=pause?'paused':elapsed>=total*7?'scheduled-end':'active';
 return {label:name+' · Week '+week+' of '+total+(pause?' · Paused':''),week,total,state};
}

import test from 'node:test';import assert from 'node:assert/strict';const row={program:'Stronger 40+',startDate:'2026-10-10',durationWeeks:16,pausedDays:0,pauseStartDate:'',programTimezone:'America/Toronto'};test('schedule week, pause, extension, local boundary and unavailable',()=>{const now=new Date('2026-12-05T17:00:00Z');assert.equal(r12ProgramSchedule(row,now).label,'Stronger 40+ · Week 9 of 16');assert.equal(r12ProgramSchedule({...row,durationWeeks:20,pausedDays:7},now).label,'Stronger 40+ · Week 8 of 20');assert.equal(r12ProgramSchedule({...row,pauseStartDate:'2026-11-14'},now).label,'Stronger 40+ · Week 6 of 16 · Paused');assert.equal(r12ProgramSchedule({...row,durationWeeks:undefined},now).week,null);assert.equal(r12ProgramSchedule(row,new Date('2026-10-17T03:59:00Z')).week,1);assert.equal(r12ProgramSchedule(row,new Date('2026-10-17T04:00:00Z')).week,2);});

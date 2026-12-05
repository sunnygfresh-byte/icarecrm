const adminTargets=new WeakMap();
let r12CoachScheduleTimer;
function dashboardSummary(data,root){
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

function validDay(s){if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const d=new Date(s+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===s;}
function clock(now,zone){if(!(now instanceof Date)||!Number.isFinite(+now)||!zone)return null;try{const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now).map(x=>[x.type,x.value]));return {day:p.year+'-'+p.month+'-'+p.day,time:p.hour+':'+p.minute};}catch{return null;}}
const validTime=s=>typeof s==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(s);
function nextSession(rows,now=new Date(),zone=Intl.DateTimeFormat().resolvedOptions().timeZone){if(!Array.isArray(rows)||rows.length>=100)return null;const c=clock(now,zone);if(!c||rows.some(r=>!validDay(r?.date)||!validTime(r.time)))return null;const items=rows.filter(r=>r.date+'T'+r.time>=c.day+'T'+c.time).sort((a,b)=>(a.date+'T'+a.time).localeCompare(b.date+'T'+b.time));if(!items.length)return {kind:'empty'};const r=items[0];return {kind:'scheduled',day:r.date,time:r.time,weekday:new Intl.DateTimeFormat('en-US',{weekday:'short',timeZone:'UTC'}).format(new Date(r.date+'T00:00:00Z'))};}
function adherence(x,now=new Date()){if(x?.confirmed!==true||x?.complete!==true||typeof x.coachUid!=='string'||!x.coachUid||!Array.isArray(x.roster)||!Array.isArray(x.assignments)||!Array.isArray(x.completions))return null;const c=clock(now,x.timezone);if(!c)return null;const d=new Date(c.day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()-d.getUTCDay());const week=d.toISOString().slice(0,10);const all=new Set(),active=new Set();for(const r of x.roster){if(typeof r?.clientId!=='string'||!r.clientId||r.coachUid!==x.coachUid||typeof r.active!=='boolean'||all.has(r.clientId))return null;all.add(r.clientId);if(r.active)active.add(r.clientId);}const due=new Set(),seen=new Set(),key=(cid,id)=>JSON.stringify([cid,id]);for(const r of x.assignments){if(!all.has(r?.clientId)||typeof r.id!=='string'||!r.id||!validDay(r.dueDate)||!validTime(r.dueTime))return null;const k=key(r.clientId,r.id);if(seen.has(k))return null;seen.add(k);if(active.has(r.clientId)&&r.dueDate>=week&&r.dueDate+'T'+r.dueTime<=c.day+'T'+c.time)due.add(k);}const done=new Set();for(const r of x.completions){if(!all.has(r?.clientId)||typeof r.assignmentId!=='string'||!r.assignmentId||typeof r.completedAt!=='string'||!/^\d{4}-\d{2}-\d{2}T/.test(r.completedAt)||!/(?:Z|[+-]\d{2}:\d{2})$/.test(r.completedAt)||!Number.isFinite(Date.parse(r.completedAt)))return null;const k=key(r.clientId,r.assignmentId);if(due.has(k)&&Date.parse(r.completedAt)<=+now)done.add(k);}return due.size?{completed:done.size,due:due.size,percent:Math.round(done.size*100/due.size)}:null;}
function strengthSeries(x){if(x?.confirmed!==true||x?.complete!==true||typeof x.exerciseId!=='string'||!x.exerciseId||!Array.isArray(x.rows)||!Number.isInteger(x.reps))return null;const points=[],ids=new Set();for(const r of x.rows){if(r?.exerciseId!==x.exerciseId)continue;if(typeof r.id!=='string'||!r.id||ids.has(r.id)||typeof r.at!=='string'||!/(?:Z|[+-]\d{2}:\d{2})$/.test(r.at)||!Number.isFinite(Date.parse(r.at))||r.unit!=='kg'||!Number.isFinite(r.weightKg)||r.weightKg<0||r.reps!==x.reps)return null;ids.add(r.id);points.push({time:Date.parse(r.at),value:r.weightKg});}points.sort((a,b)=>a.time-b.time);return points.length>=2&&!points.some((p,i)=>i&&points[i-1].time===p.time)?points:null;}
function progress(x){if(x?.confirmed!==true||x?.complete!==true||!Array.isArray(x.milestones)||!x.milestones.length)return null;const ids=new Set();let completed=0;for(const m of x.milestones){if(typeof m?.id!=='string'||!m.id||ids.has(m.id)||typeof m.completed!=='boolean')return null;ids.add(m.id);if(m.completed)completed++;}return {completed,total:ids.size,percent:Math.round(100*completed/ids.size)};}

function r12Chart(series){
 if(!series||series.length<2)return '<div class="r12-chart-empty" role="img" aria-label="Strength history unavailable">Comparable strength history not available</div>';
 const values=series.map(p=>p.value),times=series.map(p=>p.time),lo=Math.min(...values),hi=Math.max(...values),step=Math.max(1,Math.ceil((hi-lo||Math.max(1,hi*.1))/4)),min=Math.max(0,Math.floor(lo/step)*step-step),max=Math.max(min+step*4,Math.ceil(hi/step)*step+step);
 const span=times.at(-1)-times[0],xs=times.map(t=>44+445*(t-times[0])/span),ys=values.map(v=>145-112*(v-min)/(max-min)),path=xs.map((x,i)=>(i?'L':'M')+x.toFixed(2)+' '+ys[i].toFixed(2)).join('');
 let ticks='';for(let i=0;i<=4;i++){const v=min+(max-min)*i/4,y=145-112*i/4;ticks+='<line x1="34" y1="'+y+'" x2="510" y2="'+y+'" stroke="currentColor" opacity=".13"/><text x="28" y="'+(y+4)+'" font-size="11" fill="currentColor" text-anchor="end">'+Number(v.toFixed(1))+'</text>';}
 const dots=xs.map((x,i)=>'<circle cx="'+x+'" cy="'+ys[i]+'" r="4" stroke="#fff1e7" stroke-width="1.5" fill="var(--accent,#c9856b)"><title>'+values[i]+' kg</title></circle>'+((i===0||i===xs.length-1||xs.length<=6)?'<text x="'+x+'" y="165" font-size="11" text-anchor="middle" fill="currentColor">'+new Date(times[i]).toISOString().slice(5,10)+'</text>':'')).join('');
 return '<svg class="chart r12-strength-chart" viewBox="0 0 525 178" role="img" aria-label="Comparable strength in kilograms" style="width:100%;height:auto"><defs><linearGradient id="r12-strength-shade" x2="0" y2="1"><stop stop-color="#cf8a70" stop-opacity=".5"/><stop offset="1" stop-color="#cf8a70" stop-opacity=".06"/></linearGradient></defs>'+ticks+'<path d="'+path+'V145H44Z" fill="url(#r12-strength-shade)"/><path class="r12-strength-line" d="'+path+'" stroke="var(--accent,#c9856b)" stroke-width="2.5" fill="none"/>'+dots+'</svg>';
}
function r12CoachGauge(result){
 const v=result?.percent;
 const base='<svg data-r12-motion-gauge="adherence" class="gauge" viewBox="0 0 150 150" role="img" aria-label="'+(Number.isInteger(v)?v+' percent client program adherence':'Client Program Adherence unavailable')+'"><circle cx="75" cy="75" r="54" fill="none" stroke="currentColor" opacity=".13" stroke-width="18" stroke-dasharray="270 340" transform="rotate(130 75 75)" stroke-linecap="round"/>';
 const length=Number.isInteger(v)?270*v/100:0,colors=['#66862a','#91b33d','#bed967'];
 const fill=colors.map((color,i)=>{const n=Math.max(0,Math.min(90,length-i*90));return n?'<circle data-r12-motion-arc cx="75" cy="75" r="54" stroke="'+color+'" stroke-dasharray="'+n+' 340" transform="rotate('+(130+i*90/340*360)+' 75 75)"/>':'';}).join('');
 return base+'<g fill="none" stroke-width="18" stroke-linecap="round">'+fill+'</g><text data-r12-motion-count="adherence" x="75" y="84" text-anchor="middle" font-family="Georgia" font-size="34" fill="currentColor">'+(Number.isInteger(v)?v+'%':'—')+'</text></svg>';
}
function r12ClientGauge(result){
 const v=result?.percent,ok=Number.isInteger(v);
 return '<svg viewBox="0 0 120 120" role="img" aria-label="'+(ok?v+' percent program complete':'Program progress unavailable')+'"><circle cx="60" cy="60" r="50" stroke="#F4DDD0" stroke-opacity=".22" stroke-width="9" fill="none"/>'+(ok&&v>0?'<circle cx="60" cy="60" r="50" stroke="#E8B399" stroke-width="9" fill="none" stroke-dasharray="'+(314.16*v/100)+' 314.16" stroke-linecap="round" transform="rotate(-90 60 60)"/>':'')+'<text x="60" y="63" font-family="system-ui" font-weight="700" font-size="27" text-anchor="middle" fill="#FFF8F2">'+(ok?v+'%':'—')+'</text><text x="60" y="79" font-family="system-ui" font-size="10" text-anchor="middle" fill="#F4DDD0">'+(ok?'COMPLETE':'NO DATA')+'</text></svg>';
}

 const analytics=data.analytics?.clientId===data.clientId?data.analytics:null;const adherenceResult=adherence(analytics?.coach);const series=strengthSeries(analytics?.strength);const programProgress=progress(analytics?.program);

 const routeButton=(label,route,cls)=>{const b=node("button",label,cls);b.type="button";b.dataset.route=route;return b;};
 const header=node("div",undefined,"head"),brand=node("div",undefined,"mobilebrand");
 if(typeof brandMarkup==="function")brand.innerHTML=brandMarkup();else brand.append(node("span","iCare Fitness"));
 const directory=routeButton("Open client directory","clients","search");
 const profile=node("div",undefined,"profile");profile.append(routeButton("Messages","messages","pill"),node("span","Coach workspace"));
 header.append(brand,directory,profile);root.append(header);
 const heading=node("div",undefined,"greeting"),introText=node("div");
 const hour=new Date().getHours(),greet=hour<12?"Good morning":hour<18?"Good afternoon":"Good evening";
 introText.append(node("div","Welcome back,","kicker"),node("h1",greet+", Coach!"),node("p","Here’s your client overview for this week."));
 const week=node("div",undefined,"week");week.setAttribute("aria-label","Current week, open calendar");
 const today=new Date(),first=new Date(today.getFullYear(),today.getMonth(),today.getDate()-today.getDay());
 for(let i=0;i<7;i++){const d=new Date(first);d.setDate(first.getDate()+i);const b=routeButton(d.toLocaleDateString("en-US",{weekday:"short"}),"calendar",d.toDateString()===today.toDateString()?"active":"");b.append(document.createElement("br"),document.createTextNode(String(d.getDate())));b.setAttribute("aria-label",d.toLocaleDateString("en-US",{dateStyle:"full"})+" — open calendar");week.append(b);}
 heading.append(introText,week);root.append(heading);if(typeof brandHome==="function")brandHome();if(typeof fInstallControls==="function")fInstallControls();
 // The approved hero uses hybrid layout and a rose-gold action. Its demo
 // milestone gauge is not a valid measurement for an authenticated client.
 const hero=node("section",undefined,"hero hybrid");
 const intro=node("div");intro.append(node("div","Coach workspace · Momentum & Journey","eyebrow"),node("h2","Stronger clients. Stronger journeys."),node("p","Guide more clients to build strength, energy, and long-term wellness."));
 const action=node("button","Review client programs →","hero-action");action.type="button";action.dataset.route="training";intro.append(action);
 const summary=node("div",undefined,"hybrid-ring");summary.innerHTML=r12CoachGauge(adherenceResult);
 summary.append(node("small","Client adherence · this week"));
 hero.append(intro,summary);root.append(hero);
 const metrics=node("div",undefined,"metrics");
 const overview=[{label:"Pending Clients",route:"clients",caption:"New inquiries & onboarding",icon:"clients",kind:"stat-workouts"},{label:"Needs Attention",route:"forms",caption:"Check-ins, missed sessions, or plan updates",icon:"alert",kind:"stat-plan"},{label:"Sessions This Week",route:"calendar",caption:"Weekly total not confirmed",icon:"calendar",kind:"stat-next"},{label:"Workout Plans Completed",route:"training",caption:"Completion not confirmed",icon:"trophy",kind:"stat-streak"}];
 for(const item of overview){
  const button=node("button",undefined,"metric");button.type="button";button.dataset.route=item.route;button.classList.add("stat-polished",item.kind);
  const span=node("span",undefined,"stat-bottom"),values=node("span",undefined,"stat-data");values.append(node("b","—"),node("small",item.caption));button.setAttribute("aria-label",item.label+": aggregate not confirmed");span.append(values);const visual=node("span",undefined,"stat-visual");visual.setAttribute("aria-hidden","true");if(typeof ico==="function")visual.innerHTML=ico(item.icon);span.append(visual);button.append(node("strong",item.label),span);metrics.append(button);
 }
 root.append(metrics);
 const grid=node("div",undefined,"grid r12-home-detail-grid");
 const detailCard=(title,route,body)=>{const c=node("article",undefined,"card"),row=node("div",undefined,"row");const heading=node("h3");const icon={progress:"progress",clients:"clients",training:"trophy",messages:"messages"}[route];if(typeof ico==="function")heading.insertAdjacentHTML("beforeend",ico(icon));heading.append(document.createTextNode(" "+title));row.append(heading,routeButton("Open →",route,"pill"));c.append(row,body);grid.append(c);};
 const strength=node("div");strength.style.minHeight="175px";strength.innerHTML=r12Chart(series);
 detailCard("Strength Over Time","progress",strength);
 const client=node("div");const programLabel=node("p",r12ProgramSchedule(data.rows.profile?.[0]).label);programLabel.dataset.r12ProgramLabel="1";clearInterval(r12CoachScheduleTimer);if(typeof read==="function")r12CoachScheduleTimer=setInterval(()=>{const fresh=read();if(!programLabel.isConnected||!fresh||fresh.clientId!==data.clientId){clearInterval(r12CoachScheduleTimer);return;}programLabel.textContent=r12ProgramSchedule(fresh.rows.profile?.[0]).label;},60000);client.append(node("strong",data.rows.profile?.[0]?.displayName||"Selected client"),programLabel,node("small",programProgress?programProgress.percent+"% complete":"Progress percentage is not confirmed."));
 if(programProgress){const track=node("span",undefined,"track"),fill=node("span");fill.style.width=programProgress.percent+"%";fill.dataset.r12MotionBar="selected-program";track.append(fill);client.append(track);}client.style.minHeight="175px";detailCard("Client Progress","clients",client);
 const milestones=node("div");milestones.append(node("p",programProgress?programProgress.completed+" / "+programProgress.total+" verified milestones":"Milestone completion is not confirmed."),node("small","Open the assigned programs to review available records."));
 detailCard("Overall Program Progress","training",milestones);
 const recent=node("div");for(const [key,label] of [["messages","Messages"],["checkins","Check-ins"]]){const rows=data.rows[key];recent.append(node("p",label+": "+(Array.isArray(rows)?(rows.length>=100?"100+":String(rows.length)):"Not confirmed")));}
 detailCard("Messages & Tasks","messages",recent);root.append(grid);
 const scoped=node("section",undefined,"card r12-scoped-records");scoped.append(node("h3","Selected client · confirmed records"),node("p",data.rows.profile?.[0]?.displayName||"Selected client"));
 for(const item of dashboardMetrics(data.rows)){const row=node("div",undefined,"row");row.append(routeButton(item.label,item.route,"pill"),node("strong",item.value));scoped.append(row);}
 root.append(scoped);
 if(typeof r12DashboardMotion==='function')r12DashboardMotion(root,'coach',data.clientId);
}
function messagingSettings(data,root){
 const card=node("section",undefined,"card");card.append(node("h3","Client messaging permissions"));
 const form=node("form");form.dataset.scopedAction="setMessaging";adminTargets.set(form,data.clientId);
 const feedback=node("p","Checking current permissions…");feedback.setAttribute("role","status");
 for(const [key,label] of [["read","View messages"],["send","Send messages"]]){
  const field=node("label",label,"field"),select=node("select");select.name=key;select.disabled=true;
  for(const [value,text] of [["no","Not allowed"],["yes","Allowed"]]){const option=node("option",text);option.value=value;select.append(option);}
  field.append(select);form.append(field);
 }
 const submit=node("button","Save messaging permissions","pill");submit.type="submit";submit.disabled=true;form.append(submit);card.append(feedback,form);root.append(card);
 void Promise.resolve().then(()=>host.__icareScopedCoachCommunication(window,data.clientId)).then(value=>{
  if(!form.isConnected||read()?.clientId!==data.clientId)return;
  for(const key of ["read","send"]){form.elements[key].value=value[key]?"yes":"no";form.elements[key].disabled=false;}
  submit.disabled=false;feedback.textContent="Server-confirmed settings. Sending requires view access.";
 }).catch(()=>{if(form.isConnected)feedback.textContent="Permissions unavailable. No changes can be saved.";});
}

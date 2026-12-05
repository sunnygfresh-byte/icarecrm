const adminTargets=new WeakMap();
function dashboardSummary(data,root){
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
 const summary=node("div",undefined,"hybrid-ring");summary.innerHTML="<svg class=\"gauge\" viewBox=\"0 0 150 150\" aria-label=\"Client Program Adherence unavailable\" role=\"img\"><circle cx=\"75\" cy=\"75\" r=\"54\" fill=\"none\" stroke=\"currentColor\" opacity=\".13\" stroke-width=\"18\" stroke-dasharray=\"270 340\" transform=\"rotate(130 75 75)\" stroke-linecap=\"round\"/><text x=\"75\" y=\"84\" text-anchor=\"middle\" font-family=\"Georgia\" font-size=\"34\" fill=\"currentColor\">—</text></svg>";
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
 const strength=node("div");strength.style.minHeight="175px";strength.append(node("p","Comparable strength history is not confirmed."),node("small","No sample chart values are used."));
 detailCard("Strength Over Time","progress",strength);
 const client=node("div");client.append(node("strong",data.rows.profile?.[0]?.displayName||"Selected client"),node("p",data.rows.profile?.[0]?.program||"Program not confirmed"),node("small","Progress percentage is not confirmed."));
 client.style.minHeight="175px";detailCard("Client Progress","clients",client);
 const milestones=node("div");milestones.append(node("p","Milestone completion is not confirmed."),node("small","Open the assigned programs to review available records."));
 detailCard("Overall Program Progress","training",milestones);
 const recent=node("div");for(const [key,label] of [["messages","Messages"],["checkins","Check-ins"]]){const rows=data.rows[key];recent.append(node("p",label+": "+(Array.isArray(rows)?(rows.length>=100?"100+":String(rows.length)):"Not confirmed")));}
 detailCard("Messages & Tasks","messages",recent);root.append(grid);
 const scoped=node("section",undefined,"card r12-scoped-records");scoped.append(node("h3","Selected client · confirmed records"),node("p",data.rows.profile?.[0]?.displayName||"Selected client"));
 for(const item of dashboardMetrics(data.rows)){const row=node("div",undefined,"row");row.append(routeButton(item.label,item.route,"pill"),node("strong",item.value));scoped.append(row);}
 root.append(scoped);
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

const adminTargets=new WeakMap();
function dashboardSummary(data,root){
 const routeButton=(label,route,cls)=>{const b=node("button",label,cls);b.type="button";b.dataset.route=route;return b;};
 const header=node("div",undefined,"head"),brand=node("div",undefined,"mobilebrand");
 if(typeof brandMarkup==="function")brand.innerHTML=brandMarkup();else brand.append(node("span","iCare Fitness"));
 const directory=routeButton("Open client directory","clients","search");
 const profile=node("div",undefined,"profile");profile.append(routeButton("Messages","messages","pill"),node("span","Coach workspace"));
 header.append(brand,directory,profile);root.append(header);
 const heading=node("div",undefined,"greeting"),introText=node("div");
 introText.append(node("div","Welcome back","kicker"),node("h1","Coaching overview"),node("p","Selected client: "+(data.rows.profile?.[0]?.displayName||"Not confirmed")));
 const week=node("div",undefined,"week");week.setAttribute("aria-label","Current week, open calendar");
 const today=new Date(),first=new Date(today.getFullYear(),today.getMonth(),today.getDate()-today.getDay());
 for(let i=0;i<7;i++){const d=new Date(first);d.setDate(first.getDate()+i);const b=routeButton(d.toLocaleDateString("en-US",{weekday:"short"}),"calendar",d.toDateString()===today.toDateString()?"active":"");b.append(document.createElement("br"),document.createTextNode(String(d.getDate())));b.setAttribute("aria-label",d.toLocaleDateString("en-US",{dateStyle:"full"})+" — open calendar");week.append(b);}
 heading.append(introText,week);root.append(heading);if(typeof brandHome==="function")brandHome();if(typeof fInstallControls==="function")fInstallControls();
 // The approved hero uses hybrid layout and a rose-gold action. Its demo
 // milestone gauge is not a valid measurement for an authenticated client.
 const hero=node("section",undefined,"hero hybrid");
 const intro=node("div");intro.append(node("div","Coach workspace · Momentum & Journey","eyebrow"),node("h2","Stronger clients. Stronger journeys."),node("p","Guide more clients to build strength, energy, and long-term wellness."));
 const action=node("button","Review client programs →","hero-action");action.type="button";action.dataset.route="training";intro.append(action);
 const summary=node("div",undefined,"hybrid-ring");summary.append(node("small","Selected client"),node("strong",data.rows.profile?.[0]?.program||"Program not confirmed"));
 hero.append(intro,summary);root.append(hero);
 const metrics=node("div",undefined,"metrics");
 for(const item of dashboardMetrics(data.rows)){
  const button=node("button",undefined,"metric");button.type="button";button.dataset.route=item.route;button.classList.add("stat-polished");
  const span=node("span",undefined,"stat-bottom"),values=node("span",undefined,"stat-data");values.append(node("b",item.value),node("small",item.caption));span.append(values);const visual=node("span",undefined,"stat-visual");visual.setAttribute("aria-hidden","true");if(typeof ico==="function")visual.innerHTML=ico(item.route==="forms"?"trophy":item.route);span.append(visual);button.append(node("strong",item.label),span);metrics.append(button);
 }
 root.append(metrics);
 const grid=node("div",undefined,"grid r12-home-detail-grid");
 const detailCard=(title,route,body)=>{const c=node("article",undefined,"card"),row=node("div",undefined,"row");row.append(node("h3",title),routeButton("Open →",route,"pill"));c.append(row,body);grid.append(c);};
 const strength=node("div");strength.append(node("p","Comparable strength history is not confirmed."),node("small","No sample chart values are used."));
 detailCard("Strength over time","progress",strength);
 const client=node("div");client.append(node("strong",data.rows.profile?.[0]?.displayName||"Selected client"),node("p",data.rows.profile?.[0]?.program||"Program not confirmed"),node("small","Progress percentage is not confirmed."));
 detailCard("Client progress","clients",client);
 const milestones=node("div");milestones.append(node("p","Milestone completion is not confirmed."),node("small","Open the assigned programs to review available records."));
 detailCard("Overall program progress","training",milestones);
 const recent=node("div");for(const [key,label] of [["messages","Messages"],["checkins","Check-ins"]]){const rows=data.rows[key];recent.append(node("p",label+": "+(Array.isArray(rows)?(rows.length>=100?"100+":String(rows.length)):"Not confirmed")));}
 detailCard("Messages & tasks","messages",recent);root.append(grid);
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

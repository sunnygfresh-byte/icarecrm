const adminTargets=new WeakMap();
function dashboardSummary(data,root){
 const heading=node("div",undefined,"greeting");
 heading.append(node("h1","Coaching overview"),node("p",data.rows.profile?.[0]?.displayName||"Selected client"));
 root.append(heading);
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
  const span=node("span",undefined,"stat-bottom"),values=node("span",undefined,"stat-data");values.append(node("b",item.value),node("small",item.caption));span.append(values);button.append(node("strong",item.label),span);metrics.append(button);
 }
 root.append(metrics);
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

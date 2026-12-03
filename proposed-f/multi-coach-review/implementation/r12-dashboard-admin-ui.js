const adminTargets=new WeakMap();
function dashboardSummary(data,root){
 const heading=node("div",undefined,"greeting");
 heading.append(node("h1","Coaching overview"),node("p",data.rows.profile?.[0]?.displayName||"Selected client"));
 root.append(heading);
 const metrics=node("div",undefined,"metrics");
 for(const item of dashboardMetrics(data.rows)){
  const button=node("button",undefined,"metric");button.type="button";button.dataset.route=item.route;
  const span=node("span");span.append(node("strong",item.label),node("b",item.value),node("small",item.caption));button.append(span);metrics.append(button);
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

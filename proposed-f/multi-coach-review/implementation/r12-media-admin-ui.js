const mediaAdminTargets=new WeakMap();
function r12MediaSettings(data,root){
 const card=node('section',undefined,'card');card.append(node('h3','Client media permissions'));
 const form=node('form');form.dataset.scopedAction='setR12MediaPermissions';mediaAdminTargets.set(form,data.clientId);
 const feedback=node('p','Checking current permissions…');feedback.setAttribute('role','status');
 const labels={uploadPhotos:'Upload progress photos',viewPhotos:'View progress photos',uploadDocuments:'Upload documents',viewResources:'View resources'};
 for(const key of Object.keys(labels)){
  const label=node('label',labels[key],'field'),select=node('select');select.name=key;select.disabled=true;
  for(const [value,title] of [['no','Not allowed'],['yes','Allowed']]){const o=node('option',title);o.value=value;select.append(o);}
  const expected=node('input');expected.type='hidden';expected.name='expected_'+key;
  label.append(select);form.append(label,expected);
 }
 const submit=node('button','Save media permissions','pill');submit.type='submit';submit.disabled=true;
 form.append(submit);card.append(feedback,form,node('p','Client consent is separate. These settings never grant consent on a client’s behalf.','small muted'));root.append(card);
 void Promise.resolve().then(()=>host.__icareScopedCoachMediaPermissions(window,data.clientId)).then(value=>{
  if(!form.isConnected||read()?.clientId!==data.clientId)return;
  for(const key of Object.keys(labels)){
   if(typeof value?.[key]!=='boolean')throw Error('Permission state unavailable');
   const v=value[key]?'yes':'no';form.elements[key].value=v;form.elements['expected_'+key].value=v;
  }
  for(const key of Object.keys(labels))form.elements[key].disabled=false;
  submit.disabled=false;feedback.textContent='Server-confirmed settings.';
 }).catch(()=>{if(form.isConnected)feedback.textContent='Permissions unavailable. No changes can be saved.';});
}

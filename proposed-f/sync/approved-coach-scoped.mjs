// Isolated V4 coach review derivative. No production entry or credentials.
import {createHash} from 'node:crypto';
const HASH='cd9775fbd93d79510d5b2492b51023382299ac378862814f1351a774c740efef';
const appCode=String.raw`(()=>{
 if(parent===window||parent.location.origin!=='http://127.0.0.1:4174')return;
 const host=parent.parent,read=()=>host.__icareScopedCoachRead?.(window);
 const routeKeys=['home','clients','training','calendar','messages','progress','forms','notes','backups'];
 const fields={profile:['displayName','program','startDate'],contact:['phone','goal'],programs:['title'],workouts:['id','title'],trainingLogs:['workoutId','reps','weightKg','rpe'],calendar:['title','date','time'],appointmentRequests:['preferredDate','details'],messages:['senderRole','text'],measurements:['weightKg'],checkins:['id','energy','reflection','pain'],checkinReviews:['checkinId','response'],sharedNotes:['authorRole','text'],nutritionLogs:['meal','description'],photoUploads:['filename','mime'],documentUploads:['filename','mime']};
 const groups={home:['profile'],clients:['profile','contact'],training:['programs','workouts','trainingLogs'],calendar:['calendar','appointmentRequests'],messages:['messages'],progress:['measurements'],forms:['checkins','checkinReviews'],notes:['sharedNotes','nutritionLogs','photoUploads','documentUploads'],backups:[]};
 const labels={profile:'Client profile',contact:'Contact details',programs:'Programs',workouts:'Workouts',trainingLogs:'Workout logs',calendar:'Calendar',appointmentRequests:'Appointment requests',messages:'Messages',measurements:'Measurements',checkins:'Check-ins',checkinReviews:'Coach feedback',sharedNotes:'Shared notes',nutritionLogs:'Nutrition logs',photoUploads:'Photo metadata',documentUploads:'Document metadata'};
 const node=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n};
 function formFor(kind,label,fields){
  const form=node('form');form.dataset.scopedAction=kind;
  for(const [key,title,type] of fields){const lab=node('label',title);const input=node(type==='textarea'?'textarea':'input');input.name=key;input.required=true;if(type!=='textarea')input.type=type;input.maxLength=2000;lab.append(input);form.append(lab);}
  const b=node('button',label,'pill');b.type='submit';form.append(b);return form;
 }
 function show(){
  const data=read(),root=document.getElementById('main');if(!root)return;
  if(data&&root.querySelector('form[data-pending="1"]'))return;
  root.replaceChildren();document.body.dataset.scopedRoute=selected;
  if(!data){root.append(node('p','Select an authenticated synthetic client.'));return;}
  root.append(node('h2','Coaching workspace · '+data.clientId));
  for(const kind of groups[selected]||[]){
   const card=node('section',undefined,'card');card.append(node('h3',labels[kind]));
   const rows=data.rows[kind];if(!Array.isArray(rows))card.append(node('p','Awaiting server confirmation.'));else if(!rows.length)card.append(node('p','No confirmed records.'));
   else for(const row of rows){const item=node('div',undefined,'item');for(const key of fields[kind])if(row[key]!==undefined)item.append(node('p',key+': '+String(row[key])));card.append(item);}
   if(kind==='measurements'&&Array.isArray(rows)){
    const f=formFor('recordWeight','Record weight',[['weightKg','Weight (kg)','number']]);
    const w=f.elements.weightKg;w.min='20';w.max='400';w.step='any';card.append(f);
   }
   if(kind==='trainingLogs'&&Array.isArray(rows)&&data.rows.workouts?.some(w=>w.id)){
    const f=formFor('logTraining','Save workout log',[['workoutId','Workout','text'],['reps','Repetitions','number'],['weightKg','Weight (kg)','number'],['rpe','RPE','number']]);
    const select=node('select');select.name='workoutId';select.required=true;
    for(const w of data.rows.workouts){if(!w.id)continue;const option=node('option',w.title||w.id);option.value=w.id;select.append(option);}
    f.elements.workoutId.replaceWith(select);
    for(const [key,min,max,step] of [['reps','0','500','1'],['weightKg','0','1000','any'],['rpe','0','10','any']]){const n=f.elements[key];n.min=min;n.max=max;n.step=step;}
    card.append(f);
   }
   if(kind==='messages')card.append(formFor('send','Send message',[['text','Message','textarea']]));
   if(kind==='sharedNotes')card.append(formFor('submitNote','Share note',[['text','Shared note','textarea']]));
   if(kind==='checkins'&&rows?.length)card.append(formFor('reviewCheckin','Save feedback',[['checkinId','Check-in ID','text'],['response','Feedback','textarea']]));
   root.append(card);
  }
  if(selected==='backups')root.append(node('p','Backup administration is unavailable in this synthetic view.'));
  host.__icareScopedCoachReady?.(window);
 }
 route=function(id){if(id==='more'){openDetail('More tools',nav.map(([id,n])=>'<button class="task" data-route="'+id+'">'+n+'</button>').join(''));return;}if(!routeKeys.includes(id))return;selected=id;document.body.classList.remove('momentum-home');document.body.classList.add('momentum-module');navs();document.getElementById('detail')?.close();parent.document.getElementById('route').value=id;show();};
 home=()=>route('home');
 // Handle native save buttons in the capture phase, without relying on the
 // inherited comparison template's click handlers or a browser default submit.
 async function save(form){
  const kind=form?.dataset.scopedAction;if(!kind||!form.isConnected||form.dataset.pending)return;
  if(!form.reportValidity()){host.__icareScopedCoachStatus?.(window,'Native coach input incomplete or invalid');return;}
  const data=read();if(!data)return;
  const input=Object.fromEntries(new FormData(form)),button=form.querySelector('button');
  form.dataset.pending='1';button.disabled=true;
  host.__icareScopedCoachStatus?.(window,'Native coach saving');
  try{await host.__icareScopedCoachWrite(window,data.clientId,kind,input);host.__icareScopedCoachStatus(window,'Native coach save confirmed');}
  catch{host.__icareScopedCoachStatus?.(window,'Native coach save not confirmed');}
  finally{delete form.dataset.pending;if(form.isConnected)button.disabled=false;show();}
 }
 window.addEventListener('click',e=>{
  const t=e.target.closest('button,a,[data-route]');if(!t)return;
  const form=t.closest('form[data-scoped-action]');
  if(form&&t.type==='submit'){e.preventDefault();e.stopImmediatePropagation();void save(form);return;}
  const id=t.dataset.route;if(id){e.preventDefault();e.stopImmediatePropagation();route(id);}
  else if(t.closest('#main')){e.preventDefault();e.stopImmediatePropagation();}
 },true);
 window.addEventListener('submit',e=>{e.preventDefault();e.stopImmediatePropagation();void save(e.target);},true);
 // The comparison shell recreates this frame on route/theme/device changes.
 // Read its selected route before rendering; never reset that selection on load.
 window.__icareScopedRefresh=show;
 const initialRoute=parent.document.getElementById('route')?.value;
 route(routeKeys.includes(initialRoute)?initialRoute:'clients');
})();`;
const shellCode=`(()=>{for(const id of ['role','view','reset'])document.getElementById(id).disabled=true;})();`;
export function createScopedCoachDerivative(bytes,origin='http://127.0.0.1:4174'){
 if(origin!=='http://127.0.0.1:4174'&&!/^https:\/\/icare-beta-[a-z0-9-]+\.pages\.dev$/.test(origin))throw Error('Invalid beta origin');
 if(createHash('sha256').update(bytes).digest('hex')!==HASH)throw Error('Locked design checksum mismatch');
 let html=bytes.toString('utf8');
 const re=/(<script id="coach-app" type="application\/json">)([\s\S]*?)(<\/script>)/;
 if(!re.test(html))throw Error('Locked coach shell missing');
 const append=(s,code)=>{if(s.split('</body>').length!==2)throw Error('Unexpected body');return s.replace('</body>','<script>'+code+'</script></body>');};
 html=html.replace(re,(_,a,b,c)=>a+JSON.stringify(append(JSON.parse(b),appCode.replaceAll('http://127.0.0.1:4174',origin))).replace(/</g,'\\u003c').replace(/>/g,'\\u003e')+c);
 const marker="routes();$('route').value='home';";
 if(html.split(marker).length!==2)throw Error('Unexpected initial route');
 html=html.replace(marker,"$('role').value='coach';$('view').value='single';routes();$('route').value='clients';");
 return append(html,shellCode);
}

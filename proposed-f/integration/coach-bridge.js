// R12 isolated module integration. Only the explicitly paired fictional Alex account.
(() => {
 const root=parent.parent;
 const bus=root.r12Local;
 if(!bus) return;
 const oldRoute=window.studioRoute, oldRender=render;
 const own=()=>state.clients.find(c=>c.id==='demo-1'&&c.name==='Alex Morgan');
 const text=(v)=>esc(String(v??''));
 const panel=(title,body)=>`<article class="panel"><h3>${title}</h3>${body}</article>`;
 const label=(title,description)=>{ $('heroTitle').textContent=title; $('heroEyebrow').textContent='iCare Fitness · Coach workspace'; $('heroDescription').textContent=description; $('heroSummary').hidden=true; };
 const taskList=()=>bus.tasks.map(t=>`<div class="item"><strong>${text(t.title)}</strong><p>${text(t.due)} · ${t.done?'Completed':'Pending'}</p><button type="button" class="small" data-r12-task="${t.id}">${t.done?'Reopen':'Complete'}</button></div>`).join('')||'<p class="muted">No demo tasks yet.</p>';
 const conversation=()=>bus.messages.map(m=>`<div class="item"><strong>${m.mine?'Alex Morgan':'Coach'}</strong><p>${text(m.text)}</p></div>`).join('');
 const updates=()=>{let d=bus.client;return d?.checkin?`<div class="item"><strong>Alex Morgan · Weekly check-in</strong><p>Energy: ${text(d.energy)}/10</p><p>${text(d.reflection)}</p><p>${text(d.pain)}</p><p>${bus.reviewed?'Reviewed':'Awaiting review'}</p>${bus.reviewed?'':'<button type="button" data-r12-review class="primary">Mark reviewed</button>'}</div>`:'<p class="muted">No new demo check-in submitted.</p>'};
 function show(){
  if(!own())return;
  if(tab==='V4 Messages'&&!workspaceModule){label('Tasks & messages','Fictional Alex Morgan conversation and coach tasks.');$('view').innerHTML=`<div class="layout" id="r12-communications">${panel('Coaching conversation',`<p class="muted smalltext">Local preview only · No external delivery.</p>${conversation()}<form id="r12-message"><label>Reply to Alex Morgan<textarea name="message" required maxlength="2000" rows="3"></textarea></label><button class="primary" type="submit">Send demo reply</button></form>`)}${panel('Tasks & reminders',`<form id="r12-task"><label>Task<input name="title" required maxlength="200"></label><label>Due date<input name="due" type="date" required></label><button type="submit" class="primary">Add demo task</button></form>${taskList()}`)}</div>`;}
  if(tab==='V4 Programs'&&!workspaceModule){label('Programs','Open existing client training records or the Academy.');$('view').innerHTML=`<div class="layout" id="r12-programs">${panel('Client programs',state.clients.map(c=>`<div class="item"><strong>${text(c.name)}</strong><p>${text(c.program||'No program assigned')}</p>${btn('Open training','wsOpen:'+c.id+':training','primary')}</div>`).join(''))}${panel('Training Academy','<p class="muted">Existing training reference library.</p>'+btn('Open Academy','tab:Training','primary'))}</div>`;}
  if(tab==='Journey forms'&&!workspaceModule){$('view').insertAdjacentHTML('beforeend',`<section id="r12-checkin" class="panel"><h3>New client check-ins · local demo</h3>${updates()}</section>`);}
  if(tab==='Progress & logs'&&!workspaceModule){let d=bus.client;$('view').insertAdjacentHTML('beforeend',`<section id="r12-progress" class="panel"><h3>Alex Morgan · Latest client activity</h3><p>${d?'Weight: '+text(d.weight)+' kg · Workout: '+(d.done?'Completed':'Not completed'):'No new client activity.'}</p></section>`);}
 }
 render=function(){oldRender();show()};
 window.studioRoute=(key)=>{if(key==='messages'){workspaceGlobal('V4 Messages');return}if(key==='programs'){workspaceGlobal('V4 Programs');return}oldRoute(key)};
 document.addEventListener('submit',e=>{const f=e.target;if(!['r12-message','r12-task'].includes(f.id))return;e.preventDefault();e.stopImmediatePropagation();const v=new FormData(f);if(f.id==='r12-message'){const msg=String(v.get('message')||'').trim();if(!msg||msg.length>2000)return;bus.messages.push({mine:false,text:msg});}else{const title=String(v.get('title')||'').trim(),due=String(v.get('due')||'');if(!title||title.length>200||!/^\d{4}-\d{2}-\d{2}$/.test(due))return;bus.tasks.push({id:++bus.nextTask,title,due,done:false});}render()},true);
 document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.r12Task){e.preventDefault();e.stopImmediatePropagation();const t=bus.tasks.find(x=>x.id===Number(b.dataset.r12Task));if(t){t.done=!t.done;render()}}if(b.hasAttribute('data-r12-review')){e.preventDefault();e.stopImmediatePropagation();bus.reviewed=true;render()}},true);
})();

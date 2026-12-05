// R12 client mobile shared light-reference visual projection (both themes). Existing connected frame remains the
// sole authorized data source; no Firebase reads/writes, permissions or nav edits.
function r12MountNativeClientHome(){
 const main=document.getElementById('main'),frame=document.getElementById('mod');
 if(!main||!frame)return;
 const mq=matchMedia('(max-width:480px)');
 const nativeAttr='data-r12-native-home';
 const target=()=>frame.isConnected&&mq.matches&&document.body.classList.contains('momentum-home');
 const create=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!=null)n.textContent=txt;return n;};
 const routeMap={train:'training',calendar:'calendar',progress:'progress',messages:'messages',checkin:'forms',nutrition:'nutrition',profile:'clients',photos:'photos'};
 const route=(n,src)=>{const r=routeMap[src?.dataset?.page];if(r)n.dataset.route=r;return n;};
 const text=(n,sel)=>n?.querySelector(sel)?.textContent.trim()||'';
 const svg=(n,sel='svg')=>{const s=n?.querySelector(sel);return s?document.importNode(s,true):null;};
 const addSvg=(n,s)=>{if(s)n.append(s);return n;};
 const button=(cls,txt,src)=>{const n=create('button',cls,txt);n.type='button';return route(n,src);};
 const mark=n=>{n.setAttribute(nativeAttr,'');return n;};
 const dockSignature=()=>[...document.querySelectorAll('#dock,#dock .navbtn,#dock .navbtn svg')].map(n=>{const c=getComputedStyle(n),b=n.getBoundingClientRect();return {tag:n.tagName,classes:n.getAttribute('class'),route:n.getAttribute('data-route'),text:n.textContent.trim(),svg:n.tagName.toLowerCase()==='svg'?n.innerHTML:null,rect:[b.x,b.y,b.width,b.height],style:['background','border','border-radius','box-shadow','backdrop-filter','padding','gap','color','font-size','font-weight','position','display','grid-template-columns'].map(k=>c.getPropertyValue(k))};});
 // Use original locked stylesheet declarations, scoped exclusively to new home
 // elements, so the existing global navigation and other routes cannot match.
 const scope=':where([data-r12-native-home],[data-r12-native-home] *)';
 function selectors(s){let a=[],start=0,depth=0,quote='';for(let i=0;i<s.length;i++){const c=s[i];if(quote){if(c===quote&&s[i-1]!=='\\')quote='';continue;}if(c==='"'||c==="'"){quote=c;continue;}if(c==='('||c==='[')depth++;if(c===')'||c===']')depth--;if(c===','&&!depth){a.push(s.slice(start,i));start=i+1;}}a.push(s.slice(start));return a;}
 function scopedRules(rules){return [...rules].map(r=>{
  if(r.selectorText&&r.style){const list=selectors(r.selectorText).map(s=>{s=s.trim();const m=s.match(/(::?[a-z-]+(?:\([^)]*\))?)$/i);return m&&/^(::|:before$|:after$|:first-letter$|:first-line$)/i.test(m[0])?s.slice(0,m.index)+scope+m[0]:s+scope;});return list.join(',')+'{'+r.style.cssText+'}';}
  if(r.cssRules&&/^@(media|supports|container)\b/i.test(r.cssText)){return r.cssText.slice(0,r.cssText.indexOf('{'))+'{'+scopedRules(r.cssRules)+'}';}
  return '';
 }).join('\n');}
 let style=null,observer=null,observed=null,scheduled=false,disposed=false,lastProjection=null;
 function installStyle(){
  if(style?.isConnected)return;
  const scratch=document.createElement('style');scratch.media='not all';scratch.textContent=r12LockedClientCSS;document.head.append(scratch);
  const css=scopedRules(scratch.sheet.cssRules);scratch.remove();
  style=document.createElement('style');style.id='r12-native-client-reference-css';style.textContent=css+
   '\n#main:has(>[data-r12-native-home])>iframe[data-r12-transport]{position:absolute!important;inset:0 auto auto 0!important;width:100%!important;height:100dvh!important;min-height:0!important;max-height:none!important;opacity:0!important;clip-path:inset(100%)!important;pointer-events:none!important;border:0!important;background:transparent!important;box-shadow:none!important;border-radius:0!important;}\n#main:has(>[data-r12-native-home]){position:relative;}';
  document.head.append(style);
 }
 function clear(){lastProjection=null;for(const n of main.querySelectorAll(':scope > ['+nativeAttr+']'))n.remove();delete frame.dataset.r12Transport;frame.removeAttribute('aria-hidden');frame.removeAttribute('inert');frame.removeAttribute('tabindex');style?.remove();style=null;}
 function sync(){
  scheduled=false;if(disposed)return;if(!target()){clear();return;}
  let d;try{d=frame.contentDocument;}catch{clear();return;}
  if(d!==observed){observer?.disconnect();observed=d;if(d?.documentElement){observer=new MutationObserver(queue);observer.observe(d.documentElement,{subtree:true,childList:true,characterData:true});}}
  const g=d?.querySelector('.r12-client-greeting'),hero=d?.querySelector('.r12-connected-client-hero'),metrics=d?.querySelector('.r12-home-metrics'),detail=d?.querySelector('.r12-home-detail-grid');
  if(!g||!hero||!metrics||!detail||d.body?.dataset.icareModule!=='home'||!d.body?.dataset.icareProfile){clear();return;}
  const extraSource=d.querySelector('.r12-confirmed-records');
  const signature=JSON.stringify([d.body.dataset.icareProfile,g.outerHTML,hero.outerHTML,metrics.outerHTML,detail.outerHTML,extraSource?.outerHTML||'',document.body.classList.contains('dark')]);
  if(signature===lastProjection&&main.querySelector('[data-r12-native-home].greeting'))return;
  lastProjection=signature;
  const before=dockSignature();
  const greeting=mark(create('div','greeting r12-client-greeting')),intro=create('div'),week=create('div','week r12-home-week');
  intro.append(create('div','kicker',text(g,'.r12-kicker')),create('h1','',text(g,'h1')),create('p','',text(g,'p')));
  week.setAttribute('aria-label','Current week');
  for(const day of g.querySelectorAll('.r12-home-week span')){const b=button(day.classList.contains('current')?'active':'','',null);b.setAttribute('aria-disabled','true');b.tabIndex=-1;const nodes=[...day.childNodes];for(const n of nodes){if(n.nodeType===3)b.append(document.createTextNode(n.textContent));else if(n.nodeName==='BR')b.append(document.createElement('br'));}week.append(b);}
  greeting.append(intro,week);
  const feature=mark(create('section','hero hybrid r12-connected-client-hero')),copy=create('div'),ring=create('div','hybrid-ring r12-home-status');
  feature.setAttribute('aria-label','Coaching journey');
  const eyebrow=create('div','eyebrow r12-hero-eyebrow',text(hero,'[data-r12-program-label]'));eyebrow.setAttribute('data-r12-program-label','');
  const completion=text(hero,'.r12-home-status small'),matched=completion.match(/^(\d+) of (\d+) milestones$/);
  // Keep reference wording where possible, but never equate milestones with
  // completed weeks or fabricate missing progress.
  const description=matched?'You’ve completed '+matched[1]+' milestones. Keep building on the progress you’ve made.':text(hero,'p');
  copy.append(eyebrow,create('h2','',text(hero,'h2')),create('p','',description),button('hero-action',text(hero,'button'),hero.querySelector('button')));
  addSvg(ring,svg(hero,'.r12-home-status svg'));ring.append(create('small','',completion));feature.append(copy,ring);
  const grid=mark(create('div','metrics r12-home-metrics')),kinds=['stat-workouts','stat-plan','stat-streak','stat-next'];
  [...metrics.querySelectorAll(':scope > button')].forEach((s,i)=>{const card=button('metric stat-polished '+kinds[i]+' r12-home-tile','',s),bottom=create('span','stat-bottom'),data=create('span','stat-data'),visual=create('span','stat-visual r12-metric-icon');card.append(create('strong','',text(s,':scope > span:first-child')));data.append(create('b','',text(s,':scope > strong')),create('small','',text(s,':scope > small')));addSvg(visual,svg(s));bottom.append(data,visual);card.append(bottom);grid.append(card);});
  const cards=mark(create('div','grid r12-home-detail-grid'));
  [...detail.querySelectorAll(':scope > section')].forEach((s,i)=>{const card=create('article','card r12-home-detail-card'),head=create('div','row'),title=create('h3');addSvg(title,svg(s,'h3 svg'));title.append(document.createTextNode(' '+text(s,'h3')));head.append(title);
   const act=s.querySelector('.r12-detail-head button');if(act)head.append(button('pill',act.textContent.trim(),act));
   if(i===2){card.append(title);const row=create('div','row');row.style.marginTop='7px';const g=svg(s,'.r12-overall-progress svg');if(g){g.classList.add('gauge');row.append(g);const data=create('div','gauge-text');data.append(create('b','',text(s,'.r12-overall-progress strong')),create('p','',text(s,'.r12-overall-progress p')));row.append(data);}else row.append(create('p','',s.textContent.trim()));card.append(row);}
   else{card.append(head);if(i===0){card.append(create('small','',text(s,'.r12-strength-caption')));const chart=svg(s,'.r12-strength-chart');if(chart)card.append(chart);else card.append(create('p','',text(s,'.r12-chart-empty')));}
    else if(i===1){for(const task of s.querySelectorAll('.r12-priorities button')){const b=button('task','',task),info=create('span','info');addSvg(b,svg(task));info.append(create('strong','',text(task,'strong')),create('small','',text(task,'small')));b.append(info,document.createTextNode('›'));card.append(b);}}
    else {const notice=[...s.children].filter(n=>!n.classList.contains('r12-detail-head')).map(n=>n.textContent.trim()).join(' ');if(notice)card.append(create('p','',notice));}}
   cards.append(card);});
  const extra=d.querySelector('.r12-confirmed-records'),extraGrid=mark(create('div','grid r12-confirmed-records'));
  if(extra){for(const s of extra.querySelectorAll('button')){const b=button('card','',s);const value=create('p','',text(s,'strong'));const source=s.querySelector('[data-r12-motion-count]');if(source)value.dataset.r12MotionCount=source.dataset.r12MotionCount;b.append(create('strong','',text(s,'span')),value,create('small','',text(s,'small')));extraGrid.append(b);}}
  installStyle();
  for(const n of main.querySelectorAll(':scope > ['+nativeAttr+']'))n.remove();
  frame.dataset.r12Transport='1';frame.setAttribute('aria-hidden','true');frame.setAttribute('inert','');frame.tabIndex=-1;
  main.append(greeting,feature,grid,cards);if(extraGrid.childElementCount)main.append(extraGrid);
  window.__r12NativeNavAudit={before,after:dockSignature()};
  if(typeof r12DashboardMotion==='function')r12DashboardMotion(main,'client',d.body.dataset.icareProfile);
 }
 function queue(){if(!scheduled&&!disposed){scheduled=true;requestAnimationFrame(sync);}}
 const parentObserver=new MutationObserver(()=>{if(!frame.isConnected){disposed=true;observer?.disconnect();parentObserver.disconnect();mq.removeEventListener('change',queue);style?.remove();} });parentObserver.observe(main,{childList:true});
 mq.addEventListener('change',queue);frame.addEventListener('load',queue);queue();
}

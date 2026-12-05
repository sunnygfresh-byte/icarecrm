// Presentation-only motion. Final DOM values and ARIA descriptions remain data-derived.
// The only cross-frame state is ephemeral, in the authorized shell's document.
function r12DashboardMotion(root,role,clientId){
 if(!root?.isConnected||!['coach','client'].includes(role)||typeof clientId!=='string'||!clientId)return;
 let shell=window;
 try{for(let w=window;;){if(typeof w[role==='coach'?'__icareScopedCoachRead':'__icareOwnProfile']==='function'){shell=w;break;}if(w===w.parent)break;w=w.parent;}}catch{return;}
 const key=Symbol.for('icare.r12.motion.presentation.v1');
 let store=shell[key];if(!store){store=Object.create(null);Object.defineProperty(shell,key,{value:store,configurable:true});}
 const prev=store[role],same=prev?.clientId===clientId,switched=!!prev&&!same;
 const state=same?prev:{clientId,values:new Map()};
 store[role]=state;
 const reduced=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 const plan=(k,v)=>{const old=state.values.get(k);state.values.set(k,v);return {old,run:!switched&&!reduced()&&old!==v};};
 const animate=(el,frames)=>{if(el?.isConnected&&typeof el.animate==='function')return el.animate(frames,{duration:750,easing:'cubic-bezier(.22,.61,.36,1)'});};
 for(const el of root.querySelectorAll('[data-r12-motion-count]')){
  const k=el.dataset.r12MotionCount,raw=el.textContent.trim(),m=raw.match(/^(\d+)(%?)$/);
  if(!m){state.values.delete('count:'+k);continue;}
  const value=Number(m[1]),p=plan('count:'+k,value);
  if(!p.run)continue;
  const from=typeof p.old==='number'?p.old:0,stamp=performance.now(),suffix=m[2];
  el.dataset.r12MotionFinal=raw;
  const tick=now=>{if(!el.isConnected||store[role]!==state||state.values.get('count:'+k)!==value)return;
   const t=reduced()?1:Math.min(1,Math.max(0,(now-stamp)/750));
   el.textContent=t===1?raw:String(Math.round(from+(value-from)*(1-(1-t)**3)))+suffix;
   if(t<1)requestAnimationFrame(tick);else delete el.dataset.r12MotionFinal;
  };requestAnimationFrame(tick);
 }
 for(const svg of root.querySelectorAll('[data-r12-motion-gauge]')){
  const k=svg.dataset.r12MotionGauge,segments=[...svg.querySelectorAll('[data-r12-motion-arc]')],value=segments.map(x=>x.getAttribute('stroke-dasharray')||'').join('|');
  const p=plan('arc:'+k,value);if(!p.run)continue;
  const before=typeof p.old==='string'?p.old.split('|'):[];
  segments.forEach((el,i)=>{const to=el.getAttribute('stroke-dasharray'),m=to?.match(/^([\d.]+)\s+([\d.]+)$/);if(!m)return;const old=before[i]?.match(/^([\d.]+)\s+([\d.]+)$/);animate(el,[{strokeDasharray:(old?.[1]||'0')+' '+m[2]},{strokeDasharray:to}]);});
 }
 for(const el of root.querySelectorAll('[data-r12-motion-bar]')){
  const k=el.dataset.r12MotionBar,to=el.style.width,m=to.match(/^([\d.]+)%$/);if(!m){state.values.delete('bar:'+k);continue;}
  const p=plan('bar:'+k,to);if(p.run)animate(el,[{width:typeof p.old==='string'?p.old:'0%'},{width:to}]);
 }
 for(const line of root.querySelectorAll('.r12-strength-line')){
  const svg=line.ownerSVGElement,d=line.getAttribute('d');if(!d||!svg)continue;
  const p=plan('strength',d);if(!p.run)continue;
  const len=line.getTotalLength();if(!Number.isFinite(len)||len<=0)continue;
  animate(line,[{strokeDasharray:len+' '+len,strokeDashoffset:len},{strokeDasharray:len+' '+len,strokeDashoffset:0}]);
  const shade=line.previousElementSibling;if(shade?.tagName.toLowerCase()==='path')animate(shade,[{clipPath:'inset(0 100% 0 0)'},{clipPath:'inset(0 0 0 0)'}]);
 }
}

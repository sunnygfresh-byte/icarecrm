// Existing schema v1: selected client, selected module, server-side projection only.
export const moduleNames=Object.freeze({events:'Calendar',notes:'Notes',resources:'Resources & attachments',progress:'Progress',forms:'Journey forms',training:'Training logs',media:'Photos & files'});
export const validReviewModule=k=>typeof k==='string'&&Object.hasOwn(moduleNames,k);
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const scalar=v=>v===null||typeof v==='string'||typeof v==='boolean'||(typeof v==='number'&&Number.isFinite(v));
const fail=()=>{throw Error('Saved module is unavailable or incompatible.');};
const fieldMap={
 events:{date:'Date',time:'Time',title:'Title',type:'Type',status:'Status',details:'Details'},
 notes:{date:'Date',title:'Title',category:'Category',body:'Note'},
 resources:{date:'Date',title:'Title',type:'Type',filename:'Filename',mime:'File type',size:'File size (bytes)',description:'Description',photoKind:'Photo category'},
 progress:{date:'Date',week:'Week',weight:'Weight',weightUnit:'Weight unit',waist:'Waist (cm)',chest:'Chest (cm)',hips:'Hips (cm)',arm:'Arm (cm)',thigh:'Thigh (cm)',adherence:'Adherence (%)',sleep:'Sleep (hours)',energy:'Energy (1–10)',wins:'Wins',barriers:'Barriers',review:'Coach review',nextSteps:'Next steps'},
 forms:{date:'Date',title:'Title',type:'Type',status:'Status',summary:'Summary'}
};
const trainingLabels=Object.freeze({status:'Status',loggedAt:'Recorded at',notes:'Readiness & coach notes',cardMin:'Cardio minutes',cardSpeed:'Cardio speed (mph)',cardIncline:'Cardio incline (%)',cardRpe:'Cardio RPE'});
const trainingLabel=k=>Object.hasOwn(trainingLabels,k)?trainingLabels[k]:k;
function values(row,map){
 return Object.entries(map).filter(([k])=>Object.hasOwn(row,k)).map(([k,label])=>{
  if(!scalar(row[k]))fail();return [label,row[k]];
 });
}
function scalarEntries(row){if(!object(row))fail();return Object.entries(row).map(([k,v])=>{if(!scalar(v))fail();return [trainingLabel(k),v];});}
// Match the existing legacy calendarItems schedule. Derived items are never written.
const days=[0,1,3,4,5],labels=['Lower A','Upper A + incline','Recovery','Lower B','Incline cardio','Upper B + incline','Full rest'];
function programSchedule(state,clientId){
 const c=state.clients.find(c=>c.id===clientId);
 if(c?.program!=='Stronger 50+'||!c.startDate)return [];
 const start=new Date(c.startDate+'T12:00:00Z');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(c.startDate)||!Number.isFinite(+start)||start.toISOString().slice(0,10)!==c.startDate)fail();
 const date=n=>new Date(+start+n*86400000).toISOString().slice(0,10);
 const logs=Object.hasOwn(state.training,clientId)?state.training[clientId].logs:{};
 const out=[];
 for(let w=1;w<=16;w++){
  for(const d of days){
   const status=logs[w+'-'+d]?.status||'Not logged';
   out.push({date:date((w-1)*7+d),time:'',title:'W'+w+' · '+labels[d],type:'Training',status:['Complete','Modified'].includes(status)?'Complete':status==='Missed'?'Missed':'Scheduled',details:'Derived from existing program and saved training logs.',derived:true});
  }
  out.push({date:date(w*7-1),time:'',title:'Week '+w+' '+(w%4===0?'review':'check-in'),type:w%4===0?'Review':'Check-in',status:state.progress.some(p=>p.clientId===clientId&&p.week===w)?'Complete':'Scheduled',details:'Derived from existing program and saved progress records.',derived:true});
 }
 return out;
}
export function projectModule(state,clientId,module){
 if(!validReviewModule(module)||module==='media')fail();
 if(module==='training'){
   if(!Object.hasOwn(state.training,clientId))return [];
   const t=state.training[clientId];if(!object(t)||!object(t.logs)||!object(t.assess))fail();
   const sessions=Object.entries(t.logs).sort(([a],[b])=>Number(b.split('-')[0])-Number(a.split('-')[0])||Number(a.split('-')[1])-Number(b.split('-')[1])).map(([k,log])=>{
    if(!/^(?:[1-9]|1[0-6])-[01345]$/.test(k))fail();
    const [week,day]=k.split('-').map(Number);
    return {title:'Week '+week+' · '+['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'][day],fields:scalarEntries(log)};
   });
   const assessment=scalarEntries(t.assess);if(assessment.length)sessions.push({title:'Saved assessments',fields:assessment});
   return sessions;
 }
 if(!Array.isArray(state[module]))fail();
 const selected=state[module].filter(r=>r.clientId===clientId);
 if(module==='events')selected.push(...programSchedule(state,clientId));
 return selected.sort((a,b)=>String(b.date).localeCompare(String(a.date))).map(r=>{
  const fields=values(r,fieldMap[module]);
  if(module==='events')fields.push(['Source',r.derived===true?'Generated program schedule':'Saved appointment']);
  if(module==='forms'){
   if(!object(r.answers))fail();
   // Render saved structured answers as inert escaped text, never markup or executable links.
   fields.push(['Saved answers',JSON.stringify(r.answers,null,2)]);
  }
  if(module==='resources'){
   fields.push(['Embedded file saved',typeof r.data==='string'&&r.data.length>0],['Cloud image reference saved',object(r.cloudCopy)],['Website link saved',typeof r.url==='string'&&r.url.length>0]);
   // Do not return asset identifiers, source URLs, image bytes or consent tokens.
  }
  return {title:module==='progress'?'Check-in · '+String(r.date??''):String(r.title??'Saved record'),fields};
 });
}

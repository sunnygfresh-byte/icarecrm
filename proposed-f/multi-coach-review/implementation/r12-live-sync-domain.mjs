import assert from 'node:assert/strict';
import {safeId} from './r12-live-firebase-domain.mjs';
export const clientGroups=['messages','checkins','measurements','trainingLogs','nutritionLogs','appointmentRequests','sharedNotes'];
export const coachGroups=['programs','workouts','calendar'];
export const requiredFlags=['viewProfile','viewPrograms','viewWorkouts','viewCalendar','logTraining','viewProgress','viewCheckins','submitCheckins','recordMeasurements','viewNutrition','logNutrition','requestAppointment','viewSharedNotes','submitNotes'];
const number=v=>Number.isInteger(v)?{integerValue:String(v)}:{doubleValue:v};
export function typedFields(data){
 return Object.fromEntries(Object.entries(data).map(([k,v])=>{
  assert(/^[A-Za-z][A-Za-z0-9]*$/.test(k));
  assert(typeof v==='string'||typeof v==='number'&&Number.isFinite(v)||typeof v==='boolean');
  return [k,typeof v==='string'?{stringValue:v}:typeof v==='boolean'?{booleanValue:v}:number(v)];
 }));
}
export function recordPath(tenant,cid,group,id){
 assert(safeId(tenant)&&safeId(cid)&&safeId(id));
 assert([...coachGroups,...clientGroups].includes(group));
 return 'icareV4Tenants/'+tenant+'/clients/'+cid+'/'+group+'/'+id;
}
export function createWrite(path,data,managed=false){
 assert(/^icareV4Tenants\/synthetic-[\w-]+\/clients\/synthetic-[\w-]+\/(?:programs|workouts|calendar|messages|checkins|measurements|trainingLogs|nutritionLogs|appointmentRequests|sharedNotes)\/synthetic-[\w-]+$/.test(path));
 const name='projects/icare-beta-v4/databases/(default)/documents/'+path;
 return {update:{name,fields:typedFields(data)},currentDocument:{exists:false},updateTransforms:['createdAt',...(managed?['updatedAt']:[])].map(fieldPath=>({fieldPath,setToServerValue:'REQUEST_TIME'}))};
}
export function revisionWrite(path,title,revision){
 assert(Number.isSafeInteger(revision)&&revision>=1&&revision<=2);
 const w=createWrite(path,{title,revision},true);
 w.currentDocument={exists:true};w.updateMask={fieldPaths:['title','revision']};
 w.updateTransforms=[{fieldPath:'updatedAt',setToServerValue:'REQUEST_TIME'}];return w;
}
export function coachData(group,uid,cid){
 assert(coachGroups.includes(group)&&safeId(uid)&&safeId(cid));
 return {title:'Synthetic R12 '+group,clientId:cid,createdByUid:uid,editorOrigin:'r12-coach-editor',revision:1,...(group==='calendar'?{date:'2026-12-16',time:'10:00'}:{})};
}
export function clientData(group,uid,cid,workoutId){
 assert(clientGroups.includes(group)&&safeId(uid)&&safeId(cid)&&safeId(workoutId));
 const byGroup={
  messages:{senderRole:'client',text:'Synthetic R12 synchronization'},
  checkins:{energy:7,reflection:'Synthetic R12 check-in',pain:'Synthetic concern'},
  measurements:{weightKg:75},
  trainingLogs:{workoutId,reps:8,weightKg:25,rpe:7},
  nutritionLogs:{meal:'Breakfast',description:'Synthetic R12 nutrition'},
  appointmentRequests:{preferredDate:'2026-12-16',details:'Synthetic R12 request'},
  sharedNotes:{authorRole:'client',text:'Synthetic R12 note'}
 };
 return {clientId:cid,createdByUid:uid,...byGroup[group]};
}
export function verifyFields(record,expected,managed=false){
 assert(record?.fields);
 const fields=typedFields(expected);
 for(const [k,v] of Object.entries(fields)){
  // Firestore may encode integer-valued double fields as either number type.
  const actual=record.fields[k];assert(actual);
  if('integerValue' in v)assert.equal(Number(actual.integerValue??actual.doubleValue),Number(v.integerValue));
  else assert.deepEqual(actual,v);
 }
 assert(typeof record.fields.createdAt?.timestampValue==='string');
 if(managed)assert(typeof record.fields.updatedAt?.timestampValue==='string');
}

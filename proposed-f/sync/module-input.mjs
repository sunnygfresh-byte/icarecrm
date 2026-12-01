// Typed inputs for isolated V4 module adapters. Firestore rules remain authoritative.
import {idValid} from '../authorization/policy.mjs';
const exact=(v,keys)=>{if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length!==keys.length||!keys.every(k=>Object.hasOwn(v,k)))throw Error('Invalid fields');};
export function contactInput(v){
 exact(v,['phone','goal']);
 if(typeof v.phone!=='string'||v.phone.length>40||typeof v.goal!=='string'||v.goal.length>1000)throw Error('Invalid contact');
 return {phone:v.phone.trim(),goal:v.goal.trim()};
}
export function trainingLogInput(v){
 exact(v,['workoutId','reps','weightKg','rpe']);
 if(!idValid(v.workoutId)||!Number.isInteger(v.reps)||v.reps<0||v.reps>500||!Number.isFinite(v.weightKg)||v.weightKg<0||v.weightKg>1000||!Number.isFinite(v.rpe)||v.rpe<0||v.rpe>10)throw Error('Invalid training log');
 return {workoutId:v.workoutId,reps:v.reps,weightKg:v.weightKg,rpe:v.rpe};
}

// Phase 5: minimal append-only client submissions; no free-form extra fields.
const boundedText=(v,max,required=false)=>{if(typeof v!=='string'||v.length>max||(required&&!v.trim()))throw Error('Invalid text');return v.trim();};
export function nutritionInput(v){exact(v,['meal','description']);if(!['Breakfast','Lunch','Dinner','Snack','Other'].includes(v.meal))throw Error('Invalid meal');return {meal:v.meal,description:boundedText(v.description,1000,true)};}
export function appointmentInput(v){exact(v,['preferredDate','details']);if(typeof v.preferredDate!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v.preferredDate))throw Error('Invalid date');const d=new Date(v.preferredDate+'T00:00:00Z');if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==v.preferredDate)throw Error('Invalid date');return {preferredDate:v.preferredDate,details:boundedText(v.details,1000)};}
export function sharedNoteInput(v){exact(v,['text']);return {text:boundedText(v.text,2000,true)};}

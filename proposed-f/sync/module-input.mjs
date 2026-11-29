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

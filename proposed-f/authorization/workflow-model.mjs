// Isolated V4 candidate: validation is defense in depth, not an authorization boundary.
import {idValid,validPermissions} from './policy.mjs';
export function scope(session, target, permission, coachUid='demo-coach'){
 if(!session?.identity?.emailVerified||!idValid(session.identity.uid)||!idValid(target))throw Error('Access denied');
 if(session.role==='coach'&&session.identity.uid===coachUid&&idValid(coachUid))return target;
 if(session.role!=='client'||session.clientId!==target||!validPermissions(session.permissions)||(permission&&session.permissions[permission]!==true))throw Error('Access denied');
 return target;
}
const num=(v,min,max)=>{if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)throw Error('Invalid number');return v;};
const str=(v,max,required=false)=>{if(typeof v!=='string'||v.length>max||(required&&!v.trim()))throw Error('Invalid text');return v.trim();};
const only=(d,keys)=>{if(!d||typeof d!=='object'||Array.isArray(d)||Object.keys(d).length!==keys.length||!keys.every(k=>Object.hasOwn(d,k)))throw Error('Invalid fields');};
export function message(d){only(d,['text']);return {text:str(d.text,2000,true)};}
export function checkin(d){only(d,['energy','reflection','pain']);return {energy:num(d.energy,1,10),reflection:str(d.reflection,2000),pain:str(d.pain,2000)};}
export function measurement(d){only(d,['weightKg']);return {weightKg:num(d.weightKg,20,400)};}
export function review(d){only(d,['checkinId','response']);if(!idValid(d.checkinId))throw Error('Invalid check-in');return {checkinId:d.checkinId,response:str(d.response,2000,true)};}
export function communications(d){only(d,['read','send']);if(typeof d.read!=='boolean'||typeof d.send!=='boolean'||(d.send&&!d.read))throw Error('Invalid messaging permissions');return {read:d.read,send:d.send};}

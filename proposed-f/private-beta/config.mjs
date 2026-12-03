import {idValid} from '../authorization/policy.mjs';
export function betaConfig(c){
 if(!c||Object.keys(c).sort().join(',')!=='clientAUid,clientBUid,coachUid,firebase,origin')throw Error('Invalid beta config');
 const f=c.firebase;
 if(!f||Object.keys(f).sort().join(',')!=='apiKey,appId,authDomain,projectId'||!(f.projectId==='icare-beta-v4'||/^icare-beta-[a-z0-9-]{3,19}$/.test(f.projectId))||f.authDomain!==f.projectId+'.firebaseapp.com'||!/^1:[0-9]+:web:[a-f0-9]+$/.test(f.appId)||!/^AIza[A-Za-z0-9_-]{20,60}$/.test(f.apiKey))throw Error('Separate Firebase beta project required');
 if(typeof c.origin!=='string'||!/^https:\/\/icare-beta-[a-z0-9-]+\.pages\.dev$/.test(c.origin))throw Error('Separate Pages beta origin required');
 const uids=[c.coachUid,c.clientAUid,c.clientBUid];
 if(!uids.every(idValid)||new Set(uids).size!==3||uids.some(x=>x.startsWith('demo-')))throw Error('Three distinct dedicated test account UIDs required');
 return structuredClone(c);
}

// Offline staging candidate only. Do not import from a Pages route.
// The caller must eventually supply a verified server-side identity and atomic
// compare-and-swap persistence. This function never writes or calls the network.
import {checkRevision,encodeWorkspace} from '../../firebase-sync.mjs';
import {projectClientProfile} from './client-profile-projection.mjs';
const fail=()=>{throw Error('Edit denied or unsupported.');};
const fields=Object.freeze({notes:['title','body','category'],events:['title','time','details','status']});
export function prepareCoachEdit({state,actualRevision,expectedRevision,actor,coachUid,clientId,module,recordId,patch}){
 if(typeof coachUid!=='string'||!coachUid||actor?.role!=='coach'||actor.uid!==coachUid)fail();
 if(typeof actualRevision!=='string'||!actualRevision||typeof expectedRevision!=='string'||!expectedRevision)fail();
 checkRevision(actualRevision,expectedRevision);
 if(!Object.hasOwn(fields,module)||!patch||Object.getPrototypeOf(patch)!==Object.prototype)fail();
 const keys=Object.keys(patch);
 if(Object.hasOwn(patch,'title')&&!patch.title?.trim?.())fail();
 if(module==='events'&&Object.hasOwn(patch,'status')&&!['Scheduled','Complete','Cancelled'].includes(patch.status))fail();
 if(module==='events'&&Object.hasOwn(patch,'time')&&(typeof patch.time!=='string'||!/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$|^$/.test(patch.time)))fail();
 if(!keys.length||keys.some(k=>!fields[module].includes(k)||typeof patch[k]!=='string'||patch[k].length>10000))fail();
 if(!projectClientProfile(state,clientId,module))fail();
 const matches=state[module].filter(r=>r.id===recordId&&r.clientId===clientId);
 if(matches.length!==1)fail();
 const next=structuredClone(state);
 const row=next[module].find(r=>r.id===recordId&&r.clientId===clientId);
 for(const k of keys)row[k]=patch[k];
 projectClientProfile(next,clientId,module);
 const encoded=encodeWorkspace(next);
 return {next,expectedRevision,byteLength:encoded.byteLength};
}

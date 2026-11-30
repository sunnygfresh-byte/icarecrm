// Offline staging candidate. No network, Firebase writes or deployed route.
import {checkRevision,encodeWorkspace} from '../../firebase-sync.mjs';
import {projectClientProfile} from './client-profile-projection.mjs';
const fail=()=>{throw Error('Edit denied or unsupported.');};
const text=(max=10000)=>v=>typeof v==='string'&&v.length<=max;
const title=v=>text(500)(v)&&!!v.trim();
const oneOf=(...vs)=>v=>vs.includes(v);
const number=(min,max)=>v=>v===null||(typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max);
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T12:00:00Z'))&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v;
const id=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const plain=v=>!!v&&Object.getPrototypeOf(v)===Object.prototype;
const stringFields=(names,max=10000)=>Object.fromEntries(names.map(k=>[k,text(max)]));
const fields={
 notes:{title,body:text(),category:text(120),date},
 events:{title,date,time:v=>typeof v==='string'&&/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$|^$/.test(v),details:text(),status:oneOf('Scheduled','Complete','Cancelled'),type:oneOf('Consultation','Check-in','Training','Review','Follow-up','Other')},
 progress:{date,week:v=>Number.isInteger(v)&&v>=0&&v<=16,weight:number(0,1500),weightUnit:oneOf('lb','kg'),waist:number(0,300),chest:number(0,300),hips:number(0,300),arm:number(0,300),thigh:number(0,300),adherence:number(0,100),sleep:number(0,24),energy:number(1,10),...stringFields(['wins','barriers','review','nextSteps'])},
 forms:{date,title,type:oneOf('Application','Onboarding','Health screening','Weekly check-in','Phase review','Completion','Other'),status:oneOf('Pending','Received','Reviewed'),summary:text()},
 clients:{name:title,...stringFields(['email','phone','program','address','unit','city','province','postalCode','country','homePhone','workPhone','workEmail','company','occupation','instagram','facebook','linkedin','otherSocial','preferredContact'],500),goal:text(),contactNotes:text(),startDate:v=>v===''||date(v),endDate:v=>v===''||date(v),status:oneOf('Lead','Onboarding','Active','Paused','Completed'),health:oneOf('On track','Needs attention','At risk','Not assessed'),support:oneOf('Self-guided','Supported','Premium')}
};
function authorized({state,actualRevision,expectedRevision,actor,coachUid,clientId}){
 if(!id(coachUid)||actor?.role!=='coach'||actor.uid!==coachUid||!id(clientId))fail();
 if(typeof actualRevision!=='string'||!actualRevision||typeof expectedRevision!=='string'||!expectedRevision)fail();
 checkRevision(actualRevision,expectedRevision);
 if(!projectClientProfile(state,clientId))fail();
}
function validatedPatch(module,patch){
 if(!Object.hasOwn(fields,module)||!plain(patch))fail();
 const keys=Object.keys(patch);
 if(!keys.length||keys.some(k=>!Object.hasOwn(fields[module],k)||!fields[module][k](patch[k])))fail();
 return keys;
}
function finish(next,clientId,expectedRevision){
 projectClientProfile(next,clientId);
 const encoded=encodeWorkspace(next);
 return {next,expectedRevision,byteLength:encoded.byteLength};
}
function stamp(at){if(typeof at!=='string'||!Number.isFinite(Date.parse(at)))fail();return at;}
export function prepareCoachEdit(args){
 const {state,expectedRevision,clientId,module,recordId,patch}=args;
 authorized(args);const keys=validatedPatch(module,patch);
 if(!id(recordId))fail();
 const match=r=>r.id===recordId&&(module==='clients'?r.id===clientId:r.clientId===clientId);
 if(state[module].filter(match).length!==1)fail();
 const next=structuredClone(state),row=next[module].find(match);
 for(const k of keys)row[k]=patch[k];
 row.updatedAt=stamp(args.at??new Date().toISOString());
 if(module!=='clients')projectClientProfile(next,clientId,module);
 return finish(next,clientId,expectedRevision);
}
// New record creation is limited to typed note, appointment, progress and form records. No deletion or
// reassignment. The caller supplies a server-generated record ID and timestamp.
export function prepareCoachCreate(args){
 const {state,expectedRevision,clientId,module,recordId,patch,at}=args;
 authorized(args);
 if(!['notes','events','progress','forms'].includes(module)||!id(recordId)||['clients','events','notes','resources','progress','forms'].some(k=>state[k].some(r=>r.id===recordId)))fail();
 const keys=validatedPatch(module,patch);
 if(Object.keys(fields[module]).some(k=>!keys.includes(k)))fail();
 const next=structuredClone(state);
 next[module].push({id:recordId,clientId,createdAt:stamp(at),updatedAt:at,...patch,...(module==='forms'?{answers:{}}:{})});
 projectClientProfile(next,clientId,module);
 return finish(next,clientId,expectedRevision);
}
// File staging candidate only: file signature checks are NOT malware scanning.
export function prepareCoachAttachment(args){
 const {state,expectedRevision,clientId,recordId,parentModule,parentId,filename,mime,bytes,at}=args;
 authorized(args);
 if(!id(recordId)||['clients','events','notes','resources','progress','forms'].some(k=>state[k].some(r=>r.id===recordId)))fail();
 if(!['notes','forms'].includes(parentModule)||!id(parentId))fail();
 const parent=state[parentModule].find(r=>r.id===parentId&&r.clientId===clientId);
 if(!parent||!date(parent.date)||!stamp(at)||typeof filename!=='string'||!filename||filename.length>120||/[\\/\x00-\x1f]/.test(filename)||!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>2*1024*1024)fail();
 const ascii=(i,n)=>String.fromCharCode(...bytes.slice(i,i+n));
 const starts=(...v)=>v.every((x,i)=>bytes[i]===x);
 const ext=filename.split('.').pop().toLowerCase();
 const image=['image/jpeg','image/png','image/webp'].includes(mime);
 if(image&&state.clients.find(c=>c.id===clientId).photoConsent!=='Granted')fail();
 const ok=mime==='application/pdf'?ext==='pdf'&&ascii(0,5)==='%PDF-':mime==='image/jpeg'?['jpg','jpeg'].includes(ext)&&starts(255,216,255):mime==='image/png'?ext==='png'&&starts(137,80,78,71,13,10,26,10):mime==='image/webp'?ext==='webp'&&ascii(0,4)==='RIFF'&&ascii(8,4)==='WEBP':false;
 if(!ok)fail();
 let binary='';for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.slice(i,i+16384));
 const next=structuredClone(state);
 next.resources.push({id:recordId,clientId,createdAt:at,updatedAt:at,date:parent.date,title:filename,filename,mime,size:bytes.length,data:btoa(binary),description:'',type:parentModule==='forms'?'Journey form':'Other',formId:parentModule==='forms'?parentId:'',noteId:parentModule==='notes'?parentId:''});
 projectClientProfile(next,clientId,'resources');
 return finish(next,clientId,expectedRevision);
}

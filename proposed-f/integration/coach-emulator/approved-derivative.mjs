// Build a loopback-only derivative in memory. Never write to the locked artifact.
import {createHash} from 'node:crypto';
const HASH='cd9775fbd93d79510d5b2492b51023382299ac378862814f1351a774c740efef';
const shellCode=`(()=>{
 if(location.origin!=='http://127.0.0.1:4175'||window===parent)return;
 const valid=s=>s?.schemaVersion===1&&Array.isArray(s.clients)&&s.clients.length===2&&s.clients.every((c,i)=>c.id===['a','b'][i]&&c.name===['Synthetic A','Synthetic B'][i]);
 window.addEventListener('message',e=>{
  if(e.source!==parent||e.origin!==location.origin||e.data?.type!=='icare-synthetic-snapshot'||!valid(e.data.state))return;
  window.__icareConfirmedSynthetic=structuredClone(e.data.state);
  if(typeof window.__icareApplySynthetic==='function')window.__icareApplySynthetic();
 });
 parent.postMessage({type:'icare-synthetic-ready'},location.origin);
})();`;
const moduleCode=`(()=>{
 const root=parent.parent;
 if(root.location.origin!=='http://127.0.0.1:4175'||!root.__icareConfirmedSynthetic)return;
 let alive=true;
 const apply=()=>{
  if(!alive||!root.__icareConfirmedSynthetic)return;
  state=structuredClone(root.__icareConfirmedSynthetic);
  render();
  document.body.dataset.icareConfirmed='true';
 };
 root.__icareApplySynthetic=apply;
 window.addEventListener('pagehide',()=>{alive=false;if(root.__icareApplySynthetic===apply)delete root.__icareApplySynthetic;});
 // This derivative is intentionally read-only: supported writes still use the
 // authenticated outer editor, never the demo's local persistence path.
 if(typeof commit==='function')commit=async()=>false;
 document.addEventListener('submit',e=>{e.preventDefault();e.stopImmediatePropagation();},true);
 document.addEventListener('click',e=>{
  const target=e.target.closest('button,[data-action],a');
  if(!target)return;
  if(target.matches('a[data-client-link]'))return;
  const a=target.getAttribute('data-action')||'';
  if(/^wsModule:(overview|contact|calendar|notes|resources|progress|training|forms|photos|privacy|timeline)$/.test(a)||/^wsOpen:[ab]:(overview|contact|calendar|notes|resources|progress|training|forms|photos|privacy|timeline)$/.test(a)||a==='tab:Contacts')return;
  e.preventDefault();e.stopImmediatePropagation();
 },true);
 // Wait for the reference initialization and delayed decorators.
 setTimeout(apply,900);
})();`;
function insert(html,code){const marker='</body>';if(html.split(marker).length!==2)throw Error('Unexpected locked template');return html.replace(marker,'<script>'+code+'</script>'+marker);}
export function createApprovedCoachDerivative(bytes){
 if(createHash('sha256').update(bytes).digest('hex')!==HASH)throw Error('Locked design checksum mismatch');
 let html=bytes.toString('utf8');
 const re=/(<script id="coach-legacy" type="application\/json">)([\s\S]*?)(<\/script>)/;
 if(!re.test(html))throw Error('Missing coach reference');
 html=html.replace(re,(_,start,body,end)=>start+JSON.stringify(insert(JSON.parse(body),moduleCode)).replace(/</g,'\\u003c').replace(/>/g,'\\u003e')+end);
 // Never expose the client or side-by-side fictional modes in the coach bridge.
 // Native portal appearance remains exactly the existing reference.
 html=insert(html,shellCode);
 return html;
}

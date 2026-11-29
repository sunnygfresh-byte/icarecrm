// Preview-only authenticated Cloudinary reachability probe; no resource access.
import {cloudConfig} from '../../lib/config.mjs';
export async function probeCloudinary(env,fetcher=fetch){
  const cfg=cloudConfig(env);
  if(!cfg.configured)return {cloudinaryConfigured:false,cloudinaryReachable:false};
  try{
    const response=await fetcher('https://api.cloudinary.com/v1_1/'+encodeURIComponent(cfg.cloud)+'/ping',{
      method:'GET',headers:{Authorization:'Basic '+btoa(cfg.key+':'+cfg.secret),Accept:'application/json'},
      redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(15000)
    });
    if(!response.ok){await response.body?.cancel().catch(()=>{});return {cloudinaryConfigured:true,cloudinaryReachable:false};}
    const result=await response.json();
    return {cloudinaryConfigured:true,cloudinaryReachable:result?.status==='ok'};
  }catch{return {cloudinaryConfigured:true,cloudinaryReachable:false};}
}

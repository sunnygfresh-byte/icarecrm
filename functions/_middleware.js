// Preview branch only. Authenticate the main entry point, never enable data services.
import { checkPreviewSession } from './api/auth.js';
const CSP = "default-src 'none'; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'unsafe-inline'; img-src data: blob: 'self'; font-src data: 'self'; connect-src 'none'; frame-src 'self' blob: data: about:; worker-src blob:; form-action 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
function lockedHeaders(headers=new Headers()){
  const h=new Headers(headers);
  h.set('Cache-Control','no-store');h.set('X-Content-Type-Options','nosniff');h.set('Referrer-Policy','no-referrer');h.set('X-Frame-Options','DENY');
  h.set('Content-Security-Policy',CSP);h.set('X-Robots-Tag','noindex, nofollow');return h;
}
function fail(message,status){return new Response(message,{status,headers:lockedHeaders({'Content-Type':'text/plain; charset=utf-8'})});}
export function addSessionControl(html){
  // The archived portal source is untouched. Add only a session control to the outer studio.
  const loader='document.write(approved);document.close();';
  if(html.includes(loader) && html.includes('window.__icareParts')){
    return html.replace(loader,loader+"const control=document.createElement('script');control.src='/preview-session.js';document.body.append(control);");
  }
  const end=html.lastIndexOf('</body>');
  if(end<0)throw Error('Unexpected preview entry point.');
  return html.slice(0,end)+'<script src="/preview-session.js"></script>'+html.slice(end);
}
export async function gatePreview(context,verify=checkPreviewSession){
  const url=new URL(context.request.url);
  if(url.pathname.startsWith('/api/'))return context.next();
  if(url.protocol!=='https:')return fail('HTTPS required.',403);
  if(!['/','/index.html'].includes(url.pathname))return fail('Not found.',404);
  if(!['GET','HEAD'].includes(context.request.method))return fail('Unsupported operation.',405);
  if(!await verify(context.request,context.env)){
    const h=lockedHeaders({'Location':'/api/auth'});
    return new Response(null,{status:303,headers:h});
  }
  const response=await context.next();
  if(response.status>=300&&response.status<400)return response;
  if(!response.ok||!(response.headers.get('Content-Type')||'').includes('text/html'))return fail('Approved preview unavailable.',503);
  const headers=lockedHeaders(response.headers);
  for(const name of ['Content-Length','Content-Encoding','ETag','Last-Modified'])headers.delete(name);
  if(context.request.method==='HEAD')return new Response(null,{status:200,headers});
  try{return new Response(addSessionControl(await response.text()),{status:200,headers});}
  catch{return fail('Approved preview unavailable.',503);}
}
export const onRequest=context=>gatePreview(context);

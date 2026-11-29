// Preview-only gate: allow exactly the isolated reauthentication checkpoint.
// Existing config, session, Cloudinary, reporting and all other live routes remain blocked.
export function onRequest(context) {
  const {request} = context;
  const url = new URL(request.url);
  if (url.protocol === 'https:' && url.pathname === '/api/auth' &&
      ['GET','POST'].includes(request.method)) return context.next();
  return new Response(JSON.stringify({error:'Design preview only. Live CRM services disabled.'}), {status:503, headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}

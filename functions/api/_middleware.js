// Preview-only deny gate: preserve the existing handlers but never invoke them on this branch.
export function onRequest() {
  return new Response(JSON.stringify({error:'Design preview only. Live CRM services disabled.'}), {status:503, headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}

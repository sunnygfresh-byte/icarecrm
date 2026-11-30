// Loopback-only, no Cloudflare routes or live credentials.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {approvedClientProfile} from './approved-client.mjs';
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099')throw Error('Both local emulators required');
const approved=approvedClientProfile(await readFile(new URL('../../../public/index.html',import.meta.url)));
const shell="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; style-src 'unsafe-inline'; img-src data: blob: 'self'; font-src data: 'self'; connect-src 'none'; frame-src 'self' blob: data: about:; worker-src blob:; form-action 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'";
const host="default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src http://127.0.0.1:9099 http://127.0.0.1:8080; frame-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'";
const page='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Isolated Proposal F profile review</title><style>*{box-sizing:border-box}[hidden]{display:none!important}body{margin:0;padding:16px;font:16px system-ui}form{display:flex;gap:8px;flex-wrap:wrap}input,button{min-height:48px;padding:8px;font:inherit}iframe{width:100%;height:1100px;border:0}</style><h1>Isolated client profile review</h1><p id="status" role="status">Signing in…</p><form id="login"><label>Email <input type="email" name="email" required></label><label>Password <input type="password" name="password" required></label><button>Sign in</button></form><button id="logout" hidden>Sign out</button><iframe id="approved" title="Approved Proposal F profile" hidden></iframe><script type="module" src="/bundle.js"></script></html>';
createServer(async(req,res)=>{
 if(req.method!=='GET'||req.headers.host!=='127.0.0.1:4176'){res.writeHead(404).end();return;}
 try{
  const path=req.url;let data,type='text/html; charset=utf-8',csp=host;
  if(path==='/')data=page;
  else if(path==='/approved-client.html'){data=approved;csp=shell;}
  else if(path==='/bundle.js'){data=await readFile(new URL('bundle.js',import.meta.url));type='text/javascript; charset=utf-8';}
  else{res.writeHead(404).end();return;}
  res.writeHead(200,{'Content-Type':type,'Content-Security-Policy':csp,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}).end(data);
 }catch{res.writeHead(503).end('Build review bundle first.');}
}).listen(4176,'127.0.0.1');

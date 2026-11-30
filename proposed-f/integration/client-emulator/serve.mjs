import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createApprovedClientDerivative} from './approved-derivative.mjs';
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8080'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9099')throw Error('Loopback emulator required');
const html=createApprovedClientDerivative(await readFile(new URL('../../../public/index.html',import.meta.url)));
const reviewCsp="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; style-src 'unsafe-inline'; img-src data: blob: 'self'; font-src data: 'self'; connect-src 'none'; frame-src 'self' blob: data: about:; worker-src blob:; form-action 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'";
const hostCsp="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src http://127.0.0.1:9099 http://127.0.0.1:8080; base-uri 'none'; frame-src 'self'; frame-ancestors 'none'; form-action 'none'";
const css='*{box-sizing:border-box}body{font:16px system-ui;margin:16px}form{display:flex;flex-wrap:wrap;gap:8px;align-items:center}input,button{font:inherit;padding:8px}iframe{display:block;width:100%;height:1000px;border:0;visibility:hidden;margin-top:16px}[hidden]{display:none!important}';
createServer(async(req,res)=>{
 if(req.method!=='GET'||req.headers.host!=='127.0.0.1:4176'){res.writeHead(404).end();return;}
 try{
 let data,type,csp=hostCsp;
 if(req.url==='/approved-client.html'){data=html;type='text/html; charset=utf-8';csp=reviewCsp;}
 else if(req.url==='/harness.css'){data=css;type='text/css';}
 else if(req.url==='/'||req.url==='/bundle.js'){data=await readFile(new URL(req.url==='/'?'index.html':'bundle.js',import.meta.url));type=req.url==='/'?'text/html; charset=utf-8':'text/javascript; charset=utf-8';}
 else{res.writeHead(404).end();return;}
 res.writeHead(200,{'Content-Type':type,'Content-Security-Policy':csp,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}).end(data);
 }catch{res.writeHead(503).end('Build local review bundle first.');}
}).listen(4176,'127.0.0.1');

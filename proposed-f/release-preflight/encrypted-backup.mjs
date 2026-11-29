// Read-only backup of the committed legacy Firestore snapshot. Never writes or restores.
// The browser supplies an ephemeral RSA public key; plaintext stays server-side until
// the authenticated browser unwraps it in memory and seals a passphrase-protected file.
import {readCommittedWorkspace} from '../../lib/cloud-consent.mjs';
const enc=new TextEncoder();
const b64=bytes=>{let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);};
export function validateBackupState(s){
 if(!s||s.schemaVersion!==1||!['clients','events','notes','resources','progress','forms'].every(k=>Array.isArray(s[k]))||!s.training||typeof s.training!=='object'||Array.isArray(s.training))throw Error('Invalid workspace backup');
 const validId=id=>typeof id==='string'&&id.length>0&&id.length<=100&&!['__proto__','constructor','prototype'].includes(id);
 const clients=new Set();
 for(const c of s.clients){if(!validId(c?.id)||clients.has(c.id))throw Error('Invalid client identity');clients.add(c.id);}
 for(const k of ['events','notes','resources','progress','forms']){
  const seen=new Set();for(const row of s[k]){if(!validId(row?.id)||seen.has(row.id)||!clients.has(row.clientId))throw Error('Invalid related record');seen.add(row.id);}
 }
 if(Object.keys(s.training).some(id=>!clients.has(id)))throw Error('Invalid training association');
 return s;
}
export async function encryptedWorkspaceBackup(session,publicKey,{fetcher=fetch,read=readCommittedWorkspace,subtle=crypto.subtle,random=crypto}={}){
 if(!publicKey||publicKey.kty!=='RSA'||publicKey.e!=='AQAB'||typeof publicKey.n!=='string'||!/^[A-Za-z0-9_-]{512}$/.test(publicKey.n)||Object.keys(publicKey).some(k=>!['kty','n','e','alg','ext','key_ops'].includes(k)))throw Error('Invalid ephemeral backup key');
 const rsa=await subtle.importKey('jwk',publicKey,{name:'RSA-OAEP',hash:'SHA-256'},false,['encrypt']);
 const workspace=validateBackupState(await read(session,fetcher));
 const payload=enc.encode(JSON.stringify({format:'icare-committed-workspace-v1',project:session.project,createdAt:new Date().toISOString(),workspace}));
 if(payload.byteLength>8*1024*1024)throw Error('Backup exceeds size limit');
 const key=await subtle.generateKey({name:'AES-GCM',length:256},true,['encrypt']);
 const iv=random.getRandomValues(new Uint8Array(12));
 const raw=new Uint8Array(await subtle.exportKey('raw',key));
 try{
  const wrapped=new Uint8Array(await subtle.encrypt({name:'RSA-OAEP'},rsa,raw));
  const ciphertext=new Uint8Array(await subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode('icare-backup-transport-v1')},key,payload));
  return {format:'icare-backup-transport-v1',wrapped:b64(wrapped),iv:b64(iv),ciphertext:b64(ciphertext)};
 }finally{raw.fill(0);payload.fill(0);}
}

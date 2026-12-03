import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {inflateSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';

const here=dirname(fileURLToPath(import.meta.url));
const revision=resolve(here,'../revision12');
const options=process.argv.slice(2);
assert.equal(options.length,1,'Usage: node restore-reference.mjs <new output directory>');
const output=resolve(options[0]);
const manifest=JSON.parse(readFileSync(join(revision,'manifest.json'),'utf8'));
const fixtureDir=join(revision,'fixture-archives');
const index=JSON.parse(readFileSync(join(fixtureDir,'index.json'),'utf8'));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const text=file=>readFileSync(file,'utf8').replace(/\r\n/g,'\n');
const packed=text(resolve(revision,'../../public/index.html'));
const payloads=new Map([...packed.matchAll(/<script id="([^"]+)" type="application\/json">([\s\S]*?)<\/script>/g)].map(([,id,body])=>[id,body]));
const fixtureValues={};
for(const [id,expected] of Object.entries(manifest.fixtures)){
  let body=payloads.get(id);
  if(index[id]){
    const chunks=index[id].map(({name,sha256},i)=>{
      assert.equal(name,id+'-'+String(i).padStart(3,'0')+'.deflate');
      const chunk=readFileSync(join(fixtureDir,name));
      assert.equal(sha(chunk),sha256,'Compressed fixture integrity mismatch');
      return chunk;
    });
    body=inflateSync(Buffer.concat(chunks),{maxOutputLength:2_000_000}).toString('utf8');
  }
  assert.equal(typeof body,'string','Missing fixture '+id);
  assert.equal(sha(body),expected,'Fixture integrity mismatch: '+id);
  fixtureValues[id]=body;
}
const locked=name=>{
  const body=text(join(revision,name));
  assert.equal(sha(body),manifest.files[name],'Locked template mismatch: '+name);
  return body;
};
const encode=html=>JSON.stringify(html).replace(/[\u007f-\uffff]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0')).replace(/</g,'\\u003c').replace(/>/g,'\\u003e');
let html=locked('comparison-shell.html');
html=html.replace('__R12_app__',()=>encode(locked('client.html')));
html=html.replace('__R12_coach-app__',()=>encode(locked('coach.html')));
for(const [id,body] of Object.entries(fixtureValues))html=html.replace('__R12_'+id+'__',()=>body);
assert(!html.includes('__R12_'),'Unresolved template slot');
assert.equal(sha(html),manifest.preview_sha256,'Approved design checksum mismatch');
mkdirSync(output);
mkdirSync(join(output,'fixtures'));
for(const [id,body] of Object.entries(fixtureValues))writeFileSync(join(output,'fixtures',id+'.json'),body,{flag:'wx'});
writeFileSync(join(output,'comparison.html'),html,{flag:'wx'});
console.log('PASS: six original fixtures and exact assembled Revision 12 reference.');


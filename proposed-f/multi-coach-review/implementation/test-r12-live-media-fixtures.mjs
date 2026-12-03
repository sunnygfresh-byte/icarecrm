import test from 'node:test';
import assert from 'node:assert/strict';
import {inflateSync} from 'node:zlib';
import {syntheticFiles} from './r12-live-media-fixtures.mjs';
test('real synthetic PNG and PDF fixtures have valid structural markers and unique content',()=>{
 const a=syntheticFiles('a'.repeat(24)),b=syntheticFiles('b'.repeat(24));
 assert.equal(a.length,2);
 assert.deepEqual([...a[0].bytes.slice(0,8)],[137,80,78,71,13,10,26,10]);
 let offset=8,ended=false;
 while(offset<a[0].bytes.length){const n=a[0].bytes.readUInt32BE(offset),type=a[0].bytes.toString('ascii',offset+4,offset+8),body=a[0].bytes.slice(offset+8,offset+8+n);if(type==='IDAT')assert.deepEqual([...inflateSync(body)],[0,140,110,90]);if(type==='IEND')ended=true;offset+=12+n;}
 assert(ended);assert.equal(offset,a[0].bytes.length);
 const pdf=a[1].bytes.toString();assert(pdf.startsWith('%PDF-1.4'));const x=Number(pdf.match(/startxref\n(\d+)/)[1]);assert.equal(pdf.slice(x,x+4),'xref');assert(pdf.endsWith('%%EOF\n'));
 assert.notDeepEqual(a[0].bytes,b[0].bytes);assert.notDeepEqual(a[1].bytes,b[1].bytes);
 assert.throws(()=>syntheticFiles('invalid'));
});

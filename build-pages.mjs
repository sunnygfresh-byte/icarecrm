// Preview branch only: materialize the exact approved HTML, with no network or credentials.
import { readFile, writeFile, rename, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
const root = new URL('./', import.meta.url);
const expected = "cd9775fbd93d79510d5b2492b51023382299ac378862814f1351a774c740efef";
const parts = [];
for (let i=0;i<13;i++) {
  const text = await readFile(new URL(`public/proposal-f-assets/part-${String(i).padStart(2,'0')}.js`,root),'utf8');
  const m = /^window\.__icareParts\.push\("([A-Za-z0-9+/=]+)"\);\n$/.exec(text);
  assert.ok(m, `Invalid approved preview part ${i}`);
  parts.push(m[1]);
}
const bytes = gunzipSync(Buffer.from(parts.join(''),'base64'));
assert.equal(bytes.length,6276875);
assert.equal(createHash('sha256').update(bytes).digest('hex'),expected,'Approved preview checksum mismatch');
const headers=await readFile(new URL('public/_headers',root),'utf8');
assert.ok(headers.includes("connect-src 'none'") && headers.includes("form-action 'none'"));
assert.ok((await stat(new URL('functions/api/_middleware.js',root))).isFile());
await writeFile(new URL('public/index.html.tmp',root),bytes);
await rename(new URL('public/index.html.tmp',root),new URL('public/index.html',root));
console.log('Approved Proposal F Revision 12 exact HTML verified and materialized. Design preview only: live APIs blocked.');

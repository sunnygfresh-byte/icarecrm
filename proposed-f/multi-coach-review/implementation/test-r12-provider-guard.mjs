import test from 'node:test';
import assert from 'node:assert/strict';
import {serveMultiMedia} from './multi-media-provider.mjs';
test('provider rejects invalid identifiers, media kind and HTTP method before outbound request',async()=>{
 const env={CLOUDINARY_CLOUD_NAME:'fixture',CLOUDINARY_API_KEY:'fake',CLOUDINARY_API_SECRET:'fake'};
 const network=()=>{throw Error('Unexpected outbound request');};
 const request=method=>new Request('https://example.test',{method});
 const id='a'.repeat(64);
 for(const [tenant,client,kind,digest] of [['../escape','client','avatar',id],['tenant','../client','avatar',id],['tenant','client','progress',id],['tenant','client','avatar','bad']]){
  assert.equal((await serveMultiMedia(request('GET'),env,network,tenant,client,kind,digest)).status,404);
 }
 assert.equal((await serveMultiMedia(request('DELETE'),env,network,'tenant','client','avatar',id)).status,405);
});

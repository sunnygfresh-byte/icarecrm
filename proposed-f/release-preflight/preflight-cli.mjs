import {readFile} from 'node:fs/promises';
import {preflight} from './preflight.mjs';
// Config file must contain only Firebase web configuration, not private credentials.
// Existing verified token is supplied locally, never printed. Prefer a dedicated test account.
try{
 const config=JSON.parse(await readFile(process.env.V4_CONFIG_FILE,'utf8'));
 const result=await preflight({config,token:process.env.V4_TEST_ID_TOKEN,testUid:process.env.V4_TEST_UID,coachUid:process.env.CRM_COACH_UID,allowCoachManifest:process.env.V4_ALLOW_COACH_MANIFEST==='read-only-approved'});
 console.log(JSON.stringify(result,null,2));
}catch(e){console.error('Verification blocked:',e.message);process.exitCode=1;}

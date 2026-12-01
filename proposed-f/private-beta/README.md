# Isolated private beta candidate
Separate from existing production. No real clients, no data migration, no media upload, no automatic promotion. This package uses the locked Proposal F derivatives, not a claim of full design parity. The commercial launch gate stays unchanged.

1. Create a separate Firebase project ID starting with icare-beta-; enable email/password authentication and Firestore, register a web app, and create three dedicated verified test accounts. Do not use icare-crm.
2. Create a separate Cloudflare Pages direct-upload project beginning with icare-beta-. Configure access restriction for invited testers on the exact beta origin and all deployment URLs; do not change current production. Test anonymous denial.
3. Create config.json outside Git with only public web config and test account UIDs:
```json
{"origin":"https://icare-beta-example.pages.dev","firebase":{"projectId":"icare-beta-example","authDomain":"icare-beta-example.firebaseapp.com","appId":"1:123:web:abcdef","apiKey":"AIzaREPLACE_WITH_PUBLIC_WEB_API_KEY"},"coachUid":"COACH_TEST_UID","clientAUid":"CLIENT_A_TEST_UID","clientBUid":"CLIENT_B_TEST_UID"}
```
4. From repository root run node build-pages.mjs. From proposed-f run npm install, then node private-beta/build.mjs /private/config.json /private/new-beta-output and node private-beta/rules.mjs /private/config.json /private/beta.rules. Publish generated rules only to the new beta project after inspection. On trusted machine authenticate application-default credentials with permissions only on that project, then node private-beta/seed.mjs /private/config.json CREATE-SYNTHETIC-BETA. Seed is create-only. Never put credentials in Git or chat.
5. Upload only the generated output directory to separate Pages project, not the repository root. Verify exact HTTPS origin, access and CSP headers including extensionless paths. Test both accounts, cross-client denial, coach/client synchronization, logout, revocation, light/dark mode and iPhone/desktop. Stop if any fails. Cloudinary remains disabled and unverified; do not upload actual records or media.

CI build tests use fictional config and do not deploy or contact providers. Live testing requires authenticated owner setup. The original CRM and its rules are not changed.

## Consolidated offline package
After rebuilding the locked template and installing dependencies, run `node private-beta/package.mjs build /private/config.json /private/new-release` and `node private-beta/package.mjs verify /private/new-release`. This combines static build, beta rule generation and local SHA-256 inventory. Upload **only** the pages subfolder, never the enclosing package. Publish beta.rules separately to the isolated project, then use the existing create-only seed command. The generated rules restrict the dedicated accounts and demo-a/demo-b; account associations are provisioned only via the operator seed. A verified hash inventory detects local file changes, not provider access or approval. The new workflow checks the exact generated rule set in an emulator; it does not contact live providers. Do not launch until invited-only access and real test-account synchronization have been verified.

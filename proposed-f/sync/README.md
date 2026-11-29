# iCare V4 — emulator authentication and synchronization candidate

The exact approved portrait-adjusted Revision 12 comparison HTML SHA-256 remains `cd9775fbd93d79510d5b2492b51023382299ac378862814f1351a774c740efef`. No approved UI files, original CRM, production Firebase rules or production services are modified. This is a **separate local developer test harness**, not a replacement design or authenticated production CRM. The approved HTML still uses fictional memory-only state; do not place real data in either preview or harness.

## New code
- Verified client identity with active forward/reverse association, existing 22 permission flags, and explicit coach-managed communication access. Synthetic `demo-coach` identity only. Client account login uses in-memory persistence in this harness; real remember-me behavior remains a separate acceptance test.
- Realtime Firestore subscriptions to messages, check-ins, reviews and weight measurements, latest 100 per allowed stream. No cache-only data is displayed. Pending writes are not shown as confirmed; server transactions are used for writes, with no manual offline queue. Authorization changes, errors and sign-out clear protected view and detach listeners. Old callbacks cannot overwrite a new selected client. Server rules remain the enforcement boundary.
- Separate loopback-only developer UI, synthetic seed script, and loopback HTTP server. No credentials or API keys for real services. Seed uses emulator Admin privileges and must never run against production.

## Verified locally
39 Node tests passed (24 previous tests + 15 new tests including two sessions over a simulated shared transport). JavaScript syntax checks passed. These are not actual Firebase Auth, Firestore, or cross-device integration tests. Package download was blocked by DNS/network restrictions in the working container; Firebase SDK/CLI could not be installed, bundle generation, seed, Firebase rule compilation and live emulator round-trips remain untested. The existing rules must pass before use. Dependency versions are candidates and are not locked or audited yet.

## Reproduce on a trusted development machine
Use Node 22, Java 21 and network access. From the extracted package root (or repository `proposed-f/`), review dependency versions, then `npm install`, `npm test`, `npm run test:rules`, `npm run build`. Do not deploy rules. Then in one terminal `npm run emulator`. In another, set both environment variables and run `npm run seed`:

PowerShell:
```
$env:FIREBASE_AUTH_EMULATOR_HOST='127.0.0.1:9099'
$env:FIRESTORE_EMULATOR_HOST='127.0.0.1:8080'
npm run seed
npm run serve
```
Open http://127.0.0.1:4174 in two independent browser profiles. Only synthetic accounts: coach@example.test, client-a@example.test, client-b@example.test, password `DemoOnly-123456`. Coach selects `demo-a` and explicitly enables read/send. Send messages both directions, submit client check-in and review with its ID, record weight, verify updates across profiles. Confirm client B cannot read client A, revoke communication, suspend account, disconnect emulator, sign out, and verify access disappears. Re-run after refresh. Run Firebase rules tests before these checks; if any fail, stop and investigate. No external emails or real clients.

## Remaining integration
Authenticated route adapters for the actual approved UI, full profile/program/workout/calendar/task/media integration, permission and revocation end-to-end tests, durable cross-device synchronization validation, production identity provisioning, private media, privacy review and isolated release deployment. Do not merge or switch production until all gates pass. No actual Firebase configuration or root production package has been changed.

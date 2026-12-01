# Proposal F — release checkpoint and rollback (2026-11-29)
 
This is a development checkpoint, not a production release. The owner subsequently confirmed nine original client records in the authenticated read-only review and verified the saved encrypted workspace backup. Do not migrate, delete, overwrite or copy original records as part of development; no production writes are authorized.

## Known source checkpoints
- Production GitHub main: 01d13c1e611214a2e3af635cd33dba755d4cdb4b (GitHub source only; actual Cloudflare deployment ID and commit remain unverified).
- Preview auth/metadata-only permissions checkpoint: 913d6eb1fdc51007c8d8410911a9b2e9dc09ae59.
- Approved Proposal F integrated preview SHA-256: cd9775fbd93d79510d5b2492b51023382299ac378862814f1351a774c740efef.
- CI is isolated: demo-icare-v4, loopback only, synthetic accounts; no production Firebase service account or Cloudinary credentials.

## Release gates (not acceptance checkmarks)
1. Obtain the GitHub Actions run URL and confirm real emulator rules tests, module permission tests, browser synchronization and locked design tests pass. A mock test pass is not a real rules test.
2. Replace fictional in-memory portal bridges with real, scoped module adapters; verify on both approved portals rather than the independent sync harness. All unimplemented modules remain denied.
3. Confirm deployed Firebase rules and coach/client account separation. Design a namespaced V4 live data model without changing legacy access; any rule changes require owner approval. Original client records remain in their legacy workspace; the owner confirmed read-only access. No migration or overwrite is authorized.
4. Verify authenticated Cloudinary media access, consent, private asset delivery, upload and deletion permissions using isolated assets. Do not enable existing coach-only cloud routes for clients.
5. Verify live preview deployment, security headers, sign-in/out, revocation, cross-device synchronization, all module workflows and visual parity for both themes and device sizes.
6. Before any production changes, record the actual current successful Cloudflare production deployment ID, URL and commit in the dashboard. Obtain and verify a secure backup separately with owner approval; do not export real records into CI, GitHub or chat.
7. Owner explicitly approves the production launch. No automatic promotion from CI.

## Rollback procedure
- Preview-only code changes: preserve the branch history; use a reviewable revert of the offending commits on v4-proposed-f, not a force push. The auth/metadata checkpoint above is a known source fallback, not a verified hosted deployment. Confirm the new preview deployment in Cloudflare.
- Production application: only after an authorized production launch, use the recorded previous successful production deployment in Cloudflare if a rollback is needed. Verify the restored app and deployed commit; do not assume the GitHub main SHA proves the deployment identity.
- Data and rules do not roll back automatically when application code rolls back. Stop writes, preserve audit information and investigate before any separately authorized recovery. Never restore a stale workspace over newer records.
- No Cloudflare setting, live rule, record, credential or production branch change is authorized by this document.


## Preview checkpoint additions — 2026-11-29
- New review-only live adapter and rules fragment under `proposed-f/production-candidate/`. The rules fragment is not a deployable ruleset and must not replace the actual existing rules. The adapter is not imported by any live entry. The approved portal UI still uses the fictional comparison shell.
- Existing authenticated `/api/auth` now stages explicit coach-only connectivity, synthetic media canary, and encrypted committed-workspace backup actions. The canary creates at most one uniquely named authenticated test image and removes only an upload confirmed to be newly created. An uncertain cleanup is reported. The backup reads a consistent committed Firestore snapshot and encrypts it for the authenticated browser; the saved file is sealed with a browser-local passphrase (PBKDF2-SHA256 600,000 rounds, AES-256-GCM). A separate local file-decryption verification is available. No original records are restored or changed. Separate Cloudinary assets and unsynchronized local device records are outside this backup scope.
- Four local tests using hash-matched backup/canary sources passed: RSA/AES transport round-trip and tamper rejection, invalid backup/key rejection, mocked private media upload/retrieval/cleanup, and ambiguous upload refusal. Seven synthetic structure checks passed. Static namespace check passed. Live service calls, saved real backup, complete UI binding, live rules, cross-device synchronization, and production deployment rollback are not verified.
- Production source checkpoint remains unchanged. No approval to deploy, merge or change security rules is implied.

## Consolidated phase 4/5 acceptance checklist
- Verified baseline: owner reports production Main deployment `0341cef6` with commit `01d13c1e611214a2e3af635cd33dba755d4cdb4b`; reconfirm immediately before launch, not a permanent guarantee. Nine original records and encrypted committed-workspace backup were verified by owner; separate cloud assets and unsynchronized edits are excluded.
- Synthetic CI baseline run `46351298821`: successful consolidated checkpoint including actual pointer-driven native note save. Subsequent changes need their own successful run. The added media inventory only counts references and embedded portraits; it cannot establish consent or remote byte coverage.
- Do not launch until all native module operations and approved client portal have verified scope, real rules are inspected, isolation is established, the consent compatibility policy is explicitly approved, separately stored media is verified, and owner accepts the authenticated candidate. Confirm rollback target and preserve newer data. No automated deployment.

## Subsequent read-only portrait byte checkpoint
- Owner-reported inventory: nine clients, six embedded portraits, two Cloudinary references, two recorded cloud consents, six portraits blocked by the current review policy. These counts may overlap and do not establish whether remote bytes exist.
- Existing stricter review consent is unchanged. The combined read-only check now verifies JPEG signatures for permitted embedded portraits and exact authenticated hash matches for up to two permitted cloud portraits per request. Returns counts only, no identities, media, identifiers or URLs. No writes, deletions, restore, permissions change or upload.
- This is not a full decode or a separately stored media backup. Zero attempted means not verified, not passed. Blocked, failed and unattempted files remain unverified. Actual hosted results and separately stored media recovery still require authorized verification. Do not repeat the already confirmed roster or backup solely to gather more counts.
- CI baseline 46352660073 passed; this new change requires its own green run and hosted staging deployment. Final production and consent decisions remain owner-only.

## Combined Phase 5.3 + 5.4 (2026-12-01)
See PHASE5-LIVE-REVIEW.md. The offline checklist gates live evidence separately from CI, binds it to the candidate commit and rejects stale/missing attestations. No readiness claim or production authorization is implied. Preserve previously confirmed backup evidence but verify its current applicability and missing media coverage. Native coach feature parity remains outstanding.

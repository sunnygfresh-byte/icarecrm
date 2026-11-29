# Proposal F — release checkpoint and rollback (2026-11-29)
 
This is a development checkpoint, not a production release. The owner postponed original client-record recovery. Do not read, migrate, delete, overwrite or copy those records as part of development.

## Known source checkpoints
- Production GitHub main: 01d13c1e611214a2e3af635cd33dba755d4cdb4b (GitHub source only; actual Cloudflare deployment ID and commit remain unverified).
- Preview auth/metadata-only permissions checkpoint: 913d6eb1fdc51007c8d8410911a9b2e9dc09ae59.
- Approved Proposal F integrated preview SHA-256: cd9775fbd93d79510d5b2492b51023382299ac378862814f1351a774c740efef.
- CI is isolated: demo-icare-v4, loopback only, synthetic accounts; no production Firebase service account or Cloudinary credentials.

## Release gates (not acceptance checkmarks)
1. Obtain the GitHub Actions run URL and confirm real emulator rules tests, module permission tests, browser synchronization and locked design tests pass. A mock test pass is not a real rules test.
2. Replace fictional in-memory portal bridges with real, scoped module adapters; verify on both approved portals rather than the independent sync harness. All unimplemented modules remain denied.
3. Confirm deployed Firebase rules and coach/client account separation. Design a namespaced V4 live data model without changing legacy access; any rule changes require owner approval. Original client recovery remains separate.
4. Verify authenticated Cloudinary media access, consent, private asset delivery, upload and deletion permissions using isolated assets. Do not enable existing coach-only cloud routes for clients.
5. Verify live preview deployment, security headers, sign-in/out, revocation, cross-device synchronization, all module workflows and visual parity for both themes and device sizes.
6. Before any production changes, record the actual current successful Cloudflare production deployment ID, URL and commit in the dashboard. Obtain and verify a secure backup separately with owner approval; do not export real records into CI, GitHub or chat.
7. Owner explicitly approves the production launch. No automatic promotion from CI.

## Rollback procedure
- Preview-only code changes: preserve the branch history; use a reviewable revert of the offending commits on v4-proposed-f, not a force push. The auth/metadata checkpoint above is a known source fallback, not a verified hosted deployment. Confirm the new preview deployment in Cloudflare.
- Production application: only after an authorized production launch, use the recorded previous successful production deployment in Cloudflare if a rollback is needed. Verify the restored app and deployed commit; do not assume the GitHub main SHA proves the deployment identity.
- Data and rules do not roll back automatically when application code rolls back. Stop writes, preserve audit information and investigate before any separately authorized recovery. Never restore a stale workspace over newer records.
- No Cloudflare setting, live rule, record, credential or production branch change is authorized by this document.

# Combined staging checkpoint
- Existing nine-client workspace is read-only; verified backup is retained by owner.
- Selected client calendar derives the existing 16-week Stronger 50+ schedule without writing records.
- Notes, progress, training logs, forms and resource metadata are scoped to selected client.
- Media review permits explicit authenticated downloads only, after current association and consent checks. Progress photos and all other images require recorded photo permission in this staging review. Cloud copies require current recorded consent and exact bytes; no delivery URL is exposed. Local downloads remain on the device.
- Direct workspace entry is optional: /api/auth?open=workspace. Existing short-lived session policy remains; no refresh token or credential persistence added.
- Isolated review uses extracted directory styles and locked template palette. Actual profile/module parity with Proposal F is not established; do not treat these pages as the approved full interface. Original preview is unchanged.
- No real client write tests, client-portal access, production deployment, rules changes, uploads, sync changes, restoration, or migration. Before enabling writes, verify actual rules, test identity isolation and synthetic transactions, confirm rollback and separately stored media inventory; obtain owner approval for production.

## Consolidated automated checkpoint
The staging branch now runs the existing isolated Firebase and directory/visual suites in parallel in one workflow, on every staging push. The independent pull-request directory check remains available. The final checkpoint fails if either required suite is failed, skipped or cancelled. The read-only release preflight mock tests are included. No deployment or live-service credentials are used.

Remaining release gates, in order:
1. Connect scoped data operations to the actual approved coach and client interfaces, not just the separate emulator harnesses. Confirm the locked design and 8px system at each viewport and theme with synthetic records.
2. Verify live Firebase configuration and deployed rules (read-only inspection), client-account isolation, committed-workspace compatibility and a migration/reconciliation plan that cannot overwrite legacy records. No rule deployment or account provisioning without authorization.
3. Verify separately stored media inventory, isolated authenticated Cloudinary canary/cleanup, consent and private file handling. The emulator byte tests do not establish malware scanning or live cloud safety.
4. Review one authenticated staging candidate with the owner, verify the existing secure backup coverage and current Cloudflare production rollback target, and obtain explicit approval before any production changes.

Green CI is not final product acceptance. Do not merge or promote automatically.

## Launch consolidation (next checkpoint)
Owner confirmed nine original records, saved encrypted backup and original portraits visible in Main. Staging shows 'Photo permission required'. Main labels `photoConsent` as **progress photo permission** and stores the private contact avatar independently; Cloudinary consent is per image. Existing staging consent gating remains unchanged pending explicit approval for a coach-only compatibility policy. Do not infer individual consent from visibility or alter saved permissions. Native synthetic coach editor bridge and typed progress/form creation are staged for CI; no real writes, production promotion or actual native client portal parity. Remaining launch blockers: native feature coverage and direct live adapter safety, live account/rules inspection, existing photo consent decision, separately stored media coverage, final design acceptance and production rollback/approval. Group owner-only checks in one final release review rather than repeating passed checks.

## Phase 4 + 5 — final integration and readiness batch
Baseline consolidated run 46351298821 passed the native note-save and independent-session tests. This batch adds native appointment/progress/form creation tests, protects the rendered draft revision, and adds an aggregate authenticated committed portrait inventory to the existing combined read-only check. The inventory does not change consent, does not retrieve remote assets, and is not a media backup. Production launch remains blocked by incomplete approved client UI binding, real-data write adapter verification, actual deployed rules and per-account isolation, media policy approval and external asset verification. No CI result alone authorizes a launch. Owner requests fewer manual reviews: collect the remaining live approvals and evidence together; do not repeat existing confirmed checks unnecessarily.

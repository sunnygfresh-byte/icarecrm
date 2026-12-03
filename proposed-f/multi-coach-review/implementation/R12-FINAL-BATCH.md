# Final combined release execution — HOLD

Base: 4b021de4104c3c326a889ea59c75d029a47ec89f. Offline acceptance run 47191185177 passed. This is not a final release approval.

## Single operator/Codex batch
1. Integrate this branch's verified changes into the current authorized local operator workspace without overwriting newer work. Recover locked R12 reference using restore-r12-reference.mjs. Inventory remaining approved dashboard controls, resources and administration against the actual locked markup. Implement native bindings, not generic cards or demo scripts. Coach dashboard must use confirmed scoped data; no fictional counts, and no cross-client aggregation unless authorized and implemented. Connect resources to the existing authorized private delivery; admin actions must have explicit server permission and tenant checks. Do not invent unsupported destructive backup/restore or export actions.
2. Finish actual connected profile and contact edits, remaining approved dashboard, resources and admin functionality. Verify both roles and every affected route in both themes and responsive sizes. Test actual backend persistence and denial; do not infer full parity from the profile-layout tests. Preserve reference hash and record evidence.
3. Use existing authorized local ADC and public beta config, prior pinned ZIP, and prepare-r12-operator.mjs to generate the real-config REVIEW-ONLY archive with candidate and previous rules kept outside Pages. Review rule diff and rollback. No live rule change without required authorization. If candidate rules are not active in an authorized test environment, stop the live media test at its guard; arrange an approved isolated candidate environment rather than weakening rules or prematurely replacing the canonical beta.
4. After authorized candidate rules are active, run r12-live-media-operator.mjs against that private review folder. Supply fresh ID tokens for the four dedicated synthetic accounts via local stdin (keys coachA, clientA, coachB, clientB), and existing Cloudinary credentials from the authorized local environment. Do not paste tokens in chat, command line arguments, CI logs, or Git. This runner uses the exact packaged Worker locally against real Firebase and Cloudinary; it does not prove hosted Worker routing or full browser parity. It verifies real provider PNG/PDF writes, digest-matched retrieval/listing and consent withdrawal. It requires distinct synthetic tenant, UID and client namespaces and consent initially off. It restores consent to off; synthetic files are retained for authorized cleanup. Also test upload/read permission and membership revocation and reassignment through authorized synthetic workflows, and hosted authenticated candidate routing. Preserve evidence linked to the exact archive SHA.
5. After all native, live, regression, security and rollback gates pass, generate a unique new final ZIP and hash from the verified source/config. Review contents for secrets and real client data. Verify candidate rules and release artifact association. Do not publish a HOLD archive or the old ZIP.
6. Use the existing protected promotion workflow and designated review branch. Review exact artifact and pins, preserve owner-only approval and rollback, and queue only a fully verified candidate. Give the owner the exact GitHub Actions URL. Owner must explicitly approve the new candidate; a green test is not approval. Do not modify the approval policy or deploy under the old pinned tag.
7. After owner approval, deploy only the verified candidate to icare-beta-v4-multi, verify both live portals and actual media/consent, and roll back safely if critical checks fail. Original CRM, real client data and existing security protections remain untouched.

## Operator command (after required live authorization)
```text
node proposed-f/multi-coach-review/implementation/r12-live-media-operator.mjs VERIFY-R12-DEDICATED-SYNTHETIC-MEDIA "<private review package directory>"
```
Provide the local stdin token JSON through an authorized secure mechanism, not via chat. This command never publishes rules or deploys. If a guard fails, report the specific stage without secrets.

## Release gate status
- Offline reference, integration regression and packaging safeguards: passed previously.
- Full native dashboard/resources/admin parity: incomplete.
- Actual live media/consent runner: implemented; not yet executed.
- Connected full regression, final release package, owner approval and deployment: HOLD.

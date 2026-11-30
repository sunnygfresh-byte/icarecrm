# Combined staging checkpoint
- Existing nine-client workspace is read-only; verified backup is retained by owner.
- Selected client calendar derives the existing 16-week Stronger 50+ schedule without writing records.
- Notes, progress, training logs, forms and resource metadata are scoped to selected client.
- Media review permits explicit authenticated downloads only, after current association and consent checks. Progress photos and all other images require recorded photo permission in this staging review. Cloud copies require current recorded consent and exact bytes; no delivery URL is exposed. Local downloads remain on the device.
- Direct workspace entry is optional: /api/auth?open=workspace. Existing short-lived session policy remains; no refresh token or credential persistence added.
- Isolated review uses extracted directory styles and locked template palette. Actual profile/module parity with Proposal F is not established; do not treat these pages as the approved full interface. Original preview is unchanged.
- No real client write tests, client-portal access, production deployment, rules changes, uploads, sync changes, restoration, or migration. Before enabling writes, verify actual rules, test identity isolation and synthetic transactions, confirm rollback and separately stored media inventory; obtain owner approval for production.

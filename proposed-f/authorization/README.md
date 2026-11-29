# V4 Proposed F — approved portrait and isolated account authorization checkpoint

Approved 2026-11-29. The V4 desktop-only client portrait shift of 16px is already committed at `defab38af0888906f40e77c11ca52cce6dc24889`. The exact reviewed preview SHA-256 is `cd9775fbd93d79510d5b2492b51023382299ac378862814f1351a774c740efef`. This checkpoint does not alter the locked Revision 12 UI, the integrated preview, existing Firebase rules, legacy API, or production build.

## Scope

- Reuse the earlier Phase 4 isolated foundation and its 22 approved permission flags, account association checks, client session controller, and recovery helper. The candidate has default-deny emulator-only rules.
- Add typed/validated, append-only message, check-in, coach review and weight measurement documents scoped to one client. Message reading/sending requires separate coach-controlled opt-in flags (a proposed addition, defaults to denied). The original permission presets remain unchanged. Clients cannot grant themselves access, change author identity or review themselves. Coach review must refer to a check-in in the same client scope. Existing coach task workflows remain local-only; no new cloud task support yet.
- Add a Firebase emulator workflow adapter for these operations, using the same emulator instance as the account adapter. It accepts a verified session supplied by the future portal integration; client session state identifies the role explicitly. Real authorization must be enforced by Firestore, not UI logic. Coach authentication/controller, portal wiring, full live sync, private media and other module migration are not implemented in this checkpoint.
- New server-side emulator rules remain separate from the original `firestore.rules` at repository root. No production account, project configuration, rule deployment, Cloudinary credential or client data changes. Synthetic identities only.

## Tests and local setup

`npm test` requires Node 22, no dependencies, and passed 24 logic tests. Syntax checks of all JavaScript modules passed. These are not Firebase rule enforcement tests. The rule tests (including cross-client access, role spoofing, permissions, check-in and measurement writes, coach review) are authored but not executed: Firebase CLI and SDK dependencies and a running emulator are unavailable in the working container. No security certification implied.

On a trusted development machine with Java, Node 22 and network access, review dependency versions, install dependencies in this directory and run `npm run test:rules`. The test suite checks that the emulator host is loopback; the Firebase config uses the demo project `demo-icare-v4` and local emulator ports. Do not deploy these rules or point these adapters at production. Before any live use, require compiled and passing emulator rules tests, actual portal authentication and revocation tests, role isolation, two-way sync, UI parity, privacy/security review, and isolated deployment approval.

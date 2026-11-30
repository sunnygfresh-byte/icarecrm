# Staging write safety checkpoint
The existing coach-only review remains read-only. The exact approved master HTML remains unchanged.
- Offline edit preparation supports selected notes and appointments only, with status/time/title checks.
- New legacy transaction tests run exclusively in the demo Firebase emulator, using the repository legacy rules with a synthetic coach UID substituted in memory. They test two independent coach sessions, revision conflicts, preserved unrelated client records and denial of anonymous/other identities. These tests do not inspect or change deployed rules.
- The existing V4 emulator authorization, browser sync and approved design checks now also run against this staging branch. They use the existing separate fictional client portal harness, not actual customer accounts.
- No production credentials, real client writes, migrations, uploads, client-account provisioning or permission changes. Live integration, exact module visual parity and real-device acceptance remain pending.

## Expanded offline candidates
Profile contact and program fields, progress measurements, form status/summary, notes and appointments now have explicit field validation. Note/appointment creation and PDF/JPEG/PNG/WebP attachments to selected notes/forms are prepared only in memory. No permission changes, deletion, reassignment, photo consent edits, cloud upload or live write endpoint. File checks are limited to type/signature, size and consent; they do not scan malware. Existing schema capacity is enforced. Full live UI binding and real-device acceptance remain pending.

## Isolated persistence adapter
The synthetic-only adapter runs expanded edit/create/attachment operations inside real Firestore emulator transactions, checking the expected revision before writing. The second session reads persisted bytes and observes the committed revision. Legacy data is still denied to client accounts. The adapter checks demo project and loopback emulator settings, and is not imported by a deployed page. This does not enable live editing or Cloudinary uploads.

## Synthetic persisted data rendering gate
CI passes only the fictional emulator workspace snapshot into the unmodified offline Proposal F coach renderer, then exercises contact, calendar, notes and resources at the three device widths in both themes. This is test-only fixture injection; not authenticated live UI wiring, not a migration, and not a production release. The original preview checksum and CSP remain enforced.

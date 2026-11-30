# Staging write safety checkpoint
The existing coach-only review remains read-only. The exact approved master HTML remains unchanged.
- Offline edit preparation supports selected notes and appointments only, with status/time/title checks.
- New legacy transaction tests run exclusively in the demo Firebase emulator, using the repository legacy rules with a synthetic coach UID substituted in memory. They test two independent coach sessions, revision conflicts, preserved unrelated client records and denial of anonymous/other identities. These tests do not inspect or change deployed rules.
- The existing V4 emulator authorization, browser sync and approved design checks now also run against this staging branch. They use the existing separate fictional client portal harness, not actual customer accounts.
- No production credentials, real client writes, migrations, uploads, client-account provisioning or permission changes. Live integration, exact module visual parity and real-device acceptance remain pending.

# V4 Proposed F — Revision 12 module integration checkpoint

This is a development-only integration of the locked Revision 12 comparison preview, not a production CRM. The approved design checkpoint at 1d73075 remains unchanged. Use its reproducible comparison.html as the input. The integration script checks the exact SHA-256 of that input before changing anything. The previous templates and fixture files are not modified. No cloud configuration, existing data, production route, credentials or live service is touched.

## Build and review

From the repository root, first follow proposed-f/revision12/README.md to restore the exact fixtures and build the approved comparison. Then run:

```
python proposed-f/integration/build-integration.py proposed-f/revision12/dist/comparison.html proposed-f/integration/dist/comparison.html
python proposed-f/integration/test-integration.py proposed-f/integration/dist/comparison.html
python proposed-f/revision12/test-preview.py proposed-f/integration/dist/comparison.html
```

Open the output HTML in Chrome or Edge. The preview opens a single portal at a time so parallel design panels cannot overwrite the shared demo state. Use Portal, Module, Appearance and Device selectors. The approved home layout, CSS and swapped banner assets are unchanged. Existing legacy module renderers remain in use.

## New integration scope

- Programs now lists the existing fictional coach records and opens their actual existing training workspaces; the existing Academy remains available separately.
- Tasks & messages has its own view, separate from Notes & resources. Add a dated task and complete/reopen it. Exchange messages by switching between the coach and client portals.
- The fictional Alex Morgan client is paired explicitly with the legacy coach record demo-1. Submit a weekly check-in in the client portal, then switch to coach Journey forms to review it. The coach Reports module also shows the latest local weight and workout completion. This is an additional local activity card, not an import into the legacy database.
- The same sample data remains in memory across device, theme and module changes within one open preview. Reset demo or reload the entire HTML to clear it. Photo object URLs and document uploads do not carry across iframe recreation. Do not use real data.

## Verified and outstanding

Seven browser workflow checks passed: distinct communications, message exchange, check-in/review, weight sync, actual training workspace routing, dark/mobile persistence, reset. All 12 original banner checks passed on the integrated build. The prior independent V4 loopback server's API test suite also passed 45+ requests; it is not connected to this new preview. This shared-memory preview provides no secure authentication, access control, durable storage, real-time cross-device sync, actual message delivery or production encryption. No Firebase or Cloudinary connection is implemented or tested. The preview is not suitable for real customer information. A later stage must replace synthetic data access with verified identity-scoped service calls, connect the existing local API and run authorization/security tests before any deployment. Full program assignment, calendar synchronization, actual uploads, Academy regression and legacy module parity remain outstanding in this integrated design. Do not expose the fictional-data app as a live CRM.

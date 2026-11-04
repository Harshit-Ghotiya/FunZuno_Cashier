# FunZuno POS Roadmap

## Current release

**v0.2.0 — Engineering foundation**

The production POS is functionally complete for offline counter use. This sprint establishes repeatable development, quality gates, release packaging, and context tracking.

## Milestones

### M1 — Foundation and reproducibility — active

- [x] Repository contract and architecture map
- [x] Versioned handoff and roadmap
- [x] Node built-in test/lint commands with no runtime dependencies
- [x] Deterministic release bundle and descriptive export filenames
- [x] Push/PR CI workflow
- [ ] Publish the repository to the agreed GitHub owner/name

### M2 — Business hardware validation — next

- [ ] Validate Windows Edge kiosk launcher on the business PC
- [ ] Validate TVS RP 3200 Lite 80mm paper size, margins, density, and feed length
- [ ] Scan printed UPI QR with PhonePe, GPay, Paytm, and native camera
- [ ] Test power-cut/mid-day recovery and restore backup on the business machine
- [ ] Record findings in `HANDOFF.md` with exact OS/browser/printer versions

### M3 — Operational hardening

- [x] Add a documented operator acceptance checklist
- [ ] Add a safe test-data reset workflow for development environments
- [ ] Measure receipt readability at the printer’s supported density settings
- [x] Add release manifest/checksums to the distribution ZIP

## Prioritized backlog

1. **P0:** Complete physical Windows/printer/QR validation and record results.
2. **P0:** Publish the initial GitHub repository after owner/name/visibility confirmation.
3. **P1:** Add a small operator-facing troubleshooting guide for printer and kiosk settings.
4. **P1:** Add optional automated fixture tests for encrypted-vault round trips in a browser-capable runner, without changing the production file.
5. **P2:** Evaluate compiled cross-platform launchers only if browser/file-mode deployment proves insufficient.

## Change protocol

Every backlog item must be implemented as a focused change, pass `npm run check`, update `HANDOFF.md`, and bump `VERSION.txt` when it changes the release surface.

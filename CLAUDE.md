# FunZuno POS Engineering Contract

## Project overview

FunZuno POS is a single-file, offline point-of-sale application for a trampoline park and soft-play venue. It sells admission tickets and extensions, prints 80mm thermal receipts, tracks live play sessions, records date-keyed sales, and produces owner-authenticated reports.

The production application is intentionally zero-backend. `FunZuno_POS.html` runs directly from `file://` in a modern browser. Browser `localStorage` holds the encrypted sales vault, encrypted live sessions, encrypted receipt sequence, and encrypted park configuration. A first-run owner password is entered by the operator and is never embedded in the HTML file. The Windows kiosk launcher is a convenience wrapper around Microsoft Edge app mode; it is not a service or a database.

## Domain boundaries and architecture

- **Counter domain:** admission ticket quantities, 4 compact timer-free Games & Arcade steppers (Car Racing, Massage Chair, Air Hockey, Hammer Game), custom items, manual discounts with mandatory reason tags + optional Owner override gate, Return Customer lookup & discount engine, four-mode payment selector (`Cash`, `UPI on Desk`, `Print UPI QR`, and `Split Cash+UPI` with two-way entry and cash change calculator), and live receipt preview.
- **Receipt domain:** thermal layout, QR payment payloads, Code 39 barcode, return-visit discount footer promo line, print lifecycle, and extension slips.
- **Session domain:** 62-minute play timers (admissions only), extensions, expiry alerts, audio chime, and exited sessions.
- **Vault/reporting domain:** dual-password envelope encryption (`funzuno_auth_envelope_v1`, schema v3: Cashier launch vs. Owner authorization) around AES-256-GCM/PBKDF2 storage, separate persistent Customer DB (`funzuno_customers_v1`), salted verifier, daily records, monthly archives, single-receipt Owner delete (`#deleteReceiptModal`), Counter Override Audit Trail, native offline AES-256 password-protected `.xlsx` exporter (MS-OFFCRYPTO §2.3.4 in OLE2 CFB v3, 4 sheets), and `ENC_BACKUP_V2` backup/restore (plaintext CSV/A4 HTML/PDF exports removed).
- **Configuration domain:** park identity, admission & arcade prices, return discount tier thresholds, optional separate Export Password, Counter Override Owner gate toggle, UPI/image QR settings, independent Owner/Cashier password rotation, and scrubbed standalone downloads.
- **Tooling domain:** Node-only static checks, deterministic release packaging, and a dependency-free local development server.

The browser runtime remains one file. `tests/` and `tools/` support development and release work; they are never loaded by the production HTML.

## Critical invariants — non-negotiable rules

1. **Offline single-file production:** no CDN, remote font, remote stylesheet, remote icon, API, server, or runtime npm dependency may be introduced into `FunZuno_POS.html`.
2. **Storage compatibility:** preserve these exact keys and formats (schema v3): `funzuno_auth_envelope_v1`, `funzuno_encrypted_vault_v1`, `funzuno_live_sessions_v1`, `funzuno_customers_v1`, `funzuno_park_config_v2`, `funzuno_receipt_seq_v1`, `funzuno_auth_verifier_v1`, `funzuno_pending_commit_v1`, `funzuno_archive_v1_<YYYY-MM>`, `funzuno_quarantine_v1_<key>_<ts>`, `ENC_V1:<saltB64>:<ivB64>:<cipherB64>`, and read legacy `OBF_V1:` values only for migration. New writes require Web Crypto and AES-GCM.
3. **Vault cryptography:** retain PBKDF2 SHA-256 with 50,000 iterations and AES-GCM-256. The owner password is supplied at runtime, never committed, and never exported. Do not log, export, or commit plaintext vault data or credentials.
4. **Privacy:** customer names, phone numbers, receipts, backups, browser storage, and attached exports are sensitive. Never commit real business data, screenshots, PDFs, CSVs, or JSON backups.
5. **Thermal printing:** preserve `@page { size: 80mm auto; margin: 0mm; }`, the 72mm printable receipt, high-contrast black print styling, and print-mode UI suppression.
6. **Pricing and timing:** default admission prices remain ₹500/₹400 (extensions ₹100/₹200) and default Games & Arcade prices are ₹149/₹149/₹149/₹99; ticket printing starts 62-minute timers for Trampoline & Soft Play admissions only (games stay timer-free); extensions affect the active session and are logged (defaulting to `CASH` when counter is in `SPLIT` mode).
7. **QR correctness:** generated UPI QR codes remain ISO/IEC 18004 Byte Mode, ECC Level L, with valid format/version information and quiet zone. Do not replace the generator with a network dependency.
8. **XSS safety:** user-controlled values must use `textContent`, DOM construction, or `escapeHtml` before HTML insertion/export.
9. **Atomic changes:** one focused behavior or infrastructure change per commit. Update tests and documentation whenever a symbol, DOM ID, storage key, filename, or public workflow changes.
10. **No destructive history edits:** do not remove business data or rewrite release history without an explicit request.

## Command cheatsheet

All commands are run from the repository root and use Node.js 20+.

```sh
# Install the zero-dependency development toolchain
npm ci

# Quality gates
npm test                 # Node built-in test runner
npm run lint             # static HTML/runtime/hook checks
npm run check            # lint + tests

# Local development preview (development tool only)
npm run dev              # http://localhost:4173/FunZuno_POS.html
npm run dev -- --port 8080

# Deterministic release bundle and descriptive distribution ZIP
npm run build:release

# Direct production launchers
open FunZuno_POS.html                         # macOS
xdg-open FunZuno_POS.html                     # Linux desktop
Start_FunZuno_POS.bat                         # Windows Edge kiosk mode
```

`npm run build:release` regenerates `ALL_CODE_BUNDLE.txt` and `FunZuno_POS_Offline_Release.zip`. The app requires an owner password on first launch; existing legacy data is migrated after the previous password is entered. The canonical runtime and launcher filenames remain `FunZuno_POS.html` and `Start_FunZuno_POS.bat` because the launcher resolves them from its own directory.

## Architecture directory map

```text
.
├── FunZuno_POS.html                  # Complete production application/runtime
├── Start_FunZuno_POS.bat             # Windows Edge kiosk-printing launcher
├── ALL_CODE_BUNDLE.txt               # Deterministic audit bundle
├── FunZuno_POS_Offline_Release.zip   # App + launcher distribution archive
├── CLAUDE.md                         # This engineering contract
├── HANDOFF.md                        # Reverse-chronological change log
├── ROADMAP.md                        # Milestones and prioritized backlog
├── VERSION.txt                       # Release version, including leading v
├── README.md                         # Onboarding and release overview
├── package.json                      # Node-only development scripts
├── package-lock.json                 # Reproducible npm metadata, no runtime deps
├── tests/                            # Standard-runtime automated quality gates
├── tools/                            # Local server, lint, and release tooling
├── .github/workflows/ci.yml          # Push/PR quality gate
├── launcher/dist/                    # Reserved for future compiled launchers
└── .gitignore                        # Excludes private/local artifacts
```

## Testing rule

Automated tests and lint checks must pass before work is declared complete. A green CI run validates syntax, DOM/data-action hooks, offline constraints, QR structural vectors, and deterministic packaging. It does **not** validate the TVS RP 3200 Lite print head, Windows Edge kiosk printing, PhonePe/GPay/Paytm scanners, audio hardware, or any specific Windows/macOS/Linux release.

Use this exact wording for unresolved physical validation: **“Passed automated test suite; real hardware validation pending.”**

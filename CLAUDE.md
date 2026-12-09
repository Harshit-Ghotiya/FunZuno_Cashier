# FunZuno POS Engineering Contract

## Project overview

FunZuno POS is an offline point-of-sale application for a trampoline park and soft-play venue. It sells admission tickets and extensions, prints 80mm thermal receipts, tracks live play sessions, records date-keyed sales, and produces owner-authenticated reports. It runs both as a **Tauri v2 Desktop App** (Windows 10/11 counter PCs + macOS local dev, with atomic encrypted file storage in `app_data_dir()/vault/` and silent ESC/POS printing) and as a zero-backend single-file **`FunZuno_POS.html`** fallback directly from `file://` in a modern browser.

The production frontend remains zero-CDN and single-file (`FunZuno_POS.html`). Browser `localStorage` (in browser/test mode) or Rust atomic disk files under `app_data_dir()/vault/` (in Tauri desktop mode) hold the encrypted sales vault, encrypted live sessions, encrypted receipt sequence, and encrypted park configuration. A first-run owner password is entered by the operator and is never embedded in the HTML or Rust binary. The Windows kiosk `.bat` launcher remains available for browser fallback deployments.

## Domain boundaries and architecture

- **Counter domain:** admission ticket quantities, 4 compact timer-free Games & Arcade steppers (Car Racing, Massage Chair, Air Hockey, Hammer Game) plus timer-free **Fresh Grip Socks (Take-Home)** (`₹49` consumer / `₹50` exact; Use & Throw socks are FREE), custom items, manual discounts with mandatory reason tags + optional Owner override gate, Return Customer auto-popup & auto-apply discount engine (admissions only) with 1-click **Void Discount (Unverified)** / **Re-Apply**, four-mode payment selector (`Cash`, `UPI on Desk`, `Print UPI QR`, and `Split Cash+UPI` with two-way entry and cash change calculator), password-free `Show QR` / `Print QR on Receipt`, `Save Only (No Print)` (`F8`) commit mode, and live receipt preview inside a fixed-viewport 3-column desktop cockpit with a docked checkout footer.
- **Receipt domain:** 1-bit monochrome FunZuno header logo (pre-baked offline + custom upload/reset), editable firm name (`Powered by Kuchaman Indoor Gaming Zone`) directly below the tagline, Hops Bunny mascot + bordered Thank You banner (`GS v 0` ESC/POS), QR payment payloads, Code 39 barcode (auto-scaled for long GST serials), return-visit discount footer promo line, print lifecycle, and extension slips.
- **Session domain:** 62-minute play timers (admissions only), extensions, expiry alerts, audio chime, and exited sessions.
- **Vault/reporting domain:** dual-password envelope encryption (`funzuno_auth_envelope_v1`, schema v3: Cashier launch vs. Owner authorization) around AES-256-GCM/PBKDF2 storage, separate persistent Customer DB (`funzuno_customers_v1` preserved across all Non-GST deletions and date rollovers), **Dual-Book Accounting** (`Non-GST Account` `#FZ-001` — same-day only, backup removed, prior-day Non-GST receipts auto-purged on date change while banking customer phones first — vs. `GST Invoices` daily date-embedded Rule 46 `#FZG-DDMMYY-001` persisted in `funzuno_gst_seq_v1` with automatic rewind when the latest GST invoice is deleted and automatic weekly encrypted GST-only backups via `vault_save_weekly_backup` + Owner-recoverable `envelopeOwnerWrap`), multi-rate all-inclusive GST back-calculation with editable category HSN/SAC & slabs, native offline AES-256 password-protected 4-sheet `.xlsx` exporter (Non-GST), unencrypted **Zero-PII 2-sheet CA GST `.xlsx`** exporter (`GST Invoices` + `Monthly Bank Deposit Summary`), and GST-only `ENC_BACKUP_V2` backup/restore.
- **Configuration domain:** park identity & firm name, receipt header logo toggle/upload, **Consumer-Friendly vs. Exact** editable pricing presets, editable HSN/SAC codes & GST rates, return discount tier thresholds, optional separate Export Password, Counter Override Owner gate toggle, UPI/image QR settings, **Rust TLS SMTP monthly CA GST email** settings (App Password whitespace-normalized & encrypted in vault, scrubbed from standalone HTML), independent Owner/Cashier password rotation, and scrubbed standalone downloads.
- **Desktop & Tooling domain:** Tauri v2 Rust backend (`src-tauri/`) providing atomic file-based vault storage with `0o600` Unix permissions, `zeroize` buffer hygiene, and automatic pre-update snapshots (`vault.rs`), 80mm/72mm silent ESC/POS printing with header logo & mascot bitmaps (`escpos.rs`, `printer.rs`), controlled export/backup folders (`export.rs`), Rust-side TLS SMTP monthly CA GST emailing (`mailer.rs` via `lettre` + `rustls`, relay-assigned `Message-ID`, `Reply-To`, mixed-case sender normalization), manual-only Ed25519-signed GitHub Releases updates (`updater.rs` + topbar `Updates` button/`#updatesModal`), least-privilege v2 capabilities (`capabilities/default.json`), window-state clamping/close interception, and single-instance enforcement.

The browser runtime remains one file. `tests/` and `tools/` support development and release work; they are never loaded by the production HTML.

## Critical invariants — non-negotiable rules

1. **Offline single-file production:** no CDN, remote font, remote stylesheet, remote icon, API, server, or runtime npm dependency may be introduced into `FunZuno_POS.html`.
2. **Storage compatibility:** preserve these exact keys and formats (schema v3): `funzuno_auth_envelope_v1`, `funzuno_encrypted_vault_v1`, `funzuno_live_sessions_v1`, `funzuno_customers_v1`, `funzuno_park_config_v2`, `funzuno_receipt_seq_v1`, `funzuno_gst_seq_v1`, `funzuno_auth_verifier_v1`, `funzuno_pending_commit_v1`, `funzuno_archive_v1_<YYYY-MM>`, `funzuno_quarantine_v1_<key>_<ts>`, `ENC_V1:<saltB64>:<ivB64>:<cipherB64>`, and read legacy `OBF_V1:` values only for migration. New writes require Web Crypto and AES-GCM.
3. **Vault cryptography:** retain PBKDF2 SHA-256 with 50,000 iterations and AES-GCM-256. The owner password is supplied at runtime, never committed, and never exported. Do not log, export, or commit plaintext vault data or credentials.
4. **Privacy:** customer names, phone numbers, receipts, backups, browser storage, and attached exports are sensitive. Never commit real business data, screenshots, PDFs, CSVs, or JSON backups.
5. **Thermal printing:** preserve `@page { size: 80mm auto; margin: 0mm; }`, the 72mm printable receipt, high-contrast black print styling, and print-mode UI suppression.
6. **Pricing and timing:** default admission prices remain ₹500/₹400 (extensions ₹100/₹200), default Games & Arcade prices are ₹149/₹149/₹149/₹99, and Fresh Grip Socks (Take-Home) defaults to ₹49 (Use & Throw socks are FREE); Owners can switch between editable Consumer-Friendly (`₹499/₹399/₹49`) and Exact (`₹500/₹400/₹50`) presets. Ticket printing starts 62-minute timers for Trampoline & Soft Play admissions only (games and socks stay timer-free); extensions affect the active session and are logged (defaulting to `CASH` when counter is in `SPLIT` mode).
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
npm run test:rust        # Rust backend unit tests (vault, escpos, export)

# Local development preview (development tool only)
npm run dev              # http://localhost:4173/FunZuno_POS.html
npm run dev -- --port 8080

# Tauri v2 Desktop development & packaging (macOS local dev / Windows 10/11 target)
npm run tauri:prepare-dist
npm run tauri:dev
npm run tauri:build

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
├── FunZuno_POS.html                  # Complete production frontend/browser runtime
├── src-tauri/                        # Tauri v2 Rust backend, capabilities, icons, and config
│   ├── capabilities/default.json     # Least-privilege Tauri v2 permissions
│   ├── src/                          # main.rs, lib.rs, vault.rs, escpos.rs, printer.rs, export.rs, updater.rs, mailer.rs
│   ├── Cargo.toml                    # Rust dependencies (no devtools in release)
│   └── tauri.conf.json               # Tauri v2 config, strict offline CSP, NSIS/WiX bundle
├── Start_FunZuno_POS.bat             # Windows Edge kiosk-printing fallback launcher
├── ALL_CODE_BUNDLE.txt               # Deterministic audit bundle
├── FunZuno_POS_Offline_Release.zip   # Browser HTML + launcher distribution archive
├── CLAUDE.md                         # This engineering contract
├── HANDOFF.md                        # Reverse-chronological change log
├── ROADMAP.md                        # Milestones and prioritized backlog
├── VERSION.txt                       # Release version, including leading v
├── README.md                         # Onboarding and release overview
├── package.json                      # Node + Tauri CLI dev scripts
├── package-lock.json                 # Reproducible npm metadata, no runtime deps
├── tests/                            # Standard-runtime automated quality gates
├── tools/                            # Local server, lint, dist prep, and release tooling
├── .github/workflows/ci.yml          # Push/PR quality gate
├── .github/workflows/build-tauri-windows.yml # Windows NSIS/MSI Tauri v2 CI build
├── launcher/dist/                    # Reserved for future compiled launchers
└── .gitignore                        # Excludes private/local artifacts & build targets
```

## Testing rule

Automated tests and lint checks must pass before work is declared complete. A green CI run validates syntax, DOM/data-action hooks, offline constraints, QR structural vectors, and deterministic packaging. It does **not** validate the TVS RP 3200 Lite print head, Windows Edge kiosk printing, PhonePe/GPay/Paytm scanners, audio hardware, or any specific Windows/macOS/Linux release.

Use this exact wording for unresolved physical validation: **“Passed automated test suite; real hardware validation pending.”**

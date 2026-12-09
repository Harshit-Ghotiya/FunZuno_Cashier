# FunZuno POS Handoff Log

Newest entries are always added above older entries.

## v0.4.3 — Whole-Rupee Rounding & Zero-Paise Display Across Counter, Preview & Thermal Receipts — 2026-12-09

- **Nearest-Rupee Rounding (`FunZuno_POS.html`, `src-tauri/src/escpos.rs`):**
  - Added `roundToRupeePaise()` and updated `computeTotals()` so all counter discounts (manual, custom, and return), tax-exclusive totals, split inputs, and grand totals always round to exact whole rupees (`grandTotalPaise % 100 === 0`).
  - Updated `formatMoney()`, `formatCompactMoney()`, static HTML placeholders, GST receipt preview/thermal tax lines (balanced whole-rupee display while preserving exact internal GST calculation for CA GST Excel), and Rust `format_inr_paise()` so no `.00` or paise amounts appear anywhere on screen or on printed 80mm thermal receipts.

## v0.4.2 — Async `<dialog>` Close-Event Race Fix (Owner/Cashier Password Rotation) & Windows Rust Warning Cleanup — 2026-12-09

- **Password Rotation & Dialog `close`-Event Race Fix (`FunZuno_POS.html`):**
  - Added `shouldKeepOwnerSessionOpen()` and stopped resetting `preserveOwnerSessionForRotate = false` synchronously before `settingsModal`'s async native `<dialog>` `'close'` event fires—preventing `activeOwnerPassphrase` from being wiped before `rotateRolePassword()` runs.
  - Hardened `closeDialog()`, `trackerModal`, `settingsModal`, `vaultAccessModal`, `authModal`, `deleteReceiptModal`, and `restoreModal` `'close'` listeners with `if (event.target?.open) return;` so queued async `'close'` tasks never clobber newly reopened modal state.
- **Windows Compiler Cleanliness (`src-tauri/src/vault.rs`):**
  - Removed unused top-level `File` import and used `fs::File::open(parent)` inside `#[cfg(unix)]` so Windows `x86_64-pc-windows-msvc` compiles with 0 warnings.
- **Verification:** Added JS unit regression test + real-browser Playwright WebKit & Chrome end-to-end password rotation and receipt-deletion verification.

## v0.4.1 — Daily DDMMYY GST Serials, Delete Rewind, Save-Only Mode, Auto Return Discount, Email Deliverability & Pre-Update Snapshots — 2026-12-09

- **Daily Date-Embedded GST Serials & Automatic Rewind on Delete (`FunZuno_POS.html`, `src-tauri/src/escpos.rs`):**
  - Switched GST invoice serials to **`FZG-DDMMYY-001`** (14 chars `<= 16` per GST Rule 46(b), bold `GS w 2` Code 39 thermal barcode, auto-expanding cleanly up to `99999`/day = 16 chars) so customer receipts never expose cumulative annual volume, while keeping legacy `FZG/26-27/####` records recognized via `isGstReceiptNo()`.
  - Added `reconcileGstSequenceForDate(..., { allowRewind })` wired into `deleteReceiptById()` and `deleteSelectedPeriodHistory()` (with full rollback on save failure) so deleting the last GST invoice (`003`) rewinds the next serial back to `003`, clearing all GST invoices resets to `001`, and deleting a middle invoice (`002` while `003` exists) safely stays at `004`.
  - Added a one-time `v0.4.1` pre-launch clean reset (`v041LaunchResetDone`) that preserves passwords, Park & QR settings, and Private Customer DB while clearing pre-launch test receipts/sessions and resetting counters cleanly to `#FZ-001` and `#FZG-DDMMYY-001` (never re-runs on future boots or updates `v0.4.2+`).
- **Returning Customer Auto-Popup, Auto-Apply & Void Discount (`FunZuno_POS.html`):**
  - Entering an eligible returning customer's 10-digit mobile number now immediately pops up `#returnCustomerBanner` and auto-applies their return discount (1–7d 15% / 8–30d 10% on admissions only).
  - Added 1-click **Void Discount (Unverified)** (`removeReturnDiscount()`) to clear the discount and block re-auto-apply for that phone on the current bill when the customer cannot verify phone possession, plus **Re-Apply** (`applyReturnDiscount()`) if they verify afterward.
- **Save Only (No Print) Checkout Option (`FunZuno_POS.html`):**
  - Added `#saveOnlyBtn` (`data-action="save-only"`, shortcut `F8`) in `.totalbar .actions` and extended `triggerPrint(andReset, { skipPrint })` to durably log receipts, update Customer DB, start 62-minute timers, and populate `Reprint Last` without firing the printer.
- **Gmail / Apple Mail Junk-Folder Placement Fix (`src-tauri/src/mailer.rs`, `FunZuno_POS.html`):**
  - Omitted `.message_id(...)` in `lettre` 0.11 so Gmail SMTP assigns a verified relay `Message-ID` (zero `.local` / `localhost` headers), added `Reply-To`, normalized all-caps `FUNZUNO` → `FunZuno POS`, replaced spam-trigger test wording with natural business copy, stripped whitespace from pasted 16-char Google App Passwords using `Zeroizing<String>`, and added RFC 5322 Rust unit tests.
- **Update Data-Safety Hardening (`src-tauri/src/vault.rs`, `src-tauri/src/updater.rs`, `FunZuno_POS.html`):**
  - Added automatic `snapshot_vault_before_update()` in `app_install_update` copying all `*.dat` files into `app_data_dir()/vault/pre-update-backups/` (retaining last 5 snapshots) before installing any update, and surfaced a visible startup toast whenever prior-day Non-GST receipts are auto-purged on a new business day.
- **Hardware Validation Note:** Physical Windows counter PC, TVS RP 3200 Lite printing, and live Gmail SMTP inbox placement: **Passed automated test suite; real hardware validation pending.**

## v0.4.0 — Real Tauri WKWebView Top-Gap Root-Cause Fix, Window Clamping, POS Micro-Interactions & Rust Hardening — 2026-12-09

- **Real Tauri Production App Top-Gap Root-Cause Fix (`src-tauri/tauri.conf.json`, `FunZuno_POS.html`):**
  - **Root Cause:** In production `tauri build`, Tauri appends `'sha256-...'` hashes to `style-src`. Per W3C CSP Level 2/3, any hash in `style-src` causes WKWebView and WebView2 to ignore `'unsafe-inline'` on inline `style="..."` attributes unless `style-src-attr 'unsafe-inline'` is explicitly set — blocking `style="display:none"` on the very first `<body>` child (`<svg>` icon sprite) so it rendered as a `150px` tall blank block above `.topbar` (and silently blocking 157 other inline styles).
  - **Fix:** Added `"style-src-attr": "'unsafe-inline'"` to `app.security.csp` / `devCsp` (preserving strict `<style>` hashing, `default-src 'none'`, and `script-src 'self'`), moved the SVG sprite to CSP-immune `class="icon-sprite hidden" width="0" height="0"`, locked desktop shell (`>= 1180px`) with `html { overflow: clip }` + `body { position: fixed; inset: 0; overflow: clip; overscroll-behavior: none }` (with `@media print` restoring `position: static`) and non-sticky `.topbar`, and added `resetDesktopViewportScroll()` on resize/scroll/unlock.
- **Monitor Work-Area Clamping (`src-tauri/tauri.conf.json`, `src-tauri/src/lib.rs`):**
  - Tuned default desktop window to `1280×800` (`minWidth: 1024`, `minHeight: 680`, `center: true`) and added `clamp_main_window_on_startup()` / `clamp_window_to_work_area()` on Tauri startup so restored `tauri-plugin-window-state` bounds never exceed the visible monitor work area on macOS Retina or Windows 125%/150% DPI laptops.
- **Pure-CSS POS Micro-Interactions (`FunZuno_POS.html`, `DESIGN.md`):**
  - Ported the single `--ease-pos: cubic-bezier(0.2, 0.7, 0.2, 1)` motion curve, tactile card/button press feedback, active Smart Tile quantity pop (`fz-qty-pop`), smooth `.sess` state transitions (zero 1s timer tick flicker), modal backdrop fade (`dlg-backdrop-in`), and semantic toast borders (respecting `prefers-reduced-motion: reduce`, zero CDN, `@media print` untouched).
- **Rust Safety, Clippy & Verification Hardening (`src-tauri/src/*.rs`):**
  - Resolved all 4 `cargo clippy` warnings in `escpos.rs` (`int_plus_one`, `needless_range_loop`), added ISO QR version bounds (`21..=177`) + `checked_mul` allocation guard and `is_finite()` GST rate guard, implemented `Drop` secret zeroization on `SmtpConfig` (`mailer.rs`), wrapped decoded export buffers in `zeroize::Zeroizing` (`export.rs`), tightened `save_safety_backup_in_dir` path traversal rejection (`vault.rs`), bounded Windows `pwstr_to_string` (`printer.rs`), and added unit tests covering window clamping, thermal width/INR/QR/NaN invariants, traversal rejection, and SMTP config validation.

## v0.4.0 — macOS Sequoia/Tahoe HIG & Windows WebView2 UI Polish Pass — 2026-12-09

- **Concentric Corner Math, Specular Hairlines & Native Segmented Controls (`FunZuno_POS.html`, `DESIGN.md`):**
  - Unified concentric radius hierarchy (`--radius-dialog: 20px`, `--radius-card: 14px`, `--radius-panel: 10px`, `--radius-control: 8px`, `--radius-thumb: 7px` inside `3px` recessed segmented tracks, `--radius-sm: 6px`, `--radius-pill: 999px`).
  - Added dark-mode specular top bevel hairlines (`inset 0 0.5px 0 rgba(255,255,255,0.12)`), layered light-mode ambient shadows, spring easing (`cubic-bezier(0.22, 1, 0.36, 1)`), and elevated macOS segmented thumbs for `.seg`, `.ledger-seg`, and `.period-btns`.
- **Modal Sheet Architecture & Focus Management:**
  - Upgraded `<dialog>` modals to pinned-header / scrollable-body / pinned-footer flex sheets (`dialog[open] { display: flex; flex-direction: column; overflow: hidden; }`) with `overscroll-behavior: contain` on dialogs and backdrops so `#settingsModal` (`Save Settings`) and `#trackerModal` (`× Close`) headers/footers stay reachable while scrolling.
  - Added `tabindex="-1"` on `<dialog>` elements and focused the dialog container in `openDialog(id)` for non-text-input modals (`dialog:focus { outline: none; }`) so `× Close` never flashes an unintended orange outline on modal open while preserving full keyboard `Tab` / `Escape` accessibility with a System Blue `:focus-visible` ring.
- **Reports & Tracker Modal & Settings Fixes:**
  - Redesigned `.ledger-bar` into a balanced two-zone strip (`.ledger-bar-top` with `.ledger-seg` left and `#gstWeeklyBackupBadge` / `#trackerCustomerDbBadge` right-aligned; `.ledger-bar-caption` full-width below a hairline divider — zero orphan badge wrapping).
  - Added dynamic `#trackerModalSubtitle` updated in `syncTrackerLedgerUI()` for Non-GST vs. GST books, fixed `.kpi .s` specificity so Trampoline/Soft Play/Games revenue sub-labels keep their emerald/indigo domain colors, widened `#settingsModal` (`40rem`), and converted Pricing Mode & Presets buttons to two-line `.preset-btn` controls to eliminate text overflow/collision.
- **Symmetric 2×2 Arcade Grid + Fresh Grip Socks Strip & Live Resize Hardening:**
  - Locked `.arcade-grid` to a symmetric `2×2` grid for the 4 arcade games and turned `.game-card[data-game="socks"]` into a full-width horizontal strip (`grid-column: 1 / -1`) with an inline `Use & Throw FREE` badge (zero orphan cell at every width).
  - Fixed the `.brand p` responsive breakpoint (`max-width: 1380px`) and added short-viewport density media queries (`max-height: 820px` and `max-height: 740px`) for Windows 1366×768 and 1280×720 laptops, plus cross-platform thin translucent scrollbars (`scrollbar-width: thin; scrollbar-gutter: stable` + `@supports not (scrollbar-color: auto)` WebKit pill fallback).

## v0.4.0 — Thermal Logo/Mascot/Firm Name, Dual-Book GST + Zero-PII CA Excel, Rust Monthly SMTP Mailer, Fresh Grip Socks, Consumer/Exact Presets & macOS HIG Cockpit — 2026-12-09

- **Thermal Receipt Graphics & Branding (`src-tauri/src/escpos.rs`, `FunZuno_POS.html`):**
  - Embedded pre-baked 1-bit monochrome **FunZuno Header Logo** (`384×184` PNG + `GS v 0` raster) and **Hops Bunny Mascot + Thank You Box** (`540×146` `GS v 0` raster) directly offline inside `FunZuno_POS.html`, plus Owner custom logo upload/reset/toggle in **Park & QR Setup**.
  - Added editable Firm / Legal Name (**`Powered by Kuchaman Indoor Gaming Zone`**) rendered directly below `Trampoline Park & Soft Play Zone` on-screen (`#receiptFirmName`) and on ESC/POS thermal receipts (`firm_name`).
  - Added Code 39 auto-scaling (`GS w 1` when `len > 14`) so GST serial barcodes fit cleanly inside 576 dots on 80mm/72mm thermal paper.
- **Dual-Book GST vs. Non-GST Accounting & Rule 46 FY Serials:**
  - Added a top segmented switcher (`Non-GST Account | GST Invoices`) in `#trackerModal` controlling both Reports/Exports and active counter invoicing (with `#headerGstBadge` indicator and blank-GSTIN warning banner).
  - Non-GST bills continue `#FZ-XXXX` with zero GST mention; GST bills issue Indian Financial-Year Rule 46 continuous serials (`FZG/26-27/0001`, 14 chars ≤ 16-char cap, persisted in encrypted `funzuno_gst_seq_v1`, auto-rolling on April 1, preserving voided invoices as `VOID / CANCELLED` with `₹0` net).
  - Implemented multi-rate all-inclusive GST back-calculation per item with editable category HSN/SAC & GST slabs in Owner Settings (Admissions/Extensions SAC `999691` @ `18%`, Arcade Games SAC `999694` @ `18%`, Fresh Grip Socks HSN `6115` @ `5%`, Custom Extras `999691` @ `18%`), while keeping legacy `taxMode` fully backwards-compatible.
  - Isolated `deleteSelectedPeriodHistory()` per accounting book so clearing Non-GST receipts never touches GST invoices or the separate persistent Customer DB (`funzuno_customers_v1`).
- **Zero-PII CA GST Excel & Rust Offline-Tolerant Auto-Monthly Email (`src-tauri/src/mailer.rs`):**
  - Added `buildGstCaWorkbookXlsxBytes` generating an unencrypted standard 2-sheet `.xlsx` (**`GST Invoices`** with all 14 CA columns + **`Monthly Bank Deposit Summary`** reconciling GST Cash to Deposit + GST UPI in Bank = Total GST Invoice Value and GSTR-1 Table 12 HSN/SAC totals) with **zero Customer PII** (no customer names, mobile numbers, or Customers sheet).
  - Added `src-tauri/src/mailer.rs` (`email_test_smtp`, `email_send_gst_report`) over `lettre` + `rustls` TLS (WebView CSP remains 100% offline), storing the Gmail App Password encrypted inside `funzuno_park_config_v2` (scrubbed from `downloadStandaloneApp()`), pre-filling `ktsgst.kct@gmail.com, harshitghotiya3422@gmail.com`, and catching up automatically when online via `lastSentGstMonth` (skipping months with 0 GST invoices).
- **Fresh Take-Home Grip Socks, Pricing Presets, Password-Free QR & macOS HIG Cockpit:**
  - Added timer-free **Fresh Grip Socks (Take-Home)** card (`socks`, `₹49` / `₹50`, Use & Throw FREE, excluded from Return Customer discounts) and Owner **Consumer-Friendly | Exact** editable pricing presets.
  - Removed Owner password prompt from `Show QR` and `Print QR on Receipt` (replaced with friendly guidance toast).
  - Upgraded desktop layout (`>= 1180px`, fluid up to `1680px`) to a fixed-viewport (`100dvh`) 3-column cockpit (`Catalog | Receipt | Live Sessions`) with slimmer `.topbar`, `.browser-only` `PC App`, visible `.desktop-only` topbar **Updates** button + `#updatesModal` (manual-only), scrollable `.counter-scroll`, and docked sticky bottom `.checkout-dock`.
  - Hardened Rust data safety with `zeroize` on temporary sensitive buffers (`vault.rs`, `export.rs`, `mailer.rs`) and Unix `0o600` vault file permissions.
- **Non-GST Retention & Automatic Weekly GST Encrypted Backups (`src-tauri/src/vault.rs`, `src-tauri/src/lib.rs`, `FunZuno_POS.html`):**
  - Removed the manual Backup & Archive buttons on the **Non-GST Account** ledger (`#backupVaultBtn`, `#archiveMonthsBtn` shown strictly on **GST Invoices**), and restricted `backupVaultJson()` and pre-restore safety backups to GST-only records (`buildGstOnlyBackupEnvelope`) so Non-GST receipts are never exported into `.json` backups.
  - Added automatic prior-day Non-GST receipt purging on date change (`purgeExpiredNonGstReceipts` + `checkBusinessDateRollover` on startup and every 60s): banks 100% of prior-day customer phones into `funzuno_customers_v1` first, then deletes prior-day Non-GST receipts from `memoryVault`, `archiveVault`, and `funzuno_archive_v1_*` disk keys while preserving today's Non-GST bills, ALL GST invoices, and ALL Customer DB entries.
  - Added Rust command `vault_save_weekly_backup` (`app_data_dir()/vault/weekly-backups/`, atomic `0o600` writes with 12-week rolling retention + `zeroize`) and automatic 7-day scheduler `maybeAutoWeeklyGstBackup()` (also mirroring to Owner's configured `exportDir` when set). Auto-backups created during a Cashier shift embed `envelopeOwnerWrap` (from `funzuno_auth_envelope_v1`) so they remain 100% recoverable on a brand-new PC using ONLY the Owner Password via `decodeBackupPayload()`.
- **Verification:** `npm run check` (`lint` + **28/28** JS tests PASS), `impeccable detect` (0 errors, 0 undersized UI text warnings), `cargo test` (**12/12** Rust tests PASS, 0 warnings), `cargo check --release` (0 warnings), signed macOS `npm run tauri:build -- --bundles app`, and deterministic `npm run build:release`. Physical TVS RP 3200 Lite printing, Windows counter PC testing, and live Gmail SMTP delivery: **Passed automated test suite; real hardware validation pending.**

## Tauri v2 Audit Fixes, UI Polish & Signed GitHub Auto-Updater — 2026-12-07

- **Security & Correctness Audit Fixes:**
  - `FunZuno_POS.html` (`applyConfirmedRestore(mode === 'replace')`): now resets `archiveVault = {}` and deletes pre-existing `funzuno_archive_v1_*` keys on disk/`localStorage` after durable state commit so old archived months never bleed back into reports; `submitVaultAccess` (`import-backup`) now initializes vault state cleanly before `reEncryptAllArchivedMonths()`.
  - `src-tauri/src/printer.rs`: added byte-count bounds checks before `PRINTER_INFO_2W` casts in `EnumPrintersW` and `GetPrinterW`, and removed unused `mut` warning.
  - `src-tauri/src/escpos.rs`: wrapped `shop_name` at `(cols / 2).max(16)` under `GS ! 0x11` double-width+height mode, capped `GS v 0` raster dimensions at `576x2048`, and added unit test `double_width_shop_name_wraps_and_oversize_raster_is_rejected`.
  - `src-tauri/src/lib.rs`: converted `app_confirm_exit` to `async fn` and dropped the `VaultState` lock before calling `window.close()`.
  - `src-tauri/src/export.rs`: added 50 MB export payload safety cap and offloaded `save_bytes_to_dir` to `spawn_blocking`.
- **UI Fixes:**
  - `.topbar` & `.topbar-inner` now use solid `var(--bg-app)` / `var(--bg-surface)` surfaces so scrolled workspace cards never bleed through behind or above the sticky header bar.
  - `#trackerModal` header splits cleanly so `#trackerCloseBtn` (`.dlg-close-prominent`) sits anchored at the top-right corner while `.tracker-actions` sits on its own row below.
- **Owner-Triggered Signed GitHub Auto-Updater (`src-tauri/src/updater.rs`, `tauri-plugin-updater` v2):**
  - Added Rust-side `app_check_update` and `app_install_update` commands (keeping WebView CSP 100% offline `default-src 'none'`, zero startup network requests) pointing to `https://github.com/Harshit-Ghotiya/FunZuno_Cashier/releases/latest/download/latest.json`, verified via Ed25519 `pubkey`, with `#desktopUpdaterSettingsBox` (`check-updates` / `install-update`) in Owner Settings and `latest.json` signing wired in `.github/workflows/build-tauri-windows.yml`.
- **Verification:** `npm run check` (**PASS**, **26/26** tests), `cargo test` (**9/9** Rust tests), `cargo check --release`, signed macOS `npm run tauri:build`, and `npm run build:release` (**Passed automated test suite; real hardware validation pending.**).

## Tauri v2 Offline Desktop Conversion (Windows 10/11 + macOS Dev) — 2026-12-07

- **Architecture Preserved:** Reuses the exact single-file `FunZuno_POS.html` zero-CDN UI (`feat/apple-reminders-ui` design kept intact), schema v3 two-password envelope encryption (`funzuno_auth_envelope_v1`, Cashier launch vs. Owner access), separate persistent Customer DB (`funzuno_customers_v1`), MS-OFFCRYPTO AES-256 `.xlsx` exporter, and `ENC_BACKUP_V2` portability — detecting `window.__TAURI_INTERNALS__` so browser `file://` mode and Node VM unit tests continue working alongside Tauri Desktop mode.
- **Phased Checklist:**
  - [x] **Phase 1 — Tauri v2 Scaffold, Icons, Hardening & Window Lifecycle:** Added `tools/prepare-tauri-dist.mjs`, `src-tauri/tauri.conf.json` (Tauri v2 schema, `withGlobalTauri: true`, strict offline CSP/devCsp, NSIS/WiX Windows config), `src-tauri/capabilities/default.json` (least-privilege core permissions only; zero `shell`/`http`/`fs`/v1 `allowlist`), `src-tauri/Cargo.toml` (`devtools` feature omitted in release builds), `src-tauri/src/main.rs` & `lib.rs` (`tauri-plugin-single-instance`, `tauri-plugin-window-state`, `CloseRequested` → `funzuno://close-requested` Exit Modal interception, `app_confirm_exit`), `src-tauri/icons/*`, and npm scripts (`tauri:prepare-dist`, `tauri:dev`, `tauri:build`, `test:rust`).
  - [x] **Phase 2 — Durable File-Based Encrypted Storage (`src-tauri/src/vault.rs` + Dual-Mode JS Bridge):** Replaced `localStorage` primary storage in Tauri mode with atomic disk files (`temp -> sync_all -> atomic rename` with Windows Defender retry backoff) under `app_data_dir()/vault/`, `VaultState` mutex serialization, strict ASCII key + Windows reserved name validation, orphan `.tmp` cleanup, batch atomic commits (`vault_write_batch`), and disk-backed quarantine (`funzuno_quarantine_v1_*`).
  - [x] **Phase 3 — Seamless `ENC_BACKUP_V2` Data Migration:** Added 1-click **Import Backup (.json)** directly inside first-run `#vaultAccessModal` (`import-backup` mode using native `vault_pick_backup_file` with 10 MB guard + count integrity verification + archive re-encryption) and replaced `window.prompt()` inside `#restoreModal` with an in-dialog `#restoreBackupPasswordWrap` input plus `vault/safety-backups/` pre-restore snapshots.
  - [x] **Phase 4 — True Silent Thermal Printing (`src-tauri/src/escpos.rs` & `src-tauri/src/printer.rs`):** Built 80mm / 72mm (48-col, 576-dot) ESC/POS encoder (`Rs.` ASCII formatting, Indian grouping, `GS v 0` raster QR + `GS ( k` native QR, `GS k 69` Code 39 barcode, partial auto-cut, alignment test slip), Win32 `winspool.drv` spooler (`EnumPrintersW`, `GetPrinterW` offline/paper-out/door-open checks, `WritePrinter` RAW) on Windows, CUPS `lpstat`/`lp -o raw` on macOS/Linux, Owner printer selector + **Test Print** in `#settingsModal`, and commit-before-print failure recovery with 1-click **Reprint Duplicate**.
  - [x] **Phase 5 — Controlled Export & Backup Directory (`src-tauri/src/export.rs`):** Added Owner-configurable `exportDir` folder picker (`export_pick_folder`), collision-safe atomic file saving (`export_save_file` with `.xlsx`/`.json`/`.html`/`.bat` extension allowlist & native Save dialog fallback), and `downloadStandaloneApp()` scrubbing of machine-local `printerName` & `exportDir`.
  - [x] **Phase 6 — Cross-Platform Windows CI Pipeline (`.github/workflows/build-tauri-windows.yml`):** Added automated `windows-latest` GitHub Actions workflow running `npm run check`, `cargo test`, and `tauri-apps/tauri-action@v1` to build and upload Windows NSIS (`.exe`) and WiX (`.msi`) installers.
  - [x] **Phase 7 — Verification, Tests & Documentation:** Extended `tests/pos-static.test.mjs` with Test 25 (Tauri v2 desktop bridge, atomic batch & quarantine, silent ESC/POS routing & error recovery, controlled exports, and static capability/CSP/Cargo security checks), updated `CLAUDE.md`, `README.md`, and `HANDOFF.md`, verified local macOS `tauri dev` launch + `cargo check --release`, and rebuilt deterministic release artifacts.
- **Verification Status:** `npm run check` (`lint passed`, **25/25** tests), `cargo check` / `cargo check --release` (0 errors, 0 warnings), `cargo test` (**8/8** Rust unit tests), local macOS `npm run tauri:dev` launch check, and `npm run build:release` (**Passed automated test suite; real hardware validation pending.**).

## Apple Reminders UI Redesign (`feat/apple-reminders-ui`) — 2026-12-07

- **Git Branch Structure:** Clean `v0.3.0` functional baseline is committed on `main` (`cd70203`); the **Theme 1 (Apple Reminders) + Font 1 (SF Pro / Segoe Variable) + Liquid Glass** visual redesign lives on branch `feat/apple-reminders-ui`. Run `git checkout main` anytime to revert cleanly to the pre-redesign `v0.3.0` UI without losing any v0.3.0 features.
- **Visual System Updates (`FunZuno_POS.html`, `DESIGN.md`):**
  - Neutral `#1c1c1e` (Dark) / `#f2f2f7` (Light) canvases, Apple Orange headings (`#ff9f0a` / `#b35c00`), native SF Pro / Segoe Variable display + body font stack (`--font-display`, `--font-sans`), themed `::selection`, `caret-color`, and slim scrollbars.
  - Frosted **Liquid Glass** capsules for `.topbar-inner` and `.totalbar`, paired with Apple Green primary `Print & Start` pill (`--commit-bg` / `--commit-fg`).
  - **Apple Reminders Smart Tiles:** Always-vibrant Sky Blue & Coral hero tiles for Trampoline & Soft Play, plus interactive `.game-card[data-game]` Smart Tiles that stay neutral when `qty === 0` and illuminate into per-game gradients (`.is-active` via `syncTileActiveStates()`, scrubbed on standalone export) when `qty > 0`.
  - Apple Reminders hairline list rows with circular status rings for `.sess` live timers, macOS segmented payment picker `.seg`, Liquid Glass `.toast` pill, zero `border-left` stripes, and 100% preserved 80mm / 72mm thermal receipt styling (`#printable-receipt`, `@media print`).
- **Verification:** `npm run check` (**PASS**, lint + 24/24 tests), browser visual verification across Dark & Light modes at `1280×800` (zero overflows, zero overlaps, zero console errors), deterministic `npm run build:release` (`Passed automated test suite; real hardware validation pending.`).

## v0.3.0 Release Summary & Checklist — 2026-12-07

**Architecture & Agreed Decisions (for low-token continuation across sessions):**
- **Deployment:** Single-file offline-first `FunZuno_POS.html` (zero CDNs/runtime npm deps) + optional Cloudflare Worker `whatsapp-proxy/` (deferred to Phase 7 once dedicated SIM & Meta Business onboarding are ready).
- **Print-Cancel Policy:** Intentionally keep commit-before-print; Owner resolves accidental print cancels via Individual Receipt Delete (which also stops linked active timers).
- **Storage Schema:** Schema `v3` using two-password envelope encryption (`funzuno_auth_envelope_v1`: Cashier wrap + Owner wrap + Owner verifier around a random 256-bit DEK) and separate persistent Customer DB (`funzuno_customers_v1`).

**Phased Checklist:**
- [x] **Phase 1** — Two-Password Security (Cashier startup vs Owner Reports/Settings/Exports/Passwords), Envelope Crypto (`funzuno_auth_envelope_v1`, schema v3), `v0.2.0` migration, & Inline SVG Option Symbols
- [x] **Phase 2** — 4 Small Game Cards below Trampoline & Soft Play (Car Racing ₹149, Massage Chair 15m ₹149, Air Hockey 300s ₹149, Hammer Game ₹99; no POS timers; editable prices in Owner Settings; Games & Arcade reporting breakdown)
- [x] **Phase 3** — Cash + UPI Split Upgrades (fix `VOID` split negation, Cash Paid & UPI Paid columns in Tracker & Excel, two-way Cash ↔ UPI inputs, optional Cash Tendered/Change calculator, safe session extension fallback)
- [x] **Phase 4** — Individual Receipt Delete in Tracker (Owner-only confirm modal, stops linked active timer if checked, handles archived months, preserves separate Customer DB) + Counter Audit Trail (mandatory reason for manual discounts, Owner override summary strip, optional Settings toggle to require Owner password on counter overrides) + keep commit-before-print policy
- [x] **Phase 5** — Native Offline AES-256 Password-Protected `.xlsx` Exporter (ECMA-376 Agile Encryption / MS-OFFCRYPTO §2.3.4 inside OLE2 CFB v3, 4 sheets: Summary, Day-by-Day, Receipts, Customers; Owner Password default + optional separate Export Password) + Remove CSV, A4 HTML, and A4 Print PDF exports
- [x] **Phase 6** — Separate Persistent Customer DB (`funzuno_customers_v1`, survives receipt/period delete, included in `ENC_BACKUP_V2`) + Return Customer Discount Engine (Day 0 = 0%, 1–7d = 15%, 8–30d = 10%, >30d = 0%; Trampoline & Soft Play admissions only, rounded to nearest ₹1; editable thresholds in Settings; receipt footer reminder)
- [ ] **Phase 7 (Deferred — Ready When Dedicated SIM & Meta Business Account Available)** — WhatsApp Business Cloud API Cloudflare Worker Proxy (`whatsapp-proxy/`) + POS Blind 4-digit OTP Verification (HMAC token, never exposed in browser/DevTools; audited Offline Override during outages; 60s cooldown, 3/phone/day, 150/day & ₹500/mo hard KV caps, zero auto-retry) + Owner Customers & WhatsApp Promo Broadcast Tab (filter by Last Visit Date Range & Total Spend Range ₹, live ₹ cost preview, opt-out toggle, sequential send with stop button)
- [x] **Phase 8** — Release Polish & Docs (bumped `v0.3.0` across `VERSION.txt`, `package.json`, `package-lock.json`, `FunZuno_POS.html`, rebuilt `ALL_CODE_BUNDLE.txt` & `FunZuno_POS_Offline_Release.zip`, updated `CLAUDE.md`, `PRODUCT.md`, `DESIGN.md`, `README.md`, finalized `HANDOFF.md`)

### Phase 8 Completed — 2026-12-07
- Bumped release version to `v0.3.0` (`0.3.0`) across `VERSION.txt`, `package.json`, `package-lock.json`, `FunZuno_POS.html` (`APP_VERSION` & `#appVersionBadge`), and test fixtures in `tests/pos-static.test.mjs`.
- Updated `CLAUDE.md`, `PRODUCT.md`, `DESIGN.md`, `README.md`, and `HANDOFF.md` to reflect Phases 1–6 shipped in `v0.3.0` (with Phase 7 WhatsApp OTP clearly documented as deferred until dedicated SIM & Meta Business setup).
- Verified `npm run check` (`lint passed`, **24/24** tests passing) and rebuilt deterministic release artifacts (`ALL_CODE_BUNDLE.txt`, `FunZuno_POS_Offline_Release.zip`) via `npm run build:release` (`Passed automated test suite; real hardware validation pending.`).

### Phase 6 Completed — 2026-12-07
- Added separate AES-GCM encrypted persistent Customer DB (`CUSTOMERS_STORAGE_KEY = 'funzuno_customers_v1'`) in `FunZuno_POS.html` (`normalizeCustomerPhone`, `normalizeCustomers`, `compactCustomersForStorage`, `mergeCustomers`, `applyRecordToCustomerMap`, `seedCustomersFromVaults`, `loadCustomersFromStorage`, `upsertCustomerVisitFromRecord`) stored independently of `memoryVault` and `archiveVault`, seeded automatically from existing sales history on first upgrade, included in `ENC_BACKUP_V2` backup/restore and Sheet 4 (`Customers`) of `.xlsx` exports, and preserved across single-receipt and period deletions.
- Added Return Customer Discount Engine (`getCalendarDaysBetween`, `evaluateReturnDiscount`, `updateReturnCustomerUI`, `applyReturnDiscount`, `removeReturnDiscount`): Day 0 = `0%`, Days `1–7` = `15%`, Days `8–30` = `10%`, Day `31+` = `0%` applied strictly to Trampoline & Soft Play admission subtotal and rounded to the nearest `₹1` in `computeTotals()`, with live `#returnCustomerBanner` lookup & name auto-fill on `#customerPhoneInput`, editable tier thresholds in Owner Settings (`#configReturnTier1Days`, `#configReturnTier1Percent`, `#configReturnTier2Days`, `#configReturnTier2Percent`), and dynamic `#receiptReturnPromoLine` footer reminder.
- Added Phase 6 behavioral tests in `tests/pos-static.test.mjs` (`24/24` tests passing via `npm run check`; real hardware validation pending).

### Phase 5 Completed — 2026-12-07
- Built native offline OOXML `.xlsx` + MS-OFFCRYPTO §2.3.4 Agile AES-256-CBC + OLE2 CFB v3 exporter in `FunZuno_POS.html` (`sha512Bytes`, `hmacSha512Bytes`, `buildZipUint8Array`, `buildSalesWorkbookXlsxBytes`, `aesCbcEncryptNoPad`, `encryptXlsxAgileBytes`, `buildOle2CfbV3Bytes`, `createProtectedXlsxBytes`, `exportReportExcel`) exporting 4 sheets (`Summary`, `Day-by-Day`, `Receipts`, `Customers`) with formula-injection neutralization and zero remote CDNs or npm dependencies.
- Added optional `#configExportPassword` (`exportPassword`, min 6 chars) in Owner Settings (defaulting to Owner Password when left blank, scrubbed from `downloadStandaloneApp`), and updated Tracker & Exit exports (`handleExitExport`) to export only AES-256 password-protected `.xlsx` files.
- Removed plaintext CSV, A4 HTML, and A4 Print PDF exports (`exportReportCSV`, `buildReportHtml`, `exportReportHtml`, `exportReportPDF`, `#pdfReportPrintArea`, `html.print-report` print CSS) while keeping 80mm/72mm thermal receipt printing intact.
- Verified with `npm run check` (`lint passed`, **23/23** tests passing including independent `node:crypto` MS-OFFCRYPTO §2.3.4 + OLE2 + ZIP CRC decryption test) and `openpyxl` workbook load validation (`real hardware validation pending`).

### Phase 4 Completed — 2026-12-07
- Added Owner-only individual receipt deletion in Tracker (`#deleteReceiptModal`, `openDeleteReceiptModal`, `deleteReceiptById`, `confirmDeleteSingleReceipt`, `findRecordInVaults`) with transactional rollback across `memoryVault`, encrypted monthly archives (`funzuno_archive_v1_<YYYY-MM>`), and linked `liveSessions` timers (optional checkbox `#delReceiptStopSession`, defaulted checked).
- Added Counter Override & Audit Trail in `FunZuno_POS.html`: mandatory manual discount reason (`#discountReasonWrap`, `#discountReasonInput`, 4 quick chips via `data-action="set-discount-reason"`), persisted `discountSource` (`ds`) / `discountReason` (`dr`) across records, `VOID` records, Excel, and CSV, `#trackerAuditStrip` badges (`manualDiscountCount`, `otpReturnCount`, `offlineReturnCount`, `voidCount`, `reprintCount`), and optional Owner Settings toggle `#configRequireOwnerOverrides` (`requireOwnerForCounterOverrides`) gating manual discounts and Void & Reissue via `openTrackerAuth('counter-override', callback)`.
- Added Phase 4 behavioral test in `tests/pos-static.test.mjs` (`22/22` tests passing via `npm run check`; real hardware validation pending).

### Phase 3 Completed — 2026-12-07
- Upgraded Split Cash+UPI calculator in `FunZuno_POS.html` with synchronized two-way `#splitCashInput` ↔ `#splitUpiInput` editing (`getSplitAmountsPaise`, `calculateSplitTender`), `50%` quick preset, and an optional `#splitCashTenderedInput` / `#splitChangeReturnDisplay` change calculator for the cash portion (also printed on thermal receipts).
- Fixed Split `VOID` accounting (`normalizeRecord`, `appendVoidRecordForCommittedBill`), added `getRecordPaymentBreakdown` for exact Cash Paid / UPI Paid columns in Tracker & exports, and defaulted `extendActiveSession` safely to `CASH` when counter is in `SPLIT` mode.
- Added Phase 3 behavioral tests in `tests/pos-static.test.mjs` (`21/21` tests passing via `npm run check`; real hardware validation pending).

### Phase 2 Completed — 2026-12-07
- Fixed UI overlaps and clipping in `FunZuno_POS.html`: added `min-width: 0` grid guards, switched Cash & Split preset chips to a 3-column `.chips-grid`, wrapped `.filter-pills` so `Ending Soon` never clips, wrapped `.seg` and `.ext` rows, dynamically synced `--sticky-top` to the topbar height via `updateStickyTopOffset()` for sticky `.col-receipt` and `.col-sessions`, and balanced the `.kpis` 4×2 desktop grid.
- Added 4 compact `.game-card` steppers in `.arcade-grid` directly below the 2 large Trampoline & Soft Play cards (`Car Racing Game` ₹149, `Massage Chair 15m` ₹149, `Air Hockey 300s` ₹149, `Hammer Game` ₹99) with no POS timers, editable prices in Owner Settings (`#configCarRacingPrice`, `#configMassageChairPrice`, `#configAirHockeyPrice`, `#configHammerGamePrice`), compact storage fields (`cg`, `mc`, `ah`, `hg`, `gq`, `gr`), `VOID` negation, and **Games & Arcade** reporting KPI + Day-by-Day breakdown.
- Added Phase 2 behavioral tests in `tests/pos-static.test.mjs` (`20/20` tests passing via `npm run check`) and verified rendered Dark mode layout at `1280×800` in browser with zero overlaps (`real hardware validation pending`).

### Phase 1 Completed — 2026-12-07
- Added inline SVG `<symbol>` icons (`#i-trampoline`, `#i-softplay`, `#i-car`, `#i-chair`, `#i-hockey`, `#i-hammer`, `#i-key`, `#i-users`, `#i-split`, `#i-message`) in `FunZuno_POS.html` and wired existing UI controls.
- Implemented two-password envelope encryption (`funzuno_auth_envelope_v1`, `STORAGE_SCHEMA_VERSION = 3`) in `FunZuno_POS.html` (`generateRandomDek`, `readAuthEnvelope`, `createAuthEnvelope`, `unwrapAuthEnvelope`, `reEncryptAllArchivedMonths`, `rotateRolePassword`, `verifyOwnerPassword`) with backwards-compatible schema v2/v3 unwrapping and `v0.2.0` -> `v3` pre-migration backup upgrade flow.
- Gated Reports & Tracker, Park & QR Setup (`openTrackerAuth('settings')`), Exit exports, and independent Cashier/Owner password rotation behind Owner verification with ephemeral session clearing on dialog close.
- Updated `tools/build-release.mjs` (`schemaVersion: 3`) and `tests/pos-static.test.mjs` (`19/19` tests passing via `npm run check`; real hardware validation pending).

## v0.2.10 — Operator runbook, hardware validation checklist, content-level lint scan, lockfile engine sync, and deterministic release rebuild (F24, F26, R22) — 2026-11-04

### Changed files and functions

- Added content-level sensitive-data scan (`leakedContentFiles`) in `tools/lint.mjs` to reject tracked files containing `ENC_BACKUP_V2`, `ENC_V1:`, or `OBF_V1:` dumps (`F24`).
- Synchronized `packages[""].engines.node` to `">=20"` in `package-lock.json` (`F26`).
- Documented the three counter payment modes (`Cash`, `UPI on Desk`, `Print UPI QR` with optional UTR), Operator Runbook & Threat Model (daily encrypted backups, `v0.1.0`/`v0.2.0` plaintext backup recall, password rotation & recovery, `funzuno_quarantine_v1_*` read-only recovery, capacity & archiving), and Physical Hardware Validation Plan in `README.md`, `CLAUDE.md`, and `ROADMAP.md`.
- Rebuilt deterministic `ALL_CODE_BUNDLE.txt` and `FunZuno_POS_Offline_Release.zip` (with `RELEASE_MANIFEST.json` SHA-256 digests) via `npm run build:release` (`R22`).

### Automated tests executed

- `npm run check`: **PASS** (lint + 18/18 tests).
- `npm run build:release`: **PASS** (byte-identical SHA-256 across consecutive builds).
- Real hardware validation: **Passed automated test suite; real hardware validation pending.**

## v0.2.9 — Three-mode payment (Cash, UPI on Desk, Print UPI QR with optional UTR), formula neutralization, extension slip return & tax, standalone snapshot, Windows launcher CRLF/URL fix, dev server hardening, and behavioral tests (F9, F10, F11, F14, F21, F22, F23, R8, R12, R18, R19) — 2026-11-04

### Changed files and functions

- Added three-option counter payment selector (`Cash`, `UPI on Desk` (`UPI / DESK`) for physical counter UPI scanner/speaker machine without printing QR on receipt, and `Print UPI QR` (`UPI / QR`) to print dynamic UPI QR on thermal receipt), and made UTR (`#paymentReferenceInput`) optional across both UPI modes and extension slips while rolling both UPI modes into UPI revenue and reports.
- Added `neutralizeFormulaText` in `FunZuno_POS.html` and used it in `exportReportExcel` (`spreadsheetText`) and `exportReportCSV` (`csvEscape`) so values starting with `=`, `+`, `-`, `@`, `\t`, `\r`, `\n`, or leading whitespace before `=`, `+`, `-`, `@` are prefixed with `'` (`F14`).
- Updated `extendActiveSession` to return the created extension record and clear `state.paymentReference` after logging a UPI extension, and updated `printQuickExtensionSlip` to guard against `printInProgress` and suppress exclusive tax on extension slip render so printed amounts match the ledger (`F10`, `F11`).
- Updated `#changeStatusHint` text from `"Optional cash calculator"` to `"Enter cash received (or tap Exact)"` (`F9`).
- Updated `downloadStandaloneApp` to parse `PRISTINE_DOCUMENT_HTML` via `DOMParser` (with DOM clone fallback) and scrub `#receiptQrCaption`, `#screenQrSubtext`, `#receiptBarcode`, `#rcTitle`, `#receiptPaymentMode`, `#changeReturnDisplay`, `#changeStatusHint`, `#reprintLastBtn`, `#voidReissueBtn`, and all password inputs (`R19`).
- Fixed `Start_FunZuno_POS.bat` and `downloadWindowsLauncher()` to use `setlocal EnableDelayedExpansion` (`!APP_URL:#=%%23!`, `!APP_URL: =%%20!`), check `tasklist` for running `msedge.exe` processes (`R8`), and enforce CRLF (`\r\n`) line endings in `Start_FunZuno_POS.bat` and `tools/build-release.mjs` (`F21`, `R18`).
- Hardened `tools/serve.mjs` to block null bytes (`\0`, `%00`), encoded traversal (`%2e%2e`, `%2f`, `%5c`), and internal directories (`tools`, `tests`, `node_modules`) with HTTP 403 (`F22`).
- Replaced the tautological Code 39 test in `tests/pos-static.test.mjs` with an independent ISO/IEC 16388 Code 39 table and added behavioral tests for `resetAll`, `extendActiveSession`, `triggerPrint` lock, and `neutralizeFormulaText` (`F23`, `R12`).

### Automated tests executed

- `npm run check`: **PASS**.
- Real hardware validation: **Passed automated test suite; real hardware validation pending.**

## v0.2.8 — Salted verifier, corrupt-vault unlock quarantine, full pre-migration backups, cross-date sequence recovery, and compact storage (F1, F3, F4, F5, F6, F7, F12, F18, F19, R10) — 2026-11-04

### Changed files and functions

- Added `AUTH_VERIFIER_STORAGE_KEY` (`funzuno_auth_verifier_v1`), `verifyPasswordAgainstAuxiliaryKeys`, and failed-attempt backoff (`recordFailedAuthAttempt` / `resetFailedAuthAttempts`) in `FunZuno_POS.html` so `submitVaultAccess` distinguishes a wrong password from a corrupted `funzuno_encrypted_vault_v1` payload, quarantines corrupt vault/auxiliary keys (`loadVaultFromStorage`, `loadParkSettings`, `loadSequenceNumber`, `loadLiveSessions`, `loadArchivedMonths`, `recoverPendingCommit`), and enters blocking read-only mode (`F1`, `F5`).
- Loaded `loadArchivedMonths`, `loadParkSettings`, `loadSequenceNumber`, `loadLiveSessions`, and `ensureNextReceiptSequence` before generating `FunZuno_PreMigration_Backup_<date>.json` in `submitVaultAccess`, and retained `previousPassphrases` (plus interactive password prompt fallback in `decodeBackupPayload`) so pre-migration and pre-rotation backups capture sessions, config, and sequence and restore cleanly after password rotation (`F1`, `F3`, `F7`).
- Included `timestamp` and `counts` inside the encrypted `buildPersistentSnapshot` payload and verified inner and outer `dates`, `receipts`, and `sessions` counts in `decodeBackupPayload` (`F3`).
- Added a 10 MB file-size limit and merge/replace diff counts (`+N new, M collision(s)`) in `restoreVaultJson`, clamped negative/NaN amounts and quantities on non-VOID records in `normalizeRecord`, stripped `customerPhone` from exited sessions in `markSessionExited` / `normalizeSessions`, and pruned prior-day/excess exited sessions (`F4`, `F6`, `F18`).
- Updated `loadSequenceNumber` and `ensureNextReceiptSequence` to scan all dates across `memoryVault`, `archiveVault`, and `liveSessions` so deleting `SEQ_STORAGE_KEY` or crossing midnight never rewinds or collides receipt numbers (`F12`).
- Updated `deleteSelectedPeriodHistory` to also remove matching dates from `archiveVault` and update/delete `funzuno_archive_v1_<YYYY-MM>` keys in `localStorage` (`F18`).
- Added lossless record compaction in `compactVaultForStorage` / `buildVaultPayload` so 10,000+ receipts across 100 days fit within `localStorage`, save in `< 200ms`, and trigger the 80% capacity warning (`F19`, `R10`).

### Automated tests executed

- `npm run check`: **PASS**.
- Real hardware validation: **Passed automated test suite; real hardware validation pending.**

## v0.2.7 — Code 39 barcode, business-day cutoff, GST/tax breakdown, standalone hygiene, and release manifest (R12, R14, R16, R17, R19, R21, R22, F22, F23, F24, F25, F26, F27) — 2026-11-04

### Changed files and functions

- Replaced the pseudo-random decorative barcode in `generateBarcodeSVG` (`FunZuno_POS.html`) with a standard Code 39 symbology table (`CODE39_PATTERNS`) encoding the exact `*<receiptNo>*` string without appending the year (`R12`).
- Clarified counter extension wording (`R14`) and added configurable business-day cutoff hour (`businessDayCutoffHour`, default `4` = 04:00 AM) plus backward clock-jump detection in `getLocalDateKey` (`R16`).
- Added visible `#appVersionBadge` (`R17`), optional GSTIN (`#configGstin`, `#receiptGstin`) and tax mode/rate (`none`, `inclusive`, `exclusive` in `computeTotals` and `renderReceipt`) (`R21`), and ensured `downloadStandaloneApp` clears `#receiptQrContainer`, `#receiptGstin`, and `#receiptTaxRow` (`R19`).
- Hardened `tools/serve.mjs` with a deny list (`isForbiddenRelativePath`) blocking dotfiles/directories, databases, and backup/report/export artifacts with HTTP 403 (`F22`).
- Updated `tools/build-release.mjs` to assert version parity across `FunZuno_POS.html`, `VERSION.txt`, and `package.json`, include `RELEASE_MANIFEST.json` (with SHA-256 hashes and byte sizes) in `FunZuno_POS_Offline_Release.zip` and `ALL_CODE_BUNDLE.txt`, and bundle all config/lock files (`F25`, `R17`).
- Updated `.gitignore` and `tools/lint.mjs` to block tracked backup/report/export files (`F26`), set `engines.node` to `>=20`, and configured `.github/workflows/ci.yml` to run on Node 20 and 22 (`R22`).

### Automated tests executed

- `npm run check`: **PASS**.
- `npm run build:release`: **PASS — deterministic `ALL_CODE_BUNDLE.txt` and `FunZuno_POS_Offline_Release.zip` generated and verified across repeated runs**.
- Real hardware validation: **Passed automated test suite; real hardware validation pending.**

## v0.2.6 — QR 3-module fix, reference fixtures, scoped A4 report CSS, and launcher parity (R3, R4, R5, R8, R18, R20, F16, F17, F21) — 2026-11-04

### Changed files and functions

- Fixed the 3 overwritten QR modules in `generateQRMatrixWithMask` (`FunZuno_POS.html`): preserved timing modules `(6, 8)` and `(8, 6)` during format-area reservation and placed the fixed dark module `(size - 8, 8)` after the reservation loops (`R3`).
- Updated `resolveUpiVpa` and `buildQrMarkup` to keep `@` literal in `pa=`, include `&tn=<receiptNo>`, and validate VPAs (`R20`).
- Added committed reference QR matrices for versions 1–10 and 47/58/78/103-byte UPI payloads in `tests/fixtures/qr-reference-matrices.json` plus an independent strict ISO/IEC 18004 decoder in `tests/pos-static.test.mjs` alongside `jsQR` (`R3`, `F16`, `F17`).
- Preserved and scoped the A4 report stylesheet under `#pdfReportPrintArea .rpt-*` in `exportReportPDF` and `buildReportHtml`, added a confirmation naming the default printer before printing A4 PDF, and surfaced A4 `.html` download in `#exitModal` (`R5`).
- Updated `#setupGuideModal` and `README.md` with explicit Windows TVS RP 3200 Lite driver paper-size/margin/cutter instructions (`R4`), and updated `Start_FunZuno_POS.bat` and `downloadWindowsLauncher()` with `--disable-session-crashed-bubble`, URL `#`/space escaping, and a byte-for-byte parity test (`R8`, `R18`, `F21`).

### Automated tests executed

- `npm run check`: **PASS**.
- Real hardware validation: **Passed automated test suite; real hardware validation pending.**

## v0.2.5 — Accounting audit trail, reprint/void-reissue, manual timer isolation, and complimentary bills (F8, F9, F10, F11, R6, R7, R13, R15) — 2026-11-04

### Changed files and functions

- Added immutable `billId` session matching in `recordCurrentBillToVaultAndTimer` and `manual_<timestamp>` namespace in `startManualSession` so manual timers never merge into subsequent paid counter sales (`R6`).
- Added append-only `SALE`, `VOID`, and `REPRINT` ledger events (`appendVoidRecordForCommittedBill`, `voidAndReissueCommittedBill`, `reprintLastReceipt`, `computeReportAggregates`) plus a persistent `#lastReceiptBar` (`#reprintLastBtn`, `#voidReissueBtn`) and post-print `"Printed OK? Reprint"` toast action (`R7`).
- Separated empty-bill validation from 100% complimentary bills (`#complimentaryReasonInput`), requiring a complimentary reason and starting the 62-min timer (`R15`), and updated `#rcTitle` dynamically (`CASH RECEIPT`, `UPI RECEIPT`, `COMPLIMENTARY RECEIPT`, `DUPLICATE COPY`) (`R13`).
- Added regression tests in `tests/pos-static.test.mjs`.

### Automated tests executed

- `npm run check`: **PASS**.
- Real hardware validation: **Passed automated test suite; real hardware validation pending.**

## v0.2.4 — Security, backup integrity counts, and per-unlock key caching (F1, F2, F3, F4, R11) — 2026-11-04

### Changed files and functions

- Cached the active PBKDF2-derived `CryptoKey` and salt per unlock in `activeEncryptionSession` (`createEncryptionContext` / `setVaultPassphrase` in `FunZuno_POS.html`) while continuing to generate a fresh 12-byte random IV for every `encryptJsonWithKey` call.
- Added pre-migration automatic encrypted backup (`FunZuno_PreMigration_Backup_<date>.json`) before rotating legacy vaults, and added a "Change Owner Password" action in Settings (`data-action="change-password"`).
- Added `counts` (`dates`, `receipts`, `sessions`, `sequence`) metadata to `ENC_BACKUP_V2` in `backupVaultJson` and verified count integrity in `decodeBackupPayload`.

### Automated tests executed

- `npm run check`: **PASS**.
- Real hardware validation: **Passed automated test suite; real hardware validation pending.**

## v0.2.3 — Quarantine read-only protection, capacity meter, and monthly archiving (F5, F19, R9, R10) — 2026-11-04

### Changed files and functions

- Added `quarantineRawStorage`, `vaultReadOnly` protection, and future-schema detection (`schemaVersion > STORAGE_SCHEMA_VERSION`) in `FunZuno_POS.html` so unreadable or newer vaults enter read-only mode without overwriting existing storage.
- Added `#storageUsageMeter`, `updateStorageUsageUI` (80% warning threshold), `loadArchivedMonths`, `archivePastMonths`, and `getCombinedVault` so past months can be archived into `funzuno_archive_v1_<YYYY-MM>` keys while remaining visible in reports and backups.
- Added test assertions in `tests/pos-static.test.mjs`.

### Automated tests executed

- `npm run check`: **PASS**.
- Real hardware validation: **Passed automated test suite; real hardware validation pending.**

## v0.2.2 — Synchronous duplicate print lock and key-repeat guard (R2, F12) — 2026-11-04

### Changed files and functions

- Added `setPrintLockUI(locked)` in `FunZuno_POS.html` and locked `printInProgress = true` synchronously at the start of `triggerPrint` before `await persistStateBundle()`, updating `#printReceiptBtnLabel` and `#printStartBtnLabel` to `"Printing..."` and disabling print buttons while active.
- Ignored `event.repeat` in the `keydown` listener and prevented `Enter` from triggering print when a `BUTTON`, `A`, or `DIALOG` element has focus.
- Added regression test coverage in `tests/pos-static.test.mjs`.

### Automated tests executed

- `npm run check`: **PASS**.
- Real hardware validation: **Passed automated test suite; real hardware validation pending.**

## v0.2.1 — Restore preview, merge/replace choice, and lint rules (R1, F6, F7) — 2026-11-04

### Changed files and functions

- Added `#restoreModal` in `FunZuno_POS.html` along with `restoreVaultJson` preview preparation and `applyConfirmedRestore(mode)` supporting both Record-Level Merge (`merge`) and Full Replace (`replace`) after automatic encrypted backup.
- Removed 5 unreferenced legacy helper declarations in `FunZuno_POS.html` (`obfuscateJson`, `readStoredJson`, `saveVaultToStorage`, `saveSequenceNumber`, `saveLiveSessions`).
- Added unreferenced-function and `input[type="file"]` change-handler enforcement in `tools/lint.mjs`.
- Added unit tests for restore merge/collision semantics and restore preview modal hooks in `tests/pos-static.test.mjs`.

### Automated tests executed

- `npm run check`: **PASS**.
- Real hardware validation: **Passed automated test suite; real hardware validation pending.**

## v0.2.1-wip — Inherited uncommitted audit baseline — 2026-11-04

### Changed files and functions

- Audited inherited uncommitted changes in `FunZuno_POS.html`, `Start_FunZuno_POS.bat`, `CLAUDE.md`, `README.md`, `package.json`, `package-lock.json`, and `tests/pos-static.test.mjs`.
- Removed the hardcoded credential literal from `tests/pos-static.test.mjs` and replaced it with a structural check against `VAULT_KDF_MATERIAL` assignment.

### Automated tests executed

- `npm run check`: **PASS**.
- Real hardware validation: **Passed automated test suite; real hardware validation pending.**

## v0.2.0 — Engineering foundation — 2026-11-04

### Changed files and functions

- Replaced the legacy project note with the repository engineering contract in `CLAUDE.md`.
- Added `ROADMAP.md`, `VERSION.txt`, `README.md`, `.gitignore`, `.editorconfig`, and `.gitattributes`.
- Added Node-only development scripts in `package.json`, `tools/serve.mjs`, `tools/lint.mjs`, and `tools/build-release.mjs`.
- Added automated checks under `tests/` and GitHub Actions at `.github/workflows/ci.yml`.
- Updated report download names in `FunZuno_POS.html` to distinguish sales/customer CSV, Excel, A4 HTML, and encrypted vault backup artifacts.
- Added deterministic release generation for `ALL_CODE_BUNDLE.txt` and `FunZuno_POS_Offline_Release.zip`.

### Automated tests executed

- `npm run check`: **PASS — lint passed with 171 IDs, 36 static data-actions, and 61 literal DOM references; 7/7 Node tests passed, 0 failed**.
- `npm run build:release`: **PASS — deterministic `ALL_CODE_BUNDLE.txt` and `FunZuno_POS_Offline_Release.zip` generated**.
- Real hardware validation: **not run**.

### Known gaps and untested areas

- TVS RP 3200 Lite physical print alignment and paper-feed behavior remain pending on the business Windows PC.
- Windows Edge `--kiosk-printing`, native dialogs, actual PhonePe/GPay/Paytm scan behavior, and Web Audio output remain pending on physical hardware.
- GitHub publication remains pending until a GitHub repository name/owner and visibility are confirmed and GitHub CLI or an authenticated remote is available.

## v0.1.0 — Offline POS runtime completion — 2026-11-03

### Changed files and functions

- Completed the single-file runtime in `FunZuno_POS.html`.
- Added delegated counter/report/settings events, AES-GCM vault persistence, live sessions, extension slips, exports, and standalone configuration seeding.
- Corrected QR format/version placement and validated generated matrices with `jsqr`.
- Updated `ALL_CODE_BUNDLE.txt` and the initial application ZIP; removed the obsolete v1 backup after verification.

### Automated tests executed

- Node syntax check: **PASS**.
- Static DOM/data-action hook audit: **PASS**.
- QR raster/decode checks: **PASS**, including the requested UPI payload and v1–v10 boundary vectors.
- Browser-like smoke checks for print/reset, extension-slip restoration, XSS text rendering, and standalone config seeding: **PASS**.

### Known gaps and untested areas

- Physical TVS RP 3200 Lite output and business Windows PC validation were not available during implementation.

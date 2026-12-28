# Cafe POS Handoff

## Scope
Standalone offline, non-GST Indian Cafe Point of Sale built in `cafe-pos/` from `restaurant-pos-&-kitchen-display-template.zip`. Main FunZuno POS files in the repo root remain untouched.

## Key Features & Files
- **Direct-to-Register UI:** Opens straight to Register in Counter / Takeaway mode with an owner-ready sidebar (`Register`, `Orders`, `Kitchen`, `Tables` under Service; `Menu`, `Reports`, `Shifts`, `Settings` under Manage) wrapped in a top-level `ErrorBoundary` — `src/App.tsx`, `src/components/Navigation.tsx`, `src/components/ErrorBoundary.tsx`.
- **Non-GST INR Setup:** Currency set to INR (`₹`), tax defaults to 0% and is hidden when zero — `src/lib/totals.ts`, `src/components/OrderTotals.tsx`.
- **Clean Defaults & Zuno Café Menu:** 73-item Zuno Café menu across 15 categories with bundled dish photos (`public/dishes/`), Shake/Ice Cream serving-style modifiers, `Zuno Café` branding (`ZUNO-` receipt prefix), and no fake demo history — `src/demoData.ts`.
- **Payments:** Cash (with `₹50`/`₹100`/`₹200`/`₹500`/`₹1,000` quick tender + change), UPI, Card, and Split with no shift-open blocker — `src/components/PaymentDialog.tsx`.
- **Offline HTML & Print Styles:** External Google Fonts removed; 80mm/72mm monochrome `@media print` rules — `index.html`, `src/index.css`.

## TVS RP 3200 Lite Silent Printing (Tauri v2)
- **Rust ESC/POS Backend:** `src-tauri/src/printer.rs` and `src-tauri/src/escpos.rs`
  - Win32 Print Spooler raw `ESC/POS` (`StartDocPrinterW` / `WritePrinter` with paper-out/offline preflight) on Windows.
  - CUPS `lp -o raw` on macOS/Linux.
  - 48-column / 72mm layout, ASCII `Rs.` sanitization for TVS printer ROMs, and `GS V 66 0` auto-cut.
- **Frontend Bridge & UI:** `src/lib/printer.ts`, printer selector / **Test Print (80mm)** / **Auto-print receipt after payment** toggle in `src/components/SettingsView.tsx`, and 1-click print in `src/components/ReceiptModal.tsx` and `src/components/PaymentDialog.tsx`.
- **Windows Browser Fallback:** Optional Edge kiosk fallback launcher in `Start_Cafe_POS.bat`.

## Dec 16 Fixes & Dec 19 Migration Notes
- **Blank-screen fix (Dec 16):** Resolved macOS blank screen caused by iCloud evicting `node_modules` (`dataless` placeholders) and unbounded scanning of `src-tauri/target/`:
  - Added `cafe-pos/.gitignore`.
  - Scoped Tailwind CSS v4 in `src/index.css` to `src/` and `index.html`.
  - Configured Vite `optimizeDeps.entries` (`['index.html']`) and `server.watch.ignored` (`**/src-tauri/**`).
  - Locked dev server to `http://127.0.0.1:3000` (`strictPort: true`) across `vite.config.ts`, `package.json`, and `src-tauri/tauri.conf.json`.
  - Fixed render-time `setState` in `src/App.tsx` / `src/storage.ts` and aligned `cafe_pos_` storage prefixes.
- **Migration out of iCloud (Dec 19):** Moved to `/Users/harshitghotiya/projects/Fun_Zuno/cafe-pos`, reinstalled `node_modules` cleanly via `npm ci`, and ran `cargo clean` on `cafe-pos/src-tauri` (so the first `tauri:dev` / `tauri:build` will recompile Rust dependencies once).

## Signed GitHub Updates & Remote Menu/Photo Sync (Dec 26)
- **Tauri v2 Signed Updater (`src-tauri/src/updater.rs`, `src-tauri/src/lib.rs`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`):**
  - Added manual-only `app_check_update`, `app_install_update`, and `app_runtime_info` Rust commands with Ed25519 signature verification (`pubkey` matching `TAURI_SIGNING_PRIVATE_KEY` in `FunZuno_Cashier`), pointing to isolated endpoint `https://github.com/Harshit-Ghotiya/FunZuno_Cashier/releases/download/cafe-pos-latest/latest.json`.
  - Automatically saves a JSON safety backup of all `cafe_pos_*` `localStorage` keys to `app_data_dir()/pre-update-backups/` (retaining last 5 snapshots) before installing any update.
- **Updates UI (`src/lib/updater.ts`, `src/hooks/useAppUpdater.ts`, `src/components/UpdatesModal.tsx`, `src/components/Navigation.tsx`, `src/components/SettingsView.tsx`):**
  - Added top-bar **Updates** button, native `<dialog>` **Cafe POS Updates** modal with live progress bar and release notes, and **App, Menu & Photo Updates** card in Settings (including manual **Re-sync Bundled Menu**).
- **Automatic Menu & Dish Photo Sync (`src/lib/catalogSync.ts`, `src/demoData.ts`, `src/storage.ts`, `src/components/DishImage.tsx`):**
  - Added deterministic catalog fingerprinting (`computeCatalogFingerprint`) and `mergeBundledCatalog()` so whenever an app update ships updated menu items, categories, modifiers, or bundled photos in `public/dishes/`, Cafe POS syncs them on restart while preserving orders, history, shifts, tables, customers, printer config, receipt sequence, tracked inventory counts, and locally created custom items.
  - Auto-switches Register tiles to **Photo tiles** the first time bundled dish photos ship; fixed `DishImage.tsx` by removing the hardcoded `-400.jpg` `srcSet` assumption so `.jpg`/`.png`/`.webp` photos render cleanly without 404 fallback errors; derived `PHOTO_LIBRARY` automatically from bundled items.
- **Isolated Windows CI Workflow (`.github/workflows/build-cafe-pos-windows.yml`, `scripts/bump-version.mjs`, root `.gitignore`):**
  - Triggers on `cafe-v*` tags (never collides with main FunZuno POS `v*` tags), publishes versioned `cafe-v<VERSION>` and rolling `cafe-pos-latest` (`latest.json`) releases with `--latest=false` so main FunZuno POS `releases/latest` is untouched, and whitelisted `cafe-pos/src-tauri/icons/*.png` and `cafe-pos/public/dishes/**/*.png` in root `.gitignore`.

- **Zuno Café 73-Item Menu & Dish Photos (`2026.12.26-zuno-cafe-v1`):**
  - Replaced starter items in `src/demoData.ts` with all 73 Zuno Café items across 15 categories (`Cold Coffee`, `Mojito`, `Chocolate Shake`, `Shake`, `Ice Cream`, `Hot Chocolate Ice Cream`, `Sundaes`, `Burger`, `Pasta`, `Maggie`, `Fries`, `Wrap`, `Sandwich`, `Kid's Special`, `Pizza Special`), two-column Shake (`+₹30`) and Ice Cream (`+₹40` / `+₹50`) serving-style modifiers, `Zuno Café` settings (`ZUNO-` prefix, `Shakes, Coffee & More` receipt header), and 73 bundled JPEG dish photos under `public/dishes/`.
  - Updated `DEFAULT_STATION_BY_CATEGORY` in `src/types.ts` for all 15 categories and added automated on-disk JPEG verification in `scripts/verify-catalog-sync.mjs`.

## v0.2.0 Architecture & Hardening Upgrade (Dec 28)
- **Durable Atomic PC Disk Storage (`src-tauri/src/store.rs`, `src-tauri/src/lib.rs`, `src/lib/desktopStore.ts`, `src/main.tsx`, `src/storage.ts`):**
  - Eliminated WebView2's 5 MB `localStorage` quota by persisting every `cafe_pos_*` key atomically to `app_data_dir()/store/<key>.dat` (`Mutex` lock, strict `^cafe_pos_[a-z0-9_]+$` key validation, Windows reserved device name & path traversal rejection, startup orphan `.tmp` cleanup, and `write -> sync_all -> rename_with_retry` with Windows Defender AV backoff).
  - Seamless zero-loss `v0.1.1 -> v0.2.0` migration copies existing `localStorage` `cafe_pos_*` keys to disk on first launch.
  - Added automatic 14-day rolling daily backups (`app_data_dir()/backups/zuno-cafe-daily-YYYY-MM-DD.json`), desktop-safe exports into `Downloads/Zuno_Cafe_Exports/` (`store_save_export` with collision auto-numbering & UTF-8 BOM `\uFEFF` for Excel `₹` rendering), and Settings **Download Full Backup (.json)** / **Restore Backup (.json)** with schema validation and confirmation modal.
  - Hardened `updater.rs` pre-update backups to write atomically into `app_data_dir()/pre-update-backups/` with disk-store snapshotting.
- **TVS Thermal Printer Hardening & Kitchen Token (KOT) Slip (`src-tauri/src/printer.rs`, `src-tauri/src/escpos.rs`, `src/lib/printer.ts`):**
  - Bounded Win32 `pwstr_to_string` to 4096 UTF-16 code units, enforced checked `PRINTER_INFO_2W` buffer bounds & alignment checks, prioritized TVS RP 3200 Lite thermal printers above Windows virtual document printers (Microsoft Print to PDF / XPS / OneNote / Fax) with clear operator guidance.
  - Added fast (~0.5s) text-only 48-col ESC/POS Kitchen Order Token (`printer_print_kot` / `build_kot_escpos` / `printKitchenTicket`) with double-size `KITCHEN TOKEN` + order number, bold items, modifiers, notes, and `GS V 66 0` cut, wired to `Print KOT` buttons in `PaymentDialog`, `ReceiptModal`, `OrdersView`, and `SettingsView` (`Auto-print kitchen token (KOT) after payment` + `Test KOT`).
- **Rapid Counter Checkout, Reports, Shifts & Bundle Optimization (`App.tsx`, `RegisterView.tsx`, `PaymentDialog.tsx`, `ReportsView.tsx`, `ShiftsView.tsx`, `vite.config.ts`, `Start_Cafe_POS.bat`):**
  - Removed dead US-bistro `landing/` & `reservations/` folders and `landingStats.ts`; added top-level `ErrorBoundary.tsx`.
  - Defaulted blank tickets to `Counter / Takeaway` (`defaultOrderType: 'takeaway'`) without locking tables or burning receipt numbers on empty reloads; full payment on takeaway orders auto-sends unsent lines to KDS, stores `lastCompletedOrder` for 1-click **`Reprint Last`**, and immediately prepares the next fresh ticket (`ZUNO-2`) while keeping `Payment Complete` / `ReceiptModal` open. Bumping all KDS lines on a paid takeaway order auto-closes it so `Orders` badge stays clean (with 30-min recall support).
  - Added `/` (focus search) and `F9` / `Ctrl+Enter` (open payment) counter shortcuts.
  - Exposed **Reports** (defaulting to **Today's Sales** with separate Cash / UPI / Card totals, top items, 24-hour bucketing, and zero GST/tax) and **Shifts** (live Cash + UPI/Card shift totals persisted on close & exported in Shifts CSV) in the sidebar.
  - Split `vendor-react`, `vendor-motion`, `vendor-icons`, and lazy `ReportsView` in `vite.config.ts` (0 Vite `> 500 kB` chunk warnings; max chunk `434 kB`), hardened `Start_Cafe_POS.bat`, and expanded automated checks to 10 JS tests + 17 Rust tests (`0` clippy warnings).

## Commands
```bash
# Run desktop app on macOS (offline Cargo)
cd /Users/harshitghotiya/projects/Fun_Zuno/cafe-pos && CARGO_NET_OFFLINE=true npm run tauri:dev

# Build native desktop installer (.exe / .msi on Windows, .app on macOS)
cd /Users/harshitghotiya/projects/Fun_Zuno/cafe-pos && npm run tauri:build

# TypeScript lint, catalog unit tests, production bundle & Rust tests
cd /Users/harshitghotiya/projects/Fun_Zuno/cafe-pos && npm run lint && npm test && npm run build
cd /Users/harshitghotiya/projects/Fun_Zuno/cafe-pos && CARGO_NET_OFFLINE=true npm run test:rust

# Bump Cafe POS version across package.json, package-lock.json, tauri.conf.json, and Cargo.toml
cd /Users/harshitghotiya/projects/Fun_Zuno/cafe-pos && npm run version:bump -- 0.2.0
```

## v0.2.1 Compact Receipt & Zuno Star Cafe Rebrand (Dec 28)
- **Zuno Star Cafe Option 1 Thermal Logo & Branding:** Replaced the FunZuno trampoline-park header raster and Hops Bunny footer banner with the compact 1-bit monochrome **Zuno Star Cafe** Classic Star Cup logo (`368x116` dots @ 203 DPI) across `src-tauri/src/receipt_rasters.rs`, `src/lib/receiptAssets.ts`, `ReceiptModal.tsx`, and `printer.ts`. Rebranded all Cafe POS UI/defaults from `Zuno Café` to `Zuno Star Cafe` with automatic legacy settings migration in `storage.ts` (`normalizeSettings`) so upgraded PCs pick up the new name, cleared placeholder address, and compact footer without losing data.
- **Shortened Compact 80mm Receipt (~58% Less Paper):** Tuned ESC/POS layout (`src-tauri/src/escpos.rs`) with `ESC 3 27` compact line spacing, 2-line merged Order/Date + Service/Cashier metadata, omitted redundant `Subtotal` when zero discounts/charges apply, single-line `Tendered` + `Change`, dropped tall Code 39 barcode and Hops Bunny footer banner, and trimmed bottom feed to `ESC d 3` + `GS V 66 0` auto-cut.

## Pending
- Real hardware receipt + KOT print test on the physical **TVS RP 3200 Lite** printer on Windows.
- Verify the signed Windows `cafe-v0.2.0` `.exe` installer upgrade path over `v0.1.1` on the counter PC.

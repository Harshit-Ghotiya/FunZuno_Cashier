# Zuno Star Cafe POS

Offline, non-GST Indian Café Point of Sale (`₹` INR) with atomic Windows disk storage, rapid counter/takeaway checkout, silent 80mm thermal receipt & Kitchen Token (KOT) printing for **TVS RP 3200 Lite** (and POS-80 ESC/POS compatible printers), live Cash/UPI/Card sales reports & Z-Report, and signed manual-only remote updates via GitHub Releases.

## Desktop App (Recommended for Windows 10/11 Counter PCs)

```bash
npm install
npm run tauri:dev      # Run locally in desktop mode
npm run tauri:build    # Build native installer (.exe / .msi on Windows, .app on macOS)
```

1. Open **Settings** in Zuno Star Cafe POS.
2. Under **TVS Thermal Printer (80mm ESC/POS)**, select your **TVS RP 3200 Lite** printer (or leave as System Default).
3. Click **Test Print (80mm)** to verify alignment and auto-cutter.
4. Optionally enable **Auto-print receipt after payment** and/or **Auto-print kitchen token (KOT) after payment**.

## Durable PC Disk Storage & Backups

- **Atomic Disk Store:** In Desktop mode, all `cafe_pos_*` data is persisted atomically (`write -> sync_all -> rename`) under `app_data_dir()/store/` with automatic 1-time seamless migration from WebView2 `localStorage`.
- **14-Day Rolling Backups:** Automatically saves a daily JSON snapshot on startup under `app_data_dir()/backups/zuno-cafe-daily-YYYY-MM-DD.json` (retaining the 14 most recent days).
- **Manual Full JSON Backup & Excel CSV Exports:** From **Settings → Data**, export a full `.json` backup or UTF-8 BOM (Excel `₹`-ready) `.csv` exports directly to `Downloads/Zuno_Cafe_Exports/`, or restore a `.json` backup live.

## Updating Menu Items & Dish Photos Remotely

Day-to-day billing stays 100% offline with zero startup network traffic. Whenever you want to push updated menu items, prices, or dish photos to the Windows counter PC:

1. Drop dish photos (`.jpg`, `.png`, `.webp`) into `cafe-pos/public/dishes/` (e.g., `vanilla-shake.jpg`).
2. Edit `cafe-pos/src/demoData.ts` (`initialCategories`, `initialModifierGroups`, `initialMenuItems`) and pass the filename as the 8th argument of `cafeItem(...)`.
3. Bump the Cafe POS version across `package.json`, `package-lock.json`, `src-tauri/tauri.conf.json`, and `src-tauri/Cargo.toml`:
   ```bash
   cd cafe-pos
   npm run version:bump -- 0.2.0
   ```
4. Commit and push an annotated `cafe-v*` tag (kept isolated from main FunZuno POS `v*` releases):
   ```bash
   git add cafe-pos
   git commit -m "chore(cafe-pos): release Zuno Café POS v0.2.0"
   git tag -a cafe-v0.2.0 -m "Zuno Café POS v0.2.0"
   git push origin main cafe-v0.2.0
   ```
5. GitHub Actions (`.github/workflows/build-cafe-pos-windows.yml`) builds the Ed25519-signed Windows installer and updates the dedicated `cafe-pos-latest/latest.json` manifest (without touching main FunZuno POS's `releases/latest`).
6. On the counter PC, connect to Wi-Fi/internet, click **Updates** in the top bar (or open **Settings → App, Menu & Photo Updates**), click **Check for Updates**, then **Download & Install Update**.
7. Before installing, Zuno Star Cafe POS saves a safety JSON backup to `app_data_dir()/pre-update-backups/`. After restart, the new menu items and photos sync automatically while preserving all past orders, shifts, tables, customers, printer settings, receipt numbering, and any custom items created locally on the counter PC.

## Web / Kiosk Fallback (Developer PCs with Node.js)

```bash
npm install
npm run build
```

On Windows developer PCs with Node.js + Microsoft Edge installed, set your TVS printer as default (80mm roll, margins `None`, scale `100%`) and run `Start_Cafe_POS.bat`. On counter PCs without Node.js, launch the installed **Cafe POS** desktop app from the Start Menu or Desktop shortcut.

# Cafe POS

Offline, non-GST Cafe Point of Sale with silent 80mm thermal receipt printing for **TVS RP 3200 Lite** (and POS-80 ESC/POS compatible printers) and signed manual-only remote updates via GitHub Releases.

## Desktop App (Recommended for TVS Silent ESC/POS Printing)

```bash
npm install
npm run tauri:dev      # Run locally in desktop mode
npm run tauri:build    # Build native installer (.exe / .msi on Windows, .app on macOS)
```

1. Open **Settings** in Cafe POS.
2. Under **TVS Thermal Printer (80mm ESC/POS)**, select your **TVS RP 3200 Lite** printer (or leave as System Default).
3. Click **Test Print (80mm)** to verify alignment and auto-cutter.
4. Optionally enable **Auto-print receipt after payment**.

## Updating Menu Items & Dish Photos Remotely

Day-to-day billing stays 100% offline with zero startup network traffic. Whenever you want to push updated menu items, prices, or dish photos to the Windows counter PC:

1. Drop dish photos (`.jpg`, `.png`, `.webp`) into `cafe-pos/public/dishes/` (e.g., `masala-chai.jpg`).
2. Edit `cafe-pos/src/demoData.ts` (`initialCategories`, `initialModifierGroups`, `initialMenuItems`) and pass the filename as the 8th argument of `cafeItem(...)` (e.g., `'masala-chai.jpg'` or `'/dishes/masala-chai.jpg'`).
3. Bump the Cafe POS version across `package.json`, `src-tauri/tauri.conf.json`, and `src-tauri/Cargo.toml`:
   ```bash
   cd cafe-pos
   npm run version:bump -- 0.1.1
   ```
4. Commit and push an annotated `cafe-v*` tag (kept isolated from main FunZuno POS `v*` releases):
   ```bash
   git add -A
   git commit -m "chore(cafe-pos): update menu items and dish photos (v0.1.1)"
   git tag -a cafe-v0.1.1 -m "Added updated cafe menu items and dish photos"
   git push origin main cafe-v0.1.1
   ```
5. GitHub Actions (`.github/workflows/build-cafe-pos-windows.yml`) builds the Ed25519-signed Windows installer and updates the dedicated `cafe-pos-latest/latest.json` manifest (without touching main FunZuno POS's `releases/latest`).
6. On the counter PC, connect to Wi-Fi/internet, click **Updates** in the top bar (or open **Settings → App, Menu & Photo Updates**), click **Check for Updates**, then **Download & Install Update**.
7. Before installing, Cafe POS saves a safety JSON backup to `app_data_dir()/pre-update-backups/`. After restart, the new menu items and photos sync automatically while preserving all past orders, shifts, tables, customers, printer settings, receipt numbering, and any custom items created locally on the counter PC.

## Web / Kiosk Fallback

```bash
npm install
npm run build
```

On Windows, set your TVS printer as default (80mm roll, margins `None`, scale `100%`) and run `Start_Cafe_POS.bat`.

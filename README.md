# FunZuno POS

Offline Trampoline Park & Soft Play point-of-sale application for the TVS RP 3200 Lite 80mm thermal printer.

## Use the production app

### Option A: Native Desktop App (Recommended — Windows 10/11 Counter PCs & macOS)

- **Windows 10/11 Installation:** Download the latest Windows `.exe` (NSIS) or `.msi` installer from GitHub Actions / Releases and run it. No browser kiosk flags or internet connection are required after install.
- **Migrating Data from Browser `FunZuno_POS.html` (60-Second Transfer):**
  1. In your existing browser FunZuno POS, open **Reports & Tracker -> Backup Vault (.json)** and save your `ENC_BACKUP_V2` `.json` file.
  2. Launch the **FunZuno POS Desktop** app for the first time. On the setup screen, click **Import Backup (.json)**, choose your backup file, enter your **existing Owner Password**, and set a **Cashier Password**.
  3. All sales history, monthly archives, persistent customer database (`funzuno_customers_v1`), prices, UPI QR settings, and receipt sequence `#FZ-XXXX` transfer atomically into `%APPDATA%\com.funzuno.pos\vault\` (or `~/Library/Application Support/com.funzuno.pos/vault/` on macOS).
- **TVS RP 3200 Lite Silent Thermal Printing (`v0.4.1`):** Open **Park & QR Setup** (Owner password), scroll to **Silent Thermal Printer (Desktop)**, select **TVS RP 3200 Lite** (or System Default), choose **Universal Bitmap (GS v 0)** QR mode, and click **Test Print**. Receipts print silently over raw ESC/POS (80mm / 72mm) including the 1-bit monochrome **FunZuno Header Logo** (customizable in Settings), **`Powered by Kuchaman Indoor Gaming Zone`** below the tagline, itemized totals (or multi-rate all-inclusive GST breakdown when GST mode is ON), UPI QR, **Hops Bunny Mascot + Thank You box**, Code 39 barcode, and auto-cut with commit-before-print safety. You can also click **Save Only (`F8`)** to record a sale and start the 62-minute timer without printing paper (with 1-click **Reprint Last** available later).
- **Dual-Book GST vs. Non-GST Accounting, Daily Rule 46 Serials, Auto-Purge & Weekly GST Backups (`v0.4.1`):** At the top of **Reports & Tracker**, toggle between **Non-GST Account** (`#FZ-001` — today-only retention with no backup button; prior-day Non-GST receipts are automatically deleted on date change while keeping customer mobile numbers safely banked inside the separate persistent Customer DB `funzuno_customers_v1`) and **GST Invoices** (daily date-embedded Rule 46 `#FZG-DDMMYY-001` serials that reset each business day, automatically rewind when the latest GST invoice is deleted, use flat all-inclusive multi-rate GST with editable category HSN/SAC codes — e.g. SAC `999691`/`999694` @ `18%`, Fresh Grip Socks HSN `6115` @ `5%` — securely preserved with **automatic weekly encrypted GST backups** saved to `app_data_dir()/vault/weekly-backups/` + optional Export Folder mirror, plus unencrypted **Zero-PII 2-sheet CA GST `.xlsx`** exports with **GST Invoices** and **Monthly Bank Deposit Summary**).
- **Automatic Monthly CA GST Email (Rust TLS SMTP — Desktop Only):** In **Park & QR Setup -> Auto Monthly CA GST Email**, enter your Sender Gmail address, a 16-character Google **App Password** (spaces accepted; stored AES-256-GCM encrypted in the local vault), send day of month (default `1`), and recipient emails (pre-filled `ktsgst.kct@gmail.com, harshitghotiya3422@gmail.com`). Emails omit local-hostname `Message-ID` headers, set `Reply-To`, and normalize display names for clean Inbox delivery. Offline-tolerant catch-up automatically emails the previous month's Zero-PII CA GST `.xlsx` once internet is available (skipping months with 0 GST invoices), with **Send Test Email** and **Send Monthly GST Report Now** buttons.
- **Controlled Exports & Backups Folder:** In **Park & QR Setup -> Controlled Exports & Backups Folder**, choose a dedicated Owner folder (e.g., `D:\FunZuno_Exports` or a USB backup drive) so `.xlsx` reports and `.json` backups never land in shared counter `Downloads/`.
- **Signed Manual-Only In-App Updates (GitHub Releases):** Day-to-day billing remains 100% offline with zero startup network traffic. Click the visible **Updates** button on the top bar (or inside **Park & QR Setup**) whenever connected to the internet and click **Check for Updates** to download, Ed25519 signature-verify, create an automatic pre-update safety snapshot in `app_data_dir()/vault/pre-update-backups/`, and install newer releases in-place while preserving `%APPDATA%\com.funzuno.pos\vault\` and printer configuration.
- **Local macOS Development:** Run `npm ci`, then `npm run tauri:dev` (or `npm run tauri:build`).

### Option B: Browser Standalone Fallback (`FunZuno_POS.html`)

- **Windows:** extract the release ZIP completely, set the TVS printer as the Windows default printer, then double-click `Start_FunZuno_POS.bat`.
- **Windows Printer Driver Setup (`TVS RP 3200 Lite` / `POS-80`):** in Windows *Printers & Scanners -> Printing Preferences*, set **Paper Size** to `80mm Roll` (`80 x 297mm`, 72mm printable width), **Margins** to `None (0mm)`, **Scale** to `100%`, **Headers and Footers** `Off`, and **Auto-Cutter** to `Cut After Print`. Because Chromium uses the Windows driver's default paper size during silent `--kiosk-printing`, configuring the driver roll size is required.
- **macOS/Linux:** open `FunZuno_POS.html` in a modern browser. The application does not require a server or internet connection.
- **First launch (Dual-Password Envelope Security):** Create a private **Owner Password** (min 8 chars — required for Reports, Park Settings, AES-256 Excel exports, single-receipt deletion, and password rotation) and a separate **Cashier Password** (min 6 chars — unlocks the daily billing counter only). Existing `v0.2.0` vaults upgrade smoothly with an automatic pre-migration encrypted backup.
- **Admission Tickets & Timer-Free Arcade Games:** Add **Trampoline Park (₹500)** and **Soft Play (₹400)** tickets (which auto-start 62-minute timers on print), or bill the 4 compact **Games & Arcade** options (**Car Racing ₹149**, **Massage Chair 15m ₹149**, **Air Hockey 300s ₹149**, **Hammer Game ₹99**) without starting timers. All prices are editable in Owner Settings.
- **Returning Customer Loyalty (`1–7d` `15%`, `8–30d` `10%`):** Customer mobile numbers persist in a separate encrypted customer database (`funzuno_customers_v1`) even if sales receipts are deleted. Entering a returning customer's 10-digit phone auto-fills their name, pops up their loyalty status, and **auto-applies** eligible discounts (Day 0 = 0%, 1–7d = 15%, 8–30d = 10%, 31+d = 0%) to Trampoline & Soft Play admissions only, rounded to ₹1 — with a 1-click **Void Discount (Unverified)** button if the customer cannot verify possession of the phone (and **Re-Apply** if verified). Thresholds are editable in Owner Settings.
- **Counter Payment Modes (4 options):**
  - **Cash:** opens the cash received / change-to-return calculator (`Exact`, `+100`, `+200`, `+500`, `+1k`) and prints a Cash receipt without QR.
  - **UPI on Desk:** for customers scanning the physical counter UPI standee / soundbox speaker machine. Prints a `UPI RECEIPT` without printing a QR on the thermal roll; UTR / Ref No. is optional.
  - **Print UPI QR:** automatically prints the dynamic amount-embedded UPI QR code (or uploaded business QR image) on the 80mm thermal receipt; UTR / Ref No. is optional.
  - **Split Cash+UPI:** synchronized two-way Cash ↔ UPI split inputs, quick `50%` split preset, optional Cash Tendered / Change Return calculator for the cash note, and separate Cash Paid / UPI Paid tracking in reports and `.xlsx` exports.
- **Single active HTML (`file://` storage):** Chromium shares `file://` `localStorage` across local HTML files in the same browser profile. Keep exactly one active `FunZuno_POS.html` on the cashier PC and rename any older copies to `.html.bak`. Keep Windows automatic time synchronization enabled so business-day keys and session timers remain accurate.
- **Development preview:** run `npm ci`, then `npm run dev` and open `http://localhost:4173/FunZuno_POS.html`.

The production app is self-contained. Browser storage is local to the computer/browser profile and contains encrypted sales history, sessions, settings, and receipt sequence. Replacing the HTML at the same path in the same browser profile preserves history. Do not copy real backups or customer exports into the repository.

## Operator Runbook & Threat Model

- **Password-Protected Excel (`.xlsx`) Exports:** Reports and End-of-Day exports produce a 4-sheet **`.xlsx`** workbook (**Summary**, **Day-by-Day**, **Receipts**, **Customers**) encrypted offline using native **AES-256-CBC** (MS-OFFCRYPTO Agile Encryption in OLE2 CFB v3), locked with the **Owner Password** by default or an optional separate **Export Password** configured in Park & QR Settings. Plaintext CSV/HTML/PDF exports are disabled for privacy.
- **Single-Receipt Deletion & Counter Audit Trail:** Owners can delete individual receipts inside Reports (optionally stopping & removing linked active timers and updating monthly archives) while preserving `funzuno_customers_v1`. Manual discounts (`< 100%`) require a counter reason tag, Tracker summarizes all Manual / Return / Void / Reprint events in `#trackerAuditStrip`, and Owners can optionally require the Owner Password for manual discounts and Void & Reissue in Settings.
- **Daily Encrypted Backup:** At shift close, open **Reports & Tracker -> Backup Vault (.json)** to download `FunZuno_Encrypted_Vault_Backup_<date>.json` (`ENC_BACKUP_V2`, AES-256-GCM encrypted with sales, sessions, config, sequence, and persistent customers) to an external USB drive or owner cloud folder.
- **Legacy Backup Recall (`v0.1.0` / `v0.2.0`):** Any plaintext JSON backups created before `ENC_BACKUP_V2` contain unencrypted customer and sales data. Import them once via **Restore**, verify the new encrypted backup, and permanently delete the old plaintext files.
- **Password Rotation & Recovery:** Use **Settings -> Change Owner Password** or **Change Cashier Password** to rotate either role independently (envelope crypto keeps existing encrypted sales, archives, and customers intact without re-encrypting everything). Because there is no password backdoor, keep the Owner Password in a physical safe or password manager.
- **Quarantine & Read-Only Recovery (`funzuno_quarantine_v1_*`):** If browser storage is corrupted by an abrupt power cut or disk error, or if a vault was written by a newer schema version, FunZuno POS automatically copies the raw value to `funzuno_quarantine_v1_<key>_<timestamp>` and enters **Read-Only Mode** so damaged ciphertext is never overwritten. Export a report/backup and restore from the latest clean `ENC_BACKUP_V2` backup.
- **Capacity & Monthly Archiving:** When `localStorage` reaches 80% of the 4.5 MB safety budget, a warning banner appears. Click **Archive Past Months** in Reports after exporting a backup.
- **Threat Model Summary:** Protects data at rest in `localStorage` and exported backup files against casual counter inspection and unauthorized file copies. Because the cashier operates inside an unlocked browser session during shift hours, lock the Windows screen (`Win+L`) when leaving the counter unattended.

## Physical Hardware Validation Plan (Owner Checklist)

1. **Windows Kiosk Launch:** Extract `FunZuno_POS_Offline_Release.zip` to a path containing spaces (e.g., `C:\Users\Cashier\Desktop\Fun Zuno POS\`), double-click `Start_FunZuno_POS.bat`, and verify Edge opens in `--kiosk-printing` mode even if another Edge window was already open.
2. **TVS RP 3200 Lite Thermal Receipt:** Set paper size to `80mm Roll` (`72mm` printable width), margins `None`, scale `100%`. Print receipts across **Cash**, **UPI on Desk**, **Print UPI QR**, **Split Cash+UPI**, and a **Games-only** bill (confirming no timer starts for games, the return-visit promo line renders at the bottom, zero horizontal clipping occurs, and auto-cutter feeds cleanly).
3. **Printed QR & Barcode Scan:** On the **Print UPI QR** (and **Split Cash+UPI** with QR) receipt, scan the printed QR code using **PhonePe**, **Google Pay**, **Paytm**, and a native phone camera across `₹1`, `₹500`, and `₹1,250.50` bills, and verify the payee UPI ID and exact amount pre-populate. Verify a 1D scanner reads the Code 39 receipt barcode (`*FZ-1001*`).
4. **Session Timer, Single-Receipt Delete & `.xlsx` Protection:** Start a 62-minute session, test a `+15m` extension slip, verify Cashier password cannot open Reports/Settings, test deleting a single receipt + linked timer in Tracker, export the `.xlsx` report, and verify Microsoft Excel prompts for the Owner/Export password before opening all 4 worksheets.
5. **Power-Cut / Reload Recovery:** Reload (`F5`) mid-session, unlock with the owner password, and verify active session timers, receipt sequence, and today's sales are preserved.

## Quality gates

```sh
npm ci
npm run check
npm run test:rust
npm run tauri:prepare-dist
npm run build:release
```

The release command creates the descriptive `FunZuno_POS_Offline_Release.zip` distribution archive and refreshes `ALL_CODE_BUNDLE.txt`.

## Documentation

- `CLAUDE.md` — architecture, invariants, commands, and testing contract
- `HANDOFF.md` — reverse-chronological engineering log
- `ROADMAP.md` — milestones and backlog
- `VERSION.txt` — current semantic release version

Passed automated test suite; real hardware validation pending.

# FunZuno POS

Offline Trampoline Park & Soft Play point-of-sale application for the TVS RP 3200 Lite 80mm thermal printer.

## Use the production app

- **Windows:** extract the release ZIP completely, set the TVS printer as the Windows default printer, then double-click `Start_FunZuno_POS.bat`.
- **Windows Printer Driver Setup (`TVS RP 3200 Lite` / `POS-80`):** in Windows *Printers & Scanners -> Printing Preferences*, set **Paper Size** to `80mm Roll` (`80 x 297mm`, 72mm printable width), **Margins** to `None (0mm)`, **Scale** to `100%`, **Headers and Footers** `Off`, and **Auto-Cutter** to `Cut After Print`. Because Chromium uses the Windows driver's default paper size during silent `--kiosk-printing`, configuring the driver roll size is required.
- **macOS/Linux:** open `FunZuno_POS.html` in a modern browser. The application does not require a server or internet connection.
- **First launch (Dual-Password Envelope Security):** Create a private **Owner Password** (min 8 chars — required for Reports, Park Settings, AES-256 Excel exports, single-receipt deletion, and password rotation) and a separate **Cashier Password** (min 6 chars — unlocks the daily billing counter only). Existing `v0.2.0` vaults upgrade smoothly with an automatic pre-migration encrypted backup.
- **Admission Tickets & Timer-Free Arcade Games:** Add **Trampoline Park (₹500)** and **Soft Play (₹400)** tickets (which auto-start 62-minute timers on print), or bill the 4 compact **Games & Arcade** options (**Car Racing ₹149**, **Massage Chair 15m ₹149**, **Air Hockey 300s ₹149**, **Hammer Game ₹99**) without starting timers. All prices are editable in Owner Settings.
- **Returning Customer Loyalty (`1–7d` `15%`, `8–30d` `10%`):** Customer mobile numbers persist in a separate encrypted customer database (`funzuno_customers_v1`) even if sales receipts are deleted. Entering a returning customer's 10-digit phone auto-fills their name and offers eligible discounts (Day 0 = 0%, 1–7d = 15%, 8–30d = 10%, 31+d = 0%) applied to Trampoline & Soft Play admissions only, rounded to ₹1. Thresholds are editable in Owner Settings.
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
npm run build:release
```

The release command creates the descriptive `FunZuno_POS_Offline_Release.zip` distribution archive and refreshes `ALL_CODE_BUNDLE.txt`.

## Documentation

- `CLAUDE.md` — architecture, invariants, commands, and testing contract
- `HANDOFF.md` — reverse-chronological engineering log
- `ROADMAP.md` — milestones and backlog
- `VERSION.txt` — current semantic release version

Passed automated test suite; real hardware validation pending.

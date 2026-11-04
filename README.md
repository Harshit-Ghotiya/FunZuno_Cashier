# FunZuno POS

Offline Trampoline Park & Soft Play point-of-sale application for the TVS RP 3200 Lite 80mm thermal printer.

## Use the production app

- **Windows:** extract the release ZIP completely, set the TVS printer as the Windows default printer, then double-click `Start_FunZuno_POS.bat`.
- **Windows Printer Driver Setup (`TVS RP 3200 Lite` / `POS-80`):** in Windows *Printers & Scanners -> Printing Preferences*, set **Paper Size** to `80mm Roll` (`80 x 297mm`, 72mm printable width), **Margins** to `None (0mm)`, **Scale** to `100%`, **Headers and Footers** `Off`, and **Auto-Cutter** to `Cut After Print`. Because Chromium uses the Windows driver's default paper size during silent `--kiosk-printing`, configuring the driver roll size is required.
- **macOS/Linux:** open `FunZuno_POS.html` in a modern browser. The application does not require a server or internet connection.
- **First launch:** create an owner password (minimum 8 characters). Keep it private; it is required to unlock reports, encrypted backups, and future launches.
- **Counter Payment Modes (3 options):**
  - **Cash:** opens the cash received / change-to-return calculator (`Exact`, `+100`, `+200`, `+500`, `+2000`) and prints a Cash receipt without QR.
  - **UPI on Desk:** for customers scanning the physical counter UPI standee / soundbox speaker machine. Prints a `UPI RECEIPT` without printing a QR on the thermal roll; UTR / Ref No. is optional.
  - **Print UPI QR:** automatically prints the dynamic amount-embedded UPI QR code (or uploaded business QR image) on the 80mm thermal receipt; UTR / Ref No. is optional.
- **Single active HTML (`file://` storage):** Chromium shares `file://` `localStorage` across local HTML files in the same browser profile. Keep exactly one active `FunZuno_POS.html` on the cashier PC and rename any older copies to `.html.bak`. Keep Windows automatic time synchronization enabled so business-day keys and session timers remain accurate.
- **Development preview:** run `npm ci`, then `npm run dev` and open `http://localhost:4173/FunZuno_POS.html`.

The production app is self-contained. Browser storage is local to the computer/browser profile and contains encrypted sales history, sessions, settings, and receipt sequence. Replacing the HTML at the same path in the same browser profile preserves history. Do not copy real backups or customer exports into the repository.

## Operator Runbook & Threat Model

- **Daily Encrypted Backup:** At shift close, open **Owner Reports -> Backup JSON** to download `FunZuno_Encrypted_Backup_<date>.json` (`ENC_BACKUP_V2`, AES-256-GCM encrypted with inner/outer integrity counts) to an external USB drive or owner cloud folder.
- **Legacy Backup Recall (`v0.1.0` / `v0.2.0`):** Any plaintext JSON backups created before `ENC_BACKUP_V2` contain unencrypted customer and sales data. Import them once via **Restore JSON**, verify the new encrypted backup, and permanently delete the old plaintext files.
- **Password Rotation & Recovery:** Use **Settings -> Change Owner Password** to re-encrypt the active vault, sessions, config, sequence, and monthly archives under a new password (an automatic pre-rotation backup is downloaded first). Because encryption uses PBKDF2-SHA256 (50,000 iterations) + AES-256-GCM with no backdoor, a forgotten password cannot be bypassed; keep the owner password in a physical safe or password manager.
- **Quarantine & Read-Only Recovery (`funzuno_quarantine_v1_*`):** If browser storage is corrupted by an abrupt power cut or disk error, or if a vault was written by a newer schema version, FunZuno POS automatically copies the raw value to `funzuno_quarantine_v1_<key>_<timestamp>` and enters **Read-Only Mode** so damaged ciphertext is never overwritten. Export a report/backup and restore from the latest clean `ENC_BACKUP_V2` backup.
- **Capacity & Monthly Archiving:** When `localStorage` reaches 80% of the 4.5 MB safety budget, a warning banner appears. Click **Archive Past Months** in Reports after exporting a backup.
- **Threat Model Summary:** Protects data at rest in `localStorage` and exported backup files against casual counter inspection and unauthorized file copies. Because the cashier operates inside an unlocked browser session during shift hours, lock the Windows screen (`Win+L`) when leaving the counter unattended.

## Physical Hardware Validation Plan (Owner Checklist)

1. **Windows Kiosk Launch:** Extract `FunZuno_POS_Offline_Release.zip` to a path containing spaces (e.g., `C:\Users\Cashier\Desktop\Fun Zuno POS\`), double-click `Start_FunZuno_POS.bat`, and verify Edge opens in `--kiosk-printing` mode even if another Edge window was already open.
2. **TVS RP 3200 Lite Thermal Receipt:** Set paper size to `80mm Roll` (`72mm` printable width), margins `None`, scale `100%`. Print one receipt in each mode (**Cash**, **UPI on Desk**, **Print UPI QR**) and verify zero horizontal clipping, crisp text, and clean auto-cutter feed.
3. **Printed QR & Barcode Scan:** On the **Print UPI QR** receipt, scan the printed QR code using **PhonePe**, **Google Pay**, **Paytm**, and a native phone camera across `₹1`, `₹500`, and `₹1,250.50` bills, and verify the payee UPI ID and exact amount pre-populate. Verify a 1D scanner reads the Code 39 receipt barcode (`*FZ-1001*`).
4. **Session Timer & Extension Slip:** Start a 62-minute session, trigger a `+15m` and `+30m` extension under **Cash** and **UPI on Desk**, verify the extension slip prints with `#FZ-1001-EXT` / `#FZ-1001-EXT-2` and matches the Reports ledger.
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

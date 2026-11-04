# FunZuno POS

Offline Trampoline Park & Soft Play point-of-sale application for the TVS RP 3200 Lite 80mm thermal printer.

## Use the production app

- **Windows:** extract the release ZIP completely, set the TVS printer as the Windows default printer, then double-click `Start_FunZuno_POS.bat`.
- **Windows Printer Driver Setup (`TVS RP 3200 Lite` / `POS-80`):** in Windows *Printers & Scanners -> Printing Preferences*, set **Paper Size** to `80mm Roll` (`80 x 297mm`, 72mm printable width), **Margins** to `None (0mm)`, **Scale** to `100%`, **Headers and Footers** `Off`, and **Auto-Cutter** to `Cut After Print`. Because Chromium uses the Windows driver's default paper size during silent `--kiosk-printing`, configuring the driver roll size is required.
- **macOS/Linux:** open `FunZuno_POS.html` in a modern browser. The application does not require a server or internet connection.
- **First launch:** create an owner password. Keep it private; it is required to unlock reports, encrypted backups, and future launches.
- **Single active HTML (`file://` storage):** Chromium shares `file://` `localStorage` across local HTML files in the same browser profile. Keep exactly one active `FunZuno_POS.html` on the cashier PC and rename any older copies to `.html.bak`. Keep Windows automatic time synchronization enabled so business-day keys and session timers remain accurate.
- **Development preview:** run `npm ci`, then `npm run dev` and open `http://localhost:4173/FunZuno_POS.html`.

The production app is self-contained. Browser storage is local to the computer/browser profile and contains encrypted sales history, sessions, settings, and receipt sequence. Replacing the HTML at the same path in the same browser profile preserves history. Do not copy real backups or customer exports into the repository.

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

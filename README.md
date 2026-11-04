# FunZuno POS

Offline Trampoline Park & Soft Play point-of-sale application for the TVS RP 3200 Lite 80mm thermal printer.

## Use the production app

- **Windows:** extract the release ZIP completely, set the TVS printer as the Windows default printer, then double-click `Start_FunZuno_POS.bat`.
- **macOS/Linux:** open `FunZuno_POS.html` in a modern browser. The application does not require a server or internet connection.
- **First launch:** create an owner password. Keep it private; it is required to unlock reports, encrypted backups, and future launches.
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

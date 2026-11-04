# FunZuno POS Handoff Log

Newest entries are always added above older entries.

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

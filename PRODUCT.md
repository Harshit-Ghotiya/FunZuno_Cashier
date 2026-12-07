# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
- **Counter Cashier / Operator**: Front-desk staff working in a fast-paced, high-decibel trampoline park and soft-play reception environment. Needs rapid admission & arcade billing, fast change calculation, four-mode payment selection (`Cash`, `UPI on Desk`, `Print UPI QR`, `Split Cash+UPI`), returning-customer lookup & tier discount application, live session tracking with loud audio chimes, and instant thermal receipt/extension printing. Starts up using a separate **Cashier Password** without access to Owner reports, settings, exports, or receipt deletion.
- **Park Owner / Back-Office Manager**: Responsible for business operations, pricing configuration, override auditing, reconciliation, and data privacy. Holds the private **Owner Password** to unlock Reports & Tracker, Park & QR Setup, single-receipt deletion, counter override audits, AES-256 password-protected `.xlsx` exports, and `ENC_BACKUP_V2` encrypted backups without cloud or server dependency.

## Product Purpose
FunZuno POS is an offline, zero-backend Point of Sale and live play session tracking application engineered for trampoline parks, soft play arenas, and family entertainment centers. It exists to provide uninterrupted, highly resilient ticket sales, automated 62-minute session monitoring with audible expiry alerts, and instant 80mm thermal receipt printing—completely operable without internet connectivity, external database servers, or subscription cloud platforms.

## Positioning
An offline, zero-dependency, single-file (`FunZuno_POS.html`) architecture with client-side military-grade encryption (PBKDF2-SHA256 + AES-256-GCM) and native TVS RP 3200 Lite 80mm thermal roll printing. Unlike cloud POS systems that fail when local internet drops or third-party servers lag, FunZuno POS runs directly from `file://` in standard Chromium/Edge kiosk mode, preserving full functionality, data sovereignty, and hardware reliability at zero recurring infrastructure cost.

## Operating Context
- **Physical Environment**: High-traffic entertainment counter with ambient music and noise; operator frequently interacts with customers while operating touch/mouse interfaces.
- **Hardware Setup**: Windows PC running Microsoft Edge in `--kiosk-printing` mode connected via USB to a TVS RP 3200 Lite (or POS-80 compatible) 80mm thermal receipt printer (72mm printable width, auto-cutter enabled). Secondary setup on macOS/Linux desktop via standard modern browsers.
- **Payment Ritual**: High-frequency transactions across physical **Cash** (`Exact`, `+100`, `+200`, `+500`, `+1k`), **UPI on Desk**, **Print UPI QR** (amount-embedded ISO/IEC 18004 QR), and **Split Cash+UPI** (two-way Cash ↔ UPI split with optional cash change calculation).
- **Session Tracking & Arcade**: Children and families entering Trampoline & Soft Play zones on 62-minute timed slots (with `+15m` / `+30m` extension slips `#FZ-XXXX-EXT`), alongside 4 timer-free **Games & Arcade** cards (`Car Racing`, `Massage Chair 15m`, `Air Hockey 300s`, `Hammer Game`).
- **Returning Customer Loyalty**: Separate encrypted customer history (`funzuno_customers_v1`) surviving receipt/period deletion, recognizing returning mobile numbers and applying configurable return discounts (default 1–7 days `15%`, 8–30 days `10%`) to Trampoline & Soft Play admissions rounded to `₹1`.

## Capabilities and Constraints
- **Zero-Backend Single-File Invariant**: Entire production application resides in `FunZuno_POS.html`. No remote CDNs, web fonts, external style sheets, third-party icons, or npm runtime dependencies are permitted.
- **Storage Compatibility**: Strict persistence of encrypted `localStorage` keys (schema v3): `funzuno_auth_envelope_v1`, `funzuno_encrypted_vault_v1`, `funzuno_live_sessions_v1`, `funzuno_customers_v1`, `funzuno_park_config_v2`, `funzuno_receipt_seq_v1`, `funzuno_auth_verifier_v1`, `funzuno_pending_commit_v1`, `funzuno_archive_v1_<YYYY-MM>`, and quarantine snapshots `funzuno_quarantine_v1_<key>_<ts>`. Native exports produce AES-256 password-protected `.xlsx` workbooks via MS-OFFCRYPTO §2.3.4 in OLE2 CFB v3.
- **Thermal Print Formatting**: Strict print stylesheet `@page { size: 80mm auto; margin: 0mm; }` with 72mm printable width, 100% scale, zero margins, high-contrast monochrome rendering, suppression of screen UI elements, and Code 39 barcode generation.
- **Workflow Default**: Code-first direct implementation in production HTML/CSS.

## Brand Commitments
- **Name**: FunZuno POS / FunZuno Trampoline Park.
- **Identity & Tone**: Energetic, fun, and kid-friendly entertainment brand coupled with rigorous, utilitarian, and high-trust financial/cashier ergonomics.
- **Default Pricing Rules**: Standard hourly rates ₹500/₹400 (extensions ₹100/₹200) and default Games & Arcade prices ₹149/₹149/₹149/₹99 with configurable override settings via Owner portal.

## Evidence on Hand
- `FunZuno_POS.html`: Full production single-file implementation with Web Crypto encryption, session countdown engine, and offline QR generator.
- `Start_FunZuno_POS.bat`: Tested Windows Chromium/Edge kiosk printing launch script.
- `CLAUDE.md`, `README.md`, `HANDOFF.md`, `ROADMAP.md`: Detailed engineering invariants, hardware validation checklist, and changelog.
- Automated tests in `tests/` verifying storage formats, receipt generation, and offline encryption contracts.

## Product Principles
1. **Zero-Failure Offline First**: If the internet goes down, power cuts occur, or cloud APIs crash, ticket sales and session timers must continue without missing a beat.
2. **Sub-Second Counter Velocity**: Every counter interaction—from ticket selection to cash calculation and thermal printing—must complete in minimal taps/clicks with clear visual feedback.
3. **Hardware Truth Over Web Habit**: Thermal receipt layout and kiosk printing constraints dictate the print output; receipts must never clip, smudge, or wrap unpredictably on an 80mm roll.
4. **Zero-Trust Local Privacy**: Customer details, sales logs, and financial summaries are encrypted at rest with owner-held keys and never transmitted externally.

## Accessibility & Inclusion
- High contrast and legible typography readable from a standing operator position at arm's length under varying counter lighting conditions.
- Loud, unmistakable audio cues and high-visibility status color shifts for session expiry amidst noisy trampoline park background sound.

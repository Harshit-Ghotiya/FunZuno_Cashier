---
name: FunZuno POS
description: Offline Trampoline Park & Soft Play point-of-sale design system
colors:
  primary: "#1d7f36"
  primary-hi: "#28cd41"
  primary-text: "#1a7a33"
  secondary: "#0066dc"
  secondary-hi: "#0051b3"
  secondary-text: "#005ecb"
  accent: "#ff9500"
  accent-dark: "#ff9f0a"
  warning: "#ff9500"
  warning-text: "#b35c00"
  alarm: "#d70015"
  alarm-hi: "#ff453a"
  alarm-text: "#c90014"
  neutral-bg: "#f2f2f7"
  neutral-bg-dark: "#1c1c1e"
  neutral-surface: "#ffffff"
  neutral-surface-dark: "#252527"
  neutral-subtle: "#e9e9ef"
  neutral-subtle-dark: "#2c2c2e"
  neutral-text: "#1c1c1e"
  neutral-text-dark: "#f5f5f7"
  neutral-muted: "#5a5a60"
  neutral-muted-dark: "#a1a1a6"
  neutral-border: "rgba(0, 0, 0, 0.085)"
  neutral-track: "#d1d1d6"
  emerald-subtle: "#ecfdf5"
  slate-dark: "#475569"
  slate-text: "#334155"
  charcoal-text: "#1c1c1e"
  ink-text: "#1e293b"
typography:
  display:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Inter, system-ui, Roboto, sans-serif"
    fontSize: "1.9rem"
    fontWeight: 900
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  display-2:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Inter, system-ui, Roboto, sans-serif"
    fontSize: "2rem"
    fontWeight: 900
    lineHeight: 1.1
  hero-number:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Inter, system-ui, Roboto, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 900
    lineHeight: 1.1
  kpi-value:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Inter, system-ui, Roboto, sans-serif"
    fontSize: "1.45rem"
    fontWeight: 900
    lineHeight: 1.1
  stepper:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Inter, system-ui, Roboto, sans-serif"
    fontSize: "1.3rem"
    fontWeight: 900
    lineHeight: 1.1
  dialog-title:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Inter, system-ui, Roboto, sans-serif"
    fontSize: "1.6rem"
    fontWeight: 800
    lineHeight: 1.2
  dialog-header:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Inter, system-ui, Roboto, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 800
    lineHeight: 1.2
  headline-xl:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Inter, system-ui, Roboto, sans-serif"
    fontSize: "22px"
    fontWeight: 900
    lineHeight: 1.1
  headline-lg:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Inter, system-ui, Roboto, sans-serif"
    fontSize: "18px"
    fontWeight: 800
    lineHeight: 1.2
  headline:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Inter, system-ui, Roboto, sans-serif"
    fontSize: "16px"
    fontWeight: 800
    lineHeight: 1.2
    letterSpacing: "-0.01em"
  title-lg:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Inter, system-ui, Roboto, sans-serif"
    fontSize: "15px"
    fontWeight: 800
    lineHeight: 1.2
  title:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Inter, system-ui, Roboto, sans-serif"
    fontSize: "12px"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "0.05em"
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Inter, system-ui, Roboto, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.4
  label:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Inter, system-ui, Roboto, sans-serif"
    fontSize: "11px"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "0.02em"
  micro-label:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Inter, system-ui, Roboto, sans-serif"
    fontSize: "10px"
    fontWeight: 700
    lineHeight: 1.2
  mono:
    fontFamily: "'Courier New', Courier, Consolas, monospace"
    fontSize: "13px"
    fontWeight: 700
    lineHeight: 1.25
rounded:
  xs: "2px"
  sm-fixed: "4px"
  micro: "0.3rem"
  sm: "0.4rem"
  subtle-sm: "0.5rem"
  subtle: "0.55rem"
  control: "0.6rem"
  base: "0.7rem"
  md: "0.75rem"
  panel: "0.8rem"
  panel-lg: "0.85rem"
  card: "1rem"
  ticket: "1.1rem"
  lg: "1.25rem"
  dialog: "1.5rem"
  pill: "999px"
spacing:
  xs: "0.25rem"
  sm: "0.5rem"
  md: "1rem"
  lg: "1.25rem"
  xl: "1.5rem"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "#ffffff"
    rounded: "{rounded.md}"
    padding: "0.45rem 0.85rem"
  button-primary-hover:
    backgroundColor: "{colors.primary-hi}"
  button-secondary:
    backgroundColor: "{colors.secondary}"
    textColor: "#ffffff"
    rounded: "{rounded.md}"
    padding: "0.45rem 0.85rem"
  button-secondary-hover:
    backgroundColor: "{colors.secondary-hi}"
  input:
    backgroundColor: "{colors.neutral-subtle}"
    textColor: "{colors.neutral-text}"
    rounded: "{rounded.md}"
    padding: "0.5rem 0.75rem"
  card:
    backgroundColor: "{colors.neutral-surface}"
    rounded: "{rounded.lg}"
    padding: "1rem"
---

# Design System: FunZuno POS

## Overview

**Creative North Star: "Apple Reminders Smart Tiles & Liquid Glass"**

FunZuno POS (`feat/apple-reminders-ui`) pairs macOS Apple Reminders clarity (`#1c1c1e` dark / `#f2f2f7` light neutrals, warm Apple Orange section headings `#ff9f0a` / `#b35c00`, Smart Tiles, and minimalist circular-ring hairline timer rows) with frosted Apple Liquid Glass toolbars and checkout capsules (`backdrop-filter: blur(28px) saturate(180%)`), anchored against an uncompromising physical 80mm thermal paper receipt (`--font-mono`, `color-scheme: only light`).

The layout prioritizes standing counter ergonomics: gradient Smart Tiles for primary admissions (`Trampoline Park` Sky Blue, `Soft Play` Coral), interactive Smart Tiles for `Arcade & Quick Games` that illuminate with per-game gradients only when `qty > 0` (`.game-card.is-active` via `syncTileActiveStates()`), macOS segmented payment pills, and unmistakable Apple Red expiry alarms. Visual clutter is eliminated while keeping thermal receipt fidelity 100% untouched.

**Key Characteristics:**
- **Smart Tiles:** Hero admissions stay brightly tiled; the 4 Arcade cards stay calm neutral when `0` and light up with gradient tiles when added.
- **Liquid Glass Chrome:** `.topbar-inner` and `.totalbar` float as frosted translucent capsules with specular hairline highlights.
- **Native Typography:** SF Pro Text / SF Pro Display (`--font-sans`, `--font-display`) on macOS falling back cleanly to Segoe UI Variable / Segoe UI on Windows counter PCs (zero external fonts).
- **Color-Coded Semantic Domains:** Apple Green commits (`#1d7f36` / `#30d158`), Apple Blue secondary/UPI controls (`#0066dc` / `#0068db`), Apple Orange headings & warnings (`#ff9500` / `#ff9f0a`), and Apple Red expiry/delete alarms (`#d70015` / `#d9261e`).
- **Dual Visual Worlds:** Frosted desktop UI paired with strictly light physical monochrome 80mm thermal paper (`--font-mono`).
- **Dark Mode Parity:** Seamless automatic and manual switching via `[data-theme="dark"]` maintaining WCAG AA 4.5:1+ contrast compliance.

## Colors

The color palette is purposefully functional, pairing energetic play accents with high-contrast neutral backgrounds.

### Primary
- **Kinetic Emerald** (`#059669`, highlight `#10b981`, text `#047857`): Primary currency, admission checkout, and positive completion states. Used on the hero total bar, main ticketing buttons, and active timer progress.

### Secondary
- **Electric Indigo** (`#4f46e5`, highlight `#6366f1`, text `#4338ca`): Digital UPI payment mode, owner report filters, and secondary administrative actions.

### Tertiary & Status
- **Warning Amber** (`#f59e0b`, text `#b45309`): Session warning threshold (10 minutes remaining), extension add-on badges, and notice banners.
- **Urgent Rose** (`#e11d48`, highlight `#f43f5e`, text `#be123c`): Expired play session alarms, audio chime triggers, void/destructive actions, and error banners.

### Neutral
- **Canvas Gray** (`#f5f5f7` light / `#09090b` dark): Primary viewport background.
- **Surface White** (`#ffffff` light / `#141417` dark): Elevated card containers, modals, and thermal receipt background.
- **Subtle Slate** (`#f1f5f9` light / `#1f1f24` dark): Inputs, steppers, table headers, and dormant segmented toggle tracks.
- **Deep Slate Text** (`#111827` light / `#f8fafc` dark): Maximum legibility body copy and numeric displays.
- **Muted Slate Text** (`#64748b` light / `#94a3b8` dark): Secondary labels, helper instructions, and table column titles.
- **Subtle Border** (`rgba(0, 0, 0, 0.09)` light / `rgba(255, 255, 255, 0.10)` dark): Crisp division without visual weight.

### Named Rules
**The Domain Accent Rule.** Colors signify operational meaning, not personal preference. Green is cash/commit, indigo is digital/UPI, amber is time warning, rose is session expiration or deletion. No accent color may be used merely for decoration.

**The Dark Mode Parity Rule.** Every UI element must maintain accessible contrast (WCAG AA 4.5:1+) in both light and dark themes using semantic CSS custom properties. Thermal receipts remain strictly light paper (`color-scheme: only light`).

## Typography

**Display & Body Font:** `-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI Variable", "Segoe UI", system-ui, sans-serif` (and `"SF Pro Display"` on headings)
**Thermal Receipt & Monospace Font:** `"Courier New", Courier, Consolas, monospace`

**Character:** Utilitarian, crisp, and high-legibility. Modern clean sans-serif for counter operations contrasted with rigid, fixed-pitch monospace for physical thermal receipt simulation.

### Hierarchy
- **Display** (Weight 900, `1.9rem` / `30px`, Line Height 1.1, Letter Spacing `-0.02em`): Hero grand total display and primary sales metrics. Always renders with `font-variant-numeric: tabular-nums`.
- **Headline** (Weight 800, `16px`, Line Height 1.2, Letter Spacing `-0.01em`): Topbar branding, modal titles, and card headers.
- **Title** (Weight 700, `12px`, Line Height 1.2, Letter Spacing `0.05em`, Uppercase): Section dividers, KPI labels, and table column headers.
- **Body** (Weight 400/500, `14px`, Line Height 1.4): Standard counter text, modal descriptions, and settings inputs.
- **Label / Stepper** (Weight 800, `11px - 13px`, Line Height 1.2): Stepper counts, ticket quantities, and status badges.
- **Thermal Print** (Weight 700/800, `13px` base / `15px` title, Line Height 1.25): Monospace receipt lines, itemized totals, and metadata.

### Named Rules
**The Hardware Truth Rule.** All typography on the receipt preview and physical print output must use monospace font families (`Courier New`), zero anti-aliased font smoothing dependencies, and strict character cell widths (72mm max printable boundary). No proportional sans-serif fonts on receipts.

## Layout

The workspace is organized into a responsive 3-column cockpit optimized for counter speed:

- **Desktop (≥1180px):** `grid-template-columns: minmax(0, 5fr) minmax(0, 4fr) minmax(0, 3fr)` (with `min-width: 0` grid guards to prevent control clipping)
  - **Left Column (5fr):** Customer lookup & return-tier banner, 2 large admission cards (`Trampoline` & `Soft Play`), `.arcade-grid` with 4 compact `.game-card` steppers (`Car Racing`, `Massage Chair`, `Air Hockey`, `Hammer Game`), custom items, manual discount + reason tags, `.chips-grid` 3-column tender presets, 4-mode `.seg` payment selector, Split Cash+UPI calculator, and hero total bar.
  - **Center Column (4fr):** Sticky thermal receipt preview (`top: var(--sticky-top)`, synced dynamically via `updateStickyTopOffset()`) centered at max-width `330px`.
  - **Right Column (3fr):** Live active session monitors (`top: var(--sticky-top)`) with wrapped `.filter-pills`.
- **Reports & Tracker Dialog:** Balanced 4×2 `.kpis` desktop grid (`kpi-hero` Revenue card), `#trackerAuditStrip` counter override summary badges, detailed receipts table with per-row Owner **Delete** action (`#deleteReceiptModal`), and AES-256 protected `.xlsx` export control.
- **Tablet (820px – 1179px):** 2-column layout (Counter 5fr, Receipt 4fr) with active sessions spanning full width below.
- **Mobile / Narrow (<820px):** Single vertical stack with immediate action priority.
- **Max Width:** Global workspace container pinned at `1440px` with fluid edge gutters.
- **Top Bar:** Sticky header (`z-index: 30`) with frosted glass backdrop blur (`backdrop-filter: blur(20px)`), fastkey indicators, and modal triggers.

## Elevation & Depth

FunZuno POS uses subtle ambient card elevation rather than aggressive drop shadows, ensuring the screen remains calm during rapid operation.

### Shadow Vocabulary
- **Card Ambient** (`box-shadow: 0 4px 20px -4px rgba(0, 0, 0, 0.06)`): Default state for surface cards, ticket containers, and session cards.
- **Hero Total Bar** (`box-shadow: 0 16px 30px -12px rgba(5, 150, 105, 0.45)`): Floating presence for the primary transaction bar.
- **Thermal Paper Drop** (`box-shadow: 0 12px 30px -6px rgba(0, 0, 0, 0.18), 0 4px 10px -4px rgba(0, 0, 0, 0.1)`): Gives the thermal receipt preview an authentic elevated paper feel.
- **Modal Dialog** (`box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.35)`): Deep elevation for centered dialogs with backdrop dimming (`rgba(0, 0, 0, 0.55)`).

### Named Rules
**The Flat-By-Default Rule.** Content surfaces rest flat against the background canvas. Elevated shadows are reserved strictly for floating actions, physical paper previews, and modal focus states.

## Shapes

- **Surface Radius:** Base radius is `1.25rem` (20px) on outer cards and dialog windows, establishing friendly, modern contours.
- **Control Radius:** Buttons, inputs, and steppers use `.75rem` (12px) to match finger tap targets.
- **Pills:** Status badges, payment mode toggles, and progress bar tracks use `999px` full pill rounding.
- **Physical Sawtooth Edge:** The bottom of the thermal receipt paper features an authentic physical paper cut-off rendered via CSS linear gradients (`linear-gradient(135deg, transparent 5px, #ffffff 5px), linear-gradient(225deg, transparent 5px, #ffffff 5px)`).

## Components

### Buttons
- **Shape:** Rounded rectangle (`border-radius: 0.75rem`), with active press compression (`transform: scale(0.96)` in 0.08s).
- **Primary (Emerald):** `#059669` background with white text, hovering to `#10b981`.
- **Secondary (Indigo):** `#4f46e5` background with white text, hovering to `#6366f1`.
- **Subtle / Ghost:** Translucent background (`var(--bg-subtle)`), 1px border (`var(--border)`), hovering to emerald border highlight.
- **Padding:** Compact `0.3rem 0.6rem` (sm), default `0.45rem 0.85rem`, large `0.8rem 1.1rem` (lg).

### Steppers
- **Container:** Rounded pill container with `#ffffff` background and subtle border.
- **Buttons:** 2.25rem × 2.25rem circular/rounded square tap targets with plus/minus icons.
- **Value:** Bold tabular-numeric counter (`font-weight: 900`, `font-size: 1.3rem`).

### Inputs & Fields
- **Style:** Subtle slate background (`#f1f5f9`), 1px border (`rgba(0,0,0,0.09)`), padding `0.5rem 0.75rem`.
- **Focus:** Sharp emerald focus halo (`outline: none; border-color: #10b981; box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.18)`).
- **Error:** Rose border shift with red halo (`box-shadow: 0 0 0 3px rgba(244, 63, 94, 0.15)`).

### Live Session Cards (`.sess`)
- **Default State:** Rounded card (`1rem` radius) with subtle background, elapsed progress bar, and countdown timer.
- **Warning State (<10 min):** Amber border highlight, warm background tint (`rgba(245, 158, 11, 0.10)`), amber progress bar.
- **Expired State (0 min):** Urgent red border (`2px solid #f43f5e`), red pulsing glow animation (`pulse-urgent`), white-on-rose timer badge.

### Thermal Receipt Preview (`.receipt-paper`)
- **Physical Paper Look:** Pure white background, `Courier New` monospace font, 72mm printable content width, centered under soft paper drop-shadow.
- **Footer:** Jagged zig-zag tear-off edge.

## Do's and Don'ts

### Do:
- **Do** maintain tabular-numeric alignment (`font-variant-numeric: tabular-nums`) on all monetary and countdown timer figures.
- **Do** preserve 72mm maximum printable width on receipts to ensure zero clipping on TVS RP 3200 Lite thermal printers.
- **Do** trigger tactile scale feedback (`scale(0.96)`) on button clicks to provide instant confirmation.
- **Do** keep receipt preview and print styling strictly light (`color-scheme: only light`).

### Don't:
- **Don't** add external web fonts, CDN icons, or network stylesheets to `FunZuno_POS.html`.
- **Don't** use low-contrast pastel tones for session warning or expiry states; alerts must be instantly visible across a busy counter.
- **Don't** invent multi-step modal wizards for quick counter sales; keep cashier actions within 1-2 clicks.
- **Don't** apply decorative border radii or colored backgrounds to the physical thermal receipt output.

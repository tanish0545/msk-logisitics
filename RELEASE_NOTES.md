# RELEASE NOTES — MSK LOGISTICS ERP

## MSK LOGISTICS ERP — VERSION 1.1.16

> **Installation Notice**: This Windows installer is unsigned. Windows may display **Unknown Publisher** or **Microsoft Defender SmartScreen ("Windows protected your PC")** prompts during download or installation. Choose **More info → Run anyway** to continue installing MSK Logistics ERP.

### Bug Fixes
- **Reliable Slow-Link Invoice Corrections & Saves**: Increased the desktop proxy timeout from `30s` to `90s` so finalized invoice number corrections and PDF regenerations return confirmation cleanly instead of timing out prematurely on slower connections.

---

## MSK LOGISTICS ERP — VERSION 1.1.15

> **Installation Notice**: This Windows installer is unsigned. Windows may display **Unknown Publisher** or **Microsoft Defender SmartScreen ("Windows protected your PC")** prompts during download or installation. Choose **More info → Run anyway** to continue installing MSK Logistics ERP.

### Features & Bug Fixes
- **Manual Invoice Number Editing (All Bill Types & Proforma)**: Authorized Administrators can now edit or correct invoice numbers for Standard Tax Invoices, H&T Bills, Proforma Bills, Empty Container Bills, Credit Notes, Forwarding Bills, and Clearance Bills directly from Invoice Details or Edit screens.
- **Automatic Numbering Kept Safe**: Automatic invoice numbering remains the default; manual corrections reconcile sequence counters upward when applicable to prevent future duplicate numbers.
- **Finalized / Printed Bill Audit & PDF History**: Correcting a finalized or printed bill requires confirmation and a reason, logs full audit history, preserves earlier PDFs as **Superseded** in Document History, generates a fresh PDF immediately, and preserves all payment and QR verification links.

---

## MSK LOGISTICS ERP — VERSION 1.1.14

> **Installation Notice**: This Windows installer is unsigned. Windows may display **Unknown Publisher** or **Microsoft Defender SmartScreen ("Windows protected your PC")** prompts during download or installation. Choose **More info → Run anyway** to continue installing MSK Logistics ERP.

### Bug Fixes & Improvements
- **Permanent Delete for Archived & Deactivated Companies**: Administrators can now permanently delete unused archived or deactivated Parties and Exporters regardless of record age, with clear dependency breakdowns, confirmation prompts, and full protection for finalized invoices, posted payments, jobs, and containers.
- **Party & Billing Details Editing Hardened**: Editing Billing Details, Contact Details, GST, or Party Details updates only that section cleanly, accepts optional blank fields without overwriting other values, and prevents unrelated legacy values from blocking saves.
- **Shortcut Sync on Update**: Every desktop update refreshes user Desktop and Start Menu shortcuts to launch the latest installed version directly.

---

## MSK LOGISTICS ERP — VERSION 1.1.13

> **Installation Notice**: This Windows installer is unsigned. Windows may display **Unknown Publisher** or **Microsoft Defender SmartScreen ("Windows protected your PC")** prompts during download or installation. Choose **More info → Run anyway** to continue installing MSK Logistics ERP.

### Bug Fixes
- **Party Edit Save Fixed Across All Fields**: Resolved the bug that prevented Party edits from saving from Parties Master and Party Details. All editable fields (name, trade/exporter name, GSTIN, vendor code, registered/billing/shipping addresses, city/state/state code/pincode, contact person, mobile, email, and notes) now save reliably, display clear errors without losing input if a request fails, and update immediately across linked modules.
- **Party-Wise Tariff Container Size & Type**: Replaced the generic unit dropdown inside Add/Edit Party-Specific Tariffs with separate **Container Size** (`20 FT`, `40 FT`) and **Type** (`HAZ`, `GEN`, `REF`, `FT`, `OT`) selectors so each party can maintain distinct rates per size/type combination while preventing duplicates. Existing `PER CONTAINER` records and all General Charge Master defaults remain intact.

---

## MSK LOGISTICS ERP — VERSION 1.1.12

> **Installation Notice**: This Windows installer is unsigned. Windows may display **Unknown Publisher** or **Microsoft Defender SmartScreen ("Windows protected your PC")** prompts during download or installation. Choose **More info → Run anyway** to continue installing MSK Logistics ERP.

### Consolidated Final Delivery Highlights
- **Connected Party & Exporter Workflows**: Link Exporters to Parties with live name/GSTIN search, inline Quick-Create Party, and automatic field population. Party selection stays optional across Exporters, Jobs, Containers, and Daily Operations so workflows are never blocked unnecessarily (statutory GST Invoices and Payments continue to require a Bill-To Party).
- **Reliable Party-Wise Charges & Tariffs**: Fixed tariff caching and update preservation so saved party-wise rates always persist across page navigation, edits, and app restarts. All original shared Charge Master defaults remain intact.
- **Exporter Search, Archive & Delete Protection**: Added search, Active/Archived/All filters, linked-party display, Archive/Restore, and safe deletion protection for exporters tied to shipments or invoices.
- **Clearer Payment Register & Live Sync**: Payments clearly display `RECEIVED` vs `NOT RECEIVED / REVERSED`, with automatic synchronization across Dashboard, Party Ledgers, Invoices, and Payment Register.
- **Accurate Email & Messaging Status**: Email and WhatsApp screens clearly distinguish live delivery from Sandbox preview mode and prevent duplicate live WhatsApp sends.
- **Faster Edge Caching & Cleaner KPI Display**: Added long-lived static caching headers for cloud assets and tightened Dashboard KPI sizing so rupee totals display cleanly.

---

## MSK LOGISTICS ERP — VERSION 1.1.11

> **Installation Notice**: This Windows installer is unsigned. Windows may display **Unknown Publisher** or **Microsoft Defender SmartScreen ("Windows protected your PC")** prompts during download or installation. Choose **More info → Run anyway** to continue installing MSK Logistics ERP.

### Performance & Low-Internet Improvements
- **Much Faster & Lighter PDFs**: Invoice PDFs are now up to 91% smaller while keeping logos, watermarks, tables, and QR codes crisp and clear — making downloads, emails, and opens dramatically faster on slow networks.
- **97.7% Smaller Images & Faster Launch**: Optimized all active branding and invoice images and removed unused legacy artwork for faster startup, lower internet usage, and a smaller desktop installer.
- **Smart Compression & Data Caching**: Added automatic gzip compression, conditional `304` checks, smart caching, duplicate-request elimination, and non-blocking fonts so screens load much faster and reuse unchanged data instead of downloading it repeatedly.
- **Live Connection Status & Offline Draft Queue**: The top bar now displays live network health (`Connected`, `Slow connection`, `Offline`, `Synchronizing...`, pending draft count). When temporarily disconnected, cached snapshots stay readable and incomplete **Draft** invoices can be saved locally and automatically synced upon reconnection without duplicates. Finalizing invoices and recording payments always require a live server connection for accounting safety.
- **Smarter Background Sync & Desktop Startup**: Added faster startup checks, automatic log rotation, and quiet background update checks delayed until after the app opens.

---

## MSK LOGISTICS ERP — VERSION 1.1.10

> **Installation Notice**: This Windows installer is unsigned. Windows may display **Unknown Publisher** or **Microsoft Defender SmartScreen ("Windows protected your PC")** prompts during download or installation. Choose **More info → Run anyway** to continue installing MSK Logistics ERP.

### Improvements
- **Clean, Standardized Charge Master**: Removed case-only duplicate service entries and standardized all shared service descriptions to UPPERCASE across Charge Master and billing forms while keeping all historical invoice descriptions and approved default rates intact.
- **Automation-First Service Selection**: Forwarding and Empty Container billing forms now pull live services directly from Charge Master with automatic default SAC, GST, and rate population while retaining full manual override support.

### Bug Fixes
- **Duplicate & Reference Protection**: Blocked duplicate case-insensitive service names on create/edit, blocked deletion of services already used on invoices, and zeroed hardcoded demo rate defaults on new Credit Note and custom charge rows.
- **Audit History**: Added full audit logging for Charge Master updates and deletions.

---

## MSK LOGISTICS ERP — VERSION 1.1.9

> **Installation Notice**: This Windows installer is unsigned. Windows may display **Unknown Publisher** or **Microsoft Defender SmartScreen ("Windows protected your PC")** prompts during download or installation. Choose **More info → Run anyway** to continue installing MSK Logistics ERP.

### New Features
- **Invoice Numbering Format Controls**: Configure Prefix, Code, Separators, Sequence Digits, Period Format (default `MSK/HT0001/Dec26`), and Reset Cadence separately for all 6 bill types plus Proforma in Company Settings, with a live Preview Date checker. Existing historical bill numbers are preserved.
- **One-Click Open PDF**: Open freshly generated A4 PDFs directly in your PDF viewer from the Invoice Register and Invoice Detail pages, guaranteed to match Download PDF.
- **Interactive Software Guide & PDF Manual**: Added a new **Software Guide** entry in the left sidebar with step-by-step workflows, validations, and an offline illustrated A4 PDF manual for all 13 modules.

### Bug Fixes
- **Unified Latest PDF Template & QR Links**: Fixed QR PDF links so scanned bills, downloaded PDFs, and externally opened PDFs all render identically using the latest template.
- **A4 Single-Page Layout Fixes**: Tightened Credit Note border padding and Empty Container / Forwarding invoice spacing so all formats fit cleanly on a single A4 page.
- **Invoice Deletion & Dashboard Accuracy**: Unissued Draft bills can now be deleted cleanly and disappear from Dashboard totals immediately, while issued/finalized bills are protected from deletion and use audited Void/Cancel with reason. Cancelled bills are excluded from active Dashboard lists and recent/upcoming activity.

### Improvements
- **Faster Charges & Rates Startup**: Eliminated redundant preset updates when standard charges are already configured.

---

## MSK LOGISTICS ERP — VERSION 1.1.8

> **Installation Notice**: This Windows installer is unsigned. Windows may display **Unknown Publisher** or **Microsoft Defender SmartScreen ("Windows protected your PC")** prompts during download or installation. Choose **More info → Run anyway** to continue installing MSK Logistics ERP.

### Improvements
- **Branded Software Updates Experience**: MSK Logistics ERP updates are available to improve your software experience, performance and reliability, with clean client-focused version history and status messaging across Settings and Update dialogs.
- **Stronger Content Filtering**: Removed any remaining internal hosting or deployment wording from client-facing release notes while preserving automatic software updates.

---

## MSK LOGISTICS ERP — VERSION 1.1.7

> **Installation Notice**: This Windows installer is unsigned. Windows may display **Unknown Publisher** or **Microsoft Defender SmartScreen ("Windows protected your PC")** prompts during download or installation. Choose **More info → Run anyway** to continue installing MSK Logistics ERP.

### Bug Fixes
- **Windows Update Path Reliability**: Fixed launching the update installer when the Windows user folder path contains spaces.
- **Cleaner Settings Update Banner**: Removed raw markup from the **Your software is up to date.** status summary so release details appear neatly inside **What's New**.

### Included from v1.1.6
- Fixed desktop software update loop (exact running install directory, relaunch target override, post-restart version confirmation, stale cache cleanup, and recovery guidance).
- Restored **Charges & Rates** layout (**Party-Wise Charges & Tariffs** + **General Charge Master — Shared Defaults** expanded with original global rates, SAC codes, units, and 18% GST) and fixed duplicate H&T preset/charge-code errors.
- Client-friendly software update statuses and backend reliability/security improvements.

---

## MSK LOGISTICS ERP — VERSION 1.1.6

> **Installation Notice**: Windows may display **Unknown Publisher** or **Microsoft Defender SmartScreen ("Windows protected your PC")** prompts during download or installation. Choose **More info → Run anyway** to continue installing MSK Logistics ERP.

### Bug Fixes
- **Fixed Software Update Loop**: Updates now always install into the exact running application folder and relaunch the newly updated executable. Added post-restart version confirmation, stale update-cache cleanup, and clear recovery guidance if an update does not finish.
- **Fixed Duplicate Charge Error**: Synchronizing standard H&T presets and creating new charges now avoid unique-code collisions safely without deleting valid records.
- **Backend Stability & Security**: Improved database connection pooling, standardized error responses across billing/operations modules, and masked integration secrets in Settings responses.

### Improvements
- **Professional Software Updates Screen**: Added clear client-facing statuses (`Checking`, `Your software is up to date`, `New update available`, `Downloading` with progress, `Download completed`, `Restart required`, `Installing`, `Update successful`, `Update failed`), removed repository/developer details from Settings and What's New, and added a server-side update metadata endpoint.
- **Restored Charges & Rates Setup**: Preserves the **Party-Wise Charges & Tariffs** layout (`0 / 0 Configured` on clean setup) with **General Charge Master — Shared Defaults** expanded and all original global service rates, descriptions, SAC codes, units, and 18% GST settings restored.

### Upgrade Guidance
- Existing **v1.1.4+** installations can update directly from **Check for Updates → Download & Install Update → Restart to Update**.
- Earlier installations (**v1.1.2 or older**) should run the Setup installer directly over the existing installation without uninstalling so all settings and records remain preserved.

---

## MSK LOGISTICS ERP — VERSION 1.1.5

> **Unsigned Windows Release Notice**: This Windows installer is **unsigned** (no Authenticode certificate). Windows may display **Unknown Publisher** and **Microsoft Defender SmartScreen ("Windows protected your PC")** warnings during download or installation. SHA-512 checksum verification remains enabled via `latest.yml`.

> **Upgrade Note**: Installations already on **v1.1.4** carry `verifyUpdateCodeSignature: false` in `resources/app-update.yml` and can update directly via **Check for Updates → Download & Install Update → Restart & Apply Update**. Installations on **v1.1.2 or earlier** should download the Setup EXE manually and install directly over the existing installation **without uninstalling first** (`%APPDATA%` and database records are preserved).

### Improvements
- **Zero-State Invoice Form Defaults**: Zeroed hardcoded rates in Empty Container Bill, Credit Note, and General Charge Master add modal, and removed automatic preselection of the first customer in Empty Container Bill creation.
- **Clean Client-Ready Database Seed (`server/prisma/seed.ts`)**: Permanently removed all fabricated demo transactions and hardcoded demo login accounts/passwords while preserving canonical MSK/ICICI defaults, GST rates (`9/9/18`), 4-clause Terms & Conditions, 3 Bill Type options, 11 canonical H&T presets (`defaultRate = 0`), and 3 WhatsApp templates.
- **Secure One-Time Operational Data Reset Script (`scripts/reset-operational-data.cjs`)**: Dry-run by default with strict guards, verified backup outside the repository, FK-safe transactional deletion, sequence reset, and active `ADMIN` lockout protection.

### Important Changes
- **Preserved Features**: All v1.1.4 features (Party-Wise Charges & Tariffs, official contact number `8425070994`, H&T two-table layout, Remarks, persistent Bill Type options, Copy Type, and `20`/`40` container sizes) remain intact.

---

## MSK LOGISTICS ERP — VERSION 1.1.4

> **Unsigned Windows Release Notice**: This Windows installer is **unsigned** (no Authenticode certificate). Windows may display **Unknown Publisher** and **Microsoft Defender SmartScreen ("Windows protected your PC")** warnings during download or installation. SHA-512 checksum verification remains enabled via `latest.yml`.

> **Upgrade Note (v1.1.2 → v1.1.4)**: Older installed versions may still enforce publisher signature verification during in-app updates. Download the `v1.1.4` Setup EXE manually and install directly over your existing installation **without uninstalling first**. All `%APPDATA%` data, Company Settings, and PostgreSQL records are preserved.

### New Features
- **Party-Wise Charges & Tariffs Redesign**: Independent expandable tariff cards per active party at the top of *Charges & Rates*, multi-row *Add Party-Specific Tariffs* modal with duplicate-description prevention, Active/Inactive status toggle, and *Load General Defaults* as unsaved draft rows.
- **Certificate-Free Unsigned Release Pipeline**: Explicit `ALLOW_UNSIGNED_WINDOWS_RELEASE=true` workflow with `scripts/verify-win-unsigned.cjs`, `scripts/after-pack-app-update.cjs` (`verifyUpdateCodeSignature: false` in `resources/app-update.yml`), ASAR parity checks, and Microsoft Defender scan.

### Invoice Improvements
- **Official Invoice Contact Number Updated (`8425070994`)**: Updated `MSK_PHONE`, Prisma default, seed, and live `CompanySettings` default record across all invoice formats, previews, PDFs, and print outputs.
- **Non-Destructive Party Tariff Auto-Fill**: Added party-override auto-fill on new Tax Invoices and protected manual edits in both Tax Invoice and H&T Bill forms.

### Improvements
- **Collapsible General Charge Master — Shared Defaults**: Moved shared fallback charges below the Party-wise section.
- **Removed `Sync 11 H&T Presets (999799)` Button**: Removed obsolete Sync button/handlers while keeping all Charge Master and H&T preset database records intact.

### Important Changes
- **Unsigned Installer Transition**: `win.verifyUpdateCodeSignature: false` and explicit `verifyUpdateCodeSignature: false` inside `resources/app-update.yml` enable future unsigned updates via `electron-updater` `6.8.11` while keeping `require-signing-env.cjs` and `verify-win-signing.cjs` strict by default.

---

## MSK LOGISTICS ERP — VERSION 1.1.3

### New Features
- **Party-Wise Charges & Tariffs Section (`Charges & Rates`)**: Redesigned the Charges & Rates screen with independent expandable tariff cards for every active party at the top, showing Party Name, GSTIN, charge count, Active/Inactive status toggle, search by party name/GSTIN, and Expand All / Collapse All.
- **Multi-Row Add Party Tariff Modal**: Added support for adding one or multiple service descriptions, HSN/SAC codes, units, rates, GST percentages, and Active/Inactive statuses in a single save flow with duplicate-description prevention within the same party.
- **Load General Defaults as Draft**: Added optional loading of General Charge Master shared defaults as editable, unsaved draft rows with explicit `Save Party Tariff` and `Discard` controls.

### Invoice Improvements
- **Official Invoice Contact Number Updated (`8425070994`)**: Updated `MSK_PHONE` constants, Prisma `CompanySettings.phone` default, seed data, and live `CompanySettings` (`default`) record to `8425070994` across all invoice formats, previews, PDFs, and print outputs without altering customer/party/exporter numbers or WhatsApp config.
- **Non-Destructive Party Tariff Auto-Fill**: Added party-override auto-fill to `TaxInvoiceForm.tsx` on new invoices and protected manual edits in both `TaxInvoiceForm.tsx` and `HtBillForm.tsx` so switching parties never overwrites user-entered line items.

### Improvements
- **Collapsible General Charge Master — Shared Defaults**: Moved the global Charge Master table below the Party-wise section inside a clearly labelled collapsible card (`GENERAL CHARGE MASTER — SHARED DEFAULTS`) to separate shared fallback rates from party-specific negotiated tariffs.
- **Removed `Sync 11 H&T Presets (999799)` Button**: Removed the obsolete Sync button and its unused frontend handlers/imports while preserving all existing H&T presets and Charge Master database records.

### Important Changes
- **Additive Database Migration**: Added and applied `20261226140000_update_official_company_phone` updating only `CompanySettings` default column and `id = 'default'` row to `8425070994` without altering historical invoice financial data.
- **Party Metadata Preservation**: Preserved `chargeMasterId`, `code`, and existing non-tariff `Party.notes` content when saving party-specific rates via `PUT /api/parties/:id/rates`.

---

## MSK LOGISTICS ERP — VERSION 1.1.2

### New Features
- **Optional Invoice Remarks Below Amount in Words**: Added an optional, multiline `Remarks` field across all 7 invoice formats (`H&T Bill`, `Proforma Bill`, `Tax Invoice`, `Empty Container Bill`, `Forwarding Bill`, `Clearance Bill`, and `Credit Note`), preserving line breaks and displaying a clean blank `REMARKS:` section on previews and A4 PDFs when empty.
- **Persistent Custom Bill Type Dropdown**: Added a database-backed `BillTypeOption` master (`Docks stuff`, `Buffer`, `On wheel`) with `+ Add Custom Bill Type` for authorized roles (`ADMIN`, `ACCOUNT_MANAGER`), case/whitespace duplicate prevention, and cloud synchronization across PCs.
- **Invoice Copy Type Selection**: Added selectable `Original for Recipient` and `Duplicate for Supplier` designations displayed prominently on Export Tax Invoice previews and A4 PDFs.
- **Custom Container Size Option (`20` / `40` / `Custom`)**: Removed the `FT` suffix from standard container size choices (`20`, `40`) and added a `Custom` option while preserving historical container sizes safely.

### Invoice Improvements
- **Updated Export Tax Invoice Header Labels**: Renamed `Type of container` → `Bill Type`, `Vessel voyage` → `Line`, and `Port of Loaded` → `Port of Loading` (keeping `Port of Discharge`) across forms, Print Preview, and A4 PDFs.
- **Compact Amount in Words Layout**: Reduced unnecessary vertical height in the `Total Invoice Amount in words` box so `REMARKS:` sits cleanly underneath without overlapping Terms & Conditions, bank details, QR code, or signatures.
- **Master Autocomplete Suggestions**: Added deduplicated suggestions for `Line`, `Port of Loading`, and `Port of Discharge` from historical invoices and data entries while allowing custom entry.

### Bug Fixes
- **Prisma `P2022` Schema Parity**: Added and deployed additive migrations (`headerBillType`, `copyType`, `remarks`, and `BillTypeOption`) to Neon PostgreSQL so Invoice Register and `/api/invoices/suggestions` load without missing-column errors.
- **Multi-Page Long Remarks Pagination**: Added dynamic height measurement and page-break handling in `pdfService.ts` for long multiline remarks.

### Performance Improvements
- **Normalized Neon Connection Pooling**: Standardized `pgbouncer=true`, compact `connection_limit`, and single-flight `reconnectDatabase()` recovery in `server/src/prisma.ts`.

### Important Changes
- **Additive Database Migrations**: Applied `20261217180000_add_invoice_header_bill_type_and_copy_type` and `20261221180000_add_invoice_remarks_and_bill_type_options` without altering or resetting any existing invoices, payments, parties, or company records.

---

## v1.1.1 (Historical)

### New Features
- **H&T & Performo Two-Table Redesign**: Replaced the legacy 12-column container table with **Container Details** (14 columns including Cargo Type, PKGS, Gross Weight, Movement Date, PO/Ref/Booking No, Empty Days, Loaded Days) and **Shipping Bill Details** (12 columns including SB No./Date, PKGS, Carting Weight, Area, Carting/Stuffing Dates, Cargo Descriptions, Storage Days, Vehicle No, Amount) across Print Preview and A4 PDF.
- **Matching H&T Form Workflow**: Updated `HtBillForm` with dynamic multi-row Container Details and Shipping Bill Details sections, `Add`/`Remove` controls, inclusive day auto-calculation, and PostgreSQL `InvoiceShippingBill` persistence.
- **Play Store-Style What's New Updater**: Added structured **What's New** cards (**New Features**, **Improvements**, **Bug Fixes**, **Important Changes**) with release date, installer size, download progress, and **Restart & Apply** in `UpdateNotificationModal` and Company Settings.

### Improvements
- **Unified Statutory Terms & Conditions**: Standardized the 4-clause **Terms & Conditions** (30-day credit + 18% p.a. MSMED Act Section 16 interest, GST, 5-day discrepancy window, customs/statutory delivery contingency) across H&T, Performo, Tax Invoice, Empty Container, Forwarding, and Clearance formats.
- **A4 Multi-Page Table Pagination**: Added dynamic row height wrapping, row-split protection, and repeated headers for H&T and Performo PDFs.
- **Connected Shipping Bill Metadata**: Added normalized shipping bill data to `/api/invoices/suggestions`, `/api/verify-bill/:token`, and QR `.pdf` endpoints, and enriched Electron updater metadata normalization.

### Bug Fixes
- **Immediate H&T Edit Hydration**: Reopening an H&T bill now hydrates saved containers, shipping bills, charges, and terms immediately without waiting behind slow dropdown fetches.
- **Forwarding Bill Terms & Conditions**: Added the missing Terms & Conditions block cleanly to Forwarding Bill preview and PDF.
- **Legacy Shipping Bill Fallback & Updater Notes**: Fixed fallback hydration on legacy empty relation arrays and HTML/Markdown parsing in updater release notes.

### Important Changes
- **Prisma Migration `20261212120000_add_ht_two_table_models`**: Adds `InvoiceShippingBill` and new columns on `InvoiceContainer`.
- **Credit Note Excluded**: Credit Notes remain intentionally excluded from general invoice Terms & Conditions and preserve Section 34 CGST compliance notes.
- **Upgrade Path**: Requires publishing patch version `v1.1.1` (`latest.yml`, `MSK-Logistics-ERP-Setup.exe`, blockmap) for existing `v1.1.0` installations to upgrade cleanly.

---

# RELEASE NOTES — MSK LOGISTICS ERP v1.0.2 (Historical)

**Release Version:** `1.0.2`  
**Build Tag:** `1.0.2+0cef4d69` (`clientBundleEntry: index-B_9aKZmT.js`)  
**Release Date:** 2026-12-07  
**Windows Installer:** `dist-electron\MSK Logistics ERP Setup.exe`  
- **Size:** `183,975,977` bytes (`175.45 MB`, x64 NSIS)  
- **SHA-256:** `BBAC1D34B2BAB53746A732D8B335D3FFB9E9CB755FC94D90DA12447B1B669548`  
- **SHA-512 (`latest.yml` for `MSK-Logistics-ERP-Setup.exe`):** `D3m9OIb+jZZByiYhCvm/qR3WEESNxKvM5OZKX0rUYiZRGE06aXmbf4e0IL+Nx+R0o/T9mGwPqHqo/DeE7atosA==`

---

## What Changed in Final v1.0.2 Delivery

### 1. Official Company Identity & Branding Synchronization
- Updated official contact phone across `client/src/constants/company.ts`, `server/src/constants/company.ts`, Neon `CompanySettings`, `BillVerificationPage.tsx`, `WhatsAppPage.tsx`, `whatsAppService.ts`, and `server/prisma/seed.ts` to **`<OFFICIAL_PHONE>`** (replacing legacy `<LEGACY_PHONE>` and old Logibill sandbox strings).
- Added **`MSK_BRANCH_OFFICE_ADDRESS`** (JNPT Township Colony Branch Office) and **`normalizeCompanyWebsite()`** so headers, PrintViews, PDFs, email templates, and Excel exports consistently display **`www.msklogisticsolution.in`**, **`info@msklogisticsolution.com`**, and **`<REGISTERED_OFFICE_ADDRESS>`**.

### 2. QR Size & Scannability Upgrade + PDF Polish
- Enlarged QR frames and source PNG resolution across all 6 QR-enabled invoice formats (`HT_BILL`, `Proforma`, `CLEARANCE_BILL`, `EMPTY_CONTAINER`, `FORWARDING`, `CREDIT_NOTE`):
  - React `StandardInvoiceHeader.tsx` (`104px × 104px` bordered crisp white box) & `InvoiceThreeSectionHeader.tsx` (`80px × 80px`).
  - Client PrintViews generating `360px` PNG data URLs (`margin: 2`, `#000000` on `#ffffff`).
  - Backend `pdfService.ts` (`100pt × 100pt` frame in `drawStandard3ColumnBillHeader`, `450px`, `margin: 2`).
- Kept **Tax Invoice** strictly free of QR code and ISO badges, and upgraded `renderCommonTaxInvoiceLayout` to dynamically size the `SHIPPING BILL` row height for multi-SB wrapping.
- Stripped internal metadata tags (`[TEMPLATE:...]`) from `Reason for Credit` in Credit Note PDF generation.

### 3. Windows NSIS Auto-Updater Silent Upgrade Fix
- Updated `electron/updater.cjs` so when `autoUpdater` invokes a downloaded `--updated` Windows installer under `oneClick: false` without a scope flag, `/currentuser` (or `/allusers` for Program Files installs) is injected automatically — eliminating silent NSIS updater timeouts during in-app **`Restart & Install Update`**.

### 4. Previously Included v1.0.2 Release Features
- Dedicated `TaxInvoiceForm.tsx` with dynamic GST (`SGST+CGST` or `IGST`) and multi-SB support.
- Unified `<COMPANY_ROOT>/<BILL_CODE><4-digit SEQ>/<MMMYY>` atomic sequence service (`HT`, `PI`, `CLR`, `TI`, `EC`, `FWD`, `CN`).
- Connected `/api/invoices/suggestions` backed by Neon DB masters and historical SBs.
- Unified `OperatorDataEntryWorkspace` across Admin & Operator Carting/Stuffing + 1-page A4 Landscape Excel export + visible Sidebar `Check for Updates v1.0.2`.

---

## Client Installation Notes
1. If an older per-machine installation (`v1.0.1`) exists under `C:\Program Files\MSK Logistics ERP`, uninstall it first via Windows **Installed Apps** using an Administrator account so outdated shortcuts are not launched.
2. Run `MSK Logistics ERP Setup.exe` (`175.45 MB`) to install cleanly per-user under `%LocalAppData%\Programs\MSK Logistics ERP` (silent CLI automation: `MSK Logistics ERP Setup.exe /currentuser /S`).

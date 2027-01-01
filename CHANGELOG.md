# MSK Logistics ERP — Changelog

> Current release: **`v1.1.16`**

---

## MSK LOGISTICS ERP — VERSION 1.1.16

### Bug Fixes
- **Electron Cloud API Proxy Timeout Raised (`30s → 90s`)**: Fixed packaged desktop app falsely displaying `"Cloud API unreachable (Upstream cloud API request timed out)"` during finalized invoice number corrections, PDF regeneration, and heavy invoice saves on slow links. Matches and buffers the renderer's `70s` timeout.

---

## MSK LOGISTICS ERP — VERSION 1.1.15

### Features & Bug Fixes
- **Manual Invoice Number Editing for All 6 Bill Types & Proforma**: Fixed `InvoiceController.update()` previously ignoring `invoiceNumber` / `customInvoiceNumber` and added an Admin-only controlled correction endpoint (`POST /api/invoices/:id/correct-number`) wired into **Invoice Details**, **Invoices & Billing Edit Modal** (`Forwarding` / `Credit Note`), **Tax Invoice Form**, **H&T / Proforma Form**, **Empty Container Form**, and **Clearance Bill Form**.
- **Automatic Numbering Preserved + Sequence Reconciliation**: Automatic generation remains the default. When an Admin enters a manual number matching the configured automatic sequence format with a higher counter, `SequenceService.synchronizeSequenceIfHigher()` advances the counter so future auto-generated numbers cannot collide.
- **Controlled Correction Workflow & Document History**: Finalized or previously printed bills require explicit Admin confirmation and a correction reason (≥ 3 characters), log `CORRECT_INVOICE_NUMBER` with previous/new values and timestamp, mark earlier PDFs as `SUPERSEDED` (preserving original files & DB rows for download), regenerate a fresh PDF synchronously, keep all payment/party/job/QR UUID relations intact, and never auto-resend emails or WhatsApp messages.
- **Duplicate, Validation & Role Guards**: Rejects blank/invalid numbers (`400`), duplicate case-insensitive numbers (`409`), concurrent collisions (`P2002 → 409`), and non-Admin attempts (`403`).

---

## MSK LOGISTICS ERP — VERSION 1.1.14

### Bug Fixes & Improvements
- **Permanent Delete for Archived & Deactivated Companies (Parties & Exporters)**: Administrators can now permanently delete any eligible unused active, archived, or deactivated Party or Exporter regardless of record age. Added granular dependency breakdowns (`Active/Finalized Invoices`, `Cancelled Invoices`, `Posted Payments`, `Reversed Payments`, `Jobs`, `Containers`, `Linked Exporters`) inside confirmation modals on **Parties Master**, **Party Details**, and **Exporters Master**. Finalized/active financial records remain strictly locked; cancelled-invoice/reversed-payment-only test records can be removed only via explicit Administrator confirmation (`DELETE`) with a full `AuditLog` JSON snapshot inside a single transaction.
- **Section-Scoped Party & Billing Details Editing**: `PartyDetailPage` now sends only fields belonging to the edited section (`party`, `contact`, `billing`, or `gst`), exposes `Registered Address`, `City`, `State`, `State Code`, and `Pincode` directly inside Billing Details, preserves empty optional fields as `null` instead of overwriting them with another field, and keeps legacy GSTIN lengths editable without breaking existing records.
- **Desktop & Start Menu Shortcut Refresh**: Updated `build/installer.nsh` so every install/update refreshes per-user Desktop and Start Menu shortcuts to point directly to the newly installed executable rather than a stale older copy.
- **Party Archive/Restore/Delete Lifecycle on Party Details**: Added Restore/Reactivate and Archive/Delete controls directly inside the Party Profile header.

---

## MSK LOGISTICS ERP — VERSION 1.1.13

### Bug Fixes
- **Fixed Party Edit Save Failure (`HTTP 500`)**: Fixed a critical bug where `PartiesPage` and `PartyDetailPage` sent computed/relation fields (`_count`, `invoices`, `partyCharges`, `outstanding`, `totalBilled`, etc.) directly to `prisma.party.update()` without an allowlist in `PartyController.update`, causing saves to fail silently (the Edit modal did not render errors). Added a strict backend allowlist, clean explicit frontend payloads, inline modal error display (keeping unsaved input for retry), GSTIN duplicate conflict guard (`409`), full editable field coverage (including City/State/State Code/Pincode/Registered & Shipping Address/Notes), and live cross-module synchronization via `msk:parties-updated`.
- **Structured Party-Wise Tariff Container Size & Type**: Added separate **Container Size** (`20 FT`, `40 FT`) and **Container / Cargo Type** (`HAZ`, `GEN`, `REF`, `FT`, `OT`) dropdowns to Party-Wise Charges & Tariffs, displayed as separate `Size` and `Type` columns. Same party can configure distinct rates per `(service, size, type)` combination; duplicate combinations are blocked on both frontend and backend (`409 Conflict`). Legacy `PER CONTAINER` records remain backward-compatible, and General Charge Master shared defaults are untouched.

---

## MSK LOGISTICS ERP — VERSION 1.1.12

### Consolidated Final Delivery Fixes
- **Party, Exporter & Cross-Module Linking**: Added optional `partyId` foreign key + archive/restore lifecycle to `Exporter` and optional `partyId` linking on `Job`, `Container`, and `DataEntryRecord` (additive PostgreSQL migration `20270101140000_party_exporter_linking_optional`). Invoices and Payments remain party-mandatory per statutory GST & accounting law.
- **Reusable Searchable Party Selector**: Added `SearchablePartySelect` across Exporters Master, Jobs & Shipments, and Containers Operations with name/GSTIN search, clear/manual entry, and inline Quick-Create Party that immediately refreshes every selector via `msk:parties-updated`.
- **Party-Wise Tariff Persistence Fix**: Fixed the bug where newly saved party-wise tariffs disappeared on navigation (added `parties:` cache invalidation + `msk:parties-updated` broadcast on all party-rate writes, forced fresh read on Charges & Rates mount, preserved `chargeMasterId`/`code`/`billFormat` and uppercase descriptions, and protected `[PARTY_RATES_START]` metadata inside `PartyController.update`). All 16 General Charge Master defaults (including all 11 original H&T defaults) are preserved intact.
- **Exporters Master Lifecycle & Search**: Added live search, Active/Archived/All filtering, Linked Party column, auto-fill from selected party, Archive/Restore actions, and guarded hard delete (blocks deletion when linked to invoices/jobs/containers/operations).
- **Payment Register Receive / Unreceive Clarity**: Added clearer `RECEIVED` / `NOT RECEIVED / REVERSED` status badges, automatic cross-module refresh on party/invoice/payment updates, and cache invalidation on payment record/update/reverse/delete.
- **Honest Email & WhatsApp Integration Status**: Added `GET /api/email/status`, defaulted outgoing `from` address to `info@msklogisticsolution.com`, replaced fake success in Email/WhatsApp Sandbox fallback with explicit warnings (`isMock` / `SANDBOX_SIMULATED`), and added 60s duplicate-send guard for live WhatsApp messages.
- **Vercel Edge Caching Headers & Dashboard KPI Polish**: Added `Cache-Control` headers for `/assets/*` (`immutable`) and `/images/*` (`max-age=604800`) in `vercel.json` and refined the Outstanding Amount KPI card font sizing so rupee figures do not truncate at `1440×900`.

---

## MSK LOGISTICS ERP — VERSION 1.1.11

### Performance & Low-Internet Improvements
- **Up to 91% Smaller A4 PDFs**: Enabled PDF stream compression across all 6 bill formats and Proforma (`HT_BILL`: `958 KB → 82.7 KB`, `TAX_INVOICE`: `375 KB → 53.4 KB`) with sharp, optimized embedded logos and watermark.
- **97.7% Smaller Image Assets**: Optimized active app/invoice images (`18.01 MB → 0.41 MB`) and removed 18 unused legacy image files, slashing desktop launch transfer size and installer footprint.
- **Gzip Compression & ETag / `304` Revalidation**: Added server-side gzip compression (up to 85% smaller Dashboard JSON) and weak ETag conditional requests (`0` body bytes on unchanged data) across Settings, Charges, Bill Types, Suggestions, Dashboard, and active document templates.
- **Smart Caching & Request Deduplication**: Added in-flight GET deduplication, TTL + last-known-good offline caching (never caching tokens/secrets), non-blocking font loading, `AbortController` cancellation for global search, and stronger static `Cache-Control` headers.
- **Low-Internet & Offline Draft Resilience**: Added a live Connection & Sync Status pill in the top header (`Connected`, `Slow connection`, `Offline`, `Synchronizing...`, `N pending sync`), a cached-snapshot banner on the Dashboard, a zero-DB `/api/system/ping` recovery probe, and a durable **DRAFT-only** offline queue with idempotent auto-sync on reconnect. Final invoice issuance, number allocation, voids, and payments strictly require a live server connection.
- **Cloud Document Template Config Endpoint**: Added versioned `/api/templates/active/:billType` with ETag/`304` and per-bill-type QR/ISO rules.
- **Desktop Startup & Log Efficiency**: Tightened DB reachability/wait timeouts, added 2 MB runtime log rotation, and delayed quiet startup update checks (`4s → 15s`) so opening the ERP feels immediate.

---

## MSK LOGISTICS ERP — VERSION 1.1.10

### Improvements
- **Standardized UPPERCASE Charge Master & Deduplication**: Merged case-only duplicate service entries (`CHG-FUM-06` → `HT-07`, `CHG-HAZ-04` → `HT-04`, `CHG-PLY-05` → `HT-05`) while strictly preserving historical invoice item descriptions, SAC codes, units, and rates. Standardized all 16 remaining Charge Master descriptions to trimmed uppercase with `no-store` live reads.
- **Automation-First Billing Forms**: Standardized service presets across Credit Note, Empty Container, Forwarding, and H&T bills to uppercase, connected Forwarding and Empty Container forms directly to the live Charge Master dropdowns (with deduplication), and removed hardcoded non-zero demo defaults (`₹5,000` Credit Note row, `₹1,000` custom charge row).

### Bug Fixes
- **Duplicate Prevention & Audit Logging**: Added case-insensitive `409 Conflict` duplicate protection on Charge Master create/update, deletion protection for referenced services, and `UPDATE` / `DELETE` audit logging.

---

## MSK LOGISTICS ERP — VERSION 1.1.9

### New Features
- **Configurable Invoice Numbering for All 6 Bill Types + Proforma**: Added a dedicated Invoice Numbering Format panel in Company Settings with live Preview Date testing for Tax Invoice (`TI`), H & T Bill (`HT`), Empty Container (`EC`), Credit Note (`CN`), Forwarding (`FWD`), Clearance (`CLR`), and Proforma (`PI`). Default format is `MSK/HT0001/Dec26` (Title-Case month abbreviation, atomic monthly sequence). Existing historical invoice numbers remain untouched.
- **Fresh External PDF Viewer (`Open PDF`)**: Added an **Open PDF** button across the Invoice Register and Invoice Detail screens so desktop users open a freshly generated PDF copy in their external PDF viewer using the exact same template and data as **Download PDF**.
- **Built-In Software Guide & Offline PDF Manual**: Added a searchable **Software Guide** module in the sidebar covering all 13 ERP sections, bundled with an illustrated A4 PDF user manual (`MSK_Logistics_ERP_User_Guide.pdf`).

### Bug Fixes
- **Consistent PDF Templates & QR Links**: Updated invoice QR verification links to point to the live document service so downloaded PDFs, external PDF copies, and scanned QR PDFs always render the exact same latest template.
- **Single-Page A4 PDF Polish**: Adjusted layout spacing so Credit Note statutory notes fit cleanly inside borders and Empty Container & Forwarding invoices stay neatly on a single A4 page.
- **Draft Delete vs Void / Cancel Lifecycle**: Allowed authorized billing roles to delete unissued `DRAFT` bills (immediately removing them from Dashboard counts), strictly blocked permanent deletion of issued/finalized bills in favor of audited Void/Cancel with mandatory reason, excluded cancelled bills from active Dashboard lists, and checked active posted payments before voiding.

### Improvements
- **Faster Charge Master Loading**: Reduced repeated startup synchronization overhead so Charges & Rates opens cleanly even on slower connections.

---

## MSK LOGISTICS ERP — VERSION 1.1.8

### Improvements
- **Branded Software Update Messaging**: Updated the Settings and Software Updates dialogs with MSK Logistics ERP branding ("MSK Logistics ERP updates are available to improve your software experience, performance and reliability.").
- **Defense-in-Depth Release Note Filtering**: Strengthened filtering in both the desktop updater and server metadata endpoint so internal hosting, repository, or deployment terms never appear in client-facing release notes while keeping automatic updates intact.

---

## MSK LOGISTICS ERP — VERSION 1.1.7

### Bug Fixes
- **Fixed Windows Installer Launch Path with Spaces**: Removed manual quotes around the installer executable path when launching updates so Windows user profile folders containing spaces update cleanly without `ENOENT` errors.
- **Clean Plain-Text Status Message in Settings**: Fixed the green "Your software is up to date." banner in Company Settings so release notes stay formatted inside **What's New** instead of showing raw HTML tags in the status summary.

---

## MSK LOGISTICS ERP — VERSION 1.1.6

### Bug Fixes
- **Fixed Desktop Software Update Loop**: Passed the exact running application directory to the Windows installer so updates always replace and relaunch the running installation rather than updating a separate install location while relaunching an older copy. Added post-restart version confirmation, stale update-cache cleanup, and semver version guards.
- **Fixed Duplicate Charge Code Error**: Switched H&T preset initialization to race-safe upsert (`POST /api/charges/sync-ht-presets`) and allocated new charge codes using `max + 1` instead of `count + 1`.
- **Backend Reliability & Security**: Tuned cloud connection pooling defaults, standardized controller database error handling (`503` on transient drops, clear messages instead of raw internals), and removed API token/secret fields from Settings API responses and audit log snapshots.

### Improvements
- **Client-Friendly Software Updates**: Removed repository URLs, internal technical strings, and developer details from Settings, Update Modal, and What's New; added explicit statuses (`Checking`, `Up to date`, `New update available`, `Downloading`, `Download completed / Restart required`, `Installing`, `Update successful`, `Update failed` with recovery guidance).
- **Charges & Rates Layout & Defaults Restored**: Keeps **Party-Wise Charges & Tariffs** (`0 / 0 Configured` on clean setup) alongside **General Charge Master — Shared Defaults** expanded by default with all original global rates, descriptions, SAC codes, units, and 18% GST settings restored.

### Important Changes
- **Installation Notice**: Windows may show **Unknown Publisher** or **Microsoft Defender SmartScreen** prompts because this installer is unsigned. Choose **More info → Run anyway** to continue.

---

## MSK LOGISTICS ERP — VERSION 1.1.5

> **Unsigned Windows Release Notice**: This Windows installer is **unsigned** (no Authenticode certificate). Windows may show **Unknown Publisher** and **Microsoft Defender SmartScreen ("Windows protected your PC")** warnings. SHA-512 integrity metadata is published in `latest.yml` and verified by `electron-updater`.

### Improvements
- **Clean Client-Ready Seed (`server/prisma/seed.ts`)**: Removed all fabricated demo parties, exporters, jobs, containers, invoices, payments, WhatsApp logs, audit logs, and hardcoded demo login accounts/passwords. Preserves canonical `CompanySettings` (phone `8425070994`, ICICI bank details, 4-clause T&C, GST `9/9/18`), 3 `BillTypeOption` entries, 11 canonical H&T `ChargeMaster` presets with `defaultRate = 0`, 3 `WhatsAppTemplate` definitions, and requires an existing active `ADMIN` (or `INITIAL_ADMIN_EMAIL` / `INITIAL_ADMIN_PASSWORD` env vars).
- **Zero-State Invoice Form Defaults**: Zeroed hardcoded initial rates in `EmptyContainerForm.tsx`, `CreditNoteForm.tsx`, and `ChargesPage.tsx` (`Add Default Charge`), and removed automatic preselection of the first party in `EmptyContainerForm.tsx`.
- **Canonical 4-Clause Terms Default**: Updated `CompanySettings.termsAndConditions` schema default to the standard 4-clause MSMED terms.

### Important Changes
- **Secure One-Time Operational Data Reset Utility (`scripts/reset-operational-data.cjs`)**: Defaults to `--dry-run`, enforces `RESET_OPERATIONAL_DATA=true` + `--confirm="RESET MSK OPERATIONAL DATA"`, creates & validates a timestamped backup outside the repo before deletion, deletes operational data in FK-safe transaction order, resets sequence counters to `0` (`nextInvoiceSeq = 1`), and zeros `ChargeMaster.defaultRate`. Never runs automatically.

---

## MSK LOGISTICS ERP — VERSION 1.1.4

> **Unsigned Windows Release Notice**: This Windows installer is **unsigned** (no Authenticode certificate). Windows may show **Unknown Publisher** and **Microsoft Defender SmartScreen** warnings. Upgrading from `v1.1.2` or earlier should be done by downloading the `v1.1.4` Setup EXE manually and installing over the existing installation **without uninstalling first** (`%APPDATA%` and database records are preserved).

### New Features
- **Certificate-Free Unsigned Windows Release Pipeline**: Added explicit `ALLOW_UNSIGNED_WINDOWS_RELEASE=true` release mode (while keeping `require-signing-env.cjs` and `verify-win-signing.cjs` strict by default), dedicated `scripts/verify-win-unsigned.cjs`, and `scripts/after-pack-app-update.cjs` ensuring `resources/app-update.yml` explicitly contains `verifyUpdateCodeSignature: false`.
- **Includes All `v1.1.3` Business Features**: Ships the redesigned *Party-Wise Charges & Tariffs* screen, multi-row *Add Party-Specific Tariffs* modal with duplicate prevention, collapsible *General Charge Master — Shared Defaults*, removal of `Sync 11 H&T Presets (999799)`, official invoice contact number `8425070994`, and non-destructive party tariff auto-fill in Tax Invoice and H&T Bill forms.

### Improvements
- **Electron Builder Unsigned Configuration**: Set `win.verifyUpdateCodeSignature: false`, removed certificate-only `signtoolOptions`, and synchronized `package.json`, `client/package.json`, `server/package.json`, and `package-lock.json` versions to `1.1.4`.
- **Verified Exact Release Asset Publishing**: Updated `.github/workflows/release.yml` to verify ASAR parity, `resources/app-update.yml`, `latest.yml` SHA-512/size, `.blockmap`, Authenticode status (`NotSigned` allowed only when `ALLOW_UNSIGNED_WINDOWS_RELEASE=true`), Microsoft Defender scan, and publish exact staged assets without rebuilding.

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
- **H&T & Performo Two-Table Invoice Architecture**: Replaced the legacy single-table container section with two separate data tables — **Container Details** (14 columns: `Sr. No.`, `Container No`, `Size`, `Type`, `Cargo Type`, `PKGS`, `Gross Weight`, `In Date`, `Stuffing Date`, `Movement Date`, `Gate Out Date`, `PO/Ref/Booking No`, `Empty Days`, `Loaded Days`) and **Shipping Bill Details** (12 columns: `Sr. No.`, `SB No.`, `SB Date`, `PKGS`, `Carting Weight`, `Area`, `Carting Date`, `Stuffing Date`, `Cargo Descriptions`, `Storage Days`, `Vehicle No`, `Amount`).
- **Matching H&T Creation & Edit Form (`HtBillForm`)**: Added dynamic multi-row **1. Container Details** (`Add Container` / `Remove Container`) and **2. Shipping Bill Details** (`Add Shipping Bill` / `Remove Shipping Bill`) sections matching the PDF columns 1:1, with auto-calculated inclusive days and manual override support.
- **Play Store-Style What's New Updater UI**: Upgraded the Electron desktop auto-updater modal and Company Settings update view with an expandable Play Store-style **What's New** panel presenting release version, release date, package size, and structured sections (`New Features`, `Improvements`, `Bug Fixes`, `Important Changes`) fetched directly from GitHub Release metadata.

### Improvements
- **Standardized Statutory Terms & Conditions (6 Eligible Formats)**: Applied the approved 4-clause Terms & Conditions (30-day credit period, 18% p.a. MSMED Act Section 16 interest, prevailing GST, 5-day discrepancy reporting, and customs/statutory delivery contingency) across H&T Bill, Performo Bill, Tax Invoice, Empty Container Bill, Forwarding Bill, and Clearance Bill forms, print previews, and generated A4 PDFs.
- **Multi-Page A4 PDF Table Layout**: Added wrapped row height measurement for long booking references and cargo descriptions, row-split protection, and repeated table headers on page breaks in `pdfService.ts`.
- **Connected Shipping Bill Suggestions & QR Verification**: Updated `/api/invoices/suggestions` and `/api/verify-bill/:token` to read normalized `InvoiceShippingBill` and `InvoiceContainer` records alongside legacy notes metadata.
- **Updater Metadata Normalization**: Enhanced `electron/updater.cjs` to normalize HTML/Markdown release notes arrays, resolve `.exe` asset sizes and GitHub release URLs, and surface release notes cleanly across update check, download, and ready-to-apply states.

### Bug Fixes
- **Instant H&T Edit-Reload Hydration**: Fixed `HtBillForm` to hydrate saved `initialInvoice` fields immediately upon opening instead of waiting behind asynchronous master fetches.
- **Forwarding Bill Terms & Conditions Parity**: Added the missing Terms & Conditions block to both `ForwardingBillPrintView` and `PDFService.generateForwardingBillPDF` without overlapping bank details or signatures.
- **Legacy Shipping Bill Array Fallback**: Fixed `pdfService.ts` fallback so empty normalized `shippingBills` arrays still inspect legacy `[SHIPPING_BILLS:...]` / `sbNumbers` metadata on historical invoices.
- **Updater Release Notes Rendering**: Prevented raw HTML/Markdown or object-array serialization issues when displaying real GitHub Release notes in the updater modal and Company Settings.

### Important Changes
- **Database Schema Extension (`20261212120000_add_ht_two_table_models`)**: Adds the `InvoiceShippingBill` child table and additional columns on `InvoiceContainer` (`srNo`, `cargoType`, `packages`, `grossWeight`, `movementDate`, `bookingRef`) while preserving `Container` Master records untouched.
- **Credit Note Exclusion Preserved**: Credit Note invoices intentionally exclude general invoice Terms & Conditions and keep Section 34 GST notes unchanged.
- **Patch Version Bump Required Before Publishing**: The current local workspace keeps `v1.1.0` as the installed baseline. Building and publishing a genuine client auto-update package requires bumping `package.json`, `client/package.json`, and `server/package.json` to `1.1.1` (higher than `1.1.0`) when release publishing is authorized.

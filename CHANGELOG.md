# MSK Logistics ERP — Changelog

> Current release: **`v1.1.2`**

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

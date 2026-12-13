# RELEASE NOTES — MSK LOGISTICS ERP

## STAGED NEXT RELEASE CHANGELOG — v1.1.1 (Awaiting Release Approval)

> Copy the structured Markdown below directly into the GitHub Release body when publishing `v1.1.1`.
> Local runtime remains pinned at baseline **`v1.1.0`** until release packaging is approved.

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

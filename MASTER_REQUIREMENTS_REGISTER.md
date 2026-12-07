# MASTER REQUIREMENTS REGISTER — MSK LOGISTIC SOLUTION ERP

**Product:** MSK LOGISTIC SOLUTION — Integrated Logistics Management & Billing ERP  
**Version Baseline:** `v1.0.2` (`buildId: 1.0.2+4bb4d5d0`, `clientBundleEntry: index-B3BSeSun.js`)  
**Audit Date:** 2026-12-07  
**Workspace:** `c:\MSK-Software\msk-logisitics`

---

## 1. Historical Reconstruction & Source Traceability

This register reflects all initial requirements, client revisions, and the **latest superseding client delivery corrections**:
1. Original & iterative requirements across all billing modules (`HT_BILL`, `PROFORMO`, `CLEARANCE_BILL`, `TAX_INVOICE`, `EMPTY_CONTAINER`, `FORWARDING`, `CREDIT_NOTE`), branding, RBAC, and desktop installer delivery.
2. Latest superseding client corrections for:
   - **Tax Invoice**: Dedicated create/edit form (`TaxInvoiceForm.tsx`), Left-Logo / Right-`TAX INVOICE` 2-part header with **zero QR / zero ISO / zero captions**, multi-line Particulars table, and dynamic GST (`CGST+SGST` or `IGST`).
   - **Common Invoice Numbering**: Shared `<COMPANY_ROOT>/<BILL_CODE><4-digit SEQ>/<MMMYY>` across all bill types (`HT`, `PI`, `CLR`, `TI`, `EC`, `FWD`, `CN`), atomic concurrency-safe allocation, no gap reuse on delete, historical numbers untouched.
   - **Connected Suggestions**: `/api/invoices/suggestions` backed solely by real `CompanySettings`, `Job`, historical `Invoice` SBs, and masters — zero fake defaults or unrelated SB auto-fill.
   - **Unified Admin & Operator Carting/Stuffing**: Admin `Carting Details` renders the identical `OperatorDataEntryWorkspace` single-page UI (`SECTION 1: CARTING DETAILS` 10 fields above `SECTION 2: STUFFING DETAILS` 9 fields) and shared DB records.
   - **Clean `npm run dev` & Desktop Sidebar Updater**: Health-gated dev runner with zero Node v24 `[DEP0190]` warnings and persistent sidebar `Check for Updates v1.0.2` button on the installed Windows desktop app.

---

## 2. Reconciled Superseding Client Rules

Where earlier and latest instructions differed, the latest client instruction governs:

| Topic | Earlier Implementation / Request | Final Governing Rule | Status & Verification |
| :--- | :--- | :--- | :--- |
| **Tax Invoice Header & QR** | Standardized 3-column header with ISO badge and QR code | **2-part header only**: Left = original MSK logo (`msk-logistics-logo-transparent.png`); Right = centered `TAX INVOICE` heading only. **Zero QR code, zero ISO badge, zero Copy Link button, zero Scan QR caption** across Form Preview, Print View, and PDF | `PASS` (verified live in `verify_final_client_corrections.mjs` on UI & PDF `371,548` B + visual screenshot & PDF inspection) |
| **Tax Invoice GST** | Earlier template/default paths risked fixed `9%` labels | Dynamic jurisdictional `SGST <rate>%` + `CGST <rate>%` or `IGST <rate>%` (never hardcoded `9%`) | `PASS` (verified `6%+6%` CGST/SGST edit recalculation `11,200 -> 13,440` & `12%` IGST PDF `371,281` B) |
| **Invoice Numbering Structure** | Mixed `MSK/HT0001/MMMYY` vs FY `MSK/<CODE>/YYYY-YY/XXXX` | Unified `<COMPANY_ROOT>/<CODE><4-digit SEQ>/<MMMYY>` (`HT`, `PI`, `CLR`, `TI`, `EC`, `FWD`, `CN`) for new invoices; historical numbers preserved read-only | `PASS` (`sequenceService.ts` verified across all 7 types + concurrent creation + non-reuse after delete) |
| **Clearance Bill Layout & QR** | Initial full-width Bill To prototype + QR captions | 50/50 side-by-side `BILL TO` / `DETAILS` section + captionless QR code box | `PASS` (`ClearanceBillPrintView.tsx`, `pdfService.ts`; note latest PDF regression check limited to `TAX_INVOICE` in current build — prior build verified all 7 PDFs) |
| **Proformo / Performo Bill** | Legacy `PERFORMO` naming | Classified under `H & T Bill` as `PROFORMO INVOICE` (`MSK/PI0001/DEC26`); legacy `PERFORMO` recognized read-only | `PASS` (`BillTypeSelectionModal.tsx`, `sequenceService.ts`) |
| **Admin vs Operator Carting/Stuffing** | Admin `CartingDetailsSection` used old 3-tab UI | Admin `CartingDetailsPage` mounts `<OperatorDataEntryWorkspace />` directly (`SECTION 1: CARTING DETAILS` + `SECTION 2: STUFFING DETAILS`, shared DB, exact labels `1. Sr No.`, `3. Customer Operations.`, `6. Pkg.`, `5. Gate Out.`) | `PASS` (verified Operator->Admin->Operator live DB sync & Admin UI screenshot in `verify_final_client_corrections.mjs`) |
| **Desktop Updater Discoverability** | Updater triggered only inside Settings / header dropdown | Persistent visible sidebar **`Check for Updates`** button (`v1.0.2`) across desktop roles + `UpdateNotificationModal` | `PASS` (verified visually in installed `MSK Logistics ERP.exe` screenshot & modal open click) |

---

## 3. Master Requirements Table

### A. Brand Identity, Header, Logos & Company Masters

| Req ID | Requirement Summary | Status | Latest Evidence (2026-12-07 Final Build) |
| :--- | :--- | :--- | :--- |
| **REQ-01** | Official `MSK LOGISTIC SOLUTION` identity (`Office No-A-428, 4th Floor, Balaji Bhawan, Plot No-42A, Sector 11, CBD Belapur, Navi Mumbai 400 614`, GSTIN `27AXWPK4562G1ZX`, PAN `AXWPK4562G`, TAN `PNES72845D`, ICICI Bank `574005000006` / `ICIC0005740`). | `PASS` | Confirmed in live DB & generated Tax Invoice PDF (`tax_invoice_approved.pdf`). |
| **REQ-02** | Original transparent MSK logo (`msk-logistics-logo-transparent.png`) with black curved highway stripes and watermark (`drawPageWatermark` / `InvoiceWatermark.tsx`). | `PASS` | Visually confirmed in `localhost_tax_invoice_print.png`, `exe_tax_invoice_and_sidebar_updater.png`, and `tax_invoice_approved.pdf`. |
| **REQ-03** | Zero hardcoded/fake SBs or static fake CHA/company defaults. | `PASS` | `GET /api/invoices/suggestions` returns real DB SBs (`5 SBs` incl. `SB-881902`); `InvoiceWizard` & `TaxInvoiceForm` keep blank new bill SB empty. |

### B. Invoice Modules, Numbering & Tax Invoice Overhaul

| Req ID | Requirement Summary | Status | Evidence |
| :--- | :--- | :--- | :--- |
| **REQ-04** | **Tax Invoice Dedicated Form (`TaxInvoiceForm.tsx`)**: Single-page Create / Edit / Preview / Save Draft / Finalize workflow connected to Customer Master, Exporter Master, Jobs, Charges Master, and Shipping Bill suggestions. | `PASS` | Verified in `verify_final_client_corrections.mjs` (`Create` preview `MSK/TI0006/DEC26`, Reopen & Edit `10000 -> 12000`, `GrandTotal 13440`). |
| **REQ-05** | **Tax Invoice Print & PDF Layout**: Left MSK Logo / Right `TAX INVOICE` only; zero QR/ISO; `TO,` + `DATE` / `INVOICE NO`; `EXPORTER NAME` + `SHIPPING BILL : <No / Date>`; 6-col Particulars table with multi-line wrapping; dynamic GST (`SGST+CGST` / `IGST`); custom Terms. | `PASS` | Verified live on localhost UI, installed EXE UI, `tax_invoice_approved.pdf` (`371,548` B), and `tax_invoice_igst12.pdf` (`371,281` B). |
| **REQ-06** | **Shared Invoice Numbering System (`sequenceService.ts`)**: `<COMPANY_ROOT>/<CODE><4-digit SEQ>/<MMMYY>` (`HT`, `PI`, `CLR`, `TI`, `EC`, `FWD`, `CN`), atomic row-locked allocation (`ON CONFLICT DO NOTHING` + `UPDATE`), no reuse of deleted draft numbers, historical numbers preserved untouched. | `PASS` | All 7 prefixes verified (`MSK/HT0003/DEC26` .. `MSK/CN0001/DEC26`), concurrent `Promise.all` burst + draft non-reuse verified (`MSK/TI0004/DEC26` deleted -> `MSK/TI0005/DEC26`), DB baseline `34` historical rows untouched. |
| **REQ-07** | **Other 6 Invoice Types (`HT_BILL`, `PROFORMO`, `CLEARANCE_BILL`, `EMPTY_CONTAINER`, `FORWARDING`, `CREDIT_NOTE`)**: Numbering & suggestion wiring updated on all forms; full PDF/print/QR verified in prior audit cycle (`phase12_supplemental_e2e.mjs` / `verify_master_delivery.mjs`). | `PASS` (Numbering live; UI/PDF prior build baseline) | Next-number endpoints verified post-final-build; print/PDF UI code paths untouched in final sequence patch. |
| **REQ-08** | **Payments & Email PDF**: Record payments & dispatch invoice PDFs. | `PARTIAL` (External Email/WhatsApp/GST `NOT TESTED`) | Email/WhatsApp/GST run in configured sandbox mode (`isWhatsappMock: true`, `isGstMock: true`, no SMTP/Resend creds). |

### C. Operations, Security, Dev Startup, Parity & Desktop Delivery

| Req ID | Requirement Summary | Status | Evidence |
| :--- | :--- | :--- | :--- |
| **REQ-09** | **Unified Admin & Operator Carting/Stuffing**: Same single-page UI, same labels (`1. Sr No.`, `3. Customer Operations.`, `6. Pkg.`, `5. Gate Out.`), shared PostgreSQL `DataEntryRecord` CRUD, role-gated delete, 1-page A4 XLSX export headers updated. | `PASS` | Verified live Operator save (`DOR-2026-0004`) -> Admin UI sees record & updates seal -> Operator sees `SL-ADMIN-EDITED`. |
| **REQ-10** | **`npm run dev` Clean Startup & Login**: Health-gated Vite startup (`scripts/dev-runner.cjs`), zero Node v24 `[DEP0190]` warnings, clean login (`200`), zero `502`. | `PASS` | `test_dev_health.mjs` (`exit 0`, Vite proxy healthy in 12s, `/api/auth/login` status `200`). |
| **REQ-11** | **Localhost vs Installed EXE Parity**: Identical `v1.0.2` client/server build (`1.0.2+4bb4d5d0`, `index-B3BSeSun.js`, `86` parity files/manifests) + Chromium cache clearing. | `PASS` | `verify-exe-parity.cjs` PASS + `/api/system/version` match between `:3000` and installed `MSK Logistics ERP.exe`. |
| **REQ-12** | **Visible Desktop Sidebar Updater**: `[data-testid="sidebar-check-updates-btn"]` (`Check for Updates v1.0.2`) across all desktop roles -> opens `MSK Logistics ERP Desktop` modal. | `PASS` | Verified DOM & screenshot (`exe_tax_invoice_and_sidebar_updater.png`, `exe_updater_modal_after_click.png`). |
| **REQ-13** | **Windows Code Signing & SmartScreen**: Authenticode signing requires CA cert (`CSC_LINK`). | `BLOCKED` | `verify-win-signing.cjs` shows `NotSigned` (no `.pfx`/`CSC_LINK` in workspace); Defender `MpCmdRun.exe` scan clean (`0` threats). |

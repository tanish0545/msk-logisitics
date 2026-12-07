# MASTER REQUIREMENTS REGISTER — MSK LOGISTIC SOLUTION ERP

**Product:** MSK LOGISTIC SOLUTION — Integrated Logistics Management & Billing ERP  
**Version Baseline:** `v1.0.2` (`buildId: 1.0.2+0cef4d69`, `clientBundleEntry: index-B_9aKZmT.js`)  
**Audit Date:** 2026-12-07  
**Workspace:** `c:\MSK-Software\msk-logisitics`

---

## 1. Historical Reconstruction & Source Traceability

This register reflects all initial requirements, client revisions, latest superseding delivery corrections, and the supplementary company identity & QR scannability verification:
1. Billing modules across all 7 formats (`HT_BILL`, `PROFORMO`, `CLEARANCE_BILL`, `TAX_INVOICE`, `EMPTY_CONTAINER`, `FORWARDING`, `CREDIT_NOTE`).
2. Authoritative branding cross-checked against `https://www.msklogisticsolution.in/`, `C:\MSK-Logistics\src\data\company.ts`, `https://github.com/tanish0545/msk-logistics`, Neon `CompanySettings`, and GST/bank records.
3. Unified `<COMPANY_ROOT>/<BILL_CODE><4-digit SEQ>/<MMMYY>` numbering with atomic sequence allocation and untouched historical records.
4. Enlarged bordered QR code boxes (`100pt` in A4 PDF, `104px` in PrintViews, `360px`/`450px` source generation) across all 6 QR-enabled bills, while strictly keeping Tax Invoice free of QR/ISO badges.
5. Unified Admin & Operator Carting/Stuffing (`OperatorDataEntryWorkspace`), complete RBAC across `ADMIN`/`ACCOUNT_MANAGER`/`DATA_ENTRY`, and real NSIS silent auto-update support (`electron/updater.cjs` `/currentuser` injection).

---

## 2. Reconciled Superseding Client Rules

| Topic | Earlier Implementation / Request | Final Governing Rule | Status & Verification |
| :--- | :--- | :--- | :--- |
| **Company Name Discrepancy** | Website copy says `MSK Logistics Pvt. Ltd.` while logo shows `MSK Logistic Solution` | **Billing legal name remains `MSK LOGISTIC SOLUTION`** matching GSTIN `27AXWPK4562G1ZX`, PAN `AXWPK4562G`, ICICI Account `574005000006`, and approved client invoices | `PASS` (verified in DB, constants, headers, and PDFs; discrepancy documented transparently) |
| **Contact Phone & Website** | ERP held `+91 8104592823` and `InvoiceThreeSectionHeader` had `.com` website fallback | **Phone `+91 81086 72929`**, **Email `info@msklogisticsolution.com`**, **Website `www.msklogisticsolution.in`** across `company.ts`, DB `CompanySettings`, headers, PDFs, email, Excel, WhatsApp, and `seed.ts` | `PASS` (`verify_final_audit_additions.mjs` verified across PrintViews, PDFs, and APIs) |
| **Tax Invoice Header, QR & Multi-SB** | Initial 3-col header; tight `20pt` Shipping Bill row | **2-part header only**: Left = MSK logo; Right = `TAX INVOICE`. **Zero QR, zero ISO**, dynamic multi-SB row height, dynamic GST (`SGST+CGST` or `IGST`) | `PASS` (`pdf_render_tax_invoice.png` inspected visually + `45/45` audit) |
| **QR Size & Direct PDF Open** | Smaller `92px`/`140px`/`94pt` QR images | Enlarged `104px` UI / `100pt` A4 PDF frame (`360px`/`450px` source PNG) linking to `/bills/<token>.pdf` across all 6 QR bill types | `PASS` (all 6 QR PNGs decoded cleanly via `jsQR` -> `/bills/<token>.pdf` HTTP `200`) |
| **Credit Note Remark Cleanliness** | Internal `[TEMPLATE:format-1]` leaked into remark box when `creditReason` omitted | Strip internal metadata tags (`[...]`) before rendering Credit Note PDF `Reason for Credit` | `PASS` (`pdf_render_credit_note.png` inspected visually) |
| **Desktop Updater NSIS Silent Upgrade** | `electron-updater` ran `--updated /S --force-run` without `/currentuser` on `oneClick: false`, causing silent timeout | `electron/updater.cjs` wraps `spawnLog` on Windows to inject `/currentuser` (or `/allusers` in Program Files) | `PASS` (`verify_controlled_upgrade_102_103.mjs` verified full `v1.0.2 -> v1.0.3` upgrade & reboot) |

---

## 3. Master Requirements Table

### A. Brand Identity, Header, Logos & Company Masters

| Req ID | Requirement Summary | Status | Latest Evidence (2026-12-07 Final Build) |
| :--- | :--- | :--- | :--- |
| **REQ-01** | Official `MSK LOGISTIC SOLUTION` identity (`Office No-A-428, 4th Floor, Balaji Bhawan, Plot No-42A, Sector 11, CBD Belapur, Navi Mumbai 400 614`, `+91 81086 72929`, `info@msklogisticsolution.com`, `www.msklogisticsolution.in`, GSTIN `27AXWPK4562G1ZX`, PAN `AXWPK4562G`, TAN `PNES72845D`, ICICI `574005000006` / `ICIC0005740`), plus JNPT Branch Office constant (`MSK_BRANCH_OFFICE_ADDRESS`). | `PASS` | Verified in `company.ts` (client/server), DB `CompanySettings`, all 7 invoice UI/PDFs, Excel footer, email header, WhatsApp mock, and `seed.ts`. |
| **REQ-02** | Original transparent MSK logo (`msk-logistics-logo-transparent.png`) and watermark across print views & PDFs. | `PASS` | Visually confirmed across all 7 rendered PDF PNGs (`pdf_render_*.png`). |
| **REQ-03** | Live `/api/invoices/suggestions` backed by real DB Shipping Bills, Parties, Exporters, Jobs, and ChargeMaster. | `PASS` | Verified `4` live DB SB suggestions (`SB-881902`, etc.) and `11` canonical H&T presets (`999799`); ChargeMaster rate edit (`HT-02` `5000 -> 6543`) propagated to new billing without mutating `MSK/237/NOV/26`. |

### B. All 7 Invoice Modules, Numbering, QR & PDF Integrity

| Req ID | Requirement Summary | Status | Latest Evidence |
| :--- | :--- | :--- | :--- |
| **REQ-04** | **Tax Invoice (`TAX_INVOICE`)**: Dedicated form, 2-part Left Logo / Right `TAX INVOICE` header, zero QR/ISO, multi-SB auto-height box, dynamic GST, create/edit/finalize/preview/PDF/print persistence. | `PASS` | `MSK/TI0003/DEC26` (`23,600`), zero QR/ISO confirmed in DOM & `pdf_render_tax_invoice.png` (`371,719` B). |
| **REQ-05** | **6 QR-Enabled Bill Types (`HT_BILL`, `PROFORMO`, `CLEARANCE_BILL`, `EMPTY_CONTAINER`, `FORWARDING`, `CREDIT_NOTE`)**: Unified `<COMPANY_ROOT>/<CODE><4-digit SEQ>/<MMMYY>` numbering, enlarged sharp QR boxes, direct `/bills/<token>.pdf` stream, single-page A4 fit. | `PASS` | All 6 verified end-to-end across Localhost, Installed EXE, PDF screenshots (`pdf_render_*.png`), `jsQR` decode, and `/bills/<token>.pdf` HTTP `200`. |
| **REQ-06** | **Historical Data Preservation**: Exact `34` historical records (`MSK/237/NOV/26`, `MSK/TI/2026-27/0007`, etc.) preserved untouched. | `PASS` | Audited DB counts (`34` before & after) + read-only historical verification. |
| **REQ-07** | **External Email, WhatsApp & GST Portal**: Live API credentials & delivery. | `NOT TESTED` (Sandbox Mode Active) | Runs cleanly in configured sandbox (`isWhatsappMock: true`, `isGstMock: true`, no SMTP/Resend creds). |

### C. Roles, Carting/Stuffing, Parity, Packaging & Signing

| Req ID | Requirement Summary | Status | Latest Evidence |
| :--- | :--- | :--- | :--- |
| **REQ-08** | **RBAC Matrix (`ADMIN`, `ACCOUNT_MANAGER`, `DATA_ENTRY`)**: API + UI isolation across roles. | `PASS` | Verified `ADMIN` (`200`), `ACCOUNT_MANAGER` (`/invoices=200`, `/users=403`, `/settings PUT=403`, `/invoices DELETE=403`), `DATA_ENTRY` (`/data-entry=200`, `/invoices=403`, `/charges POST=403`, `/settings=403`). |
| **REQ-09** | **Unified Carting/Stuffing (`OperatorDataEntryWorkspace`) & 1-Page A4 Landscape Excel**: Cross-role CRUD & Excel export. | `PASS` | Operator created -> Admin updated seal -> Operator read back -> XLSX verified (`landscape`, `fitToWidth: 1`). |
| **REQ-10** | **Localhost vs Installed EXE Parity & Auto-Updater (`v1.0.2 -> v1.0.3`)**: Clean-profile EXE boot parity (`buildId: 1.0.2+0cef4d69`, `index-B_9aKZmT.js`) and real silent updater flow. | `PASS` | `verify-exe-parity.cjs` (`86` items), `verify_final_audit_additions.mjs` (`45/45`), and `verify_controlled_upgrade_102_103.mjs` (`v1.0.2 -> v1.0.3` passed & clean `v1.0.2` restored). |
| **REQ-11** | **Windows Code Signing & Public Distribution Verification**: CA Authenticode signature & public download check. | `BLOCKED` (Signing) / `NOT TESTED` (Remote Download / Clean 2nd PC) | `verify-win-signing.cjs` -> `NotSigned` (no `.pfx`/`CSC_LINK`); Defender scan clean (`0` threats); GitHub Releases `0` published releases. |

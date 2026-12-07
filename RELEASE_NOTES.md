# RELEASE NOTES — MSK LOGISTICS ERP v1.0.2

**Release Version:** `1.0.2`  
**Build Tag:** `1.0.2+4bb4d5d0`  
**Release Date:** 2026-12-07  
**Windows Installer:** `c:\MSK-Software\msk-logisitics\dist-electron\MSK Logistics ERP Setup.exe` (`217,124,896` bytes, x64 NSIS)  
**SHA-512 (`latest.yml` for `MSK-Logistics-ERP-Setup.exe`):** `N4ouNSwVj1dLyTms9/hcJzNrrmCMAzQseNPbIo+3ktyVwS/wwPBZVzgKV5KEdT4hn2ghLPhxHB5kZyX+AVCrCg==`

---

## What Changed in v1.0.2

### 1. Tax Invoice Dedicated Workflow & Clean Layout
- Added dedicated single-page `TaxInvoiceForm.tsx` wired to Party Master, Exporter Master, Jobs, Charges Master, and `/api/invoices/suggestions` for Create, Draft Save, Finalize, Preview, Reopen & Edit.
- Updated `InvoicePrintView.tsx` and `pdfService.ts` (`TAX_INVOICE` / `STANDARD`) to use the approved 2-part header (**Left:** original `MSK LOGISTIC SOLUTION` logo only; **Right:** centered `TAX INVOICE` only) with zero QR code, zero ISO badge, zero `Copy Link` button, and dynamic jurisdictional GST (`SGST+CGST` or `IGST`, zero hardcoded `9%`).

### 2. Unified Invoice Numbering & Concurrency Safety
- Standardized auto-numbering across all 7 invoice types under `<COMPANY_ROOT>/<BILL_CODE><4-digit SEQ>/<MMMYY>` (`HT`, `PI`, `CLR`, `TI`, `EC`, `FWD`, `CN`) while keeping historical invoice records and formats untouched and read-only compatible.
- Hardened `sequenceService.ts` (`INSERT ... ON CONFLICT DO NOTHING` + atomic row-locked `UPDATE`) and `invoiceController.ts` transaction retries to eliminate concurrent sequence collisions when initializing a new period, without reusing deleted draft numbers.
- Added `/api/invoices/suggestions` backed solely by real database records (`CompanySettings`, `Job`, historical `Invoice` SBs, CHAs, vessels, ports, shipping lines) and removed unrelated SB auto-fill on blank forms.

### 3. Unified Admin & Operator Carting/Stuffing Operations
- Connected Admin `CartingDetailsPage.tsx` directly to `OperatorDataEntryWorkspace.tsx` (`SECTION 1: CARTING DETAILS` stacked above `SECTION 2: STUFFING DETAILS`, `Select Party` / `Enter Manually`, `1. Sr No.`, `3. Customer Operations.`, `6. Pkg.`, `5. Gate Out.`) so Admin and Operator operate on identical UI and shared PostgreSQL records with role-gated delete permissions.

### 4. Localhost vs Installed EXE Parity, Clean Dev Boot & Sidebar Updater
- Fixed Node v24 `[DEP0190]` dev-runner warnings and gated Vite `:3000` behind `/api/health` readiness (`scripts/dev-runner.cjs`, `4000ms` health DB timeout in `server/src/app.ts`) to prevent login `502` errors.
- Synchronized localhost and packaged `v1.0.2` builds (`86` files/manifests verified identical via `verify-exe-parity.cjs`) and added a persistent **`Check for Updates v1.0.2`** button to `Sidebar.tsx` across all desktop roles opening `UpdateNotificationModal`.

---

## Client Installation Notes
1. If an older per-machine installation (`v1.0.1`) exists under `C:\Program Files\MSK Logistics ERP`, uninstall it first via Windows **Installed Apps / Control Panel** (with Administrator privileges) so outdated shortcuts are not launched by mistake.
2. Run `MSK Logistics ERP Setup.exe` — installs cleanly per-user under `%LocalAppData%\Programs\MSK Logistics ERP` without requiring UAC elevation.

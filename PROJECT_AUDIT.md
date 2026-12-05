# MSK LOGISTICS ERP — COMPREHENSIVE PROJECT AUDIT REPORT

**Audit Date:** 29 November 2026  
**Software System:** MSK Logistics ERP / LogiBill ERP  
**Version:** 1.0.1  
**Target Environment:** Windows Desktop (Electron v45), Node.js (v24), PostgreSQL / Prisma ORM, React 19 Frontend  
**Audit Purpose:** Source Code Architecture Inspection, Technical Due Diligence, and Debugging Brief for External Review

---

## 1. Overall Application Architecture

### Monorepo Structure & Runtime Topology
The MSK Logistics ERP application is structured as a TypeScript monorepo utilizing npm workspaces:
- **Desktop Runtime (Electron):** Electron v45 wrapper running a Node.js main process (`electron/main.cjs`) that supervises a background local Express server process and hosts a Chromium `BrowserWindow`.
- **Frontend Layer (`client/`):** A Single Page Application (SPA) built with **React 19**, **TypeScript**, **Vite**, and **Tailwind CSS**. It communicates with the backend exclusively via RESTful JSON APIs using a centralized Axios-based client (`client/src/services/api.ts`).
- **Backend Layer (`server/`):** An **Express 4.21** REST API written in TypeScript and executed via Node.js v24 (development via `tsx`, production via pre-compiled `dist/server.js`).
- **Persistence Layer (`server/prisma/`):** **Prisma ORM 5.22** connected to a relational database (PostgreSQL in production/multi-user staging, with SQLite schema definitions maintained as an offline/testing alternative).
- **Document Generation Engine:** A hybrid architecture:
  - **In-App Print Preview:** Pixel-precise React DOM components (`InvoicePrintView.tsx`, `HtBillPrintView.tsx`, `EmptyContainerPrintView.tsx`, `CreditNotePrintView.tsx`, `ForwardingBillPrintView.tsx`) rendered inside full-screen modals with CSS `@media print` rules.
  - **Authoritative Vector PDF Service:** Server-side **PDFKit** pipeline (`server/src/services/pdfService.ts`) reproducing the identical visual layout, typographic hierarchy, and dimensions to achieve 100% single-source-of-truth parity.

```mermaid
flowchart TD
    subgraph DesktopClient ["Desktop Client (Electron v45)"]
        MainProcess["Electron Main (electron/main.cjs)"]
        Preload["Preload Bridge (electron/preload.cjs)"]
        Renderer["React 19 UI (client/src/App.tsx)"]
        MainProcess --> Preload --> Renderer
    end

    subgraph BackendServer ["Backend API (Node v24 / Express)"]
        Supervisor["Process Supervisor / Health Check"]
        AuthMiddleware["JWT Authentication Middleware"]
        Controllers["Controllers (Invoices, Jobs, Carting, etc.)"]
        Services["PDFKit Engine / Sequence Service / Email"]
        MainProcess -.->|"Spawns / Manages"| Supervisor
        Renderer -->|"HTTP REST API (Port 5000)"| AuthMiddleware
        AuthMiddleware --> Controllers --> Services
    end

    subgraph DatabaseEngine ["Data Persistence (Prisma ORM)"]
        PrismaClient["Prisma Client v5.22"]
        PostgreSQL[("PostgreSQL / Relational Database")]
        Services --> PrismaClient --> PostgreSQL
        Controllers --> PrismaClient
    end
```

---

## 2. User Roles, Permissions & Connectivity

### Authentication Mechanism
1. Authentication is implemented using stateless **JSON Web Tokens (JWT)** signed via HMAC-SHA256 with `JWT_SECRET`. Passwords are encrypted using **bcryptjs** (salt rounds = 10).
2. The user submits credentials at `/api/auth/login`. On validation, the server generates a JWT containing `{ id, email, name, role }` valid for 24 hours.
3. Every authenticated HTTP request passes through `server/src/middleware/auth.ts`, which extracts the `Authorization: Bearer <token>` header, verifies token integrity, and attaches the `req.user` payload.

### Role Separation & Shared Connectivity
All roles connect to the **same centralized database** instance and share live business data, but user interfaces and route access are restricted based on user role:

| Feature / Module | Admin (`ADMIN`) | Accounts (`ACCOUNTANT`) | Operator (`DATA_ENTRY`) |
| :--- | :--- | :--- | :--- |
| **Primary Dashboard** | `Dashboard.tsx` (Complete company metrics, monthly revenue, pending jobs, audit log) | `AccountDashboard.tsx` (Receivables, overdue bills, collections, payment status) | `OperatorDashboard.tsx` (Carting entry, Gate pass, container dispatch, operations) |
| **Carting & Gate Pass Operations** | Full Access | View Only | Full Creation & Operational Editing |
| **Jobs & Container Tracking** | Full Access | Full Access | Full Access |
| **Invoice Creation & Billing** | Full Access (Create, Finalize, Edit, Cancel) | Full Access (Create, Finalize, Edit, Cancel) | Restricted / Read Only (Cannot delete or cancel finalized invoices) |
| **Payment Register & TDS Allocation** | Full Access | Full Access | No Access |
| **Company Settings & Signatures** | Full Access | Read Only | No Access |
| **User Management** | Full Access | No Access | No Access |

---

## 3. Master Data Flow Architecture

Master records are defined centrally and referenced across transactional workflows via foreign keys and denormalized snapshots:

```mermaid
flowchart LR
    Party["Parties Master (Party)"] -->|"Customer Snapshot"| Invoice["Invoices (Invoice)"]
    Exporter["Exporters Master (Exporter)"] -->|"Exporter Reference"| Invoice
    ChargeMaster["Canonical Charges (ChargeMaster)"] -->|"Standardized HSN & Rates"| InvoiceItem["Line Items (InvoiceItem)"]
    CompanySettings["Company Profile & Bank"] -->|"Remittance & Stamp"| Invoice
    Invoice -->|"Receivables & Balance"| Payment["Payment Register (Payment)"]
```

1. **Party Master (`Party`):**
   - Stores legal name, trade name, GSTIN, registered address, billing address, contact details, and state codes.
   - When an invoice is created, customer details are both referenced via `partyId` and snapshot-copied into `billToName`, `billToGstin`, and `billToAddress` to preserve immutable historical tax records even if master party details change later.
2. **Exporter Master (`Exporter`):**
   - Stores exporter names, IEC codes, and addresses. Linked to jobs and export tax invoices.
3. **Canonical Charges (`ChargeMaster`):**
   - Provides standardized logistics charges (e.g. Handling & Transportation, Warai, Lift on/off, Weighment, Fumigation, Hazmat) with canonical HSN/SAC codes and default rates.
4. **Company Settings (`CompanySettings`):**
   - Singleton record (`id: "default"`) containing MSK LOGISTIC SOLUTION company information, GSTIN, PAN, registered office address, bank remittance details, invoice prefix, and authorized signature URL.

---

## 4. Jobs, Containers, Operations & Billing Integration

The operational lifecycle flows seamlessly from initial container cargo intake to financial billing:

1. **Cargo Intake & Carting Entry (`CartingEntry`):**
   - Operators log incoming vehicles, cargo descriptions, weight, packages, shipping bill numbers, and CFS locations in `DataEntryModule.tsx` (`cartingController.ts`).
2. **Job Creation (`Job`):**
   - Jobs are created with unique identifiers (`jobSequenceService.ts`), linking the client party, exporter, customs broker, port of loading, port of discharge, and commodity.
3. **Container Allocation (`Container`):**
   - Containers are registered with container number, size (`20' GP`, `40' HC`), type (`Dry`, `Reefer`), seal number, gate-in date, stuffing date, and customs examination records.
4. **Billing Conversion (`Invoice` & `InvoiceContainer`):**
   - During invoice creation (H&T Bill, Empty Container Bill, or Tax Invoice), the operator selects active jobs and containers.
   - The system creates `InvoiceContainer` mapping records linking the invoice directly to the operational containers, and calculates canonical handling charges.
5. **Payment Reconciliation (`Payment`):**
   - Invoices maintain `subtotal`, `taxableAmount`, `cgstAmount`, `sgstAmount`, `igstAmount`, `totalGst`, `grandTotal`, `paidAmount`, `tdsAmount`, and `balanceAmount`.
   - Recording payments in `PaymentsPage.tsx` automatically updates the invoice balance and payment status (`PAID`, `PARTIALLY_PAID`, `UNPAID`).

---

## 5. Invoice PDF Generation Pipeline

The system enforces strict **visual and content parity** between the in-app preview and the downloaded/shared PDF.

### Dual-Pipeline Parity Strategy
1. **Canonical Backend Service (`server/src/services/pdfService.ts`):**
   - High-fidelity PDF generation using **PDFKit** v0.15.
   - Invoked by `GET /api/invoices/:id/pdf`, `GET /api/invoices/:id/download`, and public verification download `GET /api/invoices/public/document/:token.pdf`.
   - Also used for automated email attachments (`emailService.ts`).
2. **Bill-Type Specific Renderers:**
   - **`renderCommonTaxInvoiceLayout`:** Specialized layout for Standard / Export Tax Invoices. Renders the MSK logo in the **top-left corner**, `TAX INVOICE` heading beside it, 2-column recipient/invoice meta box, full-width exporter/shipping bill bar, 6-column particulars table (`SR. NO.`, `PARTICULARS`, `HSN/SAC CODE`, `QTY`, `RATE`, `AMOUNT`), bottom totals, amount in words, bank details, and signature.
   - **`renderCommonHeaderAndTitle`:** Standardized 3-column header for non-Tax-Invoice bill types (H&T, Performo, Empty Container, Credit Note, Forwarding).
     - *Left:* MSK official logo and ISO 9001:2015 certification logo.
     - *Center:* MSK LOGISTIC SOLUTION official address, GSTIN, PAN, email, and website.
     - *Right:* Real-time dynamic QR code.
     - *Sub-header:* Full-width navy title banner.
   - **`generateEmptyContainerPDF`:** Tailored customer-facing layout omitting internal operational tracking sections (`1. EQUIPMENT TRACKING & OPERATION TIMELINES`).
   - **`generateHtBillPDF` / `generateCreditNotePDF` / `generateForwardingBillPDF`:** Canonical generators for corresponding bill categories.

---

## 6. QR Code Generation & Public Verification Architecture

```mermaid
sequenceDiagram
    participant User as Invoice Creator
    participant Server as Express Server
    participant DB as PostgreSQL
    participant QR as QRCode Engine
    participant Customer as Public Auditor / Customer

    User->>Server: Create Invoice (POST /api/invoices)
    Server->>Server: Generate Cryptographic UUID verificationToken
    Server->>DB: Save Invoice with verificationToken
    Server->>QR: Generate QR Code embedding /bills/{verificationToken}.pdf
    Server-->>User: Invoice with Dynamic QR Code
    Customer->>Server: Scans QR Code -> GET /api/invoices/public/document/{token}.pdf
    Server->>DB: Lookup by verificationToken (No Login Required)
    Server->>Server: Render Fresh Authoritative PDF
    Server-->>Customer: Return Official PDF Stream
```

1. **Token Generation:**
   - Every invoice record is assigned a unique cryptographic UUID (`verificationToken`) upon creation in `invoiceController.ts`.
2. **QR Code Encoding:**
   - On the frontend (`InvoicePrintView.tsx`, `HtBillPrintView.tsx`, etc.), the `qrcode` library generates a Data URL pointing to the canonical verification link:
     `https://logistics-rouge-omega.vercel.app/bills/<verificationToken>.pdf`
   - In backend PDFKit generation (`pdfService.ts`), vector QR codes are rendered directly into the PDF header or footer box.
3. **Public Verification Endpoints (No Login Required):**
   - `GET /api/invoices/public/verify/:token`: Returns a JSON verification report confirming document authenticity, status, invoice number, party name, and grand total.
   - `GET /api/invoices/public/document/:token.pdf`: Directly serves the authoritative vector PDF document inline with `Content-Type: application/pdf` and `Content-Disposition: inline`.
   - Allows external customs officials, banks, and clients to verify invoices on mobile devices by simply scanning the printed QR code.

---

## 7. A4 Print Layout & CSS Media Architecture

1. **Page Dimensions & Margins:**
   - Designed strictly for standard **ISO A4 Portrait** (`210mm x 297mm`, `595.28 pt x 841.89 pt`).
   - In-app print views utilize CSS `@media print`:
     ```css
     @page {
       size: A4 portrait;
       margin: 8mm;
     }
     @media print {
       body { background: white !important; }
       .no-print { display: none !important; }
       .print-container { width: 100% !important; margin: 0 !important; }
     }
     ```
2. **Page Flow & Content Clipping Prevention:**
   - Table columns use explicit percentage/proportional widths to prevent horizontal overflow.
   - Text cells utilize `whitespace-pre-wrap` and `break-words` to accommodate multiline descriptions (such as vehicle number lists in Warai charges) without overflowing table boundaries.
3. **Watermark Layering:**
   - `InvoiceWatermark.tsx` places a subtle centered company watermark with low opacity (`0.06` - `0.08`) positioned in a background layer (`z-0`) behind the primary document grid (`z-10`), ensuring clean scanning, OCR readability, and print fidelity.

---

## 8. Digital Signatures & System Stamp

1. **Authorized Signatory Image:**
   - Company settings store an optional uploaded signature image (`signatureUrl`).
   - When present, the signature image is rendered in the bottom-right signatory box above the "Authorised Signatory" label.
   - If no image is uploaded, a clean dotted signature baseline is provided for physical pen signing and official company rubber stamping.
2. **System Verification Stamp:**
   - Bottom footer bar includes a cryptographically attributed system stamp:
     `Generated System Stamp: MSK ERP Verified Authentic`
     `Ref: GENUINE-MSK-RECORD`
     `Digitally generated export tax invoice compliant with Indian GST rules.`

---

## 9. Electron Packaging, Runtime & Auto-Updates

1. **Desktop Main Process (`electron/main.cjs`):**
   - Configures single-instance locking (`app.requestSingleInstanceLock()`).
   - Handles startup in packaged environments: launches the Express server process (`dist/server.js`) if running in production, verifies backend readiness on `http://127.0.0.1:5000/api/health`, and loads local client files (`client/dist/index.html`) or `http://localhost:3000` in development.
   - Overrides default user agent and window menu for a clean desktop feel.
2. **Preload Script (`electron/preload.cjs`):**
   - Context-isolated preload exposing safe desktop controls (`window.electronAPI`) for window minimization, maximization, closing, and updater signals.
3. **Auto-Updater (`electron/updater.cjs`):**
   - Configured with `electron-updater` targeting GitHub Releases (`provider: "github"`, `owner: "manasmhatre-2005"`, `repo: "msk-logisitics"`).
   - In packaged builds, checks for updates on startup and notifies the user with non-intrusive in-app notifications (`UpdateNotificationModal.tsx`).
4. **NSIS Installer Configuration (`package.json`):**
   - Configures custom install directory selection, desktop shortcut creation, start menu shortcut, and custom high-resolution icon (`client/public/images/msk-favicon.png`).

---

## 10. Audit Findings: Verified Functionality vs. Known Issues & Recommendations

### Verified & Robust Functionality
- [x] **Concurrency-Safe Sequence Allocation:** `sequenceService.ts` prevents invoice number duplication using atomic database upserts and Prisma transaction locks.
- [x] **Tax Invoice Exception Parity:** Standard / Export Tax Invoice strictly preserves the approved legacy format with top-left MSK logo and 6-column particulars table.
- [x] **Common Header Standardization:** H&T, Performo, Empty Container, Credit Note, and Forwarding bills correctly use the 3-column header (MSK logo + ISO image on left, company details in center, QR code on right).
- [x] **Empty Container Clean Print View:** Operational equipment tracking timelines are hidden on customer-facing printable documents while preserved in internal ERP forms.
- [x] **Public QR Verification Pipeline:** Public endpoints allow instant authenticity checking without requiring authentication credentials.

### Known Areas for Review & Recommendations (Audit Checklist)
1. **Dynamic Port Allocation in Electron:**
   - *Observation:* In `electron/main.cjs`, the backend server is configured to bind to port 5000. If an external service is already occupying port 5000 on a client machine, startup may encounter a port conflict.
   - *Recommendation:* Implement fallback port negotiation (e.g. searching 5000-5010) and pass the negotiated port to the frontend via preload or environment variable.
2. **PostgreSQL Connection Pool Tuning:**
   - *Observation:* In multi-user deployment where Admin, Accounts, and multiple Operators work concurrently, connection pooling in Prisma should be monitored based on database host limits (e.g. Neon or RDS max pool connections).
   - *Recommendation:* Ensure `connection_limit` parameter is explicitly configured in `DATABASE_URL` (e.g. `?connection_limit=20&pool_timeout=10`).
3. **Local Document Storage Cleanup:**
   - *Observation:* `server/src/services/pdfService.ts` caches generated PDFs in `server/storage/documents/`. Over several years of continuous production operations, this folder may grow.
   - *Recommendation:* Implement a periodic archival or Cloud Storage sync routine (e.g. AWS S3 or Google Cloud Storage) for long-term document retention.

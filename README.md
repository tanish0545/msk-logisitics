# MSK Logistics ERP (LogiBill ERP)

> Modern, Enterprise-Grade Logistics Management, Billing & Invoicing System  
> Developed for **MSK Logistic Solution** — *"Beyond Logistics we Deliver Trust"*

---

## 1. System Overview

MSK Logistics ERP is an integrated desktop and cloud-enabled enterprise application designed for end-to-end logistics operations, freight forwarding, container tracking, customs documentation, and Indian GST compliant multi-format billing.

### Core Architecture:
- **Desktop Wrapper:** Electron v45 with background server supervisor, secure context bridge, and GitHub Releases auto-updater (`electron-updater`).
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, Lucide React icons.
- **Backend API:** Node.js (v24), Express, TypeScript, Prisma ORM.
- **Database:** PostgreSQL (production / multi-user) / SQLite (offline fallback).
- **Document Engine:** PDFKit (authoritative vector PDF generation with pixel-parity to in-app print preview), QRCode (dynamic cryptographic verification).

---

## 2. Prerequisites & Environment Setup

### Prerequisites:
- **Node.js**: v20+ or v24+ (LTS recommended)
- **npm**: v10+ or v11+
- **PostgreSQL**: v14+ (or connection URL to Neon, Supabase, AWS RDS, etc.)

### Initial Configuration:
1. Clone or extract the project repository.
2. Copy `.env.example` to `.env` in the project root:
   ```bash
   cp .env.example .env
   ```
3. Update `.env` with your actual database and JWT secret:
   ```env
   DATABASE_URL="postgresql://postgres:password@localhost:5432/msk_logistics?schema=public"
   JWT_SECRET="your-secure-random-jwt-secret-here"
   PORT=5000
   NODE_ENV="development"
   ```

### Dependency Installation:
Run in project root:
```bash
npm install
```
This automatically installs root dependencies and uses npm workspaces to install dependencies for `client` and `server`.

### Database Initialization:
Generate the Prisma Client and sync the schema to your database:
```bash
# Generate Prisma Client
npm run prisma:generate

# Push database schema
npm run prisma:push

# (Optional) Seed default users, settings, and charge catalogs
npm run prisma:seed
```

Default seeded credentials:
- **Admin**: `admin@login` / `admin@123` (Role: `ADMIN`)
- **Accounts**: `accounts@login` / `accounts@123` (Role: `ACCOUNTANT`)
- **Operator**: `operator@login` / `operator@123` (Role: `DATA_ENTRY`)

---

## 3. Running in Development

### Run Backend and Frontend Concurrently:
```bash
npm run dev
```
- Frontend starts at: `http://localhost:3000`
- Backend API starts at: `http://localhost:5000`

### Or Run Individually:
- **Backend Server only:**
  ```bash
  npm run dev:server
  ```
- **Frontend Client only:**
  ```bash
  npm run dev:client
  ```

### Launch Desktop Electron App (in Development):
```bash
npm run electron
```

---

## 4. Building for Production

### Compile Full Project:
```bash
npm run build
```
This runs:
1. `npm run build:server` (`prisma generate` + `tsc -p server` -> outputs to `server/dist/`)
2. `npm run build:client` (`tsc -b` + `vite build` -> outputs to `client/dist/`)

### Package Electron Windows Desktop Application:
```bash
# Package into unpacked Windows executable folder
npm run electron:pack

# Output binary location:
# dist-electron/win-unpacked/MSK Logistics ERP.exe
```

### Generate Production NSIS Installer:
```bash
npm run electron:dist

# Output installer:
# dist-electron/MSK Logistics ERP Setup 1.0.1.exe
```

---

## 5. Project Directory Structure

```
msk-logisitics/
├── api/                     # Serverless entrypoint (Vercel deployment)
├── client/                  # React 19 Frontend
│   ├── public/              # Static assets, branding logos, favicon
│   │   └── images/          # Transparent MSK logo, ISO badge, watermarks
│   ├── src/
│   │   ├── components/      # UI components (sidebar, modals, invoice print views)
│   │   │   ├── common/      # Reusable controls, Badges, Watermark
│   │   │   ├── credit-note/ # Credit Note creation and print view
│   │   │   ├── empty-container/ # Empty Container bill form and print view
│   │   │   ├── forwarding-bill/ # Forwarding bill form and print view
│   │   │   ├── ht-bill/     # H&T and Performo bill form and print view
│   │   │   ├── invoice/     # Master invoice preview & Standard Tax Invoice
│   │   │   └── layout/      # Header, Sidebar (Concept 9 red accent)
│   │   ├── pages/           # Admin, Accounts, and Operator dashboards & views
│   │   ├── services/        # Frontend API client and HTTP request handlers
│   │   └── utils/           # Currency formatters, date helpers, number-to-words
│   └── package.json
├── electron/                # Electron Main & Preload Scripts
│   ├── main.cjs             # Main process, background server spawner, health checks
│   ├── preload.cjs          # Secure IPC context bridge
│   └── updater.cjs          # GitHub Releases auto-update logic
├── server/                  # Express & TypeScript Backend
│   ├── prisma/              # Prisma database schema, seeds, and migrations
│   │   ├── schema.prisma    # Master Prisma schema
│   │   └── seed.ts          # Default users, settings, and charges
│   └── src/
│       ├── config/          # Environment configuration
│       ├── controllers/     # API route controllers (Invoices, Jobs, Carting, etc.)
│       ├── middleware/      # JWT authentication, role checks, audit logger
│       ├── routes/          # Express route definitions
│       └── services/        # PDF generation, sequence allocator, email delivery
├── scripts/                 # Maintenance, benchmarks, database backups
├── package.json             # Root monorepo & Electron packaging configuration
└── .env.example             # Clean environment template (no credentials)
```

---

## 6. Document Types & Formats

1. **Standard / Export Tax Invoice:**
   - Standalone layout matching approved client format.
   - Original MSK logo in **top-left corner**, `TAX INVOICE` heading beside it.
   - 6-column particulars table (`SR. NO.`, `PARTICULARS`, `HSN/SAC CODE`, `QTY`, `RATE`, `AMOUNT`).
   - Dedicated customer details, exporter reference, and bottom totals.

2. **H&T Bill (Handling & Transportation):**
   - Standard 3-column header (MSK logo + ISO 9001:2015 logo on left, company info in center, dynamic QR on right).
   - Navy document title bar.
   - 11 canonical H&T charges, container association, and vehicle allocation.

3. **Performo Bill:**
   - Proforma invoice subtype sharing the standardized 3-column header.

4. **Empty Container Bill:**
   - Standard 3-column header.
   - Customer-facing simplified print format (internal operational tracking headings omitted).

5. **Credit Note Bill:**
   - Standard 3-column header.
   - References original invoice number, date, and reason for credit with GST adjustment.

6. **Forwarding Bill:**
   - Standard 3-column header for ocean/air freight forwarding services.

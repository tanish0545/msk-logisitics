import React, { useState, useMemo } from 'react';
import {
  BookOpen,
  Download,
  ExternalLink,
  Search,
  Home,
  Users,
  Truck,
  Ship,
  Box,
  ClipboardList,
  BadgePercent,
  FileText,
  CreditCard,
  BarChart3,
  Settings,
  RefreshCw,
  ShieldCheck,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  AlertCircle,
} from 'lucide-react';

interface GuideModule {
  id: string;
  number: number;
  title: string;
  category: 'Operations' | 'Financial' | 'Administration' | 'System';
  roles: string;
  summary: string;
  icon: React.ComponentType<{ className?: string }>;
  steps: string[];
  validations: string[];
  tips: string[];
}

const GUIDE_MODULES: GuideModule[] = [
  {
    id: 'dashboard',
    number: 1,
    title: 'Dashboard',
    category: 'Operations',
    roles: 'All Roles (Tailored per Role)',
    summary: 'Real-time operational and billing overview displaying active invoices, total billed, received collections, outstanding receivables, recent bills, and quick creation shortcuts.',
    icon: Home,
    steps: [
      'Review top KPI cards for Active Invoices, Total Billed, Collections Received, and Outstanding Balance.',
      'Check Recent Bills and Upcoming / Due Bills lists — voided/cancelled invoices and deleted drafts are automatically excluded.',
      'Use Quick Action buttons (+ Create Invoice, Party, Job, Container) to jump straight into daily tasks.',
      'Use Global Search (Ctrl + K) in the top bar to locate any party, GSTIN, container, job number, or invoice immediately.',
    ],
    validations: [
      'Only active (non-cancelled) bills contribute to Dashboard revenue and outstanding totals.',
      'Role-scoped dashboards ensure Operators see operations metrics without restricted financial figures.',
    ],
    tips: ['Click any invoice row directly from Recent Bills to open its full detail view, PDF, or payment status.'],
  },
  {
    id: 'parties',
    number: 2,
    title: 'Parties Master',
    category: 'Operations',
    roles: 'Admin, Account Manager, Billing, Viewer',
    summary: 'Central directory of billing customers (parties) with GSTIN verification, PAN, state codes, registered/billing addresses, contact details, and complete billing ledger history.',
    icon: Users,
    steps: [
      'Click + Add Party to register a new customer company.',
      'Enter Legal Name, GSTIN (15-character format), Billing Address, State, and State Code (e.g., 27 for Maharashtra).',
      'Save the record; open any Party card to inspect its historical invoices, received payments, and net outstanding balance.',
      'Use Archive / Restore instead of deleting parties that already have historical bills.',
    ],
    validations: [
      'State Code drives automatic CGST+SGST (intra-state) vs IGST (inter-state) determination on invoices.',
      'Archived parties cannot be selected for new invoices until restored.',
    ],
    tips: ['Verify GSTIN and State Code carefully before finalizing the first invoice for a party.'],
  },
  {
    id: 'exporters',
    number: 3,
    title: 'Exporters Master',
    category: 'Operations',
    roles: 'Admin, Account Manager, Billing, Operator',
    summary: 'Maintains exporter entities linked to shipments, carting entries, and invoices so exporter details auto-populate accurately on shipping bills and tax documents.',
    icon: Truck,
    steps: [
      'Navigate to Exporters Master and click + Add Exporter.',
      'Enter Exporter Name, Address, Contact Details, and IEC / GST details where available.',
      'Select the saved exporter while creating Jobs, Carting entries, or Invoices.',
    ],
    validations: [
      'Exporter names are matched consistently across Jobs, Containers, Carting Details, and printable invoice headers.',
    ],
    tips: ['Keep exporter naming standardized to simplify shipment and invoice search filtering.'],
  },
  {
    id: 'jobs',
    number: 4,
    title: 'Jobs & Shipments',
    category: 'Operations',
    roles: 'Admin, Account Manager, Billing, Operator',
    summary: 'Tracks export/import logistics jobs linking Party, Exporter, Shipping Line, Vessel/Voyage, Port of Loading, Port of Discharge, Shipping Bill numbers, and containers.',
    icon: Ship,
    steps: [
      'Click + Create Job and select the linked Party and Exporter.',
      'Record Job Number, Booking/BL reference, Shipping Line, Port of Loading, and Port of Discharge.',
      'Link containers under the job so billing forms can auto-fill shipment context.',
      'Update job status as operations progress from booking to dispatch and closure.',
    ],
    validations: [
      'Duplicate job numbers are prevented to keep tracking and invoice references unambiguous.',
    ],
    tips: ['Creating jobs before billing saves re-typing vessel, line, port, and container metadata on every invoice.'],
  },
  {
    id: 'containers',
    number: 5,
    title: 'Containers Operations',
    category: 'Operations',
    roles: 'Admin, Account Manager, Billing, Operator',
    summary: 'Monitors container movement lifecycle (20ft / 40ft / HC), empty gate-in, stuffing, movement, loaded gate-out dates, and automatic empty/loaded ground day calculations.',
    icon: Box,
    steps: [
      'Open Containers Operations and add a container record with ISO Container Number, Size (20/40), and Type.',
      'Record Empty Gate-In Date, Stuffing Date, Movement Date, and Loaded Gate-Out Date as milestones occur.',
      'Review auto-calculated Empty Ground Days and Loaded Ground Days against Company Settings free-day rules.',
      'Pull container rows directly into H&T Bills and Tax Invoices.',
    ],
    validations: [
      'Free empty and loaded ground days configured in Company Settings are applied consistently during calculation.',
    ],
    tips: ['Keep container dates current so detention and ground-rent billing stays accurate.'],
  },
  {
    id: 'carting',
    number: 6,
    title: 'Carting Details',
    category: 'Operations',
    roles: 'Admin, Account Manager, Billing, Operator',
    summary: 'Logs Shipping Bill (SB) carting records including SB No, SB Date, packages, carting weight, CFS area, carting/stuffing dates, cargo descriptions, storage days, and vehicle numbers.',
    icon: ClipboardList,
    steps: [
      'Click + Add Carting Entry to record incoming export cargo.',
      'Enter Shipping Bill Number, SB Date, Packages, Carting Weight, Area, Vehicle No, and Cargo Description.',
      'Update Stuffing Date once cargo is stuffed into the assigned container.',
      'Reference saved SB details inside the H&T Bill Shipping Bill Details table.',
    ],
    validations: [
      'Numeric fields (packages, weights, storage days) validate cleanly before saving.',
    ],
    tips: ['Accurate carting entries make the two-table H&T invoice layout fast to prepare with zero manual typos.'],
  },
  {
    id: 'charges',
    number: 7,
    title: 'Charges & Rates',
    category: 'Financial',
    roles: 'Admin, Account Manager, Billing',
    summary: 'Global Charge Master defining standard logistics service descriptions, HSN/SAC codes, billing units, default GST rates, and baseline default rates used across billing forms.',
    icon: BadgePercent,
    steps: [
      'Browse the shared global charge presets (including H&T haulage, ground rent, handling, and documentation services).',
      'Click + Add Charge to create a new service line or Edit to update a default rate, HSN/SAC code, or GST rate.',
      'Use Search and Category filters to quickly verify standard SAC codes and tax percentages.',
      'Toggle a charge inactive if you want to retire it from new invoice pickers without breaking older bills.',
    ],
    validations: [
      'Historical saved invoices retain their billed rates even if global Charge Master defaults are updated later.',
    ],
    tips: ['You can adjust any individual line rate directly inside an invoice form when a specific shipment needs custom pricing.'],
  },
  {
    id: 'invoices',
    number: 8,
    title: 'Invoices & Billing (All 6 Formats + Proforma)',
    category: 'Financial',
    roles: 'Admin, Account Manager, Billing, Viewer (Read-only)',
    summary: 'Unified register and creation workspace for Tax Invoice (TI), H&T Bill (HT), Proforma Bill (PI, H&T subtype), Empty Container Bill (EC), Credit Note (CN), Forwarding Bill (FWD), and Clearance Bill (CLR).',
    icon: FileText,
    steps: [
      'Click + Create on any of the 6 format cards (Tax Invoice, Empty Container, Credit Note, H&T Bill, Forwarding Bill, Clearance Bill). For Proforma, choose H&T Bill and switch Subtype to Proforma.',
      'Verify Invoice Date (controls the automatic sequence period, e.g., MSK/HT0001/Dec26), Party, Bill Type, Copy Type (Original for Recipient / Duplicate for Supplier), Line, Port of Loading, and Port of Discharge.',
      'Enter Container Details, Shipping Bill Details (for H&T), Warai vehicle entries (for Tax Invoice), charge lines, and optional Remarks below Amount in Words.',
      'Save as Draft while reviewing, or Finalize to issue the bill with a scannable QR verification code (non-Tax Invoice formats where applicable).',
      'Use View, Print, PDF (Download), Open PDF (launches external PDF viewer with a freshly generated copy), Email, or Copy to Duplicate as Draft.',
      'To discard an unissued Draft, click Delete Draft. For an issued/finalized bill, use Void / Cancel with a mandatory reason (payments must be reversed first).',
    ],
    validations: [
      'Each bill type increments its own concurrency-safe sequence based on the invoice date and Company Settings numbering rule.',
      'Unissued DRAFT bills can be deleted permanently and immediately disappear from Dashboard metrics.',
      'FINALIZED/issued bills cannot be permanently deleted; they must be Voided/Cancelled to preserve audit history and prevent number reuse.',
      'Download PDF and Open PDF always invoke the same authoritative PDF generator so external viewers match the latest invoice layout.',
    ],
    tips: ['Always use Open PDF from the register or detail page to verify the freshly generated A4 layout before printing or emailing.'],
  },
  {
    id: 'payments',
    number: 9,
    title: 'Payment Register',
    category: 'Financial',
    roles: 'Admin, Account Manager, Billing',
    summary: 'Records customer receipts against active invoices (full, partial, multi-invoice batch, TDS deductions), tracks payment modes and UTR references, and supports safe payment reversals.',
    icon: CreditCard,
    steps: [
      'Click + Record Payment and choose the Party and target invoice(s).',
      'Enter Receipt Amount, TDS Amount (if deducted), Payment Mode (NEFT/RTGS/UPI/Cheque), Payment Date, and Reference/UTR No.',
      'Submit to automatically update invoice Paid Amount, Balance Amount, and payment status badge (PAID / PARTIAL).',
      'If a payment was entered in error, use Reverse with a reason so the invoice balance restores cleanly and the reversal stays audited.',
    ],
    validations: [
      'Overpayment beyond invoice balance is blocked unless explicitly reconciled.',
      'Invoices with active POSTED payments cannot be voided until those payments are reversed.',
    ],
    tips: ['Voiding becomes available automatically once all active POSTED payments on an invoice are reversed.'],
  },
  {
    id: 'reports',
    number: 10,
    title: 'Reports & Ledgers',
    category: 'Financial',
    roles: 'Admin, Account Manager, Billing, Viewer',
    summary: 'Provides Party Outstanding summaries, Invoice & Collection Registers, GST breakdowns, and Ageing analytics exportable for accounting reconciliation.',
    icon: BarChart3,
    steps: [
      'Select the required report tab (Outstanding Summary, Party Ledger, GST Register, or Collections).',
      'Filter by Date Range, Financial Year, or Party.',
      'Export or print the filtered report for monthly CA/GST reconciliation.',
    ],
    validations: [
      'Voided/cancelled invoices are excluded from active receivable totals while remaining traceable in audit views.',
    ],
    tips: ['Reconcile your Party Ledger against the Payment Register at month-end before filing GST returns.'],
  },
  {
    id: 'users',
    number: 11,
    title: 'User Management',
    category: 'Administration',
    roles: 'Admin Only',
    summary: 'Manages staff accounts, role-based access control (ADMIN, ACCOUNT_MANAGER, BILLING, DATA_ENTRY, VIEWER), password resets, and active/inactive access toggles.',
    icon: ShieldCheck,
    steps: [
      'Open User Management and click + Add User.',
      'Enter Full Name, Email / Username, secure Password, and assign the minimum required Role.',
      'Deactivate departing users instead of deleting them so past audit trails keep accurate actor attribution.',
    ],
    validations: [
      'Only ADMIN users can create, modify, or deactivate user accounts.',
      'At least one active ADMIN account must remain enabled to prevent lockout.',
    ],
    tips: ['Assign DATA_ENTRY to yard/carting staff and ACCOUNT_MANAGER or BILLING to accounts personnel.'],
  },
  {
    id: 'settings',
    number: 12,
    title: 'Company Settings & Invoice Numbering',
    category: 'Administration',
    roles: 'Admin Only',
    summary: 'Configures official MSK branding, logos, authorized signature, GSTIN/PAN/TAN, bank details, free ground-rent days, default tax rates, standard Terms & Conditions, and per-bill-type invoice numbering rules.',
    icon: Settings,
    steps: [
      'Update Company Information, phone number, bank remittance details, and authorized signature image (transparent PNG recommended).',
      'In Invoice Numbering Format, configure Prefix, Code, Separators, Sequence Digits, Period Format (e.g., Dec26, DEC26, FY), and Reset cadence separately for all 6 bill types plus Proforma.',
      'Change the Preview Date picker to confirm how upcoming months (e.g., Jan27) will number before clicking Save Configuration.',
      'Set Free Empty/Loaded Ground Days and default CGST/SGST rates used for new invoices.',
    ],
    validations: [
      'Changing numbering rules affects only newly created bills; existing finalized invoice numbers are never altered.',
      'Saved signature and bank changes immediately appear on freshly generated PDFs and print previews.',
    ],
    tips: ['Use Reset Defaults inside the numbering panel anytime to return all bill formats to MSK/<code>0001/Dec26.'],
  },
  {
    id: 'updates',
    number: 13,
    title: 'Software Updates',
    category: 'System',
    roles: 'All Desktop Users',
    summary: 'Built-in desktop software updater accessible from the Sidebar footer button or Company Settings. Displays installed version, available release notes, download progress, integrity check, and safe Restart to Update.',
    icon: RefreshCw,
    steps: [
      'Click Check for Updates at the bottom of the left sidebar (or inside Company Settings).',
      'If a new version is available, review the structured What’s New summary (New Features, Improvements, Bug Fixes, Important Changes).',
      'Click Download Update and wait for progress to reach 100% and integrity verification to finish.',
      'Click Restart to Update — the app closes cleanly, installs the new version, and relaunches automatically with all data preserved.',
    ],
    validations: [
      'Installed version always reflects the packaged desktop application version.',
      'Once updated, checking again confirms "Your software is up to date." with no repeat downloads.',
    ],
    tips: ['Company settings, parties, invoices, payments, and history are never erased during a software update.'],
  },
];

export const HelpGuidePage: React.FC = () => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [expandedId, setExpandedId] = useState<string>('invoices');
  const [openingPdf, setOpeningPdf] = useState(false);
  const [pdfMessage, setPdfMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const filteredModules = useMemo(() => {
    const q = search.trim().toLowerCase();
    return GUIDE_MODULES.filter((mod) => {
      if (categoryFilter !== 'ALL' && mod.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        mod.title.toLowerCase().includes(q) ||
        mod.summary.toLowerCase().includes(q) ||
        mod.steps.some((s) => s.toLowerCase().includes(q)) ||
        mod.validations.some((v) => v.toLowerCase().includes(q))
      );
    });
  }, [search, categoryFilter]);

  const handleOpenManualPdf = async (downloadMode: boolean) => {
    setOpeningPdf(true);
    setPdfMessage(null);
    try {
      const pdfUrl = window.location.protocol === 'file:'
        ? './docs/MSK_Logistics_ERP_User_Guide.pdf'
        : '/docs/MSK_Logistics_ERP_User_Guide.pdf';
      const res = await fetch(pdfUrl, { cache: 'no-store' });
      if (!res.ok) {
        throw new Error('The offline PDF manual is not bundled in this build yet.');
      }
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (!downloadMode && typeof window !== 'undefined' && typeof window.electronAPI?.openPdfBuffer === 'function') {
        const opened = await window.electronAPI.openPdfBuffer(bytes, 'MSK_Logistics_ERP_User_Guide.pdf');
        if (!opened?.success) {
          throw new Error(opened?.error || 'Could not launch PDF viewer.');
        }
        setPdfMessage({ type: 'success', text: 'Opened MSK Logistics ERP User Guide PDF in your PDF viewer.' });
        return;
      }
      const blob = new Blob([bytes], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      if (downloadMode) {
        const a = document.createElement('a');
        a.href = url;
        a.download = 'MSK_Logistics_ERP_User_Guide.pdf';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => window.URL.revokeObjectURL(url), 10_000);
        setPdfMessage({ type: 'success', text: 'Downloaded MSK Logistics ERP User Guide PDF.' });
      } else {
        window.open(url, '_blank', 'noopener,noreferrer');
        setTimeout(() => window.URL.revokeObjectURL(url), 60_000);
      }
    } catch (err: any) {
      setPdfMessage({ type: 'error', text: err?.message || 'Unable to load PDF user guide.' });
    } finally {
      setOpeningPdf(false);
    }
  };

  return (
    <div className="space-y-5 max-w-6xl mx-auto" data-testid="help-guide-page">
      {/* Header Banner */}
      <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-[#0F294A] text-white flex items-center justify-center shadow-md shrink-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900 tracking-tight">
              MSK Logistics ERP — Software Guide &amp; Help
            </h1>
            <p className="text-xs text-slate-500 mt-1 max-w-2xl">
              Step-by-step operating manual covering all 13 ERP modules, invoice numbering, all 6 bill formats plus Proforma, Draft vs Void rules, permissions, and desktop software updates.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={openingPdf}
            onClick={() => handleOpenManualPdf(false)}
            data-testid="help-open-pdf-btn"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F294A] hover:bg-[#183c6b] text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Open PDF Manual</span>
          </button>
          <button
            type="button"
            disabled={openingPdf}
            onClick={() => handleOpenManualPdf(true)}
            data-testid="help-download-pdf-btn"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download PDF Manual</span>
          </button>
        </div>
      </div>

      {pdfMessage && (
        <div
          className={`flex items-center gap-2 px-4 py-3 rounded-xl border text-xs font-semibold ${
            pdfMessage.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {pdfMessage.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{pdfMessage.text}</span>
        </div>
      )}

      {/* Search & Category Filter */}
      <div className="bg-white p-4 rounded-xl border border-slate-200/90 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search workflows, permissions, invoice numbering..."
            className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-red-500 focus:bg-white text-slate-900"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {['ALL', 'Operations', 'Financial', 'Administration', 'System'].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                categoryFilter === cat
                  ? 'bg-red-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
              }`}
            >
              {cat === 'ALL' ? 'All Modules (13)' : cat}
            </button>
          ))}
        </div>
      </div>

      {/* Quick Reference Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-red-600">Standard Invoice Numbering</span>
          <p className="font-mono font-bold text-[#0F294A] text-sm">MSK/HT0001/Dec26</p>
          <p className="text-[11px] text-slate-500">Codes: TI, HT, EC, CN, FWD, CLR, PI. Configurable per bill type in Company Settings.</p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Draft vs Issued Lifecycle</span>
          <p className="font-bold text-slate-900 text-sm">Delete Draft · Void Issued</p>
          <p className="text-[11px] text-slate-500">Unissued drafts delete cleanly. Finalized bills use Void/Cancel with reason to keep audit history.</p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700">Keyboard Shortcut</span>
          <p className="font-mono font-bold text-slate-900 text-sm">Ctrl + K</p>
          <p className="text-[11px] text-slate-500">Instantly search GSTINs, Parties, Invoices, Jobs, Containers, or Shipping Lines.</p>
        </div>
      </div>

      {/* Module Accordions */}
      <div className="space-y-2.5">
        {filteredModules.map((mod) => {
          const Icon = mod.icon;
          const isOpen = expandedId === mod.id || Boolean(search.trim());
          return (
            <div key={mod.id} className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden">
              <button
                type="button"
                onClick={() => setExpandedId(expandedId === mod.id ? '' : mod.id)}
                className="w-full flex items-center justify-between gap-3 px-4 py-3.5 hover:bg-slate-50/70 transition-colors cursor-pointer text-left"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#EEF3F8] border border-slate-200 text-[#0F294A] flex items-center justify-center shrink-0 font-bold text-xs">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                        {String(mod.number).padStart(2, '0')}
                      </span>
                      <span className="font-bold text-sm text-slate-900">{mod.title}</span>
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                        {mod.category}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5">{mod.roles}</p>
                  </div>
                </div>
                {isOpen ? (
                  <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                )}
              </button>

              {isOpen && (
                <div className="px-4 sm:px-5 pb-4 pt-1 border-t border-slate-100 space-y-3 text-xs">
                  <p className="text-slate-600 leading-relaxed">{mod.summary}</p>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="bg-slate-50/80 rounded-lg p-3.5 border border-slate-200/70">
                      <h3 className="font-bold text-slate-900 mb-2">Step-by-Step Workflow</h3>
                      <ol className="list-decimal list-inside space-y-1.5 text-slate-700 leading-relaxed">
                        {mod.steps.map((step, i) => (
                          <li key={i}>{step}</li>
                        ))}
                      </ol>
                    </div>
                    <div className="space-y-3">
                      <div className="bg-amber-50/60 rounded-lg p-3.5 border border-amber-200/70">
                        <h3 className="font-bold text-amber-950 mb-1.5">Business Rules &amp; Validations</h3>
                        <ul className="list-disc list-inside space-y-1 text-amber-900 leading-relaxed">
                          {mod.validations.map((val, i) => (
                            <li key={i}>{val}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="bg-emerald-50/60 rounded-lg p-3.5 border border-emerald-200/70">
                        <h3 className="font-bold text-emerald-950 mb-1.5">Operational Tips</h3>
                        <ul className="list-disc list-inside space-y-1 text-emerald-900 leading-relaxed">
                          {mod.tips.map((tip, i) => (
                            <li key={i}>{tip}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

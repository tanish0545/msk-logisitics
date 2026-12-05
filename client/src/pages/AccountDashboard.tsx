import React, { useState, useEffect } from 'react';
import {
  FileText,
  CreditCard,
  TrendingUp,
  AlertCircle,
  Printer,
  ArrowRight,
  Eye,
  CheckCircle2,
  Clock,
  Landmark,
  Building2,
  IndianRupee,
  Receipt,
  Users,
  ShieldCheck,
  BarChart3,
} from 'lucide-react';
import { api } from '../services/api';
import { StatCard } from '../components/common/StatCard';
import { Badge } from '../components/common/Badge';
import { Invoice } from '../types/index';
import { formatCurrencyWithSymbol } from '../utils/currency';

interface AccountDashboardProps {
  onOpenInvoiceWizard?: () => void;
  onViewInvoice: (id: string) => void;
  onPrintInvoice: (inv: Invoice) => void;
  onNavigateTab: (tab: string) => void;
}

export const AccountDashboard: React.FC<AccountDashboardProps> = ({
  onOpenInvoiceWizard,
  onViewInvoice,
  onPrintInvoice,
  onNavigateTab,
}) => {
  const [stats, setStats] = useState<any>(null);
  const [outstandingData, setOutstandingData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [dashData, outData] = await Promise.all([
          api.getDashboardStats(),
          api.getPartyOutstanding(),
        ]);
        setStats(dashData);
        setOutstandingData(outData || []);
      } catch (e) {
        console.error('Failed to load accounts dashboard data:', e);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  const totalOutstanding = stats?.outstandingAmount ?? 0;
  const recentInvoices: Invoice[] = stats?.recentInvoices || [];

  return (
    <div className="space-y-6 pb-12 animate-fade-in">
      {/* ========================================================
          1. COMPACT HERO BANNER — ACCOUNTS & FINANCIAL OPERATIONS
          ======================================================== */}
      <div className="relative overflow-hidden rounded-2xl border border-[#DCE6F1] bg-white shadow-xs p-4 sm:p-5 select-none">
        {/* Subtle Financial Ledger Vector Lines Background SVG */}
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none opacity-25 z-0"
          viewBox="0 0 800 200"
          fill="none"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M 20 130 Q 240 30 460 90 T 780 70"
            stroke="#94A3B8"
            strokeWidth="1.2"
            strokeDasharray="4 4"
          />
          <path
            d="M 60 160 Q 300 100 540 140 T 790 120"
            stroke="#CBD5E1"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
          <circle cx="200" cy="90" r="3" fill="#94A3B8" />
          <circle cx="380" cy="65" r="3" fill="#94A3B8" />
          <circle cx="580" cy="85" r="3" fill="#94A3B8" />
          <circle cx="380" cy="65" r="6" fill="#ED1C24" fillOpacity="0.2" />
          <circle cx="380" cy="65" r="2.5" fill="#ED1C24" />
        </svg>

        <div className="relative z-10 flex flex-col gap-3.5">
          {/* Top Row: Title & Subtitle on Left, Compact Right Visual */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              {/* Eyebrow */}
              <div className="flex items-center gap-2">
                <span className="w-4 h-[2.5px] bg-[#ED1C24] rounded-full inline-block shrink-0" />
                <span className="text-[10px] sm:text-[11px] font-black uppercase tracking-[0.22em] text-[#062746]">
                  ACCOUNTS & FINANCIAL OPERATIONS
                </span>
              </div>

              {/* Main Heading */}
              <h1 className="text-xl sm:text-2xl lg:text-[26px] font-heading font-black tracking-tight text-[#062746] uppercase leading-tight">
                <span className="text-[#ED1C24]">MSK FINANCIAL</span> & BILLING
              </h1>

              {/* Subtitle & Tagline */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5">
                <p className="text-xs sm:text-[13px] font-semibold text-[#102B4E] leading-normal">
                  Accurate Invoicing <span className="text-[#ED1C24] mx-1 font-bold">•</span> Swift Remittances <span className="text-[#ED1C24] mx-1 font-bold">•</span> GST Compliance
                </p>
                <div className="flex items-center gap-1.5 text-xs text-slate-600 italic font-serif shrink-0">
                  <span className="font-semibold text-[#102B4E]">Audited Billing,</span>
                  <span className="text-[#ED1C24] font-bold">Guaranteed Ledger</span>
                  <Landmark className="w-3.5 h-3.5 text-[#ED1C24] inline shrink-0" />
                </div>
              </div>
            </div>

            {/* Compact Right Visual (Significantly reduced, capped height, non-intrusive) */}
            <div className="hidden md:flex items-center gap-3 shrink-0">
              <div className="relative h-16 lg:h-20 w-36 lg:w-48 rounded-xl overflow-hidden border border-[#DCE6F1] shadow-2xs group">
                <img
                  src="/images/trusted-logistics-partner.png"
                  alt="MSK Financial Logistics"
                  className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
                  loading="eager"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent pointer-events-none" />
                <div className="absolute bottom-1.5 left-2 right-2 flex items-center justify-between text-white text-[9px] font-bold pointer-events-none">
                    <span className="flex items-center gap-1">
                      <ShieldCheck className="w-3 h-3 text-emerald-400 shrink-0" />
                      GST Audited
                    </span>
                    <span className="text-sky-300 font-mono">GST Billing</span>
                </div>
              </div>
            </div>
          </div>

          {/* Middle Row: 4 Compact Quick-Action Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 pt-0.5">
            {/* Card 1: GST Invoicing */}
            <div
              onClick={onOpenInvoiceWizard}
              className="flex items-center gap-2.5 p-2 rounded-xl bg-slate-50/70 hover:bg-white border border-[#E2E8F0] hover:border-red-300 shadow-2xs transition-all cursor-pointer group"
            >
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#ED1C24] text-white flex items-center justify-center shrink-0 shadow-2xs group-hover:scale-105 transition-transform">
                <FileText className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-[#102B4E] leading-tight truncate">
                  GST Invoicing
                </p>
                <p className="text-[10px] text-slate-500 font-medium truncate">
                  Standard & HT Bills
                </p>
              </div>
            </div>

            {/* Card 2: Payment Remittances */}
            <div
              onClick={() => onNavigateTab('payments')}
              className="flex items-center gap-2.5 p-2 rounded-xl bg-slate-50/70 hover:bg-white border border-[#E2E8F0] hover:border-blue-300 shadow-2xs transition-all cursor-pointer group"
            >
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#0284C7] text-white flex items-center justify-center shrink-0 shadow-2xs group-hover:scale-105 transition-transform">
                <CreditCard className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-[#102B4E] leading-tight truncate">
                  Payment Remittances
                </p>
                <p className="text-[10px] text-slate-500 font-medium truncate">
                  Bank & RTGS Receipts
                </p>
              </div>
            </div>

            {/* Card 3: Outstanding Dues */}
            <div
              onClick={() => onNavigateTab('reports')}
              className="flex items-center gap-2.5 p-2 rounded-xl bg-slate-50/70 hover:bg-white border border-[#E2E8F0] hover:border-amber-300 shadow-2xs transition-all cursor-pointer group"
            >
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#F59E0B] text-white flex items-center justify-center shrink-0 shadow-2xs group-hover:scale-105 transition-transform">
                <Clock className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-[#102B4E] leading-tight truncate">
                  Outstanding Dues
                </p>
                <p className="text-[10px] text-slate-500 font-medium truncate">
                  Aging & Recovery Ledger
                </p>
              </div>
            </div>

            {/* Card 4: Credit Notes */}
            <div
              onClick={() => onNavigateTab('invoices')}
              className="flex items-center gap-2.5 p-2 rounded-xl bg-slate-50/70 hover:bg-white border border-[#E2E8F0] hover:border-emerald-300 shadow-2xs transition-all cursor-pointer group"
            >
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#10B981] text-white flex items-center justify-center shrink-0 shadow-2xs group-hover:scale-105 transition-transform">
                <Receipt className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-[#102B4E] leading-tight truncate">
                  Credit Notes
                </p>
                <p className="text-[10px] text-slate-500 font-medium truncate">
                  TDS & Adjustments
                </p>
              </div>
            </div>
          </div>

          {/* Primary Payment Shortcut (Header hosts global Search & Create Invoice) */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              onClick={() => onNavigateTab('payments')}
              className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs transition-all active:scale-95 inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              title="Record customer remittance"
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>Record Payment</span>
            </button>
          </div>
        </div>
      </div>

      {/* Financial Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="TOTAL OUTSTANDING DUES"
          value={formatCurrencyWithSymbol(totalOutstanding)}
          icon={IndianRupee}
          variant="amber"
          accentBorder="amber"
          subtext="Pending across all parties"
          onClick={() => onNavigateTab('payments')}
        />
        <StatCard
          title="INVOICES THIS MONTH"
          value={stats?.invoicesThisMonth ?? 0}
          icon={FileText}
          variant="red"
          accentBorder="red"
          subtext={formatCurrencyWithSymbol(stats?.thisMonthBilling ?? 0)}
          onClick={() => onNavigateTab('invoices')}
        />
        <StatCard
          title="ACTIVE BILLING PARTIES"
          value={stats?.totalParties ?? 0}
          icon={Users}
          variant="blue"
          accentBorder="blue"
          subtext="Registered corporate clients"
          onClick={() => onNavigateTab('parties')}
        />
        <StatCard
          title="COLLECTIONS (THIS MONTH)"
          value={formatCurrencyWithSymbol(stats?.thisMonthCollections ?? 0)}
          icon={TrendingUp}
          variant="emerald"
          accentBorder="emerald"
          subtext="Bank & RTGS receipts verified"
          onClick={() => onNavigateTab('payments')}
        />
      </div>

      {/* Two Column Layout: Top Outstanding Parties & Recent Invoices */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Top Outstanding Parties (5 Cols) */}
        <div className="lg:col-span-5 bg-white rounded-2xl p-5 shadow-sm border border-slate-200 flex flex-col">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Outstanding by Party</h2>
              <p className="text-[11px] text-slate-500">Highest pending receivables</p>
            </div>
            <button
              onClick={() => onNavigateTab('payments')}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1 cursor-pointer"
            >
              <span>View All</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="mt-3 divide-y divide-slate-100 flex-1 overflow-y-auto max-h-[360px]">
            {loading ? (
              <div className="py-8 text-center text-xs text-slate-400">Loading party balances...</div>
            ) : outstandingData.filter((item) => (item.netOutstanding ?? item.balanceDue ?? item.outstandingAmount ?? 0) > 0).length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">No pending party receivables.</div>
            ) : (
              outstandingData
                .filter((item) => (item.netOutstanding ?? item.balanceDue ?? item.outstandingAmount ?? 0) > 0)
                .slice(0, 6)
                .map((item, idx) => (
                  <div key={item.partyId || idx} className="py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 px-2 rounded-lg transition-colors">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-800 truncate">{item.partyName || item.legalName}</p>
                      <p className="text-[10px] text-slate-500">{item.gstin || 'GST Unspecified'}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-mono font-bold text-amber-700">
                        {formatCurrencyWithSymbol(item.netOutstanding ?? item.balanceDue ?? item.outstandingAmount ?? 0)}
                      </p>
                      <span className="text-[9px] font-semibold text-slate-400">
                        {item.invoiceCount || item.unpaidCount || 0} bills
                      </span>
                    </div>
                  </div>
                ))
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 mt-auto">
            <button
              onClick={() => onNavigateTab('payments')}
              className="w-full py-2 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-xl border border-slate-200 transition-colors"
            >
              Record Payment against Dues →
            </button>
          </div>
        </div>

        {/* Recent Tax Invoices & Finalized Bills (7 Cols) */}
        <div className="lg:col-span-7 bg-white rounded-2xl p-5 shadow-sm border border-slate-200 flex flex-col">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Recent Generated Invoices</h2>
              <p className="text-[11px] text-slate-500">Tax invoices, credit notes & H&T bills</p>
            </div>
            <button
              onClick={() => onNavigateTab('invoices')}
              className="text-xs font-semibold text-red-600 hover:text-red-700 inline-flex items-center gap-1 cursor-pointer"
            >
              <span>All Invoices</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="mt-3 divide-y divide-slate-100 flex-1 overflow-y-auto max-h-[360px]">
            {loading ? (
              <div className="py-8 text-center text-xs text-slate-400">Loading recent invoices...</div>
            ) : recentInvoices.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">No invoices created yet.</div>
            ) : (
              recentInvoices.slice(0, 6).map((inv) => (
                <div key={inv.id} className="py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 px-2 rounded-lg transition-colors">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-900">{inv.invoiceNumber}</span>
                      <Badge variant={inv.status === 'PAID' ? 'emerald' : inv.status === 'PARTIALLY_PAID' ? 'amber' : 'red'}>
                        {inv.status}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-slate-600 truncate mt-0.5">{inv.party?.legalName || 'N/A'}</p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <p className="text-xs font-mono font-bold text-slate-900">
                        {formatCurrencyWithSymbol(inv.grandTotal)}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        {new Date(inv.invoiceDate).toLocaleDateString('en-IN')}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => onViewInvoice(inv.id)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                        title="View Invoice Details"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => onPrintInvoice(inv)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors"
                        title="Print PDF"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 mt-auto flex items-center justify-between text-xs text-slate-500">
            <span>Showing latest {Math.min(6, recentInvoices.length)} billing records</span>
            <button
              onClick={onOpenInvoiceWizard}
              className="font-semibold text-red-600 hover:text-red-700"
            >
              + Create New Invoice
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

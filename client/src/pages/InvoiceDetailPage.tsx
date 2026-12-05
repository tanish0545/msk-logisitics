import React, { useState, useEffect } from 'react';
import {
  Printer,
  Download,
  Mail,
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  Loader2,
} from 'lucide-react';
import { api } from '../services/api';
import { Invoice } from '../types/index';
import { Modal } from '../components/common/Modal';
import { EmailSendModal } from '../components/email/EmailSendModal';
import { InvoicePrintView } from '../components/invoice/InvoicePrintView';
import { getCurrencySymbol, formatCurrency } from '../utils/currency';

interface InvoiceDetailPageProps {
  invoiceId: string;
  onBack: () => void;
  onPrint: (inv: Invoice) => void;
}

export const InvoiceDetailPage: React.FC<InvoiceDetailPageProps> = ({
  invoiceId,
  onBack,
  onPrint,
}) => {
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [loading, setLoading] = useState(true);
  const [isPayModalOpen, setIsPayModalOpen] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payMode, setPayMode] = useState('NEFT/RTGS');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [recordingPay, setRecordingPay] = useState(false);

  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const handleDownloadPdf = async () => {
    if (!invoice || downloadingPdf) return;
    setDownloadingPdf(true);
    try {
      await api.downloadInvoicePdf(invoice.id, invoice.invoiceNumber);
    } catch (err: any) {
      alert(err.message || 'Failed to download PDF. Please try again.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const fetchInvoice = async () => {
    setLoading(true);
    try {
      const invData = await api.getInvoice(invoiceId);
      setInvoice(invData);
      if (invData) {
        setPayAmount(String(invData.balanceAmount));
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInvoice();
  }, [invoiceId]);

  const handleFinalize = async () => {
    if (!invoice) return;
    try {
      await api.finalizeInvoice(invoice.id);
      fetchInvoice();
    } catch (e: any) {
      alert(e.message);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoice) return;
    setRecordingPay(true);
    try {
      await api.recordPayment({
        invoiceId: invoice.id,
        amount: parseFloat(payAmount) || 0,
        paymentMode: payMode,
        referenceNumber: payRef,
        notes: payNotes,
      });
      setIsPayModalOpen(false);
      fetchInvoice();
    } catch (e: any) {
      alert(e.message);
    } finally {
      setRecordingPay(false);
    }
  };

  const formatCurr = (n: number | null | undefined) => formatCurrency(n, invoice?.currency);
  const currSymbol = getCurrencySymbol(invoice?.currency);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-400">
        <Loader2 className="w-6 h-6 animate-spin text-red-600 mr-2" />
        <span>Loading Invoice...</span>
      </div>
    );
  }

  if (!invoice) {
    return (
      <div className="bg-white p-10 text-center rounded-xl border border-slate-200">
        <p className="text-slate-600">Invoice not found.</p>
        <button onClick={onBack} className="text-xs text-red-600 font-semibold mt-2 hover:underline">
          Go Back
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Top Action Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors"
        >
          <ArrowLeft className="w-4 h-4 text-red-600" />
          <span>Back to Invoices</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {invoice.status === 'DRAFT' && (
            <button
              onClick={handleFinalize}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 shadow-2xs transition-colors"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Finalize Invoice</span>
            </button>
          )}

          {invoice.balanceAmount > 0 && invoice.status !== 'CANCELLED' && (
            <button
              onClick={() => setIsPayModalOpen(true)}
              className="flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-700 shadow-2xs transition-colors"
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>Record Payment ({currSymbol}{formatCurr(invoice.balanceAmount)})</span>
            </button>
          )}

          <button
            onClick={handleDownloadPdf}
            disabled={downloadingPdf}
            className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-2xs transition-colors disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-red-600" />
            <span>{downloadingPdf ? 'Downloading...' : 'Download PDF'}</span>
          </button>

          <button
            onClick={() => onPrint(invoice)}
            className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-2xs transition-colors"
          >
            <Printer className="w-3.5 h-3.5 text-slate-600" />
            <span>Print A4</span>
          </button>

          <button
            onClick={() => setEmailModalOpen(true)}
            className="flex items-center gap-1.5 rounded-lg bg-red-50 border border-red-200 text-red-800 px-3.5 py-2 text-xs font-bold hover:bg-red-100 transition-colors"
          >
            <Mail className="w-3.5 h-3.5 text-red-600" />
            <span>Email PDF</span>
          </button>
        </div>
      </div>

      {/* Unified Master Invoice Renderer across ALL 6 Invoice Types */}
      <InvoicePrintView invoice={invoice} onClose={() => {}} displayMode="inline" />

      {/* Payment Modal */}
      <Modal
        isOpen={isPayModalOpen}
        onClose={() => setIsPayModalOpen(false)}
        title={`Record Payment for ${invoice.invoiceNumber}`}
        subtitle={`Outstanding Balance: ${currSymbol} ${formatCurr(invoice.balanceAmount)}`}
        maxWidth="md"
      >
        <form onSubmit={handleRecordPayment} className="space-y-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Payment Amount ({currSymbol}) <span className="text-rose-500">*</span>
            </label>
            <input
              type="number"
              required
              min="1"
              max={invoice.balanceAmount}
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              className="w-full rounded border border-slate-300 p-2 text-sm font-bold text-slate-900"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Payment Mode</label>
            <select
              value={payMode}
              onChange={(e) => setPayMode(e.target.value)}
              className="w-full rounded border border-slate-300 p-2 bg-white"
            >
              <option value="NEFT/RTGS">NEFT / RTGS</option>
              <option value="UPI">UPI</option>
              <option value="Cheque">Cheque</option>
              <option value="Net Banking">Net Banking</option>
              <option value="Cash">Cash</option>
            </select>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">UTR / Cheque / Reference No</label>
            <input
              type="text"
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
              placeholder="e.g. HDFCR98231049281"
              className="w-full rounded border border-slate-300 p-2 font-mono"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Notes</label>
            <textarea
              rows={2}
              value={payNotes}
              onChange={(e) => setPayNotes(e.target.value)}
              placeholder="Bank remittance comments..."
              className="w-full rounded border border-slate-300 p-2"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsPayModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={recordingPay}
              className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-red-600 text-white font-bold hover:bg-red-700 disabled:opacity-50"
            >
              {recordingPay ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CreditCard className="w-3.5 h-3.5" />}
              <span>Confirm Payment</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Email Modal */}
      <EmailSendModal
        isOpen={emailModalOpen}
        onClose={() => setEmailModalOpen(false)}
        invoice={invoice}
        templateId="format-1"
        onSuccess={() => fetchInvoice()}
      />
    </div>
  );
};

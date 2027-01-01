import React, { useState, useEffect } from 'react';
import {
  Printer,
  Download,
  ExternalLink,
  Mail,
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  Loader2,
  XCircle,
  RotateCcw,
  Hash,
  FileClock,
} from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Invoice } from '../types/index';
import { Modal } from '../components/common/Modal';
import { EmailSendModal } from '../components/email/EmailSendModal';
import { InvoicePrintView } from '../components/invoice/InvoicePrintView';
import { CorrectInvoiceNumberModal } from '../components/invoice/CorrectInvoiceNumberModal';
import { getCurrencySymbol, formatCurrency } from '../utils/currency';
import { resolveInvoiceFormat } from '../utils/invoiceFormat';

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
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const canVoid = user?.role === 'ADMIN' || user?.role === 'ACCOUNT_MANAGER';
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
  const [openingPdf, setOpeningPdf] = useState(false);
  const [voidModalOpen, setVoidModalOpen] = useState(false);
  const [voidReason, setVoidReason] = useState('');
  const [voiding, setVoiding] = useState(false);
  const [voidError, setVoidError] = useState<string | null>(null);
  const [correctNoModalOpen, setCorrectNoModalOpen] = useState(false);
  const [correctionBanner, setCorrectionBanner] = useState<{ text: string; warning?: string | null } | null>(null);
  const [downloadingDocId, setDownloadingDocId] = useState<string | null>(null);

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

  const handleOpenPdf = async () => {
    if (!invoice || openingPdf) return;
    setOpeningPdf(true);
    try {
      await api.openInvoicePdf(invoice.id, invoice.invoiceNumber);
    } catch (err: any) {
      alert(err.message || 'Failed to open PDF externally. Please try again.');
    } finally {
      setOpeningPdf(false);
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
      window.dispatchEvent(new CustomEvent('msk:invoices-updated'));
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
      window.dispatchEvent(new CustomEvent('msk:invoices-updated'));
      window.dispatchEvent(new CustomEvent('msk:payments-updated'));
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

  const handleVoidSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoice || voidReason.trim().length < 3) {
      setVoidError('Please enter a valid cancellation reason (at least 3 characters).');
      return;
    }
    setVoiding(true);
    setVoidError(null);
    try {
      await api.cancelInvoice(invoice.id, voidReason.trim());
      setVoidModalOpen(false);
      setVoidReason('');
      window.dispatchEvent(new CustomEvent('msk:invoices-updated'));
      await fetchInvoice();
    } catch (err: any) {
      setVoidError(err?.message || 'Failed to void invoice.');
    } finally {
      setVoiding(false);
    }
  };

  const handleRestoreVoid = async () => {
    if (!invoice || !isAdmin) return;
    setVoiding(true);
    try {
      await api.restoreInvoice(invoice.id, 'Restored by Admin from Invoice Detail');
      window.dispatchEvent(new CustomEvent('msk:invoices-updated'));
      await fetchInvoice();
    } catch (err: any) {
      alert(err?.message || 'Failed to restore invoice.');
    } finally {
      setVoiding(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Top Action Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-red-600" />
            <span>Back to Invoices</span>
          </button>
          <span className="font-mono font-bold text-xs px-2.5 py-0.5 rounded bg-slate-100 text-slate-900 border border-slate-200" data-testid="detail-invoice-number">
            {invoice.invoiceNumber}
          </span>
          {isAdmin && invoice.status !== 'CANCELLED' && (
            <button
              type="button"
              onClick={() => setCorrectNoModalOpen(true)}
              data-testid="detail-edit-inv-no-btn"
              className="flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-[#0F294A] hover:bg-blue-100 transition-colors cursor-pointer"
              title="Manually Edit / Correct Invoice Number (Admin)"
            >
              <Hash className="w-3 h-3 text-blue-700" />
              <span>Edit Invoice No.</span>
            </button>
          )}
          <span className="px-2.5 py-0.5 rounded text-[10.5px] font-bold uppercase bg-red-50 text-red-700 border border-red-200">
            {resolveInvoiceFormat(invoice).label}
          </span>
          {invoice.status === 'CANCELLED' && (
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
              VOID / CANCELLED
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {invoice.status === 'DRAFT' && (
            <button
              onClick={handleFinalize}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 shadow-2xs transition-colors cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Finalize Invoice</span>
            </button>
          )}

          {invoice.balanceAmount > 0 && invoice.status !== 'CANCELLED' && (
            <button
              onClick={() => setIsPayModalOpen(true)}
              className="flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-700 shadow-2xs transition-colors cursor-pointer"
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>Record Payment ({currSymbol}{formatCurr(invoice.balanceAmount)})</span>
            </button>
          )}

          <button
            onClick={handleOpenPdf}
            disabled={openingPdf}
            data-testid="detail-open-pdf-btn"
            className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-2xs transition-colors disabled:opacity-50 cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5 text-[#0F294A]" />
            <span>{openingPdf ? 'Opening...' : 'Open PDF'}</span>
          </button>

          <button
            onClick={handleDownloadPdf}
            disabled={downloadingPdf}
            data-testid="detail-download-pdf-btn"
            className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-2xs transition-colors disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-red-600" />
            <span>{downloadingPdf ? 'Downloading...' : 'Download PDF'}</span>
          </button>

          <button
            onClick={() => onPrint(invoice)}
            className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-2xs transition-colors cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-slate-600" />
            <span>Print A4</span>
          </button>

          <button
            onClick={() => setEmailModalOpen(true)}
            className="flex items-center gap-1.5 rounded-lg bg-red-50 border border-red-200 text-red-800 px-3.5 py-2 text-xs font-bold hover:bg-red-100 transition-colors cursor-pointer"
          >
            <Mail className="w-3.5 h-3.5 text-red-600" />
            <span>Email PDF</span>
          </button>

          {canVoid && invoice.status !== 'CANCELLED' && (invoice.paidAmount || 0) <= 0 && (
            <button
              onClick={() => {
                setVoidReason('');
                setVoidError(null);
                setVoidModalOpen(true);
              }}
              className="flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 transition-colors cursor-pointer"
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>Void Invoice</span>
            </button>
          )}

          {isAdmin && invoice.status === 'CANCELLED' && (
            <button
              onClick={handleRestoreVoid}
              disabled={voiding}
              className="flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-100 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restore Void</span>
            </button>
          )}
        </div>
      </div>

      {correctionBanner && (
        <div
          data-testid="detail-correction-banner"
          className="no-print bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 text-xs text-emerald-900 space-y-1"
        >
          <div className="flex items-center justify-between gap-2 font-semibold">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{correctionBanner.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setCorrectionBanner(null)}
              className="underline text-[11px] opacity-80 hover:opacity-100 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
          {correctionBanner.warning && (
            <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5 mt-1">
              {correctionBanner.warning}
            </p>
          )}
        </div>
      )}

      {/* Unified Master Invoice Renderer (Responsive horizontal container for mobile screens) */}
      <div className="w-full overflow-x-auto pb-2">
        <div className="min-w-[740px] lg:min-w-0">
          <InvoicePrintView invoice={invoice} onClose={() => {}} displayMode="inline" />
        </div>
      </div>

      {/* Document History (Active + Superseded Historical PDFs) */}
      {Array.isArray((invoice as any).documents) && (invoice as any).documents.length > 0 && (
        <div className="no-print bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden" data-testid="invoice-document-history">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800 uppercase tracking-wide">
              <FileClock className="w-4 h-4 text-[#0F294A]" />
              <span>Document History ({(invoice as any).documents.length})</span>
            </div>
            <span className="text-[11px] text-slate-500">Original PDFs are preserved when invoice numbers are corrected.</span>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {(invoice as any).documents.map((doc: any) => (
              <div key={doc.id} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-bold text-slate-900">{doc.fileName}</span>
                    {doc.superseded ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                        SUPERSEDED
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                        CURRENT
                      </span>
                    )}
                  </div>
                  <p className="text-[10.5px] text-slate-500 mt-0.5">
                    {new Date(doc.createdAt).toLocaleString()} · {(Number(doc.fileSize || 0) / 1024).toFixed(1)} KB
                    {doc.superseded && doc.metadata?.replacementInvoiceNumber
                      ? ` · Replaced by ${doc.metadata.replacementInvoiceNumber}${doc.metadata?.correctionReason ? ` (${doc.metadata.correctionReason})` : ''}`
                      : ''}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!doc.fileExists || downloadingDocId === doc.id}
                  onClick={async () => {
                    setDownloadingDocId(doc.id);
                    try {
                      await api.downloadInvoiceDocumentPdf(invoice.id, doc.id, doc.fileName);
                    } catch (err: any) {
                      alert(err?.message || 'Historical PDF file is not available.');
                    } finally {
                      setDownloadingDocId(null);
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  {downloadingDocId === doc.id ? 'Downloading...' : (doc.fileExists ? 'Download Snapshot' : 'Unavailable')}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <Modal
        isOpen={voidModalOpen}
        onClose={() => !voiding && setVoidModalOpen(false)}
        title={`Void Invoice ${invoice.invoiceNumber}`}
        subtitle="Provide a mandatory reason to cancel this invoice."
        maxWidth="md"
      >
        <form onSubmit={handleVoidSubmit} className="space-y-4 text-xs">
          {voidError && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800">{voidError}</div>
          )}
          <div>
            <label className="block font-bold text-slate-700 mb-1">Cancellation Reason *</label>
            <textarea
              rows={3}
              required
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              className="w-full rounded-lg border border-slate-300 p-2.5 text-xs"
              placeholder="Enter reason for voiding this invoice..."
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setVoidModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={voiding || voidReason.trim().length < 3}
              className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold disabled:opacity-50"
            >
              {voiding ? 'Voiding...' : 'Confirm Void'}
            </button>
          </div>
        </form>
      </Modal>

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

      {/* Admin Invoice Number Correction Modal */}
      <CorrectInvoiceNumberModal
        isOpen={correctNoModalOpen}
        onClose={() => setCorrectNoModalOpen(false)}
        invoice={invoice as any}
        onSuccess={(res) => {
          setInvoice(res.invoice);
          setCorrectionBanner({
            text: `Invoice number updated from ${res.previousInvoiceNumber} to ${res.invoiceNumber}.${res.supersededDocumentCount > 0 ? ` ${res.supersededDocumentCount} earlier PDF(s) preserved as Superseded.` : ''}${res.pdfRegenerated ? ' Fresh PDF generated.' : ''}`,
            warning: res.linkedCreditNoteWarning,
          });
        }}
      />
    </div>
  );
};

import React, { useState, useEffect } from 'react';
import { AlertCircle, CheckCircle2, Hash, Loader2, ShieldAlert } from 'lucide-react';
import { Modal } from '../common/Modal';
import { api } from '../../services/api';
import { Invoice } from '../../types/index';
import { resolveInvoiceFormat } from '../../utils/invoiceFormat';

interface CorrectInvoiceNumberModalProps {
  isOpen: boolean;
  onClose: () => void;
  invoice: Pick<Invoice, 'id' | 'invoiceNumber' | 'status' | 'billType'> & { subtype?: string | null; notes?: string | null; documents?: any[] };
  onSuccess: (result: {
    previousInvoiceNumber: string;
    invoiceNumber: string;
    supersededDocumentCount: number;
    pdfRegenerated: boolean;
    linkedCreditNoteWarning?: string | null;
    invoice: Invoice & { documents?: any[] };
  }) => void;
}

export const CorrectInvoiceNumberModal: React.FC<CorrectInvoiceNumberModalProps> = ({
  isOpen,
  onClose,
  invoice,
  onSuccess,
}) => {
  const [newNumber, setNewNumber] = useState('');
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isFinalizedOrPrinted =
    invoice.status !== 'DRAFT' ||
    (Array.isArray(invoice.documents) && invoice.documents.length > 0);

  useEffect(() => {
    if (isOpen) {
      setNewNumber(invoice.invoiceNumber || '');
      setReason('');
      setConfirmed(false);
      setError(null);
    }
  }, [isOpen, invoice.id, invoice.invoiceNumber]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newNumber.trim();
    if (!cleaned) {
      setError('Invoice number cannot be blank.');
      return;
    }
    if (cleaned === invoice.invoiceNumber) {
      setError('Enter a different invoice number from the current value.');
      return;
    }
    if (isFinalizedOrPrinted && reason.trim().length < 3) {
      setError('Please enter a correction reason (at least 3 characters).');
      return;
    }
    if (isFinalizedOrPrinted && !confirmed) {
      setError('Please check the confirmation box before correcting a finalized or printed bill.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const res = await api.correctInvoiceNumber(invoice.id, {
        newInvoiceNumber: cleaned,
        reason: reason.trim() || 'Admin manual invoice number correction',
        confirmCorrection: isFinalizedOrPrinted ? confirmed : true,
      });
      onSuccess(res);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to update invoice number. Your input was kept so you can retry.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !saving && onClose()}
      title="Edit / Correct Invoice Number"
      subtitle={`Bill Format: ${resolveInvoiceFormat(invoice as any).label} · Status: ${invoice.status}`}
      maxWidth="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        {error && (
          <div
            data-testid="correct-inv-no-error"
            className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2 font-medium"
          >
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
          <div>
            <p className="text-[10.5px] uppercase tracking-wide text-slate-500 font-semibold">Current Invoice Number</p>
            <p className="font-mono font-bold text-sm text-slate-900 mt-0.5" data-testid="current-inv-no-label">
              {invoice.invoiceNumber}
            </p>
          </div>
          <span className="px-2.5 py-1 rounded text-[10.5px] font-bold bg-white border border-slate-200 text-slate-700">
            {invoice.status}
          </span>
        </div>

        <div>
          <label className="block font-bold text-slate-700 mb-1">
            Corrected Invoice Number <span className="text-rose-500">*</span>
          </label>
          <div className="relative">
            <Hash className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              required
              maxLength={64}
              value={newNumber}
              onChange={(e) => setNewNumber(e.target.value)}
              data-testid="new-inv-no-input"
              placeholder="Enter corrected invoice number (any valid custom format)"
              className="w-full rounded-lg border border-slate-300 pl-8 pr-3 py-2 text-xs font-mono font-bold text-slate-900"
            />
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            Manual numbers do not have to match the automatic template. Prefix, code, sequence, period, and separators can all be adjusted. Duplicates are blocked automatically, and future auto-sequences reconcile upward when matching the configured format.
          </p>
        </div>

        {isFinalizedOrPrinted && (
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-950 space-y-1.5">
            <div className="flex items-center gap-1.5 font-bold">
              <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
              <span>Controlled Finalized / Printed Bill Correction</span>
            </div>
            <p className="text-[11px] leading-relaxed">
              The previous PDF and original number remain preserved in <strong>Document History</strong> marked as <strong>Superseded</strong>. A fresh PDF with the new number is generated immediately. Payment links and QR verification remain intact (linked by internal ID). No emails or WhatsApp messages are resent automatically.
            </p>
          </div>
        )}

        <div>
          <label className="block font-bold text-slate-700 mb-1">
            Correction Reason {isFinalizedOrPrinted && <span className="text-rose-500">*</span>}
          </label>
          <textarea
            rows={2}
            required={isFinalizedOrPrinted}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            data-testid="inv-no-reason-input"
            placeholder="e.g. Incorrect month suffix / sequence typo on issued bill"
            className="w-full rounded-lg border border-slate-300 p-2.5 text-xs"
          />
        </div>

        {isFinalizedOrPrinted && (
          <label className="flex items-start gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              data-testid="inv-no-confirm-checkbox"
              className="mt-0.5 rounded border-slate-300"
            />
            <span className="text-[11px] text-slate-800 leading-snug">
              I confirm correcting this invoice number from <strong className="font-mono">{invoice.invoiceNumber}</strong> to{' '}
              <strong className="font-mono">{newNumber.trim() || '...'}</strong> and preserving the earlier document as historical evidence in the audit log.
            </span>
          </label>
        )}

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            data-testid="save-corrected-inv-no-btn"
            className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold disabled:opacity-50 cursor-pointer"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
            <span>{saving ? 'Updating & Regenerating PDF...' : 'Save Corrected Number'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
};

import React, { useState, useEffect } from 'react';
import { Mail, Send, CheckCircle2, AlertCircle, Loader2, FileText, Info, RefreshCw, Check } from 'lucide-react';
import { api } from '../../services/api';
import { Invoice, BillFormatId, BILL_FORMAT_SLOTS } from '../../types/index';
import { resolveInvoiceFormat } from '../../utils/invoiceFormat';
import { Modal } from '../common/Modal';
import { Badge } from '../common/Badge';

interface EmailSendModalProps {
  isOpen: boolean;
  onClose: () => void;
  invoice: Invoice;
  templateId?: BillFormatId;
  onSuccess?: () => void;
}

export const getInvoiceTypeLabel = (billType?: string, invoice?: Partial<Invoice>): string => {
  if (invoice) {
    return resolveInvoiceFormat(invoice).emailLabel;
  }
  return resolveInvoiceFormat({ billType: billType as any }).emailLabel;
};

export const EmailSendModal: React.FC<EmailSendModalProps> = ({
  isOpen,
  onClose,
  invoice,
  templateId = 'format-1',
  onSuccess,
}) => {
  const [recipientEmail, setRecipientEmail] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [ccEmail, setCcEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [customMessage, setCustomMessage] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState<BillFormatId>(templateId);
  const [saveToPartyMaster, setSaveToPartyMaster] = useState(false);
  const [sending, setSending] = useState(false);
  const [emailStatus, setEmailStatus] = useState<{ configured: boolean; provider: string; fromEmail: string } | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'warning' | 'error'; text: string; details?: any } | null>(null);

  const invoiceTypeLabel = getInvoiceTypeLabel(invoice.billType, invoice);

  useEffect(() => {
    if (!isOpen) {
      setStatusMsg(null);
      return;
    }
    api.getEmailStatus().then(setEmailStatus).catch(() => setEmailStatus(null));

    // Auto-populate from party saved details
    const partyEmail = invoice.party?.email || '';
    const partyName = invoice.party?.contactPerson || invoice.party?.legalName || invoice.billToName;
    setRecipientEmail(partyEmail);
    setRecipientName(partyName || '');
    setCcEmail('');
    // Subject specification: [Invoice Type] – Invoice [Invoice Number] – MSK Logistics Solution
    setSubject(`${invoiceTypeLabel} – Invoice ${invoice.invoiceNumber} – MSK Logistics Solution`);
    setCustomMessage(`Please find attached the official ${invoiceTypeLabel} for your container movement and logistics services.`);
    setSelectedTemplate(templateId);
    setSaveToPartyMaster(!partyEmail);
    setStatusMsg(null);
  }, [isOpen, invoice, templateId]);

  const validateEmail = (val: string) => {
    const re = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
    return re.test(val.trim());
  };

  const handleSend = async () => {
    if (sending) return;

    if (!recipientEmail.trim()) {
      setStatusMsg({ type: 'error', text: 'Please enter a valid recipient email address.' });
      return;
    }

    if (!validateEmail(recipientEmail)) {
      setStatusMsg({ type: 'error', text: `"${recipientEmail}" is not a valid email address format.` });
      return;
    }

    if (ccEmail.trim() && !validateEmail(ccEmail)) {
      setStatusMsg({ type: 'error', text: `CC address "${ccEmail}" is not a valid email address.` });
      return;
    }

    setSending(true);
    setStatusMsg(null);

    try {
      // 1. Optionally save/update party email to Party Master
      const targetPartyId = invoice.partyId || invoice.party?.id;
      if (saveToPartyMaster && targetPartyId && recipientEmail.trim() !== invoice.party?.email) {
        try {
          await api.updateParty(targetPartyId, { email: recipientEmail.trim() });
          if (invoice.party) {
            invoice.party.email = recipientEmail.trim();
          }
        } catch (partyErr) {
          console.warn('[EmailSendModal] Could not update party master email:', partyErr);
        }
      }

      // 2. Dispatch invoice email with PDF attachment
      const res = await api.sendInvoiceEmail(invoice.id, {
        recipientEmail: recipientEmail.trim(),
        recipientName: recipientName.trim(),
        ccEmail: ccEmail.trim() || undefined,
        subject: subject.trim(),
        customMessage: customMessage.trim() || undefined,
        templateId: selectedTemplate,
      });

      if (res?.isMock) {
        setStatusMsg({
          type: 'warning',
          text:
            res.notice ||
            'Email provider is not configured on the server yet (Sandbox mode). The PDF was verified but NOT sent externally.',
          details: res,
        });
      } else {
        setStatusMsg({
          type: 'success',
          text: `${invoiceTypeLabel} PDF successfully sent from ${emailStatus?.fromEmail || 'info@msklogisticsolution.com'} to ${recipientEmail.trim()}.`,
          details: res,
        });
        if (onSuccess) onSuccess();
      }
    } catch (err: any) {
      setStatusMsg({
        type: 'error',
        text: err?.message || 'Failed to dispatch email. Please check network/service status.',
      });
    } finally {
      setSending(false);
    }
  };

  const activeSlot = BILL_FORMAT_SLOTS.find((s) => s.id === selectedTemplate);
  const pdfFilename = `${invoiceTypeLabel.replace(/[\s&]+/g, '_')}_${invoice.invoiceNumber.replace(/[\/\\]/g, '_')}.pdf`;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Email ${invoiceTypeLabel} PDF`}
      maxWidth="md"
    >
      <div className="space-y-4 text-xs">
        {emailStatus && !emailStatus.configured && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 border border-amber-300 text-amber-900">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">Live Email Delivery Not Configured</span>
              <p className="text-[11px] text-amber-800 mt-0.5">
                Outgoing email from <strong>{emailStatus.fromEmail}</strong> requires a verified email provider configured on the backend server. Sending now runs in Sandbox preview only (no external email is transmitted).
              </p>
            </div>
          </div>
        )}
        {/* Missing Email in Party Master Alert */}
        {!invoice.party?.email ? (
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800">
            <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">No saved email in Party Master</span>
              <p className="text-[11px] text-amber-700 mt-0.5">
                The selected party <strong>{invoice.billToName}</strong> does not have an email saved on file. You can enter the recipient email below and optionally save it to Party Master for future invoices.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between p-2.5 rounded-lg bg-blue-50/70 border border-blue-200/80 text-blue-900 text-[11.5px]">
            <div className="flex items-center gap-2">
              <Mail className="w-4 h-4 text-blue-600" />
              <span>
                Party Master Email: <strong className="font-mono">{invoice.party.email}</strong>
              </span>
            </div>
            <span className="text-[10.5px] text-blue-600 font-medium">Auto-populated</span>
          </div>
        )}

        {/* Invoice Summary Card */}
        <div className="flex items-center justify-between p-3 rounded-xl border border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-red-100 text-red-700 rounded-lg">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-slate-900 text-xs flex items-center gap-2">
                <span>{invoice.invoiceNumber}</span>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-200 text-slate-700">
                  {invoiceTypeLabel}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Billed To: <span className="font-semibold text-slate-700">{invoice.billToName}</span>
              </div>
            </div>
          </div>
          <div className="text-right">
            <div className="text-xs font-bold text-red-600">
              {invoice.currency === 'USD' ? '$' : '₹'}{' '}
              {invoice.grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
            <Badge variant="green">PDF Attachment Ready</Badge>
          </div>
        </div>

        {/* Form Inputs */}
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Recipient Email <span className="text-red-500">*</span>
            </label>
            <input
              type="email"
              value={recipientEmail}
              onChange={(e) => setRecipientEmail(e.target.value)}
              placeholder="e.g. accounts@clientcompany.com"
              className="w-full text-xs rounded-lg border border-slate-300 p-2.5 focus:border-red-500 focus:ring-1 focus:ring-red-500 outline-none"
            />
            {/* Save to Party Master Checkbox */}
            {(invoice.partyId || invoice.party?.id) && (
              <label className="flex items-center gap-2 mt-1.5 cursor-pointer select-none text-[11px] text-slate-600 hover:text-slate-800">
                <input
                  type="checkbox"
                  checked={saveToPartyMaster}
                  onChange={(e) => setSaveToPartyMaster(e.target.checked)}
                  className="rounded border-slate-300 text-red-600 focus:ring-red-500 w-3.5 h-3.5"
                />
                <span>Save this email to Party Master for future invoices</span>
              </label>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Recipient Contact Name
              </label>
              <input
                type="text"
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                placeholder="e.g. Finance Head / Mr. Sharma"
                className="w-full text-xs rounded-lg border border-slate-300 p-2.5 focus:border-red-500 focus:ring-1 focus:ring-red-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                CC Email (Optional)
              </label>
              <input
                type="email"
                value={ccEmail}
                onChange={(e) => setCcEmail(e.target.value)}
                placeholder="e.g. logistics@clientcompany.com"
                className="w-full text-xs rounded-lg border border-slate-300 p-2.5 focus:border-red-500 focus:ring-1 focus:ring-red-500 outline-none"
              />
            </div>
          </div>

          {(!invoice.billType || invoice.billType === 'STANDARD') && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Invoice Layout
              </label>
              <select
                value={selectedTemplate}
                onChange={(e) => setSelectedTemplate(e.target.value as BillFormatId)}
                className="w-full text-xs rounded-lg border border-slate-300 p-2.5 bg-white font-medium focus:border-red-500 focus:ring-1 focus:ring-red-500 outline-none"
              >
                {BILL_FORMAT_SLOTS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.referenceTag})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Subject Line
            </label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full text-xs rounded-lg border border-slate-300 p-2.5 font-medium focus:border-red-500 focus:ring-1 focus:ring-red-500 outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Custom Message (Optional)
            </label>
            <textarea
              rows={3}
              value={customMessage}
              onChange={(e) => setCustomMessage(e.target.value)}
              placeholder="Add any specific payment reminders, container instructions, or remarks..."
              className="w-full text-xs rounded-lg border border-slate-300 p-2.5 focus:border-red-500 focus:ring-1 focus:ring-red-500 outline-none"
            />
          </div>
        </div>

        {/* Attached File Preview */}
        <div className="p-2.5 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="w-4 h-4 text-red-600 shrink-0" />
            <span className="font-mono text-slate-800 truncate" title={pdfFilename}>
              {pdfFilename}
            </span>
          </div>
          <span className="text-[11px] text-slate-500 shrink-0 ml-2">
            {!invoice.billType || invoice.billType === 'STANDARD'
              ? activeSlot?.name.split(' (')[0]
              : 'Official PDF Format'}
          </span>
        </div>

        {/* Status Alert */}
        {statusMsg && (
          <div
            className={`p-3 rounded-lg border flex items-start gap-2.5 text-xs ${
              statusMsg.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : statusMsg.type === 'warning'
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            {statusMsg.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className={`w-4 h-4 shrink-0 mt-0.5 ${statusMsg.type === 'warning' ? 'text-amber-600' : 'text-rose-600'}`} />
            )}
            <div className="flex-1">
              <p className="font-semibold">{statusMsg.text}</p>
              {statusMsg.details && (
                <p className="text-[11px] text-slate-600 mt-0.5 font-mono">
                  Message ID: {statusMsg.details.messageId} | Status: {statusMsg.details.status}
                </p>
              )}
            </div>
          </div>
        )}

        {/* Modal Actions */}
        <div className="flex items-center justify-between pt-3 border-t border-slate-200">
          <div>
            {statusMsg?.type === 'error' && (
              <span className="text-[11px] text-rose-600 font-medium">
                Sending failed. You may retry without losing your details.
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 font-medium text-xs transition-colors"
            >
              {statusMsg?.type === 'success' ? 'Close' : 'Cancel'}
            </button>
            <button
              type="button"
              onClick={handleSend}
              disabled={sending || !recipientEmail.trim()}
              className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold text-xs shadow-xs disabled:opacity-50 transition-colors cursor-pointer"
            >
              {sending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Dispatching Email...</span>
                </>
              ) : statusMsg?.type === 'error' ? (
                <>
                  <RefreshCw className="w-4 h-4" />
                  <span>Retry Sending</span>
                </>
              ) : statusMsg?.type === 'success' ? (
                <>
                  <Send className="w-4 h-4" />
                  <span>Send Again</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>Send Invoice Email</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
};

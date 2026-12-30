import React, { useEffect, useState, useRef } from 'react';
import QRCode from 'qrcode';
import {
  X,
  Printer,
  Download,
  CheckCircle,
  ExternalLink,
  Copy,
  Check,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react';
import { Invoice } from '../../types/index';
import { formatCurrency, numberToWords } from '../../utils/currency';
import { InvoiceWatermark } from '../common/InvoiceWatermark';
import { StandardInvoiceHeader } from '../common/StandardInvoiceHeader';
import {
  MSK_COMPANY_NAME,
} from '../../constants/company';
import { api } from '../../services/api';

interface CreditNotePrintViewProps {
  invoice: Invoice;
  isOpen: boolean;
  onClose: () => void;
  companySettings?: any;
  displayMode?: 'modal' | 'inline';
}

export const CreditNotePrintView: React.FC<CreditNotePrintViewProps> = ({
  invoice,
  isOpen,
  onClose,
  companySettings,
  displayMode = 'modal',
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const printContainerRef = useRef<HTMLDivElement>(null);

  // Construct verification URL
  const verifyToken = invoice.verificationToken;
  const origin = window.location.origin;
  const isLocal = origin.includes('localhost') || origin.includes('127.0.0.1');
  const base = isLocal ? 'https://msk-logisticsolution-erp.vercel.app' : origin;
  const verifyUrl = verifyToken
    ? `${base}/bills/${verifyToken}.pdf`
    : `${base}/invoices`;

  // Generate QR code
  useEffect(() => {
    if (!isOpen) return;
    QRCode.toDataURL(verifyUrl, {
      width: 360,
      margin: 2,
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => setQrDataUrl(url))
      .catch((err) => console.error('Failed to generate QR code data URL:', err));
  }, [isOpen, verifyUrl]);

  const [downloading, setDownloading] = useState(false);

  // Handle Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPdf = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      await api.downloadInvoicePdf(invoice.id, invoice.invoiceNumber);
    } catch (err: any) {
      alert(err.message || 'Failed to download Credit Note PDF. Please try again.');
    } finally {
      setDownloading(false);
    }
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(verifyUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  const formatDate = (dateVal?: Date | string | null) => {
    if (!dateVal) return '-';
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return '-';
    return d.toLocaleDateString('en-GB'); // DD/MM/YYYY
  };

  // Company info from settings or defaults
  const compName = companySettings?.companyName || MSK_COMPANY_NAME;

  const party = invoice.party;
  const isInterState = invoice.isInterState;
  const curr = invoice.currency === 'USD' ? '$' : '₹';
  const taxableAmount = invoice.taxableAmount ?? invoice.subtotal ?? 0;
  const totalAmount = invoice.grandTotal ?? 0;
  const words = invoice.amountInWords || numberToWords(totalAmount, invoice.currency);

  const items = Array.isArray(invoice.items) ? invoice.items : [];
  const minCreditRows = 8;

  const sheetInner = (
    <div className="relative overflow-hidden w-full bg-white text-slate-900 font-sans border-2 border-[#0F294A] p-0 text-[10px] leading-tight min-h-[1040px] flex flex-col justify-between print:border-[#0F294A] print:p-0">
      {/* Subtle Centered Official MSK Logo Watermark (Behind all content) */}
      <InvoiceWatermark />
      <div className="relative z-10 flex flex-col flex-1 justify-between space-y-0">
        <div>
          {/* 1 & 2. Unified Master 3-Column Header & Document Title Banner */}
          <StandardInvoiceHeader
            settings={companySettings}
            documentTitle="CREDIT NOTE"
            qrDataUrl={qrDataUrl}
          />

          {/* 3. Credit Note Information Grid (4x2 Table) */}
          <div className="border-b-2 border-[#0F294A] grid grid-cols-4 divide-x divide-slate-300 text-[10px] bg-transparent">
            {/* Row 1 */}
            <div className="p-2 border-b border-slate-300 bg-[#EEF3F8]/40">
              <span className="text-slate-600 block text-[8.5px] uppercase font-bold">Credit Note No</span>
              <span className="font-bold text-[#DC2626] font-mono text-[11px] block mt-0.5">
                {invoice.invoiceNumber}
              </span>
            </div>
            <div className="p-2 border-b border-slate-300 bg-[#EEF3F8]/40">
              <span className="text-slate-600 block text-[8.5px] uppercase font-bold">Date of Issue</span>
              <span className="font-bold text-slate-900 block mt-0.5">
                {formatDate(invoice.issueDate || invoice.invoiceDate)}
              </span>
            </div>
            <div className="p-2 border-b border-slate-300 bg-[#EEF3F8]/40">
              <span className="text-slate-600 block text-[8.5px] uppercase font-bold">Original Invoice No</span>
              <span className="font-bold text-slate-900 font-mono block mt-0.5">
                {invoice.originalInvoiceNumber || ''}
              </span>
            </div>
            <div className="p-2 border-b border-slate-300 bg-[#EEF3F8]/40">
              <span className="text-slate-600 block text-[8.5px] uppercase font-bold">Original Invoice Date</span>
              <span className="font-bold text-slate-900 block mt-0.5">
                {invoice.originalInvoiceDate ? formatDate(invoice.originalInvoiceDate) : ''}
              </span>
            </div>

            {/* Row 2 */}
            <div className="p-2">
              <span className="text-slate-500 block text-[8.5px] uppercase font-semibold">Place of Supply</span>
              <span className="font-semibold text-slate-900 block mt-0.5">
                {invoice.placeOfSupply || (invoice.billToState ? `${invoice.billToState} (${invoice.billToStateCode || '27'})` : '')}
              </span>
            </div>
            <div className="p-2">
              <span className="text-slate-500 block text-[8.5px] uppercase font-semibold">Currency</span>
              <span className="font-bold text-slate-900 block mt-0.5">
                {invoice.currency || 'INR'}
              </span>
            </div>
            <div className="p-2">
              <span className="text-slate-500 block text-[8.5px] uppercase font-semibold">Reason for Credit</span>
              <span className="font-semibold text-slate-900 block mt-0.5 truncate" title={invoice.reasonForCredit || ''}>
                {invoice.reasonForCredit || ''}
              </span>
            </div>
            <div className="p-2">
              <span className="text-slate-500 block text-[8.5px] uppercase font-semibold">Status</span>
              <span className="inline-block mt-0.5 px-2 py-0.5 rounded text-[9px] font-bold uppercase bg-emerald-100 text-emerald-800 border border-emerald-300">
                {invoice.status || 'FINAL'}
              </span>
            </div>
          </div>

          {/* 4. Full-Width Recipient (BILL TO) */}
          <div className="border-b-2 border-[#0F294A] bg-transparent">
            <div className="bg-[#EEF3F8]/75 px-3 py-1.5 border-b border-slate-300 font-bold text-[10px] text-[#0F294A] uppercase tracking-wide flex justify-between items-center">
              <span>BILL TO (RECIPIENT CUSTOMER)</span>
              {invoice.originalInvoiceNumber ? (
                <span className="text-[9px] text-slate-600 font-medium">Original Invoice Ref: {invoice.originalInvoiceNumber}</span>
              ) : null}
            </div>
            <div className="p-3 text-[10.5px] grid grid-cols-1 md:grid-cols-2 gap-3 bg-transparent">
              <div className="space-y-1">
                <p className="font-bold text-slate-950 text-xs">
                  {party?.legalName || invoice.billToName || ''}
                </p>
                <p className="text-slate-700 whitespace-pre-line leading-relaxed">
                  {party?.address || party?.registeredAddress || invoice.billToAddress || ''}
                </p>
                {(party?.city || party?.pincode) && (
                  <p className="text-slate-600">
                    {party?.city || ''}{party?.city && party?.pincode ? ' | ' : ''}{party?.pincode ? `PIN: ${party.pincode}` : ''}
                  </p>
                )}
              </div>
              <div className="space-y-1 md:text-right">
                {(party?.gstin || invoice.billToGstin) ? (
                  <p className="text-slate-800 font-semibold">
                    GSTIN: <span className="font-mono font-bold text-slate-950 text-xs">{party?.gstin || invoice.billToGstin}</span>
                  </p>
                ) : null}
                {party?.pan ? (
                  <p className="text-slate-700">
                    PAN: <span className="font-mono font-bold">{party.pan}</span>
                  </p>
                ) : null}
                {(party?.state || invoice.billToState) ? (
                  <p className="text-slate-700">
                    State: <span className="font-semibold">{party?.state || invoice.billToState}</span>{' '}
                    {(party?.stateCode || invoice.billToStateCode) ? (
                      <>(Code: <span className="font-mono font-bold">{party?.stateCode || invoice.billToStateCode}</span>)</>
                    ) : null}
                  </p>
                ) : null}
              </div>
            </div>
          </div>
        </div>

        {/* 5. Credit Adjustment Table (6 Columns with Navy Header & Reserved Blank Rows) */}
        <div className="border-b-2 border-[#0F294A] overflow-hidden flex-1 bg-transparent">
          <table className="w-full text-left text-[10px] border-collapse invoice-table-repeat">
            <thead>
              <tr className="bg-[#0F294A] text-white divide-x divide-[#1e3f6b] font-bold text-[9px] tracking-wider uppercase">
                <th className="py-2 px-2 text-center w-10">Sr. No.</th>
                <th className="py-2 px-2.5 w-36">CONTAINER NO. &amp; SIZE</th>
                <th className="py-2 px-3">DESCRIPTION OF SERVICE ADJUSTMENT</th>
                <th className="py-2 px-3 text-right w-24">RATE ({invoice.currency || 'INR'})</th>
                <th className="py-2 px-2 text-center w-14">QTY</th>
                <th className="py-2 px-3 text-right w-28">CREDIT VALUE ({invoice.currency || 'INR'})</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300">
              {items.map((item: any, idx: number) => {
                const cNum = item.containerNumber || invoice.containers?.[idx]?.containerNumber || '';
                const cSize = item.containerSize || invoice.containers?.[idx]?.size || '';
                const containerLabel = cNum ? (cSize ? `${cNum} (${cSize})` : cNum) : '';

                return (
                  <tr key={idx} className={idx % 2 === 1 ? 'bg-[#EEF3F8]/45' : 'bg-transparent'}>
                    <td className="py-2 px-2 text-center text-slate-600 font-mono border-r border-slate-300">
                      {idx + 1}
                    </td>
                    <td className="py-2 px-2.5 font-mono font-medium text-slate-800 border-r border-slate-300">
                      {containerLabel}
                    </td>
                    <td className="py-2 px-3 text-slate-900 border-r border-slate-300">
                      <p className="font-semibold">{item.description || ''}</p>
                      {item.notes && <p className="text-[9px] text-slate-500 mt-0.5">{item.notes}</p>}
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-slate-800 border-r border-slate-300">
                      {formatCurrency(item.rate, invoice.currency)}
                    </td>
                    <td className="py-2 px-2 text-center font-mono text-slate-800 border-r border-slate-300">
                      {item.quantity ?? 1}
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                      {formatCurrency(item.amount, invoice.currency)}
                    </td>
                  </tr>
                );
              })}

              {items.length < minCreditRows &&
                Array.from({ length: minCreditRows - items.length }).map((_, padIdx) => {
                  const stripeIdx = items.length + padIdx;
                  return (
                    <tr key={`pad-${padIdx}`} className={stripeIdx % 2 === 1 ? 'bg-[#EEF3F8]/35' : 'bg-transparent'}>
                      <td className="py-2.5 px-2 border-r border-slate-300">&nbsp;</td>
                      <td className="py-2.5 px-2.5 border-r border-slate-300">&nbsp;</td>
                      <td className="py-2.5 px-3 border-r border-slate-300">&nbsp;</td>
                      <td className="py-2.5 px-3 border-r border-slate-300">&nbsp;</td>
                      <td className="py-2.5 px-2 border-r border-slate-300">&nbsp;</td>
                      <td className="py-2.5 px-3">&nbsp;</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>

        {/* 6. Summary & Signatory Section (Anchored at bottom) */}
        <div className="print-avoid-break">
          <div className="border-b-2 border-[#0F294A] grid grid-cols-12 divide-x-2 divide-[#0F294A] bg-transparent">
            {/* Left Column: Reason for Credit, Amount in Words & Notes */}
            <div className="col-span-7 p-3 flex flex-col justify-between space-y-2.5">
              {invoice.reasonForCredit || invoice.notes ? (
                <div className="p-2.5 rounded-md border border-[#CBD5E1] bg-[#EEF3F8]/70">
                  <span className="text-[9.5px] uppercase font-black text-[#0F294A] tracking-wider block">
                    REASON FOR CREDIT:
                  </span>
                  <p className="text-[11px] font-bold text-slate-950 mt-0.5 leading-snug">
                    {invoice.reasonForCredit || invoice.notes}
                  </p>
                </div>
              ) : null}

              <div>
                <span className="text-[9px] uppercase font-bold text-slate-600 tracking-wider block">
                  Total credit amount in words:
                </span>
                <p className="font-bold text-[9.5px] text-slate-950 uppercase mt-0.5 leading-snug">
                  {words}
                </p>
              </div>

              <div className="pt-1.5 border-t border-slate-300 min-h-[26px]" data-testid="print-remarks-section">
                <span className="text-[9px] uppercase font-black text-[#0F294A] tracking-tight block">
                  REMARKS:
                </span>
                <p className="text-[9px] text-slate-900 leading-snug whitespace-pre-wrap break-words min-h-[14px]">
                  {typeof (invoice as any).remarks === 'string' ? (invoice as any).remarks : ''}
                </p>
              </div>

              <div className="pt-2 border-t border-slate-300 text-[8.5px] text-slate-700 space-y-1">
                <p className="font-bold text-[#0F294A] uppercase tracking-wide">
                  NOTES &amp; STATUTORY COMPLIANCE:
                </p>
                <p className="leading-relaxed">
                  1. This Credit Note is issued in accordance with <strong>Section 34 of the CGST Act, 2017</strong>
                  {invoice.originalInvoiceNumber ? <> against Original Tax Invoice <strong>{invoice.originalInvoiceNumber}</strong></> : null}.
                </p>
                <p className="leading-relaxed">
                  2. Input Tax Credit (ITC) reversed shall be adjusted in relevant GSTR-1 and GSTR-3B monthly tax filings.
                </p>
                <p className="leading-relaxed">
                  3. All credit adjustments are subject to mutual reconciliation of operational accounts.
                </p>
              </div>
            </div>

            {/* Right Column: Tax Calculations & Signature */}
            <div className="col-span-5 flex flex-col justify-between">
              <div className="p-3 space-y-1.5 text-[10px]">
                <div className="flex justify-between items-center text-slate-800">
                  <span>Subtotal Taxable Amount:</span>
                  <span className="font-mono font-semibold">
                    {curr} {formatCurrency(taxableAmount, invoice.currency)}
                  </span>
                </div>

                {isInterState ? (
                  <div className="flex justify-between items-center text-[#0F294A] font-medium">
                    <span>Add: IGST ({invoice.igstRate || 18}%):</span>
                    <span className="font-mono font-bold">
                      {curr} {formatCurrency(invoice.igstAmount, invoice.currency)}
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="flex justify-between items-center text-[#0F294A] font-medium">
                      <span>Add: CGST ({invoice.cgstRate || 9}%):</span>
                      <span className="font-mono font-bold">
                        {curr} {formatCurrency(invoice.cgstAmount, invoice.currency)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center text-[#0F294A] font-medium">
                      <span>Add: SGST ({invoice.sgstRate || 9}%):</span>
                      <span className="font-mono font-bold">
                        {curr} {formatCurrency(invoice.sgstAmount, invoice.currency)}
                      </span>
                    </div>
                  </>
                )}

                {invoice.roundOff && Math.abs(invoice.roundOff) > 0.001 ? (
                  <div className="flex justify-between items-center text-slate-500 text-[9px]">
                    <span>Round Off:</span>
                    <span className="font-mono">
                      {curr} {formatCurrency(invoice.roundOff, invoice.currency)}
                    </span>
                  </div>
                ) : null}

                {/* Grand Total Bar */}
                <div className="pt-2 border-t-2 border-[#0F294A] flex justify-between items-center font-bold bg-[#EEF3F8]/70 px-2 py-1.5 -mx-1 rounded-xs">
                  <span className="text-[#0F294A] uppercase tracking-tight">TOTAL CREDIT VALUE:</span>
                  <span className="text-sm font-mono text-[#DC2626] font-black">
                    {curr} {formatCurrency(totalAmount, invoice.currency)}
                  </span>
                </div>
              </div>

              {/* Signatory Area */}
              <div className="border-t border-slate-300 p-2.5 text-center bg-[#EEF3F8]/45">
                <p className="font-bold text-[10px] text-[#0F294A]">
                  For {compName}
                </p>
                <div className="h-10 flex items-center justify-center">
                  {companySettings?.signatureUrl ? (
                    <img
                      src={companySettings.signatureUrl}
                      alt="Signature"
                      className="max-h-9 object-contain"
                    />
                  ) : (
                    <div className="w-32 border-b border-dashed border-slate-400 mt-5" />
                  )}
                </div>
                <p className="text-[9px] text-slate-600 pt-0.5 font-semibold">
                  Authorised Signatory
                </p>
              </div>
            </div>
          </div>

          <div className="px-3 py-1.5 text-[8.5px] text-slate-500 flex items-center justify-between bg-transparent">
            <span>
              Document Verification Ref: <strong className="font-mono text-slate-700">{verifyToken ? verifyToken.slice(0, 16).toUpperCase() : (invoice.invoiceNumber || '')}</strong>
            </span>
            <span className="font-mono">Page 1 of 1</span>
          </div>
        </div>
      </div>
    </div>
  );

  if (displayMode === 'inline') {
    return (
      <div
        ref={printContainerRef}
        className="bg-white text-slate-900 border border-slate-300 shadow-sm rounded-xl w-full p-6 sm:p-7 text-[11px] leading-tight font-sans space-y-3"
      >
        {sheetInner}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-xs flex justify-center p-0 sm:p-4 print:p-0 print:bg-white print:static">
      <div className="bg-slate-900 border border-slate-700/80 rounded-none sm:rounded-2xl w-full max-w-5xl h-full sm:h-[94vh] flex flex-col shadow-2xl overflow-hidden print:border-none print:shadow-none print:h-auto print:w-full">
        {/* Top Floating Control Bar - Sticky & Responsive */}
        <div className="bg-slate-900/95 border-b border-slate-800 px-3 sm:px-6 py-2.5 sm:py-3 flex flex-wrap items-center justify-between gap-2 no-print sticky top-0 z-10 backdrop-blur-md shrink-0">
          <div className="flex items-center gap-2 sm:gap-3">
            <span className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-full text-[11px] sm:text-xs font-semibold bg-red-500/10 text-red-400 border border-red-500/20">
              <ShieldCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span>Credit Note</span>
            </span>
            <span className="text-[11px] sm:text-xs text-slate-400 font-mono truncate max-w-[150px] sm:max-w-none">
              Ref: {invoice.invoiceNumber}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {verifyToken && (
              <button
                type="button"
                onClick={handleCopyLink}
                className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 text-slate-200 hover:bg-slate-700 hover:text-white transition-colors border border-slate-700"
                title="Copy Verification Link"
              >
                {copiedUrl ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Copy Verify URL</span>
                    <span className="sm:hidden">URL</span>
                  </>
                )}
              </button>
            )}

            <button
              onClick={handleDownloadPdf}
              disabled={downloading}
              className="flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 text-slate-100 hover:bg-slate-700 hover:text-white transition-colors border border-slate-700 shadow-xs disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5 text-red-400" />
              <span className="hidden sm:inline">{downloading ? 'Downloading...' : 'Download PDF'}</span>
              <span className="sm:hidden">{downloading ? '...' : 'PDF'}</span>
            </button>

            <button
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-3 sm:px-4 py-1.5 rounded-lg text-xs font-bold bg-red-600 text-white hover:bg-red-700 transition-colors shadow-sm"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print A4</span>
            </button>

            <button
              onClick={onClose}
              className="text-slate-400 hover:text-white hover:bg-slate-800 p-1.5 rounded-lg transition-colors ml-1"
              title="Close (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Printable Document Container with Independent Horizontal & Vertical Scroll */}
        <div className="flex-1 overflow-auto p-2 sm:p-6 md:p-8 flex justify-start sm:justify-center bg-slate-200/70 print:p-0 print:bg-white print:overflow-visible">
          {/* A4 Sheet with Exact Format Matching Reference (Preserves true A4 layout on all mobile viewports) */}
          <div
            ref={printContainerRef}
            className="bg-white text-slate-900 shadow-xl border border-slate-300 w-[794px] min-w-[760px] p-6 text-[11px] leading-tight print:shadow-none print:border-none print:p-2 print:max-w-none print:w-full print:min-w-0"
            style={{ minHeight: '1080px' }}
          >
            {sheetInner}
          </div>
        </div>
      </div>
    </div>
  );
};

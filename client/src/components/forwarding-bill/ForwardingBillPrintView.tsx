import React, { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import { Invoice, CompanySettings } from '../../types/index';
import { Printer, Download, Mail, X, ShieldCheck, Ship, Check } from 'lucide-react';
import { api } from '../../services/api';
import { formatCurrency, numberToIndianWords } from '../../utils/currency';
import { EmailSendModal } from '../email/EmailSendModal';
import { InvoiceWatermark } from '../common/InvoiceWatermark';
import { StandardInvoiceHeader } from '../common/StandardInvoiceHeader';
import {
  MSK_COMPANY_NAME,
  resolveStandardInvoiceTermsLines,
} from '../../constants/company';

interface ForwardingBillPrintViewProps {
  invoice: Invoice;
  isOpen?: boolean;
  onClose?: () => void;
  companySettings?: CompanySettings | null;
  displayMode?: 'modal' | 'inline';
}

export const ForwardingBillPrintView: React.FC<ForwardingBillPrintViewProps> = ({
  invoice,
  isOpen = true,
  onClose = () => {},
  companySettings,
  displayMode = 'modal',
}) => {
  const [settings, setSettings] = useState<CompanySettings | null>(companySettings || null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [isEmailOpen, setIsEmailOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!settings) {
      api.getSettings().then(setSettings).catch(() => {});
    }
  }, [settings]);

  // Generate QR code for direct PDF verification
  useEffect(() => {
    const token = invoice.verificationToken;
    const origin = window.location.origin;
    const isLocal = origin.includes('localhost') || origin.includes('127.0.0.1');
    const base = isLocal ? 'https://logistics-rouge-omega.vercel.app' : origin;
    const directPdfUrl = token ? `${base}/bills/${token}.pdf` : `${base}/invoices`;

    QRCode.toDataURL(directPdfUrl, {
      width: 360,
      margin: 2,
      color: { dark: '#000000', light: '#ffffff' },
      errorCorrectionLevel: 'M',
    })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [invoice.verificationToken]);

  if (!isOpen) return null;

  // Parse notes if they contain forwarding shipment metadata (tolerant of appended ERP tags)
  let meta: any = {};
  if (invoice.notes) {
    const rawNotes = String(invoice.notes).trim();
    try {
      meta = JSON.parse(rawNotes);
    } catch {
      const m = rawNotes.match(/^(\{[\s\S]*?\})(?:\r?\n\[|$)/);
      if (m?.[1]) {
        try { meta = JSON.parse(m[1]); } catch { meta = {}; }
      }
    }
  }

  // Company details
  const companyName = settings?.companyName || MSK_COMPANY_NAME;

  const bankName = settings?.bankName || 'ICICI Bank';
  const bankAccountNo = settings?.bankAccountNo || '574005000006';
  const bankIfsc = settings?.bankIfsc || 'ICIC0005740';
  const bankBranch = settings?.bankBranch || 'Dronagiri Node (Nhava Sheva)';

  const formatDate = (d: any) => {
    if (!d) return '';
    const date = new Date(d);
    if (isNaN(date.getTime())) return '';
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    return `${day}/${month}/${year}`;
  };

  // Shipment & Container Details (clean blanks when absent)
  const containerNo = meta.containerNo || invoice.containers?.[0]?.containerNumber || '';
  const containerSize = meta.containerSize || invoice.containers?.[0]?.size || '';
  const jobBookingNo = meta.jobBookingNo || invoice.sbNumbers || invoice.job?.jobNumber || '';
  const blAwbNo = meta.blAwbNo || invoice.mblHbl || '';
  const shippingLine = meta.shippingLine || '';
  const vesselVoyage = meta.vesselVoyage || invoice.vesselVoyage || '';
  const cfsPort = meta.cfsPort || invoice.portOfLoading || '';
  const vehicleNo = meta.vehicleNo || '';

  // Metadata
  const placeOfSupply = meta.placeOfSupply || (invoice.billToState ? `${invoice.billToState} (${invoice.billToStateCode || '27'})` : '');
  const supplyType = meta.supplyType || (invoice.isInterState ? 'Inter-state' : 'Intra-state');
  const reverseCharge = meta.reverseCharge || 'No';

  // Financials
  const taxableAmount = invoice.taxableAmount ?? 0;
  const isInterState = invoice.isInterState ?? false;
  const cgstAmount = invoice.cgstAmount ?? 0;
  const sgstAmount = invoice.sgstAmount ?? 0;
  const igstAmount = invoice.igstAmount ?? 0;
  const grandTotal = invoice.grandTotal ?? 0;
  const amountInWords = invoice.amountInWords || numberToIndianWords(grandTotal);
  const fwdItems = Array.isArray(invoice.items) ? invoice.items : [];
  const minFwdRows = Math.max(8, fwdItems.length);

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPdf = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      await api.downloadInvoicePdf(invoice.id, invoice.invoiceNumber);
    } catch (err: any) {
      console.error('PDF download error:', err);
      // Fallback direct url
      window.open(api.getInvoicePdfUrl(invoice.id, 'format-1', true), '_blank');
    } finally {
      setDownloading(false);
    }
  };

  const content = (
    <div className="relative overflow-hidden bg-white text-slate-900 border-2 border-[#0F294A] w-[794px] mx-auto p-0 font-sans shadow-xl min-h-[1040px] flex flex-col justify-between print:border-[#0F294A] print:shadow-none print:p-0 print:w-full print:max-w-none text-[10px]">
      {/* Centered Watermark */}
      <InvoiceWatermark />

      <div className="relative z-10 flex flex-col flex-1 justify-between space-y-0">
        <div>
          {/* MASTER 3-COLUMN HEADER + NAVY TITLE BANNER */}
          <StandardInvoiceHeader
            settings={settings}
            documentTitle="FREIGHT FORWARDING TAX INVOICE"
            qrDataUrl={qrDataUrl}
          />

          {/* METADATA GRID */}
          <div className="border-b-2 border-[#0F294A] text-[10px] bg-transparent">
            <div className="grid grid-cols-12 border-b border-slate-300 divide-x divide-slate-300 bg-[#EEF3F8]/60">
              <div className="col-span-2 px-2.5 py-1.5 font-bold text-[#0F294A]">Invoice No.</div>
              <div className="col-span-3 px-2.5 py-1.5 font-bold font-mono text-[#DC2626]">{invoice.invoiceNumber}</div>
              <div className="col-span-2 px-2.5 py-1.5 font-bold text-[#0F294A]">Invoice Date</div>
              <div className="col-span-2 px-2.5 py-1.5 font-medium text-slate-900">{formatDate(invoice.invoiceDate)}</div>
              <div className="col-span-1 px-2 py-1.5 font-bold text-[#0F294A]">Due Date</div>
              <div className="col-span-2 px-2.5 py-1.5 font-medium text-slate-900">{formatDate(invoice.dueDate)}</div>
            </div>
            <div className="grid grid-cols-12 divide-x divide-slate-300 bg-transparent">
              <div className="col-span-2 px-2.5 py-1.5 font-bold text-[#0F294A]">Place of Supply</div>
              <div className="col-span-3 px-2.5 py-1.5 font-medium text-slate-900">{placeOfSupply}</div>
              <div className="col-span-2 px-2.5 py-1.5 font-bold text-[#0F294A]">Supply Type</div>
              <div className="col-span-2 px-2.5 py-1.5 font-medium text-slate-900">{supplyType}</div>
              <div className="col-span-1 px-2 py-1.5 font-bold text-[#0F294A]">Rev. Chg</div>
              <div className="col-span-2 px-2.5 py-1.5 font-medium text-slate-900">{reverseCharge}</div>
            </div>
          </div>

          {/* TWO-COLUMN BOX: BILL TO & CONTAINER/SHIPMENT */}
          <div className="grid grid-cols-12 border-b-2 border-[#0F294A] text-[10px] divide-x-2 divide-[#0F294A] bg-transparent">
            {/* Left Column: BILL TO */}
            <div className="col-span-6 flex flex-col">
              <div className="bg-[#EEF3F8]/80 px-3 py-1.5 font-black uppercase tracking-wider text-[10px] border-b border-[#0F294A] text-[#0F294A]">
                BILL TO
              </div>
              <div className="p-3 space-y-1.5 text-[10px] flex-1 bg-transparent">
                <div className="grid grid-cols-12 gap-1">
                  <span className="col-span-4 font-bold text-slate-600">Customer Name:</span>
                  <span className="col-span-8 font-black text-slate-950">{invoice.billToName || ''}</span>
                </div>
                <div className="grid grid-cols-12 gap-1">
                  <span className="col-span-4 font-bold text-slate-600">Billing Address:</span>
                  <span className="col-span-8 text-slate-800 leading-snug">{invoice.billToAddress || ''}</span>
                </div>
                <div className="grid grid-cols-12 gap-1">
                  <span className="col-span-4 font-bold text-slate-600">Customer GSTIN:</span>
                  <span className="col-span-8 font-mono font-bold text-slate-950">{invoice.billToGstin || ''}</span>
                </div>
                <div className="grid grid-cols-12 gap-1">
                  <span className="col-span-4 font-bold text-slate-600">State / Code:</span>
                  <span className="col-span-8 text-slate-900">
                    {invoice.billToState || ''}{invoice.billToStateCode ? ` / ${invoice.billToStateCode}` : ''}
                  </span>
                </div>
              </div>
            </div>

            {/* Right Column: CONTAINER / SHIPMENT DETAILS */}
            <div className="col-span-6 flex flex-col">
              <div className="bg-[#EEF3F8]/80 px-3 py-1.5 font-black uppercase tracking-wider text-[10px] border-b border-[#0F294A] text-[#0F294A]">
                CONTAINER / SHIPMENT DETAILS
              </div>
              <div className="p-3 space-y-0.5 text-[10px] divide-y divide-slate-200/70 bg-transparent">
                <div className="grid grid-cols-12 gap-1 py-0.5">
                  <span className="col-span-5 font-bold text-slate-600">Container No.:</span>
                  <span className="col-span-7 font-mono font-bold text-slate-950">{containerNo}</span>
                </div>
                <div className="grid grid-cols-12 gap-1 py-0.5">
                  <span className="col-span-5 font-bold text-slate-600">Size:</span>
                  <span className="col-span-7 font-bold text-slate-900">{containerSize}</span>
                </div>
                <div className="grid grid-cols-12 gap-1 py-0.5">
                  <span className="col-span-5 font-bold text-slate-600">Job / Booking No.:</span>
                  <span className="col-span-7 font-mono text-slate-900">{jobBookingNo}</span>
                </div>
                <div className="grid grid-cols-12 gap-1 py-0.5">
                  <span className="col-span-5 font-bold text-slate-600">BL / AWB No.:</span>
                  <span className="col-span-7 font-mono text-slate-900">{blAwbNo}</span>
                </div>
                <div className="grid grid-cols-12 gap-1 py-0.5">
                  <span className="col-span-5 font-bold text-slate-600">Shipping Line:</span>
                  <span className="col-span-7 text-slate-900">{shippingLine}</span>
                </div>
                <div className="grid grid-cols-12 gap-1 py-0.5">
                  <span className="col-span-5 font-bold text-slate-600">Vessel / Voyage:</span>
                  <span className="col-span-7 text-slate-900">{vesselVoyage}</span>
                </div>
                <div className="grid grid-cols-12 gap-1 py-0.5">
                  <span className="col-span-5 font-bold text-slate-600">CFS / Port:</span>
                  <span className="col-span-7 text-slate-900">{cfsPort}</span>
                </div>
                <div className="grid grid-cols-12 gap-1 py-0.5">
                  <span className="col-span-5 font-bold text-slate-600">Vehicle No.:</span>
                  <span className="col-span-7 font-mono text-slate-900">{vehicleNo}</span>
                </div>
              </div>
            </div>
          </div>

          {/* SERVICE / CHARGES DETAILS TITLE */}
          <div className="bg-[#0F294A] text-white text-[10.5px] font-black uppercase px-3 py-1 tracking-wider border-b border-[#0F294A]">
            SERVICE / CHARGES DETAILS
          </div>
        </div>

        {/* TABLE: 8 COLUMNS */}
        <div className="border-b-2 border-[#0F294A] overflow-hidden flex-1 bg-transparent">
          <table className="w-full border-collapse text-[10px] invoice-table-repeat">
            <thead>
              <tr className="bg-[#EEF3F8]/90 text-[#0F294A] font-bold border-b-2 border-[#0F294A] text-[9.5px] uppercase">
                <th className="border-r border-[#0F294A]/40 px-2 py-1.5 text-center w-10">Sr. No.</th>
                <th className="border-r border-[#0F294A]/40 px-2.5 py-1.5 text-left">Description of Service</th>
                <th className="border-r border-[#0F294A]/40 px-2 py-1.5 text-center w-20">SAC Code</th>
                <th className="border-r border-[#0F294A]/40 px-2 py-1.5 text-right w-12">Qty</th>
                <th className="border-r border-[#0F294A]/40 px-2.5 py-1.5 text-right w-24">Rate (₹)</th>
                <th className="border-r border-[#0F294A]/40 px-2.5 py-1.5 text-right w-28">Taxable Amount (₹)</th>
                <th className="border-r border-[#0F294A]/40 px-2 py-1.5 text-center w-16">GST Rate</th>
                <th className="px-2.5 py-1.5 text-right w-24">GST Amount (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300">
              {fwdItems.map((item, idx) => {
                const taxableVal = item.taxableValue ?? item.amount ?? (item.quantity * item.rate);
                const gstPct = item.igstRate || (item.cgstRate + item.sgstRate) || 18;
                const gstVal = item.igstAmount || ((item.cgstAmount || 0) + (item.sgstAmount || 0)) || Math.round(taxableVal * (gstPct / 100) * 100) / 100;
                return (
                  <tr key={item.id || idx} className={idx % 2 === 1 ? 'bg-[#EEF3F8]/45' : 'bg-transparent'}>
                    <td className="border-r border-slate-300 px-2 py-1.5 text-center text-slate-700 font-bold">
                      {item.srNo || idx + 1}
                    </td>
                    <td className="border-r border-slate-300 px-2.5 py-1.5 text-slate-900 font-semibold">
                      {item.description}
                    </td>
                    <td className="border-r border-slate-300 px-2 py-1.5 text-center font-mono text-slate-800">
                      {item.hsnSacCode || '996719'}
                    </td>
                    <td className="border-r border-slate-300 px-2 py-1.5 text-right font-medium text-slate-900">
                      {item.quantity}
                    </td>
                    <td className="border-r border-slate-300 px-2.5 py-1.5 text-right font-mono text-slate-900">
                      {formatCurrency(item.rate, 'INR')}
                    </td>
                    <td className="border-r border-slate-300 px-2.5 py-1.5 text-right font-mono font-bold text-slate-950">
                      {formatCurrency(taxableVal, 'INR')}
                    </td>
                    <td className="border-r border-slate-300 px-2 py-1.5 text-center text-slate-800">
                      {gstPct}%
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono font-bold text-slate-950">
                      {formatCurrency(gstVal, 'INR')}
                    </td>
                  </tr>
                );
              })}
              {fwdItems.length < minFwdRows &&
                Array.from({ length: minFwdRows - fwdItems.length }).map((_, padIdx) => {
                  const rIdx = fwdItems.length + padIdx;
                  return (
                    <tr key={`pad-${padIdx}`} className={rIdx % 2 === 1 ? 'bg-[#EEF3F8]/35' : 'bg-transparent'}>
                      <td className="border-r border-slate-300 px-2 py-2.5">&nbsp;</td>
                      <td className="border-r border-slate-300 px-2.5 py-2.5">&nbsp;</td>
                      <td className="border-r border-slate-300 px-2 py-2.5">&nbsp;</td>
                      <td className="border-r border-slate-300 px-2 py-2.5">&nbsp;</td>
                      <td className="border-r border-slate-300 px-2.5 py-2.5">&nbsp;</td>
                      <td className="border-r border-slate-300 px-2.5 py-2.5">&nbsp;</td>
                      <td className="border-r border-slate-300 px-2 py-2.5">&nbsp;</td>
                      <td className="px-2.5 py-2.5">&nbsp;</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>

        <div className="print-avoid-break bg-transparent">
          {/* TOTALS SECTION */}
          <div className="flex justify-end border-b border-[#0F294A] bg-transparent">
            <div className="w-80 border-l border-[#0F294A] text-[10.5px]">
              <div className="flex justify-between px-3 py-1.5 border-b border-slate-300 bg-[#EEF3F8]/55">
                <span className="font-bold text-[#0F294A]">Total Taxable Value</span>
                <span className="font-mono font-bold text-slate-950">₹ {formatCurrency(taxableAmount, 'INR')}</span>
              </div>
              {!isInterState ? (
                <>
                  <div className="flex justify-between px-3 py-1 border-b border-slate-200">
                    <span className="text-slate-700">CGST</span>
                    <span className="font-mono font-semibold text-slate-900">₹ {formatCurrency(cgstAmount, 'INR')}</span>
                  </div>
                  <div className="flex justify-between px-3 py-1 border-b border-slate-200">
                    <span className="text-slate-700">SGST</span>
                    <span className="font-mono font-semibold text-slate-900">₹ {formatCurrency(sgstAmount, 'INR')}</span>
                  </div>
                </>
              ) : (
                <div className="flex justify-between px-3 py-1 border-b border-slate-200">
                  <span className="text-slate-700">IGST</span>
                  <span className="font-mono font-semibold text-slate-900">₹ {formatCurrency(igstAmount, 'INR')}</span>
                </div>
              )}
              <div className="flex justify-between px-3 py-2 bg-[#EEF3F8]/85 border-t border-[#0F294A] font-black text-xs">
                <span className="text-[#0F294A] uppercase">Grand Total</span>
                <span className="font-mono text-[#DC2626] text-sm">₹ {formatCurrency(grandTotal, 'INR')}</span>
              </div>
            </div>
          </div>

          {/* AMOUNT IN WORDS */}
          <div className="border-b border-[#0F294A] px-3 py-1.5 text-[9.5px] font-bold bg-[#EEF3F8]/60">
            <span className="text-[#0F294A]">Amount in Words: </span>
            <span className="text-slate-950 uppercase">{amountInWords}</span>
          </div>

          {/* REMARKS */}
          <div className="border-b border-[#0F294A] px-3 py-1.5 bg-transparent min-h-[28px]" data-testid="print-remarks-section">
            <span className="font-black text-[#0F294A] uppercase tracking-tight text-[9px] block">
              REMARKS:
            </span>
            <p className="text-[9px] text-slate-900 leading-snug whitespace-pre-wrap break-words min-h-[14px]">
              {typeof (invoice as any).remarks === 'string' ? (invoice as any).remarks : ''}
            </p>
          </div>

          {/* BANK DETAILS */}
          <div className="border-b border-[#0F294A] px-3 py-2 text-[9.5px] bg-transparent">
            <span className="font-bold text-[#0F294A]">Bank Name: </span>
            <span className="font-semibold text-slate-900">{bankName}</span>
            &nbsp;&nbsp;&nbsp;|&nbsp;&nbsp;&nbsp;
            <span className="font-bold text-[#0F294A]">A/C No.: </span>
            <span className="font-mono font-bold text-slate-950">{bankAccountNo}</span>
            &nbsp;&nbsp;&nbsp;|&nbsp;&nbsp;&nbsp;
            <span className="font-bold text-[#0F294A]">IFSC: </span>
            <span className="font-mono font-bold text-slate-950">{bankIfsc}</span>
            &nbsp;&nbsp;&nbsp;|&nbsp;&nbsp;&nbsp;
            <span className="font-bold text-[#0F294A]">Branch: </span>
            <span className="font-semibold text-slate-900">{bankBranch}</span>
          </div>

          {/* TERMS & CONDITIONS */}
          <div className="border-b border-[#0F294A] px-3 py-2 text-[8.5px] bg-transparent space-y-1">
            <div className="font-black text-[#0F294A] uppercase tracking-tight text-[9px]">
              TERMS &amp; CONDITIONS
            </div>
            <div className="space-y-0.5 text-slate-700 leading-relaxed">
              {resolveStandardInvoiceTermsLines(invoice.terms).map((line, i) => (
                <p key={i} className={i === 3 ? 'font-semibold text-slate-900' : ''}>{line}</p>
              ))}
            </div>
          </div>

          {/* SIGNATURES */}
          <div className="grid grid-cols-2 gap-4 border-b border-[#0F294A] p-3 text-[10px] bg-transparent">
            <div className="flex flex-col justify-end pt-10 text-center border-r border-slate-300 pr-4">
              <div className="border-t border-slate-400 pt-1 font-bold text-[#0F294A]">
                Customer Signature / Seal
              </div>
            </div>
            <div className="flex flex-col justify-end pt-2 text-center pl-4">
              <p className="font-bold text-[#0F294A] uppercase text-[9.5px]">
                For {companyName}
              </p>
              <div className="h-12 flex items-center justify-center">
                {settings?.signatureUrl ? (
                  <img src={settings.signatureUrl} alt="Signature" className="max-h-10 w-auto object-contain" />
                ) : (
                  <div className="w-36 border-b border-dashed border-slate-400 mt-7" />
                )}
              </div>
              <div className="font-bold text-slate-800 text-[9.5px]">
                Authorised Signatory
              </div>
            </div>
          </div>

          {/* DECLARATION */}
          <div className="text-[9px] text-slate-600 italic text-center py-1.5 px-3 bg-transparent">
            Declaration: We declare that this invoice shows the actual price of the services described and that all particulars are true and correct.
          </div>
        </div>
      </div>
    </div>
  );

  if (displayMode === 'inline') {
    return content;
  }

  return (
    <>
      <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 animate-in fade-in duration-150 print:static print:bg-transparent print:p-0 print:overflow-visible">
        <div className="relative bg-slate-100 rounded-2xl shadow-2xl w-full max-w-5xl max-h-[96vh] flex flex-col border border-slate-300 overflow-hidden print:shadow-none print:border-0 print:bg-white print:max-h-none print:rounded-none print:overflow-visible">
          {/* Action Bar */}
          <div className="flex items-center justify-between px-6 py-3.5 bg-slate-900 text-white shrink-0 no-print">
            <div className="flex items-center gap-2">
              <Ship className="w-5 h-5 text-red-500" />
              <span className="font-bold text-sm">Forwarding Bill — GST Invoice Preview</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrint}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white border border-slate-700 transition-colors"
              >
                <Printer className="w-4 h-4" />
                <span>Print</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={downloading}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-xs font-semibold text-white shadow-sm transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>{downloading ? 'Downloading...' : 'Download PDF'}</span>
              </button>
              <button
                type="button"
                onClick={() => setIsEmailOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white border border-slate-700 transition-colors"
              >
                <Mail className="w-4 h-4" />
                <span>Email</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Document Content View */}
          <div className="overflow-y-auto p-4 sm:p-6 flex-1 bg-slate-200/70 print:p-0 print:bg-white print:overflow-visible">
            {content}
          </div>
        </div>
      </div>

      {isEmailOpen && (
        <EmailSendModal
          isOpen={isEmailOpen}
          onClose={() => setIsEmailOpen(false)}
          invoice={invoice}
          templateId="format-1"
        />
      )}
    </>
  );
};

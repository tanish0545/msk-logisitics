import React, { useState, useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import { Invoice, CompanySettings } from '../../types/index';
import { Printer, Download, Mail, X, ShieldCheck, Copy, Check } from 'lucide-react';
import { api } from '../../services/api';
import { formatCurrency, numberToIndianWords } from '../../utils/currency';
import { buildTaxInvoiceDisplayRows } from '../../utils/warai';
import { EmailSendModal } from '../email/EmailSendModal';
import { CreditNotePrintView } from '../credit-note/CreditNotePrintView';
import { HtBillPrintView } from '../ht-bill/HtBillPrintView';
import { EmptyContainerPrintView } from '../empty-container/EmptyContainerPrintView';
import { ForwardingBillPrintView } from '../forwarding-bill/ForwardingBillPrintView';
import { ClearanceBillPrintView } from '../clearance-bill/ClearanceBillPrintView';
import { InvoiceWatermark } from '../common/InvoiceWatermark';
import { StandardInvoiceHeader } from '../common/StandardInvoiceHeader';
import {
  MSK_COMPANY_NAME,
  MSK_REGISTERED_OFFICE_ADDRESS,
  MSK_PHONE,
  MSK_EMAIL,
  MSK_WEBSITE,
  MSK_GSTIN,
  MSK_PAN,
  MSK_TAN,
} from '../../constants/company';

interface InvoicePrintViewProps {
  invoice: Invoice;
  onClose?: () => void;
  displayMode?: 'modal' | 'inline';
}

export const InvoicePrintView: React.FC<InvoicePrintViewProps> = ({
  invoice,
  onClose = () => { },
  displayMode = 'modal',
}) => {
  const [settings, setSettings] = useState<CompanySettings | null>(null);
  const [isEmailOpen, setIsEmailOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const printContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.getSettings().then(setSettings).catch(() => { });
  }, []);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const isLocal = origin.includes('localhost') || origin.includes('127.0.0.1');
  const base = isLocal ? 'https://logistics-rouge-omega.vercel.app' : origin;
  const directPdfUrl = invoice.verificationToken
    ? `${base}/bills/${invoice.verificationToken}.pdf`
    : `${base}/invoices`;

  const isTaxInvoiceOnly =
    invoice.billType === 'TAX_INVOICE' ||
    invoice.billType === 'STANDARD' ||
    !invoice.billType;

  useEffect(() => {
    if (isTaxInvoiceOnly) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(directPdfUrl, {
      width: 360,
      margin: 2,
      color: { dark: '#000000', light: '#ffffff' },
      errorCorrectionLevel: 'M',
    }).then(setQrDataUrl).catch(() => { });
  }, [directPdfUrl, isTaxInvoiceOnly]);

  if (invoice.billType === 'EMPTY_CONTAINER') {
    return <EmptyContainerPrintView invoice={invoice} isOpen={true} onClose={onClose} companySettings={settings} displayMode={displayMode} />;
  }
  const btUpper = String(invoice.billType || '').trim().toUpperCase();
  const subUpper = String((invoice as any).subtype || '').trim().toUpperCase();
  const notesStr = String(invoice.notes || '');
  if (
    btUpper === 'HT_BILL' ||
    btUpper === 'PROFORMA' ||
    btUpper === 'PROFORMO' ||
    btUpper === 'PERFORMO' ||
    subUpper === 'PROFORMA' ||
    subUpper === 'PROFORMO' ||
    subUpper === 'PERFORMO' ||
    subUpper === 'HT_BILL' ||
    /\[SUBTYPE:(PROFORMA|PROFORMO|PERFORMO|HT_BILL)\]/i.test(notesStr) ||
    (!invoice.billType && (invoice.invoiceNumber?.includes('/HT/') || invoice.invoiceNumber?.includes('/PRF/')))
  ) {
    return <HtBillPrintView invoice={invoice} isOpen={true} onClose={onClose} companySettings={settings} displayMode={displayMode} />;
  }
  if (invoice.billType === 'CREDIT_NOTE') {
    return <CreditNotePrintView invoice={invoice} isOpen={true} onClose={onClose} companySettings={settings} displayMode={displayMode} />;
  }
  if (invoice.billType === 'FORWARDING') {
    return <ForwardingBillPrintView invoice={invoice} isOpen={true} onClose={onClose} companySettings={settings} displayMode={displayMode} />;
  }
  if (invoice.billType === 'CLEARANCE_BILL') {
    return <ClearanceBillPrintView invoice={invoice} isOpen={true} onClose={onClose} companySettings={settings} displayMode={displayMode} />;
  }

  const formatDate = (dateVal?: any) => {
    if (!dateVal) return '-';
    const dt = new Date(dateVal);
    if (isNaN(dt.getTime())) return '-';
    return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  const handleDownloadPdf = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      await api.downloadInvoicePdf(invoice.id, invoice.invoiceNumber);
    } catch (err: any) {
      alert(err.message || 'Failed to download Invoice PDF. Please try again.');
    } finally {
      setDownloading(false);
    }
  };

  const handleCopyVerifyUrl = () => {
    navigator.clipboard.writeText(directPdfUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  const displayItems = invoice.items || [];

  // Tax calculations
  const isInterState = Boolean(invoice.isInterState || (invoice.igstAmount && invoice.igstAmount > 0));
  const cgstRate = invoice.cgstRate !== undefined ? invoice.cgstRate : 9;
  const sgstRate = invoice.sgstRate !== undefined ? invoice.sgstRate : 9;
  const igstRate = invoice.igstRate !== undefined ? invoice.igstRate : 18;
  const totalGstRate = isInterState ? igstRate : (cgstRate + sgstRate);

  const itemsWithCalculations = displayItems.map((item: any, idx: number) => {
    const qty = Number(item.quantity) || 1;
    const rate = Number(item.rate) || 0;
    const amount = item.amount !== undefined && item.amount !== null ? Number(item.amount) : qty * rate;
    const discount = Number(item.discount) || 0;
    const taxableValue = item.taxableValue !== undefined && item.taxableValue !== null
      ? Number(item.taxableValue)
      : Math.max(0, amount - discount);

    const lineGst = isInterState
      ? (item.igstAmount !== undefined && item.igstAmount !== null ? Number(item.igstAmount) : Math.round(taxableValue * (igstRate / 100) * 100) / 100)
      : (item.cgstAmount !== undefined && item.sgstAmount !== undefined
        ? Number(item.cgstAmount) + Number(item.sgstAmount)
        : Math.round(taxableValue * (totalGstRate / 100) * 100) / 100);

    const subTotal = item.totalAmount !== undefined && item.totalAmount !== null
      ? Number(item.totalAmount)
      : taxableValue + lineGst;

    return {
      srNo: item.srNo || idx + 1,
      description: item.description,
      hsnSacCode: item.hsnSacCode || '996719',
      quantity: qty,
      rate,
      amount,
      discount,
      taxableValue,
      gstAmount: lineGst,
      subTotal,
    };
  });

  const sumAmount = itemsWithCalculations.reduce((acc, it) => acc + it.amount, 0);
  const waraiFallbackSum = (invoice.waraiVehicles || []).reduce(
    (acc, w) => acc + (w.amount !== undefined && w.amount !== null ? Number(w.amount) : Number(w.quantity || 0) * Number(w.rate || 0)),
    0
  );
  const combinedSubtotal = Math.round((sumAmount + waraiFallbackSum) * 100) / 100;
  const displayRows = buildTaxInvoiceDisplayRows(
    itemsWithCalculations,
    invoice.waraiVehicles,
    invoice.waraiInsertAfter
  );
  const taxableAmount =
    invoice.taxableAmount !== undefined && invoice.taxableAmount !== null
      ? Number(invoice.taxableAmount)
      : (invoice.subtotal !== undefined && invoice.subtotal !== null ? Number(invoice.subtotal) : combinedSubtotal);
  const cgstAmount = invoice.cgstAmount !== undefined ? invoice.cgstAmount : (isInterState ? 0 : Math.round(taxableAmount * (cgstRate / 100) * 100) / 100);
  const sgstAmount = invoice.sgstAmount !== undefined ? invoice.sgstAmount : (isInterState ? 0 : Math.round(taxableAmount * (sgstRate / 100) * 100) / 100);
  const igstAmount = invoice.igstAmount !== undefined ? invoice.igstAmount : (isInterState ? Math.round(taxableAmount * (igstRate / 100) * 100) / 100 : 0);
  const totalGst = isInterState ? igstAmount : (cgstAmount + sgstAmount);
  const grandTotal = invoice.grandTotal ?? (taxableAmount + totalGst);

  const rawWords = invoice.amountInWords || numberToIndianWords(grandTotal);
  let formattedWords = rawWords;
  if (!formattedWords.toLowerCase().startsWith('inr') && !formattedWords.toLowerCase().startsWith('rs')) {
    formattedWords = `INR ${formattedWords}`;
  }
  if (!formattedWords.toLowerCase().endsWith('only')) {
    formattedWords = `${formattedWords} Only`;
  }

  const minTaxRows = 8;

  const sheetInner = (
    <div className="relative overflow-hidden print:overflow-visible w-full bg-white text-slate-900 font-sans border-2 border-[#0F294A] p-0 text-[10px] leading-tight min-h-[1040px] print:min-h-0 flex flex-col justify-between print:border-[#0F294A] print:p-0">
      {/* Subtle Centered Official MSK Logo Watermark (Behind all content) */}
      <InvoiceWatermark />

      <div className="relative z-10 flex flex-col flex-1 justify-between space-y-0">
        <div>
          {/* ============================================================ */}
          {/* 1. APPROVED TAX INVOICE HEADER (LEFT LOGO / RIGHT HEADING ONLY, NO QR) */}
          {/* ============================================================ */}
          <div className="border-b-2 border-[#0F294A] bg-white">
            <div className="h-[3px] bg-[#DC2626] w-full" />
            <div className="grid grid-cols-12 items-stretch">
              <div className="col-span-5 p-3 border-r-2 border-[#0F294A] flex items-center justify-center bg-[#EEF3F8]/45">
                <img
                  src="/images/msk-logistics-logo-transparent.png"
                  alt="MSK Logistic Solution"
                  className="max-h-[68px] w-auto object-contain block select-none"
                  loading="eager"
                  onError={(e) => {
                    const img = e.currentTarget as HTMLImageElement;
                    if (!img.dataset.fallbackApplied) {
                      img.dataset.fallbackApplied = '1';
                      img.src = '/images/msk-logo.png';
                    }
                  }}
                />
              </div>
              <div className="col-span-7 p-4 flex items-center justify-center bg-white">
                <h1 className="text-2xl sm:text-[26px] font-black tracking-[0.14em] text-[#0F294A] uppercase text-center select-none">
                  TAX INVOICE
                </h1>
              </div>
            </div>
          </div>

          {/* ============================================================ */}
          {/* 2. CUSTOMER DETAILS (LEFT) & DATE / INVOICE NO (RIGHT) */}
          {/* ============================================================ */}
          <div className="grid grid-cols-12 border-b-2 border-[#0F294A] text-[10px] bg-transparent">
            {/* LEFT: TO, Customer Name, Address, GSTIN */}
            <div className="col-span-7 p-3 border-r-2 border-[#0F294A] space-y-1 bg-transparent">
              <p className="font-bold text-[#0F294A] uppercase text-[10px]">
                TO,
              </p>
              <p className="font-bold text-slate-950 text-[11px] uppercase">
                {invoice.party?.legalName || invoice.party?.tradeName || invoice.billToName || ''}
              </p>
              <p className="text-slate-700 text-[9.5px] leading-snug whitespace-pre-line uppercase">
                {invoice.party?.billingAddress || invoice.party?.registeredAddress || invoice.billToAddress || ''}
              </p>
              {(invoice.party?.gstin || invoice.billToGstin) ? (
                <p className="font-bold text-slate-950 pt-0.5 text-[10px]">
                  GSTIN NO : <span className="font-mono">{invoice.party?.gstin || invoice.billToGstin}</span>
                </p>
              ) : null}
            </div>

            {/* RIGHT: DATE & INVOICE NO */}
            <div className="col-span-5 p-3 flex flex-col justify-between text-[10.5px] bg-[#EEF3F8]/45">
              <div className="flex items-center">
                <span className="font-bold text-[#0F294A] w-28 uppercase">DATE</span>
                <span className="font-bold text-slate-950">: {formatDate(invoice.invoiceDate)}</span>
              </div>
              <div className="flex items-center pt-2">
                <span className="font-bold text-[#0F294A] w-28 uppercase">INVOICE NO</span>
                <span className="font-mono font-bold text-[#DC2626]">: {invoice.invoiceNumber || ''}</span>
              </div>
            </div>
          </div>

          {/* ============================================================ */}
          {/* 3. EXPORTER NAME & SHIPPING BILL REFERENCE */}
          {/* ============================================================ */}
          <div className="grid grid-cols-12 border-b-2 border-[#0F294A] text-[10px] bg-[#EEF3F8]/60">
            {/* Left: Exporter Name */}
            <div className="col-span-7 px-3 py-1.5 border-r-2 border-[#0F294A] font-bold text-[#0F294A] uppercase truncate">
              EXPORTER NAME : <span className="text-slate-950">{invoice.exporter?.name || invoice.exporterName || invoice.consigneeName || ''}</span>
            </div>
            {/* Right: Shipping Bill Number & Date */}
            <div className="col-span-5 px-3 py-1.5 font-bold text-[#0F294A] uppercase truncate">
              SHIPPING BILL : <span className="text-slate-950">{invoice.sbNumbers || (invoice as any).shippingBillNo || invoice.job?.sbNumber || ''}</span>
            </div>
          </div>
        </div>

        {/* ============================================================ */}
        {/* 4. MAIN ITEMISED PARTICULARS TABLE (6 COLUMNS + RESERVED BLANK ROWS) */}
        {/* ============================================================ */}
        <div className="border-b-2 border-[#0F294A] overflow-hidden print:overflow-visible flex-1 bg-transparent">
          <table className="w-full text-left border-collapse text-[9.5px] invoice-table-repeat">
            <thead>
              <tr className="bg-[#0F294A] text-white font-bold text-[8.5px] uppercase divide-x divide-[#1e3f6b] border-b-2 border-[#0F294A]">
                <th className="py-2 px-1 text-center w-[7%]">SR. NO.</th>
                <th className="py-2 px-2.5 w-[47%]">PARTICULARS</th>
                <th className="py-2 px-1 text-center w-[12%]">HSN/SAC CODE</th>
                <th className="py-2 px-1 text-center w-[7%]">QTY</th>
                <th className="py-2 px-2 text-right w-[13%]">RATE</th>
                <th className="py-2 px-2 text-right w-[14%]">AMOUNT</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300">
              {displayRows.map((row, idx) => {
                const isWaraiHeader = row.kind === 'warai-header';
                const isWaraiVehicle = row.kind === 'warai-vehicle';
                const rowBg = isWaraiHeader
                  ? 'bg-[#EEF3F8]/75'
                  : !isWaraiVehicle && idx % 2 === 1
                    ? 'bg-[#EEF3F8]/45'
                    : 'bg-transparent';
                const padY = isWaraiVehicle ? 'py-1' : 'py-2';
                return (
                  <tr key={idx} className={`divide-x divide-[#0F294A]/40 ${rowBg}`}>
                    <td className={`${padY} px-1 text-center font-mono ${isWaraiHeader ? 'font-bold text-[#0F294A]' : 'text-slate-800'}`}>
                      {row.srNoDisplay}
                    </td>
                    <td
                      className={`${padY} px-2.5 leading-snug whitespace-pre-wrap ${isWaraiHeader
                          ? 'font-black text-[#0F294A] uppercase'
                          : isWaraiVehicle
                            ? 'pl-5 font-semibold text-slate-900 text-[9px]'
                            : 'font-bold text-slate-950 uppercase'
                        }`}
                    >
                      {row.description}
                    </td>
                    <td className={`${padY} px-1 text-center font-mono text-slate-800`}>{row.hsnSacCode}</td>
                    <td className={`${padY} px-1 text-center font-bold text-slate-900`}>
                      {row.quantity !== null && row.quantity !== undefined ? row.quantity : ''}
                    </td>
                    <td className={`${padY} px-2 text-right font-mono text-slate-900`}>
                      {row.rate !== null && row.rate !== undefined ? formatCurrency(row.rate) : ''}
                    </td>
                    <td className={`${padY} px-2 text-right font-mono font-bold text-slate-950`}>
                      {row.amount !== null && row.amount !== undefined ? formatCurrency(row.amount) : ''}
                    </td>
                  </tr>
                );
              })}
              {displayRows.length < minTaxRows &&
                Array.from({ length: minTaxRows - displayRows.length }).map((_, padIdx) => {
                  const rowIdx = displayRows.length + padIdx;
                  return (
                    <tr key={`pad-${padIdx}`} className={`divide-x divide-[#0F294A]/40 ${rowIdx % 2 === 1 ? 'bg-[#EEF3F8]/35' : 'bg-transparent'}`}>
                      <td className="py-2.5 px-1">&nbsp;</td>
                      <td className="py-2.5 px-2.5">&nbsp;</td>
                      <td className="py-2.5 px-1">&nbsp;</td>
                      <td className="py-2.5 px-1">&nbsp;</td>
                      <td className="py-2.5 px-2">&nbsp;</td>
                      <td className="py-2.5 px-2">&nbsp;</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>

        <div className="print-avoid-break">
          {/* ============================================================ */}
          {/* 5. TOTALS AND AMOUNT IN WORDS (BOTTOM OF TABLE) */}
          {/* ============================================================ */}
          <div className="grid grid-cols-12 border-b-2 border-[#0F294A] bg-transparent">
            {/* Left: Total Amount in Words */}
            <div className="col-span-7 p-3 border-r-2 border-[#0F294A] flex flex-col justify-end bg-transparent">
              <div className="font-bold text-[#0F294A] text-[10px] uppercase leading-tight">
                TOTAL AMOUNT IN WORDS: <span className="text-slate-950">{formattedWords}</span>
              </div>
            </div>

            {/* Right: Sub Total, SGST, CGST, Grand Total */}
            <div className="col-span-5 divide-y divide-slate-300 text-[10px] bg-transparent">
              <div className="flex justify-between py-1.5 px-3">
                <span className="font-bold text-slate-900 uppercase">SUB TOTAL</span>
                <span className="font-mono font-bold text-slate-950">{formatCurrency(invoice.subtotal ?? taxableAmount ?? combinedSubtotal)}</span>
              </div>
              {isInterState ? (
                <div className="flex justify-between py-1.5 px-3">
                  <span className="font-bold text-slate-800 uppercase">IGST {igstRate}%</span>
                  <span className="font-mono font-bold text-slate-950">{formatCurrency(igstAmount)}</span>
                </div>
              ) : (
                <>
                  <div className="flex justify-between py-1.5 px-3">
                    <span className="font-bold text-slate-800 uppercase">SGST {sgstRate}%</span>
                    <span className="font-mono font-bold text-slate-950">{formatCurrency(sgstAmount)}</span>
                  </div>
                  <div className="flex justify-between py-1.5 px-3">
                    <span className="font-bold text-slate-800 uppercase">CGST {cgstRate}%</span>
                    <span className="font-mono font-bold text-slate-950">{formatCurrency(cgstAmount)}</span>
                  </div>
                </>
              )}
              <div className="flex justify-between py-2 px-3 bg-[#EEF3F8]/80 font-black border-t-2 border-[#0F294A]">
                <span className="uppercase text-[#0F294A] font-black">GRAND TOTAL</span>
                <span className="font-mono font-black text-[#DC2626]">{formatCurrency(grandTotal)}</span>
              </div>
            </div>
          </div>

          {/* ============================================================ */}
          {/* 7. FOOTER — TERMS & CONDITIONS (LEFT) + BANK DETAILS (RIGHT) */}
          {/* ============================================================ */}
          <div className="grid grid-cols-12 border-b-2 border-[#0F294A] text-[9px] bg-transparent">
            {/* LEFT: Terms & Conditions */}
            <div className="col-span-7 p-2.5 sm:p-3 border-r-2 border-[#0F294A] space-y-1.5 bg-transparent">
              <h4 className="font-black text-[#0F294A] uppercase text-[9.5px]">Terms &amp; Conditions:</h4>
              {invoice.terms ? (
                <div className="space-y-1 text-slate-700 text-[8.5px] leading-relaxed whitespace-pre-line">
                  {invoice.terms}
                </div>
              ) : (
                <ol className="list-decimal list-inside space-y-1 text-slate-700 text-[8.5px] leading-relaxed">
                  <li>Interest @ 18% p.a. will be levied if payment is not received within 14 credit days.</li>
                  <li>All business is transacted subject to standard Freight Forwarders Association Conditions.</li>
                  <li>No claims for discrepancies will be entertained unless notified in writing within 7 days.</li>
                  <li className="font-semibold text-slate-900">Please note that this document does not guarantee the delivery of the container or cargo. Delivery is contingent upon completion of customs and other statutory formalities.</li>
                </ol>
              )}
            </div>

            {/* RIGHT: Bank Remittance Details */}
            <div className="col-span-5 p-2.5 sm:p-3 bg-[#EEF3F8]/45 space-y-1.5">
              <h4 className="font-black text-[#0F294A] uppercase text-[9.5px] pb-1 border-b border-slate-300/80">
                Bank Remittance Details:
              </h4>
              <div className="grid grid-cols-3 gap-1 text-[8.5px]">
                <span className="text-slate-500">Bank Name:</span>
                <span className="col-span-2 font-bold text-slate-900">{settings?.bankName || 'ICICI Bank'}</span>
                <span className="text-slate-500">A/C Name:</span>
                <span className="col-span-2 font-bold text-slate-900">{settings?.bankAccountName || 'MSK LOGISTIC SOLUTION'}</span>
                <span className="text-slate-500">A/C Number:</span>
                <span className="col-span-2 font-mono font-bold text-slate-950">{settings?.bankAccountNo || '574005000006'}</span>
                <span className="text-slate-500">IFSC Code:</span>
                <span className="col-span-2 font-mono font-bold text-slate-900">{settings?.bankIfsc || 'ICIC0005740'}</span>
                <span className="text-slate-500">Branch:</span>
                <span className="col-span-2 text-slate-800">{settings?.bankBranch || 'Dronagiri Node (Nhava Sheva)'}</span>
              </div>
            </div>
          </div>

          {/* ============================================================ */}
          {/* 8. BOTTOM FOOTER BAR — DOCUMENT REF & AUTHORISED SIGNATORY */}
          {/* ============================================================ */}
          <div className="grid grid-cols-12 items-center p-2.5 sm:p-3 bg-transparent">
            <div className="col-span-7 text-[8.5px] text-slate-600 space-y-1">
              <p className="font-semibold text-[#0F294A]">
                Official GST Tax Invoice
              </p>
              <p className="text-[7.5px] font-mono text-slate-500">
                Invoice No: {invoice.invoiceNumber || 'MSK-TAX-INV'}
              </p>
              <p className="text-[7.5px] text-slate-500">
                Subject to Navi Mumbai Jurisdiction. System-generated invoice for GST &amp; billing records.
              </p>
            </div>
            <div className="col-span-5 text-center space-y-1">
              <p className="text-[9px] font-bold text-[#0F294A] uppercase">
                For {settings?.companyName || MSK_COMPANY_NAME}
              </p>
              <div className="h-12 flex items-center justify-center">
                {settings?.signatureUrl ? (
                  <img src={settings.signatureUrl} alt="Signature" className="h-10 object-contain" />
                ) : (
                  <div className="w-32 border-b border-dashed border-slate-400 mt-6" />
                )}
              </div>
              <p className="text-[8.5px] font-semibold text-slate-700">
                Authorised Signatory
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  if (displayMode === 'inline') {
    return (
      <div
        ref={printContainerRef}
        className="bg-white text-slate-900 border border-slate-300 shadow-sm rounded-xl w-full p-4 sm:p-6 text-[10px] leading-tight font-sans space-y-3"
      >
        {sheetInner}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-xs flex justify-center p-0 sm:p-4 print:p-0 print:bg-white print:static">
      <div className="bg-slate-900 border border-slate-700/80 rounded-none sm:rounded-2xl w-full max-w-5xl h-full sm:h-[94vh] flex flex-col shadow-2xl overflow-hidden print:border-none print:shadow-none print:h-auto print:w-full">
        {/* Top Control Bar */}
        <div className="bg-slate-900/95 border-b border-slate-800 px-3 sm:px-6 py-2.5 sm:py-3 flex flex-wrap items-center justify-between gap-2 no-print sticky top-0 z-10 backdrop-blur-md shrink-0">
          <div className="flex items-center gap-2 sm:gap-3">
            <span className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-full text-[11px] sm:text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <ShieldCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span>Tax Invoice</span>
            </span>
            <span className="text-[11px] sm:text-xs text-slate-300 font-mono font-bold truncate max-w-[150px] sm:max-w-none">
              Ref: {invoice.invoiceNumber}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {!isTaxInvoiceOnly && (
              <button
                onClick={handleCopyVerifyUrl}
                className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium transition-colors cursor-pointer"
                title="Copy QR Verification Link"
              >
                {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{copiedUrl ? 'Copied' : 'Copy Link'}</span>
              </button>
            )}

            <button
              onClick={() => setIsEmailOpen(true)}
              className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold text-xs px-2.5 sm:px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
            >
              <Mail className="w-3.5 h-3.5 text-blue-400" />
              <span className="hidden sm:inline">Email PDF</span>
              <span className="sm:hidden">Email</span>
            </button>

            <button
              onClick={handleDownloadPdf}
              disabled={downloading}
              className="flex items-center gap-1.5 border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs px-2.5 sm:px-3 py-1.5 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5 text-slate-400" />
              <span className="hidden sm:inline">{downloading ? 'Downloading...' : 'Download PDF'}</span>
              <span className="sm:hidden">{downloading ? '...' : 'PDF'}</span>
            </button>

            <button
              onClick={() => window.print()}
              className="flex items-center gap-1.5 bg-red-600 hover:bg-red-700 text-white font-bold text-xs px-3 sm:px-4 py-1.5 rounded-lg shadow-sm transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print A4</span>
            </button>

            <button
              onClick={onClose}
              className="text-slate-400 hover:text-white hover:bg-slate-800 p-1.5 rounded-lg transition-colors ml-1 cursor-pointer"
              title="Close Preview (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Document Container */}
        <div className="flex-1 overflow-auto p-2 sm:p-6 md:p-8 flex justify-start sm:justify-center bg-slate-200/70 print:p-0 print:bg-white print:overflow-visible">
          <div
            ref={printContainerRef}
            className="bg-white text-slate-900 shadow-xl rounded-none w-[794px] min-w-[760px] p-4 sm:p-5 text-[10px] leading-tight font-sans print:shadow-none print:border-none print:p-0 print:max-w-none print:w-full print:min-w-0 my-0 space-y-0"
          >
            {sheetInner}
          </div>
        </div>
      </div>

      {/* Email Modal */}
      {isEmailOpen && (
        <EmailSendModal
          isOpen={isEmailOpen}
          onClose={() => setIsEmailOpen(false)}
          invoice={invoice}
          templateId="format-1"
        />
      )}
    </div>
  );
};

import React, { useEffect, useState, useRef } from 'react';
import QRCode from 'qrcode';
import {
  X,
  Printer,
  Download,
  Copy,
  Check,
  ShieldCheck,
  Mail,
} from 'lucide-react';
import { Invoice } from '../../types/index';
import { formatCurrency, numberToIndianWords, numberToWords } from '../../utils/currency';
import { EmailSendModal } from '../email/EmailSendModal';
import { api } from '../../services/api';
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
  resolveStandardInvoiceTermsLines,
} from '../../constants/company';

interface EmptyContainerPrintViewProps {
  invoice: Invoice;
  isOpen: boolean;
  onClose: () => void;
  companySettings?: any;
  displayMode?: 'modal' | 'inline';
}

export const EmptyContainerPrintView: React.FC<EmptyContainerPrintViewProps> = ({
  invoice,
  isOpen,
  onClose,
  companySettings,
  displayMode = 'modal',
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [isEmailOpen, setIsEmailOpen] = useState(false);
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
      alert(err.message || 'Failed to download Empty Container PDF. Please try again.');
    } finally {
      setDownloading(false);
    }
  };

  const handleCopyVerifyUrl = () => {
    navigator.clipboard.writeText(verifyUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  const settings = companySettings || {
    companyName: MSK_COMPANY_NAME,
    address: MSK_REGISTERED_OFFICE_ADDRESS,
    gstin: MSK_GSTIN,
    pan: MSK_PAN,
    tan: MSK_TAN,
    phone: MSK_PHONE,
    email: MSK_EMAIL,
    website: MSK_WEBSITE,
    bankName: 'ICICI Bank',
    bankAccountName: 'MSK LOGISTIC SOLUTION',
    bankAccountNo: '574005000006',
    bankIfsc: 'ICIC0005740',
    bankBranch: 'Dronagiri Node (Nhava Sheva)',
  };

  const formatDate = (dateVal?: any) => {
    if (!dateVal) return '';
    const dt = new Date(dateVal);
    if (isNaN(dt.getTime())) return '';
    return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  const containers = Array.isArray(invoice.containers) ? invoice.containers : [];
  const items = Array.isArray(invoice.items) ? invoice.items : [];

  const computedTaxable = items.reduce((s: number, it: any) => s + Number(it.taxableValue ?? it.amount ?? (Number(it.rate || 0) * Number(it.quantity || 1))), 0);
  const taxableAmount = invoice.taxableAmount !== undefined && invoice.taxableAmount !== null ? invoice.taxableAmount : computedTaxable;
  const cgstRate = invoice.cgstRate !== undefined ? invoice.cgstRate : 9;
  const sgstRate = invoice.sgstRate !== undefined ? invoice.sgstRate : 9;
  const igstRate = invoice.igstRate !== undefined ? invoice.igstRate : 18;
  const isInterState = Boolean(invoice.isInterState || (invoice.igstAmount && invoice.igstAmount > 0));
  const cgstAmount = invoice.cgstAmount !== undefined ? invoice.cgstAmount : (isInterState ? 0 : Math.round(taxableAmount * (cgstRate / 100) * 100) / 100);
  const sgstAmount = invoice.sgstAmount !== undefined ? invoice.sgstAmount : (isInterState ? 0 : Math.round(taxableAmount * (sgstRate / 100) * 100) / 100);
  const igstAmount = invoice.igstAmount !== undefined ? invoice.igstAmount : (isInterState ? Math.round(taxableAmount * (igstRate / 100) * 100) / 100 : 0);
  const grandTotal = invoice.grandTotal !== undefined && invoice.grandTotal !== null ? invoice.grandTotal : (taxableAmount + cgstAmount + sgstAmount + igstAmount);

  const rawWords = invoice.amountInWords || (invoice.currency === 'USD' ? numberToWords(grandTotal, 'USD') : numberToIndianWords(grandTotal));
  let formattedWords = rawWords;
  if (invoice.currency !== 'USD' && !formattedWords.toLowerCase().startsWith('inr') && !formattedWords.toLowerCase().startsWith('rs')) {
    formattedWords = `INR ${formattedWords}`;
  }
  if (!formattedWords.toLowerCase().endsWith('only')) {
    formattedWords = `${formattedWords} Only`;
  }

  const eirMatch = invoice.notes?.match(/EIR:\s*([^|]+)/i)?.[1]?.trim() || '';
  const eir = eirMatch || ((invoice as any).eirReceipt || '');
  const fromCfsVal = (invoice as any).fromCfs || invoice.portOfLoading || '';
  const toCfsVal = (invoice as any).toCfs || invoice.portOfDischarge || '';
  const transporterVal = invoice.notes?.match(/Transporter:\s*([^|]+)/i)?.[1]?.trim() || invoice.sbNumbers || '';
  const vehicleVal = invoice.consigneeName || '';
  const minEcChargeRows = Math.max(6, items.length);

  const sheetInner = (
    <div className="relative overflow-hidden w-full bg-white text-slate-900 font-sans border-2 border-[#0F294A] p-0 text-[10px] leading-tight min-h-[1040px] flex flex-col justify-between print:border-[#0F294A] print:p-0">
      {/* Subtle Centered Official MSK Logo Watermark (Behind all content) */}
      <InvoiceWatermark />
      <div className="relative z-10 flex flex-col flex-1 justify-between space-y-0">
        <div>
          {/* ========================================== */}
          {/* 1. MASTER 3-COLUMN HEADER + NAVY BANNER */}
          {/* ========================================== */}
          <StandardInvoiceHeader
            settings={settings}
            documentTitle="EMPTY CONTAINER MOVEMENT & STORAGE INVOICE"
            qrDataUrl={qrDataUrl}
          />

          {/* ========================================== */}
          {/* 2. SUBHEADER METADATA BAR */}
          {/* ========================================== */}
          <div className="border-b border-[#0F294A] bg-[#EEF3F8]/60 px-3 py-1.5 grid grid-cols-3 gap-2 text-[10px]">
            <div>
              <span className="text-[#0F294A] font-bold">Invoice No: </span>
              <span className="font-mono font-bold text-[#DC2626]">{invoice.invoiceNumber || ''}</span>
            </div>
            <div>
              <span className="text-[#0F294A] font-bold">Date: </span>
              <span className="font-semibold text-slate-900">{formatDate(invoice.invoiceDate)}</span>
              {eir ? (
                <span className="ml-3"><span className="text-[#0F294A] font-bold">EIR: </span><span className="font-mono">{eir}</span></span>
              ) : null}
            </div>
            <div className="text-right">
              <span className="text-[#0F294A] font-bold">Payment Terms: </span>
              <span className="font-semibold text-slate-900">Net 15 Days</span>
            </div>
          </div>

          {/* ========================================== */}
          {/* 3. SUPPLIER / ISSUING DEPOT & BILL TO (TWO COLUMNS) */}
          {/* ========================================== */}
          <div className="border-b border-[#0F294A] grid grid-cols-12 text-[10.5px] bg-transparent">
            {/* Supplier / Issuing Depot (Left) */}
            <div className="col-span-6 p-2.5 border-r border-[#0F294A] space-y-1 bg-transparent">
              <div className="text-[9.5px] font-black text-[#0F294A] uppercase tracking-wider pb-0.5 border-b border-slate-200">
                SUPPLIER / ISSUING DEPOT:
              </div>
              <p className="text-xs font-bold text-slate-950">{settings.companyName || MSK_COMPANY_NAME}</p>
              <p className="text-slate-700 leading-relaxed text-[10px]">
                {MSK_REGISTERED_OFFICE_ADDRESS}
              </p>
              <p className="text-slate-900 font-bold pt-0.5 text-[10px]">
                State: <span className="font-semibold">Maharashtra</span> | State Code: <span className="font-mono">27</span>
              </p>
            </div>

            {/* Bill To (Right) */}
            <div className="col-span-6 p-2.5 space-y-1 bg-[#EEF3F8]/40">
              <div className="text-[9.5px] font-black text-[#0F294A] uppercase tracking-wider pb-0.5 border-b border-slate-300/70">
                BILL TO (RECIPIENT):
              </div>
              <p className="text-xs font-bold text-slate-950">{invoice.billToName || ''}</p>
              <p className="text-slate-700 whitespace-pre-line leading-relaxed text-[10px]">
                {invoice.billToAddress || ''}
              </p>
              {invoice.billToGstin ? (
                <p className="text-slate-900 font-bold pt-0.5 text-[10px]">
                  GSTIN: <span className="font-mono">{invoice.billToGstin}</span>
                </p>
              ) : null}
              {(invoice.billToState || invoice.billToStateCode) ? (
                <p className="text-slate-800 text-[9.5px]">
                  State: <span className="font-semibold">{invoice.billToState || ''}</span>
                  {invoice.billToStateCode ? <> | Code: <span className="font-mono font-bold">{invoice.billToStateCode}</span></> : null}
                </p>
              ) : null}
            </div>
          </div>

          {/* ========================================== */}
          {/* 4. CFS & TRANSPORT REFERENCE GROUNDING */}
          {/* ========================================== */}
          <div className="border-b border-[#0F294A] p-2.5 space-y-1.5 bg-[#EEF3F8]/35 text-[10px]">
            <div className="text-[9.5px] font-black text-[#0F294A] uppercase tracking-wider pb-0.5 border-b border-slate-300/70">
              CFS &amp; TRANSPORT REFERENCE GROUNDING
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <span className="text-slate-600 font-semibold">From CFS: </span>
                <span className="font-bold text-slate-900">{fromCfsVal}</span>
              </div>
              <div>
                <span className="text-slate-600 font-semibold">To CFS: </span>
                <span className="font-bold text-slate-900">{toCfsVal}</span>
              </div>
              <div>
                <span className="text-slate-600 font-semibold">Transporter: </span>
                <span className="font-bold text-slate-900">{transporterVal}</span>
              </div>
              <div>
                <span className="text-slate-600 font-semibold">Vehicle Number: </span>
                <span className="font-bold text-slate-900 font-mono">{vehicleVal}</span>
              </div>
              <div>
                <span className="text-slate-600 font-semibold">Currency: </span>
                <span className="font-bold text-slate-900 font-mono">{invoice.currency || 'INR'}</span>
              </div>
            </div>
          </div>

          {/* ========================================== */}
          {/* 5. CONTAINER DETAILS (CUSTOMER-FACING 6 COLUMNS) */}
          {/* ========================================== */}
          <div className="border-b-2 border-[#0F294A] overflow-hidden bg-transparent">
            <table className="w-full text-center border-collapse text-[10px] invoice-table-repeat">
              <thead>
                <tr className="bg-[#0F294A] text-white font-bold text-[8.5px] uppercase border-b border-[#0F294A]">
                  <th className="p-1.5 border-r border-[#1e3f6b] text-center w-[7%]">SR. NO.</th>
                  <th className="p-1.5 border-r border-[#1e3f6b] text-left pl-2 w-[23%]">CONTAINER NO.</th>
                  <th className="p-1.5 border-r border-[#1e3f6b] text-center w-[11%]">SIZE</th>
                  <th className="p-1.5 border-r border-[#1e3f6b] text-center w-[13%]">TYPE</th>
                  <th className="p-1.5 border-r border-[#1e3f6b] text-left pl-2 w-[23%]">EMPTY IN CFS</th>
                  <th className="p-1.5 text-left pl-2 w-[23%]">EMPTY OUT SFS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300">
                {containers.length === 0 ? (
                  <tr className="bg-transparent h-7">
                    <td className="p-1.5 border-r border-slate-300">&nbsp;</td>
                    <td className="p-1.5 border-r border-slate-300">&nbsp;</td>
                    <td className="p-1.5 border-r border-slate-300">&nbsp;</td>
                    <td className="p-1.5 border-r border-slate-300">&nbsp;</td>
                    <td className="p-1.5 border-r border-slate-300">&nbsp;</td>
                    <td className="p-1.5">&nbsp;</td>
                  </tr>
                ) : (
                  containers.map((c: any, idx: number) => {
                    const emptyInCfsVal = c.emptyInCfs || c.fromCfs || fromCfsVal || '';
                    const emptyOutSfsVal = c.emptyOutSfs || c.emptyOutCfs || c.toCfs || toCfsVal || '';

                    return (
                      <tr key={idx} className={idx % 2 === 1 ? 'bg-[#EEF3F8]/45' : 'bg-transparent'}>
                        <td className="p-1.5 border-r border-slate-300 text-center font-mono text-slate-700 text-[10px]">
                          {idx + 1}
                        </td>
                        <td className="p-1.5 border-r border-slate-300 text-left pl-2 font-bold font-mono text-slate-950 text-[10.5px]">
                          {c.containerNumber || ''}
                        </td>
                        <td className="p-1.5 border-r border-slate-300 text-slate-800 font-medium">
                          {c.size || ''}
                        </td>
                        <td className="p-1.5 border-r border-slate-300 text-slate-800 font-medium">
                          {c.type || ''}
                        </td>
                        <td className="p-1.5 border-r border-slate-300 text-left pl-2 text-slate-800 font-medium break-words">
                          {emptyInCfsVal}
                        </td>
                        <td className="p-1.5 text-left pl-2 text-slate-800 font-medium break-words">
                          {emptyOutSfsVal}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* ========================================== */}
        {/* 6. ITEMISED TARIFF & FINANCIAL CHARGES */}
        {/* ========================================== */}
        <div className="border-b-2 border-[#0F294A] overflow-hidden flex-1 bg-transparent">
          <table className="w-full text-[10px] border-collapse invoice-table-repeat">
            <thead>
              <tr className="bg-[#0F294A] text-white font-bold text-[8.5px] uppercase border-b border-[#0F294A]">
                <th className="p-1.5 border-r border-[#1e3f6b] text-center w-10">SR. NO.</th>
                <th className="p-1.5 border-r border-[#1e3f6b] text-left pl-2">DESCRIPTION OF SERVICE CHARGES</th>
                <th className="p-1.5 border-r border-[#1e3f6b] text-center w-20">SAC CODE</th>
                <th className="p-1.5 border-r border-[#1e3f6b] text-right pr-2 w-24">RATE (INR)</th>
                <th className="p-1.5 border-r border-[#1e3f6b] text-center w-14">QTY</th>
                <th className="p-1.5 text-right pr-2 w-28">TAXABLE VALUE (INR)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300">
              {items.map((item: any, idx: number) => {
                const lineTotal = item.taxableValue ?? item.amount ?? (Number(item.rate || 0) * Number(item.quantity || 1));
                return (
                  <tr key={idx} className={idx % 2 === 1 ? 'bg-[#EEF3F8]/45' : 'bg-transparent'}>
                    <td className="p-1.5 border-r border-slate-300 text-center text-slate-600 font-medium">
                      {item.srNo || idx + 1}
                    </td>
                    <td className="p-1.5 border-r border-slate-300 text-slate-900 font-semibold pl-2">
                      {item.description || ''}
                    </td>
                    <td className="p-1.5 border-r border-slate-300 text-center font-mono text-slate-700 text-[9.5px]">
                      {item.hsnSacCode || '996719'}
                    </td>
                    <td className="p-1.5 border-r border-slate-300 text-right pr-2 text-slate-800 font-mono">
                      {formatCurrency(item.rate)}
                    </td>
                    <td className="p-1.5 border-r border-slate-300 text-center font-bold text-slate-900">
                      {item.quantity}
                    </td>
                    <td className="p-1.5 text-right pr-2 font-mono font-bold text-slate-950">
                      {formatCurrency(lineTotal)}
                    </td>
                  </tr>
                );
              })}
              {items.length < minEcChargeRows &&
                Array.from({ length: minEcChargeRows - items.length }).map((_, padIdx) => {
                  const rIdx = items.length + padIdx;
                  return (
                    <tr key={`pad-${padIdx}`} className={rIdx % 2 === 1 ? 'bg-[#EEF3F8]/35' : 'bg-transparent'}>
                      <td className="p-2 border-r border-slate-300">&nbsp;</td>
                      <td className="p-2 border-r border-slate-300">&nbsp;</td>
                      <td className="p-2 border-r border-slate-300">&nbsp;</td>
                      <td className="p-2 border-r border-slate-300">&nbsp;</td>
                      <td className="p-2 border-r border-slate-300">&nbsp;</td>
                      <td className="p-2">&nbsp;</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>

        <div className="print-avoid-break">
        {/* ========================================== */}
        {/* 7. TOTALS SUMMARY BOX (RIGHT-ALIGNED) */}
        {/* ========================================== */}
        <div className="flex justify-end bg-transparent border-b border-[#0F294A]">
          <div className="w-72 border-l border-[#0F294A] overflow-hidden text-[10.5px]">
            <div className="flex justify-between items-center px-3 py-1 bg-transparent border-b border-slate-300">
              <span className="font-bold text-slate-700">Subtotal Taxable Amount</span>
              <span className="font-mono font-bold text-slate-950">{formatCurrency(taxableAmount)}</span>
            </div>

            {isInterState ? (
              <div className="flex justify-between items-center px-3 py-1 bg-transparent border-b border-slate-300">
                <span className="text-slate-600 font-medium">IGST @ {igstRate}%</span>
                <span className="font-mono text-slate-900">{formatCurrency(igstAmount)}</span>
              </div>
            ) : (
              <>
                <div className="flex justify-between items-center px-3 py-1 bg-transparent border-b border-slate-300">
                  <span className="text-slate-600 font-medium">CGST @ {cgstRate}%</span>
                  <span className="font-mono text-slate-900">{formatCurrency(cgstAmount)}</span>
                </div>
                <div className="flex justify-between items-center px-3 py-1 bg-transparent border-b border-slate-300">
                  <span className="text-slate-600 font-medium">SGST @ {sgstRate}%</span>
                  <span className="font-mono text-slate-900">{formatCurrency(sgstAmount)}</span>
                </div>
              </>
            )}

            <div className="flex justify-between items-center px-3 py-1.5 bg-[#EEF3F8]/80 font-bold">
              <span className="text-[#0F294A] text-xs">Total Invoice Value (INR)</span>
              <span className="font-mono font-black text-[#DC2626] text-sm">
                ₹ {formatCurrency(grandTotal)}
              </span>
            </div>
          </div>
        </div>

        {/* ========================================== */}
        {/* 8. AMOUNT IN WORDS & REMARKS */}
        {/* ========================================== */}
        <div className="border-b border-[#0F294A] px-3 py-1 bg-[#EEF3F8]/60 text-[10px]">
          <span className="font-bold text-[#0F294A]">Amount in words: </span>
          <span className="font-semibold text-slate-900 uppercase">{formattedWords}</span>
        </div>
        <div className="border-b border-[#0F294A] px-3 py-1.5 bg-transparent min-h-[28px]" data-testid="print-remarks-section">
          <span className="font-black text-[#0F294A] uppercase tracking-tight text-[9px] block">
            REMARKS:
          </span>
          <p className="text-[9px] text-slate-900 leading-snug whitespace-pre-wrap break-words min-h-[14px]">
            {typeof (invoice as any).remarks === 'string' ? (invoice as any).remarks : ''}
          </p>
        </div>

        {/* ========================================== */}
        {/* 9. TERMS & CONDITIONS AND BANK REMITTANCE */}
        {/* ========================================== */}
        <div className="border-b border-[#0F294A] grid grid-cols-12 text-[10px]">
          {/* Terms & Conditions (Left) */}
          <div className="col-span-7 p-2.5 border-r border-[#0F294A] space-y-1 bg-transparent">
            <div className="font-bold text-[#0F294A] uppercase tracking-tight text-[9.5px]">
              TERMS &amp; CONDITIONS
            </div>
            <div className="space-y-0.5 text-slate-700 text-[8.5px] leading-relaxed">
              {resolveStandardInvoiceTermsLines(invoice.terms).map((line, i) => (
                <p key={i} className={i === 3 ? 'font-semibold text-slate-900' : ''}>{line}</p>
              ))}
            </div>
          </div>

          {/* Bank Remittance Details (Right) */}
          <div className="col-span-5 p-2.5 space-y-1 bg-[#EEF3F8]/45">
            <div className="font-bold text-[#0F294A] uppercase tracking-tight text-[9.5px]">
              Bank Remittance Details:
            </div>
            <div className="text-[9px] space-y-0.5 text-slate-800">
              <p><span className="text-slate-500 font-semibold">Bank Name:</span> {settings.bankName}</p>
              <p><span className="text-slate-500 font-semibold">A/C Name:</span> {settings.bankAccountName}</p>
              <p><span className="text-slate-500 font-semibold">A/C Number:</span> <span className="font-mono font-bold">{settings.bankAccountNo}</span></p>
              <p><span className="text-slate-500 font-semibold">IFSC Code:</span> <span className="font-mono font-bold">{settings.bankIfsc}</span></p>
              <p><span className="text-slate-500 font-semibold">Branch:</span> {settings.bankBranch}</p>
            </div>
          </div>
        </div>

        {/* ========================================== */}
        {/* 10. DOCUMENT REF & AUTHORISED SIGNATURE */}
        {/* ========================================== */}
        <div className="grid grid-cols-12 items-center p-2.5 bg-transparent text-[10px]">
          <div className="col-span-7 space-y-0.5 text-slate-600">
            <p className="font-semibold text-[#0F294A]">
              Document Verification Reference
            </p>
            <p className="text-[8.5px] text-slate-500 font-mono">
              Ref: {verifyToken ? verifyToken.slice(0, 16).toUpperCase() : (invoice.invoiceNumber || 'EC-BILL')} | Scan QR to open PDF copy
            </p>
          </div>

          <div className="col-span-5 text-center space-y-1">
            <p className="font-bold text-[#0F294A] text-[10.5px]">
              For {settings.companyName || MSK_COMPANY_NAME}
            </p>
            <div className="h-12 flex items-center justify-center">
              {settings.signatureUrl ? (
                <img src={settings.signatureUrl} alt="Signature" className="h-10 w-auto object-contain" />
              ) : (
                <div className="w-36 border-b border-dashed border-slate-400 mt-7" />
              )}
            </div>
            <p className="text-[9px] text-slate-700 font-semibold">Authorised Signatory</p>
          </div>
        </div>

        {/* Footer Page Note */}
        <div className="flex justify-between items-center text-[8px] text-slate-500 px-2.5 pb-1 border-t border-slate-200 bg-transparent">
          <span>This is a computer generated Empty Container Tax Invoice under Rule 46 of CGST Rules, 2017.</span>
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
        {/* Top Control Bar - Sticky & Responsive */}
        <div className="bg-slate-900/95 border-b border-slate-800 px-3 sm:px-6 py-2.5 sm:py-3 flex flex-wrap items-center justify-between gap-2 no-print sticky top-0 z-10 backdrop-blur-md shrink-0">
          <div className="flex items-center gap-2 sm:gap-3">
            <span className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-full text-[11px] sm:text-xs font-semibold bg-teal-500/10 text-teal-400 border border-teal-500/20">
              <ShieldCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span>Empty Container</span>
            </span>
            <span className="text-[11px] sm:text-xs text-slate-300 font-mono font-bold truncate max-w-[150px] sm:max-w-none">
              Ref: {invoice.invoiceNumber}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              onClick={handleCopyVerifyUrl}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium transition-colors cursor-pointer"
              title="Copy QR Verification Link"
            >
              {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{copiedUrl ? 'Copied' : 'Copy Link'}</span>
            </button>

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
              onClick={handlePrint}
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

        {/* Scrollable Printable Document Container with Independent Horizontal & Vertical Scroll */}
        <div className="flex-1 overflow-auto p-2 sm:p-6 md:p-8 flex justify-start sm:justify-center bg-slate-200/70 print:p-0 print:bg-white print:overflow-visible">
          {/* Main A4 Document Sheet */}
          <div
            ref={printContainerRef}
            className="bg-white text-slate-900 border border-slate-300 shadow-xl rounded-none w-[794px] min-w-[760px] p-4 sm:p-5 text-[10.5px] leading-tight font-sans print:shadow-none print:border-none print:p-0 print:max-w-none print:w-full print:min-w-0 my-0 space-y-0"
          >
            {sheetInner}
          </div>
        </div>
      </div>

      {/* Email Send Modal */}
      {isEmailOpen && (
        <EmailSendModal
          isOpen={isEmailOpen}
          onClose={() => setIsEmailOpen(false)}
          invoice={invoice}
        />
      )}
    </div>
  );
};

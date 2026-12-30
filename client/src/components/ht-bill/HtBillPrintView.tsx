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
import { formatCurrency, numberToIndianWords } from '../../utils/currency';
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

interface HtBillPrintViewProps {
  invoice: Invoice;
  isOpen: boolean;
  onClose: () => void;
  companySettings?: any;
  displayMode?: 'modal' | 'inline';
}

export const HtBillPrintView: React.FC<HtBillPrintViewProps> = ({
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
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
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
      alert(err.message || 'Failed to download Invoice PDF. Please try again.');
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
    if (typeof dateVal === 'string') {
      const trimmed = dateVal.trim();
      const dmy = trimmed.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
      if (dmy) {
        return `${dmy[1].padStart(2, '0')}/${dmy[2].padStart(2, '0')}/${dmy[3]}`;
      }
    }
    const dt = new Date(dateVal);
    if (isNaN(dt.getTime())) return '';
    const day = String(dt.getDate()).padStart(2, '0');
    const month = String(dt.getMonth() + 1).padStart(2, '0');
    const year = dt.getFullYear();
    return `${day}/${month}/${year}`;
  };

  const formatDotDate = (dateVal?: any) => {
    const formatted = formatDate(dateVal);
    return formatted ? formatted.replace(/\//g, '.') : '';
  };

  // Dynamic containers, shipping bills & line items strictly from actual saved invoice data
  const containers = Array.isArray(invoice.containers) ? invoice.containers : [];
  const displayItems = Array.isArray(invoice.items) ? invoice.items : [];
  const shippingBills: any[] = (() => {
    if (Array.isArray((invoice as any).shippingBills) && (invoice as any).shippingBills.length > 0) {
      return (invoice as any).shippingBills;
    }
    const notesStr = invoice.notes || '';
    const sbMatch = notesStr.match(/\[SHIPPING_BILLS:(\[.*?\])\]/s);
    if (sbMatch?.[1]) {
      try {
        const parsed = JSON.parse(sbMatch[1]);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch { }
    }
    if (invoice.sbNumbers || (invoice as any).shippingBillNo) {
      return String(invoice.sbNumbers || (invoice as any).shippingBillNo)
        .split(',')
        .map((s: string) => s.trim())
        .filter(Boolean)
        .map((part: string, idx: number) => {
          const [num, dt] = part.split('/').map((x: string) => x.trim());
          return { srNo: idx + 1, sbNumber: num || part, sbDate: dt || '' };
        });
    }
    return [];
  })();

  // Tax calculations
  const isInterState = Boolean(invoice.isInterState || (invoice.igstAmount && invoice.igstAmount > 0));
  const cgstRate = invoice.cgstRate !== undefined ? invoice.cgstRate : 9;
  const sgstRate = invoice.sgstRate !== undefined ? invoice.sgstRate : 9;
  const igstRate = invoice.igstRate !== undefined ? invoice.igstRate : 18;
  const totalGstRate = isInterState ? igstRate : (cgstRate + sgstRate);

  // Compute calculated amounts for display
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
      hsnSacCode: item.hsnSacCode || '',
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
  const sumDiscount = itemsWithCalculations.reduce((acc, it) => acc + it.discount, 0);
  const taxableAmount = invoice.taxableAmount || itemsWithCalculations.reduce((acc, it) => acc + it.taxableValue, 0);
  const cgstAmount = invoice.cgstAmount !== undefined ? invoice.cgstAmount : (isInterState ? 0 : Math.round(taxableAmount * (cgstRate / 100) * 100) / 100);
  const sgstAmount = invoice.sgstAmount !== undefined ? invoice.sgstAmount : (isInterState ? 0 : Math.round(taxableAmount * (sgstRate / 100) * 100) / 100);
  const igstAmount = invoice.igstAmount !== undefined ? invoice.igstAmount : (isInterState ? Math.round(taxableAmount * (igstRate / 100) * 100) / 100 : 0);
  const totalGst = isInterState ? igstAmount : (cgstAmount + sgstAmount);
  const grandTotal = invoice.grandTotal || (taxableAmount + totalGst);

  const rawWords = invoice.amountInWords || numberToIndianWords(grandTotal);
  let formattedWords = rawWords;
  if (!formattedWords.toLowerCase().startsWith('inr') && !formattedWords.toLowerCase().startsWith('rs')) {
    formattedWords = `INR ${formattedWords}`;
  }
  if (!formattedWords.toLowerCase().endsWith('only')) {
    formattedWords = `${formattedWords} Only`;
  }

  const isProforma = (invoice as any).subtype === 'Proforma' ||
    (invoice as any).subtype === 'PERFORMO' ||
    Boolean(invoice.notes && (invoice.notes.includes('[SUBTYPE:Proforma]') || invoice.notes.includes('[SUBTYPE:PERFORMO]'))) ||
    (invoice as any).billType === 'Proforma' ||
    (invoice as any).billType === 'PERFORMO';
  const bannerTitle = isProforma ? 'Proforma INVOICE' : 'EXPORT TAX INVOICE';

  // Derived metadata strictly from saved job/invoice/container records (no hardcoded fake defaults)
  const containerTypeSummary = containers.length > 0
    ? `${containers.length} x ${containers[0]?.size || ''} ${containers[0]?.type || ''}`.trim()
    : '';
  const billTypeLabel = (invoice as any).headerBillType && String((invoice as any).headerBillType).trim()
    ? String((invoice as any).headerBillType).trim()
    : containerTypeSummary;
  const lineVal = invoice.vesselVoyage || invoice.job?.bookingDetails || '';
  const portOfLoadingVal = invoice.portOfLoading || invoice.job?.port || '';
  const portOfDischarge = invoice.portOfDischarge || invoice.job?.destination || '';

  const bookingNo = (invoice as any).bookingNo || invoice.job?.bookingDetails || '';
  const sealNo = (containers[0] as any)?.sealNo || '';
  const grossWeight = (invoice as any).grossWeight || invoice.job?.shipmentRef || '';
  const commodity = (invoice as any).commodity || invoice.job?.remarks || '';
  const cfsStuffing = invoice.portOfLoading || (containers[0]?.emptyGateInDate ? `Gate-In: ${formatDate(containers[0]?.emptyGateInDate)}` : '');

  const sheetInner = (
    <div className="relative overflow-hidden w-full h-full bg-white text-slate-900 font-sans border-2 border-[#0F294A] p-0 text-[10px] leading-tight flex flex-col justify-between print:border-[#0F294A] print:p-0" style={{ minHeight: '1040px' }}>
      {/* Subtle Centered Official MSK Logo Watermark (Behind all content) */}
      <InvoiceWatermark opacity={0.14} />

      <div className="relative z-10 space-y-0 flex-1 flex flex-col">
        {/* ============================================================ */}
        {/* 1. MASTER STANDARDIZED HEADER & DOCUMENT STRIP */}
        {/* ============================================================ */}
        <StandardInvoiceHeader
          settings={settings}
          documentTitle={bannerTitle}
          copyType={(invoice as any).copyType}
          qrDataUrl={qrDataUrl}
        />

        {/* ============================================================ */}
        {/* 2. BILL-TO AND DETAILS (50/50 TWO COLUMNS) */}
        {/* ============================================================ */}
        {(() => {
          const printNotes = invoice.notes || '';
          const printChaName = (invoice as any).chaName || (printNotes.match(/\[CHA:(.+?)\]/)?.[1]?.trim()) || '';
          const printJobNo = (invoice as any).jobNumber || (printNotes.match(/\[JOB_NO:(.+?)\]/)?.[1]?.trim()) || invoice.job?.jobNumber || '';
          const printJobDateStr = (invoice as any).jobDate
            ? formatDate((invoice as any).jobDate)
            : (printNotes.match(/\[JOB_DATE:(.+?)\]/)?.[1]?.trim()
              ? formatDate(printNotes.match(/\[JOB_DATE:(.+?)\]/)?.[1]?.trim())
              : (invoice.job?.createdAt ? formatDate(invoice.job.createdAt) : formatDate(invoice.invoiceDate)));
          const printExporterName = invoice.exporter?.name || (invoice as any).exporterName || (printNotes.match(/\[EXPORTER_NAME:(.+?)\]/)?.[1]?.trim()) || '';

          let printShippingBills: Array<{ sbNumber: string; sbDate?: string }> = [];
          if (Array.isArray((invoice as any).shippingBills) && (invoice as any).shippingBills.length > 0) {
            printShippingBills = (invoice as any).shippingBills.filter((s: any) => s && s.sbNumber && String(s.sbNumber).trim());
          } else {
            const sbMatch = printNotes.match(/\[SHIPPING_BILLS:(\[.*?\])\]/s);
            if (sbMatch && sbMatch[1]) {
              try {
                printShippingBills = JSON.parse(sbMatch[1]).filter((s: any) => s && s.sbNumber && String(s.sbNumber).trim());
              } catch { }
            }
          }

          if (printShippingBills.length === 0 && (invoice.sbNumbers || invoice.shippingBillNo)) {
            const rawSb = String(invoice.sbNumbers || invoice.shippingBillNo);
            const parts = rawSb.split(',').map((s: string) => s.trim()).filter(Boolean);
            printShippingBills = parts.map((part: string) => {
              const [num, dt] = part.split('/').map((s: string) => s.trim());
              return { sbNumber: num || part, sbDate: dt || '' };
            });
          }

          return (
            <div className="grid grid-cols-2 border-b-2 border-[#0F294A] text-[10px] bg-transparent">
              {/* LEFT: BILL TO (RECIPIENT CUSTOMER) */}
              <div className="p-2.5 sm:p-3 border-r-2 border-[#0F294A] space-y-1.5 bg-transparent">
                <p className="font-black text-[#0F294A] uppercase tracking-wide text-[10px]">
                  BILL TO (RECIPIENT CUSTOMER):
                </p>
                <p className="font-bold text-slate-950 text-[11px]">
                  {invoice.billToName || ''}
                </p>
                <p className="text-slate-700 text-[9.5px] leading-snug whitespace-pre-line">
                  {invoice.billToAddress || ''}
                </p>
                <p className="font-bold text-slate-950 pt-0.5">
                  GSTIN : <span className="font-mono">{invoice.billToGstin || ''}</span>
                </p>
                <div className="pt-1 text-[9.5px] text-slate-800">
                  <span className="font-medium">State : </span>
                  <span className="font-bold text-slate-950">{invoice.billToState || ''}</span>
                  <span className="font-medium ml-4">Code : </span>
                  <span className="font-mono font-bold text-slate-950">{invoice.billToStateCode || ''}</span>
                </div>
              </div>

              {/* RIGHT: DETAILS */}
              <div className="p-2.5 sm:p-3 space-y-1.5 bg-[#EEF3F8]/40">
                <p className="font-black text-[#0F294A] uppercase tracking-wide text-[10px]">
                  DETAILS :
                </p>
                <div className="grid grid-cols-12 gap-y-1.5 text-[9.5px]">
                  <span className="col-span-4 text-slate-600">Inv no / Date :</span>
                  <div className="col-span-8 font-bold text-slate-950 font-mono flex flex-wrap items-center gap-x-3">
                    <span>{invoice.invoiceNumber}</span>
                    <span className="text-slate-400 font-normal">/</span>
                    <span>{formatDate(invoice.invoiceDate)}</span>
                  </div>

                  <span className="col-span-4 text-slate-600">Job no / Date :</span>
                  <div className="col-span-8 font-semibold text-slate-900 font-mono flex flex-wrap items-center gap-x-3">
                    {printJobNo && <span>{printJobNo}</span>}
                    {printJobNo && printJobDateStr && <span className="text-slate-400 font-normal">/</span>}
                    {printJobNo && printJobDateStr && <span>{printJobDateStr}</span>}
                  </div>

                  {printShippingBills.length <= 1 ? (
                    <>
                      <span className="col-span-4 text-slate-600">Shipping Bill :</span>
                      <div className="col-span-8 font-semibold text-slate-900 font-mono">
                        {printShippingBills.length === 0 ? (
                          <span>&nbsp;</span>
                        ) : (
                          <span>
                            {printShippingBills[0].sbNumber}
                            {printShippingBills[0].sbDate ? ` / ${formatDotDate(printShippingBills[0].sbDate)}` : ''}
                          </span>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="col-span-12 space-y-0.5 py-0.5">
                      <span className="block text-slate-600">
                        Shipping Bill ({printShippingBills.length}) :
                      </span>
                      <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 font-semibold text-slate-900 font-mono text-[8.5px] leading-tight">
                        {printShippingBills.slice(0, 10).map((sb, idx) => (
                          <span key={idx} className="break-words">
                            {idx + 1}. {sb.sbNumber}{sb.sbDate ? ` / ${formatDotDate(sb.sbDate)}` : ''}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <span className="col-span-4 text-slate-600">Exporter :</span>
                  <span className="col-span-8 font-semibold text-slate-950 truncate" title={printExporterName}>
                    {printExporterName}
                  </span>

                  <span className="col-span-4 text-slate-600">CHA name :</span>
                  <span className="col-span-8 font-semibold text-slate-950 truncate" title={printChaName}>
                    {printChaName}
                  </span>
                </div>
              </div>
            </div>
          );
        })()}

        {/* ============================================================ */}
        {/* 3. SHIPMENT INFORMATION (4-COLUMN HORIZONTAL TABLE) */}
        {/* ============================================================ */}
        <div className="border-b-2 border-[#0F294A] overflow-hidden bg-transparent print-avoid-break">
          <table className="w-full text-center border-collapse text-[9.5px] bg-transparent">
            <thead>
              <tr className="bg-[#0F294A] text-white font-bold text-[9px] uppercase divide-x divide-[#1E3A5F]">
                <th className="py-1.5 px-2 w-[25%]">Bill Type</th>
                <th className="py-1.5 px-2 w-[25%]">Line</th>
                <th className="py-1.5 px-2 w-[25%]">Port of Loading</th>
                <th className="py-1.5 px-2 w-[25%]">Port of Discharge</th>
              </tr>
            </thead>
            <tbody>
              <tr className="divide-x divide-slate-300 bg-transparent font-medium text-slate-900">
                <td className="py-2 px-2 font-bold">{billTypeLabel}</td>
                <td className="py-2 px-2 font-mono">{lineVal}</td>
                <td className="py-2 px-2">{portOfLoadingVal}</td>
                <td className="py-2 px-2">{portOfDischarge}</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* ============================================================ */}
        {/* 4. CONTAINER DETAILS — CONTINUOUS 12-COLUMN TABLE */}
        {/* ============================================================ */}
        {/* ============================================================ */}
        {/* 4A. CONTAINER DETAILS TABLE (EXACT 14 COLUMNS IN ORDER) */}
        {/* ============================================================ */}
        <div className="border-b-2 border-[#0F294A] overflow-hidden bg-transparent">
          <div className="bg-[#EEF3F8] border-b border-[#0F294A] px-2.5 py-1 text-[9px] font-black text-[#0F294A] uppercase tracking-wide">
            Container Details:
          </div>
          <table className="w-full text-center border-collapse text-[7.5px] leading-tight invoice-table-repeat bg-transparent">
            <thead>
              <tr className="bg-[#0F294A] text-white font-bold text-[7px] uppercase divide-x divide-[#1E3A5F]">
                <th className="py-1.5 px-1 w-[3.5%] text-center">Sr. No.</th>
                <th className="py-1.5 px-1 w-[10%] text-left">Container No</th>
                <th className="py-1.5 px-1 w-[4.5%] text-center">Size</th>
                <th className="py-1.5 px-1 w-[4.5%] text-center">Type</th>
                <th className="py-1.5 px-1 w-[7%] text-center">Cargo Type</th>
                <th className="py-1.5 px-1 w-[5.5%] text-center">PKGS</th>
                <th className="py-1.5 px-1 w-[7%] text-center">Gross Weight</th>
                <th className="py-1.5 px-1 w-[7.5%] text-center">In Date</th>
                <th className="py-1.5 px-1 w-[7.5%] text-center">Stuffing Date</th>
                <th className="py-1.5 px-1 w-[7.5%] text-center">Movement Date</th>
                <th className="py-1.5 px-1 w-[7.5%] text-center">Gate Out Date</th>
                <th className="py-1.5 px-1 w-[16%] text-left">PO/Ref/Booking No</th>
                <th className="py-1.5 px-1 w-[6%] text-center">Empty Days</th>
                <th className="py-1.5 px-1 w-[6%] text-center">Loaded Days</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300">
              {containers.length === 0 ? (
                <tr className="bg-transparent">
                  <td colSpan={14} className="py-2 px-2 text-center text-[8px] text-slate-400 italic">
                    No container entries recorded for this invoice
                  </td>
                </tr>
              ) : (
                containers.map((c: any, i: number) => {
                  const cCoNo = c.containerNumber || '';
                  const cSize = c.size || '';
                  const cType = c.type || '';
                  const cCargoType = c.cargoType || '';
                  const cPkgs = c.packages ?? '';
                  const cWeight = c.grossWeight ?? '';
                  const cInDate = formatDate(c.emptyGateInDate || c.cartingDate);
                  const cStuffing = formatDate(c.stuffingDate);
                  const cMovement = formatDate(c.movementDate);
                  const cGateOut = formatDate(c.lddOutDate);
                  const cBooking = c.bookingRef || c.workNumber || '';

                  let cEmptyDays = Number(c.emptyGroundDays ?? c.emptyGr ?? 0) || 0;
                  if (!cEmptyDays && (c.emptyGateInDate || c.cartingDate) && c.stuffingDate) {
                    const d1 = new Date(c.emptyGateInDate || c.cartingDate);
                    const d2 = new Date(c.stuffingDate);
                    if (!isNaN(d1.getTime()) && !isNaN(d2.getTime()) && d2 >= d1) {
                      cEmptyDays = Math.floor((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24)) + 1;
                    }
                  }

                  let cLoadedDays = Number(c.loadedGroundDays || 0) || 0;
                  if (!cLoadedDays && c.loadedGr && /^\d+/.test(String(c.loadedGr).trim())) {
                    cLoadedDays = Number(String(c.loadedGr).trim().match(/^(\d+)/)?.[1] || 0);
                  }
                  if (!cLoadedDays && c.stuffingDate && (c.lddOutDate || c.movementDate)) {
                    const d1 = new Date(c.stuffingDate);
                    const d2 = new Date(c.lddOutDate || c.movementDate);
                    if (!isNaN(d1.getTime()) && !isNaN(d2.getTime()) && d2 >= d1) {
                      cLoadedDays = Math.floor((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24)) + 1;
                    }
                  }

                  return (
                    <tr key={i} className={`divide-x divide-slate-200 print:break-inside-avoid ${i % 2 === 1 ? 'bg-[#EEF3F8]/45' : 'bg-transparent'}`}>
                      <td className="py-1 px-1 font-mono text-center text-slate-700">{c.srNo || i + 1}</td>
                      <td className="py-1 px-1 font-bold font-mono text-slate-950 text-left break-words">{cCoNo}</td>
                      <td className="py-1 px-1 text-slate-800">{cSize}</td>
                      <td className="py-1 px-1 text-slate-800">{cType}</td>
                      <td className="py-1 px-1 text-slate-700 break-words">{cCargoType}</td>
                      <td className="py-1 px-1 text-slate-800 font-mono">{cPkgs}</td>
                      <td className="py-1 px-1 text-slate-800 font-mono">{cWeight}</td>
                      <td className="py-1 px-1 text-slate-700">{cInDate}</td>
                      <td className="py-1 px-1 text-slate-700">{cStuffing}</td>
                      <td className="py-1 px-1 text-slate-700">{cMovement}</td>
                      <td className="py-1 px-1 text-slate-700">{cGateOut}</td>
                      <td className="py-1 px-1 font-semibold text-slate-900 text-left break-words">{cBooking}</td>
                      <td className="py-1 px-1 font-bold text-slate-900">{cEmptyDays > 0 ? cEmptyDays : ''}</td>
                      <td className="py-1 px-1 font-bold text-slate-900">{cLoadedDays > 0 ? cLoadedDays : ''}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* ============================================================ */}
        {/* 4B. SHIPPING BILL DETAILS TABLE (EXACT 12 COLUMNS IN ORDER) */}
        {/* ============================================================ */}
        <div className="border-b-2 border-[#0F294A] overflow-hidden bg-transparent">
          <div className="bg-[#EEF3F8] border-b border-[#0F294A] px-2.5 py-1 text-[9px] font-black text-[#0F294A] uppercase tracking-wide">
            Shipping Bill Details:
          </div>
          <table className="w-full text-center border-collapse text-[7.5px] leading-tight invoice-table-repeat bg-transparent">
            <thead>
              <tr className="bg-[#0F294A] text-white font-bold text-[7px] uppercase divide-x divide-[#1E3A5F]">
                <th className="py-1.5 px-1 w-[3.5%] text-center">Sr. No.</th>
                <th className="py-1.5 px-1 w-[9%] text-left">SB No.</th>
                <th className="py-1.5 px-1 w-[7.5%] text-center">SB Date</th>
                <th className="py-1.5 px-1 w-[5.5%] text-center">PKGS</th>
                <th className="py-1.5 px-1 w-[8%] text-center">Carting Weight</th>
                <th className="py-1.5 px-1 w-[6.5%] text-center">Area</th>
                <th className="py-1.5 px-1 w-[7.5%] text-center">Carting Date</th>
                <th className="py-1.5 px-1 w-[7.5%] text-center">Stuffing Date</th>
                <th className="py-1.5 px-1 w-[21%] text-left">Cargo Descriptions</th>
                <th className="py-1.5 px-1 w-[6%] text-center">Storage Days</th>
                <th className="py-1.5 px-1 w-[10%] text-left">Vehicle No</th>
                <th className="py-1.5 px-1 w-[8%] text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300">
              {shippingBills.length === 0 ? (
                <tr className="bg-transparent">
                  <td colSpan={12} className="py-2 px-2 text-center text-[8px] text-slate-400 italic">
                    No shipping bill entries recorded for this invoice
                  </td>
                </tr>
              ) : (
                shippingBills.map((sb: any, i: number) => (
                  <tr key={i} className={`divide-x divide-slate-200 print:break-inside-avoid ${i % 2 === 1 ? 'bg-[#EEF3F8]/45' : 'bg-transparent'}`}>
                    <td className="py-1 px-1 font-mono text-center text-slate-700">{sb.srNo || i + 1}</td>
                    <td className="py-1 px-1 font-bold font-mono text-slate-950 text-left break-words">{sb.sbNumber || ''}</td>
                    <td className="py-1 px-1 text-slate-700">{formatDate(sb.sbDate)}</td>
                    <td className="py-1 px-1 text-slate-800 font-mono">{sb.packages ?? ''}</td>
                    <td className="py-1 px-1 text-slate-800 font-mono">{sb.cartingWeight ?? ''}</td>
                    <td className="py-1 px-1 text-slate-700 break-words">{sb.area || ''}</td>
                    <td className="py-1 px-1 text-slate-700">{formatDate(sb.cartingDate)}</td>
                    <td className="py-1 px-1 text-slate-700">{formatDate(sb.stuffingDate)}</td>
                    <td className="py-1 px-1 text-slate-900 text-left break-words whitespace-pre-wrap">{sb.cargoDescription || ''}</td>
                    <td className="py-1 px-1 font-bold text-slate-900">{Number(sb.storageDays || 0) > 0 ? sb.storageDays : ''}</td>
                    <td className="py-1 px-1 font-mono text-slate-800 text-left break-words">{sb.vehicleNumber || ''}</td>
                    <td className="py-1 px-1 font-mono font-bold text-slate-950 text-right">
                      {Number(sb.amount || 0) > 0 ? formatCurrency(Number(sb.amount), invoice.currency) : ''}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* ============================================================ */}
        {/* 5. MAIN FINANCIAL TABLE (EXACT 10 COLUMNS IN ORDER) */}
        {/* ============================================================ */}
        <div className="border-b-2 border-[#0F294A] overflow-hidden flex-1 flex flex-col bg-transparent">
          <table className="w-full text-left border-collapse text-[9px] invoice-table-repeat bg-transparent">
            <thead>
              <tr className="bg-[#0F294A] text-white font-bold text-[8px] uppercase divide-x divide-[#1E3A5F]">
                <th className="py-2 px-1 text-center w-[4%]">Sr. No.</th>
                <th className="py-2 px-1.5 w-[30%]">Description</th>
                <th className="py-2 px-1 text-center w-[9%]">HSN/SAC Code</th>
                <th className="py-2 px-1 text-center w-[5%]">Qty</th>
                <th className="py-2 px-1 text-right w-[8%]">Rate</th>
                <th className="py-2 px-1 text-right w-[10%]">Amount</th>
                <th className="py-2 px-1 text-right w-[7%]">Discount</th>
                <th className="py-2 px-1 text-right w-[10%]">Taxable value</th>
                <th className="py-2 px-1 text-right w-[9%]">Total GST<br />(CGST + SGST)</th>
                <th className="py-2 px-1.5 text-right w-[8%]">SubTotal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {itemsWithCalculations.map((item, idx) => (
                <tr key={idx} className={`divide-x divide-slate-200 ${idx % 2 === 1 ? 'bg-[#EEF3F8]/45' : 'bg-transparent'}`}>
                  <td className="py-2 px-1 text-center font-mono text-slate-600">{item.srNo}</td>
                  <td className="py-2 px-1.5 font-bold text-slate-950 leading-snug">
                    {isProforma ? item.description : String(item.description || '').toUpperCase()}
                  </td>
                  <td className="py-2 px-1 text-center font-mono text-slate-700">{item.hsnSacCode}</td>
                  <td className="py-2 px-1 text-center font-bold text-slate-900">{item.quantity}</td>
                  <td className="py-2 px-1 text-right font-mono text-slate-800">{formatCurrency(item.rate)}</td>
                  <td className="py-2 px-1 text-right font-mono text-slate-800">{formatCurrency(item.amount)}</td>
                  <td className="py-2 px-1 text-right font-mono text-slate-600">{item.discount > 0 ? formatCurrency(item.discount) : ''}</td>
                  <td className="py-2 px-1 text-right font-mono font-bold text-slate-950">{formatCurrency(item.taxableValue)}</td>
                  <td className="py-2 px-1 text-right font-mono text-slate-800">{formatCurrency(item.gstAmount)}</td>
                  <td className="py-2 px-1.5 text-right font-mono font-bold text-slate-950">{formatCurrency(item.subTotal)}</td>
                </tr>
              ))}
              {/* Structured blank filler rows preserving bordered printable structure on sparse bills */}
              {Array.from({ length: Math.max(0, 6 - itemsWithCalculations.length) }).map((_, idx) => (
                <tr key={`empty-ht-${idx}`} className="divide-x divide-slate-200 h-[26px] bg-transparent">
                  <td className="py-1.5 px-1">&nbsp;</td>
                  <td className="py-1.5 px-1.5">&nbsp;</td>
                  <td className="py-1.5 px-1">&nbsp;</td>
                  <td className="py-1.5 px-1">&nbsp;</td>
                  <td className="py-1.5 px-1">&nbsp;</td>
                  <td className="py-1.5 px-1">&nbsp;</td>
                  <td className="py-1.5 px-1">&nbsp;</td>
                  <td className="py-1.5 px-1">&nbsp;</td>
                  <td className="py-1.5 px-1">&nbsp;</td>
                  <td className="py-1.5 px-1.5">&nbsp;</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* ============================================================ */}
        {/* 6. TOTALS SECTION */}
        {/* ============================================================ */}
        <div className="grid grid-cols-12 border-b-2 border-[#0F294A] bg-transparent print-avoid-break">
          {/* Left: Amount in Words + Remarks */}
          <div className="col-span-7 p-2 border-r-2 border-[#0F294A] flex flex-col justify-between bg-transparent">
            <div className="space-y-0.5">
              <span className="font-black text-[#0F294A] uppercase tracking-tight text-[9px] block">
                Total Invoice Amount in words:
              </span>
              <p className="font-bold text-slate-900 text-[9.5px] leading-snug uppercase">
                {formattedWords}
              </p>
            </div>
            <div className="pt-1.5 mt-1.5 border-t border-slate-300 min-h-[28px]" data-testid="print-remarks-section">
              <span className="font-black text-[#0F294A] uppercase tracking-tight text-[9px] block">
                REMARKS:
              </span>
              <p className="text-[9px] text-slate-900 leading-snug whitespace-pre-wrap break-words min-h-[14px]">
                {typeof (invoice as any).remarks === 'string' ? (invoice as any).remarks : ''}
              </p>
            </div>
            <div className="pt-1 text-[7.5px] text-slate-500 font-mono">
              Note: System calculated according to GST Place of Supply rules.
            </div>
          </div>

          {/* Right: Detailed Financial Summary */}
          <div className="col-span-5 divide-y divide-slate-200 text-[9.5px] bg-[#EEF3F8]/45">
            <div className="flex justify-between py-1 px-2">
              <span className="text-slate-700">Subtotal</span>
              <span className="font-mono font-bold text-slate-950">₹ {formatCurrency(sumAmount)}</span>
            </div>
            {sumDiscount > 0 && (
              <div className="flex justify-between py-1 px-2 text-emerald-700">
                <span>Discount Adjustment</span>
                <span className="font-mono font-bold">- ₹ {formatCurrency(sumDiscount)}</span>
              </div>
            )}
            <div className="flex justify-between py-1 px-2 bg-[#EEF3F8]/70 font-semibold">
              <span className="text-slate-800">Taxable Value</span>
              <span className="font-mono text-slate-950">₹ {formatCurrency(taxableAmount)}</span>
            </div>
            {isInterState ? (
              <div className="flex justify-between py-1 px-2">
                <span className="text-slate-700">IGST @ {igstRate}%</span>
                <span className="font-mono font-bold text-slate-900">₹ {formatCurrency(igstAmount)}</span>
              </div>
            ) : (
              <>
                <div className="flex justify-between py-1.5 px-2.5">
                  <span className="text-slate-700">CGST @ {cgstRate}%</span>
                  <span className="font-mono text-slate-900">₹ {formatCurrency(cgstAmount)}</span>
                </div>
                <div className="flex justify-between py-1.5 px-2.5">
                  <span className="text-slate-700">SGST @ {sgstRate}%</span>
                  <span className="font-mono text-slate-900">₹ {formatCurrency(sgstAmount)}</span>
                </div>
              </>
            )}
            <div className="flex justify-between py-1.5 px-2.5 font-semibold">
              <span className="text-slate-800">Total GST ({isInterState ? 'IGST' : 'CGST + SGST'})</span>
              <span className="font-mono text-slate-950">₹ {formatCurrency(totalGst)}</span>
            </div>
            <div className="flex justify-between py-2 px-2.5 bg-[#EEF3F8]/85 border-t-2 border-[#0F294A] font-black text-[11px]">
              <span className="uppercase text-[#0F294A]">Total Invoice Value (INR)</span>
              <span className="font-mono text-sm font-black text-[#DC2626]">₹ {formatCurrency(grandTotal)}</span>
            </div>
          </div>
        </div>

        {/* ============================================================ */}
        {/* 7. FOOTER — TERMS & CONDITIONS (LEFT) + BANK DETAILS (RIGHT) */}
        {/* ============================================================ */}
        <div className="mt-auto print-avoid-break">
          <div className="grid grid-cols-12 border-b-2 border-[#0F294A] text-[9px] bg-transparent">
            {/* LEFT: Common Statutory Terms & Conditions */}
            <div className="col-span-7 p-2.5 sm:p-3 border-r-2 border-[#0F294A] space-y-1.5 bg-transparent">
              <h4 className="font-black text-[#0F294A] uppercase text-[9.5px]">TERMS &amp; CONDITIONS</h4>
              <div className="space-y-1 text-slate-700 text-[8px] leading-relaxed">
                {resolveStandardInvoiceTermsLines(invoice.terms).map((line, i) => (
                  <p key={i} className={i === 3 ? 'font-semibold text-slate-900' : ''}>{line}</p>
                ))}
              </div>
            </div>

            {/* RIGHT: Bank Remittance Details */}
            <div className="col-span-5 p-2.5 sm:p-3 bg-[#EEF3F8]/55 space-y-1.5">
              <h4 className="font-black text-[#0F294A] uppercase text-[9.5px] pb-1 border-b border-slate-300">
                Bank Remittance Details:
              </h4>
              <div className="grid grid-cols-3 gap-1 text-[8.5px]">
                <span className="text-slate-600">Bank Name:</span>
                <span className="col-span-2 font-bold text-slate-900">{settings?.bankName || 'ICICI Bank'}</span>
                <span className="text-slate-600">A/C Name:</span>
                <span className="col-span-2 font-bold text-slate-900">{settings?.bankAccountName || 'MSK LOGISTIC SOLUTION'}</span>
                <span className="text-slate-600">A/C Number:</span>
                <span className="col-span-2 font-mono font-bold text-slate-950">{settings?.bankAccountNo || '574005000006'}</span>
                <span className="text-slate-600">IFSC Code:</span>
                <span className="col-span-2 font-mono font-bold text-slate-950">{settings?.bankIfsc || 'ICIC0005740'}</span>
                <span className="text-slate-600">Branch:</span>
                <span className="col-span-2 text-slate-800">{settings?.bankBranch || 'Dronagiri Node (Nhava Sheva)'}</span>
              </div>
            </div>
          </div>

          {/* 8. BOTTOM FOOTER BAR — DOCUMENT REF & AUTHORISED SIGNATORY */}
          <div className="grid grid-cols-12 items-center p-2.5 sm:p-3 bg-transparent">
            <div className="col-span-7 text-[8.5px] text-slate-600 space-y-1">
              <p className="font-semibold text-[#0F294A]">
                Document Verification Reference
              </p>
              <p className="text-[7.5px] font-mono text-slate-600">
                Ref: {invoice.verificationToken ? invoice.verificationToken.slice(0, 16).toUpperCase() : (invoice.invoiceNumber || 'MSK-BILL')}
              </p>
              <p className="text-[7.5px] text-slate-500">
                System-generated GST invoice. Scan top-right QR code to open PDF copy.
              </p>
            </div>
            <div className="col-span-5 text-center space-y-1">
              <p className="text-[9px] font-bold text-[#0F294A] uppercase">
                For {settings?.companyName || 'MSK LOGISTIC SOLUTION'}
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
          <div className="flex justify-end pr-2 pt-0.5 pb-0.5 border-t border-slate-200 bg-[#EEF3F8]/40">
            <span className="text-[7px] text-slate-500 font-mono">Page 1 of 1</span>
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
              <span>Export Tax Invoice</span>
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

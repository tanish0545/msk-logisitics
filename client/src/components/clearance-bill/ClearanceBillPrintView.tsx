import React, { useEffect, useState, useRef } from 'react';
import QRCode from 'qrcode';
import { Printer, Download, X, Check, Link as LinkIcon, Mail } from 'lucide-react';
import { Invoice, CompanySettings } from '../../types/index';
import { api } from '../../services/api';
import { formatCurrency, numberToIndianWords } from '../../utils/currency';
import { EmailSendModal } from '../email/EmailSendModal';
import { StandardInvoiceHeader } from '../common/StandardInvoiceHeader';
import { InvoiceWatermark } from '../common/InvoiceWatermark';
import {
  MSK_COMPANY_NAME,
  MSK_REGISTERED_OFFICE_ADDRESS,
  MSK_GSTIN,
  MSK_PAN,
  MSK_TAN,
  MSK_PHONE,
  MSK_EMAIL,
  MSK_WEBSITE,
  resolveStandardInvoiceTermsLines,
} from '../../constants/company';

interface ClearanceBillPrintViewProps {
  invoice: Invoice & { clearanceMeta?: any };
  isOpen?: boolean;
  onClose: () => void;
  companySettings?: CompanySettings | null;
  displayMode?: 'modal' | 'inline';
}

export const ClearanceBillPrintView: React.FC<ClearanceBillPrintViewProps> = ({
  invoice,
  isOpen = true,
  onClose,
  companySettings,
  displayMode = 'modal',
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [isEmailOpen, setIsEmailOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const printContainerRef = useRef<HTMLDivElement>(null);

  const verifyToken = invoice.verificationToken;
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const isLocal = origin.includes('localhost') || origin.includes('127.0.0.1');
  const base = isLocal ? 'https://msk-logisticsolution-erp.vercel.app' : origin;
  const verifyUrl = verifyToken ? `${base}/bills/${verifyToken}.pdf` : `${base}/invoices`;

  useEffect(() => {
    if (!isOpen) return;
    QRCode.toDataURL(verifyUrl, {
      width: 360,
      margin: 2,
      color: { dark: '#000000', light: '#ffffff' },
      errorCorrectionLevel: 'M',
    })
      .then((url) => setQrDataUrl(url))
      .catch((err) => console.error('Failed generating QR for Clearance Bill:', err));
  }, [isOpen, verifyUrl]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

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

  let meta: any = (invoice as any).clearanceMeta || {};
  if ((!meta || Object.keys(meta).length === 0) && invoice.notes) {
    const rawNotes = String(invoice.notes);
    const tag = '[CLEARANCE_META:';
    const tagStart = rawNotes.indexOf(tag);
    if (tagStart >= 0) {
      const jsonStart = tagStart + tag.length;
      let depth = 0;
      let inStr = false;
      let esc = false;
      let jsonEnd = -1;
      for (let i = jsonStart; i < rawNotes.length; i++) {
        const ch = rawNotes[i];
        if (esc) { esc = false; continue; }
        if (ch === '\\') { esc = true; continue; }
        if (ch === '"') { inStr = !inStr; continue; }
        if (!inStr) {
          if (ch === '{') depth++;
          else if (ch === '}') {
            depth--;
            if (depth === 0) { jsonEnd = i + 1; break; }
          }
        }
      }
      if (jsonEnd > jsonStart) {
        try {
          meta = JSON.parse(rawNotes.slice(jsonStart, jsonEnd));
        } catch {}
      }
    }
  }

  const fmtDate = (d?: string | Date | null) => {
    if (!d) return '';
    const dt = new Date(d);
    if (isNaN(dt.getTime())) return String(d);
    return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  const items = invoice.items || [];
  const lineDetails: any[] = Array.isArray(meta.lineDetails) ? meta.lineDetails : [];
  const isInterState = Boolean(invoice.isInterState);

  const enrichedLines = items.map((it: any, idx: number) => {
    const ld = lineDetails[idx] || {};
    const cur = ld.currency || 'INR';
    const rate = Number(it.rate || 0);
    const qty = Number(it.quantity ?? 1);
    const amtCur = ld.amountCur ?? Math.round(rate * qty * 100) / 100;
    const exRate = Number(ld.exchangeRate ?? 1) || 1;
    const taxType = (ld.taxType || 'T').toUpperCase();
    const nonGst = Number(ld.nonGstValue ?? (['P', 'E', 'N'].includes(taxType) ? amtCur * exRate : 0));
    const taxable = Number(it.taxableValue ?? (['P', 'E', 'N'].includes(taxType) ? 0 : amtCur * exRate));
    const cgstPct = Number(it.cgstRate ?? 0);
    const cgstAmt = Number(it.cgstAmount ?? 0);
    const sgstPct = Number(it.sgstRate ?? 0);
    const sgstAmt = Number(it.sgstAmount ?? 0);
    const igstPct = Number(it.igstRate ?? 0);
    const igstAmt = Number(it.igstAmount ?? 0);
    const totalInr = Number(ld.totalInr ?? it.totalAmount ?? (nonGst + taxable + cgstAmt + sgstAmt + igstAmt));
    return {
      srNo: it.srNo || idx + 1,
      description: it.description || '',
      sac: it.hsnSacCode || '',
      cur,
      rate,
      qty,
      amtCur,
      exRate,
      taxType,
      nonGst,
      taxable,
      cgstPct,
      cgstAmt,
      sgstPct,
      sgstAmt,
      igstPct,
      igstAmt,
      totalInr,
    };
  });

  const subNonGst = enrichedLines.reduce((s, r) => s + r.nonGst, 0);
  const subTaxable = enrichedLines.reduce((s, r) => s + r.taxable, 0);
  const subCgst = enrichedLines.reduce((s, r) => s + (r.taxType === 'R' ? 0 : r.cgstAmt), 0);
  const subSgst = enrichedLines.reduce((s, r) => s + (r.taxType === 'R' ? 0 : r.sgstAmt), 0);
  const subIgst = enrichedLines.reduce((s, r) => s + (r.taxType === 'R' ? 0 : r.igstAmt), 0);
  const subTotalAll = enrichedLines.reduce((s, r) => s + r.totalInr, 0);

  // SAC summary grouping
  const sacMap = new Map<string, { sac: string; pct: number; taxable: number; cgst: number; sgst: number; igst: number }>();
  enrichedLines.forEach((r) => {
    if (r.taxable <= 0 || r.taxType === 'R') return;
    const pct = isInterState ? r.igstPct : r.cgstPct;
    const key = `${r.sac}|${pct}`;
    const prev = sacMap.get(key) || { sac: r.sac || '996712', pct, taxable: 0, cgst: 0, sgst: 0, igst: 0 };
    prev.taxable += r.taxable;
    prev.cgst += r.cgstAmt;
    prev.sgst += r.sgstAmt;
    prev.igst += r.igstAmt;
    sacMap.set(key, prev);
  });
  const sacSummary = Array.from(sacMap.values());

  const beforeTax = Number(meta.subtotalBeforeTax ?? invoice.subtotal ?? (subNonGst + subTaxable));
  const addGst = Number(meta.totalGst ?? invoice.totalGst ?? (subCgst + subSgst + subIgst));
  const totalInvValue = Number(meta.totalInvoiceValue ?? invoice.grandTotal ?? (beforeTax + addGst));
  const advReceived = Number(meta.advanceReceived ?? invoice.paidAmount ?? 0);
  const roundOff = Number(meta.roundOff ?? invoice.roundOff ?? 0);
  const netPayable = Number(meta.netPayable ?? Math.max(0, totalInvValue - advReceived));
  const rcmTax = Number(meta.reverseChargeTax ?? 0);
  const netWords = numberToIndianWords(Math.max(0, netPayable));

  const containersListStr =
    meta.containersText ||
    (invoice.containers || []).map((c) => `${c.containerNumber}${c.size ? ` (${c.size})` : ''}`).join(', ');

  const minRows = 9;
  const blankRowCount = Math.max(0, minRows - enrichedLines.length);

  const handleDownloadPdf = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      await api.downloadInvoicePdf(invoice.id, invoice.invoiceNumber);
    } catch (err: any) {
      alert(err?.message || 'Failed downloading Clearance Bill PDF');
    } finally {
      setDownloading(false);
    }
  };

  const sheetInner = (
    <div
      className="relative overflow-hidden w-full bg-white text-slate-900 font-sans border-2 border-[#0F294A] p-0 text-[9.5px] leading-tight flex flex-col justify-between"
      style={{ minHeight: '1040px' }}
    >
      <InvoiceWatermark opacity={0.13} />

      <div className="relative z-10 flex-1 flex flex-col">
        <StandardInvoiceHeader
          settings={settings}
          documentTitle={invoice.status === 'DRAFT' ? 'CLEARANCE BILL (DRAFT)' : 'TAX INVOICE — CLEARANCE BILL'}
          qrDataUrl={qrDataUrl}
        />

        {/* 2. 50/50 BILL TO (Left) & DETAILS (Right) — Matching H&T Information-Section Design */}
        {(() => {
          const printNotes = String(invoice.notes || '');
          const jobNo = meta.jobNumber || (invoice as any).jobNumber || (printNotes.match(/\[JOB_NO:(.+?)\]/)?.[1]?.trim()) || invoice.job?.jobNumber || '';
          const jobDateRaw = meta.jobDate || (invoice as any).jobDate || (printNotes.match(/\[JOB_DATE:(.+?)\]/)?.[1]?.trim()) || invoice.job?.createdAt || '';
          const chaName = meta.chaName || (invoice as any).chaName || (printNotes.match(/\[CHA:(.+?)\]/)?.[1]?.trim()) || '';
          const expName = meta.exporterName || invoice.exporter?.name || (invoice as any).exporterName || (printNotes.match(/\[EXPORTER_NAME:(.+?)\]/)?.[1]?.trim()) || '';
          const sbNoVal = meta.sbNumber || invoice.sbNumbers || '';
          const sbDateFmt = meta.sbDate ? fmtDate(meta.sbDate) : '';
          const sbDisplay = sbDateFmt ? `${sbNoVal} / ${sbDateFmt}` : sbNoVal;
          const refTerms = [meta.customerRef ? `Ref: ${meta.customerRef}` : '', meta.termsOfInvoice ? `Terms: ${meta.termsOfInvoice}` : ''].filter(Boolean).join('  |  ');

          return (
            <div className="grid grid-cols-2 border-b-2 border-[#0F294A] text-[9.5px] bg-transparent">
              {/* LEFT COLUMN — BILL TO (RECIPIENT CUSTOMER) */}
              <div className="p-2.5 border-r-2 border-[#0F294A] space-y-1 bg-transparent">
                <p className="font-black text-[#0F294A] uppercase tracking-wide text-[9.5px]">
                  BILL TO (RECIPIENT CUSTOMER):
                </p>
                <p className="font-bold text-slate-950 text-[10.5px]">
                  {invoice.billToName || invoice.party?.legalName || ''}
                </p>
                <p className="text-slate-700 text-[9px] leading-snug whitespace-pre-line">
                  {invoice.billToAddress || invoice.party?.billingAddress || invoice.party?.registeredAddress || ''}
                </p>
                <p className="font-bold text-slate-950 pt-0.5">
                  GSTIN : <span className="font-mono">{invoice.billToGstin || invoice.party?.gstin || ''}</span>
                </p>
                <div className="pt-0.5 text-[9px] text-slate-800">
                  <span className="font-medium">State : </span>
                  <span className="font-bold text-slate-950">{invoice.billToState || invoice.party?.state || ''}</span>
                  <span className="font-medium ml-4">Code : </span>
                  <span className="font-mono font-bold text-slate-950">{invoice.billToStateCode || invoice.party?.stateCode || ''}</span>
                </div>
              </div>

              {/* RIGHT COLUMN — DETAILS */}
              <div className="p-2.5 space-y-1 bg-[#EEF3F8]/40">
                <p className="font-black text-[#0F294A] uppercase tracking-wide text-[9.5px]">
                  DETAILS :
                </p>
                <div className="grid grid-cols-12 gap-y-1 text-[9px]">
                  <span className="col-span-4 text-slate-600">Inv no / Date :</span>
                  <div className="col-span-8 font-bold font-mono flex flex-wrap items-center gap-x-2">
                    <span className="text-[#DC2626]">{invoice.invoiceNumber}</span>
                    <span className="text-slate-400 font-normal">/</span>
                    <span className="text-slate-950">{fmtDate(invoice.invoiceDate)}</span>
                  </div>

                  <span className="col-span-4 text-slate-600">Job no / Date :</span>
                  <div className="col-span-8 font-semibold text-slate-900 font-mono flex flex-wrap items-center gap-x-2">
                    {jobNo && <span>{jobNo}</span>}
                    {jobNo && jobDateRaw && <span className="text-slate-400 font-normal">/</span>}
                    {jobDateRaw && <span>{fmtDate(jobDateRaw)}</span>}
                  </div>

                  <span className="col-span-4 text-slate-600">Shipping Bill :</span>
                  <div className="col-span-8 font-bold text-slate-900 font-mono">
                    {sbDisplay || '\u00A0'}
                  </div>

                  <span className="col-span-4 text-slate-600">Exporter Name :</span>
                  <div className="col-span-8 font-bold text-slate-950 truncate">
                    {expName || '\u00A0'}
                  </div>

                  <span className="col-span-4 text-slate-600">CHA Name :</span>
                  <div className="col-span-8 font-semibold text-slate-900 truncate">
                    {chaName || '\u00A0'}
                  </div>

                  <span className="col-span-4 text-slate-600">Cust Ref / Terms :</span>
                  <div className="col-span-8 font-semibold text-slate-900 truncate">
                    {refTerms || '\u00A0'}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        {/* 3. Clearance & Shipment Particulars Continuation Section */}
        <div className="bg-[#EEF3F8]/80 border-b border-[#0F294A] px-2.5 py-1 text-[8.5px] font-black text-[#0F294A] uppercase tracking-wider">
          Clearance &amp; Shipment Particulars
        </div>
        <div className="grid grid-cols-2 border-b-2 border-[#0F294A] text-[8.5px] bg-transparent">
          <div className="p-2 border-r-2 border-[#0F294A] space-y-0.5">
            <div className="grid grid-cols-12">
              <span className="col-span-3 font-bold text-[#0F294A]">SB Type</span>
              <span className="col-span-4">: {meta.sbType || ''}</span>
              <span className="col-span-2 font-bold text-[#0F294A]">Consign.</span>
              <span className="col-span-3">: {meta.consignmentType || ''}</span>
            </div>
            <div className="grid grid-cols-12">
              <span className="col-span-3 font-bold text-[#0F294A]">MBL No.</span>
              <span className="col-span-4 font-mono">: {meta.mblNo || invoice.mblHbl || ''}</span>
              <span className="col-span-2 font-bold text-[#0F294A]">Date</span>
              <span className="col-span-3">: {fmtDate(meta.mblDate)}</span>
            </div>
            <div className="grid grid-cols-12">
              <span className="col-span-3 font-bold text-[#0F294A]">HBL No.</span>
              <span className="col-span-4 font-mono">: {meta.hblNo || ''}</span>
              <span className="col-span-2 font-bold text-[#0F294A]">Date</span>
              <span className="col-span-3">: {fmtDate(meta.hblDate)}</span>
            </div>
            <div className="grid grid-cols-12">
              <span className="col-span-3 font-bold text-[#0F294A]">Packages</span>
              <span className="col-span-4">: {meta.packages || ''}</span>
              <span className="col-span-2 font-bold text-[#0F294A]">Chg. Wt.</span>
              <span className="col-span-3 font-mono">: {meta.chargeableWeight || ''}</span>
            </div>
            <div className="grid grid-cols-12">
              <span className="col-span-3 font-bold text-[#0F294A]">Gross Weight</span>
              <span className="col-span-4 font-mono">: {meta.grossWeight || ''}</span>
              <span className="col-span-2 font-bold text-[#0F294A]">Net Wt.</span>
              <span className="col-span-3 font-mono">: {meta.netWeight || ''}</span>
            </div>
            <div className="grid grid-cols-12">
              <span className="col-span-3 font-bold text-[#0F294A]">SB Heading</span>
              <span className="col-span-9">: {meta.sbHeading || ''}</span>
            </div>
          </div>

          <div className="p-2 space-y-0.5 bg-[#EEF3F8]/25">
            <div className="grid grid-cols-12">
              <span className="col-span-4 font-bold text-[#0F294A]">Custom House</span>
              <span className="col-span-8">: {meta.customHouse || invoice.portOfLoading || ''}</span>
            </div>
            <div className="grid grid-cols-12">
              <span className="col-span-4 font-bold text-[#0F294A]">Vessel / Voyage</span>
              <span className="col-span-8">: {[meta.vessel || invoice.vesselVoyage, meta.voyage].filter(Boolean).join(' / ')}</span>
            </div>
            <div className="grid grid-cols-12">
              <span className="col-span-4 font-bold text-[#0F294A]">Destination</span>
              <span className="col-span-8 font-semibold">: {meta.destination || invoice.portOfDischarge || ''}</span>
            </div>
            <div className="grid grid-cols-12">
              <span className="col-span-4 font-bold text-[#0F294A]">Consignee Name</span>
              <span className="col-span-8 font-semibold truncate">: {meta.consigneeName || invoice.consigneeName || ''}</span>
            </div>
            <div className="grid grid-cols-12">
              <span className="col-span-4 font-bold text-[#0F294A]">Invoice Value</span>
              <span className="col-span-8 font-mono">: {meta.invoiceValue ? `${meta.invoiceValue} ${meta.invoiceValueCurrency || ''}` : ''}</span>
            </div>
            <div className="grid grid-cols-12">
              <span className="col-span-4 font-bold text-[#0F294A]">FOB Value</span>
              <span className="col-span-8 font-mono">: {meta.fobValue ? `${meta.fobValue} ${meta.fobCurrency || 'INR'}` : ''}</span>
            </div>
          </div>
        </div>

        {/* Containers List Strip */}
        <div className="border-b-2 border-[#0F294A] px-2.5 py-1 text-[8.5px] flex items-center justify-between gap-4">
          <div className="truncate">
            <span className="font-bold text-[#0F294A] mr-2">Containers :</span>
            <span className="font-mono font-bold text-slate-900">{containersListStr}</span>
          </div>
          <div className="shrink-0 font-bold text-[#0F294A]">
            Count : <span className="font-mono text-slate-900">{meta.noOfContainers || (invoice.containers?.length ? String(invoice.containers.length) : '-')}</span>
          </div>
        </div>

        {/* Main 14-Column Clearance Charges Table */}
        <div className="border-b-2 border-[#0F294A] flex-1 flex flex-col overflow-hidden bg-transparent">
          <table className="w-full border-collapse text-[8px] leading-tight flex-1">
            <thead>
              <tr className="bg-[#0F294A] text-white font-bold uppercase divide-x divide-[#1E3A5F]">
                <th rowSpan={2} className="py-1 px-1 text-center w-[4%]">Sr<br />No</th>
                <th rowSpan={2} className="py-1 px-1.5 text-left w-[20%]">Description</th>
                <th rowSpan={2} className="py-1 px-1 text-center w-[7%]">SAC/<br />HSN</th>
                <th rowSpan={2} className="py-1 px-0.5 text-center w-[4%]">Cur</th>
                <th rowSpan={2} className="py-1 px-1 text-right w-[7%]">Rate</th>
                <th rowSpan={2} className="py-1 px-1 text-right w-[6%]">Quantity</th>
                <th rowSpan={2} className="py-1 px-1 text-right w-[8%]">Amount<br />(Cur)</th>
                <th rowSpan={2} className="py-1 px-0.5 text-right w-[6%]">Ex.<br />Rate</th>
                <th rowSpan={2} className="py-1 px-0.5 text-center w-[4%]">Tax<br />Type</th>
                <th rowSpan={2} className="py-1 px-1 text-right w-[8%]">Non GST /<br />Exempt (INR)</th>
                <th rowSpan={2} className="py-1 px-1 text-right w-[8%]">Taxable Value<br />(INR)</th>
                {isInterState ? (
                  <th colSpan={2} className="py-0.5 px-1 text-center w-[10%]">IGST</th>
                ) : (
                  <>
                    <th colSpan={2} className="py-0.5 px-1 text-center w-[5%]">CGST</th>
                    <th colSpan={2} className="py-0.5 px-1 text-center w-[5%]">SGST</th>
                  </>
                )}
                <th rowSpan={2} className="py-1 px-1 text-right w-[8%]">Total<br />(INR)</th>
              </tr>
              <tr className="bg-[#EEF3F8] text-[#0F294A] font-bold text-[7.5px] divide-x divide-slate-300 border-b border-[#0F294A]">
                {isInterState ? (
                  <>
                    <th className="py-0.5 px-0.5 text-right">%</th>
                    <th className="py-0.5 px-0.5 text-right">Tax</th>
                  </>
                ) : (
                  <>
                    <th className="py-0.5 px-0.5 text-right">%</th>
                    <th className="py-0.5 px-0.5 text-right">Tax</th>
                    <th className="py-0.5 px-0.5 text-right">%</th>
                    <th className="py-0.5 px-0.5 text-right">Tax</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {enrichedLines.map((r, i) => (
                <tr key={i} className={`divide-x divide-slate-200 ${i % 2 === 1 ? 'bg-[#EEF3F8]/40' : 'bg-transparent'}`}>
                  <td className="py-1.5 px-1 text-center font-mono">{r.srNo}</td>
                  <td className="py-1.5 px-1.5 font-bold text-slate-950">{r.description}</td>
                  <td className="py-1.5 px-1 text-center font-mono">{r.sac}</td>
                  <td className="py-1.5 px-0.5 text-center font-mono">{r.cur}</td>
                  <td className="py-1.5 px-1 text-right font-mono">{formatCurrency(r.rate)}</td>
                  <td className="py-1.5 px-1 text-right font-mono">{r.qty.toFixed(3)}</td>
                  <td className="py-1.5 px-1 text-right font-mono">{formatCurrency(r.amtCur)}</td>
                  <td className="py-1.5 px-0.5 text-right font-mono">{r.exRate.toFixed(4)}</td>
                  <td className="py-1.5 px-0.5 text-center font-bold">{r.taxType}</td>
                  <td className="py-1.5 px-1 text-right font-mono">{r.nonGst > 0 ? formatCurrency(r.nonGst) : ''}</td>
                  <td className="py-1.5 px-1 text-right font-mono font-bold">{r.taxable > 0 ? formatCurrency(r.taxable) : ''}</td>
                  {isInterState ? (
                    <>
                      <td className="py-1.5 px-0.5 text-right font-mono">{r.igstPct ? r.igstPct.toFixed(2) : ''}</td>
                      <td className="py-1.5 px-0.5 text-right font-mono">{r.igstAmt ? formatCurrency(r.igstAmt) : ''}</td>
                    </>
                  ) : (
                    <>
                      <td className="py-1.5 px-0.5 text-right font-mono">{r.cgstPct ? r.cgstPct.toFixed(2) : ''}</td>
                      <td className="py-1.5 px-0.5 text-right font-mono">{r.cgstAmt ? formatCurrency(r.cgstAmt) : ''}</td>
                      <td className="py-1.5 px-0.5 text-right font-mono">{r.sgstPct ? r.sgstPct.toFixed(2) : ''}</td>
                      <td className="py-1.5 px-0.5 text-right font-mono">{r.sgstAmt ? formatCurrency(r.sgstAmt) : ''}</td>
                    </>
                  )}
                  <td className="py-1.5 px-1 text-right font-mono font-bold">{formatCurrency(r.totalInr)}</td>
                </tr>
              ))}
              {Array.from({ length: blankRowCount }).map((_, idx) => (
                <tr key={`pad-${idx}`} className="divide-x divide-slate-200 h-[24px] bg-transparent">
                  <td className="py-1 px-1">&nbsp;</td>
                  <td className="py-1 px-1.5">&nbsp;</td>
                  <td className="py-1 px-1">&nbsp;</td>
                  <td className="py-1 px-0.5">&nbsp;</td>
                  <td className="py-1 px-1">&nbsp;</td>
                  <td className="py-1 px-1">&nbsp;</td>
                  <td className="py-1 px-1">&nbsp;</td>
                  <td className="py-1 px-0.5">&nbsp;</td>
                  <td className="py-1 px-0.5">&nbsp;</td>
                  <td className="py-1 px-1">&nbsp;</td>
                  <td className="py-1 px-1">&nbsp;</td>
                  {isInterState ? (
                    <>
                      <td className="py-1 px-0.5">&nbsp;</td>
                      <td className="py-1 px-0.5">&nbsp;</td>
                    </>
                  ) : (
                    <>
                      <td className="py-1 px-0.5">&nbsp;</td>
                      <td className="py-1 px-0.5">&nbsp;</td>
                      <td className="py-1 px-0.5">&nbsp;</td>
                      <td className="py-1 px-0.5">&nbsp;</td>
                    </>
                  )}
                  <td className="py-1 px-1">&nbsp;</td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Tax Legend & Sub Total */}
          <div className="border-t border-[#0F294A] bg-[#EEF3F8]/70 px-2 py-1 flex items-center justify-between text-[8px] font-bold">
            <span className="text-slate-700">
              T: Taxable &nbsp;&nbsp; P: Pure Agent &nbsp;&nbsp; E: Exemption &nbsp;&nbsp; R: Reverse Charge &nbsp;&nbsp; N: Non Taxable
            </span>
            <span className="text-[#0F294A] font-mono">
              Sub Total: Taxable ₹{formatCurrency(subTaxable)} &nbsp;|&nbsp; Total ₹{formatCurrency(subTotalAll)}
            </span>
          </div>
        </div>

        {/* Lower Financial + Bank + SAC Grid */}
        <div className="print-avoid-break">
          <div className="grid grid-cols-12 border-b-2 border-[#0F294A] text-[8.5px]">
            {/* Left: Bank Details & SAC Summary Mini Table */}
            <div className="col-span-7 border-r-2 border-[#0F294A] flex flex-col justify-between">
              <div className="grid grid-cols-12 divide-x divide-slate-300 flex-1">
                <div className="col-span-5 p-2 space-y-0.5">
                  <div className="font-black text-[#0F294A] uppercase text-[8.5px] mb-1">BANK DETAILS</div>
                  <div><span className="font-bold">A/c Name:</span> {settings?.bankAccountName || MSK_COMPANY_NAME}</div>
                  <div><span className="font-bold">Bank Name:</span> {settings?.bankName || 'ICICI Bank'}</div>
                  <div><span className="font-bold">Branch:</span> {settings?.bankBranch || 'Dronagiri Node (Nhava Sheva)'}</div>
                  <div><span className="font-bold">A/c Number:</span> <span className="font-mono font-bold">{settings?.bankAccountNo || '574005000006'}</span></div>
                  <div><span className="font-bold">IFSC Code:</span> <span className="font-mono font-bold">{settings?.bankIfsc || 'ICIC0005740'}</span></div>
                </div>
                <div className="col-span-7 p-0">
                  <table className="w-full border-collapse text-[8px]">
                    <thead>
                      <tr className="bg-[#EEF3F8] text-[#0F294A] font-bold border-b border-slate-300 divide-x divide-slate-300">
                        <th className="p-1 text-left">SAC/HSN</th>
                        <th className="p-1 text-right">%</th>
                        <th className="p-1 text-right">Taxable</th>
                        <th className="p-1 text-right">{isInterState ? 'IGST' : 'CGST'}</th>
                        {!isInterState && <th className="p-1 text-right">SGST</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {sacSummary.map((s, i) => (
                        <tr key={i} className="divide-x divide-slate-200">
                          <td className="p-1 font-mono">{s.sac}</td>
                          <td className="p-1 text-right font-mono">{s.pct.toFixed(2)}</td>
                          <td className="p-1 text-right font-mono">{formatCurrency(s.taxable)}</td>
                          <td className="p-1 text-right font-mono">{formatCurrency(isInterState ? s.igst : s.cgst)}</td>
                          {!isInterState && <td className="p-1 text-right font-mono">{formatCurrency(s.sgst)}</td>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <div className="border-t border-slate-300 px-2 py-1 text-[8.5px]">
                <span className="font-bold text-[#0F294A]">Payment Details :</span> {meta.paymentDetails || ''}
              </div>
            </div>

            {/* Right: Totals Box */}
            <div className="col-span-5 divide-y divide-slate-200 bg-[#EEF3F8]/45">
              <div className="flex justify-between px-2.5 py-1">
                <span className="font-bold text-slate-800">Total Amount Before Tax</span>
                <span className="font-mono font-bold">INR &nbsp; {formatCurrency(beforeTax)}</span>
              </div>
              <div className="flex justify-between px-2.5 py-1">
                <span className="font-bold text-slate-800">Add : GST</span>
                <span className="font-mono font-bold">INR &nbsp; {formatCurrency(addGst)}</span>
              </div>
              <div className="flex justify-between px-2.5 py-1">
                <span className="font-bold text-[#0F294A]">Total Invoice Value</span>
                <span className="font-mono font-bold">INR &nbsp; {formatCurrency(totalInvValue)}</span>
              </div>
              <div className="flex justify-between px-2.5 py-1">
                <span className="text-slate-700">Less : Advance Received</span>
                <span className="font-mono">INR &nbsp; {formatCurrency(advReceived)}</span>
              </div>
              <div className="flex justify-between px-2.5 py-1">
                <span className="text-slate-700">Round-Off</span>
                <span className="font-mono">INR &nbsp; {formatCurrency(roundOff)}</span>
              </div>
              <div className="flex justify-between px-2.5 py-1.5 bg-[#EEF3F8]/90 border-t border-[#0F294A] font-black text-[10.5px]">
                <span className="text-[#0F294A]">Net Payable</span>
                <span className="font-mono text-[#DC2626]">INR &nbsp; {formatCurrency(netPayable)}</span>
              </div>
              <div className="flex justify-between px-2.5 py-1 text-[8px]">
                <span className="text-slate-600">Tax Payable on Reverse Charges</span>
                <span className="font-mono">INR &nbsp; {formatCurrency(rcmTax)}</span>
              </div>
            </div>
          </div>

          <div className="border-b border-[#0F294A] px-2.5 py-1 text-[8.5px] bg-[#EEF3F8]/50">
            <span className="font-bold text-[#0F294A] mr-2">Net Payable In Words (INR):</span>
            <span className="font-bold uppercase text-slate-950">{netWords}</span>
          </div>

          <div className="border-b border-[#0F294A] px-2.5 py-1.5 text-[8.5px] min-h-[26px]" data-testid="print-remarks-section">
            <span className="font-bold text-[#0F294A] uppercase mr-2">REMARKS:</span>
            <span className="whitespace-pre-wrap break-words">{(invoice as any).remarks ?? meta.remarks ?? ''}</span>
          </div>

          {/* Footer: Terms & E. & O.E. + MSK Signatory */}
          <div className="grid grid-cols-12 p-2.5 text-[8px]">
            <div className="col-span-8 pr-4 flex flex-col justify-between space-y-2">
              <div>
                <div className="font-black text-[#0F294A] uppercase mb-0.5">TERMS &amp; CONDITIONS</div>
                <div className="text-slate-700 space-y-0.5 leading-snug">
                  {resolveStandardInvoiceTermsLines(invoice.terms).map((line, i) => (
                    <p key={i} className={i === 3 ? 'font-semibold text-slate-900' : ''}>{line}</p>
                  ))}
                </div>
              </div>
              <div className="font-bold text-slate-900 pt-1">E. &amp; O.E.</div>
            </div>
            <div className="col-span-4 flex flex-col items-center justify-between text-center">
              <div className="font-bold text-[#0F294A] uppercase text-[9px]">
                For {settings?.companyName || MSK_COMPANY_NAME}
              </div>
              <div className="h-10 flex items-center justify-center">
                {companySettings?.signatureUrl ? (
                  <img src={companySettings.signatureUrl} alt="Authorised Signatory" className="max-h-9 object-contain" />
                ) : (
                  <div className="w-32 border-b border-dashed border-slate-400 mt-5" />
                )}
              </div>
              <div className="font-bold text-slate-800 text-[8.5px]">Authorised Signatory</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  if (displayMode === 'inline') {
    return (
      <div className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden p-4 max-w-[820px] mx-auto my-4">
        {sheetInner}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/75 backdrop-blur-xs flex flex-col print:bg-white print:p-0 print:block">
      <div className="sticky top-0 z-20 bg-slate-900 text-white px-4 sm:px-6 py-3 flex items-center justify-between border-b border-slate-800 print:hidden">
        <div className="flex items-center gap-3">
          <span className="px-2.5 py-1 rounded-lg bg-indigo-950 text-indigo-300 border border-indigo-700/50 text-xs font-bold">
            Clearance Bill
          </span>
          <span className="text-xs font-mono text-slate-300">Ref: {invoice.invoiceNumber}</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(verifyUrl);
              setCopiedUrl(true);
              setTimeout(() => setCopiedUrl(false), 2000);
            }}
            className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold text-xs px-3 py-1.5 rounded-lg cursor-pointer"
          >
            {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <LinkIcon className="w-3.5 h-3.5 text-slate-400" />}
            <span>{copiedUrl ? 'Copied Link' : 'Copy Link'}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsEmailOpen(true)}
            className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold text-xs px-3 py-1.5 rounded-lg cursor-pointer"
          >
            <Mail className="w-3.5 h-3.5 text-blue-400" />
            <span>Email PDF</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={downloading}
            className="flex items-center gap-1.5 border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs px-3 py-1.5 rounded-lg cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5 text-slate-400" />
            <span>{downloading ? 'Downloading...' : 'Download PDF'}</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="flex items-center gap-1.5 bg-red-600 hover:bg-red-700 text-white font-bold text-xs px-4 py-1.5 rounded-lg cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print A4</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-auto p-3 sm:p-6 flex justify-center bg-slate-200/70 print:p-0 print:bg-white">
        <div
          ref={printContainerRef}
          className="bg-white text-slate-900 shadow-xl w-[794px] min-w-[760px] p-4 sm:p-5 print:shadow-none print:p-0 print:w-full print:min-w-0"
        >
          {sheetInner}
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
    </div>
  );
};

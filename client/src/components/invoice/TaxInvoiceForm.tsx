import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Plus,
  Trash2,
  Save,
  Eye,
  FileText,
  AlertCircle,
  Loader2,
  Building2,
  Ship,
  Percent,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import { api } from '../../services/api';
import { useInvoiceSubmissionGuard } from '../../hooks/useInvoiceSubmissionGuard';
import { ChargeMaster, CompanySettings, Exporter, Invoice, Job, Party } from '../../types/index';
import { formatCurrency, numberToIndianWords } from '../../utils/currency';
import { InvoicePrintView } from './InvoicePrintView';

interface TaxInvoiceFormProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (savedInvoice: Invoice) => void;
  initialParty?: Partial<Party> | null;
  initialInvoice?: Invoice | null;
}

interface TaxLineItem {
  id: string;
  srNo: number;
  chargeMasterId?: string | null;
  description: string;
  hsnSacCode: string;
  quantity: number;
  rate: number;
}

const DEFAULT_TERMS =
  '1. Interest @ 18% p.a. will be levied if payment is not received within 14 credit days.\n' +
  '2. All business is transacted subject to standard Freight Forwarders Association Conditions.\n' +
  '3. No claims for discrepancies will be entertained unless notified in writing within 7 days.\n' +
  '4. Delivery is contingent upon completion of customs and other statutory formalities.';

const toInputDate = (raw?: string | Date | null): string => {
  if (!raw) return '';
  if (raw instanceof Date) return isNaN(raw.getTime()) ? '' : raw.toISOString().split('T')[0];
  const s = String(raw).trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  const d = new Date(s);
  return isNaN(d.getTime()) ? '' : d.toISOString().split('T')[0];
};

const toDotDate = (iso?: string): string => {
  if (!iso) return '';
  const m = String(iso).trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${m[3]}.${m[2]}.${m[1]}`;
  return iso;
};

const makeBlankItem = (srNo = 1): TaxLineItem => ({
  id: `ti-row-${Date.now()}-${srNo}-${Math.random().toString(36).slice(2, 5)}`,
  srNo,
  chargeMasterId: null,
  description: '',
  hsnSacCode: '999799',
  quantity: 1,
  rate: 0,
});

export const TaxInvoiceForm: React.FC<TaxInvoiceFormProps> = ({
  isOpen,
  onClose,
  onSuccess,
  initialParty,
  initialInvoice,
}) => {
  const [parties, setParties] = useState<Party[]>([]);
  const [exporters, setExporters] = useState<Exporter[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [charges, setCharges] = useState<ChargeMaster[]>([]);
  const [settings, setSettings] = useState<CompanySettings | null>(null);
  const [sbSuggestions, setSbSuggestions] = useState<
    Array<{ sbNumber: string; sbDate: string; jobNumber?: string; exporterId?: string; exporterName?: string; partyId?: string; partyName?: string; source: string }>
  >([]);
  const [loadingMasters, setLoadingMasters] = useState(false);

  // Invoice header & numbering
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [autoNumber, setAutoNumber] = useState('');
  const [isCustomNumber, setIsCustomNumber] = useState(false);
  const [invoiceDate, setInvoiceDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [dueDate, setDueDate] = useState(() => new Date(Date.now() + 15 * 86400000).toISOString().split('T')[0]);

  // Customer (Bill To)
  const [partyId, setPartyId] = useState('');
  const [billToName, setBillToName] = useState('');
  const [billToAddress, setBillToAddress] = useState('');
  const [billToGstin, setBillToGstin] = useState('');
  const [billToState, setBillToState] = useState('Maharashtra');
  const [billToStateCode, setBillToStateCode] = useState('27');

  // Exporter & Shipping Bill Reference (Structured Number + Date)
  const [selectedJobId, setSelectedJobId] = useState('');
  const [exporterId, setExporterId] = useState('');
  const [exporterName, setExporterName] = useState('');
  const [sbNumber, setSbNumber] = useState('');
  const [sbDate, setSbDate] = useState('');

  // Line Items
  const [items, setItems] = useState<TaxLineItem[]>(() => [makeBlankItem(1)]);

  // GST / Jurisdictional Config
  const [taxSupplyMode, setTaxSupplyMode] = useState<'AUTO' | 'INTRA_STATE' | 'INTER_STATE'>('AUTO');
  const [cgstRate, setCgstRate] = useState<number>(9);
  const [sgstRate, setSgstRate] = useState<number>(9);
  const [igstRate, setIgstRate] = useState<number>(18);
  const [roundOff, setRoundOff] = useState<number>(0);

  // Footer
  const [terms, setTerms] = useState(DEFAULT_TERMS);
  const [notes, setNotes] = useState('');

  // Submission / Preview
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);

  const { submittingRef, createdInvoiceIdRef, getSubmissionKey, markSaved } = useInvoiceSubmissionGuard(
    isOpen,
    initialInvoice?.id
  );

  // Load Masters & Suggestions
  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const loadData = async () => {
      setLoadingMasters(true);
      setError(null);
      try {
        const [pRes, eRes, jRes, cRes, sRes, sugRes] = await Promise.all([
          api.getParties(),
          api.getExporters().catch(() => []),
          api.getJobs().catch(() => []),
          api.getCharges(true).catch(() => []),
          api.getSettings().catch(() => null),
          api.getInvoiceSuggestions().catch(() => null),
        ]);
        if (!active) return;

        setParties(pRes || []);
        setExporters(eRes || []);
        setJobs(jRes || []);
        setCharges(cRes || []);
        if (sRes) {
          setSettings(sRes);
        }
        if (sugRes?.shippingBills) {
          setSbSuggestions(sugRes.shippingBills);
        }

        if (initialInvoice) {
          setInvoiceNumber(initialInvoice.invoiceNumber || '');
          setIsCustomNumber(true);
          if (initialInvoice.invoiceDate) setInvoiceDate(toInputDate(initialInvoice.invoiceDate));
          if (initialInvoice.dueDate) setDueDate(toInputDate(initialInvoice.dueDate));
          if (initialInvoice.partyId) setPartyId(initialInvoice.partyId);
          setBillToName(initialInvoice.billToName || initialInvoice.party?.legalName || '');
          setBillToAddress(initialInvoice.billToAddress || initialInvoice.party?.billingAddress || initialInvoice.party?.registeredAddress || '');
          setBillToGstin(initialInvoice.billToGstin || initialInvoice.party?.gstin || '');
          setBillToState(initialInvoice.billToState || initialInvoice.party?.state || 'Maharashtra');
          setBillToStateCode(initialInvoice.billToStateCode || initialInvoice.party?.stateCode || '27');

          if (initialInvoice.jobId) setSelectedJobId(initialInvoice.jobId);
          if (initialInvoice.exporterId) setExporterId(initialInvoice.exporterId);
          setExporterName(
            initialInvoice.exporter?.name ||
            (initialInvoice as any).exporterName ||
            initialInvoice.consigneeName ||
            ''
          );

          // Hydrate structured Shipping Bill Number & Date cleanly
          const sbList = (initialInvoice as any).shippingBills;
          if (Array.isArray(sbList) && sbList.length > 0) {
            setSbNumber(sbList[0].sbNumber || '');
            setSbDate(toInputDate(sbList[0].sbDate));
          } else if (initialInvoice.sbNumbers) {
            const parts = String(initialInvoice.sbNumbers).split('/');
            setSbNumber((parts[0] || '').trim());
            setSbDate(parts[1] ? toInputDate(parts[1].trim()) : '');
          }

          if (Array.isArray(initialInvoice.items) && initialInvoice.items.length > 0) {
            setItems(
              initialInvoice.items.map((it: any, idx: number) => ({
                id: it.id || `ti-edit-${idx}`,
                srNo: it.srNo || idx + 1,
                chargeMasterId: it.chargeMasterId || null,
                description: it.description || '',
                hsnSacCode: it.hsnSacCode || '999799',
                quantity: Number(it.quantity) || 1,
                rate: Number(it.rate) || 0,
              }))
            );
          }

          setTaxSupplyMode(initialInvoice.isInterState ? 'INTER_STATE' : 'INTRA_STATE');
          setCgstRate(Number(initialInvoice.cgstRate ?? sRes?.cgstDefaultRate ?? 9));
          setSgstRate(Number(initialInvoice.sgstRate ?? sRes?.sgstDefaultRate ?? 9));
          setIgstRate(Number(initialInvoice.igstRate ?? sRes?.igstDefaultRate ?? 18));
          setRoundOff(Number(initialInvoice.roundOff || 0));
          if (initialInvoice.terms) setTerms(initialInvoice.terms);
          const cleanedNotes = String(initialInvoice.notes || '')
            .replace(/\n?\[TEMPLATE:[^\]]*\]/g, '')
            .replace(/\n?\[SHIPPING_BILLS:[^\]]*\]/g, '')
            .replace(/\n?\[EXPORTER_NAME:[^\]]*\]/g, '')
            .trim();
          setNotes(cleanedNotes);
        } else {
          // Fresh create mode: reset cleanly without auto-injecting unrelated SBs
          setIsCustomNumber(false);
          setSelectedJobId('');
          setExporterId('');
          setExporterName('');
          setSbNumber('');
          setSbDate('');
          setItems([makeBlankItem(1)]);
          setRoundOff(0);
          setNotes('');
          if (sRes) {
            setCgstRate(Number(sRes.cgstDefaultRate ?? 9));
            setSgstRate(Number(sRes.sgstDefaultRate ?? 9));
            setIgstRate(Number(sRes.igstDefaultRate ?? 18));
            if (sRes.termsAndConditions) setTerms(sRes.termsAndConditions);
          }
          if (initialParty?.id && pRes) {
            const matched = pRes.find((p) => p.id === initialParty.id);
            if (matched) applyPartySelection(matched);
          } else {
            setPartyId('');
            setBillToName('');
            setBillToAddress('');
            setBillToGstin('');
            setBillToState(sRes?.state || 'Maharashtra');
            setBillToStateCode(sRes?.stateCode || '27');
          }
        }
      } catch (err: any) {
        if (active) setError(err?.message || 'Failed to load Tax Invoice masters.');
      } finally {
        if (active) setLoadingMasters(false);
      }
    };
    loadData();
    return () => {
      active = false;
    };
  }, [isOpen, initialInvoice, initialParty]);

  // Fetch authoritative centralized invoice number whenever Invoice Date changes in Create Mode
  useEffect(() => {
    if (!isOpen || initialInvoice) return;
    let active = true;
    api.getNextInvoiceNumber('TAX_INVOICE', invoiceDate)
      .then((res) => {
        if (!active) return;
        setAutoNumber(res.nextInvoiceNumber);
        if (!isCustomNumber) {
          setInvoiceNumber(res.nextInvoiceNumber);
        }
      })
      .catch(() => {
        // Defer safely to server transaction allocation if offline preview fails
      });
    return () => {
      active = false;
    };
  }, [isOpen, initialInvoice, invoiceDate, isCustomNumber]);

  const applyPartySelection = (p: Party) => {
    setPartyId(p.id);
    setBillToName(p.legalName || p.tradeName || '');
    setBillToAddress(p.billingAddress || p.registeredAddress || '');
    setBillToGstin(p.gstin || '');
    setBillToState(p.state || '');
    setBillToStateCode(p.stateCode || '27');
  };

  const handlePartyDropdown = (id: string) => {
    if (!id) {
      setPartyId('');
      return;
    }
    const found = parties.find((p) => p.id === id);
    if (found) applyPartySelection(found);
  };

  const handleExporterDropdown = (id: string) => {
    setExporterId(id);
    const found = exporters.find((e) => e.id === id);
    if (found) setExporterName(found.name);
  };

  const handleJobDropdown = (id: string) => {
    setSelectedJobId(id);
    const j = jobs.find((item) => item.id === id);
    if (j) {
      if (j.sbNumber && !sbNumber) {
        setSbNumber(j.sbNumber);
      }
      if (!partyId && j.partyId) {
        const matched = parties.find((p) => p.id === j.partyId);
        if (matched) applyPartySelection(matched);
      }
    }
  };

  const handleApplySbSuggestion = (val: string) => {
    setSbNumber(val);
    const matched = sbSuggestions.find((s) => s.sbNumber.toLowerCase() === val.trim().toLowerCase());
    if (matched) {
      if (matched.sbDate) setSbDate(matched.sbDate);
      if (matched.exporterId && !exporterId) setExporterId(matched.exporterId);
      if (matched.exporterName && !exporterName) setExporterName(matched.exporterName);
    }
  };

  const handleAddChargeFromMaster = (chargeId: string) => {
    const chg = charges.find((c) => c.id === chargeId);
    if (!chg) return;
    setItems((prev) => {
      const replaceFirstBlank = prev.length === 1 && !prev[0].description.trim() && Number(prev[0].rate || 0) === 0;
      const newRow: TaxLineItem = {
        id: `ti-row-${Date.now()}-${prev.length + 1}`,
        srNo: replaceFirstBlank ? 1 : prev.length + 1,
        chargeMasterId: chg.id,
        description: chg.name,
        hsnSacCode: chg.hsnSacCode || '999799',
        quantity: 1,
        rate: Number(chg.defaultRate) || 0,
      };
      return replaceFirstBlank ? [newRow] : [...prev, newRow];
    });
  };

  const updateItem = (idx: number, field: keyof TaxLineItem, val: any) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, [field]: val } : it)));
  };

  const removeItem = (idx: number) => {
    setItems((prev) => {
      if (prev.length <= 1) return [makeBlankItem(1)];
      return prev.filter((_, i) => i !== idx).map((it, n) => ({ ...it, srNo: n + 1 }));
    });
  };

  // Dynamic Jurisdictional Tax Calculation
  const homeStateCode = String(settings?.stateCode || '27').trim();
  const resolvedInterState = useMemo(() => {
    if (taxSupplyMode === 'INTER_STATE') return true;
    if (taxSupplyMode === 'INTRA_STATE') return false;
    const partyCode = String(billToStateCode || '').trim();
    if (!partyCode) return false;
    return partyCode !== homeStateCode;
  }, [taxSupplyMode, billToStateCode, homeStateCode]);

  const subtotal = useMemo(
    () => items.reduce((sum, it) => sum + Math.round(Number(it.quantity || 0) * Number(it.rate || 0) * 100) / 100, 0),
    [items]
  );

  const cgstAmount = useMemo(
    () => (resolvedInterState ? 0 : Math.round(subtotal * (Number(cgstRate || 0) / 100) * 100) / 100),
    [resolvedInterState, subtotal, cgstRate]
  );
  const sgstAmount = useMemo(
    () => (resolvedInterState ? 0 : Math.round(subtotal * (Number(sgstRate || 0) / 100) * 100) / 100),
    [resolvedInterState, subtotal, sgstRate]
  );
  const igstAmount = useMemo(
    () => (resolvedInterState ? Math.round(subtotal * (Number(igstRate || 0) / 100) * 100) / 100 : 0),
    [resolvedInterState, subtotal, igstRate]
  );
  const totalGst = resolvedInterState ? igstAmount : cgstAmount + sgstAmount;
  const grandTotal = Math.max(0, Math.round((subtotal + totalGst + Number(roundOff || 0)) * 100) / 100);
  const amountInWords = numberToIndianWords(grandTotal);

  const applyGstSlab = (slab: number) => {
    if (resolvedInterState) {
      setIgstRate(slab);
      setCgstRate(0);
      setSgstRate(0);
    } else {
      const half = Math.round((slab / 2) * 100) / 100;
      setCgstRate(half);
      setSgstRate(half);
      setIgstRate(slab);
    }
  };

  const formattedSbDisplay = sbNumber.trim()
    ? (sbDate ? `${sbNumber.trim()} / ${toDotDate(sbDate)}` : sbNumber.trim())
    : '';

  const buildPayload = (status: 'DRAFT' | 'FINALIZED') => {
    const validItems = items
      .filter((it) => it.description.trim().length > 0)
      .map((it, idx) => {
        const qty = Number(it.quantity) || 1;
        const rate = Number(it.rate) || 0;
        const amt = Math.round(qty * rate * 100) / 100;
        return {
          srNo: idx + 1,
          chargeMasterId: it.chargeMasterId || undefined,
          description: it.description.trim(),
          hsnSacCode: it.hsnSacCode.trim() || '999799',
          quantity: qty,
          rate,
          amount: amt,
          taxableValue: amt,
          discount: 0,
        };
      });

    const structuredSbs = sbNumber.trim()
      ? [{ id: 'sb-1', sbNumber: sbNumber.trim(), sbDate: sbDate || '' }]
      : [];

    return {
      billType: 'TAX_INVOICE',
      subtype: 'TAX_INVOICE',
      status,
      ...(isCustomNumber && invoiceNumber.trim() ? { customInvoiceNumber: invoiceNumber.trim() } : {}),
      invoiceDate: invoiceDate || new Date().toISOString().split('T')[0],
      dueDate: dueDate || undefined,
      partyId: partyId || undefined,
      billToName: billToName.trim(),
      billToAddress: billToAddress.trim(),
      billToGstin: billToGstin.trim() || 'URP',
      billToState: billToState.trim() || 'Maharashtra',
      billToStateCode: billToStateCode.trim() || '27',
      exporterId: exporterId || undefined,
      exporterName: exporterName.trim() || undefined,
      consigneeName: exporterName.trim() || undefined,
      jobId: selectedJobId || undefined,
      sbNumbers: formattedSbDisplay || undefined,
      shippingBills: structuredSbs,
      currency: 'INR',
      forceInterState: resolvedInterState,
      customCgstRate: resolvedInterState ? 0 : Number(cgstRate || 0),
      customSgstRate: resolvedInterState ? 0 : Number(sgstRate || 0),
      customIgstRate: resolvedInterState ? Number(igstRate || 0) : 0,
      customTotalGstRate: resolvedInterState ? Number(igstRate || 0) : Number(cgstRate || 0) + Number(sgstRate || 0),
      items: validItems,
      terms: terms.trim(),
      notes: notes.trim() || undefined,
    };
  };

  const handleSave = async (status: 'DRAFT' | 'FINALIZED') => {
    if (saving || submittingRef.current) return;
    setError(null);

    if (!billToName.trim()) {
      setError('Please select a Customer / Party or enter the Bill To name.');
      return;
    }
    const nonEmptyItems = items.filter((it) => it.description.trim().length > 0);
    if (nonEmptyItems.length === 0) {
      setError('Please enter at least one particular / charge description.');
      return;
    }

    submittingRef.current = true;
    setSaving(true);
    try {
      const payload = buildPayload(status);
      const targetId = initialInvoice?.id || createdInvoiceIdRef.current;
      let saved: Invoice;
      if (targetId) {
        saved = await api.updateInvoice(targetId, payload);
        if (status === 'FINALIZED' && saved.status !== 'FINALIZED') {
          saved = await api.finalizeInvoice(saved.id);
        }
      } else {
        const key = getSubmissionKey();
        saved = await api.createInvoice({ ...payload, idempotencyKey: key });
        markSaved(saved.id);
      }
      onSuccess(saved);
    } catch (err: any) {
      setError(err?.message || 'Failed to save Tax Invoice.');
    } finally {
      setSaving(false);
      submittingRef.current = false;
    }
  };

  const handleOpenPreview = () => {
    const p = parties.find((x) => x.id === partyId);
    const e = exporters.find((x) => x.id === exporterId);
    const mockPreview: any = {
      id: initialInvoice?.id || 'preview-tax-inv',
      invoiceNumber: invoiceNumber || autoNumber || 'PENDING',
      invoiceDate,
      dueDate,
      billType: 'TAX_INVOICE',
      status: initialInvoice?.status || 'DRAFT',
      currency: 'INR',
      partyId,
      party: p || {
        legalName: billToName,
        billingAddress: billToAddress,
        gstin: billToGstin,
        state: billToState,
        stateCode: billToStateCode,
      },
      exporter: e || (exporterName ? { name: exporterName } : undefined),
      billToName,
      billToAddress,
      billToGstin,
      billToState,
      billToStateCode,
      exporterName,
      consigneeName: exporterName,
      sbNumbers: formattedSbDisplay,
      isInterState: resolvedInterState,
      cgstRate: resolvedInterState ? 0 : cgstRate,
      sgstRate: resolvedInterState ? 0 : sgstRate,
      igstRate: resolvedInterState ? igstRate : 0,
      cgstAmount,
      sgstAmount,
      igstAmount,
      taxableAmount: subtotal,
      subtotal,
      roundOff,
      grandTotal,
      amountInWords,
      terms,
      items: items
        .filter((it) => it.description.trim())
        .map((it, idx) => ({
          srNo: idx + 1,
          description: it.description,
          hsnSacCode: it.hsnSacCode,
          quantity: it.quantity,
          rate: it.rate,
          amount: Math.round(Number(it.quantity || 0) * Number(it.rate || 0) * 100) / 100,
        })),
    };
    setPreviewInvoice(mockPreview);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs overflow-y-auto p-2 sm:p-5">
      <div className="max-w-5xl mx-auto bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden my-4">
        {/* Top Modal Header */}
        <div className="bg-[#0F294A] text-white px-5 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <FileText className="w-5 h-5 text-red-400" />
            <div>
              <h2 className="text-sm sm:text-base font-black tracking-tight uppercase">
                {initialInvoice ? `Edit Tax Invoice — ${initialInvoice.invoiceNumber}` : 'Create Tax Invoice'}
              </h2>
              <p className="text-[11px] text-slate-300">
                MSK Tax Invoice Format (Left Logo / Right Heading, Zero QR, Multi-line Particulars, Dynamic GST)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Close Tax Invoice Form"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 text-xs max-h-[82vh] overflow-y-auto">
          {loadingMasters && (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center gap-2 text-slate-600">
              <Loader2 className="w-4 h-4 animate-spin text-red-600" />
              <span>Loading customer, exporter &amp; charge masters...</span>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2 font-medium">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          {/* SECTION 1: CUSTOMER (BILL TO) & INVOICE DETAILS */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 bg-slate-50/70 p-4 rounded-xl border border-slate-200">
            <div className="lg:col-span-7 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-black text-[#0F294A] uppercase tracking-wider flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-red-600" />
                  1. Bill To (Recipient Customer)
                </span>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Select Party (Customer Master)</label>
                <select
                  aria-label="Select Customer Party"
                  value={partyId}
                  onChange={(e) => handlePartyDropdown(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-semibold text-slate-900"
                >
                  <option value="">-- Choose Customer from Parties Master --</option>
                  {parties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.legalName} {p.gstin ? `(${p.gstin})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-600 mb-1">Customer / Company Name *</label>
                  <input
                    type="text"
                    value={billToName}
                    onChange={(e) => setBillToName(e.target.value)}
                    placeholder="e.g. TEAM GLOBAL LOGISTICS PVT LTD"
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-bold uppercase"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-600 mb-1">Billing Address</label>
                  <textarea
                    rows={2}
                    value={billToAddress}
                    onChange={(e) => setBillToAddress(e.target.value)}
                    placeholder="Complete registered / billing address"
                    className="w-full p-2 rounded-lg border border-slate-300 bg-white uppercase"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">GSTIN</label>
                  <input
                    type="text"
                    value={billToGstin}
                    onChange={(e) => setBillToGstin(e.target.value.toUpperCase())}
                    placeholder="27XXXXX0000X1ZX"
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-mono uppercase"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">State</label>
                    <input
                      type="text"
                      value={billToState}
                      onChange={(e) => setBillToState(e.target.value)}
                      className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">State Code</label>
                    <input
                      type="text"
                      value={billToStateCode}
                      onChange={(e) => setBillToStateCode(e.target.value)}
                      className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white font-mono"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-3 border-t lg:border-t-0 lg:border-l border-slate-200 pt-3 lg:pt-0 lg:pl-4">
              <div className="font-black text-[#0F294A] uppercase tracking-wider">2. Invoice Numbering &amp; Dates</div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-700">Tax Invoice Number</label>
                  {!initialInvoice && (
                    <label className="inline-flex items-center gap-1 text-[11px] text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isCustomNumber}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setIsCustomNumber(checked);
                          if (!checked && autoNumber) setInvoiceNumber(autoNumber);
                        }}
                      />
                      <span>Manual Override</span>
                    </label>
                  )}
                </div>
                <input
                  type="text"
                  value={invoiceNumber}
                  disabled={!isCustomNumber && !initialInvoice}
                  onChange={(e) => setInvoiceNumber(e.target.value.toUpperCase())}
                  placeholder="Auto-allocated via central sequence"
                  className={`w-full h-9 px-2.5 rounded-lg border font-mono font-bold ${
                    isCustomNumber || initialInvoice
                      ? 'bg-white border-slate-300 text-slate-900'
                      : 'bg-slate-100 border-slate-200 text-[#0F294A]'
                  }`}
                />
                <p className="text-[10.5px] text-slate-500 mt-1">
                  Centralized company sequence (e.g. {autoNumber || 'MSK/TI0001/...'}). Finalized atomic number on save.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Invoice Date *</label>
                  <input
                    type="date"
                    value={invoiceDate}
                    onChange={(e) => setInvoiceDate(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-medium"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Due Date</label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-medium"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* SECTION 2: EXPORTER & SHIPPING BILL (NUMBER / DATE + SUGGESTIONS) */}
          <div className="bg-slate-50/70 p-4 rounded-xl border border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-black text-[#0F294A] uppercase tracking-wider flex items-center gap-1.5">
                <Ship className="w-4 h-4 text-blue-600" />
                3. Exporter &amp; Shipping Bill Reference
              </span>
              {sbSuggestions.length > 0 && (
                <span className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                  <span>{sbSuggestions.length} saved Shipping Bill suggestions available</span>
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Select Exporter (Master)</label>
                <select
                  aria-label="Select Exporter"
                  value={exporterId}
                  onChange={(e) => handleExporterDropdown(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-medium"
                >
                  <option value="">-- Choose Exporter --</option>
                  {exporters.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-600 mb-1">Exporter Name (Printed)</label>
                <input
                  type="text"
                  value={exporterName}
                  onChange={(e) => setExporterName(e.target.value)}
                  placeholder="Exporter company name"
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-bold uppercase"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-600 mb-1">Shipping Bill Number</label>
                <input
                  type="text"
                  list="tax-inv-sb-suggestions"
                  value={sbNumber}
                  onChange={(e) => handleApplySbSuggestion(e.target.value)}
                  placeholder="Enter or pick SB No."
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-mono font-bold uppercase"
                />
                <datalist id="tax-inv-sb-suggestions">
                  {sbSuggestions.map((s) => (
                    <option key={s.sbNumber} value={s.sbNumber}>
                      {s.sbDate ? `${s.sbNumber} (${toDotDate(s.sbDate)})` : s.sbNumber}
                      {s.exporterName ? ` — ${s.exporterName}` : ''}
                    </option>
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block font-semibold text-slate-600 mb-1">Shipping Bill Date</label>
                <input
                  type="date"
                  value={sbDate}
                  onChange={(e) => setSbDate(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-medium"
                />
              </div>
            </div>

            {jobs.length > 0 && (
              <div className="pt-1 flex flex-wrap items-center gap-2">
                <label className="font-semibold text-slate-600">Link Existing Job (Optional):</label>
                <select
                  value={selectedJobId}
                  onChange={(e) => handleJobDropdown(e.target.value)}
                  className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white font-medium min-w-[240px]"
                >
                  <option value="">-- No Job Linked --</option>
                  {jobs.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.jobNumber} {j.sbNumber ? `(SB: ${j.sbNumber})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* SECTION 3: 6-COLUMN PARTICULARS & CHARGE ITEMS */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="bg-[#EEF3F8] px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <span className="font-black text-[#0F294A] uppercase tracking-wider">
                4. Particulars &amp; Service Charges (Supports Multi-line Descriptions)
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) handleAddChargeFromMaster(e.target.value);
                  }}
                  className="h-8 px-2.5 rounded-lg border border-blue-300 bg-white text-[#0F294A] font-semibold"
                >
                  <option value="">+ Add from Charges Master</option>
                  {charges.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} (SAC {c.hsnSacCode} — ₹{c.defaultRate})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setItems((prev) => [...prev, makeBlankItem(prev.length + 1)])}
                  className="h-8 px-3 rounded-lg bg-[#0F294A] hover:bg-[#1a3f70] text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Row</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-[#0F294A] text-white text-[10.5px] uppercase font-bold">
                  <tr>
                    <th className="p-2.5 w-12 text-center">Sr. No.</th>
                    <th className="p-2.5">Particulars (Multi-line supported)</th>
                    <th className="p-2.5 w-28 text-center">HSN/SAC Code</th>
                    <th className="p-2.5 w-20 text-center">Qty</th>
                    <th className="p-2.5 w-28 text-right">Rate (₹)</th>
                    <th className="p-2.5 w-32 text-right">Amount (₹)</th>
                    <th className="p-2.5 w-12"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {items.map((item, idx) => {
                    const rowAmt = Math.round(Number(item.quantity || 0) * Number(item.rate || 0) * 100) / 100;
                    return (
                      <tr key={item.id} className="align-top hover:bg-slate-50/70">
                        <td className="p-2.5 text-center font-mono font-bold text-slate-600 pt-3">{idx + 1}</td>
                        <td className="p-2">
                          <textarea
                            rows={2}
                            value={item.description}
                            onChange={(e) => updateItem(idx, 'description', e.target.value)}
                            placeholder="e.g. AGENCY CHARGES or multi-line WARAI CHARGES with vehicle numbers"
                            className="w-full p-2 rounded-lg border border-slate-300 bg-white font-semibold uppercase leading-snug focus:outline-none focus:border-[#0F294A]"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            value={item.hsnSacCode}
                            onChange={(e) => updateItem(idx, 'hsnSacCode', e.target.value)}
                            className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white font-mono text-center"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={item.quantity}
                            onChange={(e) => updateItem(idx, 'quantity', parseFloat(e.target.value) || 0)}
                            className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white text-center font-bold"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={item.rate}
                            onChange={(e) => updateItem(idx, 'rate', parseFloat(e.target.value) || 0)}
                            className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white text-right font-mono font-bold"
                          />
                        </td>
                        <td className="p-2.5 pt-3 text-right font-mono font-black text-slate-900">
                          ₹ {formatCurrency(rowAmt, 'INR')}
                        </td>
                        <td className="p-2.5 pt-3 text-center">
                          <button
                            type="button"
                            onClick={() => removeItem(idx)}
                            className="text-slate-400 hover:text-rose-600 cursor-pointer"
                            title="Delete Row"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* SECTION 4: JURISDICTIONAL TAX CONFIGURATION & SUMMARY */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-6 bg-slate-50/70 p-4 rounded-xl border border-slate-200 space-y-3">
              <span className="font-black text-[#0F294A] uppercase tracking-wider flex items-center gap-1.5">
                <Percent className="w-4 h-4 text-red-600" />
                5. Applicable GST Rules &amp; Terms
              </span>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Supply Jurisdiction</label>
                  <select
                    value={taxSupplyMode}
                    onChange={(e) => setTaxSupplyMode(e.target.value as any)}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-semibold"
                  >
                    <option value="AUTO">Auto ({billToStateCode === homeStateCode ? 'Intra-State CGST+SGST' : 'Inter-State IGST'})</option>
                    <option value="INTRA_STATE">Intra-State (SGST + CGST)</option>
                    <option value="INTER_STATE">Inter-State (IGST)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Quick GST Slab</label>
                  <div className="flex gap-1">
                    {[0, 5, 12, 18].map((slab) => (
                      <button
                        key={slab}
                        type="button"
                        onClick={() => applyGstSlab(slab)}
                        className="flex-1 h-9 rounded-lg border border-slate-300 bg-white hover:bg-[#0F294A] hover:text-white font-bold transition-colors cursor-pointer"
                      >
                        {slab}%
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {resolvedInterState ? (
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">IGST Rate (%)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={igstRate}
                    onChange={(e) => setIgstRate(parseFloat(e.target.value) || 0)}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-mono font-bold"
                  />
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">SGST Rate (%)</label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={sgstRate}
                      onChange={(e) => setSgstRate(parseFloat(e.target.value) || 0)}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">CGST Rate (%)</label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={cgstRate}
                      onChange={(e) => setCgstRate(parseFloat(e.target.value) || 0)}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-mono font-bold"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-600 mb-1">Terms &amp; Conditions</label>
                <textarea
                  rows={3}
                  value={terms}
                  onChange={(e) => setTerms(e.target.value)}
                  className="w-full p-2 rounded-lg border border-slate-300 bg-white text-[11px]"
                />
              </div>
            </div>

            <div className="lg:col-span-6 bg-[#EEF3F8]/60 p-4 rounded-xl border border-[#0F294A]/20 flex flex-col justify-between space-y-3">
              <div className="space-y-2">
                <div className="font-black text-[#0F294A] uppercase tracking-wider border-b border-slate-300 pb-2">
                  Financial Summary
                </div>
                <div className="flex justify-between py-1">
                  <span className="font-semibold text-slate-700">SUB TOTAL</span>
                  <span className="font-mono font-bold">₹ {formatCurrency(subtotal, 'INR')}</span>
                </div>
                {resolvedInterState ? (
                  <div className="flex justify-between py-1">
                    <span className="font-semibold text-slate-700">IGST {igstRate}%</span>
                    <span className="font-mono font-bold">₹ {formatCurrency(igstAmount, 'INR')}</span>
                  </div>
                ) : (
                  <>
                    <div className="flex justify-between py-1">
                      <span className="font-semibold text-slate-700">SGST {sgstRate}%</span>
                      <span className="font-mono font-bold">₹ {formatCurrency(sgstAmount, 'INR')}</span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="font-semibold text-slate-700">CGST {cgstRate}%</span>
                      <span className="font-mono font-bold">₹ {formatCurrency(cgstAmount, 'INR')}</span>
                    </div>
                  </>
                )}
                <div className="flex justify-between items-center py-2 border-t-2 border-[#0F294A] text-sm">
                  <span className="font-black text-[#0F294A] uppercase">GRAND TOTAL</span>
                  <span className="font-mono font-black text-[#DC2626] text-base">
                    ₹ {formatCurrency(grandTotal, 'INR')}
                  </span>
                </div>
              </div>

              <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                <span className="text-[10px] font-bold uppercase text-slate-500 block">Total Amount in Words</span>
                <p className="font-bold text-[#0F294A] uppercase leading-snug mt-0.5">
                  INR {amountInWords} Only
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Actions Bar */}
        <div className="bg-slate-50 border-t border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer"
          >
            Cancel
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleOpenPreview}
              className="px-4 py-2 rounded-lg border border-[#0F294A] bg-white hover:bg-[#EEF3F8] text-[#0F294A] font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Preview Tax Invoice</span>
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave('DRAFT')}
              className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{initialInvoice ? 'Save Changes' : 'Save Draft'}</span>
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave('FINALIZED')}
              className="px-5 py-2 rounded-lg bg-[#DC2626] hover:bg-[#b91c1c] text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              <span>{initialInvoice?.status === 'FINALIZED' ? 'Update Finalized' : 'Save & Finalize'}</span>
            </button>
          </div>
        </div>
      </div>

      {previewInvoice && (
        <InvoicePrintView invoice={previewInvoice} onClose={() => setPreviewInvoice(null)} />
      )}
    </div>
  );
};

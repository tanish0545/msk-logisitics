import React, { useState, useEffect } from 'react';
import {
  X,
  Plus,
  Trash2,
  FileText,
  AlertCircle,
  CheckCircle,
  Eye,
  Save,
  Search,
  Building2,
  Truck,
  RotateCcw,
  Sparkles,
  Info,
  Calendar,
  Box,
  Layers,
  ShieldCheck,
  RefreshCw,
  Mail,
  Hash,
} from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { CorrectInvoiceNumberModal } from '../invoice/CorrectInvoiceNumberModal';
import { useInvoiceSubmissionGuard } from '../../hooks/useInvoiceSubmissionGuard';
import { Invoice, Party, Job, Container, CONTAINER_SIZES, CONTAINER_TYPES } from '../../types/index';
import { MSK_COMPANY_NAME, MSK_REGISTERED_OFFICE_ADDRESS, STANDARD_INVOICE_TERMS_TEXT } from '../../constants/company';
import { formatCurrency, numberToIndianWords } from '../../utils/currency';

interface EmptyContainerFormProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (savedInvoice: Invoice) => void;
  initialParty?: Partial<Party> | null;
  initialInvoice?: Invoice | null;
}

interface ContainerRow {
  id: string;
  containerNumber: string;
  size: string;
  type: string;
  emptyInCfs: string;
  emptyOutSfs: string;
}

interface ChargeRow {
  id: string;
  srNo: number;
  description: string;
  hsnSacCode: string;
  rate: number;
  quantity: number;
  amount: number;
}

const PRESET_CHARGES = [
  { label: 'TRANSPORTATION', description: 'TRANSPORTATION CHARGES (FROM CFS TO TO CFS)', hsnSacCode: '996519', defaultRate: 4500, linkToContainers: true },
  { label: 'LIFT-ON (LOLO)', description: 'EMPTY CONTAINER LIFT-ON (LOLO) FEES', hsnSacCode: '996719', defaultRate: 1500, linkToContainers: true },
  { label: 'STORAGE', description: 'EMPTY DEPOT GROUND STORAGE CHARGES', hsnSacCode: '996711', defaultRate: 450, linkToContainers: true },
  { label: 'HAULAGE', description: 'EMPTY CONTAINER TERMINAL DRAYAGE & HAULAGE', hsnSacCode: '996511', defaultRate: 3800, linkToContainers: true },
  { label: 'SURVEY / CLEANING', description: 'TERMINAL SURVEY & CLEANING CHARGES', hsnSacCode: '996713', defaultRate: 850, linkToContainers: true },
];

export const EmptyContainerForm: React.FC<EmptyContainerFormProps> = ({
  isOpen,
  onClose,
  onSuccess,
  initialParty,
  initialInvoice,
}) => {
  // Master Data
  const [parties, setParties] = useState<Party[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [masterCharges, setMasterCharges] = useState<any[]>([]);
  const [loadingMasters, setLoadingMasters] = useState(false);
  const [settings, setSettings] = useState<any>(null);
  const { submittingRef, createdInvoiceIdRef, getSubmissionKey, markSaved } = useInvoiceSubmissionGuard(
    isOpen,
    initialInvoice?.id
  );

  // Form Basic Info
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [correctNoModalOpen, setCorrectNoModalOpen] = useState(false);
  const [invoiceDate, setInvoiceDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [currency, setCurrency] = useState<'INR' | 'USD'>('INR');

  // Party (Bill To)
  const [partyId, setPartyId] = useState<string>('');
  const [billToName, setBillToName] = useState('');
  const [billToAddress, setBillToAddress] = useState('');
  const [billToGstin, setBillToGstin] = useState('');
  const [billToState, setBillToState] = useState('Maharashtra');
  const [billToStateCode, setBillToStateCode] = useState('27');
  const [billToEmail, setBillToEmail] = useState('');
  const [isEditingPartyEmail, setIsEditingPartyEmail] = useState(false);
  const [tempPartyEmail, setTempPartyEmail] = useState('');
  const [savingPartyEmail, setSavingPartyEmail] = useState(false);

  // Supplier / Depot Details
  const [depotName, setDepotName] = useState(MSK_COMPANY_NAME);
  const [depotAddress, setDepotAddress] = useState(MSK_REGISTERED_OFFICE_ADDRESS);
  const [depotState, setDepotState] = useState('Maharashtra');
  const [depotStateCode, setDepotStateCode] = useState('27');

  // Manual CFS & Transport Reference
  const [fromCfs, setFromCfs] = useState('');
  const [toCfs, setToCfs] = useState('');
  const [transporterName, setTransporterName] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [eirReceipt, setEirReceipt] = useState('');
  const [remarks, setRemarks] = useState('');
  const [selectedJobId, setSelectedJobId] = useState<string>('');

  // Section 1: Container Rows (6-column customer-facing table: Sr. No., Container No., Size, Type, EMPTY IN CFS, EMPTY OUT SFS)
  const [containers, setContainers] = useState<ContainerRow[]>([
    {
      id: 'c-1',
      containerNumber: '',
      size: '40 FT',
      type: 'HC',
      emptyInCfs: '',
      emptyOutSfs: '',
    },
  ]);

  // Section 2: Charge Items (start clean editable row)
  const [charges, setCharges] = useState<ChargeRow[]>([
    {
      id: 'ch-1',
      srNo: 1,
      description: '',
      hsnSacCode: '996719',
      rate: 0,
      quantity: 1,
      amount: 0,
    },
  ]);

  // Tax and GST
  const [taxRate, setTaxRate] = useState<number>(18);
  const [isInterState, setIsInterState] = useState(false);

  // Status and Submitting
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Load masters and restore invoice when reopening/editing
  useEffect(() => {
    if (!isOpen) return;
    setLoadingMasters(true);
    const todayStr = new Date().toISOString().split('T')[0];

    if (initialInvoice) {
      if (initialInvoice.invoiceNumber) setInvoiceNumber(initialInvoice.invoiceNumber);
      if (initialInvoice.invoiceDate) {
        setInvoiceDate(new Date(initialInvoice.invoiceDate).toISOString().split('T')[0]);
      }
      if (initialInvoice.currency) setCurrency(initialInvoice.currency as any);
      if (initialInvoice.partyId) setPartyId(initialInvoice.partyId);
      if (initialInvoice.billToName) setBillToName(initialInvoice.billToName);
      if (initialInvoice.billToAddress) setBillToAddress(initialInvoice.billToAddress);
      if (initialInvoice.billToGstin) setBillToGstin(initialInvoice.billToGstin);
      if (initialInvoice.billToState) setBillToState(initialInvoice.billToState);
      if (initialInvoice.billToStateCode) setBillToStateCode(initialInvoice.billToStateCode);
      setIsInterState(Boolean(initialInvoice.isInterState || (initialInvoice.igstAmount && initialInvoice.igstAmount > 0)));
      const gstFromInv = initialInvoice.isInterState
        ? (initialInvoice.igstRate ?? 18)
        : ((initialInvoice.cgstRate ?? 9) + (initialInvoice.sgstRate ?? 9));
      setTaxRate(gstFromInv || 18);

      const notes = initialInvoice.notes || '';
      const parsedFromCfs = (initialInvoice as any).fromCfs || initialInvoice.portOfLoading || notes.match(/From CFS:\s*([^|\n\[]+)/)?.[1]?.trim() || '';
      const parsedToCfs = (initialInvoice as any).toCfs || initialInvoice.portOfDischarge || notes.match(/To CFS:\s*([^|\n\[]+)/)?.[1]?.trim() || '';
      const parsedTransporter = notes.match(/Transporter:\s*([^|\n\[]+)/)?.[1]?.trim() || initialInvoice.sbNumbers || '';
      const parsedVehicle = notes.match(/Vehicle:\s*([^|\n\[]+)/)?.[1]?.trim() || initialInvoice.consigneeName || '';
      const parsedEir = notes.match(/EIR:\s*([^|\n\[]+)/)?.[1]?.trim() || '';

      setFromCfs(parsedFromCfs);
      setToCfs(parsedToCfs);
      setTransporterName(parsedTransporter);
      setVehicleNumber(parsedVehicle);
      setEirReceipt(parsedEir);
      setRemarks(initialInvoice.remarks !== undefined && initialInvoice.remarks !== null ? String(initialInvoice.remarks) : '');
      if (initialInvoice.jobId) setSelectedJobId(initialInvoice.jobId);

      if (Array.isArray(initialInvoice.containers) && initialInvoice.containers.length > 0) {
        setContainers(
          initialInvoice.containers.map((c: any, idx: number) => ({
            id: c.id || `c-${idx + 1}`,
            containerNumber: c.containerNumber || '',
            size: c.size || '40 FT',
            type: c.type || 'HC',
            emptyInCfs: c.emptyInCfs || c.fromCfs || parsedFromCfs || '',
            emptyOutSfs: c.emptyOutSfs || c.emptyOutCfs || c.toCfs || parsedToCfs || '',
          }))
        );
      } else {
        setContainers([{ id: 'c-1', containerNumber: '', size: '40 FT', type: 'HC', emptyInCfs: '', emptyOutSfs: '' }]);
      }

      if (Array.isArray(initialInvoice.items) && initialInvoice.items.length > 0) {
        setCharges(
          initialInvoice.items.map((it: any, idx: number) => ({
            id: it.id || `ch-${idx + 1}`,
            srNo: it.srNo || idx + 1,
            description: it.description || '',
            hsnSacCode: it.hsnSacCode || '996719',
            rate: Number(it.rate || 0),
            quantity: Number(it.quantity || 1),
            amount: Number(it.taxableValue ?? it.amount ?? (Number(it.rate || 0) * Number(it.quantity || 1))),
          }))
        );
      }
    } else {
      setInvoiceDate(todayStr);
      setFromCfs('');
      setToCfs('');
      setTransporterName('');
      setVehicleNumber('');
      setEirReceipt('');
      setSelectedJobId('');
      setErrorMsg(null);
      setContainers([
        {
          id: 'c-1',
          containerNumber: '',
          size: '40 FT',
          type: 'HC',
          emptyInCfs: '',
          emptyOutSfs: '',
        },
      ]);
      setCharges([
        {
          id: 'ch-1',
          srNo: 1,
          description: '',
          hsnSacCode: '996719',
          rate: 0,
          quantity: 1,
          amount: 0,
        },
      ]);
      api.getNextInvoiceNumber('EMPTY_CONTAINER', todayStr)
        .then((res) => setInvoiceNumber(res.nextInvoiceNumber))
        .catch(() => {
          const safe = new Date();
          const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
          const period = `${months[safe.getMonth()] || 'Jan'}${String(safe.getFullYear()).slice(-2)}`;
          setInvoiceNumber(`MSK/EC0001/${period}`);
        });
    }

    Promise.all([
      api.getParties().catch(() => []),
      api.getJobs().catch(() => []),
      api.getSettings().catch(() => null),
      api.getCharges(true).catch(() => []),
    ])
      .then(([partiesData, jobsData, settingsData, chargesData]) => {
        setParties(partiesData);
        setJobs(jobsData);
        if (settingsData) setSettings(settingsData);
        setMasterCharges(Array.isArray(chargesData) ? chargesData : []);

        if (!initialInvoice) {
          // Apply initial party ONLY if explicitly passed (never preselect a customer)
          if (initialParty && initialParty.id) {
            const match = partiesData.find((p: Party) => p.id === initialParty.id);
            if (match) applyParty(match);
          }
        }
      })
      .finally(() => setLoadingMasters(false));
  }, [isOpen, initialInvoice]);

  const applyParty = (p: Party) => {
    setPartyId(p.id);
    setBillToName(p.legalName || p.tradeName);
    setBillToAddress(p.billingAddress || `${p.city || ''}, ${p.state || ''}`);
    setBillToGstin(p.gstin || '');
    setBillToState(p.state || 'Maharashtra');
    const sCode = p.stateCode || (p.state?.toLowerCase().includes('maharashtra') ? '27' : '29');
    setBillToStateCode(sCode);
    setBillToEmail(p.email || '');
    setIsEditingPartyEmail(false);

    // Auto determine inter-state
    const isInter = sCode !== '27' && !p.state?.toLowerCase().includes('maharashtra');
    setIsInterState(isInter);
  };

  const handleSavePartyEmail = async () => {
    if (!partyId || !tempPartyEmail.trim()) return;
    const re = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
    if (!re.test(tempPartyEmail.trim())) {
      alert('Please enter a valid email address.');
      return;
    }
    setSavingPartyEmail(true);
    try {
      const updated = await api.updateParty(partyId, { email: tempPartyEmail.trim() });
      setBillToEmail(updated.email || '');
      setParties((prev) => prev.map((p) => (p.id === updated.id ? { ...p, email: updated.email } : p)));
      setIsEditingPartyEmail(false);
    } catch (err: any) {
      alert(err?.message || 'Failed to update party email');
    } finally {
      setSavingPartyEmail(false);
    }
  };

  const handlePartySelect = (id: string) => {
    const p = parties.find((item) => item.id === id);
    if (p) applyParty(p);
  };

  const handleJobSelect = (jId: string) => {
    setSelectedJobId(jId);
    if (!jId) return;
    const j = jobs.find((job) => job.id === jId);
    if (!j) return;

    if (j.partyId) {
      const p = parties.find((party) => party.id === j.partyId);
      if (p) applyParty(p);
    }
  };

  // Container row handlers (6-column customer-facing table: Sr. No., Container No., Size, Type, EMPTY IN CFS, EMPTY OUT SFS)
  const addContainerRow = () => {
    const newId = `c-${Date.now()}-${containers.length + 1}`;
    setContainers((prev) => [
      ...prev,
      {
        id: newId,
        containerNumber: '',
        size: '40 FT',
        type: 'HC',
        emptyInCfs: fromCfs || '',
        emptyOutSfs: toCfs || '',
      },
    ]);
  };

  const removeContainerRow = (id: string) => {
    setContainers((prev) => prev.filter((c) => c.id !== id));
  };

  const updateContainerRow = (id: string, field: keyof ContainerRow, value: any) => {
    setContainers((prev) =>
      prev.map((c) => (c.id === id ? { ...c, [field]: value } : c))
    );
  };

  // Charge row handlers
  const addChargeRow = (preset?: any) => {
    const newId = `ch-${Date.now()}`;
    const nextSr = charges.length + 1;
    const qty = preset?.linkToContainers ? Math.max(1, containers.length) : 1;
    const rate = preset ? Number(preset.defaultRate ?? 0) : 0;
    const desc = preset
      ? String(preset.description || preset.name || '').trim().replace(/\s+/g, ' ').toUpperCase()
      : 'CUSTOM DEPOT HANDLING CHARGE';
    const newCharge: ChargeRow = {
      id: newId,
      srNo: nextSr,
      description: desc,
      hsnSacCode: preset ? (preset.hsnSacCode || '996719') : '996719',
      rate,
      quantity: qty,
      amount: Math.round(rate * qty * 100) / 100,
    };
    setCharges((prev) => [...prev, newCharge]);
  };

  const removeChargeRow = (id: string) => {
    if (charges.length <= 1) {
      alert('At least one charge line is required.');
      return;
    }
    setCharges((prev) =>
      prev
        .filter((ch) => ch.id !== id)
        .map((ch, idx) => ({ ...ch, srNo: idx + 1 }))
    );
  };

  const updateChargeRow = (id: string, field: 'description' | 'hsnSacCode' | 'rate' | 'quantity', value: any) => {
    setCharges((prev) =>
      prev.map((ch) => {
        if (ch.id !== id) return ch;
        const updated = { ...ch, [field]: value };
        const rate = field === 'rate' ? Number(value) || 0 : ch.rate;
        const qty = field === 'quantity' ? Number(value) || 0 : ch.quantity;
        updated.amount = Math.round(rate * qty * 100) / 100;
        return updated;
      })
    );
  };

  // Calculations
  const taxableAmount = Math.round(charges.reduce((sum, ch) => sum + (ch.amount || 0), 0) * 100) / 100;
  const halfTaxRate = taxRate / 2;
  const cgstAmount = isInterState ? 0 : Math.round((taxableAmount * (halfTaxRate / 100)) * 100) / 100;
  const sgstAmount = isInterState ? 0 : Math.round((taxableAmount * (halfTaxRate / 100)) * 100) / 100;
  const igstAmount = isInterState ? Math.round((taxableAmount * (taxRate / 100)) * 100) / 100 : 0;
  const totalTaxAmount = Math.round((cgstAmount + sgstAmount + igstAmount) * 100) / 100;
  const grandTotal = Math.round((taxableAmount + totalTaxAmount) * 100) / 100;
  const amountInWords = numberToIndianWords(grandTotal);

  // Form submission
  const handleSubmit = async (targetStatus: 'DRAFT' | 'FINALIZED') => {
    if (submittingRef.current) return;
    setErrorMsg(null);
    if (!partyId && !billToName) {
      setErrorMsg('Please select or specify a Recipient Party (Bill To).');
      return;
    }
    if (!invoiceNumber.trim()) {
      setErrorMsg('Please enter an Invoice Number.');
      return;
    }
    const activeCharges = charges.filter((ch) => ch.description.trim().length > 0 || Number(ch.amount) > 0);
    if (activeCharges.length === 0) {
      setErrorMsg('Please add at least one charge item.');
      return;
    }
    if (activeCharges.some((ch) => !ch.description.trim())) {
      setErrorMsg('Every entered charge row must include a description.');
      return;
    }

    const activeContainers = containers.filter((c) => c.containerNumber && c.containerNumber.trim().length > 0);

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const notesParts = [
        fromCfs.trim() ? `From CFS: ${fromCfs.trim()}` : '',
        toCfs.trim() ? `To CFS: ${toCfs.trim()}` : '',
        transporterName.trim() ? `Transporter: ${transporterName.trim()}` : '',
        eirReceipt.trim() ? `EIR: ${eirReceipt.trim()}` : '',
      ].filter(Boolean);

      const payload: Partial<Invoice> = {
        ...(!initialInvoice ? { invoiceNumber } : {}),
        invoiceDate,
        dueDate: invoiceDate,
        partyId: partyId || undefined,
        jobId: selectedJobId || undefined,
        billType: 'EMPTY_CONTAINER',
        currency,
        status: targetStatus,
        subtotal: taxableAmount,
        taxableAmount,
        cgstAmount,
        sgstAmount,
        igstAmount,
        cgstRate: isInterState ? 0 : halfTaxRate,
        sgstRate: isInterState ? 0 : halfTaxRate,
        igstRate: isInterState ? taxRate : 0,
        totalGst: totalTaxAmount,
        isInterState,
        grandTotal,
        balanceAmount: targetStatus === 'FINALIZED' ? grandTotal : 0,
        amountInWords,
        remarks,
        billToName,
        billToAddress,
        billToGstin,
        billToState,
        billToStateCode,
        fromCfs: fromCfs.trim() || undefined,
        toCfs: toCfs.trim() || undefined,
        portOfLoading: fromCfs.trim() || undefined,
        portOfDischarge: toCfs.trim() || undefined,
        consigneeName: vehicleNumber.trim() || undefined,
        sbNumbers: transporterName.trim() || undefined,
        notes: notesParts.join(' | '),
        terms: STANDARD_INVOICE_TERMS_TEXT,
        containers: activeContainers.map((c) => ({
          containerNumber: c.containerNumber.trim().toUpperCase(),
          size: c.size,
          type: c.type,
          emptyInCfs: (c.emptyInCfs || fromCfs || '').trim(),
          emptyOutSfs: (c.emptyOutSfs || toCfs || '').trim(),
        })) as any,
        items: activeCharges.map((ch, idx) => ({
          srNo: idx + 1,
          description: ch.description.trim(),
          hsnSacCode: ch.hsnSacCode,
          rate: ch.rate,
          quantity: ch.quantity,
          taxableValue: ch.amount,
          amount: ch.amount,
        })) as any,
      };

      const editTargetId = initialInvoice?.id || createdInvoiceIdRef.current;
      let saved: Invoice;
      if (editTargetId) {
        saved = await api.updateInvoice(editTargetId, payload);
      } else {
        saved = await api.createInvoice({ ...payload, idempotencyKey: getSubmissionKey() });
        markSaved(saved?.id);
      }
      onSuccess(saved);
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err.message || 'Failed to save Empty Container Bill.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-5">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-6xl overflow-hidden flex flex-col max-h-[94vh]">
        {/* Modal Top Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-slate-900 via-slate-800 to-teal-950 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-teal-500/20 rounded-xl border border-teal-400/30">
              <Box className="w-5 h-5 text-teal-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-white tracking-tight">
                  {initialInvoice ? 'Edit Empty Container Bill' : 'Create Empty Container Bill'}
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-teal-400/20 text-teal-300 border border-teal-400/30">
                  Depot Tariff & Storage
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                Yard movements, LoLo fees, ground storage calculations & terminal survey billing
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-700/60 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body Scrollable */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 text-xs text-slate-800">
          {errorMsg && (
            <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Section A: Document Info & Party Selection */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
            {/* Invoice No & Date */}
            <div className="md:col-span-3 space-y-1">
              <div className="flex items-center justify-between gap-1">
                <label className="font-semibold text-slate-700">Invoice Number</label>
                {initialInvoice && isAdmin && initialInvoice.status !== 'CANCELLED' && (
                  <button
                    type="button"
                    data-testid="form-edit-inv-no-btn"
                    onClick={() => setCorrectNoModalOpen(true)}
                    className="inline-flex items-center gap-0.5 rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-[#0F294A] hover:bg-blue-100 cursor-pointer"
                  >
                    <Hash className="w-2.5 h-2.5 text-blue-700" />
                    <span>Edit No.</span>
                  </button>
                )}
              </div>
              <input
                type="text"
                value={invoiceNumber}
                readOnly={Boolean(initialInvoice)}
                onChange={(e) => { if (!initialInvoice) setInvoiceNumber(e.target.value); }}
                placeholder="Auto MSK/EC0001/..."
                className={`w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono font-bold text-slate-900 ${initialInvoice ? 'bg-slate-100' : 'bg-white'}`}
              />
            </div>
            <div className="md:col-span-3 space-y-1">
              <label className="font-semibold text-slate-700">Date of Issue</label>
              <input
                type="date"
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-slate-900 bg-white"
              />
            </div>
            <div className="md:col-span-6 space-y-1">
              <label className="font-semibold text-slate-700">EIR / LoLo Receipt Reference</label>
              <input
                type="text"
                value={eirReceipt}
                onChange={(e) => setEirReceipt(e.target.value)}
                placeholder="EIR-48190"
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-slate-900 bg-white font-mono"
              />
            </div>

            {/* Link to Operational Job */}
            <div className="md:col-span-6 space-y-1">
              <label className="font-semibold text-slate-700 flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-teal-600" />
                <span>Pull From Operational Job (Optional)</span>
              </label>
              <select
                value={selectedJobId}
                onChange={(e) => handleJobSelect(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-slate-900 bg-white"
              >
                <option value="">-- Manual Entry / Select Existing Job --</option>
                {jobs.map((job) => (
                  <option key={job.id} value={job.id}>
                    {job.jobNumber} - {job.party?.tradeName || job.party?.legalName} ({job.shipmentRef || 'Ref'})
                  </option>
                ))}
              </select>
            </div>

            {/* Select Party */}
            <div className="md:col-span-6 space-y-1">
              <label className="font-semibold text-slate-700 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-teal-600" />
                <span>Select Recipient Party (Party Master)</span>
              </label>
              <select
                value={partyId}
                onChange={(e) => handlePartySelect(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-slate-900 bg-white font-medium"
              >
                <option value="">-- Select from Party Master --</option>
                {parties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.legalName || p.tradeName} ({p.gstin || 'URP'})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Section B: Two Column Details (Issuing Depot vs Recipient Party) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Left: Supplier / Issuing Depot */}
            <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-2">
              <div className="flex items-center justify-between pb-1.5 border-b border-slate-100">
                <span className="font-bold text-slate-900 uppercase tracking-tight text-[11px]">
                  Supplier / Issuing Depot
                </span>
                <span className="text-[10px] text-teal-700 bg-teal-50 px-2 py-0.5 rounded-full font-bold">
                  Depot Master
                </span>
              </div>
              <div>
                <label className="text-[10px] text-slate-500 font-semibold">Depot Name</label>
                <input
                  type="text"
                  value={depotName}
                  onChange={(e) => setDepotName(e.target.value)}
                  className="w-full rounded border border-slate-300 px-2 py-1 text-xs font-bold text-slate-900"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-500 font-semibold">Depot Address</label>
                <input
                  type="text"
                  value={depotAddress}
                  onChange={(e) => setDepotAddress(e.target.value)}
                  className="w-full rounded border border-slate-300 px-2 py-1 text-xs text-slate-700"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-slate-500 font-semibold">State</label>
                  <input
                    type="text"
                    value={depotState}
                    onChange={(e) => setDepotState(e.target.value)}
                    className="w-full rounded border border-slate-300 px-2 py-1 text-xs text-slate-700"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-500 font-semibold">State Code</label>
                  <input
                    type="text"
                    value={depotStateCode}
                    onChange={(e) => setDepotStateCode(e.target.value)}
                    className="w-full rounded border border-slate-300 px-2 py-1 text-xs font-mono text-slate-700"
                  />
                </div>
              </div>
            </div>

            {/* Right: Bill To (Recipient) */}
            <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-2">
              <div className="flex items-center justify-between pb-1.5 border-b border-slate-100">
                <span className="font-bold text-slate-900 uppercase tracking-tight text-[11px]">
                  Bill To (Recipient)
                </span>
                <span className="text-[10px] text-slate-500 font-mono">
                  {billToGstin || 'No GSTIN'}
                </span>
              </div>
              <div>
                <label className="text-[10px] text-slate-500 font-semibold">Party Legal Name</label>
                <input
                  type="text"
                  value={billToName}
                  onChange={(e) => setBillToName(e.target.value)}
                  className="w-full rounded border border-slate-300 px-2 py-1 text-xs font-bold text-slate-900"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-500 font-semibold">Billing Address</label>
                <input
                  type="text"
                  value={billToAddress}
                  onChange={(e) => setBillToAddress(e.target.value)}
                  className="w-full rounded border border-slate-300 px-2 py-1 text-xs text-slate-700"
                />
              </div>
              <div className="grid grid-cols-12 gap-2">
                <div className="col-span-12 sm:col-span-5 min-w-0">
                  <label className="text-[10px] text-slate-500 font-semibold">GSTIN</label>
                  <input
                    type="text"
                    value={billToGstin}
                    onChange={(e) => setBillToGstin(e.target.value)}
                    className="w-full min-w-0 rounded border border-slate-300 px-2 py-1 text-xs font-mono font-bold text-slate-900"
                  />
                </div>
                <div className="col-span-8 sm:col-span-5 min-w-0">
                  <label className="text-[10px] text-slate-500 font-semibold">Place of Supply (State)</label>
                  <input
                    type="text"
                    value={billToState}
                    onChange={(e) => setBillToState(e.target.value)}
                    className="w-full min-w-0 rounded border border-slate-300 px-2 py-1 text-xs text-slate-700"
                  />
                </div>
                <div className="col-span-4 sm:col-span-2 min-w-0">
                  <label className="text-[10px] text-slate-500 font-semibold truncate block">State Code</label>
                  <input
                    type="text"
                    value={billToStateCode}
                    onChange={(e) => setBillToStateCode(e.target.value)}
                    className="w-full min-w-0 rounded border border-slate-300 px-2 py-1 text-xs font-mono text-center text-slate-900 font-semibold"
                    placeholder="27"
                  />
                </div>
              </div>

              {/* Party Email Details with Quick Edit */}
              {partyId && (
                <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Mail className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                      <span className="text-[10px] text-slate-500 font-semibold block leading-tight">
                        Party Email (for Invoice PDF):
                      </span>
                    </div>
                    {!isEditingPartyEmail && (
                      <button
                        type="button"
                        onClick={() => {
                          setTempPartyEmail(billToEmail);
                          setIsEditingPartyEmail(true);
                        }}
                        className="text-[10px] text-teal-600 hover:text-teal-800 font-semibold underline shrink-0 cursor-pointer"
                      >
                        {billToEmail ? 'Edit' : '+ Add Email'}
                      </button>
                    )}
                  </div>
                  {isEditingPartyEmail ? (
                    <div className="mt-1.5 flex items-center gap-1">
                      <input
                        type="email"
                        value={tempPartyEmail}
                        onChange={(e) => setTempPartyEmail(e.target.value)}
                        placeholder="party@example.com"
                        className="flex-1 text-[11px] rounded border border-slate-300 px-2 py-0.5 outline-none focus:border-teal-500"
                      />
                      <button
                        type="button"
                        onClick={handleSavePartyEmail}
                        disabled={savingPartyEmail || !tempPartyEmail.trim()}
                        className="px-2 py-0.5 text-[10px] font-bold bg-teal-600 text-white rounded hover:bg-teal-700 disabled:opacity-50"
                      >
                        {savingPartyEmail ? '...' : 'Save'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsEditingPartyEmail(false)}
                        className="px-1.5 py-0.5 text-[10px] text-slate-500 hover:text-slate-700"
                      >
                        ✕
                      </button>
                    </div>
                  ) : (
                    <div className="mt-0.5 truncate pl-5">
                      {billToEmail ? (
                        <span className="font-medium text-slate-900 truncate block font-mono text-[11px]">{billToEmail}</span>
                      ) : (
                        <span className="text-amber-600 italic text-[11px]">No email saved in Party Master</span>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Section C: CFS & Transport Reference Grounding */}
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
            <span className="font-bold text-slate-900 uppercase tracking-tight text-[11px] block">
              CFS & Transport Reference Grounding
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              <div>
                <label className="text-[10px] text-slate-500 font-semibold">From CFS *</label>
                <input
                  type="text"
                  value={fromCfs}
                  onChange={(e) => setFromCfs(e.target.value)}
                  placeholder="e.g. MSK Nhava Sheva CFS"
                  className="w-full rounded border border-slate-300 px-2 py-1.5 text-xs text-slate-900 font-semibold bg-white"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-500 font-semibold">To CFS *</label>
                <input
                  type="text"
                  value={toCfs}
                  onChange={(e) => setToCfs(e.target.value)}
                  placeholder="e.g. Speedway CFS / Port Terminal"
                  className="w-full rounded border border-slate-300 px-2 py-1.5 text-xs text-slate-900 font-semibold bg-white"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-500 font-semibold">Transporter Name</label>
                <input
                  type="text"
                  value={transporterName}
                  onChange={(e) => setTransporterName(e.target.value)}
                  placeholder="e.g. Shri Mahalakshmi Logistics"
                  className="w-full rounded border border-slate-300 px-2 py-1.5 text-xs text-slate-900 bg-white"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-500 font-semibold">Vehicle Number</label>
                <input
                  type="text"
                  value={vehicleNumber}
                  onChange={(e) => setVehicleNumber(e.target.value)}
                  placeholder="e.g. MH-46-AR-8812"
                  className="w-full rounded border border-slate-300 px-2 py-1.5 text-xs text-slate-900 font-mono font-bold bg-white"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-500 font-semibold">EIR / Pass No.</label>
                <input
                  type="text"
                  value={eirReceipt}
                  onChange={(e) => setEirReceipt(e.target.value)}
                  placeholder="e.g. EIR-48190"
                  className="w-full rounded border border-slate-300 px-2 py-1.5 text-xs text-slate-900 font-mono bg-white"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-500 font-semibold">Billing Currency</label>
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as any)}
                  className="w-full rounded border border-slate-300 px-2 py-1.5 text-xs text-slate-900 font-bold bg-white"
                >
                  <option value="INR">INR (₹ - Indian Rupee)</option>
                  <option value="USD">USD ($ - US Dollar)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Section D: 1. Container Tracking (6 Columns: Sr. No., Container No., Size, Type, EMPTY IN CFS, EMPTY OUT SFS) */}
          <div className="space-y-2 border border-slate-200 rounded-xl p-4 bg-white">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Box className="w-4 h-4 text-teal-600" />
                <h3 className="font-bold text-slate-900 uppercase tracking-tight text-xs">
                  1. Container Details ({containers.length})
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={addContainerRow}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 text-white hover:bg-slate-800 font-semibold text-[11px] transition-colors cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Container</span>
                </button>
              </div>
            </div>

            {/* Containers Table - Exact 6 Columns + Remove action */}
            <div className="overflow-x-hidden">
              <table className="w-full text-left text-xs table-fixed">
                <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[10.5px]">
                  <tr>
                    <th className="p-2 w-12 text-center">Sr. No.</th>
                    <th className="p-2 w-[24%]">Container No.</th>
                    <th className="p-2 w-[14%]">Size</th>
                    <th className="p-2 w-[14%]">Type</th>
                    <th className="p-2 w-[22%]">EMPTY IN CFS</th>
                    <th className="p-2 w-[22%]">EMPTY OUT SFS</th>
                    <th className="p-2 w-10 text-center"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {containers.map((c, idx) => (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="p-2 text-center font-mono font-bold text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="p-2">
                        <input
                          type="text"
                          value={c.containerNumber}
                          onChange={(e) => updateContainerRow(c.id, 'containerNumber', e.target.value.toUpperCase())}
                          placeholder="e.g. MSCU4810294"
                          className="w-full min-w-0 rounded border border-slate-300 px-2 py-1 font-mono font-bold text-slate-900"
                        />
                      </td>
                      <td className="p-2">
                        <select
                          value={c.size}
                          onChange={(e) => updateContainerRow(c.id, 'size', e.target.value)}
                          className="w-full min-w-0 rounded border border-slate-300 px-2 py-1 text-slate-900 bg-white"
                        >
                          {CONTAINER_SIZES.map((sz) => (
                            <option key={sz} value={sz}>{sz}</option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2">
                        <select
                          value={c.type}
                          onChange={(e) => updateContainerRow(c.id, 'type', e.target.value)}
                          className="w-full min-w-0 rounded border border-slate-300 px-2 py-1 text-slate-900 bg-white"
                        >
                          {CONTAINER_TYPES.map((tp) => (
                            <option key={tp} value={tp}>{tp}</option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2">
                        <input
                          type="text"
                          value={c.emptyInCfs}
                          onChange={(e) => updateContainerRow(c.id, 'emptyInCfs', e.target.value)}
                          placeholder="Empty In CFS location"
                          className="w-full min-w-0 rounded border border-slate-300 px-2 py-1 text-slate-900 bg-white"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="text"
                          value={c.emptyOutSfs}
                          onChange={(e) => updateContainerRow(c.id, 'emptyOutSfs', e.target.value)}
                          placeholder="Empty Out SFS location"
                          className="w-full min-w-0 rounded border border-slate-300 px-2 py-1 text-slate-900 bg-white"
                        />
                      </td>
                      <td className="p-2 text-center">
                        <button
                          type="button"
                          onClick={() => removeContainerRow(c.id)}
                          title="Remove Container"
                          className="text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Section E: 2. Itemised Tariff & Financial Charges */}
          <div className="space-y-3 border border-slate-200 rounded-xl p-4 bg-white">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-teal-600" />
                <h3 className="font-bold text-slate-900 uppercase tracking-tight text-xs">
                  2. Itemised Tariff & Financial Charges
                </h3>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] text-slate-500 font-semibold mr-1">Add Preset:</span>
                {masterCharges.length > 0 && (
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      const picked = masterCharges.find((mc) => mc.id === e.target.value);
                      if (picked) addChargeRow({ description: picked.name, hsnSacCode: picked.hsnSacCode, defaultRate: picked.defaultRate });
                      e.target.value = '';
                    }}
                    className="px-2 py-0.5 rounded border border-slate-300 bg-white text-slate-700 font-semibold text-[10.5px]"
                  >
                    <option value="">+ From Charge Master...</option>
                    {masterCharges.map((mc) => (
                      <option key={mc.id} value={mc.id}>
                        {String(mc.name || '').toUpperCase()} ({mc.hsnSacCode})
                      </option>
                    ))}
                  </select>
                )}
                {PRESET_CHARGES.map((preset, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => addChargeRow(preset)}
                    className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-[10.5px] transition-colors"
                  >
                    + {preset.label || preset.description.split(' ')[0]}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => addChargeRow()}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 text-white hover:bg-slate-800 font-semibold text-[11px] transition-colors ml-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>Custom Item</span>
                </button>
              </div>
            </div>

            {/* Charges Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 text-slate-700 font-semibold">
                  <tr>
                    <th className="p-2 w-10 text-center">Sr.</th>
                    <th className="p-2">Description of Service Charges</th>
                    <th className="p-2 w-28 text-center">SAC Code</th>
                    <th className="p-2 w-28 text-right pr-2">Rate (₹)</th>
                    <th className="p-2 w-20 text-center">Qty</th>
                    <th className="p-2 w-32 text-right pr-2">Taxable Value (₹)</th>
                    <th className="p-2 w-10 text-center">Del</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {charges.map((ch, idx) => (
                    <tr key={ch.id} className="hover:bg-slate-50">
                      <td className="p-2 text-center text-slate-500 font-semibold">{idx + 1}</td>
                      <td className="p-2">
                        <input
                          type="text"
                          value={ch.description}
                          onChange={(e) => updateChargeRow(ch.id, 'description', e.target.value)}
                          className="w-full rounded border border-slate-300 px-2 py-1 text-slate-900 font-medium"
                        />
                      </td>
                      <td className="p-2 text-center">
                        <input
                          type="text"
                          value={ch.hsnSacCode}
                          onChange={(e) => updateChargeRow(ch.id, 'hsnSacCode', e.target.value)}
                          className="w-full rounded border border-slate-300 px-2 py-1 text-center font-mono text-slate-700"
                        />
                      </td>
                      <td className="p-2 text-right">
                        <input
                          type="number"
                          step="0.01"
                          value={ch.rate}
                          onChange={(e) => updateChargeRow(ch.id, 'rate', e.target.value)}
                          className="w-full rounded border border-slate-300 px-2 py-1 text-right font-mono font-bold text-slate-900"
                        />
                      </td>
                      <td className="p-2 text-center">
                        <input
                          type="number"
                          step="1"
                          min="1"
                          value={ch.quantity}
                          onChange={(e) => updateChargeRow(ch.id, 'quantity', e.target.value)}
                          className="w-full rounded border border-slate-300 px-2 py-1 text-center font-bold text-slate-900"
                        />
                      </td>
                      <td className="p-2 text-right pr-2 font-mono font-bold text-slate-950">
                        {formatCurrency(ch.amount)}
                      </td>
                      <td className="p-2 text-center">
                        <button
                          type="button"
                          onClick={() => removeChargeRow(ch.id)}
                          className="text-slate-400 hover:text-red-600 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* GST Selection & Totals Box */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-3 border-t border-slate-200">
              {/* GST Type Config */}
              <div className="md:col-span-6 space-y-2">
                <span className="font-semibold text-slate-700 block">GST Classification</span>
                <div className="flex items-center gap-4">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="taxType"
                      checked={!isInterState}
                      onChange={() => setIsInterState(false)}
                      className="text-teal-600"
                    />
                    <span className="text-slate-800">Intra-State (CGST 9% + SGST 9%)</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="taxType"
                      checked={isInterState}
                      onChange={() => setIsInterState(true)}
                      className="text-teal-600"
                    />
                    <span className="text-slate-800">Inter-State (IGST 18%)</span>
                  </label>
                </div>
                <p className="text-[10px] text-slate-500">
                  Place of supply: <strong>{billToState} (Code {billToStateCode})</strong>.
                  {!isInterState ? ' Standard CGST/SGST applies for Maharashtra.' : ' IGST applies for outside Maharashtra.'}
                </p>
              </div>

              {/* Totals Summary */}
              <div className="md:col-span-6 flex justify-end">
                <div className="w-72 border border-slate-200 rounded-xl overflow-hidden bg-slate-50">
                  <div className="flex justify-between items-center p-2 border-b border-slate-200 bg-white">
                    <span className="font-semibold text-slate-600">Subtotal Taxable Amount</span>
                    <span className="font-mono font-bold text-slate-900">{formatCurrency(taxableAmount)}</span>
                  </div>

                  {isInterState ? (
                    <div className="flex justify-between items-center p-2 border-b border-slate-200 bg-white">
                      <span className="text-slate-600">IGST @ {taxRate}%</span>
                      <span className="font-mono text-slate-800">{formatCurrency(igstAmount)}</span>
                    </div>
                  ) : (
                    <>
                      <div className="flex justify-between items-center p-2 border-b border-slate-200 bg-white">
                        <span className="text-slate-600">CGST @ {halfTaxRate}%</span>
                        <span className="font-mono text-slate-800">{formatCurrency(cgstAmount)}</span>
                      </div>
                      <div className="flex justify-between items-center p-2 border-b border-slate-200 bg-white">
                        <span className="text-slate-600">SGST @ {halfTaxRate}%</span>
                        <span className="font-mono text-slate-800">{formatCurrency(sgstAmount)}</span>
                      </div>
                    </>
                  )}

                  <div className="flex justify-between items-center p-3 bg-teal-50 border-t border-teal-200 text-teal-950 font-bold">
                    <span className="text-xs uppercase">Total Invoice Value (INR)</span>
                    <span className="font-mono text-base font-black text-red-600">
                      ₹ {formatCurrency(grandTotal)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Amount in Words */}
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-xs">
              <span className="font-bold text-slate-900">Amount in Words: </span>
              <span className="font-semibold text-slate-700 italic">
                INR {amountInWords} Only
              </span>
            </div>

            {/* Optional Remarks */}
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-xs">
              <label className="block font-bold text-slate-900 mb-1">Remarks (Optional)</label>
              <textarea
                rows={2}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                data-testid="invoice-remarks-input"
                placeholder="Optional remarks (line breaks preserved)"
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded text-xs text-slate-900 resize-y"
              />
            </div>
          </div>
        </div>

        {/* Modal Bottom Actions */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Empty Container Bill — Ready for preview and PDF export</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 rounded-xl border border-slate-300 font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => handleSubmit('DRAFT')}
              disabled={submitting}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold transition-colors shadow-sm"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Draft</span>
            </button>
            <button
              type="button"
              onClick={() => handleSubmit('FINALIZED')}
              disabled={submitting}
              className="flex items-center gap-1.5 px-5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold transition-colors shadow-sm"
            >
              <CheckCircle className="w-3.5 h-3.5" />
              <span>Generate & Finalize Bill</span>
            </button>
          </div>
        </div>
      </div>
      {initialInvoice && (
        <CorrectInvoiceNumberModal
          isOpen={correctNoModalOpen}
          onClose={() => setCorrectNoModalOpen(false)}
          invoice={{ ...initialInvoice, invoiceNumber }}
          onSuccess={(res) => {
            setInvoiceNumber(res.invoiceNumber);
            if (initialInvoice) initialInvoice.invoiceNumber = res.invoiceNumber;
          }}
        />
      )}
    </div>
  );
};

import React, { useState, useEffect, useRef } from 'react';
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
  ArrowRight,
  ShieldCheck,
  RefreshCw,
  Mail,
} from 'lucide-react';
import { api } from '../../services/api';
import { BillTypeSelect } from '../common/BillTypeSelect';
import { useInvoiceSubmissionGuard } from '../../hooks/useInvoiceSubmissionGuard';
import { Invoice, Party, Job, Container, CONTAINER_SIZES, CONTAINER_TYPES } from '../../types/index';
import { formatCurrency, numberToIndianWords } from '../../utils/currency';
import {
  STANDARD_INVOICE_TERMS_TEXT,
  resolveStandardInvoiceTermsLines,
} from '../../constants/company';
import {
  DEFAULT_HT_SERVICE_DESCRIPTIONS,
  HT_DEFAULT_SAC_CODE,
  isStandardHtServiceDescription,
  normalizeHtServiceKey,
} from '../../constants/htCharges';

export interface ShippingBillRow {
  id: string;
  sbNumber: string;
  sbDate: string;
  packages: string;
  cartingWeight: string;
  area: string;
  cartingDate: string;
  stuffingDate: string;
  cargoDescription: string;
  storageDays: string;
  vehicleNumber: string;
  amount: string;
}

interface HtBillFormProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (savedInvoice: Invoice) => void;
  initialParty?: Partial<Party> | null;
  initialInvoice?: any;
}

interface ContainerRow {
  id: string;
  containerNumber: string;
  size: string;
  type: string;
  cargoType: string;
  packages: string;
  grossWeight: string;
  emptyGateInDate: string;
  cartingDate: string;
  stuffingDate: string;
  movementDate: string;
  lddOutDate: string;
  bookingRef: string;
  emptyGroundDays: string;
  loadedGroundDays: string;
}

interface ChargeRow {
  id: string;
  chargeMasterId?: string | null;
  code?: string;
  srNo: number;
  description: string;
  hsnSacCode: string;
  unit: string;
  rate: number;
  quantity: number;
  discount: number;
  amount: number;
  gstRate?: number;
}

const MAX_SHIPPING_BILLS = 50;

const toInputDate = (val?: string | Date | null): string => {
  if (!val) return '';
  if (val instanceof Date) return isNaN(val.getTime()) ? '' : val.toISOString().split('T')[0];
  const s = String(val).trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{2})[\/\-.](\d{2})[\/\-.](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  const parsed = new Date(s);
  return isNaN(parsed.getTime()) ? '' : parsed.toISOString().split('T')[0];
};

const createBlankHtCharge = (srNo = 1): ChargeRow => ({
  id: `ch-${Date.now()}-${srNo}`,
  srNo,
  description: '',
  hsnSacCode: '',
  unit: 'PER_CONTAINER',
  rate: 0,
  quantity: 1,
  discount: 0,
  amount: 0,
  gstRate: 18,
});

const createBlankHtContainer = (index = 1): ContainerRow => ({
  id: `c-${Date.now()}-${index}`,
  containerNumber: '',
  size: '40',
  type: 'HC',
  cargoType: 'General',
  packages: '',
  grossWeight: '',
  emptyGateInDate: '',
  cartingDate: '',
  stuffingDate: '',
  movementDate: '',
  lddOutDate: '',
  bookingRef: '',
  emptyGroundDays: '',
  loadedGroundDays: '',
});

const createBlankHtShippingBill = (index = 1): ShippingBillRow => ({
  id: `sb-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
  sbNumber: '',
  sbDate: '',
  packages: '',
  cartingWeight: '',
  area: '',
  cartingDate: '',
  stuffingDate: '',
  cargoDescription: '',
  storageDays: '',
  vehicleNumber: '',
  amount: '',
});

export const HtBillForm: React.FC<HtBillFormProps> = ({
  isOpen,
  onClose,
  onSuccess,
  initialParty,
  initialInvoice,
}) => {
  // Master Data
  const [parties, setParties] = useState<Party[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loadingMasters, setLoadingMasters] = useState(false);
  const [settings, setSettings] = useState<any>(null);
  const [masterCharges, setMasterCharges] = useState<any[]>([]);

  // Form Basic Info & Invoice Details
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [autoNumber, setAutoNumber] = useState('');
  const [isCustomNumber, setIsCustomNumber] = useState(false);
  const [invoiceDate, setInvoiceDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [currency, setCurrency] = useState<'INR' | 'USD'>('INR');

  // Job Details
  const [jobNo, setJobNo] = useState('');
  const [jobDate, setJobDate] = useState('');

  // Shipping Bills (Section 2 Table — supports multiple rows dynamically)
  const [shippingBills, setShippingBills] = useState<ShippingBillRow[]>([
    createBlankHtShippingBill(1),
  ]);

  // Exporter & CHA Details
  const [exporterId, setExporterId] = useState<string>('');
  const [exporterName, setExporterName] = useState('');
  const [chaName, setChaName] = useState('');
  const [exporters, setExporters] = useState<any[]>([]);
  const [sbSuggestions, setSbSuggestions] = useState<Array<{ sbNumber: string; sbDate: string; exporterName?: string }>>([]);
  const [chaSuggestions, setChaSuggestions] = useState<string[]>([]);
  const [billTypeSuggestions, setBillTypeSuggestions] = useState<string[]>(['EXPORT', 'H&T', 'PROFORMA']);
  const [lineSuggestions, setLineSuggestions] = useState<string[]>([]);
  const [polSuggestions, setPolSuggestions] = useState<string[]>([]);
  const [podSuggestions, setPodSuggestions] = useState<string[]>([]);

  // H&T Subtype: 'HT_BILL' (H&T Bill) or 'Proforma' (Proforma Bill)
  const [htSubtype, setHtSubtype] = useState<'HT_BILL' | 'Proforma'>('HT_BILL');
  const [headerBillType, setHeaderBillType] = useState('');
  const [copyType, setCopyType] = useState<string>('ORIGINAL FOR RECIPIENT');
  const [workNumber, setWorkNumber] = useState('');
  const [logisticsService, setLogisticsService] = useState('');
  const [equipmentDetails, setEquipmentDetails] = useState('');

  // Party (Bill To)
  const [partyId, setPartyId] = useState<string>('');
  const [billToName, setBillToName] = useState('');
  const [billToAddress, setBillToAddress] = useState('');
  const [billToGstin, setBillToGstin] = useState('');
  const [billToState, setBillToState] = useState('Maharashtra');
  const [billToStateCode, setBillToStateCode] = useState('27');
  const [billToEmail, setBillToEmail] = useState('');
  const [showPartySuggestions, setShowPartySuggestions] = useState(false);
  const [isEditingPartyEmail, setIsEditingPartyEmail] = useState(false);
  const [tempPartyEmail, setTempPartyEmail] = useState('');
  const [savingPartyEmail, setSavingPartyEmail] = useState(false);

  // Shipment Reference (4 Columns)
  const [vesselVoyage, setVesselVoyage] = useState('');
  const [mblHbl, setMblHbl] = useState('');
  const [portOfLoading, setPortOfLoading] = useState('');
  const [portOfDischarge, setPortOfDischarge] = useState('');
  const [selectedJobId, setSelectedJobId] = useState<string>('');

  const [sbLimitMsg, setSbLimitMsg] = useState<string>('');

  // Shipping Bill Handlers (Dynamic add/edit/remove for Table 2)
  const handleAddShippingBill = () => {
    if (shippingBills.length >= MAX_SHIPPING_BILLS) {
      setSbLimitMsg(`Maximum ${MAX_SHIPPING_BILLS} shipping bill entries are allowed per invoice.`);
      return;
    }
    setSbLimitMsg('');
    setShippingBills((prev) => {
      if (prev.length >= MAX_SHIPPING_BILLS) return prev;
      return [...prev, createBlankHtShippingBill(prev.length + 1)];
    });
  };

  const handleUpdateShippingBill = (id: string, field: keyof ShippingBillRow, value: string) => {
    setShippingBills((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const next: ShippingBillRow = { ...item, [field]: value };
        if (field === 'cartingDate' || field === 'stuffingDate') {
          const calcStorage = calculateInclusiveDays(next.cartingDate, next.stuffingDate);
          if (calcStorage > 0) {
            next.storageDays = String(calcStorage);
          }
        }
        return next;
      })
    );
  };

  const handleRemoveShippingBill = (id: string) => {
    setSbLimitMsg('');
    setShippingBills((prev) => prev.filter((item) => item.id !== id));
  };

  // Section 1: Container Rows (Support 0 or multiple containers with 11 operational points)
  const [containers, setContainers] = useState<ContainerRow[]>(() => [createBlankHtContainer(1)]);

  // Section 2: Charge Rows (Populated from real Party Rates or clean editable row)
  const [charges, setCharges] = useState<ChargeRow[]>(() => [createBlankHtCharge(1)]);

  // GST & Tax Configuration
  const [isInterState, setIsInterState] = useState(false);
  const [cgstRate, setCgstRate] = useState(9);
  const [sgstRate, setSgstRate] = useState(9);
  const [igstRate, setIgstRate] = useState(18);

  // Terms, Remarks & Notes with approved statutory wording
  const [terms, setTerms] = useState(STANDARD_INVOICE_TERMS_TEXT);
  const [remarks, setRemarks] = useState('');

  // Submission / Loading
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const modalBodyRef = useRef<HTMLDivElement>(null);
  const { submittingRef, createdInvoiceIdRef, getSubmissionKey, markSaved } = useInvoiceSubmissionGuard(
    isOpen,
    initialInvoice?.id
  );

  // Load parties, jobs, and settings on open; hydrate initialInvoice immediately
  useEffect(() => {
    if (!isOpen) return;
    let active = true;

    const hydrateInitialInvoice = (inv: any) => {
      if (inv.partyId) setPartyId(inv.partyId);
      if (inv.invoiceNumber) setInvoiceNumber(inv.invoiceNumber);
      if (inv.invoiceDate) setInvoiceDate(new Date(inv.invoiceDate).toISOString().split('T')[0]);
      if (inv.currency) setCurrency(inv.currency);

      const notes = inv.notes || '';
      const upperSub = String((inv as any).subtype || '').toUpperCase();
      if (
        /\[SUBTYPE:(PROFORMA|PROFORMO|PERFORMO)\]/i.test(notes) ||
        upperSub === 'PROFORMA' ||
        upperSub === 'PROFORMO' ||
        upperSub === 'PERFORMO' ||
        ['PROFORMA', 'PROFORMO', 'PERFORMO'].includes(String(inv.billType || '').toUpperCase())
      ) {
        setHtSubtype('Proforma');
      } else {
        setHtSubtype('HT_BILL');
      }

      const jNo = inv.jobNumber || inv.job?.jobNumber;
      if (jNo) setJobNo(jNo);

      const jDate = inv.jobDate || (inv.job?.createdAt ? new Date(inv.job.createdAt).toISOString().split('T')[0] : null);
      if (jDate) setJobDate(toInputDate(jDate));

      if (inv.terms !== undefined) {
        setTerms(resolveStandardInvoiceTermsLines(inv.terms).join('\n'));
      }
      setRemarks(inv.remarks !== undefined && inv.remarks !== null ? String(inv.remarks) : '');

      if (inv.shippingBills && Array.isArray(inv.shippingBills) && inv.shippingBills.length > 0) {
        setShippingBills(
          inv.shippingBills.slice(0, MAX_SHIPPING_BILLS).map((s: any, idx: number) => ({
            id: s.id || `sb-${idx + 1}`,
            sbNumber: s.sbNumber || '',
            sbDate: toInputDate(s.sbDate),
            packages: s.packages !== undefined && s.packages !== null ? String(s.packages) : '',
            cartingWeight: s.cartingWeight !== undefined && s.cartingWeight !== null ? String(s.cartingWeight) : '',
            area: s.area || '',
            cartingDate: toInputDate(s.cartingDate),
            stuffingDate: toInputDate(s.stuffingDate),
            cargoDescription: s.cargoDescription || '',
            storageDays: s.storageDays !== undefined && s.storageDays !== null && Number(s.storageDays) > 0 ? String(s.storageDays) : '',
            vehicleNumber: s.vehicleNumber || '',
            amount: s.amount !== undefined && s.amount !== null && Number(s.amount) > 0 ? String(s.amount) : '',
          }))
        );
      } else if (inv.sbNumbers) {
        const parts = String(inv.sbNumbers).split(',').map((p: string) => p.trim()).filter(Boolean).slice(0, MAX_SHIPPING_BILLS);
        if (parts.length > 0) {
          setShippingBills(parts.map((p: string, idx: number) => {
            const [num, dt] = p.split('/').map((s: string) => s.trim());
            return {
              ...createBlankHtShippingBill(idx + 1),
              id: `sb-${idx + 1}`,
              sbNumber: num || p,
              sbDate: toInputDate(dt),
            };
          }));
        }
      } else {
        setShippingBills([]);
      }

      if (inv.exporterId) setExporterId(inv.exporterId);
      if (inv.exporterName || inv.exporter?.name) {
        setExporterName(inv.exporterName || inv.exporter?.name);
      }
      if (inv.chaName) setChaName(inv.chaName);

      if (inv.billToName) setBillToName(inv.billToName);
      if (inv.billToAddress) setBillToAddress(inv.billToAddress);
      if (inv.billToGstin) setBillToGstin(inv.billToGstin);
      if (inv.billToState) setBillToState(inv.billToState);
      if (inv.billToStateCode) setBillToStateCode(inv.billToStateCode);
      if (inv.isInterState !== undefined) setIsInterState(Boolean(inv.isInterState));
      if (inv.cgstRate !== undefined) setCgstRate(Number(inv.cgstRate));
      if (inv.sgstRate !== undefined) setSgstRate(Number(inv.sgstRate));
      if (inv.igstRate !== undefined) setIgstRate(Number(inv.igstRate));

      if (inv.vesselVoyage) setVesselVoyage(inv.vesselVoyage);
      setHeaderBillType(inv.headerBillType ? String(inv.headerBillType) : '');
      setCopyType(inv.copyType ? String(inv.copyType) : '');
      if (inv.mblHbl) setMblHbl(inv.mblHbl);
      if (inv.portOfLoading) setPortOfLoading(inv.portOfLoading);
      if (inv.portOfDischarge) setPortOfDischarge(inv.portOfDischarge);

      if (inv.containers && inv.containers.length > 0) {
        setContainers(inv.containers.map((c: any, idx: number) => ({
          id: c.id || `c-${idx + 1}`,
          containerNumber: c.containerNumber || '',
          size: c.size || '40',
          type: c.type || 'HC',
          cargoType: c.cargoType || 'General',
          packages: c.packages !== undefined && c.packages !== null ? String(c.packages) : '',
          grossWeight: c.grossWeight !== undefined && c.grossWeight !== null ? String(c.grossWeight) : '',
          emptyGateInDate: toInputDate(c.emptyGateInDate || c.cartingDate),
          cartingDate: toInputDate(c.cartingDate),
          stuffingDate: toInputDate(c.stuffingDate),
          movementDate: toInputDate(c.movementDate),
          lddOutDate: toInputDate(c.lddOutDate),
          bookingRef: c.bookingRef || c.workNumber || '',
          emptyGroundDays: c.emptyGroundDays !== undefined && c.emptyGroundDays !== null && Number(c.emptyGroundDays) > 0 ? String(c.emptyGroundDays) : '',
          loadedGroundDays: c.loadedGroundDays !== undefined && c.loadedGroundDays !== null && Number(c.loadedGroundDays) > 0 ? String(c.loadedGroundDays) : '',
        })));
      } else {
        setContainers([]);
      }

      if (inv.items && inv.items.length > 0) {
        setCharges(inv.items.map((it: any, idx: number) => ({
          id: it.id || `ch-${idx + 1}`,
          chargeMasterId: it.chargeMasterId || null,
          code: it.code || undefined,
          srNo: it.srNo || idx + 1,
          description: it.description,
          hsnSacCode: it.hsnSacCode || '',
          unit: it.unit || 'PER_CONTAINER',
          rate: Number(it.rate || 0),
          quantity: Number(it.quantity || 1),
          discount: Number(it.discount || 0),
          amount: Number(it.amount || 0),
          gstRate: it.gstRate,
        })));
      }
    };

    if (initialInvoice) {
      hydrateInitialInvoice(initialInvoice);
    }

    const fetchMasters = async () => {
      setLoadingMasters(true);
      try {
        const [partiesRes, jobsRes, settingsRes, exportersRes, masterChargesRes, sugRes] = await Promise.all([
          api.getParties().catch(() => []),
          api.getJobs().catch(() => []),
          api.getSettings().catch(() => null),
          api.getExporters().catch(() => []),
          api.getCharges(true).catch(() => []),
          api.getInvoiceSuggestions().catch(() => null),
        ]);
        if (!active) return;
        setParties(partiesRes || []);
        setJobs(jobsRes || []);
        setSettings(settingsRes);
        setExporters(exportersRes || []);
        setMasterCharges(masterChargesRes || []);
        if (sugRes) {
          setSbSuggestions(sugRes.shippingBills || []);
          setChaSuggestions(sugRes.chaNames || []);
          const dedup = (arr: any[]) => {
            const seen = new Map<string, string>();
            for (const raw of arr) {
              const s = String(raw || '').trim();
              if (s && !seen.has(s.toLowerCase())) seen.set(s.toLowerCase(), s);
            }
            return Array.from(seen.values());
          };
          setBillTypeSuggestions(dedup(['EXPORT', 'H&T', 'PROFORMA', ...(sugRes.billTypeLabels || [])]));
          setLineSuggestions(dedup([...(sugRes.shippingLines || []), ...(sugRes.vessels || [])]));
          setPolSuggestions(dedup(sugRes.portsOfLoading || []));
          setPodSuggestions(dedup(sugRes.portsOfDischarge || []));
        }

        if (initialInvoice) {
          if (initialInvoice.partyId && Array.isArray(partiesRes)) {
            const matchedParty = partiesRes.find((p: Party) => p.id === initialInvoice.partyId);
            if (matchedParty?.email) setBillToEmail(matchedParty.email);
          }
        } else if (initialParty?.id) {
          handleSelectParty(initialParty.id, partiesRes || []);
        } else if (partiesRes && partiesRes.length > 0) {
          handleSelectParty(partiesRes[0].id, partiesRes);
        }
      } catch (err: any) {
        console.error('Error fetching masters for H&T form:', err);
      } finally {
        if (active) setLoadingMasters(false);
      }
    };

    fetchMasters();
    return () => { active = false; };
  }, [isOpen, initialInvoice]);

  // Refresh live auto invoice number preview whenever H&T date or subtype changes
  useEffect(() => {
    if (!isOpen || initialInvoice) return;
    let active = true;
    api.getNextInvoiceNumber('HT_BILL', invoiceDate, htSubtype)
      .then((res) => {
        if (!active) return;
        setAutoNumber(res.nextInvoiceNumber);
        setInvoiceNumber((prev) => (!prev || !isCustomNumber ? res.nextInvoiceNumber : prev));
      })
      .catch(() => {
        if (!active) return;
        const d = invoiceDate ? new Date(invoiceDate) : new Date();
        const safe = isNaN(d.getTime()) ? new Date() : d;
        const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
        const period = `${months[safe.getMonth()] || 'JAN'}${String(safe.getFullYear()).slice(-2)}`;
        const fallback = htSubtype === 'Proforma' ? `MSK/PI0001/${period}` : `MSK/HT0001/${period}`;
        setAutoNumber(fallback);
        setInvoiceNumber((prev) => (!prev || !isCustomNumber ? fallback : prev));
      });
    return () => {
      active = false;
    };
  }, [isOpen, initialInvoice, invoiceDate, htSubtype, isCustomNumber]);

  const handleSelectParty = (selectedId: string, partyList: Party[] = parties, skipCharges = false) => {
    setPartyId(selectedId);
    const p = partyList.find((item) => item.id === selectedId);
    if (p) {
      setBillToName(p.legalName || p.tradeName);
      setBillToAddress(p.billingAddress || p.registeredAddress || '');
      setBillToGstin(p.gstin || '');
      setBillToState(p.state || 'Maharashtra');
      setBillToStateCode(p.stateCode || '27');
      setBillToEmail(p.email || '');
      setIsEditingPartyEmail(false);

      // Auto check inter-state (Maharashtra code is 27)
      if (p.stateCode && p.stateCode !== '27') {
        setIsInterState(true);
      } else {
        setIsInterState(false);
      }

      if (skipCharges) {
        return;
      }

      // Priority Tariff Resolution:
      // Priority 1: Active party-specific tariff override
      // Priority 2: Active general master tariff (ChargeMaster.defaultRate)
      // Priority 3: Zero if no tariff configured
      api.getPartyRates(selectedId)
        .then((res) => {
          // Auto-fill only explicit party-contracted tariff overrides; do NOT auto-populate
          // the entire global ChargeMaster catalog (such as all 11 standard H&T presets).
          const ratesToUse = (res && Array.isArray(res.rates) && res.rates.length > 0)
            ? res.rates.filter((r: any) => r.isActive !== false && r.isPartyOverride === true)
            : [];
          const currentContainersCount = Math.max(1, containers.length);

          if (ratesToUse.length > 0) {
            setCharges((prev) => {
              // Do not silently overwrite manually entered or edited charge rows
              const hasManualEntered = prev.some(
                (c) => !String(c.id || '').startsWith('ch-party-') && (c.description.trim().length > 0 || Number(c.rate) > 0)
              );
              if (hasManualEntered) return prev;
              return ratesToUse.map((r: any, idx: number) => {
                const unit = r.unit || 'PER_CONTAINER';
                const isPerContainer = unit === 'PER_CONTAINER' || /per_container|per container/i.test(unit) || /handling|transportation|c-lashing|docking|sticker/i.test(r.description);
                const qty = isPerContainer ? currentContainersCount : 1;
                const rate = Number(r.rate) || 0;
                return {
                  id: `ch-party-${idx + 1}-${Date.now()}`,
                  chargeMasterId: r.chargeMasterId || null,
                  code: r.code || undefined,
                  srNo: idx + 1,
                  description: htSubtype === 'Proforma' ? r.description : String(r.description || '').toUpperCase(),
                  hsnSacCode: r.hsnSacCode || '',
                  unit,
                  rate,
                  quantity: qty,
                  discount: 0,
                  amount: rate * qty,
                  gstRate: r.gstRate || 18,
                };
              });
            });
          } else {
            // Keep existing user-entered charges or reset to one clean blank editable row
            setCharges((prev) => {
              const hasEntered = prev.some((c) => c.description.trim().length > 0 || c.amount > 0);
              return hasEntered ? prev : [createBlankHtCharge(1)];
            });
          }
        })
        .catch((err) => console.error('Failed to auto-fill party rates:', err));
    }
  };

  const updateChargesForContainerCount = (newCount: number) => {
    setCharges((prev) => prev.map((ch) => {
      const isPerContainer = ch.unit === 'PER_CONTAINER' || /per_container|per container/i.test(ch.unit) || /handling|transportation|c-lashing|docking|sticker/i.test(ch.description);
      if (isPerContainer) {
        const q = Math.max(1, newCount);
        const r = Number(ch.rate) || 0;
        const d = Number(ch.discount) || 0;
        return {
          ...ch,
          quantity: q,
          amount: Math.max(0, Math.round(((r * q) - d) * 100) / 100),
        };
      }
      return ch;
    }));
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

  const handleSelectJob = (jobId: string) => {
    setSelectedJobId(jobId);
    const j = jobs.find((item) => item.id === jobId);
    if (j) {
      if (j.jobNumber) setJobNo(j.jobNumber);
      if (j.createdAt) setJobDate(new Date(j.createdAt).toISOString().split('T')[0]);
      if (j.shipmentRef) setVesselVoyage(j.shipmentRef);
      if (j.sbNumber) {
        setMblHbl(j.sbNumber);
        setShippingBills((prev) => {
          if (prev.length === 1 && !prev[0].sbNumber) {
            return [{ ...prev[0], sbNumber: j.sbNumber!, sbDate: invoiceDate }];
          }
          if (prev.length === 0) {
            return [{ ...createBlankHtShippingBill(1), sbNumber: j.sbNumber!, sbDate: invoiceDate }];
          }
          return prev;
        });
      }
      if (j.port) setPortOfLoading(j.port);
      if (j.destination) setPortOfDischarge(j.destination);
    }
  };

  // Helper date calculation: INCLUSIVE of both start and end date (+1 day)
  const calculateInclusiveDays = (d1Str: string, d2Str: string): number => {
    if (!d1Str || !d2Str) return 0;
    const d1 = new Date(d1Str);
    const d2 = new Date(d2Str);
    if (isNaN(d1.getTime()) || isNaN(d2.getTime())) return 0;
    const utc1 = Date.UTC(d1.getFullYear(), d1.getMonth(), d1.getDate());
    const utc2 = Date.UTC(d2.getFullYear(), d2.getMonth(), d2.getDate());
    if (utc2 < utc1) return 0;
    return Math.floor((utc2 - utc1) / (1000 * 60 * 60 * 24)) + 1;
  };

  // Calculate container days (with manual override support):
  const getContainerDays = (c: ContainerRow) => {
    const calcEmpty = calculateInclusiveDays(c.emptyGateInDate, c.stuffingDate);
    const calcLoaded = calculateInclusiveDays(c.stuffingDate, c.lddOutDate || c.movementDate);
    const emptyDays = c.emptyGroundDays.trim() !== '' ? (Number(c.emptyGroundDays) || 0) : calcEmpty;
    const loadedDays = c.loadedGroundDays.trim() !== '' ? (Number(c.loadedGroundDays) || 0) : calcLoaded;
    const cargoDays = shippingBills.reduce((s, sb) => s + (Number(sb.storageDays) || 0), 0);
    return { emptyDays, cargoDays, loadedDays };
  };

  // Calculate totals across all containers & shipping bills
  const totalContainerDays = containers.reduce(
    (acc, c) => {
      const { emptyDays, loadedDays } = getContainerDays(c);
      return {
        emptyDays: acc.emptyDays + emptyDays,
        cargoDays: shippingBills.reduce((s, sb) => s + (Number(sb.storageDays) || 0), 0),
        loadedDays: acc.loadedDays + loadedDays,
      };
    },
    { emptyDays: 0, cargoDays: 0, loadedDays: 0 }
  );

  // Container row handlers (Dynamic Section 1 Container Details Table)
  const handleAddContainer = () => {
    const newId = `c-${Date.now()}-${containers.length + 1}`;
    setContainers((prev) => {
      const next = [
        ...prev,
        {
          ...createBlankHtContainer(prev.length + 1),
          id: newId,
          bookingRef: workNumber || '',
        },
      ];
      updateChargesForContainerCount(next.length);
      return next;
    });
  };

  const handleUpdateContainer = (id: string, field: keyof ContainerRow, value: string) => {
    setContainers((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c;
        const next: ContainerRow = { ...c, [field]: value };
        if (field === 'emptyGateInDate' || field === 'stuffingDate') {
          const calcEmpty = calculateInclusiveDays(next.emptyGateInDate, next.stuffingDate);
          if (calcEmpty > 0) next.emptyGroundDays = String(calcEmpty);
        }
        if (field === 'stuffingDate' || field === 'lddOutDate' || field === 'movementDate') {
          const calcLoaded = calculateInclusiveDays(next.stuffingDate, next.lddOutDate || next.movementDate);
          if (calcLoaded > 0) next.loadedGroundDays = String(calcLoaded);
        }
        return next;
      })
    );
  };

  const handleRemoveContainer = (id: string) => {
    setContainers((prev) => {
      const next = prev.filter((c) => c.id !== id);
      if (next.length > 0) {
        updateChargesForContainerCount(next.length);
      }
      return next;
    });
  };

  // Charge row handlers (Editable, Add, Remove, Reorder, Discount)
  const handleAddCharge = (presetOrMaster?: any) => {
    const newId = `ch-${Date.now()}-${charges.length + 1}`;
    const rawDesc = presetOrMaster?.description || presetOrMaster?.name || '';
    const desc = htSubtype === 'Proforma' ? rawDesc : String(rawDesc).toUpperCase();
    const hasPreset = Boolean(presetOrMaster);
    const unit = presetOrMaster?.unit || 'PER_CONTAINER';
    const isPerContainer = hasPreset && (unit === 'PER_CONTAINER' || /per_container|per container/i.test(unit) || /handling|transportation|c-lashing|docking|sticker/i.test(rawDesc));
    const currentContainersCount = Math.max(1, containers.length);
    const qty = hasPreset && isPerContainer ? currentContainersCount : (presetOrMaster?.defaultQty || 1);
    const rate = hasPreset ? Number(presetOrMaster?.rate !== undefined ? presetOrMaster.rate : (presetOrMaster?.defaultRate || 0)) : 0;
    const newRow: ChargeRow = {
      id: newId,
      chargeMasterId: presetOrMaster?.chargeMasterId || presetOrMaster?.id || null,
      code: presetOrMaster?.code || undefined,
      srNo: charges.length + 1,
      description: desc,
      hsnSacCode: presetOrMaster?.hsnSacCode || '',
      unit,
      rate,
      quantity: qty,
      discount: 0,
      amount: rate * qty,
      gstRate: presetOrMaster?.gstRate || 18,
    };
    setCharges((prev) => {
      if (hasPreset && prev.length === 1 && !prev[0].description.trim() && Number(prev[0].rate) === 0 && Number(prev[0].amount) === 0) {
        return [{ ...newRow, id: prev[0].id, srNo: 1 }];
      }
      return [...prev, newRow];
    });
  };

  const handleSelectStandardHtService = (serviceLabel: string) => {
    const desc = serviceLabel.toUpperCase();
    const targetKey = normalizeHtServiceKey(serviceLabel);
    const matched = masterCharges.find(
      (m) =>
        (m.name && normalizeHtServiceKey(m.name) === targetKey) ||
        (m.code && m.code.toUpperCase() === desc)
    );
    const activeContainerCount = containers.filter((c) => c.containerNumber && c.containerNumber.trim().length > 0).length;
    const isPerContainer = matched
      ? matched.unit === 'PER_CONTAINER' || /per_container|per container/i.test(matched.unit || '')
      : false;
    const defaultQty = isPerContainer && activeContainerCount > 0 ? activeContainerCount : 1;
    const defaultRate = matched ? Number(matched.defaultRate || 0) : 0;

    setCharges((prev) => {
      if (prev.length === 1 && !prev[0].description.trim() && Number(prev[0].rate) === 0 && Number(prev[0].amount) === 0) {
        const qty = prev[0].quantity > 1 ? prev[0].quantity : defaultQty;
        const rate = defaultRate;
        return [
          {
            ...prev[0],
            chargeMasterId: matched?.id || null,
            code: matched?.code,
            description: desc,
            hsnSacCode: HT_DEFAULT_SAC_CODE,
            unit: matched?.unit || 'PER_CONTAINER',
            rate,
            quantity: qty,
            amount: Math.max(0, Math.round(((rate * qty) - (prev[0].discount || 0)) * 100) / 100),
            gstRate: matched?.gstRate ?? 18,
          },
        ];
      }
      const nextSr = prev.length + 1;
      const qty = defaultQty;
      const rate = defaultRate;
      return [
        ...prev,
        {
          id: `ch-${Date.now()}-${nextSr}`,
          chargeMasterId: matched?.id || null,
          code: matched?.code,
          srNo: nextSr,
          description: desc,
          hsnSacCode: HT_DEFAULT_SAC_CODE,
          unit: matched?.unit || 'PER_CONTAINER',
          rate,
          quantity: qty,
          discount: 0,
          amount: Math.max(0, Math.round(rate * qty * 100) / 100),
          gstRate: matched?.gstRate ?? 18,
        },
      ];
    });
  };

  const handleSyncRatesFromMaster = async () => {
    try {
      const latestMaster = await api.getCharges(true);
      setMasterCharges(latestMaster || []);
      setCharges((prev) =>
        prev.map((ch) => {
          const chKey = normalizeHtServiceKey(ch.description);
          const matched = (latestMaster || []).find(
            (m: any) =>
              (ch.chargeMasterId && m.id === ch.chargeMasterId) ||
              (m.name && normalizeHtServiceKey(m.name) === chKey)
          );
          if (!matched) return ch;
          const newRate = Number(matched.defaultRate ?? ch.rate) || 0;
          const newSac = isStandardHtServiceDescription(ch.description)
            ? HT_DEFAULT_SAC_CODE
            : (matched.hsnSacCode || ch.hsnSacCode || '');
          const qty = Number(ch.quantity) || 1;
          const disc = Number(ch.discount) || 0;
          return {
            ...ch,
            chargeMasterId: matched.id,
            code: matched.code,
            rate: newRate,
            hsnSacCode: newSac,
            gstRate: Number(matched.gstRate ?? ch.gstRate ?? 18),
            amount: Math.max(0, Math.round(((newRate * qty) - disc) * 100) / 100),
          };
        })
      );
    } catch (err: any) {
      setError(err?.message || 'Unable to sync master rates right now.');
    }
  };

  const handleUpdateCharge = (id: string, field: keyof ChargeRow, value: any) => {
    setCharges((prev) =>
      prev.map((ch) => {
        if (ch.id !== id) return ch;
        const updated = { ...ch, [field]: value };
        if (field === 'rate' || field === 'quantity' || field === 'discount') {
          const r = Number(field === 'rate' ? value : ch.rate) || 0;
          const q = Number(field === 'quantity' ? value : ch.quantity) || 0;
          const d = Number(field === 'discount' ? value : (ch.discount || 0)) || 0;
          updated.amount = Math.max(0, (r * q) - d);
        }
        return updated;
      })
    );
  };

  const handleMoveChargeUp = (index: number) => {
    if (index === 0) return;
    setCharges((prev) => {
      const copy = [...prev];
      const temp = copy[index - 1];
      copy[index - 1] = copy[index];
      copy[index] = temp;
      return copy.map((ch, idx) => ({ ...ch, srNo: idx + 1 }));
    });
  };

  const handleMoveChargeDown = (index: number) => {
    if (index === charges.length - 1) return;
    setCharges((prev) => {
      const copy = [...prev];
      const temp = copy[index + 1];
      copy[index + 1] = copy[index];
      copy[index] = temp;
      return copy.map((ch, idx) => ({ ...ch, srNo: idx + 1 }));
    });
  };

  const handleRemoveCharge = (id: string) => {
    if (charges.length <= 1) {
      setCharges([createBlankHtCharge(1)]);
      return;
    }
    setCharges((prev) =>
      prev.filter((ch) => ch.id !== id).map((ch, idx) => ({ ...ch, srNo: idx + 1 }))
    );
  };

  // Sync container days to day-based charges
  const handleSyncDaysToCharges = () => {
    setCharges((prev) =>
      prev.map((ch) => {
        if (ch.description.includes('Empty Container Depot Supervision')) {
          const qty = totalContainerDays.emptyDays || 1;
          return {
            ...ch,
            description: `Empty Container Depot Supervision & Detention Fees (Total ${qty} Days)`,
            quantity: qty,
            amount: ch.rate * qty,
          };
        }
        if (ch.description.includes('Cargo Staging & Warehouse Handling') || ch.description.includes('Carting Days')) {
          const qty = totalContainerDays.cargoDays || 1;
          return {
            ...ch,
            description: `Cargo Staging & Warehouse Handling (Carting Days: Total ${qty} Days)`,
            quantity: qty,
            amount: ch.rate * qty,
          };
        }
        if (ch.description.includes('Loaded Ground Rent')) {
          const qty = totalContainerDays.loadedDays || 1;
          return {
            ...ch,
            description: `Loaded Ground Rent & Port Terminal Storage (Loaded Days: Total ${qty} Days)`,
            quantity: qty,
            amount: ch.rate * qty,
          };
        }
        return ch;
      })
    );
  };

  // Calculate financial totals
  const subtotalTaxable = charges.reduce((sum, ch) => sum + (Number(ch.amount) || 0), 0);
  const cgstAmount = isInterState ? 0 : Math.round(subtotalTaxable * (cgstRate / 100) * 100) / 100;
  const sgstAmount = isInterState ? 0 : Math.round(subtotalTaxable * (sgstRate / 100) * 100) / 100;
  const igstAmount = isInterState ? Math.round(subtotalTaxable * (igstRate / 100) * 100) / 100 : 0;
  const totalTax = cgstAmount + sgstAmount + igstAmount;
  const grandTotal = Math.round((subtotalTaxable + totalTax) * 100) / 100;
  const amountInWords = numberToIndianWords(grandTotal);

  // Submit Handler
  const handleSaveInvoice = async (status: 'DRAFT' | 'FINALIZED' = 'FINALIZED') => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setError(null);

    try {
      let effectivePartyId = partyId;
      if (!effectivePartyId && billToName.trim()) {
        const candidate = billToName.trim().toLowerCase();
        const matched = parties.find(
          (p) =>
            p.legalName.toLowerCase() === candidate ||
            (p.tradeName && p.tradeName.toLowerCase() === candidate)
        );
        if (matched) {
          effectivePartyId = matched.id;
          setPartyId(matched.id);
        } else {
          try {
            const newParty = await api.createParty({
              legalName: billToName.trim(),
              tradeName: billToName.trim(),
              registeredAddress: billToAddress.trim() || 'Navi Mumbai',
              billingAddress: billToAddress.trim() || 'Navi Mumbai',
              gstin: billToGstin.trim().toUpperCase() || 'URP',
              state: billToState || 'Maharashtra',
              stateCode: billToStateCode || '27',
              email: billToEmail.trim() || undefined,
            });
            if (newParty && newParty.id) {
              effectivePartyId = newParty.id;
              setPartyId(newParty.id);
              setParties((prev) => [newParty, ...prev]);
            }
          } catch { }
        }
      }

      if (!effectivePartyId && !billToName.trim()) {
        setError('Please select or enter a recipient customer name.');
        modalBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      const activeCharges = charges.filter((ch) => ch.description.trim().length > 0 || Number(ch.amount) > 0);
      if (activeCharges.length === 0) {
        setError('Please enter at least one charge description and amount.');
        modalBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (activeCharges.some((ch) => !ch.description.trim())) {
        setError('Every entered charge row must include a description.');
        modalBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      const validSbsCheck = shippingBills.filter((s) => s.sbNumber && s.sbNumber.trim().length > 0);
      if (shippingBills.length > MAX_SHIPPING_BILLS || validSbsCheck.length > MAX_SHIPPING_BILLS) {
        setError(`Maximum ${MAX_SHIPPING_BILLS} shipping bill entries are allowed per invoice.`);
        modalBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      setSaving(true);

      // Map entered containers cleanly (allow 0 containers when none entered)
      const mappedContainers = containers
        .filter((c) => c.containerNumber && c.containerNumber.trim().length > 0)
        .map((c, idx) => {
          const { emptyDays, loadedDays } = getContainerDays(c);
          return {
            srNo: idx + 1,
            containerNumber: c.containerNumber.trim().toUpperCase(),
            size: c.size,
            type: c.type,
            cargoType: c.cargoType.trim() || null,
            packages: c.packages.trim() || null,
            grossWeight: c.grossWeight.trim() || null,
            emptyGateInDate: c.emptyGateInDate ? new Date(c.emptyGateInDate).toISOString() : null,
            cartingDate: c.cartingDate ? new Date(c.cartingDate).toISOString() : null,
            stuffingDate: c.stuffingDate ? new Date(c.stuffingDate).toISOString() : null,
            movementDate: c.movementDate ? new Date(c.movementDate).toISOString() : null,
            lddOutDate: c.lddOutDate ? new Date(c.lddOutDate).toISOString() : null,
            bookingRef: (c.bookingRef || workNumber || '').trim() || null,
            workNumber: (c.bookingRef || workNumber || '').trim(),
            emptyGroundDays: emptyDays,
            loadedGroundDays: loadedDays,
            loadedGr: loadedDays > 0 ? `${loadedDays} Days` : '',
          };
        });

      const mappedShippingBills = shippingBills
        .filter((s) =>
          s.sbNumber.trim().length > 0 ||
          s.cargoDescription.trim().length > 0 ||
          s.vehicleNumber.trim().length > 0 ||
          Number(s.amount || 0) > 0
        )
        .map((s, idx) => ({
          id: s.id,
          srNo: idx + 1,
          sbNumber: s.sbNumber.trim().toUpperCase(),
          sbDate: s.sbDate ? new Date(s.sbDate).toISOString() : null,
          packages: s.packages.trim() || null,
          cartingWeight: s.cartingWeight.trim() || null,
          area: s.area.trim() || null,
          cartingDate: s.cartingDate ? new Date(s.cartingDate).toISOString() : null,
          stuffingDate: s.stuffingDate ? new Date(s.stuffingDate).toISOString() : null,
          cargoDescription: s.cargoDescription.trim() || null,
          storageDays: Number(s.storageDays || 0) || 0,
          vehicleNumber: s.vehicleNumber.trim().toUpperCase() || null,
          amount: Number(s.amount || 0) || 0,
        }));

      // Map charge items (editable descriptions, reorderable, discount, master tariff link)
      const mappedItems = activeCharges.map((ch, idx) => ({
        srNo: idx + 1,
        chargeMasterId: ch.chargeMasterId || null,
        description: htSubtype === 'Proforma' ? ch.description.trim() : ch.description.trim().toUpperCase(),
        hsnSacCode: ch.hsnSacCode || '',
        rate: Number(ch.rate),
        quantity: Number(ch.quantity),
        discount: Number(ch.discount || 0),
        amount: Number(ch.amount),
        taxableValue: Number(ch.amount),
        unit: ch.unit || 'PER_CONTAINER',
        gstRate: ch.gstRate !== undefined ? Number(ch.gstRate) : undefined,
      }));

      const metaLines = [
        htSubtype === 'Proforma' ? '[SUBTYPE:Proforma]' : '[SUBTYPE:HT_BILL]',
        workNumber.trim() ? `Work No: ${workNumber.trim()}` : '',
        logisticsService.trim() ? `Logistics Service: ${logisticsService.trim()}` : '',
        equipmentDetails.trim() ? `Equipment: ${equipmentDetails.trim()}` : '',
      ].filter(Boolean);
      const notesWithSubtype = metaLines.join('\n');

      const validSbs = mappedShippingBills.filter((s) => s.sbNumber.length > 0);
      const effectiveSb = validSbs.length > 0
        ? validSbs.map(s => s.sbDate ? `${s.sbNumber} / ${new Date(s.sbDate).toLocaleDateString('en-GB')}` : s.sbNumber).join(', ')
        : '';

      const editTargetId = initialInvoice?.id || createdInvoiceIdRef.current;

      const payload: any = {
        customInvoiceNumber: (isCustomNumber && invoiceNumber.trim()) ? invoiceNumber.trim() : undefined,
        billType: 'HT_BILL',
        headerBillType: headerBillType.trim() || null,
        copyType: copyType || null,
        subtype: htSubtype,
        notes: notesWithSubtype,
        partyId: effectivePartyId || partyId,
        billToName: billToName.trim() || undefined,
        billToAddress: billToAddress.trim() || undefined,
        billToGstin: billToGstin.trim().toUpperCase() || undefined,
        billToState: billToState.trim() || undefined,
        billToStateCode: billToStateCode.trim() || undefined,
        billToEmail: billToEmail.trim() || undefined,
        invoiceDate: new Date(invoiceDate).toISOString(),
        jobId: selectedJobId || undefined,
        jobNumber: jobNo.trim() || undefined,
        jobDate: jobDate ? new Date(jobDate).toISOString() : undefined,
        shippingBills: mappedShippingBills,
        sbNumbers: effectiveSb || undefined,
        exporterId: exporterId || undefined,
        exporterName: exporterName.trim() || undefined,
        chaName: chaName.trim() || undefined,
        vesselVoyage: vesselVoyage.trim(),
        mblHbl: mblHbl.trim(),
        portOfLoading: portOfLoading.trim(),
        portOfDischarge: portOfDischarge.trim(),
        currency,
        status,
        containers: mappedContainers,
        items: mappedItems,
        terms,
        remarks,
        forceInterState: isInterState,
        customCgstRate: cgstRate,
        customSgstRate: sgstRate,
        customIgstRate: igstRate,
        templateId: 'format-1',
      };

      let saved: Invoice;
      if (editTargetId) {
        saved = await api.updateInvoice(editTargetId, payload);
      } else {
        payload.idempotencyKey = getSubmissionKey();
        saved = await api.createInvoice(payload);
        markSaved(saved?.id);
      }
      onSuccess(saved);
    } catch (err: any) {
      console.error('Failed to save H&T invoice:', err);
      const rawMsg = err?.message || 'Failed to generate invoice. Please check the inputs.';
      const isTimeoutOrNet = /timed out|timeout|transaction already closed|failed to fetch|network/i.test(rawMsg);
      setError(
        isTimeoutOrNet
          ? `${rawMsg} Retrying safely reuses the same submission key so no duplicate invoice is created.`
          : rawMsg
      );
      modalBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-5">
      <div
        className="relative bg-white rounded-2xl shadow-2xl w-full max-w-6xl border border-slate-200 overflow-hidden my-4 flex flex-col max-h-[94vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 bg-gradient-to-r from-slate-900 via-slate-800 to-red-950 text-white shrink-0">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-white shadow-md ${htSubtype === 'Proforma' ? 'bg-[#1A5699]' : 'bg-red-600'}`}>
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded border ${htSubtype === 'Proforma'
                    ? 'text-blue-200 bg-blue-950/80 border-blue-700/50'
                    : 'text-red-300 bg-red-950/80 border-red-700/50'
                  }`}>
                  {htSubtype === 'Proforma' ? 'Proforma SUBTYPE' : 'H&T BILL'}
                </span>
                <span className="text-xs text-slate-300 font-medium">Handling & Transportation Workflow</span>
              </div>
              <h2 className="text-lg font-black tracking-tight text-white mt-0.5">
                {htSubtype === 'Proforma' ? 'Create Proforma Bill (H&T Proforma)' : 'Create H & T Export Tax Invoice'}
              </h2>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white p-2 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body / Scrollable Content */}
        <div ref={modalBodyRef} className="p-4 sm:p-6 overflow-y-auto overflow-x-hidden space-y-5 text-xs text-slate-800 flex-1">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          {/* 1. Header Information & Recipient Details */}
          <div className="space-y-4">
            {/* Compact Full-Width Top Bar: Workflow Format, Invoice No, Date, Currency */}
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
                <div className="lg:col-span-4 min-w-0">
                  <label className="block text-[10px] font-bold text-slate-700 uppercase mb-1">
                    H&amp;T Workflow Format
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setHtSubtype('HT_BILL')}
                      className={`px-2.5 py-1.5 rounded-lg font-bold text-[11px] border transition-all cursor-pointer flex items-center justify-center gap-1.5 ${htSubtype === 'HT_BILL'
                          ? 'bg-red-600 text-white border-red-600 shadow-xs'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                    >
                      <Truck className="w-3.5 h-3.5 shrink-0" />
                      <span>H&amp;T Bill</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setHtSubtype('Proforma')}
                      className={`px-2.5 py-1.5 rounded-lg font-bold text-[11px] border transition-all cursor-pointer flex items-center justify-center gap-1.5 ${htSubtype === 'Proforma'
                          ? 'bg-[#1A5699] text-white border-[#1A5699] shadow-xs'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                    >
                      <FileText className="w-3.5 h-3.5 shrink-0" />
                      <span>Proforma Bill</span>
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-3 min-w-0">
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                    Invoice Number
                  </label>
                  <input
                    type="text"
                    value={invoiceNumber}
                    onChange={(e) => {
                      setInvoiceNumber(e.target.value);
                      setIsCustomNumber(Boolean(e.target.value.trim() && e.target.value.trim() !== autoNumber.trim()));
                    }}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono font-bold text-slate-900 text-xs focus:ring-1 focus:ring-blue-500"
                    placeholder="Auto-generated"
                  />
                </div>

                <div className="lg:col-span-3 min-w-0">
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                    Invoice Date
                  </label>
                  <input
                    type="date"
                    value={invoiceDate}
                    onChange={(e) => setInvoiceDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-slate-800 text-xs font-medium focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                <div className="lg:col-span-2 min-w-0">
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                    Currency
                  </label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as any)}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-medium text-slate-800 text-xs"
                  >
                    <option value="INR">INR (₹)</option>
                    <option value="USD">USD ($)</option>
                  </select>
                </div>

                <div className="lg:col-span-4 min-w-0">
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                    Invoice Copy Type
                  </label>
                  <select
                    value={copyType}
                    onChange={(e) => setCopyType(e.target.value)}
                    data-testid="ht-copy-type-select"
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold text-slate-900 text-xs"
                  >
                    <option value="ORIGINAL FOR RECIPIENT">Original for Recipient</option>
                    <option value="DUPLICATE FOR SUPPLIER">Duplicate for Supplier</option>
                    {!['ORIGINAL FOR RECIPIENT', 'DUPLICATE FOR SUPPLIER'].includes(copyType) && copyType === '' && (
                      <option value="">-- Legacy (None Selected) --</option>
                    )}
                  </select>
                </div>
              </div>
            </div>

            {/* Clean 50/50 Two-Column Split: Bill To & Operational Details */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
              <div className="min-w-0 flex flex-col">
                {/* Bill To (Recipient Customer) */}
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2.5 flex-1">
                  <h3 className="font-bold text-slate-900 uppercase text-[11px] flex items-center gap-1.5 pb-1 border-b border-slate-200">
                    <Building2 className="w-3.5 h-3.5 text-red-600" />
                    <span>Bill To (Recipient Customer)</span>
                  </h3>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                      Select Party from Master
                    </label>
                    <select
                      value={partyId}
                      onChange={(e) => handleSelectParty(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-900"
                    >
                      <option value="">-- Choose Party --</option>
                      {parties.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.legalName || p.tradeName} ({p.gstin || 'URP'})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Party Email Details with Quick Edit */}
                  {partyId && (
                    <div className="p-2 rounded-lg bg-white border border-slate-200">
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Mail className="w-3.5 h-3.5 text-red-600 shrink-0" />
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
                            className="text-[10px] text-blue-600 hover:text-blue-800 font-semibold underline shrink-0 cursor-pointer"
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
                            className="flex-1 text-[11px] rounded border border-slate-300 px-2 py-0.5 outline-none focus:border-red-500"
                          />
                          <button
                            type="button"
                            onClick={handleSavePartyEmail}
                            disabled={savingPartyEmail || !tempPartyEmail.trim()}
                            className="px-2 py-0.5 text-[10px] font-bold bg-red-600 text-white rounded hover:bg-red-700 disabled:opacity-50"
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
                  <div className="relative">
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                      Customer Name
                    </label>
                    <input
                      type="text"
                      value={billToName}
                      onChange={(e) => {
                        setBillToName(e.target.value);
                        setShowPartySuggestions(true);
                      }}
                      onFocus={() => setShowPartySuggestions(true)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-900"
                      placeholder="Customer Legal Name (Search or Enter New)"
                    />
                    {showPartySuggestions && billToName.trim().length > 0 && (
                      <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-lg shadow-xl z-30 max-h-48 overflow-y-auto">
                        {parties
                          .filter((p) =>
                            p.legalName.toLowerCase().includes(billToName.toLowerCase()) ||
                            (p.tradeName && p.tradeName.toLowerCase().includes(billToName.toLowerCase())) ||
                            (p.gstin && p.gstin.toLowerCase().includes(billToName.toLowerCase()))
                          )
                          .slice(0, 5)
                          .map((p) => (
                            <div
                              key={p.id}
                              onClick={() => {
                                handleSelectParty(p.id);
                                setShowPartySuggestions(false);
                              }}
                              className="px-3 py-2 hover:bg-slate-100 cursor-pointer border-b border-slate-100 last:border-0"
                            >
                              <div className="font-bold text-xs text-slate-900">{p.legalName}</div>
                              <div className="text-[10px] text-slate-500 font-mono">
                                GSTIN: {p.gstin} | {p.city || p.state}
                              </div>
                            </div>
                          ))}
                        {parties.filter((p) =>
                          p.legalName.toLowerCase().includes(billToName.toLowerCase())
                        ).length === 0 && (
                            <div className="px-3 py-2 text-[10px] text-blue-700 bg-blue-50/70">
                              Party "{billToName}" will be auto-saved to Central Party Master upon bill creation.
                            </div>
                          )}
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                      Complete Billing Address
                    </label>
                    <input
                      type="text"
                      value={billToAddress}
                      onChange={(e) => setBillToAddress(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-800"
                      placeholder="Address, City, State, Pincode"
                    />
                  </div>
                  <div className="grid grid-cols-12 gap-2">
                    <div className="col-span-12 sm:col-span-5 min-w-0">
                      <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                        GSTIN
                      </label>
                      <input
                        type="text"
                        value={billToGstin}
                        onChange={(e) => setBillToGstin(e.target.value.toUpperCase())}
                        className="w-full min-w-0 px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-900"
                        placeholder="GSTIN"
                      />
                    </div>
                    <div className="col-span-8 sm:col-span-5 min-w-0">
                      <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                        State
                      </label>
                      <input
                        type="text"
                        value={billToState}
                        onChange={(e) => setBillToState(e.target.value)}
                        className="w-full min-w-0 px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-800"
                        placeholder="State"
                      />
                    </div>
                    <div className="col-span-4 sm:col-span-2 min-w-0">
                      <label className="block text-[10px] font-semibold text-slate-600 mb-1 truncate">
                        State Code
                      </label>
                      <input
                        type="text"
                        value={billToStateCode}
                        onChange={(e) => setBillToStateCode(e.target.value)}
                        className="w-full min-w-0 px-2 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono font-semibold text-center text-slate-900"
                        placeholder="27"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Details (Job, Shipping Bills & Exporter) */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3 flex flex-col justify-between min-w-0">
                <h3 className="font-bold text-slate-900 uppercase text-[11px] flex items-center gap-1.5 pb-1 border-b border-slate-200">
                  <FileText className="w-3.5 h-3.5 text-blue-600" />
                  <span>Details (Job, S/B, Exporter &amp; CHA)</span>
                </h3>

                {/* Subsection A: Job Details */}
                <div className="space-y-2 bg-white p-2.5 rounded-lg border border-slate-200">
                  <span className="text-[10px] font-bold text-slate-700 uppercase tracking-wider block">
                    1. Job Reference
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="min-w-0">
                      <label className="block text-[9.5px] font-semibold text-slate-600 mb-0.5">
                        Job Number
                      </label>
                      <input
                        type="text"
                        value={jobNo}
                        onChange={(e) => setJobNo(e.target.value)}
                        className="w-full min-w-0 px-2 py-1.5 bg-slate-50 border border-slate-300 rounded font-mono font-bold text-slate-900 text-xs focus:ring-1 focus:ring-blue-500 focus:bg-white"
                        placeholder="Enter Job Number"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="block text-[9.5px] font-semibold text-slate-600 mb-0.5">
                        Job Date
                      </label>
                      <input
                        type="date"
                        value={jobDate}
                        onChange={(e) => setJobDate(e.target.value)}
                        className="w-full min-w-0 px-2 py-1.5 bg-slate-50 border border-slate-300 rounded text-slate-800 text-xs font-medium focus:ring-1 focus:ring-blue-500 focus:bg-white"
                      />
                    </div>
                  </div>
                </div>

                {/* Subsection B: Shipping Bill Summary (Editable rows in Section 2 Table below) */}
                <div className="space-y-1.5 bg-white p-2.5 rounded-lg border border-slate-200">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold text-slate-700 uppercase tracking-wider truncate">
                      2. Shipping Bill Summary ({shippingBills.filter((s) => s.sbNumber.trim()).length} entered)
                    </span>
                    <button
                      type="button"
                      onClick={handleAddShippingBill}
                      disabled={shippingBills.length >= MAX_SHIPPING_BILLS}
                      className="px-2 py-0.5 border rounded text-[10px] font-bold flex items-center gap-1 bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add Shipping Bill</span>
                    </button>
                  </div>
                  {shippingBills.filter((s) => s.sbNumber.trim()).length === 0 ? (
                    <p className="text-[10.5px] text-slate-500">
                      Enter complete Shipping Bill No., dates, weights, cargo descriptions &amp; amounts in Section 2 below.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {shippingBills
                        .filter((s) => s.sbNumber.trim())
                        .map((sb, i) => (
                          <span key={sb.id} className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-100 border border-slate-200 rounded text-[10px] font-mono text-slate-800">
                            <span className="font-bold text-slate-500">{i + 1}.</span>
                            <span className="font-bold">{sb.sbNumber}</span>
                            {sb.sbDate && <span className="text-slate-500">({sb.sbDate})</span>}
                          </span>
                        ))}
                    </div>
                  )}
                </div>

                {/* Subsection C: Exporter and CHA Details */}
                <div className="space-y-2 bg-white p-2.5 rounded-lg border border-slate-200">
                  <span className="text-[10px] font-bold text-slate-700 uppercase tracking-wider block">
                    3. Exporter & CHA Reference
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[9.5px] font-semibold text-slate-600 mb-0.5">
                        Exporter Name
                      </label>
                      <select
                        value={exporterId}
                        onChange={(e) => {
                          setExporterId(e.target.value);
                          const found = exporters.find((x) => x.id === e.target.value);
                          if (found) setExporterName(found.name);
                        }}
                        className="w-full px-2 py-1 bg-slate-50 border border-slate-300 rounded text-slate-900 text-xs font-medium mb-1"
                      >
                        <option value="">-- Choose from Exporter Master --</option>
                        {exporters.map((exp) => (
                          <option key={exp.id} value={exp.id}>
                            {exp.name} {exp.code ? `(${exp.code})` : ''}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={exporterName}
                        onChange={(e) => setExporterName(e.target.value)}
                        placeholder="Exporter Legal Name"
                        className="w-full px-2 py-1 bg-white border border-slate-300 rounded text-slate-900 text-xs font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-[9.5px] font-semibold text-slate-600 mb-0.5">
                        CHA Name (Custom House Agent)
                      </label>
                      <input
                        type="text"
                        list="cha-suggestions"
                        value={chaName}
                        onChange={(e) => setChaName(e.target.value)}
                        placeholder="Custom House Agent"
                        className="w-full px-2 py-1 bg-white border border-slate-300 rounded text-slate-900 text-xs font-semibold focus:ring-1 focus:ring-blue-500"
                      />
                      <datalist id="cha-suggestions">
                        {chaSuggestions.map((name) => (
                          <option key={name} value={name} />
                        ))}
                      </datalist>
                      <span className="text-[9px] text-slate-400 mt-1 block">
                        Select suggestion or type custom CHA name
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 2. Shipment Reference */}
          <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 uppercase text-[11px] flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-red-600" />
                <span>Shipment Reference</span>
              </h3>
              {jobs.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-slate-500">Link from Job:</span>
                  <select
                    value={selectedJobId}
                    onChange={(e) => handleSelectJob(e.target.value)}
                    className="px-2 py-0.5 bg-white border border-slate-300 rounded text-[11px]"
                  >
                    <option value="">-- Manual Reference --</option>
                    {jobs.map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.jobNumber} {j.shipmentRef ? `(${j.shipmentRef})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
              <div>
                <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                  Bill Type
                </label>
                <BillTypeSelect
                  value={headerBillType}
                  onChange={setHeaderBillType}
                  testId="ht-bill-type-select"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                  Line
                </label>
                <input
                  type="text"
                  list="line-suggestions"
                  value={vesselVoyage}
                  onChange={(e) => setVesselVoyage(e.target.value)}
                  data-testid="ht-line-input"
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-900"
                  placeholder="e.g. MSC / Maersk"
                />
                <datalist id="line-suggestions">
                  {lineSuggestions.map((ln) => (
                    <option key={ln} value={ln} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                  MBL / HBL Number
                </label>
                <input
                  type="text"
                  value={mblHbl}
                  onChange={(e) => setMblHbl(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-900"
                  placeholder="MEDU67201948"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                  Port of Loading
                </label>
                <input
                  type="text"
                  list="pol-suggestions"
                  value={portOfLoading}
                  onChange={(e) => setPortOfLoading(e.target.value)}
                  data-testid="ht-pol-input"
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-900"
                  placeholder="Nhava Sheva (INNSA)"
                />
                <datalist id="pol-suggestions">
                  {polSuggestions.map((p) => (
                    <option key={p} value={p} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                  Port of Discharge
                </label>
                <input
                  type="text"
                  list="pod-suggestions"
                  value={portOfDischarge}
                  onChange={(e) => setPortOfDischarge(e.target.value)}
                  data-testid="ht-pod-input"
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-900"
                  placeholder="Rotterdam (NLRTM)"
                />
                <datalist id="pod-suggestions">
                  {podSuggestions.map((p) => (
                    <option key={p} value={p} />
                  ))}
                </datalist>
              </div>
            </div>
          </div>

          {/* 3. Section 1: Container Details (14-Column Structure Matching Final Invoice) */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
              <div>
                <h3 className="font-bold text-slate-900 uppercase text-xs flex items-center gap-1.5">
                  <Box className="w-4 h-4 text-red-600" />
                  <span>1. Container Details ({containers.length} Rows)</span>
                </h3>
                <p className="text-[10px] text-slate-500">
                  Matches Table 1 on the H&amp;T Invoice: Sr. No., Container No, Size, Type, Cargo Type, PKGS, Gross Weight, In/Stuffing/Movement/Gate Out Dates, PO/Ref/Booking No, Empty &amp; Loaded Days.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSyncDaysToCharges}
                  className="flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 bg-teal-50 border border-teal-300 text-teal-800 rounded-lg hover:bg-teal-100 transition-colors"
                  title="Update charge row quantities with calculated days"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Sync Days to Charges</span>
                </button>
                <button
                  type="button"
                  onClick={handleAddContainer}
                  className="flex items-center gap-1 text-[11px] font-bold px-3 py-1 bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Container</span>
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {containers.length === 0 ? (
                <div className="p-4 bg-slate-50 border border-dashed border-slate-300 rounded-xl text-center text-xs text-slate-500 flex flex-col sm:flex-row items-center justify-center gap-3">
                  <span>No containers attached to this invoice yet.</span>
                  <button
                    type="button"
                    onClick={handleAddContainer}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white font-bold text-[11px] hover:bg-slate-800 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Container</span>
                  </button>
                </div>
              ) : (
                containers.map((c, idx) => {
                  const { emptyDays, loadedDays } = getContainerDays(c);
                  return (
                    <div key={c.id} className="p-3.5 bg-slate-50/70 border border-slate-200 rounded-xl space-y-2.5 shadow-2xs">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-2">
                        <div className="flex items-center gap-2">
                          <span className="w-5 h-5 rounded-full bg-[#0F294A] text-white font-bold text-[11px] flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <span className="font-bold text-slate-900 text-xs">
                            Container Row #{idx + 1}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-mono text-teal-700 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded font-semibold">
                            Empty Days: {emptyDays} | Loaded Days: {loadedDays}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveContainer(c.id)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold text-red-600 bg-red-50 hover:bg-red-100 rounded border border-red-200 transition-colors cursor-pointer"
                            title="Remove Container"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Remove Container</span>
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-2.5 text-[10.5px]">
                        <div className="min-w-0 lg:col-span-2">
                          <label className="block text-[9.5px] font-bold text-slate-700 mb-0.5">
                            Container No
                          </label>
                          <input
                            type="text"
                            value={c.containerNumber}
                            onChange={(e) => handleUpdateContainer(c.id, 'containerNumber', e.target.value.toUpperCase())}
                            className="w-full min-w-0 font-mono font-bold text-slate-950 px-2 py-1.5 bg-white border border-slate-300 rounded text-xs"
                            placeholder="e.g. MSCU4810294"
                          />
                        </div>

                        <div className="min-w-0">
                          <label className="block text-[9.5px] font-bold text-slate-700 mb-0.5">
                            Size
                          </label>
                          {(() => {
                            const isStdSize = CONTAINER_SIZES.includes(c.size as any);
                            return (
                              <div className="space-y-1">
                                <select
                                  value={isStdSize ? c.size : 'CUSTOM'}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    if (val === 'CUSTOM') {
                                      handleUpdateContainer(c.id, 'size', isStdSize ? '' : c.size);
                                    } else {
                                      handleUpdateContainer(c.id, 'size', val);
                                    }
                                  }}
                                  data-testid={`container-size-select-${idx}`}
                                  className="w-full min-w-0 px-2 py-1.5 border border-slate-300 rounded text-xs bg-white font-bold text-slate-900"
                                >
                                  {CONTAINER_SIZES.map((sz) => (
                                    <option key={sz} value={sz}>{sz}</option>
                                  ))}
                                  <option value="CUSTOM">Custom</option>
                                </select>
                                {!isStdSize && (
                                  <input
                                    type="text"
                                    value={c.size}
                                    onChange={(e) => handleUpdateContainer(c.id, 'size', e.target.value)}
                                    data-testid={`container-size-custom-${idx}`}
                                    placeholder="Custom size"
                                    className="w-full min-w-0 px-2 py-1 border border-slate-300 rounded text-xs bg-white font-semibold text-slate-900"
                                  />
                                )}
                              </div>
                            );
                          })()}
                        </div>

                        <div className="min-w-0">
                          <label className="block text-[9.5px] font-bold text-slate-700 mb-0.5">
                            Type
                          </label>
                          <select
                            value={c.type}
                            onChange={(e) => handleUpdateContainer(c.id, 'type', e.target.value)}
                            className="w-full min-w-0 px-2 py-1.5 border border-slate-300 rounded text-xs bg-white font-bold text-slate-900"
                          >
                            {!CONTAINER_TYPES.includes(c.type as any) && c.type && (
                              <option value={c.type}>{c.type}</option>
                            )}
                            {CONTAINER_TYPES.map((tp) => (
                              <option key={tp} value={tp}>{tp}</option>
                            ))}
                          </select>
                        </div>

                        <div className="min-w-0">
                          <label className="block text-[9.5px] font-bold text-slate-700 mb-0.5">
                            Cargo Type
                          </label>
                          <input
                            type="text"
                            list="ht-cargo-type-suggestions"
                            value={c.cargoType}
                            onChange={(e) => handleUpdateContainer(c.id, 'cargoType', e.target.value)}
                            className="w-full min-w-0 px-2 py-1.5 bg-white border border-slate-300 rounded text-xs text-slate-900"
                            placeholder="e.g. General / HAZ"
                          />
                        </div>

                        <div className="min-w-0">
                          <label className="block text-[9.5px] font-bold text-slate-700 mb-0.5">
                            PKGS
                          </label>
                          <input
                            type="text"
                            value={c.packages}
                            onChange={(e) => handleUpdateContainer(c.id, 'packages', e.target.value)}
                            className="w-full min-w-0 px-2 py-1.5 bg-white border border-slate-300 rounded text-xs font-mono text-slate-900"
                            placeholder="e.g. 450 Pkgs"
                          />
                        </div>

                        <div className="min-w-0">
                          <label className="block text-[9.5px] font-bold text-slate-700 mb-0.5">
                            Gross Weight
                          </label>
                          <input
                            type="text"
                            value={c.grossWeight}
                            onChange={(e) => handleUpdateContainer(c.id, 'grossWeight', e.target.value)}
                            className="w-full min-w-0 px-2 py-1.5 bg-white border border-slate-300 rounded text-xs font-mono text-slate-900"
                            placeholder="e.g. 18.50 MT"
                          />
                        </div>

                        <div className="min-w-0">
                          <label className="block text-[9.5px] font-bold text-slate-700 mb-0.5">
                            In Date
                          </label>
                          <input
                            type="date"
                            value={c.emptyGateInDate}
                            onChange={(e) => handleUpdateContainer(c.id, 'emptyGateInDate', e.target.value)}
                            className="w-full min-w-0 px-2 py-1.5 bg-white border border-slate-300 rounded text-xs"
                          />
                        </div>

                        <div className="min-w-0">
                          <label className="block text-[9.5px] font-bold text-slate-700 mb-0.5">
                            Stuffing Date
                          </label>
                          <input
                            type="date"
                            value={c.stuffingDate}
                            onChange={(e) => handleUpdateContainer(c.id, 'stuffingDate', e.target.value)}
                            className="w-full min-w-0 px-2 py-1.5 bg-white border border-slate-300 rounded text-xs"
                          />
                        </div>

                        <div className="min-w-0">
                          <label className="block text-[9.5px] font-bold text-slate-700 mb-0.5">
                            Movement Date
                          </label>
                          <input
                            type="date"
                            value={c.movementDate}
                            onChange={(e) => handleUpdateContainer(c.id, 'movementDate', e.target.value)}
                            className="w-full min-w-0 px-2 py-1.5 bg-white border border-slate-300 rounded text-xs"
                          />
                        </div>

                        <div className="min-w-0">
                          <label className="block text-[9.5px] font-bold text-slate-700 mb-0.5">
                            Gate Out Date
                          </label>
                          <input
                            type="date"
                            value={c.lddOutDate}
                            onChange={(e) => handleUpdateContainer(c.id, 'lddOutDate', e.target.value)}
                            className="w-full min-w-0 px-2 py-1.5 bg-white border border-slate-300 rounded text-xs"
                          />
                        </div>

                        <div className="min-w-0 sm:col-span-2">
                          <label className="block text-[9.5px] font-bold text-slate-700 mb-0.5">
                            PO/Ref/Booking No
                          </label>
                          <input
                            type="text"
                            value={c.bookingRef}
                            onChange={(e) => handleUpdateContainer(c.id, 'bookingRef', e.target.value)}
                            className="w-full min-w-0 px-2 py-1.5 bg-white border border-slate-300 rounded text-xs font-mono text-slate-900"
                            placeholder="Booking / PO / Ref No."
                          />
                        </div>

                        <div className="min-w-0">
                          <label className="block text-[9.5px] font-bold text-slate-700 mb-0.5">
                            Empty Days
                          </label>
                          <input
                            type="number"
                            min="0"
                            value={c.emptyGroundDays}
                            onChange={(e) => handleUpdateContainer(c.id, 'emptyGroundDays', e.target.value)}
                            placeholder={emptyDays > 0 ? String(emptyDays) : '0'}
                            className="w-full min-w-0 px-2 py-1.5 bg-white border border-slate-300 rounded font-bold font-mono text-xs text-slate-900"
                          />
                        </div>

                        <div className="min-w-0">
                          <label className="block text-[9.5px] font-bold text-slate-700 mb-0.5">
                            Loaded Days
                          </label>
                          <input
                            type="number"
                            min="0"
                            value={c.loadedGroundDays}
                            onChange={(e) => handleUpdateContainer(c.id, 'loadedGroundDays', e.target.value)}
                            placeholder={loadedDays > 0 ? String(loadedDays) : '0'}
                            className="w-full min-w-0 px-2 py-1.5 bg-white border border-slate-300 rounded font-bold font-mono text-xs text-slate-900"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              <datalist id="ht-cargo-type-suggestions">
                <option value="General" />
                <option value="HAZ" />
                <option value="Reefer" />
                <option value="ODC / OOG" />
                <option value="Agro / Perishable" />
                <option value="Engineering Goods" />
              </datalist>
            </div>
          </div>

          {/* 3B. Section 2: Shipping Bill Details (12-Column Structure Matching Final Invoice) */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
              <div>
                <h3 className="font-bold text-slate-900 uppercase text-xs flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-red-600" />
                  <span>2. Shipping Bill Details ({shippingBills.length} Rows)</span>
                </h3>
                <p className="text-[10px] text-slate-500">
                  Matches Table 2 on the H&amp;T Invoice: Sr. No., SB No., SB Date, PKGS, Carting Weight, Area, Carting Date, Stuffing Date, Cargo Descriptions, Storage Days, Vehicle No &amp; Amount.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddShippingBill}
                disabled={shippingBills.length >= MAX_SHIPPING_BILLS}
                className="flex items-center gap-1 text-[11px] font-bold px-3 py-1 bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Shipping Bill</span>
              </button>
            </div>

            {sbLimitMsg && (
              <p className="text-[10px] font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
                {sbLimitMsg}
              </p>
            )}

            <datalist id="ht-sb-suggestions">
              {sbSuggestions.map((s) => (
                <option key={s.sbNumber} value={s.sbNumber}>
                  {s.sbDate ? `${s.sbNumber} (${s.sbDate})` : s.sbNumber}{s.exporterName ? ` — ${s.exporterName}` : ''}
                </option>
              ))}
            </datalist>

            <div className="space-y-3">
              {shippingBills.length === 0 ? (
                <div className="p-4 bg-slate-50 border border-dashed border-slate-300 rounded-xl text-center text-xs text-slate-500 flex flex-col sm:flex-row items-center justify-center gap-3">
                  <span>No shipping bills added yet.</span>
                  <button
                    type="button"
                    onClick={handleAddShippingBill}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white font-bold text-[11px] hover:bg-slate-800 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Shipping Bill</span>
                  </button>
                </div>
              ) : (
                shippingBills.map((sb, idx) => (
                  <div key={sb.id} className="p-3.5 bg-slate-50/70 border border-slate-200 rounded-xl space-y-2.5 shadow-2xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-2">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-[#0F294A] text-white font-bold text-[11px] flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <span className="font-bold text-slate-900 text-xs">
                          Shipping Bill Row #{idx + 1}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveShippingBill(sb.id)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold text-red-600 bg-red-50 hover:bg-red-100 rounded border border-red-200 transition-colors cursor-pointer"
                        title="Remove Shipping Bill"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Remove Shipping Bill</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-2.5 text-[10.5px]">
                      <div className="min-w-0">
                        <label className="block text-[9.5px] font-bold text-slate-700 mb-0.5">
                          SB No.
                        </label>
                        <input
                          type="text"
                          list="ht-sb-suggestions"
                          value={sb.sbNumber}
                          onChange={(e) => {
                            const val = e.target.value.toUpperCase();
                            handleUpdateShippingBill(sb.id, 'sbNumber', val);
                            const match = sbSuggestions.find((s) => s.sbNumber.toUpperCase() === val.trim());
                            if (match?.sbDate && !sb.sbDate) {
                              handleUpdateShippingBill(sb.id, 'sbDate', match.sbDate);
                            }
                          }}
                          className="w-full min-w-0 font-mono font-bold text-slate-950 px-2 py-1.5 bg-white border border-slate-300 rounded text-xs"
                          placeholder="e.g. 9821045"
                        />
                      </div>

                      <div className="min-w-0">
                        <label className="block text-[9.5px] font-bold text-slate-700 mb-0.5">
                          SB Date
                        </label>
                        <input
                          type="date"
                          value={sb.sbDate}
                          onChange={(e) => handleUpdateShippingBill(sb.id, 'sbDate', e.target.value)}
                          className="w-full min-w-0 px-2 py-1.5 bg-white border border-slate-300 rounded text-xs"
                        />
                      </div>

                      <div className="min-w-0">
                        <label className="block text-[9.5px] font-bold text-slate-700 mb-0.5">
                          PKGS
                        </label>
                        <input
                          type="text"
                          value={sb.packages}
                          onChange={(e) => handleUpdateShippingBill(sb.id, 'packages', e.target.value)}
                          className="w-full min-w-0 px-2 py-1.5 bg-white border border-slate-300 rounded text-xs font-mono"
                          placeholder="e.g. 300"
                        />
                      </div>

                      <div className="min-w-0">
                        <label className="block text-[9.5px] font-bold text-slate-700 mb-0.5">
                          Carting Weight
                        </label>
                        <input
                          type="text"
                          value={sb.cartingWeight}
                          onChange={(e) => handleUpdateShippingBill(sb.id, 'cartingWeight', e.target.value)}
                          className="w-full min-w-0 px-2 py-1.5 bg-white border border-slate-300 rounded text-xs font-mono"
                          placeholder="e.g. 12.40 MT"
                        />
                      </div>

                      <div className="min-w-0">
                        <label className="block text-[9.5px] font-bold text-slate-700 mb-0.5">
                          Area
                        </label>
                        <input
                          type="text"
                          value={sb.area}
                          onChange={(e) => handleUpdateShippingBill(sb.id, 'area', e.target.value)}
                          className="w-full min-w-0 px-2 py-1.5 bg-white border border-slate-300 rounded text-xs"
                          placeholder="e.g. 420 Sq.ft"
                        />
                      </div>

                      <div className="min-w-0">
                        <label className="block text-[9.5px] font-bold text-slate-700 mb-0.5">
                          Carting Date
                        </label>
                        <input
                          type="date"
                          value={sb.cartingDate}
                          onChange={(e) => handleUpdateShippingBill(sb.id, 'cartingDate', e.target.value)}
                          className="w-full min-w-0 px-2 py-1.5 bg-white border border-slate-300 rounded text-xs"
                        />
                      </div>

                      <div className="min-w-0">
                        <label className="block text-[9.5px] font-bold text-slate-700 mb-0.5">
                          Stuffing Date
                        </label>
                        <input
                          type="date"
                          value={sb.stuffingDate}
                          onChange={(e) => handleUpdateShippingBill(sb.id, 'stuffingDate', e.target.value)}
                          className="w-full min-w-0 px-2 py-1.5 bg-white border border-slate-300 rounded text-xs"
                        />
                      </div>

                      <div className="min-w-0 sm:col-span-2">
                        <label className="block text-[9.5px] font-bold text-slate-700 mb-0.5">
                          Cargo Descriptions
                        </label>
                        <input
                          type="text"
                          value={sb.cargoDescription}
                          onChange={(e) => handleUpdateShippingBill(sb.id, 'cargoDescription', e.target.value)}
                          className="w-full min-w-0 px-2 py-1.5 bg-white border border-slate-300 rounded text-xs text-slate-900"
                          placeholder="Cargo commodity / description"
                        />
                      </div>

                      <div className="min-w-0">
                        <label className="block text-[9.5px] font-bold text-slate-700 mb-0.5">
                          Storage Days
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={sb.storageDays}
                          onChange={(e) => handleUpdateShippingBill(sb.id, 'storageDays', e.target.value)}
                          className="w-full min-w-0 px-2 py-1.5 bg-white border border-slate-300 rounded font-bold font-mono text-xs"
                          placeholder="0"
                        />
                      </div>

                      <div className="min-w-0">
                        <label className="block text-[9.5px] font-bold text-slate-700 mb-0.5">
                          Vehicle No
                        </label>
                        <input
                          type="text"
                          value={sb.vehicleNumber}
                          onChange={(e) => handleUpdateShippingBill(sb.id, 'vehicleNumber', e.target.value.toUpperCase())}
                          className="w-full min-w-0 font-mono px-2 py-1.5 bg-white border border-slate-300 rounded text-xs"
                          placeholder="MH 46 XX 1234"
                        />
                      </div>

                      <div className="min-w-0">
                        <label className="block text-[9.5px] font-bold text-slate-700 mb-0.5">
                          Amount
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={sb.amount}
                          onChange={(e) => handleUpdateShippingBill(sb.id, 'amount', e.target.value)}
                          className="w-full min-w-0 font-mono font-bold text-right px-2 py-1.5 bg-white border border-slate-300 rounded text-xs"
                          placeholder="0.00"
                        />
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* 4. Section 3: Itemised Financial Charges */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
              <div>
                <h3 className="font-bold text-slate-900 uppercase text-xs flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-red-600" />
                  <span>3. Financial Charges Table</span>
                </h3>
                <p className="text-[10px] text-slate-500">
                  Synchronized with Tariff Master &amp; Party-Specific Rates. Edit descriptions, rates, quantities, or append tariff rows.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSyncRatesFromMaster}
                  className="flex items-center gap-1 text-[11px] font-bold px-3 py-1 bg-blue-50 text-[#0F294A] border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors cursor-pointer"
                  title="Refresh rates and SAC codes from Charges & Rates Master"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Sync Master Rates</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleAddCharge()}
                  className="flex items-center gap-1 text-[11px] font-bold px-3 py-1 bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Custom Row</span>
                </button>
              </div>
            </div>

            {/* 11 Default H&T Service Descriptions (ALL UPPERCASE, SAC 999799) */}
            <div className="p-2.5 bg-blue-50/40 rounded-xl border border-blue-200/80 space-y-1.5">
              <div className="flex items-center justify-between text-[10px] font-bold text-[#0F294A] uppercase tracking-tight">
                <span>Standard H&amp;T Service Descriptions (UPPERCASE &bull; SAC {HT_DEFAULT_SAC_CODE}):</span>
                <span className="text-blue-700 font-normal lowercase">Click to select / append</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {DEFAULT_HT_SERVICE_DESCRIPTIONS.map((serviceLabel, idx) => (
                  <button
                    key={serviceLabel}
                    type="button"
                    onClick={() => handleSelectStandardHtService(serviceLabel)}
                    className="px-2 py-1 rounded-md border text-[10px] font-bold transition-colors shadow-2xs bg-white border-slate-300 text-[#0F294A] hover:bg-blue-50 hover:border-blue-400 flex items-center gap-1 uppercase cursor-pointer"
                  >
                    <span className="font-mono text-[9px] text-slate-400">{idx + 1}.</span>
                    <span>{serviceLabel}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Selectable Master Tariff Charges */}
            {masterCharges && masterCharges.length > 0 && (
              <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-bold text-slate-500 uppercase tracking-tight">
                  <span>Available Tariff Master Charges:</span>
                  <span className="text-blue-700 font-normal lowercase">Click to append to invoice</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {masterCharges.map((cm, idx) => {
                    const effectiveSac = isStandardHtServiceDescription(cm.name) ? HT_DEFAULT_SAC_CODE : (cm.hsnSacCode || '');
                    return (
                      <button
                        key={cm.id || idx}
                        type="button"
                        onClick={() => handleAddCharge({
                          chargeMasterId: cm.id,
                          code: cm.code,
                          description: htSubtype === 'Proforma' ? cm.name : String(cm.name || '').toUpperCase(),
                          hsnSacCode: effectiveSac,
                          unit: cm.unit || 'PER_CONTAINER',
                          rate: cm.defaultRate || 0,
                          gstRate: cm.gstRate || 18,
                        })}
                        className="px-2 py-1 rounded-md border text-[10px] font-medium transition-colors shadow-2xs bg-blue-50/60 border-blue-200 text-blue-900 hover:bg-blue-100 flex items-center gap-1"
                        title={`${cm.name} (Rate: ₹${cm.defaultRate || 0}${effectiveSac ? `, SAC: ${effectiveSac}` : ''}, Unit: ${cm.unit || 'PER_CONTAINER'})`}
                      >
                        <span className="font-mono text-[9px] opacity-70">#{idx + 1}</span>
                        <span>+ {(htSubtype === 'Proforma' ? cm.name : String(cm.name || '').toUpperCase()).split(' (')[0]}</span>
                        <span className="text-[9px] font-bold text-blue-700 bg-white/80 px-1 py-0.2 rounded border border-blue-200">
                          ₹{(cm.defaultRate || 0).toLocaleString('en-IN')}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Charges Table */}
            <div className="border border-slate-300 rounded-xl overflow-x-auto shadow-xs">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="bg-slate-800 text-white font-bold text-[10px] uppercase">
                    <th className="p-2 w-14 text-center border-r border-slate-700">Sr. &amp; Order</th>
                    <th className="p-2 border-r border-slate-700">Description of Service Charges / Operations</th>
                    <th className="p-2 w-24 text-center border-r border-slate-700">SAC Code</th>
                    <th className="p-2 w-24 text-right border-r border-slate-700">Rate (INR)</th>
                    <th className="p-2 w-16 text-center border-r border-slate-700">Qty</th>
                    <th className="p-2 w-20 text-right border-r border-slate-700">Discount</th>
                    <th className="p-2 w-28 text-right border-r border-slate-700 pr-3">Taxable Value</th>
                    <th className="p-2 w-10 text-center"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {charges.map((ch, idx) => (
                    <tr key={ch.id} className="hover:bg-slate-50/50">
                      {/* Sr & Reorder buttons */}
                      <td className="p-2 text-center font-bold text-slate-500 border-r border-slate-200">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleMoveChargeUp(idx)}
                            disabled={idx === 0}
                            className="text-slate-400 hover:text-blue-600 disabled:opacity-20 text-[10px] p-0.5"
                            title="Move Up"
                          >
                            ▲
                          </button>
                          <span className="font-mono">{idx + 1}</span>
                          <button
                            type="button"
                            onClick={() => handleMoveChargeDown(idx)}
                            disabled={idx === charges.length - 1}
                            className="text-slate-400 hover:text-blue-600 disabled:opacity-20 text-[10px] p-0.5"
                            title="Move Down"
                          >
                            ▼
                          </button>
                        </div>
                      </td>
                      <td className="p-2 border-r border-slate-200">
                        <input
                          type="text"
                          list={`charges-datalist-${ch.id}`}
                          value={ch.description}
                          onChange={(e) => {
                            const rawVal = e.target.value;
                            const val = htSubtype === 'Proforma' ? rawVal : rawVal.toUpperCase();
                            const valKey = normalizeHtServiceKey(val);
                            const matched = masterCharges.find(
                              (m) =>
                                (m.name && normalizeHtServiceKey(m.name) === valKey) ||
                                (m.code && m.code.toLowerCase() === val.toLowerCase())
                            );
                            const isStdOption = isStandardHtServiceDescription(val);
                            if (matched || isStdOption) {
                              setCharges((prev) =>
                                prev.map((item) => {
                                  if (item.id !== ch.id) return item;
                                  const unit = matched?.unit || item.unit || 'PER_CONTAINER';
                                  const activeC = containers.filter((c) => c.containerNumber && c.containerNumber.trim().length > 0).length;
                                  const isPerContainer = Boolean(matched) && (unit === 'PER_CONTAINER' || /per_container|per container/i.test(unit));
                                  const qty = isPerContainer && activeC > 0 ? activeC : (item.quantity || 1);
                                  const rate = matched ? Number(matched.defaultRate || 0) : item.rate;
                                  const amt = qty * rate;
                                  const canonicalDesc = isStdOption
                                    ? (DEFAULT_HT_SERVICE_DESCRIPTIONS.find((o) => normalizeHtServiceKey(o) === valKey) || val.toUpperCase())
                                    : (htSubtype === 'Proforma' ? (matched?.name || rawVal) : (matched?.name || val).toUpperCase());
                                  return {
                                    ...item,
                                    chargeMasterId: matched?.id || item.chargeMasterId || null,
                                    code: matched?.code || item.code,
                                    description: canonicalDesc,
                                    hsnSacCode: isStdOption ? HT_DEFAULT_SAC_CODE : (matched?.hsnSacCode || item.hsnSacCode || ''),
                                    unit,
                                    rate,
                                    quantity: qty,
                                    amount: Math.max(0, Math.round((amt - (item.discount || 0)) * 100) / 100),
                                    gstRate: matched?.gstRate ?? item.gstRate ?? 18,
                                  };
                                })
                              );
                            } else {
                              handleUpdateCharge(ch.id, 'description', val);
                            }
                          }}
                          className={`w-full px-2 py-1 border border-slate-200 rounded font-semibold text-slate-900 text-xs ${htSubtype === 'Proforma' ? '' : 'uppercase'}`}
                          placeholder="Select or type H&T Service Description (UPPERCASE)"
                        />
                        <datalist id={`charges-datalist-${ch.id}`}>
                          {DEFAULT_HT_SERVICE_DESCRIPTIONS.map((serviceLabel) => (
                            <option key={`std-${serviceLabel}`} value={serviceLabel} />
                          ))}
                          {masterCharges
                            .filter((cm) => !isStandardHtServiceDescription(cm.name))
                            .map((cm) => (
                              <option key={cm.id} value={htSubtype === 'Proforma' ? cm.name : String(cm.name || '').toUpperCase()}>
                                Rate: ₹{cm.defaultRate || 0}{cm.hsnSacCode ? ` | SAC: ${cm.hsnSacCode}` : ''} | Code: {cm.code}
                              </option>
                            ))}
                        </datalist>
                      </td>
                      <td className="p-2 border-r border-slate-200">
                        <input
                          type="text"
                          value={ch.hsnSacCode}
                          onChange={(e) => handleUpdateCharge(ch.id, 'hsnSacCode', e.target.value)}
                          className="w-full px-2 py-1 border border-slate-200 rounded font-mono text-center text-xs"
                          placeholder="SAC Code"
                        />
                      </td>
                      <td className="p-2 border-r border-slate-200">
                        <input
                          type="number"
                          value={ch.rate}
                          onChange={(e) => handleUpdateCharge(ch.id, 'rate', parseFloat(e.target.value) || 0)}
                          className="w-full px-2 py-1 border border-slate-200 rounded font-mono text-right text-xs"
                          step="100"
                        />
                      </td>
                      <td className="p-2 border-r border-slate-200">
                        <input
                          type="number"
                          value={ch.quantity}
                          onChange={(e) => handleUpdateCharge(ch.id, 'quantity', parseFloat(e.target.value) || 0)}
                          className="w-full px-2 py-1 border border-slate-200 rounded font-bold text-center text-xs"
                          step="1"
                        />
                      </td>
                      <td className="p-2 border-r border-slate-200">
                        <input
                          type="number"
                          value={ch.discount || 0}
                          onChange={(e) => handleUpdateCharge(ch.id, 'discount', parseFloat(e.target.value) || 0)}
                          className="w-full px-2 py-1 border border-slate-200 rounded font-mono text-right text-xs"
                          step="50"
                        />
                      </td>
                      <td className="p-2 border-r border-slate-200 text-right font-mono font-bold text-slate-950 pr-3">
                        ₹ {formatCurrency(ch.amount)}
                      </td>
                      <td className="p-2 text-center">
                        <button
                          type="button"
                          onClick={() => handleRemoveCharge(ch.id)}
                          className="p-1 text-slate-400 hover:text-red-600 transition-colors"
                          title="Remove Charge"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Financial Summary & GST Configuration */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start pt-2">
              {/* GST Type Controls */}
              <div className="md:col-span-7 bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900 uppercase text-[10.5px]">
                    GST Treatment:
                  </span>
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-1.5 cursor-pointer text-[11px] font-semibold text-slate-700">
                      <input
                        type="radio"
                        name="taxType"
                        checked={!isInterState}
                        onChange={() => setIsInterState(false)}
                        className="text-red-600 focus:ring-red-500"
                      />
                      <span>Intra-State (CGST + SGST)</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer text-[11px] font-semibold text-slate-700">
                      <input
                        type="radio"
                        name="taxType"
                        checked={isInterState}
                        onChange={() => setIsInterState(true)}
                        className="text-red-600 focus:ring-red-500"
                      />
                      <span>Inter-State (IGST)</span>
                    </label>
                  </div>
                </div>

                {!isInterState ? (
                  <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                    <div className="flex items-center gap-2">
                      <span className="text-slate-600">CGST Rate:</span>
                      <input
                        type="number"
                        value={cgstRate}
                        onChange={(e) => setCgstRate(parseFloat(e.target.value) || 0)}
                        className="w-16 px-2 py-0.5 border border-slate-300 rounded font-mono text-center"
                      />
                      <span className="text-slate-500">%</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-slate-600">SGST Rate:</span>
                      <input
                        type="number"
                        value={sgstRate}
                        onChange={(e) => setSgstRate(parseFloat(e.target.value) || 0)}
                        className="w-16 px-2 py-0.5 border border-slate-300 rounded font-mono text-center"
                      />
                      <span className="text-slate-500">%</span>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 pt-1 text-[11px]">
                    <span className="text-slate-600">IGST Rate:</span>
                    <input
                      type="number"
                      value={igstRate}
                      onChange={(e) => setIgstRate(parseFloat(e.target.value) || 0)}
                      className="w-16 px-2 py-0.5 border border-slate-300 rounded font-mono text-center"
                    />
                    <span className="text-slate-500">%</span>
                  </div>
                )}
                <div className="text-[10px] text-slate-500 pt-1">
                  Amount in words: <span className="font-semibold text-slate-800">{amountInWords}</span>
                </div>
                <div className="pt-2 border-t border-slate-200/80">
                  <label className="block text-[10px] font-bold text-slate-700 uppercase mb-1">
                    Remarks (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    data-testid="invoice-remarks-input"
                    placeholder="Optional invoice remarks (line breaks preserved)"
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 resize-y"
                  />
                </div>
              </div>

              {/* Totals Box */}
              <div className="md:col-span-5 bg-white border border-slate-300 rounded-xl divide-y divide-slate-200 shadow-xs overflow-hidden">
                <div className="flex justify-between p-2.5">
                  <span className="font-bold text-slate-700">Subtotal Taxable Amount</span>
                  <span className="font-bold font-mono text-slate-900">₹ {formatCurrency(subtotalTaxable)}</span>
                </div>
                {!isInterState ? (
                  <>
                    <div className="flex justify-between p-2 text-slate-600">
                      <span>CGST @ {cgstRate}%</span>
                      <span className="font-mono">₹ {formatCurrency(cgstAmount)}</span>
                    </div>
                    <div className="flex justify-between p-2 text-slate-600">
                      <span>SGST @ {sgstRate}%</span>
                      <span className="font-mono">₹ {formatCurrency(sgstAmount)}</span>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-between p-2 text-slate-600">
                    <span>IGST @ {igstRate}%</span>
                    <span className="font-mono">₹ {formatCurrency(igstAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between p-3 bg-slate-900 text-white font-black text-sm">
                  <span>TOTAL INVOICE VALUE</span>
                  <span className="font-mono text-red-400">₹ {formatCurrency(grandTotal)}</span>
                </div>
              </div>
            </div>
          </div>

          {/* 5. Terms & Conditions and Bank Details */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
            <div>
              <label className="block text-[11px] font-bold text-slate-900 uppercase mb-1">
                Terms & Conditions
              </label>
              <textarea
                rows={3}
                value={terms}
                onChange={(e) => setTerms(e.target.value)}
                className="w-full p-2 bg-white border border-slate-300 rounded-lg text-slate-800 text-[10.5px] leading-relaxed"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-900 uppercase mb-1">
                Bank Remittance Details (From Settings)
              </label>
              <div className="bg-white p-2.5 border border-slate-300 rounded-lg text-[10px] space-y-0.5 text-slate-700">
                <p><span className="font-bold text-slate-900">Bank:</span> {settings?.bankName || 'ICICI Bank'}</p>
                <p><span className="font-bold text-slate-900">Account Name:</span> {settings?.bankAccountName || 'MSK LOGISTIC SOLUTION'}</p>
                <p><span className="font-bold text-slate-900">A/C Number:</span> <span className="font-mono font-bold">{settings?.bankAccountNo || '574005000006'}</span></p>
                <p><span className="font-bold text-slate-900">IFSC Code:</span> <span className="font-mono">{settings?.bankIfsc || 'ICIC0005740'}</span> | <span className="font-bold text-slate-900">Branch:</span> {settings?.bankBranch || 'Dronagiri Node'}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="border-t border-slate-200 px-6 py-4 bg-slate-50 shrink-0 space-y-2.5">
          {error && (
            <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-red-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
              <span className="truncate sm:whitespace-normal">{error}</span>
            </div>
          )}
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200 rounded-xl transition-colors"
            >
              Cancel
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSaveInvoice('DRAFT')}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl transition-colors shadow-2xs disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {saving ? 'Saving...' : 'Save as Draft'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSaveInvoice('FINALIZED')}
                className="flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-red-600 hover:bg-red-500 rounded-xl transition-colors shadow-md shadow-red-900/20 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {saving ? (
                  <span>Generating Invoice...</span>
                ) : (
                  <>
                    <CheckCircle className="w-4 h-4" />
                    <span>Generate & Preview H & T Bill</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

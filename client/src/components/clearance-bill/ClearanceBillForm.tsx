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
  Package,
  RefreshCw,
  Hash,
} from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { CorrectInvoiceNumberModal } from '../invoice/CorrectInvoiceNumberModal';
import { useInvoiceSubmissionGuard } from '../../hooks/useInvoiceSubmissionGuard';
import { Party, Exporter, Job, Container, CONTAINER_SIZES, CONTAINER_TYPES, Invoice } from '../../types/index';
import { formatCurrency, numberToIndianWords } from '../../utils/currency';
import { STANDARD_INVOICE_TERMS_TEXT, resolveStandardInvoiceTermsLines } from '../../constants/company';

export type ClearanceTaxType = 'T' | 'P' | 'E' | 'R' | 'N';

export interface ClearanceChargeRow {
  id: string;
  chargeMasterId?: string | null;
  description: string;
  hsnSacCode: string;
  currency: string;
  rate: number;
  quantity: number;
  exchangeRate: number;
  taxType: ClearanceTaxType;
  cgstRate: number;
  sgstRate: number;
  igstRate: number;
}

interface ClearanceBillFormProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (savedInvoice: Invoice) => void;
  initialParty?: Partial<Party> | null;
  initialInvoice?: any;
}

const SB_TYPES = ['Green - Drawback', 'Duty Free', 'EPCG', 'DEEC / Advance', 'NFEI / Free', 'Import BOE'];
const CONSIGNMENT_TYPES = ['FCL', 'LCL', 'AIR', 'BULK'];
const TERMS_OPTIONS = ['FOB', 'CIF', 'C&F', 'EXW', 'DDP', 'DAP'];

const createBlankClearanceCharge = (sr = 1): ClearanceChargeRow => ({
  id: `clr-${Date.now()}-${sr}-${Math.random().toString(36).slice(2, 5)}`,
  chargeMasterId: null,
  description: '',
  hsnSacCode: '996712',
  currency: 'INR',
  rate: 0,
  quantity: 1,
  exchangeRate: 1.0,
  taxType: 'T',
  cgstRate: 9,
  sgstRate: 9,
  igstRate: 18,
});

export const ClearanceBillForm: React.FC<ClearanceBillFormProps> = ({
  isOpen,
  onClose,
  onSuccess,
  initialParty,
  initialInvoice,
}) => {
  const [parties, setParties] = useState<Party[]>([]);
  const [exporters, setExporters] = useState<Exporter[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [masterContainers, setMasterContainers] = useState<Container[]>([]);
  const [masterCharges, setMasterCharges] = useState<any[]>([]);
  const [settings, setSettings] = useState<any>(null);
  const [sbSuggestions, setSbSuggestions] = useState<Array<{ sbNumber: string; sbDate: string; exporterName?: string }>>([]);
  const [chaSuggestions, setChaSuggestions] = useState<string[]>([]);
  const [loadingMasters, setLoadingMasters] = useState(false);

  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [autoNumber, setAutoNumber] = useState('');
  const [isCustomNumber, setIsCustomNumber] = useState(false);
  const [correctNoModalOpen, setCorrectNoModalOpen] = useState(false);
  const [invoiceDate, setInvoiceDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [dueDate, setDueDate] = useState(() => new Date(Date.now() + 15 * 86400000).toISOString().split('T')[0]);

  // Customer / Bill-To
  const [partyId, setPartyId] = useState('');
  const [billToName, setBillToName] = useState('');
  const [billToGstin, setBillToGstin] = useState('');
  const [billToAddress, setBillToAddress] = useState('');
  const [billToState, setBillToState] = useState('Maharashtra');
  const [billToStateCode, setBillToStateCode] = useState('27');
  const [isInterState, setIsInterState] = useState(false);

  // Connected Job / Exporter & Clearance Details
  const [selectedJobId, setSelectedJobId] = useState('');
  const [jobNumber, setJobNumber] = useState('');
  const [jobDate, setJobDate] = useState('');
  const [selectedExporterId, setSelectedExporterId] = useState('');
  const [chaName, setChaName] = useState('');

  // 1. Shipment / Shipping Bill Information
  const [sbNumber, setSbNumber] = useState('');
  const [sbDate, setSbDate] = useState('');
  const [sbType, setSbType] = useState('Green - Drawback');
  const [mblNo, setMblNo] = useState('');
  const [mblDate, setMblDate] = useState('');
  const [hblNo, setHblNo] = useState('');
  const [hblDate, setHblDate] = useState('');
  const [consignmentType, setConsignmentType] = useState('FCL');
  const [packages, setPackages] = useState('');
  const [grossWeight, setGrossWeight] = useState('');
  const [netWeight, setNetWeight] = useState('');
  const [chargeableWeight, setChargeableWeight] = useState('');
  const [customHouse, setCustomHouse] = useState('Nhava Sheva');
  const [vessel, setVessel] = useState('');
  const [voyage, setVoyage] = useState('');
  const [destination, setDestination] = useState('');

  // 2. Invoice & Customer Reference Information
  const [customerRef, setCustomerRef] = useState('');
  const [termsOfInvoice, setTermsOfInvoice] = useState('FOB');
  const [invoiceValue, setInvoiceValue] = useState('');
  const [invoiceValueCurrency, setInvoiceValueCurrency] = useState('USD');
  const [fobValue, setFobValue] = useState('');
  const [fobCurrency, setFobCurrency] = useState('INR');
  const [exporterName, setExporterName] = useState('');
  const [consigneeName, setConsigneeName] = useState('');
  const [sbHeading, setSbHeading] = useState('');
  const [noOfContainers, setNoOfContainers] = useState('');

  // 3. Container Details
  const [containersText, setContainersText] = useState('');
  const [containers, setContainers] = useState<Array<{ id: string; containerNumber: string; size: string; type: string }>>([]);

  // 4. Charges Table (14 columns)
  const [charges, setCharges] = useState<ClearanceChargeRow[]>([createBlankClearanceCharge(1)]);

  // 5. Financial Summary & Footer
  const [advanceReceived, setAdvanceReceived] = useState<number>(0);
  const [paymentDetails, setPaymentDetails] = useState('');
  const [remarks, setRemarks] = useState('');
  const [terms, setTerms] = useState(STANDARD_INVOICE_TERMS_TEXT);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { submittingRef, createdInvoiceIdRef, getSubmissionKey, markSaved } = useInvoiceSubmissionGuard(isOpen);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const loadMasters = async () => {
      setLoadingMasters(true);
      try {
        const [pRes, eRes, jRes, cRes, contRes, sRes, sugRes] = await Promise.all([
          api.getParties(),
          api.getExporters(),
          api.getJobs(),
          api.getCharges(true),
          api.getContainers().catch(() => []),
          api.getSettings().catch(() => null),
          api.getInvoiceSuggestions().catch(() => null),
        ]);
        if (!active) return;
        setParties(pRes || []);
        setExporters(eRes || []);
        setJobs(jRes || []);
        setMasterCharges(cRes || []);
        setMasterContainers(contRes || []);
        setSettings(sRes);
        if (sugRes) {
          setSbSuggestions(sugRes.shippingBills || []);
          setChaSuggestions(sugRes.chaNames || []);
        }

        if (initialInvoice) {
          const meta = initialInvoice.clearanceMeta || {};
          const rawNotes = String(initialInvoice.notes || '');
          if (initialInvoice.partyId) setPartyId(initialInvoice.partyId);
          setBillToName(initialInvoice.billToName || '');
          setBillToGstin(initialInvoice.billToGstin || '');
          setBillToAddress(initialInvoice.billToAddress || '');
          setBillToState(initialInvoice.billToState || 'Maharashtra');
          setBillToStateCode(initialInvoice.billToStateCode || '27');
          setIsInterState(Boolean(initialInvoice.isInterState));
          if (initialInvoice.invoiceNumber) setInvoiceNumber(initialInvoice.invoiceNumber);
          if (initialInvoice.invoiceDate) setInvoiceDate(new Date(initialInvoice.invoiceDate).toISOString().split('T')[0]);
          if (initialInvoice.dueDate) setDueDate(new Date(initialInvoice.dueDate).toISOString().split('T')[0]);
          if (initialInvoice.jobId) setSelectedJobId(initialInvoice.jobId);
          setJobNumber(
            meta.jobNumber ||
              initialInvoice.jobNumber ||
              rawNotes.match(/\[JOB_NO:(.+?)\]/)?.[1]?.trim() ||
              initialInvoice.job?.jobNumber ||
              ''
          );
          const rawJobDt =
            meta.jobDate ||
            initialInvoice.jobDate ||
            rawNotes.match(/\[JOB_DATE:(.+?)\]/)?.[1]?.trim() ||
            initialInvoice.job?.createdAt ||
            '';
          if (rawJobDt) {
            const parsedJd = new Date(rawJobDt);
            setJobDate(!isNaN(parsedJd.getTime()) ? parsedJd.toISOString().split('T')[0] : String(rawJobDt));
          }
          setChaName(meta.chaName || initialInvoice.chaName || rawNotes.match(/\[CHA:(.+?)\]/)?.[1]?.trim() || '');
          if (initialInvoice.exporterId) setSelectedExporterId(initialInvoice.exporterId);

          const rawSb = String(meta.sbNumber || initialInvoice.sbNumbers || '');
          if (rawSb.includes('/')) {
            const [sbPart, sbDtPart] = rawSb.split('/').map((s: string) => s.trim());
            setSbNumber(sbPart || '');
            setSbDate(meta.sbDate || sbDtPart || '');
          } else {
            setSbNumber(rawSb);
            setSbDate(meta.sbDate || '');
          }
          setSbType(meta.sbType || 'Green - Drawback');
          setMblNo(meta.mblNo || '');
          setMblDate(meta.mblDate || '');
          setHblNo(meta.hblNo || '');
          setHblDate(meta.hblDate || '');
          setConsignmentType(meta.consignmentType || 'FCL');
          setPackages(meta.packages || '');
          setGrossWeight(meta.grossWeight || '');
          setNetWeight(meta.netWeight || '');
          setChargeableWeight(meta.chargeableWeight || '');
          setCustomHouse(meta.customHouse || 'Nhava Sheva');
          setVessel(meta.vessel || '');
          setVoyage(meta.voyage || '');
          setDestination(meta.destination || initialInvoice.portOfDischarge || '');

          setCustomerRef(meta.customerRef || '');
          setTermsOfInvoice(meta.termsOfInvoice || 'FOB');
          setInvoiceValue(meta.invoiceValue || '');
          setInvoiceValueCurrency(meta.invoiceValueCurrency || 'USD');
          setFobValue(meta.fobValue || '');
          setFobCurrency(meta.fobCurrency || 'INR');
          setExporterName(meta.exporterName || initialInvoice.exporterName || initialInvoice.exporter?.name || '');
          setConsigneeName(meta.consigneeName || initialInvoice.consigneeName || '');
          setSbHeading(meta.sbHeading || '');
          setNoOfContainers(meta.noOfContainers || '');
          setContainersText(meta.containersText || '');
          setAdvanceReceived(Number(meta.advanceReceived || initialInvoice.paidAmount || 0));
          setPaymentDetails(meta.paymentDetails || '');
          setRemarks(initialInvoice.remarks ?? meta.remarks ?? '');
          if (initialInvoice.terms !== undefined) {
            setTerms(resolveStandardInvoiceTermsLines(initialInvoice.terms).join('\n'));
          }

          if (Array.isArray(initialInvoice.containers) && initialInvoice.containers.length > 0) {
            setContainers(
              initialInvoice.containers.map((c: any, idx: number) => ({
                id: c.id || `c-${idx + 1}`,
                containerNumber: c.containerNumber || '',
                size: c.size || '40 FT',
                type: c.type || 'DRY',
              }))
            );
          }

          if (Array.isArray(initialInvoice.items) && initialInvoice.items.length > 0) {
            const lineDetails = Array.isArray(meta.lineDetails) ? meta.lineDetails : [];
            setCharges(
              initialInvoice.items.map((it: any, idx: number) => {
                const ld = lineDetails[idx] || {};
                return {
                  id: it.id || `clr-${idx + 1}`,
                  chargeMasterId: it.chargeMasterId || null,
                  description: it.description || '',
                  hsnSacCode: it.hsnSacCode || '996712',
                  currency: ld.currency || 'INR',
                  rate: Number(it.rate || 0),
                  quantity: Number(it.quantity ?? 1),
                  exchangeRate: Number(ld.exchangeRate ?? 1) || 1,
                  taxType: (ld.taxType || 'T') as ClearanceTaxType,
                  cgstRate: Number(it.cgstRate ?? 9),
                  sgstRate: Number(it.sgstRate ?? 9),
                  igstRate: Number(it.igstRate ?? 18),
                };
              })
            );
          }
        } else if (initialParty?.id) {
          handleSelectParty(initialParty.id, pRes || []);
        }
      } catch (e) {
        console.error('Failed loading masters for Clearance Bill:', e);
      } finally {
        if (active) setLoadingMasters(false);
      }
    };
    loadMasters();
    return () => {
      active = false;
    };
  }, [isOpen, initialInvoice, initialParty]);

  useEffect(() => {
    if (!isOpen || initialInvoice) return;
    let active = true;
    api.getNextInvoiceNumber('CLEARANCE_BILL', invoiceDate)
      .then((res) => {
        if (!active) return;
        setAutoNumber(res.nextInvoiceNumber);
        setInvoiceNumber((prev) => (!prev || !isCustomNumber ? res.nextInvoiceNumber : prev));
      })
      .catch(() => {
        if (!active) return;
        const d = invoiceDate ? new Date(invoiceDate) : new Date();
        const safe = isNaN(d.getTime()) ? new Date() : d;
        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        const period = `${months[safe.getMonth()] || 'Jan'}${String(safe.getFullYear()).slice(-2)}`;
        const fallback = `MSK/CLR0001/${period}`;
        setAutoNumber(fallback);
        setInvoiceNumber((prev) => (!prev || !isCustomNumber ? fallback : prev));
      });
    return () => {
      active = false;
    };
  }, [isOpen, initialInvoice, invoiceDate, isCustomNumber]);

  const handleSelectParty = (id: string, list: Party[] = parties) => {
    setPartyId(id);
    const found = list.find((p) => p.id === id);
    if (!found) return;
    setBillToName(found.legalName || found.tradeName || '');
    setBillToGstin(found.gstin || '');
    setBillToAddress(found.billingAddress || found.registeredAddress || '');
    setBillToState(found.state || 'Maharashtra');
    setBillToStateCode(found.stateCode || '27');
    const compCode = settings?.stateCode || '27';
    setIsInterState(Boolean(found.stateCode && found.stateCode.trim() !== compCode.trim()));
  };

  const handleSelectJob = (jobId: string) => {
    setSelectedJobId(jobId);
    const j = jobs.find((item) => item.id === jobId);
    if (!j) return;
    setJobNumber(j.jobNumber || '');
    if (j.createdAt) {
      const jd = new Date(j.createdAt);
      if (!isNaN(jd.getTime())) setJobDate(jd.toISOString().split('T')[0]);
    }
    if (j.partyId) handleSelectParty(j.partyId);
    if (j.exporterId) setSelectedExporterId(j.exporterId);
    if (j.exporter?.name) setExporterName(j.exporter.name);
    if (j.sbNumber) {
      const parts = String(j.sbNumber).split('/').map((s) => s.trim());
      setSbNumber(parts[0] || j.sbNumber);
      if (parts[1]) setSbDate(parts[1]);
    }
    if ((j as any).chaName) setChaName((j as any).chaName);
    if (j.port) setCustomHouse(j.port);
    if (j.destination) setDestination(j.destination);
    if (j.bookingDetails) setVessel(j.bookingDetails);
    if (j.shipmentRef) setCustomerRef(j.shipmentRef);

    if (Array.isArray(j.containers) && j.containers.length > 0) {
      const mapped = j.containers.map((c, idx) => ({
        id: `c-job-${idx + 1}`,
        containerNumber: c.containerNumber,
        size: c.size || '40 FT',
        type: c.type || 'DRY',
      }));
      setContainers(mapped);
      setNoOfContainers(String(mapped.length));
      setContainersText(mapped.map((m) => `${m.containerNumber} (${m.size})`).join(', '));
    }
  };

  const handleSelectExporter = (id: string) => {
    setSelectedExporterId(id);
    const found = exporters.find((e) => e.id === id);
    if (found) {
      setExporterName(found.name);
      if (!consigneeName) setConsigneeName(found.name);
    }
  };

  const handleAddMasterContainer = (containerId: string) => {
    const found = masterContainers.find((c) => c.id === containerId);
    if (!found) return;
    setContainers((prev) => {
      if (prev.some((x) => x.containerNumber === found.containerNumber)) return prev;
      const next = [
        ...prev,
        {
          id: `mc-${found.id}`,
          containerNumber: found.containerNumber,
          size: found.size || '40 FT',
          type: found.type || 'DRY',
        },
      ];
      setNoOfContainers(String(next.length));
      setContainersText(next.map((m) => `${m.containerNumber} (${m.size})`).join(', '));
      return next;
    });
    if (found.partyId && !partyId) handleSelectParty(found.partyId);
    if (found.jobId && !selectedJobId) handleSelectJob(found.jobId);
    if (found.exporterId && !selectedExporterId) handleSelectExporter(found.exporterId);
  };

  const handleAddMasterCharge = (chargeMasterId: string) => {
    const matched = masterCharges.find((m) => m.id === chargeMasterId);
    if (!matched) return;
    const gRate = Number(matched.gstRate ?? 18);
    setCharges((prev) => {
      const hasOnlyEmpty = prev.length === 1 && !prev[0].description.trim() && Number(prev[0].rate) === 0;
      const newRow: ClearanceChargeRow = {
        id: `clr-m-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        chargeMasterId: matched.id,
        description: matched.name || '',
        hsnSacCode: matched.hsnSacCode || '996712',
        currency: 'INR',
        rate: Number(matched.defaultRate || 0),
        quantity: 1,
        exchangeRate: 1.0,
        taxType: 'T',
        cgstRate: gRate / 2,
        sgstRate: gRate / 2,
        igstRate: gRate,
      };
      return hasOnlyEmpty ? [newRow] : [...prev, newRow];
    });
  };

  // Real-time financial calculation matching CalculationService.calculateClearanceTaxes
  const summary = useMemo(() => {
    let nonGstTotal = 0;
    let taxableTotal = 0;
    let cgstTotal = 0;
    let sgstTotal = 0;
    let igstTotal = 0;
    let rcmTaxTotal = 0;

    const lineDetails = charges.map((row) => {
      const amountCur = Math.round((Number(row.rate) || 0) * (Number(row.quantity) || 0) * 100) / 100;
      const exRate = Number(row.exchangeRate || 1) || 1;
      const amountInr = Math.round(amountCur * exRate * 100) / 100;

      if (row.taxType === 'P' || row.taxType === 'E' || row.taxType === 'N') {
        nonGstTotal += amountInr;
        return {
          ...row,
          amountCur,
          amountInr,
          nonGstValue: amountInr,
          taxableValue: 0,
          cgstAmt: 0,
          sgstAmt: 0,
          igstAmt: 0,
          totalInr: amountInr,
        };
      }

      const cRate = isInterState ? 0 : (Number(row.cgstRate) || 0);
      const sRate = isInterState ? 0 : (Number(row.sgstRate) || 0);
      const iRate = isInterState ? (Number(row.igstRate) || 0) : 0;

      const cAmt = Math.round(amountInr * (cRate / 100) * 100) / 100;
      const sAmt = Math.round(amountInr * (sRate / 100) * 100) / 100;
      const iAmt = Math.round(amountInr * (iRate / 100) * 100) / 100;
      const taxSum = Math.round((cAmt + sAmt + iAmt) * 100) / 100;

      taxableTotal += amountInr;
      if (row.taxType === 'R') {
        rcmTaxTotal += taxSum;
      } else {
        cgstTotal += cAmt;
        sgstTotal += sAmt;
        igstTotal += iAmt;
      }

      return {
        ...row,
        amountCur,
        amountInr,
        nonGstValue: 0,
        taxableValue: amountInr,
        cgstAmt: cAmt,
        sgstAmt: sAmt,
        igstAmt: iAmt,
        totalInr: row.taxType === 'R' ? amountInr : Math.round((amountInr + taxSum) * 100) / 100,
      };
    });

    nonGstTotal = Math.round(nonGstTotal * 100) / 100;
    taxableTotal = Math.round(taxableTotal * 100) / 100;
    const subtotalBeforeTax = Math.round((nonGstTotal + taxableTotal) * 100) / 100;
    cgstTotal = Math.round(cgstTotal * 100) / 100;
    sgstTotal = Math.round(sgstTotal * 100) / 100;
    igstTotal = Math.round(igstTotal * 100) / 100;
    const totalGst = Math.round((cgstTotal + sgstTotal + igstTotal) * 100) / 100;
    const rawInvoiceTotal = Math.round((subtotalBeforeTax + totalGst) * 100) / 100;
    const adv = Math.max(0, Math.round((Number(advanceReceived) || 0) * 100) / 100);
    const rawPayable = rawInvoiceTotal - adv;
    const roundedPayable = Math.round(rawPayable);
    const roundOff = Math.round((roundedPayable - rawPayable) * 100) / 100;
    const netPayable = Math.round((rawPayable + roundOff) * 100) / 100;
    const totalInvoiceValue = Math.round((rawInvoiceTotal + roundOff) * 100) / 100;

    return {
      lineDetails,
      nonGstTotal,
      taxableTotal,
      subtotalBeforeTax,
      cgstTotal,
      sgstTotal,
      igstTotal,
      totalGst,
      totalInvoiceValue,
      advanceReceived: adv,
      roundOff,
      netPayable,
      rcmTaxTotal: Math.round(rcmTaxTotal * 100) / 100,
      words: numberToIndianWords(Math.max(0, netPayable)),
    };
  }, [charges, isInterState, advanceReceived]);

  const handleUpdateCharge = (id: string, field: keyof ClearanceChargeRow, val: any) => {
    setCharges((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        const next = { ...row, [field]: val };
        if (field === 'description') {
          const matched = masterCharges.find(
            (m) => m.name?.trim().toLowerCase() === String(val || '').trim().toLowerCase()
          );
          if (matched) {
            next.chargeMasterId = matched.id;
            next.hsnSacCode = matched.hsnSacCode || next.hsnSacCode;
            if (!next.rate && matched.defaultRate) next.rate = Number(matched.defaultRate);
            const gRate = Number(matched.gstRate ?? 18);
            next.cgstRate = gRate / 2;
            next.sgstRate = gRate / 2;
            next.igstRate = gRate;
          }
        }
        return next;
      })
    );
  };

  const handleSave = async (targetStatus: 'DRAFT' | 'FINALIZED') => {
    if (submittingRef.current) return;
    setError(null);

    if (!partyId && !billToName.trim()) {
      setError('Please select a Customer / Party or enter Bill-To Party details.');
      return;
    }

    const activeCharges = charges.filter((c) => c.description.trim().length > 0 || Number(c.rate) > 0);
    if (activeCharges.length === 0) {
      setError('Please enter at least one clearance charge line item.');
      return;
    }

    const effectiveContainersText =
      containersText.trim() || containers.map((c) => c.containerNumber).filter(Boolean).join(', ');

    const clearanceMeta = {
      jobNumber: jobNumber.trim(),
      jobDate,
      chaName: chaName.trim(),
      sbNumber: sbNumber.trim(),
      sbDate,
      sbType,
      mblNo: mblNo.trim(),
      mblDate,
      hblNo: hblNo.trim(),
      hblDate,
      consignmentType,
      packages: packages.trim(),
      grossWeight: grossWeight.trim(),
      netWeight: netWeight.trim(),
      chargeableWeight: chargeableWeight.trim(),
      customHouse: customHouse.trim(),
      vessel: vessel.trim(),
      voyage: voyage.trim(),
      destination: destination.trim(),
      customerRef: customerRef.trim(),
      termsOfInvoice,
      invoiceValue: invoiceValue.trim(),
      invoiceValueCurrency,
      fobValue: fobValue.trim(),
      fobCurrency,
      exporterName: exporterName.trim(),
      consigneeName: consigneeName.trim(),
      sbHeading: sbHeading.trim(),
      noOfContainers: noOfContainers.trim() || (containers.length ? String(containers.length) : ''),
      containersText: effectiveContainersText,
      advanceReceived: Number(advanceReceived || 0),
      paymentDetails: paymentDetails.trim(),
      remarks: remarks.trim(),
    };

    const metaTags = [
      jobNumber.trim() ? `[JOB_NO:${jobNumber.trim()}]` : '',
      jobDate ? `[JOB_DATE:${jobDate}]` : '',
      chaName.trim() ? `[CHA:${chaName.trim()}]` : '',
      exporterName.trim() ? `[EXPORTER_NAME:${exporterName.trim()}]` : '',
    ].filter(Boolean).join('\n');
    const combinedNotes = [remarks.trim(), metaTags].filter(Boolean).join('\n');

    const payload: any = {
      customInvoiceNumber: !initialInvoice && isCustomNumber && invoiceNumber.trim() ? invoiceNumber.trim() : undefined,
      billType: 'CLEARANCE_BILL',
      remarks,
      status: targetStatus,
      partyId: partyId || undefined,
      billToName: billToName.trim() || undefined,
      billToGstin: billToGstin.trim().toUpperCase() || undefined,
      billToAddress: billToAddress.trim() || undefined,
      billToState: billToState.trim() || undefined,
      billToStateCode: billToStateCode.trim() || undefined,
      jobId: selectedJobId || undefined,
      jobNumber: jobNumber.trim() || undefined,
      jobDate: jobDate || undefined,
      chaName: chaName.trim() || undefined,
      exporterId: selectedExporterId || undefined,
      exporterName: exporterName.trim() || undefined,
      consigneeName: consigneeName.trim() || undefined,
      sbNumbers: sbNumber ? (sbDate ? `${sbNumber} / ${sbDate}` : sbNumber) : undefined,
      vesselVoyage: [vessel, voyage].filter(Boolean).join(' / ') || undefined,
      mblHbl: [mblNo, hblNo].filter(Boolean).join(' / ') || undefined,
      portOfLoading: customHouse || undefined,
      portOfDischarge: destination || undefined,
      invoiceDate: new Date(invoiceDate).toISOString(),
      dueDate: new Date(dueDate).toISOString(),
      currency: 'INR',
      forceInterState: isInterState,
      advanceReceived: Number(advanceReceived || 0),
      clearanceMeta,
      terms,
      notes: combinedNotes,
      containers: containers.filter((c) => c.containerNumber.trim().length > 0),
      items: activeCharges.map((ch, idx) => ({
        srNo: idx + 1,
        chargeMasterId: ch.chargeMasterId || null,
        description: ch.description.trim(),
        hsnSacCode: ch.hsnSacCode.trim() || '996712',
        currency: ch.currency,
        rate: Number(ch.rate),
        quantity: Number(ch.quantity),
        exchangeRate: Number(ch.exchangeRate || 1),
        taxType: ch.taxType,
        cgstRate: ch.cgstRate,
        sgstRate: ch.sgstRate,
        igstRate: ch.igstRate,
      })),
    };

    const submissionKey = getSubmissionKey();
    submittingRef.current = true;
    setSaving(true);
    try {
      const targetId = initialInvoice?.id || createdInvoiceIdRef.current;
      const saved = targetId
        ? await api.updateInvoice(targetId, payload)
        : await api.createInvoice({ ...payload, idempotencyKey: submissionKey });
      markSaved(saved.id);
      onSuccess(saved);
    } catch (err: any) {
      setError(err?.message || 'Failed to save Clearance Bill.');
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div
        className="relative bg-white rounded-2xl shadow-2xl w-full max-w-[1240px] border border-slate-200 overflow-hidden my-3 flex flex-col max-h-[94vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 bg-gradient-to-r from-[#0F294A] via-[#133866] to-[#DC2626] text-white shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
              <FileText className="w-5 h-5 text-white" />
            </div>
            <div>
              <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-white/15 border border-white/25">
                CLEARANCE BILL WORKFLOW
              </span>
              <h2 className="text-lg font-black tracking-tight mt-0.5">
                {initialInvoice ? `Edit Clearance Bill (${initialInvoice.invoiceNumber})` : 'Create Clearance Bill'}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-white/80 hover:text-white p-2 rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-6 overflow-y-auto space-y-5 text-xs text-slate-800 flex-1">
          {loadingMasters && (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading master data...
            </div>
          )}

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 flex items-center gap-2 font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <datalist id="clearance-charges-list">
            {masterCharges.map((cm) => (
              <option key={cm.id} value={cm.name}>
                SAC {cm.hsnSacCode} | ₹{cm.defaultRate}
              </option>
            ))}
          </datalist>

          {/* Quick Master Auto-Populate Bar */}
          <div className="bg-[#EEF3F8]/70 border border-slate-300 rounded-xl p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[10.5px] font-bold text-[#0F294A] mb-1">
                <Building2 className="w-3.5 h-3.5 inline mr-1" />
                Customer / Party Master *
              </label>
              <select
                aria-label="Clearance Party Master"
                value={partyId}
                onChange={(e) => handleSelectParty(e.target.value)}
                className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-semibold text-slate-900"
              >
                <option value="">-- Select Party --</option>
                {parties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.legalName} ({p.gstin})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10.5px] font-bold text-[#0F294A] mb-1">
                <Ship className="w-3.5 h-3.5 inline mr-1" />
                Link Job &amp; Shipment
              </label>
              <select
                aria-label="Clearance Job Master"
                value={selectedJobId}
                onChange={(e) => handleSelectJob(e.target.value)}
                className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-semibold text-slate-900"
              >
                <option value="">-- Optional: Select Job --</option>
                {jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.jobNumber} — {j.party?.legalName || ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10.5px] font-bold text-[#0F294A] mb-1">
                <Package className="w-3.5 h-3.5 inline mr-1" />
                Link Exporter Master
              </label>
              <select
                aria-label="Clearance Exporter Master"
                value={selectedExporterId}
                onChange={(e) => handleSelectExporter(e.target.value)}
                className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-semibold text-slate-900"
              >
                <option value="">-- Optional: Select Exporter --</option>
                {exporters.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10.5px] font-bold text-[#0F294A] mb-1">
                <Plus className="w-3.5 h-3.5 inline mr-1" />
                Add Container from Master
              </label>
              <select
                aria-label="Clearance Container Master"
                value=""
                onChange={(e) => {
                  if (e.target.value) {
                    handleAddMasterContainer(e.target.value);
                    e.target.value = '';
                  }
                }}
                className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-semibold text-slate-900"
              >
                <option value="">-- Select Container --</option>
                {masterContainers.map((mc) => (
                  <option key={mc.id} value={mc.id}>
                    {mc.containerNumber} ({mc.size} {mc.type})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 1. BILL TO (LEFT) & 2. DETAILS (RIGHT) — Mirroring Two-Column Printable PDF */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* 1. BILL TO (RECIPIENT CUSTOMER) */}
            <div className="border-2 border-[#0F294A] rounded-xl overflow-hidden bg-white">
              <div className="bg-[#0F294A] text-white px-3.5 py-2 font-black text-[11px] uppercase tracking-wider">
                1. Bill To (Recipient Customer)
              </div>
              <div className="p-3.5 space-y-2.5">
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-1">Customer Legal Name *</label>
                  <input
                    type="text"
                    value={billToName}
                    onChange={(e) => setBillToName(e.target.value)}
                    className="w-full h-8 px-2.5 border border-slate-300 rounded-lg font-semibold"
                    placeholder="Customer Legal Name"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-1">Complete Billing Address</label>
                  <textarea
                    rows={2}
                    value={billToAddress}
                    onChange={(e) => setBillToAddress(e.target.value)}
                    className="w-full p-2 border border-slate-300 rounded-lg"
                    placeholder="Customer registered / billing address"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 mb-1">GSTIN</label>
                    <input
                      type="text"
                      value={billToGstin}
                      onChange={(e) => setBillToGstin(e.target.value.toUpperCase())}
                      className="w-full h-8 px-2.5 border border-slate-300 rounded-lg font-mono"
                      placeholder="27..."
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 mb-1">Supply Tax Type</label>
                    <select
                      value={isInterState ? 'INTER' : 'INTRA'}
                      onChange={(e) => setIsInterState(e.target.value === 'INTER')}
                      className="w-full h-8 px-2 border border-slate-300 rounded-lg font-bold bg-white"
                    >
                      <option value="INTRA">Intra-State (CGST + SGST)</option>
                      <option value="INTER">Inter-State (IGST)</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="col-span-2">
                    <label className="block text-[10px] font-bold text-slate-600 mb-1">State</label>
                    <input
                      type="text"
                      value={billToState}
                      onChange={(e) => setBillToState(e.target.value)}
                      className="w-full h-8 px-2 border border-slate-300 rounded-lg"
                      placeholder="Maharashtra"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 mb-1">State Code</label>
                    <input
                      type="text"
                      value={billToStateCode}
                      onChange={(e) => setBillToStateCode(e.target.value)}
                      className="w-full h-8 px-2 border border-slate-300 rounded-lg font-mono text-center"
                      placeholder="27"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* 2. DETAILS (Matching H&T Two-Column Right Box + Clearance References) */}
            <div className="border-2 border-[#0F294A] rounded-xl overflow-hidden bg-[#EEF3F8]/35">
              <div className="bg-[#0F294A] text-white px-3.5 py-2 font-black text-[11px] uppercase tracking-wider">
                2. Details
              </div>
              <div className="p-3.5 grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div>
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <label className="block text-[10px] font-bold text-slate-600">Invoice Number</label>
                    {initialInvoice && isAdmin && initialInvoice.status !== 'CANCELLED' && (
                      <button
                        type="button"
                        data-testid="form-edit-inv-no-btn"
                        onClick={() => setCorrectNoModalOpen(true)}
                        className="inline-flex items-center gap-0.5 rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[9.5px] font-bold text-[#0F294A] hover:bg-blue-100 cursor-pointer shrink-0"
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
                    onChange={(e) => {
                      if (initialInvoice) return;
                      setInvoiceNumber(e.target.value);
                      setIsCustomNumber(Boolean(e.target.value.trim() && e.target.value.trim() !== autoNumber.trim()));
                    }}
                    placeholder="Auto MSK/CLR0001/..."
                    className={`w-full h-8 px-2 border border-slate-300 rounded font-mono font-bold ${initialInvoice ? 'bg-slate-100' : 'bg-white'}`}
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-1">Invoice Date</label>
                  <input type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} className="w-full h-8 px-2 border border-slate-300 rounded bg-white" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-1">Due Date</label>
                  <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="w-full h-8 px-2 border border-slate-300 rounded bg-white" />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-1">Job Number</label>
                  <input type="text" value={jobNumber} onChange={(e) => setJobNumber(e.target.value)} placeholder="e.g. MSK/JOB/..." className="w-full h-8 px-2 border border-slate-300 rounded bg-white font-mono" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-1">Job Date</label>
                  <input type="date" value={jobDate} onChange={(e) => setJobDate(e.target.value)} className="w-full h-8 px-2 border border-slate-300 rounded bg-white" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-1">Customer Ref.</label>
                  <input type="text" value={customerRef} onChange={(e) => setCustomerRef(e.target.value)} className="w-full h-8 px-2 border border-slate-300 rounded bg-white" />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-1">Shipping Bill No.</label>
                  <input
                    type="text"
                    list="clr-sb-suggestions"
                    value={sbNumber}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSbNumber(val);
                      const match = sbSuggestions.find((s) => s.sbNumber.toLowerCase() === val.trim().toLowerCase());
                      if (match?.sbDate && !sbDate) setSbDate(match.sbDate);
                      if (match?.exporterName && !exporterName) setExporterName(match.exporterName);
                    }}
                    placeholder="Enter or pick SB No."
                    className="w-full h-8 px-2 border border-slate-300 rounded bg-white font-mono"
                  />
                  <datalist id="clr-sb-suggestions">
                    {sbSuggestions.map((s) => (
                      <option key={s.sbNumber} value={s.sbNumber}>
                        {s.sbDate ? `${s.sbNumber} (${s.sbDate})` : s.sbNumber}{s.exporterName ? ` — ${s.exporterName}` : ''}
                      </option>
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-1">Shipping Bill Date</label>
                  <input type="date" value={sbDate} onChange={(e) => setSbDate(e.target.value)} className="w-full h-8 px-2 border border-slate-300 rounded bg-white" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-1">Terms of Invoice</label>
                  <input type="text" list="clr-terms-opt" value={termsOfInvoice} onChange={(e) => setTermsOfInvoice(e.target.value)} className="w-full h-8 px-2 border border-slate-300 rounded bg-white" />
                  <datalist id="clr-terms-opt">{TERMS_OPTIONS.map((t) => <option key={t} value={t} />)}</datalist>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-bold text-slate-600 mb-1">Exporter Name</label>
                  <input type="text" value={exporterName} onChange={(e) => setExporterName(e.target.value)} className="w-full h-8 px-2 border border-slate-300 rounded bg-white font-semibold" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-1">CHA Name</label>
                  <input type="text" list="clr-cha-suggestions" value={chaName} onChange={(e) => setChaName(e.target.value)} placeholder="CHA Agency Name" className="w-full h-8 px-2 border border-slate-300 rounded bg-white" />
                  <datalist id="clr-cha-suggestions">
                    {chaSuggestions.map((c) => <option key={c} value={c} />)}
                  </datalist>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-1">Invoice Value &amp; Cur</label>
                  <div className="flex gap-1">
                    <input type="text" value={invoiceValue} onChange={(e) => setInvoiceValue(e.target.value)} placeholder="0.00" className="w-2/3 h-8 px-2 border border-slate-300 rounded bg-white font-mono" />
                    <input type="text" value={invoiceValueCurrency} onChange={(e) => setInvoiceValueCurrency(e.target.value.toUpperCase())} className="w-1/3 h-8 px-1.5 border border-slate-300 rounded bg-white font-mono text-center" />
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-1">FOB Value &amp; Cur</label>
                  <div className="flex gap-1">
                    <input type="text" value={fobValue} onChange={(e) => setFobValue(e.target.value)} placeholder="0.00" className="w-2/3 h-8 px-2 border border-slate-300 rounded bg-white font-mono" />
                    <input type="text" value={fobCurrency} onChange={(e) => setFobCurrency(e.target.value.toUpperCase())} className="w-1/3 h-8 px-1.5 border border-slate-300 rounded bg-white font-mono text-center" />
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-1">SB Heading</label>
                  <input type="text" value={sbHeading} onChange={(e) => setSbHeading(e.target.value)} className="w-full h-8 px-2 border border-slate-300 rounded bg-white" />
                </div>
              </div>
            </div>
          </div>

          {/* 3. SHIPMENT / SHIPPING BILL INFORMATION (Non-duplicate Continuation Fields) */}
          <div className="border border-slate-300 rounded-xl overflow-hidden bg-white">
            <div className="bg-[#0F294A] text-white px-3.5 py-2 font-black text-[11px] uppercase tracking-wider">
              3. Shipment / Shipping Bill Information
            </div>
            <div className="p-3.5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-1">SB Type</label>
                <input type="text" list="clr-sb-types" value={sbType} onChange={(e) => setSbType(e.target.value)} className="w-full h-8 px-2 border border-slate-300 rounded" />
                <datalist id="clr-sb-types">{SB_TYPES.map((s) => <option key={s} value={s} />)}</datalist>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-1">Consignment Type</label>
                <select value={consignmentType} onChange={(e) => setConsignmentType(e.target.value)} className="w-full h-8 px-2 border border-slate-300 rounded bg-white">
                  {CONSIGNMENT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-1">MBL No.</label>
                <input type="text" value={mblNo} onChange={(e) => setMblNo(e.target.value)} className="w-full h-8 px-2 border border-slate-300 rounded font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-1">MBL Date</label>
                <input type="date" value={mblDate} onChange={(e) => setMblDate(e.target.value)} className="w-full h-8 px-2 border border-slate-300 rounded" />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-1">Custom House</label>
                <input type="text" value={customHouse} onChange={(e) => setCustomHouse(e.target.value)} placeholder="Nhava Sheva" className="w-full h-8 px-2 border border-slate-300 rounded" />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-1">HBL No.</label>
                <input type="text" value={hblNo} onChange={(e) => setHblNo(e.target.value)} className="w-full h-8 px-2 border border-slate-300 rounded font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-1">HBL Date</label>
                <input type="date" value={hblDate} onChange={(e) => setHblDate(e.target.value)} className="w-full h-8 px-2 border border-slate-300 rounded" />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-1">Packages</label>
                <input type="text" value={packages} onChange={(e) => setPackages(e.target.value)} placeholder="e.g. 10 BOX / PKGS" className="w-full h-8 px-2 border border-slate-300 rounded" />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-1">Gross Weight</label>
                <input type="text" value={grossWeight} onChange={(e) => setGrossWeight(e.target.value)} placeholder="0.000 KGS" className="w-full h-8 px-2 border border-slate-300 rounded" />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-1">Net Weight</label>
                <input type="text" value={netWeight} onChange={(e) => setNetWeight(e.target.value)} placeholder="0.000 KGS" className="w-full h-8 px-2 border border-slate-300 rounded" />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-1">Chg. Weight</label>
                <input type="text" value={chargeableWeight} onChange={(e) => setChargeableWeight(e.target.value)} placeholder="0.000" className="w-full h-8 px-2 border border-slate-300 rounded" />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-1">Vessel</label>
                <input type="text" value={vessel} onChange={(e) => setVessel(e.target.value)} className="w-full h-8 px-2 border border-slate-300 rounded" />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-1">Voyage</label>
                <input type="text" value={voyage} onChange={(e) => setVoyage(e.target.value)} className="w-full h-8 px-2 border border-slate-300 rounded" />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-1">Destination</label>
                <input type="text" value={destination} onChange={(e) => setDestination(e.target.value)} className="w-full h-8 px-2 border border-slate-300 rounded" />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-1">Consignee Name</label>
                <input type="text" value={consigneeName} onChange={(e) => setConsigneeName(e.target.value)} className="w-full h-8 px-2 border border-slate-300 rounded font-semibold" />
              </div>
            </div>
          </div>

          {/* 4. CONTAINER DETAILS */}
          <div className="border border-slate-300 rounded-xl overflow-hidden bg-slate-50/60">
            <div className="bg-[#0F294A] text-white px-3.5 py-2 flex items-center justify-between">
              <span className="font-black text-[11px] uppercase tracking-wider">4. Container Details</span>
              <button
                type="button"
                onClick={() =>
                  setContainers((prev) => [...prev, { id: `c-${Date.now()}`, containerNumber: '', size: '40 FT', type: 'DRY' }])
                }
                className="px-2.5 py-1 rounded-md bg-[#DC2626] hover:bg-red-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" /> Add Container Row
              </button>
            </div>
            <div className="p-3.5 space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <div className="sm:col-span-3">
                  <label className="block text-[10px] font-bold text-slate-600 mb-1">Containers List (Printed on Bill)</label>
                  <input
                    type="text"
                    value={containersText}
                    onChange={(e) => setContainersText(e.target.value.toUpperCase())}
                    placeholder="e.g. MSKU0000001 (40 FT)"
                    className="w-full h-8 px-2.5 border border-slate-300 rounded bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-1">No. of Containers</label>
                  <input type="text" value={noOfContainers} onChange={(e) => setNoOfContainers(e.target.value)} placeholder="1" className="w-full h-8 px-2 border border-slate-300 rounded bg-white" />
                </div>
              </div>
              {containers.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {containers.map((c, idx) => (
                    <div key={c.id} className="flex items-center gap-1.5 bg-white p-2 rounded-lg border border-slate-200">
                      <input
                        type="text"
                        value={c.containerNumber}
                        onChange={(e) =>
                          setContainers((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, containerNumber: e.target.value.toUpperCase() } : item))
                          )
                        }
                        placeholder="Container No."
                        className="flex-1 h-8 px-2 border border-slate-300 rounded font-mono uppercase"
                      />
                      <select
                        value={c.size}
                        onChange={(e) =>
                          setContainers((prev) => prev.map((item, i) => (i === idx ? { ...item, size: e.target.value } : item)))
                        }
                        className="h-8 px-1.5 border border-slate-300 rounded bg-white"
                      >
                        {CONTAINER_SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                      <select
                        value={c.type}
                        onChange={(e) =>
                          setContainers((prev) => prev.map((item, i) => (i === idx ? { ...item, type: e.target.value } : item)))
                        }
                        className="h-8 px-1.5 border border-slate-300 rounded bg-white"
                      >
                        {CONTAINER_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                      </select>
                      <button
                        type="button"
                        onClick={() => setContainers((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-red-500 hover:text-red-700 p-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 5. CHARGES & FINANCIAL DETAILS */}
          <div className="border border-slate-300 rounded-xl overflow-hidden">
            <div className="bg-[#0F294A] text-white px-4 py-2 flex flex-wrap items-center justify-between gap-2">
              <span className="font-black text-[11px] uppercase tracking-wider">5. Charges &amp; Financial Details</span>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Add Charge from Master"
                  value=""
                  onChange={(e) => {
                    if (e.target.value) {
                      handleAddMasterCharge(e.target.value);
                      e.target.value = '';
                    }
                  }}
                  className="h-7 px-2 rounded bg-white text-slate-900 text-[11px] font-semibold"
                >
                  <option value="">+ Add Charge from Master...</option>
                  {masterCharges.map((cm) => (
                    <option key={cm.id} value={cm.id}>
                      {cm.name} (SAC {cm.hsnSacCode} | ₹{cm.defaultRate})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setCharges((prev) => [...prev, createBlankClearanceCharge(prev.length + 1)])}
                  className="px-2.5 py-1 rounded bg-[#DC2626] hover:bg-red-700 text-white font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Charge Row
                </button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="bg-[#EEF3F8] text-[#0F294A] font-bold text-[9.5px] uppercase border-b border-slate-300">
                    <th className="p-2 text-center w-9">Sr</th>
                    <th className="p-2 min-w-[170px]">Description</th>
                    <th className="p-2 w-20 text-center">SAC/HSN</th>
                    <th className="p-2 w-16 text-center">Cur</th>
                    <th className="p-2 w-20 text-right">Rate</th>
                    <th className="p-2 w-16 text-right">Qty</th>
                    <th className="p-2 w-20 text-right">Amount</th>
                    <th className="p-2 w-16 text-right">Ex.Rate</th>
                    <th className="p-2 w-16 text-center">Tax Type</th>
                    <th className="p-2 w-20 text-right">Non-GST</th>
                    <th className="p-2 w-20 text-right">Taxable</th>
                    <th className="p-2 w-16 text-right">{isInterState ? 'IGST%' : 'CGST%'}</th>
                    <th className="p-2 w-16 text-right">{isInterState ? 'IGST' : 'SGST%'}</th>
                    <th className="p-2 w-24 text-right">Total (INR)</th>
                    <th className="p-2 w-8"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {summary.lineDetails.map((row, idx) => (
                    <tr key={row.id} className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                      <td className="p-1.5 text-center font-mono">{idx + 1}</td>
                      <td className="p-1.5">
                        <input
                          type="text"
                          list="clearance-charges-list"
                          value={row.description}
                          onChange={(e) => handleUpdateCharge(row.id, 'description', e.target.value)}
                          placeholder="AGENCY CHARGES"
                          className="w-full px-2 py-1 border border-slate-300 rounded font-semibold"
                        />
                      </td>
                      <td className="p-1.5">
                        <input
                          type="text"
                          value={row.hsnSacCode}
                          onChange={(e) => handleUpdateCharge(row.id, 'hsnSacCode', e.target.value)}
                          className="w-full px-1.5 py-1 border border-slate-300 rounded font-mono text-center"
                        />
                      </td>
                      <td className="p-1.5">
                        <input
                          type="text"
                          value={row.currency}
                          onChange={(e) => handleUpdateCharge(row.id, 'currency', e.target.value.toUpperCase())}
                          className="w-full px-1 py-1 border border-slate-300 rounded font-mono text-center"
                        />
                      </td>
                      <td className="p-1.5">
                        <input
                          type="number"
                          step="0.01"
                          value={row.rate}
                          onChange={(e) => handleUpdateCharge(row.id, 'rate', parseFloat(e.target.value) || 0)}
                          className="w-full px-1.5 py-1 border border-slate-300 rounded font-mono text-right"
                        />
                      </td>
                      <td className="p-1.5">
                        <input
                          type="number"
                          step="0.001"
                          value={row.quantity}
                          onChange={(e) => handleUpdateCharge(row.id, 'quantity', parseFloat(e.target.value) || 0)}
                          className="w-full px-1.5 py-1 border border-slate-300 rounded font-mono text-right"
                        />
                      </td>
                      <td className="p-1.5 text-right font-mono">{formatCurrency(row.amountCur)}</td>
                      <td className="p-1.5">
                        <input
                          type="number"
                          step="0.0001"
                          value={row.exchangeRate}
                          onChange={(e) => handleUpdateCharge(row.id, 'exchangeRate', parseFloat(e.target.value) || 1)}
                          className="w-full px-1 py-1 border border-slate-300 rounded font-mono text-right"
                        />
                      </td>
                      <td className="p-1.5">
                        <select
                          value={row.taxType}
                          onChange={(e) => handleUpdateCharge(row.id, 'taxType', e.target.value as ClearanceTaxType)}
                          className="w-full px-1 py-1 border border-slate-300 rounded font-bold bg-white"
                        >
                          <option value="T">T (Tax)</option>
                          <option value="P">P (Pure)</option>
                          <option value="E">E (Exmpt)</option>
                          <option value="R">R (RCM)</option>
                          <option value="N">N (NonTax)</option>
                        </select>
                      </td>
                      <td className="p-1.5 text-right font-mono">{row.nonGstValue > 0 ? formatCurrency(row.nonGstValue) : ''}</td>
                      <td className="p-1.5 text-right font-mono font-bold">{row.taxableValue > 0 ? formatCurrency(row.taxableValue) : ''}</td>
                      {isInterState ? (
                        <>
                          <td className="p-1.5">
                            <input
                              type="number"
                              step="0.01"
                              value={row.igstRate}
                              onChange={(e) => handleUpdateCharge(row.id, 'igstRate', parseFloat(e.target.value) || 0)}
                              className="w-full px-1 py-1 border border-slate-300 rounded font-mono text-right"
                            />
                          </td>
                          <td className="p-1.5 text-right font-mono">{formatCurrency(row.igstAmt)}</td>
                        </>
                      ) : (
                        <>
                          <td className="p-1.5">
                            <input
                              type="number"
                              step="0.01"
                              value={row.cgstRate}
                              onChange={(e) => handleUpdateCharge(row.id, 'cgstRate', parseFloat(e.target.value) || 0)}
                              className="w-full px-1 py-1 border border-slate-300 rounded font-mono text-right"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="number"
                              step="0.01"
                              value={row.sgstRate}
                              onChange={(e) => handleUpdateCharge(row.id, 'sgstRate', parseFloat(e.target.value) || 0)}
                              className="w-full px-1 py-1 border border-slate-300 rounded font-mono text-right"
                            />
                          </td>
                        </>
                      )}
                      <td className="p-1.5 text-right font-mono font-bold text-[#0F294A]">{formatCurrency(row.totalInr)}</td>
                      <td className="p-1.5 text-center">
                        <button
                          type="button"
                          onClick={() => charges.length > 1 && setCharges((prev) => prev.filter((r) => r.id !== row.id))}
                          className="text-red-500 hover:text-red-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-200 text-[10px] font-semibold text-slate-600">
              T: Taxable &nbsp;|&nbsp; P: Pure Agent &nbsp;|&nbsp; E: Exemption &nbsp;|&nbsp; R: Reverse Charge &nbsp;|&nbsp; N: Non Taxable
            </div>
          </div>

          {/* 6. BANK DETAILS & TERMS + FINANCIAL SUMMARY */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 border border-slate-300 rounded-xl overflow-hidden bg-white">
              <div className="bg-[#0F294A] text-white px-3.5 py-2 font-black text-[11px] uppercase tracking-wider">
                6. Bank Details &amp; Terms
              </div>
              <div className="p-3.5 space-y-3">
                <div className="bg-[#EEF3F8]/60 border border-slate-200 rounded-lg p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
                  <div><span className="font-bold text-[#0F294A]">A/c Name:</span> {settings?.bankAccountName || 'MSK LOGISTIC SOLUTION'}</div>
                  <div><span className="font-bold text-[#0F294A]">Bank Name:</span> {settings?.bankName || 'ICICI Bank'}</div>
                  <div><span className="font-bold text-[#0F294A]">A/c Number:</span> <span className="font-mono font-bold">{settings?.bankAccountNo || '574005000006'}</span></div>
                  <div><span className="font-bold text-[#0F294A]">IFSC Code:</span> <span className="font-mono font-bold">{settings?.bankIfsc || 'ICIC0005740'}</span></div>
                  <div className="sm:col-span-2"><span className="font-bold text-[#0F294A]">Branch:</span> {settings?.bankBranch || 'Dronagiri Node (Nhava Sheva)'}</div>
                </div>
                <div>
                  <label className="block text-[10.5px] font-bold text-[#0F294A] mb-1">Payment Details</label>
                  <input
                    type="text"
                    value={paymentDetails}
                    onChange={(e) => setPaymentDetails(e.target.value)}
                    placeholder="Optional payment reference / UTR / terms..."
                    className="w-full h-9 px-3 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-bold text-[#0F294A] mb-1">Remarks</label>
                  <textarea
                    rows={2}
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Optional remarks..."
                    className="w-full p-2.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-bold text-[#0F294A] mb-1">Terms &amp; Conditions</label>
                  <textarea
                    rows={3}
                    value={terms}
                    onChange={(e) => setTerms(e.target.value)}
                    className="w-full p-2.5 border border-slate-300 rounded-lg text-[11px]"
                  />
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 bg-[#EEF3F8]/60 border border-slate-300 rounded-xl p-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="font-semibold text-slate-700">Total Amount Before Tax</span>
                <span className="font-mono font-bold">₹ {formatCurrency(summary.subtotalBeforeTax)}</span>
              </div>
              <div className="flex justify-between">
                <span className="font-semibold text-slate-700">Add : GST ({isInterState ? 'IGST' : 'CGST + SGST'})</span>
                <span className="font-mono font-bold">₹ {formatCurrency(summary.totalGst)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-300 pt-1.5">
                <span className="font-bold text-[#0F294A]">Total Invoice Value</span>
                <span className="font-mono font-bold">₹ {formatCurrency(summary.totalInvoiceValue)}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-700">Less : Advance Received</span>
                <input
                  type="number"
                  step="0.01"
                  value={advanceReceived}
                  onChange={(e) => setAdvanceReceived(parseFloat(e.target.value) || 0)}
                  className="w-28 h-7 px-2 border border-slate-300 rounded bg-white font-mono text-right font-bold"
                />
              </div>
              <div className="flex justify-between">
                <span className="font-semibold text-slate-700">Round-Off</span>
                <span className="font-mono">{formatCurrency(summary.roundOff)}</span>
              </div>
              <div className="flex justify-between border-t-2 border-[#0F294A] pt-2 text-sm font-black">
                <span className="text-[#0F294A] uppercase">Net Payable (INR)</span>
                <span className="font-mono text-[#DC2626]">₹ {formatCurrency(summary.netPayable)}</span>
              </div>
              <div className="flex justify-between text-[11px] text-slate-600">
                <span>Tax Payable on Reverse Charges</span>
                <span className="font-mono font-semibold">₹ {formatCurrency(summary.rcmTaxTotal)}</span>
              </div>
              <div className="pt-2 border-t border-slate-300 text-[10.5px] font-bold text-[#0F294A] uppercase">
                {summary.words}
              </div>
            </div>
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="border-t border-slate-200 bg-slate-50 px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer"
          >
            Cancel
          </button>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave('DRAFT')}
              className="px-4 py-2 rounded-xl border border-[#0F294A] bg-white hover:bg-[#EEF3F8] text-[#0F294A] font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Save as Draft</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave('FINALIZED')}
              className="px-5 py-2 rounded-xl bg-[#DC2626] hover:bg-red-700 text-white font-bold text-xs shadow-sm inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Eye className="w-3.5 h-3.5" />}
              <span>Save &amp; Finalize Preview</span>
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

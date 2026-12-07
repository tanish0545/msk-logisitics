import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  Loader2,
  FileSpreadsheet,
  Plus,
  Trash2,
  Save,
  RotateCcw,
  Search,
  Edit2,
  Building2,
  Keyboard,
  Truck,
  PackageCheck,
  Calendar,
  ArrowDownToLine,
} from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { DataEntryRecord, OperationalContextData } from '../../types/index';

export interface CartingRowData {
  id: string;
  srNo: string;
  jobNumber: string;
  customerOperations: string;
  cartingDate: string;
  exporterName: string;
  pkg: string;
  bookingNumber: string;
  emptyInDate: string;
  containerNumber: string;
  stuffingDate: string;
}

export interface StuffingRowData {
  id: string;
  containerNumber: string;
  type: string;
  cargoType: string;
  gateInDate: string;
  gateOutDate: string;
  shippingBillNo: string;
  shippingLine: string;
  sealNumber: string;
  exporterName: string;
}

const DEFAULT_CONTAINER_TYPES = ['DRY', 'REEFER', 'OPEN_TOP', 'FLAT_RACK', 'TANK', 'HC'];
const DEFAULT_CARGO_TYPES = [
  'GENERAL CARGO',
  'AGRO / FOOD',
  'HAZ / CHEMICAL',
  'REEFER / PERISHABLE',
  'ODC / PROJECT',
  'MACHINERY / INDUSTRIAL',
  'TEXTILES / GARMENTS',
  'PHARMA',
];

const createEmptyCartingRow = (srNo = '1'): CartingRowData => ({
  id: `cart-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  srNo,
  jobNumber: '',
  customerOperations: '',
  cartingDate: '',
  exporterName: '',
  pkg: '',
  bookingNumber: '',
  emptyInDate: '',
  containerNumber: '',
  stuffingDate: '',
});

const createEmptyStuffingRow = (): StuffingRowData => ({
  id: `stuf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  containerNumber: '',
  type: 'DRY',
  cargoType: 'GENERAL CARGO',
  gateInDate: '',
  gateOutDate: '',
  shippingBillNo: '',
  shippingLine: '',
  sealNumber: '',
  exporterName: '',
});

interface OperatorDataEntryWorkspaceProps {
  externalSearch?: string;
}

export const OperatorDataEntryWorkspace: React.FC<OperatorDataEntryWorkspaceProps> = ({
  externalSearch = '',
}) => {
  const { user } = useAuth();
  const canDelete = user?.role === 'ADMIN' || user?.role === 'DATA_ENTRY' || user?.role === 'OPERATIONS';
  const [context, setContext] = useState<OperationalContextData | null>(null);
  const [reportNumber, setReportNumber] = useState<string>('');
  const [reportDate, setReportDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const [editingVersion, setEditingVersion] = useState<number | undefined>(undefined);

  // SECTION 1: CARTING DETAILS party toggle + rows
  const [cartingPartyMode, setCartingPartyMode] = useState<'select' | 'manual'>('select');
  const [cartingPartyId, setCartingPartyId] = useState<string>('');
  const [cartingManualParty, setCartingManualParty] = useState<string>('');
  const [cartingRows, setCartingRows] = useState<CartingRowData[]>([createEmptyCartingRow('1')]);

  // SECTION 2: STUFFING DETAILS party toggle + rows
  const [stuffingPartyMode, setStuffingPartyMode] = useState<'select' | 'manual'>('select');
  const [stuffingPartyId, setStuffingPartyId] = useState<string>('');
  const [stuffingManualParty, setStuffingManualParty] = useState<string>('');
  const [stuffingRows, setStuffingRows] = useState<StuffingRowData[]>([createEmptyStuffingRow()]);

  // Saved records history drawer at bottom (does not replace or hide the 2 stacked sections)
  const [records, setRecords] = useState<DataEntryRecord[]>([]);
  const [recordsSearch, setRecordsSearch] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [exporting, setExporting] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const loadWorkspaceData = async () => {
    setLoading(true);
    try {
      const [ctxData, nextNoData, listData] = await Promise.all([
        api.getDataEntryOperationalContext(),
        api.getDataEntryNextNumber(),
        api.getDataEntries({ limit: 50 }),
      ]);
      setContext(ctxData);
      if (!editingRecordId) {
        setReportNumber(nextNoData?.nextNumber || '');
      }
      setRecords(listData?.records || []);
    } catch (err: any) {
      console.error('Failed loading operator workspace data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWorkspaceData();
  }, []);

  useEffect(() => {
    if (externalSearch !== undefined) {
      setRecordsSearch(externalSearch);
    }
  }, [externalSearch]);

  const parties = context?.parties || [];
  const exporters = context?.exporters || [];
  const jobs = context?.jobs || [];
  const masterContainers = context?.containers || [];
  const containerTypes = context?.containerTypes?.length ? context.containerTypes : DEFAULT_CONTAINER_TYPES;
  const cargoTypes = context?.cargoTypes?.length ? context.cargoTypes : DEFAULT_CARGO_TYPES;
  const shippingLines = context?.shippingLines || [];

  const resolvedCartingPartyName = useMemo(() => {
    if (cartingPartyMode === 'manual') return cartingManualParty.trim();
    const found = parties.find((p) => p.id === cartingPartyId);
    return found ? found.legalName : '';
  }, [cartingPartyMode, cartingPartyId, cartingManualParty, parties]);

  const resolvedStuffingPartyName = useMemo(() => {
    if (stuffingPartyMode === 'manual') return stuffingManualParty.trim();
    const found = parties.find((p) => p.id === stuffingPartyId);
    return found ? found.legalName : '';
  }, [stuffingPartyMode, stuffingPartyId, stuffingManualParty, parties]);

  // Switch Section 1 Party Mode non-destructively (keeps already typed values intact)
  const handleCartingModeSwitch = (mode: 'select' | 'manual') => {
    if (mode === cartingPartyMode) return;
    if (mode === 'manual' && !cartingManualParty && resolvedCartingPartyName) {
      setCartingManualParty(resolvedCartingPartyName);
    }
    setCartingPartyMode(mode);
  };

  // Switch Section 2 Party Mode non-destructively (keeps already typed values intact)
  const handleStuffingModeSwitch = (mode: 'select' | 'manual') => {
    if (mode === stuffingPartyMode) return;
    if (mode === 'manual' && !stuffingManualParty && resolvedStuffingPartyName) {
      setStuffingManualParty(resolvedStuffingPartyName);
    }
    setStuffingPartyMode(mode);
  };

  const handleSelectCartingParty = (id: string) => {
    setCartingPartyId(id);
    const p = parties.find((item) => item.id === id);
    if (!p) return;
    setCartingManualParty(p.legalName);
    setCartingRows((prev) =>
      prev.map((row) => ({
        ...row,
        customerOperations: p.legalName,
      }))
    );
    // Also link Section 2 party automatically if not yet chosen
    if (!stuffingPartyId && !stuffingManualParty) {
      setStuffingPartyId(id);
      setStuffingManualParty(p.legalName);
    }
  };

  const handleManualCartingPartyChange = (val: string) => {
    setCartingManualParty(val);
    setCartingRows((prev) =>
      prev.map((row) => ({
        ...row,
        customerOperations: val,
      }))
    );
  };

  const handleSelectStuffingParty = (id: string) => {
    setStuffingPartyId(id);
    const p = parties.find((item) => item.id === id);
    if (!p) return;
    setStuffingManualParty(p.legalName);
  };

  const updateCartingRow = (idx: number, field: keyof CartingRowData, value: string) => {
    setCartingRows((prev) => {
      const next = [...prev];
      const updated = { ...next[idx], [field]: field === 'containerNumber' ? value.toUpperCase() : value };

      // Autofill related Booking & Party when user picks an existing Job No.
      if (field === 'jobNumber') {
        const matchedJob = jobs.find((j) => j.jobNumber.toLowerCase() === value.trim().toLowerCase());
        if (matchedJob) {
          if (!updated.bookingNumber && matchedJob.bookingDetails) {
            updated.bookingNumber = matchedJob.bookingDetails;
          }
          if (!updated.customerOperations && matchedJob.party?.legalName) {
            updated.customerOperations = matchedJob.party.legalName;
            if (cartingPartyMode === 'select' && !cartingPartyId && matchedJob.partyId) {
              setCartingPartyId(matchedJob.partyId);
            }
          }
        }
      }

      next[idx] = updated;
      return next;
    });

    // Seamlessly mirror Container No. & Exporter into matching Stuffing row if empty
    if (field === 'containerNumber' || field === 'exporterName') {
      const normVal = field === 'containerNumber' ? value.toUpperCase() : value;
      setStuffingRows((prev) => {
        if (!prev[idx]) return prev;
        const copy = [...prev];
        if (!copy[idx][field]) {
          copy[idx] = { ...copy[idx], [field]: normVal };
        }
        return copy;
      });
    }
  };

  const updateStuffingRow = (idx: number, field: keyof StuffingRowData, value: string) => {
    setStuffingRows((prev) => {
      const next = [...prev];
      const normVal =
        field === 'containerNumber' || field === 'sealNumber' || field === 'shippingBillNo'
          ? value.toUpperCase()
          : value;
      const updated = { ...next[idx], [field]: normVal };

      // Autofill known container Type from Container Master
      if (field === 'containerNumber') {
        const matchedCont = masterContainers.find(
          (c) => c.containerNumber.toUpperCase() === normVal.trim().toUpperCase()
        );
        if (matchedCont?.type && containerTypes.includes(matchedCont.type)) {
          updated.type = matchedCont.type;
        }
      }

      next[idx] = updated;
      return next;
    });
  };

  const addCartingRow = () => {
    const base = cartingRows[0];
    setCartingRows((prev) => [
      ...prev,
      {
        ...createEmptyCartingRow(String(prev.length + 1)),
        jobNumber: base?.jobNumber || '',
        customerOperations: resolvedCartingPartyName || base?.customerOperations || '',
        exporterName: base?.exporterName || '',
      },
    ]);
  };

  const removeCartingRow = (idx: number) => {
    if (cartingRows.length <= 1) return;
    setCartingRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const addStuffingRow = () => {
    const base = stuffingRows[0];
    setStuffingRows((prev) => [
      ...prev,
      {
        ...createEmptyStuffingRow(),
        exporterName: base?.exporterName || cartingRows[0]?.exporterName || '',
      },
    ]);
  };

  const removeStuffingRow = (idx: number) => {
    if (stuffingRows.length <= 1) return;
    setStuffingRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSyncFromCarting = () => {
    setStuffingRows((prev) =>
      cartingRows.map((cRow, idx) => {
        const existing = prev[idx] || createEmptyStuffingRow();
        return {
          ...existing,
          containerNumber: existing.containerNumber || cRow.containerNumber,
          exporterName: existing.exporterName || cRow.exporterName,
        };
      })
    );
    setFeedback({ type: 'success', message: 'Synced Container No. & Exporter from Carting Details into Stuffing Details.' });
  };

  const handleReset = async () => {
    setEditingRecordId(null);
    setEditingVersion(undefined);
    setCartingPartyId('');
    setCartingManualParty('');
    setStuffingPartyId('');
    setStuffingManualParty('');
    setCartingPartyMode('select');
    setStuffingPartyMode('select');
    setCartingRows([createEmptyCartingRow('1')]);
    setStuffingRows([createEmptyStuffingRow()]);
    setReportDate(new Date().toISOString().split('T')[0]);
    setFeedback(null);
    try {
      const nextNo = await api.getDataEntryNextNumber();
      setReportNumber(nextNo?.nextNumber || '');
    } catch {}
  };

  const handleSaveEntry = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setFeedback(null);

    const firstCarting = cartingRows[0] || createEmptyCartingRow('1');
    const firstStuffing = stuffingRows[0] || createEmptyStuffingRow();

    const effectivePartyName =
      resolvedCartingPartyName ||
      resolvedStuffingPartyName ||
      firstCarting.customerOperations ||
      firstCarting.exporterName ||
      firstStuffing.exporterName ||
      '';

    const effectiveJobNumber = firstCarting.jobNumber.trim();
    const effectiveContainer = (firstStuffing.containerNumber || firstCarting.containerNumber || '').trim();

    if (!effectivePartyName && !effectiveJobNumber && !effectiveContainer) {
      setFeedback({
        type: 'error',
        message: 'Please enter a Party / Job No. / Container No. before saving.',
      });
      return;
    }

    const matchedJob = jobs.find((j) => j.jobNumber.toLowerCase() === effectiveJobNumber.toLowerCase());
    const effectivePartyId =
      (cartingPartyMode === 'select' && cartingPartyId) ||
      (stuffingPartyMode === 'select' && stuffingPartyId) ||
      matchedJob?.partyId ||
      null;

    const mergedContainers = stuffingRows.map((sRow, idx) => {
      const cRow = cartingRows[idx];
      return {
        containerNumber: (sRow.containerNumber || cRow?.containerNumber || '').trim().toUpperCase(),
        type: sRow.type || 'DRY',
        cargoType: sRow.cargoType || '',
        sealNumber: sRow.sealNumber.trim(),
        shippingBillNo: sRow.shippingBillNo.trim(),
        shippingLine: sRow.shippingLine.trim(),
        exporterName: sRow.exporterName || cRow?.exporterName || '',
        emptyInDate: cRow?.emptyInDate || '',
        cartingDate: cRow?.cartingDate || '',
        stuffingDate: cRow?.stuffingDate || '',
        gateInDate: sRow.gateInDate || '',
        gateOutDate: sRow.gateOutDate || '',
        bookingNumber: cRow?.bookingNumber || '',
      };
    });

    const payload = {
      reportNumber: reportNumber.trim() || undefined,
      operationType: 'DAILY_REPORT',
      operationDate: reportDate,
      status: 'ACTIVE',
      jobNumber: effectiveJobNumber,
      jobId: matchedJob?.id || null,
      partyId: effectivePartyId,
      customerName: effectivePartyName,
      exporterName: firstCarting.exporterName || firstStuffing.exporterName || effectivePartyName,
      srNo: firstCarting.srNo,
      pkg: firstCarting.pkg,
      bookingNumber: firstCarting.bookingNumber,
      emptyInDate: firstCarting.emptyInDate,
      cartingDate: firstCarting.cartingDate,
      stuffingDate: firstCarting.stuffingDate,
      gateInDate: firstStuffing.gateInDate,
      gateOutDate: firstStuffing.gateOutDate,
      containerNumber: effectiveContainer,
      type: firstStuffing.type,
      cargoType: firstStuffing.cargoType,
      shippingBillNo: firstStuffing.shippingBillNo,
      shippingLine: firstStuffing.shippingLine,
      sealNumber: firstStuffing.sealNumber,
      cartingPartyMode,
      stuffingPartyMode,
      cartingRows,
      stuffingRows,
      containers: mergedContainers,
    };

    setSaving(true);
    try {
      let resp;
      if (editingRecordId) {
        resp = await api.updateDataEntry(editingRecordId, { ...payload, version: editingVersion });
      } else {
        resp = await api.createDataEntry(payload);
      }
      setFeedback({ type: 'success', message: resp.message || 'Operational entry saved successfully.' });
      setEditingRecordId(null);
      setEditingVersion(undefined);
      await loadWorkspaceData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Failed to save operational entry.' });
    } finally {
      setSaving(false);
    }
  };

  const handleExportOnePageExcel = async () => {
    setExporting(true);
    setFeedback(null);
    try {
      const partyName =
        resolvedCartingPartyName ||
        resolvedStuffingPartyName ||
        cartingRows[0]?.customerOperations ||
        cartingRows[0]?.exporterName ||
        stuffingRows[0]?.exporterName ||
        '';
      const jobNumber = cartingRows[0]?.jobNumber || '';

      const result = await api.exportDataEntriesOnePageExcel({
        partyName,
        jobNumber,
        reportDate,
        cartingRows,
        stuffingRows,
      });
      setFeedback({
        type: 'success',
        message:
          result?.paginationMode === 'MULTI_PAGE_READABLE'
            ? `Excel (${result.filename}) downloaded using readable Multi-Page A4 Landscape (${result.rowCount} rows) so text remains legible.`
            : `One-Page A4 Landscape Excel (${result?.filename || 'MSK_Operations_Report.xlsx'}) downloaded cleanly.`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Failed to export Excel report.' });
    } finally {
      setExporting(false);
    }
  };

  const handleLoadRecordForEdit = (rec: DataEntryRecord) => {
    let meta: any = {};
    try {
      meta = rec.meta || (rec.remarks?.startsWith('{') ? JSON.parse(rec.remarks) : {});
    } catch {}

    setEditingRecordId(rec.id);
    setEditingVersion(rec.version);
    setReportNumber(rec.entryNumber || '');
    setReportDate(
      rec.operationDate ? new Date(rec.operationDate).toISOString().split('T')[0] : new Date().toISOString().split('T')[0]
    );

    const loadedPartyId = meta.partyId || '';
    const loadedPartyName = meta.customerName || rec.exporterName || '';
    setCartingPartyMode(meta.cartingPartyMode === 'manual' || !loadedPartyId ? 'manual' : 'select');
    setCartingPartyId(loadedPartyId);
    setCartingManualParty(loadedPartyName);

    setStuffingPartyMode(meta.stuffingPartyMode === 'manual' || !loadedPartyId ? 'manual' : 'select');
    setStuffingPartyId(loadedPartyId);
    setStuffingManualParty(loadedPartyName);

    if (Array.isArray(meta.cartingRows) && meta.cartingRows.length > 0) {
      setCartingRows(
        meta.cartingRows.map((c: any, idx: number) => ({
          ...createEmptyCartingRow(c.srNo || String(idx + 1)),
          ...c,
        }))
      );
    } else {
      setCartingRows([
        {
          ...createEmptyCartingRow(String(meta.srNo || '1')),
          jobNumber: meta.jobNumber || '',
          customerOperations: loadedPartyName,
          cartingDate: meta.cartingDate || '',
          exporterName: rec.exporterName || meta.exporterName || '',
          pkg: meta.pkg !== undefined ? String(meta.pkg) : '',
          bookingNumber: meta.bookingNumber || '',
          emptyInDate: meta.emptyInDate || '',
          containerNumber: rec.containerNumber || '',
          stuffingDate: meta.stuffingDate || '',
        },
      ]);
    }

    if (Array.isArray(meta.stuffingRows) && meta.stuffingRows.length > 0) {
      setStuffingRows(
        meta.stuffingRows.map((s: any) => ({
          ...createEmptyStuffingRow(),
          ...s,
        }))
      );
    } else {
      setStuffingRows([
        {
          ...createEmptyStuffingRow(),
          containerNumber: rec.containerNumber || '',
          type: rec.containerType || 'DRY',
          cargoType: meta.cargoType || 'GENERAL CARGO',
          gateInDate: meta.gateInDate || '',
          gateOutDate: meta.gateOutDate || '',
          shippingBillNo: meta.shippingBillNo || '',
          shippingLine: rec.shippingLine || '',
          sealNumber: rec.sealNumber || '',
          exporterName: rec.exporterName || meta.exporterName || '',
        },
      ]);
    }

    setFeedback({ type: 'success', message: `Loaded report ${rec.entryNumber} for editing.` });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteRecord = async (rec: DataEntryRecord) => {
    if (!window.confirm(`Delete operational entry ${rec.entryNumber}?`)) return;
    try {
      await api.deleteDataEntry(rec.id);
      setFeedback({ type: 'success', message: `Deleted entry ${rec.entryNumber}.` });
      await loadWorkspaceData();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Delete failed.' });
    }
  };

  const filteredRecords = useMemo(() => {
    const q = recordsSearch.trim().toLowerCase();
    if (!q) return records;
    return records.filter((r) => {
      const text = `${r.entryNumber} ${r.containerNumber} ${r.exporterName} ${r.shippingLine} ${r.remarks || ''}`.toLowerCase();
      return text.includes(q);
    });
  }, [records, recordsSearch]);

  return (
    <div className="space-y-4">
      {/* Shared Datalists wired to Masters */}
      <datalist id="msk-jobs-list">
        {jobs.map((j) => (
          <option key={j.id} value={j.jobNumber}>
            {j.party?.legalName ? `${j.jobNumber} — ${j.party.legalName}` : j.jobNumber}
          </option>
        ))}
      </datalist>
      <datalist id="msk-exporters-list">
        {exporters.map((ex) => (
          <option key={ex.id} value={ex.name} />
        ))}
      </datalist>
      <datalist id="msk-containers-list">
        {masterContainers.map((c) => (
          <option key={c.id} value={c.containerNumber}>
            {c.size} {c.type}
          </option>
        ))}
      </datalist>
      <datalist id="msk-cargo-types-list">
        {cargoTypes.map((ct) => (
          <option key={ct} value={ct} />
        ))}
      </datalist>
      <datalist id="msk-shipping-lines-list">
        {shippingLines.map((sl) => (
          <option key={sl} value={sl} />
        ))}
      </datalist>

      {/* Top Workspace Control Bar (No 3-Tab Switcher) */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#0F294A] text-white text-[10px] font-black uppercase tracking-wider">
                Unified Operations
              </span>
              <h2 className="text-sm sm:text-base font-extrabold text-[#0F294A]">
                Carting &amp; Stuffing Operational Data Entry
              </h2>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Single-page horizontal workflow — enter Carting Details above and Stuffing Details directly below, then save or export one-page Excel.
            </p>
          </div>

          <div className="flex items-center gap-2 pl-2 border-l border-slate-200">
            <div>
              <label className="block text-[9.5px] font-bold uppercase text-slate-500">Report No.</label>
              <input
                type="text"
                value={reportNumber}
                onChange={(e) => setReportNumber(e.target.value)}
                placeholder="DOR-YYYY-XXXX"
                className="h-8 w-36 px-2 text-xs font-mono font-bold text-[#0F294A] bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]/20"
              />
            </div>
            <div>
              <label className="block text-[9.5px] font-bold uppercase text-slate-500">Date</label>
              <div className="relative">
                <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-2.5 pointer-events-none" />
                <input
                  type="date"
                  value={reportDate}
                  onChange={(e) => setReportDate(e.target.value)}
                  className="h-8 pl-7 pr-2 text-xs font-medium text-slate-800 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]/20"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleReset}
            className="h-9 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs border border-slate-300 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>New / Reset</span>
          </button>

          <button
            type="button"
            onClick={handleExportOnePageExcel}
            disabled={exporting}
            className="h-9 px-3.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs shadow-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileSpreadsheet className="w-3.5 h-3.5" />}
            <span>Export 1-Page Excel</span>
          </button>

          <button
            type="button"
            onClick={() => handleSaveEntry()}
            disabled={saving}
            className="h-9 px-4 rounded-lg bg-[#DC2626] hover:bg-[#b91c1c] text-white font-bold text-xs shadow-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>{editingRecordId ? 'Save Changes' : 'Save Entry'}</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
              : 'bg-red-50 border-red-300 text-red-800'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      <form onSubmit={handleSaveEntry} className="space-y-4">
        {/* ================================================================= */}
        {/* SECTION 1: CARTING DETAILS                                         */}
        {/* ================================================================= */}
        <section
          aria-label="Carting Details"
          className="bg-white rounded-xl border-2 border-[#0F294A] shadow-xs overflow-hidden"
        >
          <div className="bg-[#0F294A] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Truck className="w-4 h-4 text-sky-300" />
              <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider">
                SECTION 1: CARTING DETAILS
              </h3>
              <span className="text-[10px] font-semibold bg-white/15 px-2 py-0.5 rounded-full">
                10 Standard Fields
              </span>
            </div>

            <button
              type="button"
              onClick={addCartingRow}
              className="h-7 px-2.5 rounded-md bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Carting Row</span>
            </button>
          </div>

          {/* Section 1 Top Party Mode Selector */}
          <div className="bg-[#EEF3F8] border-b border-slate-300 px-4 py-2.5 flex flex-wrap items-center gap-3">
            <span className="text-[11px] font-black uppercase text-[#0F294A] tracking-wide">
              Party Selection:
            </span>
            <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
              <button
                type="button"
                onClick={() => handleCartingModeSwitch('select')}
                className={`px-3 py-1 rounded-md text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  cartingPartyMode === 'select'
                    ? 'bg-[#0F294A] text-white'
                    : 'text-slate-600 hover:text-[#0F294A]'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>Select Party</span>
              </button>
              <button
                type="button"
                onClick={() => handleCartingModeSwitch('manual')}
                className={`px-3 py-1 rounded-md text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  cartingPartyMode === 'manual'
                    ? 'bg-[#DC2626] text-white'
                    : 'text-slate-600 hover:text-[#DC2626]'
                }`}
              >
                <Keyboard className="w-3.5 h-3.5" />
                <span>Enter Manually</span>
              </button>
            </div>

            {cartingPartyMode === 'select' ? (
              <select
                aria-label="Carting Select Party"
                value={cartingPartyId}
                onChange={(e) => handleSelectCartingParty(e.target.value)}
                className="h-8 flex-1 min-w-[240px] max-w-md px-2.5 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]/25"
              >
                <option value="">-- Choose Party from Parties Master --</option>
                {parties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.legalName}
                    {p.gstin ? ` (${p.gstin})` : ''}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                aria-label="Carting Enter Party Manually"
                value={cartingManualParty}
                onChange={(e) => handleManualCartingPartyChange(e.target.value)}
                placeholder="Type client / party name manually..."
                className="h-8 flex-1 min-w-[240px] max-w-md px-2.5 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#DC2626]/25"
              />
            )}
          </div>

          {/* Section 1 Horizontal 10-Field Grid */}
          <div className="p-4 space-y-4">
            {cartingRows.map((row, idx) => (
              <div
                key={row.id}
                className={`rounded-lg border border-slate-200 p-3 ${
                  idx % 2 === 1 ? 'bg-[#EEF3F8]/40' : 'bg-slate-50/50'
                }`}
              >
                {cartingRows.length > 1 && (
                  <div className="flex items-center justify-between mb-2 pb-1.5 border-b border-slate-200">
                    <span className="text-[10.5px] font-black uppercase text-[#0F294A]">
                      Carting Entry #{idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeCartingRow(idx)}
                      className="text-red-600 hover:text-red-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Remove</span>
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  {/* 1. Sr. No. */}
                  <div>
                    <label className="block text-[10.5px] font-bold text-[#0F294A] mb-1">
                      1. Sr No.
                    </label>
                    <input
                      type="text"
                      value={row.srNo}
                      onChange={(e) => updateCartingRow(idx, 'srNo', e.target.value)}
                      placeholder="1"
                      className="h-9 w-full px-2.5 text-xs font-bold font-mono text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F294A]"
                    />
                  </div>

                  {/* 2. Job No. */}
                  <div>
                    <label className="block text-[10.5px] font-bold text-[#0F294A] mb-1">
                      2. Job No.
                    </label>
                    <input
                      type="text"
                      list="msk-jobs-list"
                      value={row.jobNumber}
                      onChange={(e) => updateCartingRow(idx, 'jobNumber', e.target.value)}
                      placeholder="Select or type Job No."
                      className="h-9 w-full px-2.5 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F294A]"
                    />
                  </div>

                  {/* 3. Customer / Party */}
                  <div>
                    <label className="block text-[10.5px] font-bold text-[#0F294A] mb-1">
                      3. Customer Operations.
                    </label>
                    <input
                      type="text"
                      value={row.customerOperations}
                      onChange={(e) => updateCartingRow(idx, 'customerOperations', e.target.value)}
                      placeholder="Customer / Operations contact"
                      className="h-9 w-full px-2.5 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F294A]"
                    />
                  </div>

                  {/* 4. Carting Date */}
                  <div>
                    <label className="block text-[10.5px] font-bold text-[#0F294A] mb-1">
                      4. Carting Date
                    </label>
                    <input
                      type="date"
                      value={row.cartingDate}
                      onChange={(e) => updateCartingRow(idx, 'cartingDate', e.target.value)}
                      className="h-9 w-full px-2.5 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F294A]"
                    />
                  </div>

                  {/* 5. Exporter */}
                  <div>
                    <label className="block text-[10.5px] font-bold text-[#0F294A] mb-1">
                      5. Exporter
                    </label>
                    <input
                      type="text"
                      list="msk-exporters-list"
                      value={row.exporterName}
                      onChange={(e) => updateCartingRow(idx, 'exporterName', e.target.value)}
                      placeholder="Select or type Exporter"
                      className="h-9 w-full px-2.5 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F294A]"
                    />
                  </div>

                  {/* 6. Packages (PKG) */}
                  <div>
                    <label className="block text-[10.5px] font-bold text-[#0F294A] mb-1">
                      6. Pkg.
                    </label>
                    <input
                      type="text"
                      value={row.pkg}
                      onChange={(e) => updateCartingRow(idx, 'pkg', e.target.value)}
                      placeholder="No. of Packages / Pallets"
                      className="h-9 w-full px-2.5 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F294A]"
                    />
                  </div>

                  {/* 7. Booking */}
                  <div>
                    <label className="block text-[10.5px] font-bold text-[#0F294A] mb-1">
                      7. Booking
                    </label>
                    <input
                      type="text"
                      value={row.bookingNumber}
                      onChange={(e) => updateCartingRow(idx, 'bookingNumber', e.target.value)}
                      placeholder="Booking Ref No."
                      className="h-9 w-full px-2.5 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F294A]"
                    />
                  </div>

                  {/* 8. Empty In Date */}
                  <div>
                    <label className="block text-[10.5px] font-bold text-[#0F294A] mb-1">
                      8. Empty In Date
                    </label>
                    <input
                      type="date"
                      value={row.emptyInDate}
                      onChange={(e) => updateCartingRow(idx, 'emptyInDate', e.target.value)}
                      className="h-9 w-full px-2.5 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F294A]"
                    />
                  </div>

                  {/* 9. Container No. */}
                  <div>
                    <label className="block text-[10.5px] font-bold text-[#0F294A] mb-1">
                      9. Container No.
                    </label>
                    <input
                      type="text"
                      list="msk-containers-list"
                      value={row.containerNumber}
                      onChange={(e) => updateCartingRow(idx, 'containerNumber', e.target.value)}
                      placeholder="MSKU1234567"
                      className="h-9 w-full px-2.5 text-xs font-bold font-mono uppercase text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F294A]"
                    />
                  </div>

                  {/* 10. Stuffing Date */}
                  <div>
                    <label className="block text-[10.5px] font-bold text-[#0F294A] mb-1">
                      10. Stuffing Date
                    </label>
                    <input
                      type="date"
                      value={row.stuffingDate}
                      onChange={(e) => updateCartingRow(idx, 'stuffingDate', e.target.value)}
                      className="h-9 w-full px-2.5 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F294A]"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ================================================================= */}
        {/* SECTION 2: STUFFING DETAILS                                        */}
        {/* ================================================================= */}
        <section
          aria-label="Stuffing Details"
          className="bg-white rounded-xl border-2 border-[#0F294A] shadow-xs overflow-hidden"
        >
          <div className="bg-[#0F294A] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <PackageCheck className="w-4 h-4 text-emerald-300" />
              <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider">
                SECTION 2: STUFFING DETAILS
              </h3>
              <span className="text-[10px] font-semibold bg-white/15 px-2 py-0.5 rounded-full">
                9 Standard Fields
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSyncFromCarting}
                className="h-7 px-2.5 rounded-md bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                title="Copy Container No. and Exporter from Carting Details into Stuffing Details"
              >
                <ArrowDownToLine className="w-3.5 h-3.5" />
                <span>Sync from Carting</span>
              </button>
              <button
                type="button"
                onClick={addStuffingRow}
                className="h-7 px-2.5 rounded-md bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Stuffing Row</span>
              </button>
            </div>
          </div>

          {/* Section 2 Top Party Mode Selector */}
          <div className="bg-[#EEF3F8] border-b border-slate-300 px-4 py-2.5 flex flex-wrap items-center gap-3">
            <span className="text-[11px] font-black uppercase text-[#0F294A] tracking-wide">
              Party Selection:
            </span>
            <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
              <button
                type="button"
                onClick={() => handleStuffingModeSwitch('select')}
                className={`px-3 py-1 rounded-md text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  stuffingPartyMode === 'select'
                    ? 'bg-[#0F294A] text-white'
                    : 'text-slate-600 hover:text-[#0F294A]'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>Select Party</span>
              </button>
              <button
                type="button"
                onClick={() => handleStuffingModeSwitch('manual')}
                className={`px-3 py-1 rounded-md text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  stuffingPartyMode === 'manual'
                    ? 'bg-[#DC2626] text-white'
                    : 'text-slate-600 hover:text-[#DC2626]'
                }`}
              >
                <Keyboard className="w-3.5 h-3.5" />
                <span>Enter Manually</span>
              </button>
            </div>

            {stuffingPartyMode === 'select' ? (
              <select
                aria-label="Stuffing Select Party"
                value={stuffingPartyId}
                onChange={(e) => handleSelectStuffingParty(e.target.value)}
                className="h-8 flex-1 min-w-[240px] max-w-md px-2.5 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]/25"
              >
                <option value="">-- Choose Party from Parties Master --</option>
                {parties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.legalName}
                    {p.gstin ? ` (${p.gstin})` : ''}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                aria-label="Stuffing Enter Party Manually"
                value={stuffingManualParty}
                onChange={(e) => setStuffingManualParty(e.target.value)}
                placeholder="Type client / party name manually..."
                className="h-8 flex-1 min-w-[240px] max-w-md px-2.5 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#DC2626]/25"
              />
            )}
          </div>

          {/* Section 2 Horizontal 9-Field Grid */}
          <div className="p-4 space-y-4">
            {stuffingRows.map((row, idx) => (
              <div
                key={row.id}
                className={`rounded-lg border border-slate-200 p-3 ${
                  idx % 2 === 1 ? 'bg-[#EEF3F8]/40' : 'bg-slate-50/50'
                }`}
              >
                {stuffingRows.length > 1 && (
                  <div className="flex items-center justify-between mb-2 pb-1.5 border-b border-slate-200">
                    <span className="text-[10.5px] font-black uppercase text-[#0F294A]">
                      Stuffing Entry #{idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeStuffingRow(idx)}
                      className="text-red-600 hover:text-red-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Remove</span>
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  {/* 1. Container No. */}
                  <div>
                    <label className="block text-[10.5px] font-bold text-[#0F294A] mb-1">
                      1. Container No.
                    </label>
                    <input
                      type="text"
                      list="msk-containers-list"
                      value={row.containerNumber}
                      onChange={(e) => updateStuffingRow(idx, 'containerNumber', e.target.value)}
                      placeholder="MSKU1234567"
                      className="h-9 w-full px-2.5 text-xs font-bold font-mono uppercase text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F294A]"
                    />
                  </div>

                  {/* 2. Type */}
                  <div>
                    <label className="block text-[10.5px] font-bold text-[#0F294A] mb-1">
                      2. Type
                    </label>
                    <select
                      value={row.type}
                      onChange={(e) => updateStuffingRow(idx, 'type', e.target.value)}
                      className="h-9 w-full px-2.5 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F294A]"
                    >
                      {containerTypes.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* 3. Cargo Type */}
                  <div>
                    <label className="block text-[10.5px] font-bold text-[#0F294A] mb-1">
                      3. Cargo Type
                    </label>
                    <input
                      type="text"
                      list="msk-cargo-types-list"
                      value={row.cargoType}
                      onChange={(e) => updateStuffingRow(idx, 'cargoType', e.target.value)}
                      placeholder="GENERAL CARGO / HAZ / REEFER"
                      className="h-9 w-full px-2.5 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F294A]"
                    />
                  </div>

                  {/* 4. Gate In Date */}
                  <div>
                    <label className="block text-[10.5px] font-bold text-[#0F294A] mb-1">
                      4. Gate In Date
                    </label>
                    <input
                      type="date"
                      value={row.gateInDate}
                      onChange={(e) => updateStuffingRow(idx, 'gateInDate', e.target.value)}
                      className="h-9 w-full px-2.5 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F294A]"
                    />
                  </div>

                  {/* 5. Gate Out Date */}
                  <div>
                    <label className="block text-[10.5px] font-bold text-[#0F294A] mb-1">
                      5. Gate Out.
                    </label>
                    <input
                      type="date"
                      value={row.gateOutDate}
                      onChange={(e) => updateStuffingRow(idx, 'gateOutDate', e.target.value)}
                      className="h-9 w-full px-2.5 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F294A]"
                    />
                  </div>

                  {/* 6. Shipping Bill No. */}
                  <div>
                    <label className="block text-[10.5px] font-bold text-[#0F294A] mb-1">
                      6. Shipping Bill No.
                    </label>
                    <input
                      type="text"
                      value={row.shippingBillNo}
                      onChange={(e) => updateStuffingRow(idx, 'shippingBillNo', e.target.value)}
                      placeholder="e.g. 8073060"
                      className="h-9 w-full px-2.5 text-xs font-mono font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F294A]"
                    />
                  </div>

                  {/* 7. Shipping Line */}
                  <div>
                    <label className="block text-[10.5px] font-bold text-[#0F294A] mb-1">
                      7. Shipping Line
                    </label>
                    <input
                      type="text"
                      list="msk-shipping-lines-list"
                      value={row.shippingLine}
                      onChange={(e) => updateStuffingRow(idx, 'shippingLine', e.target.value)}
                      placeholder="Select or type Shipping Line"
                      className="h-9 w-full px-2.5 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F294A]"
                    />
                  </div>

                  {/* 8. Seal No. */}
                  <div>
                    <label className="block text-[10.5px] font-bold text-[#0F294A] mb-1">
                      8. Seal No.
                    </label>
                    <input
                      type="text"
                      value={row.sealNumber}
                      onChange={(e) => updateStuffingRow(idx, 'sealNumber', e.target.value)}
                      placeholder="Bottle / Customs Seal No."
                      className="h-9 w-full px-2.5 text-xs font-mono font-semibold uppercase text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F294A]"
                    />
                  </div>

                  {/* 9. Exporter */}
                  <div className="lg:col-span-2">
                    <label className="block text-[10.5px] font-bold text-[#0F294A] mb-1">
                      9. Exporter
                    </label>
                    <input
                      type="text"
                      list="msk-exporters-list"
                      value={row.exporterName}
                      onChange={(e) => updateStuffingRow(idx, 'exporterName', e.target.value)}
                      placeholder="Select or type Exporter name"
                      className="h-9 w-full px-2.5 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0F294A]"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </form>

      {/* ================================================================= */}
      {/* SAVED OPERATIONAL ENTRIES HISTORY (BOTTOM REGISTER)                */}
      {/* ================================================================= */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-4 py-3 bg-[#EEF3F8] border-b border-slate-300 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs sm:text-sm font-black text-[#0F294A] uppercase tracking-wide">
              Saved Operational Entries ({filteredRecords.length})
            </h3>
            <p className="text-[11px] text-slate-600">
              Load any saved entry back into Section 1 &amp; Section 2 above or export all filtered records.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={recordsSearch}
                onChange={(e) => setRecordsSearch(e.target.value)}
                placeholder="Filter saved entries..."
                className="h-8 pl-8 pr-3 text-xs bg-white border border-slate-300 rounded-lg w-52 focus:outline-none focus:border-[#0F294A]"
              />
            </div>

            <button
              type="button"
              onClick={() => api.exportDataEntriesExcel({ search: recordsSearch })}
              className="h-8 px-3 rounded-lg bg-[#0F294A] hover:bg-[#1a3f70] text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Export Saved Excel</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading operational register...</span>
            </div>
          ) : filteredRecords.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              No saved operational entries match your filter yet.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-[#0F294A] font-bold text-[10.5px] uppercase border-b border-slate-200">
                  <th className="py-2 px-3">Report No.</th>
                  <th className="py-2 px-3">Date</th>
                  <th className="py-2 px-3">Job No.</th>
                  <th className="py-2 px-3">Party / Exporter</th>
                  <th className="py-2 px-3">Container No.</th>
                  <th className="py-2 px-3">Type</th>
                  <th className="py-2 px-3">Shipping Line</th>
                  <th className="py-2 px-3">Seal No.</th>
                  <th className="py-2 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredRecords.slice(0, 20).map((rec, idx) => {
                  let meta: any = {};
                  try {
                    meta = rec.meta || (rec.remarks?.startsWith('{') ? JSON.parse(rec.remarks) : {});
                  } catch {}
                  return (
                    <tr key={rec.id} className={idx % 2 === 1 ? 'bg-[#EEF3F8]/40' : 'bg-white'}>
                      <td className="py-2 px-3 font-mono font-bold text-[#0F294A]">{rec.entryNumber}</td>
                      <td className="py-2 px-3 text-slate-700">
                        {rec.operationDate ? new Date(rec.operationDate).toLocaleDateString('en-GB') : '-'}
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-800">{meta.jobNumber || '-'}</td>
                      <td className="py-2 px-3 font-semibold text-slate-900">
                        {meta.customerName || rec.exporterName || '-'}
                      </td>
                      <td className="py-2 px-3 font-mono font-bold text-slate-900">{rec.containerNumber || '-'}</td>
                      <td className="py-2 px-3 text-slate-700">{rec.containerType || '-'}</td>
                      <td className="py-2 px-3 text-slate-700">{rec.shippingLine || '-'}</td>
                      <td className="py-2 px-3 font-mono text-slate-700">{rec.sealNumber || '-'}</td>
                      <td className="py-2 px-3 text-right space-x-1.5">
                        <button
                          type="button"
                          onClick={() => handleLoadRecordForEdit(rec)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-sky-50 hover:bg-sky-100 text-sky-700 font-bold text-[11px] cursor-pointer"
                        >
                          <Edit2 className="w-3 h-3" />
                          <span>Load</span>
                        </button>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDeleteRecord(rec)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-red-50 hover:bg-red-100 text-red-700 font-bold text-[11px] cursor-pointer"
                            title="Delete Entry"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};

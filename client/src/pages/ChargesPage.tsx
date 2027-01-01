import React, { useState, useEffect, useMemo } from 'react';
import {
  Plus,
  Edit,
  Trash2,
  CheckCircle2,
  Loader2,
  Save,
  Search,
  Building2,
  ChevronDown,
  ChevronRight,
  Download,
  RotateCcw,
  AlertCircle,
  Layers,
} from 'lucide-react';
import { api } from '../services/api';
import { ChargeMaster, Party, PartyCharge } from '../types/index';
import { Badge } from '../components/common/Badge';
import { Modal } from '../components/common/Modal';
import { useAuth } from '../context/AuthContext';

interface PartyTariffRow {
  id: string;
  chargeMasterId?: string | null;
  code?: string;
  srNo: number;
  description: string;
  hsnSacCode: string;
  containerSize?: string | null;
  containerType?: string | null;
  unit: string;
  rate: number;
  gstRate: number;
  isActive: boolean;
}

interface DraftTariffInput {
  tempId: string;
  description: string;
  hsnSacCode: string;
  containerSize: string;
  containerType: string;
  unit: string;
  rate: number;
  gstRate: number;
  isActive: boolean;
}

const CONTAINER_SIZE_OPTIONS = [
  { value: '20 FT', label: '20 FT' },
  { value: '40 FT', label: '40 FT' },
];

const CONTAINER_TYPE_OPTIONS = [
  { value: 'HAZ', label: 'HAZ' },
  { value: 'GEN', label: 'GEN' },
  { value: 'REF', label: 'REF' },
  { value: 'FT', label: 'FT' },
  { value: 'OT', label: 'OT' },
];

const UNIT_OPTIONS = [
  { value: 'PER_CONTAINER', label: 'PER CONTAINER' },
  { value: 'LUMPSUM', label: 'LUMPSUM' },
  { value: 'PER_DAY', label: 'PER DAY' },
  { value: 'PER_MT', label: 'PER MT' },
  { value: 'PER_CBM', label: 'PER CBM' },
  { value: 'PER_PIECE', label: 'PER PIECE' },
];

const formatUnitLabel = (unit?: string) => String(unit || 'PER_CONTAINER').replace(/_/g, ' ');
const normalizeDescKey = (desc?: string) => String(desc || '').trim().replace(/\s+/g, ' ').toLowerCase();
const canonicalUpper = (desc?: string) => String(desc || '').trim().replace(/\s+/g, ' ').toUpperCase();
const tariffComboKey = (desc?: string, size?: string | null, type?: string | null) =>
  `${normalizeDescKey(desc)}||${String(size || '').trim().toUpperCase()}||${String(type || '').trim().toUpperCase()}`;

const makeBlankDraftRow = (): DraftTariffInput => ({
  tempId: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  description: '',
  hsnSacCode: '996719',
  containerSize: '20 FT',
  containerType: 'GEN',
  unit: 'PER_CONTAINER',
  rate: 0,
  gstRate: 18,
  isActive: true,
});

const normalizePartyTariffs = (raw?: PartyCharge[] | any[]): PartyTariffRow[] => {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((r) => r && String(r.description || r.chargeName || '').trim().length > 0)
    .map((r, idx) => ({
      id: String(r.id || `pr-${Date.now()}-${idx + 1}`),
      chargeMasterId: r.chargeMasterId || null,
      code: r.code || undefined,
      srNo: idx + 1,
      description: canonicalUpper(r.description || r.chargeName || ''),
      hsnSacCode: String(r.hsnSacCode || '996719').trim(),
      containerSize: r.containerSize ? String(r.containerSize).trim().toUpperCase() : null,
      containerType: r.containerType ? String(r.containerType).trim().toUpperCase() : null,
      unit: String(r.unit || 'PER_CONTAINER').trim(),
      rate: Number(r.rate) || 0,
      gstRate: r.gstRate !== undefined ? Number(r.gstRate) : 18,
      isActive: r.isActive !== false,
    }));
};

export const ChargesPage: React.FC = () => {
  const { user } = useAuth();
  const canManageTariffs = ['ADMIN', 'ACCOUNT_MANAGER', 'BILLING'].includes(
    String(user?.role || '').toUpperCase()
  );

  // Party-Wise Charges & Tariffs State (Primary Section)
  const [parties, setParties] = useState<Party[]>([]);
  const [loadingParties, setLoadingParties] = useState(true);
  const [partySearch, setPartySearch] = useState('');
  const [expandedPartyIds, setExpandedPartyIds] = useState<Record<string, boolean>>({});
  const [partyTariffs, setPartyTariffs] = useState<Record<string, PartyTariffRow[]>>({});
  const [savedTariffs, setSavedTariffs] = useState<Record<string, PartyTariffRow[]>>({});
  const [dirtyPartyIds, setDirtyPartyIds] = useState<Record<string, boolean>>({});
  const [savingPartyId, setSavingPartyId] = useState<string | null>(null);
  const [partyFeedback, setPartyFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Party Tariff Add / Edit Modal State (Supports Multiple Rows on Add)
  const [isTariffModalOpen, setIsTariffModalOpen] = useState(false);
  const [isEditingTariff, setIsEditingTariff] = useState(false);
  const [tariffModalLockParty, setTariffModalLockParty] = useState(false);
  const [editingTariffIdx, setEditingTariffIdx] = useState<number | null>(null);
  const [tariffModalPartyId, setTariffModalPartyId] = useState('');
  const [tariffDraftRows, setTariffDraftRows] = useState<DraftTariffInput[]>([makeBlankDraftRow()]);
  const [tariffModalSaving, setTariffModalSaving] = useState(false);
  const [tariffModalError, setTariffModalError] = useState<string | null>(null);

  // General Charge Master — Shared Defaults State (Collapsible Section Below)
  const [charges, setCharges] = useState<ChargeMaster[]>([]);
  const [loadingCharges, setLoadingCharges] = useState(true);
  const [isGeneralExpanded, setIsGeneralExpanded] = useState(true);
  const [generalSearch, setGeneralSearch] = useState('');
  const [isGeneralModalOpen, setIsGeneralModalOpen] = useState(false);
  const [isEditingGeneral, setIsEditingGeneral] = useState(false);
  const [savingGeneral, setSavingGeneral] = useState(false);
  const [generalForm, setGeneralForm] = useState({
    id: '',
    code: '',
    name: '',
    category: 'LOGISTICS',
    hsnSacCode: '996719',
    unit: 'PER_CONTAINER',
    defaultRate: 0,
    gstRate: 18.0,
    isActive: true,
    description: '',
  });

  const fetchCharges = async () => {
    setLoadingCharges(true);
    try {
      const data = await api.getCharges();
      setCharges(Array.isArray(data) ? data : []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingCharges(false);
    }
  };

  const fetchParties = async (forceRefresh = true) => {
    setLoadingParties(true);
    try {
      const data = await api.getParties(undefined, { status: 'ACTIVE' }, forceRefresh);
      const activeParties = Array.isArray(data) ? data.filter((p) => p.isActive !== false) : [];
      setParties(activeParties);
      const initialMap: Record<string, PartyTariffRow[]> = {};
      const expandedInit: Record<string, boolean> = {};
      activeParties.forEach((p, idx) => {
        const rows = normalizePartyTariffs(p.partyCharges);
        initialMap[p.id] = rows;
        if (rows.length > 0 || idx === 0) {
          expandedInit[p.id] = true;
        }
      });
      setPartyTariffs(initialMap);
      setSavedTariffs(JSON.parse(JSON.stringify(initialMap)));
      setDirtyPartyIds({});
      setExpandedPartyIds((prev) => ({ ...expandedInit, ...prev }));
    } catch (e: any) {
      setPartyFeedback({ type: 'error', message: e?.message || 'Failed to load active parties.' });
    } finally {
      setLoadingParties(false);
    }
  };

  useEffect(() => {
    fetchParties(true);
    fetchCharges();
    const onPartiesUpdated = () => {
      fetchParties(true);
    };
    window.addEventListener('msk:parties-updated', onPartiesUpdated);
    return () => window.removeEventListener('msk:parties-updated', onPartiesUpdated);
  }, []);

  const showPartyFeedback = (type: 'success' | 'error', message: string) => {
    setPartyFeedback({ type, message });
    if (type === 'success') {
      setTimeout(() => {
        setPartyFeedback((curr) => (curr?.message === message ? null : curr));
      }, 4500);
    }
  };

  const togglePartyExpand = (partyId: string) => {
    setExpandedPartyIds((prev) => ({ ...prev, [partyId]: !prev[partyId] }));
  };

  const filteredParties = useMemo(() => {
    const q = partySearch.trim().toLowerCase();
    if (!q) return parties;
    return parties.filter(
      (p) =>
        (p.legalName || '').toLowerCase().includes(q) ||
        (p.tradeName || '').toLowerCase().includes(q) ||
        (p.gstin || '').toLowerCase().includes(q)
    );
  }, [parties, partySearch]);

  const configuredPartiesCount = useMemo(
    () => parties.filter((p) => (savedTariffs[p.id] || []).length > 0).length,
    [parties, savedTariffs]
  );

  const handleExpandAll = () => {
    const next: Record<string, boolean> = {};
    filteredParties.forEach((p) => { next[p.id] = true; });
    setExpandedPartyIds((prev) => ({ ...prev, ...next }));
  };

  const handleCollapseAll = () => {
    const next: Record<string, boolean> = {};
    filteredParties.forEach((p) => { next[p.id] = false; });
    setExpandedPartyIds((prev) => ({ ...prev, ...next }));
  };

  // Party Tariff Modal Handlers
  const openAddPartyTariffModal = (preselectedPartyId?: string) => {
    if (!canManageTariffs) return;
    setIsEditingTariff(false);
    setEditingTariffIdx(null);
    setTariffModalLockParty(Boolean(preselectedPartyId));
    setTariffModalPartyId(preselectedPartyId || (parties[0]?.id ?? ''));
    setTariffDraftRows([makeBlankDraftRow()]);
    setTariffModalError(null);
    setIsTariffModalOpen(true);
  };

  const openEditPartyTariffModal = (partyId: string, idx: number, row: PartyTariffRow) => {
    if (!canManageTariffs) return;
    setIsEditingTariff(true);
    setEditingTariffIdx(idx);
    setTariffModalLockParty(true);
    setTariffModalPartyId(partyId);
    setTariffDraftRows([
      {
        tempId: row.id,
        description: row.description,
        hsnSacCode: row.hsnSacCode || '996719',
        containerSize: row.containerSize || '',
        containerType: row.containerType || '',
        unit: row.unit || 'PER_CONTAINER',
        rate: Number(row.rate) || 0,
        gstRate: row.gstRate !== undefined ? Number(row.gstRate) : 18,
        isActive: row.isActive !== false,
      },
    ]);
    setTariffModalError(null);
    setIsTariffModalOpen(true);
  };

  const updateDraftRow = (tempId: string, field: keyof DraftTariffInput, value: any) => {
    setTariffDraftRows((prev) =>
      prev.map((row) => {
        if (row.tempId !== tempId) return row;
        if (field === 'description' && !isEditingTariff) {
          const val = String(value);
          const matched = charges.find((c) => normalizeDescKey(c.name) === normalizeDescKey(val));
          if (matched) {
            return {
              ...row,
              description: val,
              hsnSacCode: matched.hsnSacCode || row.hsnSacCode,
              unit: matched.unit || row.unit,
              gstRate: matched.gstRate !== undefined ? Number(matched.gstRate) : row.gstRate,
            };
          }
        }
        return { ...row, [field]: value };
      })
    );
  };

  const addDraftRow = () => {
    setTariffDraftRows((prev) => [...prev, makeBlankDraftRow()]);
  };

  const removeDraftRow = (tempId: string) => {
    setTariffDraftRows((prev) => (prev.length > 1 ? prev.filter((r) => r.tempId !== tempId) : prev));
  };

  const handleTariffModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageTariffs) return;

    if (!tariffModalPartyId) {
      setTariffModalError('Please select an active party.');
      return;
    }

    const validDrafts = tariffDraftRows
      .map((r) => ({ ...r, description: canonicalUpper(r.description) }))
      .filter((r) => r.description.length > 0);

    if (validDrafts.length === 0) {
      setTariffModalError('Please enter at least one service description.');
      return;
    }

    // Duplicate combination detection within the same party: (description + containerSize + containerType)
    const currentRows = [...(partyTariffs[tariffModalPartyId] || [])];
    const existingKeys = new Set<string>();
    currentRows.forEach((r, i) => {
      if (isEditingTariff && i === editingTariffIdx) return;
      existingKeys.add(tariffComboKey(r.description, r.containerSize, r.containerType));
    });

    const batchKeys = new Set<string>();
    for (const d of validDrafts) {
      const k = tariffComboKey(d.description, d.containerSize, d.containerType);
      const specLabel = [d.containerSize, d.containerType].filter(Boolean).join(' / ') || 'Legacy / Any';
      if (existingKeys.has(k)) {
        setTariffModalError(`Duplicate tariff combination: "${d.description}" (${specLabel}) already exists for this party.`);
        return;
      }
      if (batchKeys.has(k)) {
        setTariffModalError(`Duplicate tariff combination in this form: "${d.description}" (${specLabel}).`);
        return;
      }
      batchKeys.add(k);
    }

    let nextRows: PartyTariffRow[];
    if (isEditingTariff && editingTariffIdx !== null && currentRows[editingTariffIdx]) {
      const d = validDrafts[0];
      const existingRow = currentRows[editingTariffIdx];
      const matchedMaster = charges.find((c) => normalizeDescKey(c.name) === normalizeDescKey(d.description));
      currentRows[editingTariffIdx] = {
        ...existingRow,
        chargeMasterId: existingRow.chargeMasterId || matchedMaster?.id || null,
        code: existingRow.code || matchedMaster?.code,
        description: d.description,
        hsnSacCode: d.hsnSacCode.trim() || '996719',
        containerSize: d.containerSize ? d.containerSize.trim().toUpperCase() : null,
        containerType: d.containerType ? d.containerType.trim().toUpperCase() : null,
        unit: d.unit || 'PER_CONTAINER',
        rate: Number(d.rate) || 0,
        gstRate: Number(d.gstRate) || 0,
        isActive: d.isActive !== false,
      };
      nextRows = currentRows;
    } else {
      const addedRows: PartyTariffRow[] = validDrafts.map((d, idx) => {
        const matchedMaster = charges.find((c) => normalizeDescKey(c.name) === normalizeDescKey(d.description));
        return {
          id: `pr-${Date.now()}-${idx + 1}-${Math.random().toString(36).slice(2, 5)}`,
          chargeMasterId: matchedMaster?.id || null,
          code: matchedMaster?.code,
          srNo: currentRows.length + idx + 1,
          description: d.description,
          hsnSacCode: d.hsnSacCode.trim() || '996719',
          containerSize: d.containerSize ? d.containerSize.trim().toUpperCase() : null,
          containerType: d.containerType ? d.containerType.trim().toUpperCase() : null,
          unit: d.unit || 'PER_CONTAINER',
          rate: Number(d.rate) || 0,
          gstRate: Number(d.gstRate) || 0,
          isActive: d.isActive !== false,
        };
      });
      nextRows = [...currentRows, ...addedRows];
    }

    const reindexed = nextRows.map((r, i) => ({ ...r, srNo: i + 1 }));
    setTariffModalSaving(true);
    setTariffModalError(null);
    try {
      const res = await api.updatePartyRates(tariffModalPartyId, reindexed);
      const persisted = normalizePartyTariffs(res?.rates || reindexed);
      setPartyTariffs((prev) => ({ ...prev, [tariffModalPartyId]: persisted }));
      setSavedTariffs((prev) => ({ ...prev, [tariffModalPartyId]: JSON.parse(JSON.stringify(persisted)) }));
      setDirtyPartyIds((prev) => ({ ...prev, [tariffModalPartyId]: false }));
      setExpandedPartyIds((prev) => ({ ...prev, [tariffModalPartyId]: true }));
      const partyName = parties.find((p) => p.id === tariffModalPartyId)?.legalName || 'party';
      setIsTariffModalOpen(false);
      showPartyFeedback(
        'success',
        isEditingTariff
          ? `Updated tariff "${validDrafts[0].description}" for ${partyName}.`
          : `Saved ${validDrafts.length} tariff(s) for ${partyName}.`
      );
    } catch (err: any) {
      setTariffModalError(err?.message || 'Failed to save party tariff.');
    } finally {
      setTariffModalSaving(false);
    }
  };

  const handleTogglePartyTariffActive = async (partyId: string, idx: number) => {
    if (!canManageTariffs) return;
    const rows = [...(partyTariffs[partyId] || [])];
    if (!rows[idx]) return;
    rows[idx] = { ...rows[idx], isActive: !rows[idx].isActive };
    const reindexed = rows.map((r, i) => ({ ...r, srNo: i + 1 }));

    if (dirtyPartyIds[partyId]) {
      setPartyTariffs((prev) => ({ ...prev, [partyId]: reindexed }));
      return;
    }

    setSavingPartyId(partyId);
    try {
      const res = await api.updatePartyRates(partyId, reindexed);
      const persisted = normalizePartyTariffs(res?.rates || reindexed);
      setPartyTariffs((prev) => ({ ...prev, [partyId]: persisted }));
      setSavedTariffs((prev) => ({ ...prev, [partyId]: JSON.parse(JSON.stringify(persisted)) }));
      setDirtyPartyIds((prev) => ({ ...prev, [partyId]: false }));
    } catch (err: any) {
      showPartyFeedback('error', err?.message || 'Failed to update tariff status.');
    } finally {
      setSavingPartyId(null);
    }
  };

  const handleDeletePartyTariff = async (partyId: string, idx: number, desc: string) => {
    if (!canManageTariffs) return;
    const partyName = parties.find((p) => p.id === partyId)?.legalName || 'this party';
    if (!window.confirm(`Remove tariff "${desc}" from ${partyName}?`)) return;
    const nextRows = (partyTariffs[partyId] || [])
      .filter((_, i) => i !== idx)
      .map((r, i) => ({ ...r, srNo: i + 1 }));

    if (dirtyPartyIds[partyId]) {
      setPartyTariffs((prev) => ({ ...prev, [partyId]: nextRows }));
      return;
    }

    setSavingPartyId(partyId);
    try {
      const res = await api.updatePartyRates(partyId, nextRows);
      const persisted = normalizePartyTariffs(res?.rates || nextRows);
      setPartyTariffs((prev) => ({ ...prev, [partyId]: persisted }));
      setSavedTariffs((prev) => ({ ...prev, [partyId]: JSON.parse(JSON.stringify(persisted)) }));
      setDirtyPartyIds((prev) => ({ ...prev, [partyId]: false }));
      showPartyFeedback('success', `Removed "${desc}" from ${partyName}.`);
    } catch (err: any) {
      showPartyFeedback('error', err?.message || `Failed to remove tariff from ${partyName}.`);
    } finally {
      setSavingPartyId(null);
    }
  };

  const handleLoadGeneralTariffsForParty = (partyId: string) => {
    if (!canManageTariffs) return;
    const activeGeneral = charges.filter((c) => c.isActive !== false);
    if (activeGeneral.length === 0) {
      showPartyFeedback('error', 'No active General Charge Master tariffs available to load.');
      return;
    }
    const existing = partyTariffs[partyId] || [];
    if (existing.length > 0) {
      const ok = window.confirm(
        'Load General Charge Master shared defaults as starting draft rows for this party? You can edit or remove rows before clicking Save Party Tariff.'
      );
      if (!ok) return;
    }
    const loaded: PartyTariffRow[] = activeGeneral.map((cm, idx) => ({
      id: `pr-draft-${cm.id}-${Date.now()}-${idx}`,
      chargeMasterId: cm.id,
      code: cm.code,
      srNo: idx + 1,
      description: cm.name,
      hsnSacCode: cm.hsnSacCode || '996719',
      unit: cm.unit || 'PER_CONTAINER',
      rate: Number(cm.defaultRate) || 0,
      gstRate: cm.gstRate !== undefined ? Number(cm.gstRate) : 18,
      isActive: true,
    }));
    setPartyTariffs((prev) => ({ ...prev, [partyId]: loaded }));
    setDirtyPartyIds((prev) => ({ ...prev, [partyId]: true }));
    setExpandedPartyIds((prev) => ({ ...prev, [partyId]: true }));
  };

  const handleDiscardPartyDraft = (partyId: string) => {
    setPartyTariffs((prev) => ({
      ...prev,
      [partyId]: JSON.parse(JSON.stringify(savedTariffs[partyId] || [])),
    }));
    setDirtyPartyIds((prev) => ({ ...prev, [partyId]: false }));
  };

  const handleSavePartyTariffs = async (partyId: string) => {
    if (!canManageTariffs) return;
    const partyName = parties.find((p) => p.id === partyId)?.legalName || 'party';
    const rows = (partyTariffs[partyId] || []).map((r, i) => ({ ...r, srNo: i + 1 }));
    setSavingPartyId(partyId);
    try {
      const res = await api.updatePartyRates(partyId, rows);
      const persisted = normalizePartyTariffs(res?.rates || rows);
      setPartyTariffs((prev) => ({ ...prev, [partyId]: persisted }));
      setSavedTariffs((prev) => ({ ...prev, [partyId]: JSON.parse(JSON.stringify(persisted)) }));
      setDirtyPartyIds((prev) => ({ ...prev, [partyId]: false }));
      showPartyFeedback('success', `Saved ${persisted.length} party tariff(s) for ${partyName}.`);
    } catch (err: any) {
      showPartyFeedback('error', err?.message || `Failed to save tariffs for ${partyName}.`);
    } finally {
      setSavingPartyId(null);
    }
  };

  // General Charge Master Handlers
  const handleOpenAddGeneral = () => {
    setIsEditingGeneral(false);
    setGeneralForm({
      id: '',
      code: '',
      name: '',
      category: 'LOGISTICS',
      hsnSacCode: '996719',
      unit: 'PER_CONTAINER',
      defaultRate: 0,
      gstRate: 18.0,
      isActive: true,
      description: '',
    });
    setIsGeneralModalOpen(true);
  };

  const handleOpenEditGeneral = (c: ChargeMaster) => {
    setIsEditingGeneral(true);
    setGeneralForm({ ...c, description: c.description || '' });
    setIsGeneralModalOpen(true);
  };

  const handleGeneralSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingGeneral(true);
    try {
      const normalizedPayload = {
        ...generalForm,
        name: canonicalUpper(generalForm.name),
        hsnSacCode: String(generalForm.hsnSacCode || '').trim(),
      };
      if (isEditingGeneral) {
        await api.updateCharge(generalForm.id, normalizedPayload);
      } else {
        await api.createCharge(normalizedPayload);
      }
      setIsGeneralModalOpen(false);
      fetchCharges();
    } catch (err: any) {
      showPartyFeedback('error', err?.message || 'Unable to save charge.');
      alert(err?.message || 'Unable to save charge.');
    } finally {
      setSavingGeneral(false);
    }
  };

  const handleDeleteGeneral = async (id: string, name: string) => {
    if (!window.confirm(`Delete general default charge "${name}"?`)) return;
    try {
      await api.deleteCharge(id);
      fetchCharges();
    } catch (err: any) {
      alert(err.message);
    }
  };

  const filteredGeneral = charges.filter(
    (c) =>
      c.name.toLowerCase().includes(generalSearch.toLowerCase()) ||
      c.code.toLowerCase().includes(generalSearch.toLowerCase()) ||
      c.hsnSacCode.includes(generalSearch)
  );

  return (
    <div className="space-y-6">
      {/* ============================================================
          PRIMARY SECTION: PARTY-WISE CHARGES & TARIFFS
          ============================================================ */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <Building2 className="w-5 h-5 text-[#0F294A]" />
            <h1 className="text-xl font-extrabold text-slate-900 tracking-tight uppercase">
              Party-Wise Charges &amp; Tariffs
            </h1>
            <Badge variant="blue" size="sm">
              {configuredPartiesCount} / {parties.length} Configured
            </Badge>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Independent contracted rates for each active customer party. Changes to one party never affect another party or shared default charges.
          </p>
        </div>
        {canManageTariffs && (
          <button
            type="button"
            onClick={() => openAddPartyTariffModal()}
            disabled={parties.length === 0}
            data-testid="add-party-tariff-btn"
            className="flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-red-700 disabled:opacity-50 cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Party Tariff</span>
          </button>
        )}
      </div>

      {/* Feedback Banner */}
      {partyFeedback && (
        <div
          className={`flex items-center justify-between gap-2 px-4 py-3 rounded-xl border text-xs font-semibold ${
            partyFeedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}
        >
          <div className="flex items-center gap-2">
            {partyFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{partyFeedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setPartyFeedback(null)}
            className="text-[11px] underline opacity-80 hover:opacity-100 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Party Search & Controls */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md w-full">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={partySearch}
            onChange={(e) => setPartySearch(e.target.value)}
            placeholder="Search parties by name or GSTIN..."
            className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-1.5 text-xs text-slate-900"
            data-testid="party-tariff-search"
          />
        </div>
        <div className="flex items-center gap-2 text-xs flex-wrap">
          <span className="text-slate-500 shrink-0">
            Showing <strong className="text-slate-900">{filteredParties.length}</strong> Active{' '}
            {filteredParties.length === 1 ? 'Party' : 'Parties'}
          </span>
          <button
            type="button"
            onClick={handleExpandAll}
            className="px-2.5 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold cursor-pointer"
          >
            Expand All
          </button>
          <button
            type="button"
            onClick={handleCollapseAll}
            className="px-2.5 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold cursor-pointer"
          >
            Collapse All
          </button>
        </div>
      </div>

      {/* Independent Party Cards */}
      {loadingParties ? (
        <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-xs text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-[#0F294A]" />
          Loading active parties &amp; tariffs...
        </div>
      ) : filteredParties.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-xs text-slate-500">
          No active parties match your search.
        </div>
      ) : (
        <div className="space-y-4" data-testid="party-tariff-list">
          {filteredParties.map((party) => {
            const rows = partyTariffs[party.id] || [];
            const savedCount = (savedTariffs[party.id] || []).length;
            const isExpanded = Boolean(expandedPartyIds[party.id]);
            const isDirty = Boolean(dirtyPartyIds[party.id]);
            const isSavingThis = savingPartyId === party.id;

            return (
              <div
                key={party.id}
                data-testid={`party-tariff-card-${party.id}`}
                className={`bg-white rounded-xl border shadow-xs overflow-hidden transition-colors ${
                  isDirty ? 'border-amber-300' : 'border-slate-200'
                }`}
              >
                {/* Party Card Header */}
                <div
                  onClick={() => togglePartyExpand(party.id)}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-5 py-3.5 bg-[#F8FAFC] hover:bg-slate-100/80 cursor-pointer border-b border-slate-200/80"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      aria-label={isExpanded ? 'Collapse party' : 'Expand party'}
                      className="p-1 rounded hover:bg-slate-200/70 text-[#0F294A] shrink-0"
                    >
                      {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                    </button>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-extrabold text-[#0F294A] truncate">
                          {party.legalName || party.tradeName}
                        </span>
                        {savedCount > 0 ? (
                          <Badge variant="green" size="sm">
                            Party-Specific · {savedCount} {savedCount === 1 ? 'Charge' : 'Charges'}
                          </Badge>
                        ) : (
                          <Badge variant="slate" size="sm">
                            No Custom Tariffs
                          </Badge>
                        )}
                        {isDirty && (
                          <Badge variant="amber" size="sm">
                            Unsaved Changes
                          </Badge>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                        GSTIN: <span className="text-slate-800 font-semibold">{party.gstin || '—'}</span>
                      </p>
                    </div>
                  </div>

                  {canManageTariffs && (
                    <div
                      className="flex flex-wrap items-center gap-1.5 shrink-0 pl-8 sm:pl-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => handleLoadGeneralTariffsForParty(party.id)}
                        disabled={isSavingThis}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                        title="Load General Charge Master shared defaults as editable draft rows"
                      >
                        <Download className="w-3 h-3" />
                        <span>Load General Defaults</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openAddPartyTariffModal(party.id)}
                        disabled={isSavingThis}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#0F294A] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#193b68] disabled:opacity-50 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Add Tariff</span>
                      </button>
                      {isDirty && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleDiscardPartyDraft(party.id)}
                            disabled={isSavingThis}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Discard</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSavePartyTariffs(party.id)}
                            disabled={isSavingThis}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                          >
                            {isSavingThis ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Save className="w-3 h-3" />
                            )}
                            <span>Save Party Tariff</span>
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {/* Party Card Body */}
                {isExpanded && (
                  <div className="overflow-x-auto">
                    {isDirty && (
                      <div className="px-5 py-2 bg-amber-50 border-b border-amber-200 text-[11px] font-semibold text-amber-800">
                        Draft rows loaded from General Charge Master (Shared Defaults) — review, edit, or remove rows and click <strong>Save Party Tariff</strong> to persist for this party.
                      </div>
                    )}
                    {rows.length === 0 ? (
                      <div className="px-5 py-8 text-center">
                        <p className="text-xs font-semibold text-slate-600">
                          No party-specific tariffs configured
                        </p>
                        <p className="text-[11px] text-slate-400 mt-1">
                          Shared General Charge Master defaults are kept separately below and are not shown as saved party rates.
                        </p>
                        {canManageTariffs && (
                          <div className="mt-3 flex items-center justify-center gap-2 flex-wrap">
                            <button
                              type="button"
                              onClick={() => openAddPartyTariffModal(party.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F294A] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#193b68] cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Add Tariff</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleLoadGeneralTariffsForParty(party.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>Load General Defaults</span>
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                          <tr>
                            <th className="py-2.5 px-4 w-14 text-center">Sr. No.</th>
                            <th className="py-2.5 px-4">Service Description</th>
                            <th className="py-2.5 px-4 text-center w-24">HSN/SAC</th>
                            <th className="py-2.5 px-3 text-center w-24">Size</th>
                            <th className="py-2.5 px-3 text-center w-24">Type</th>
                            <th className="py-2.5 px-4 text-right w-32">Rate</th>
                            <th className="py-2.5 px-4 text-center w-20">GST</th>
                            <th className="py-2.5 px-4 text-center w-24">Status</th>
                            {canManageTariffs && (
                              <th className="py-2.5 px-4 text-center w-24">Actions</th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {rows.map((row, idx) => (
                            <tr
                              key={row.id || idx}
                              className={`hover:bg-slate-50/70 transition-colors ${!row.isActive ? 'opacity-60 bg-slate-50/40' : ''}`}
                            >
                              <td className="py-2.5 px-4 text-center font-mono text-slate-500">
                                {idx + 1}
                              </td>
                              <td className="py-2.5 px-4 font-semibold text-slate-900">
                                {row.description}
                                {!row.containerSize && !row.containerType && (
                                  <span className="ml-2 text-[10px] font-normal text-slate-400">
                                    ({formatUnitLabel(row.unit)})
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-4 text-center font-mono text-slate-700">
                                {row.hsnSacCode || '996719'}
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                {row.containerSize ? (
                                  <Badge variant="slate" size="sm">{row.containerSize}</Badge>
                                ) : (
                                  <span className="text-[10.5px] text-slate-400">—</span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                {row.containerType ? (
                                  <Badge variant="blue" size="sm">{row.containerType}</Badge>
                                ) : (
                                  <span className="text-[10.5px] text-slate-400">{formatUnitLabel(row.unit)}</span>
                                )}
                              </td>
                              <td className="py-2.5 px-4 text-right font-bold text-slate-900 font-mono">
                                ₹{Number(row.rate || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                              </td>
                              <td className="py-2.5 px-4 text-center">
                                <Badge variant="blue" size="sm">
                                  {row.gstRate}%
                                </Badge>
                              </td>
                              <td className="py-2.5 px-4 text-center">
                                {canManageTariffs ? (
                                  <button
                                    type="button"
                                    disabled={isSavingThis}
                                    onClick={() => handleTogglePartyTariffActive(party.id, idx)}
                                    title="Click to toggle Active / Inactive"
                                    className="cursor-pointer"
                                  >
                                    <Badge variant={row.isActive ? 'green' : 'slate'} size="sm">
                                      {row.isActive ? 'Active' : 'Inactive'}
                                    </Badge>
                                  </button>
                                ) : (
                                  <Badge variant={row.isActive ? 'green' : 'slate'} size="sm">
                                    {row.isActive ? 'Active' : 'Inactive'}
                                  </Badge>
                                )}
                              </td>
                              {canManageTariffs && (
                                <td className="py-2.5 px-4 text-center">
                                  <div className="flex items-center justify-center gap-1.5">
                                    <button
                                      type="button"
                                      title="Edit Tariff"
                                      disabled={isSavingThis}
                                      onClick={() => openEditPartyTariffModal(party.id, idx, row)}
                                      className="p-1 rounded text-slate-500 hover:bg-slate-100 hover:text-blue-600 cursor-pointer"
                                    >
                                      <Edit className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      title="Delete Tariff"
                                      disabled={isSavingThis}
                                      onClick={() => handleDeletePartyTariff(party.id, idx, row.description)}
                                      className="p-1 rounded text-slate-500 hover:bg-slate-100 hover:text-rose-600 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ============================================================
          COLLAPSIBLE SECTION: GENERAL CHARGE MASTER — SHARED DEFAULTS
          ============================================================ */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div
          onClick={() => setIsGeneralExpanded((prev) => !prev)}
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-6 py-4 bg-slate-50 hover:bg-slate-100/80 cursor-pointer border-b border-slate-200/80"
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label={isGeneralExpanded ? 'Collapse General Charge Master' : 'Expand General Charge Master'}
              className="p-1 rounded hover:bg-slate-200/70 text-slate-600 shrink-0"
            >
              {isGeneralExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <Layers className="w-4 h-4 text-slate-600" />
                <h2 className="text-sm font-extrabold text-slate-800 uppercase tracking-tight">
                  General Charge Master — Shared Defaults
                </h2>
                <Badge variant="amber" size="sm">
                  Shared Defaults · {charges.length}
                </Badge>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Standard fallback tariffs &amp; H&amp;T presets shared across the ERP (separate from party-specific negotiated rates above).
              </p>
            </div>
          </div>

          {canManageTariffs && (
            <div onClick={(e) => e.stopPropagation()} className="pl-8 sm:pl-0 shrink-0">
              <button
                type="button"
                onClick={handleOpenAddGeneral}
                className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Default Charge</span>
              </button>
            </div>
          )}
        </div>

        {isGeneralExpanded && (
          <div className="p-4 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md w-full">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={generalSearch}
                  onChange={(e) => setGeneralSearch(e.target.value)}
                  placeholder="Search shared default charges by name, code, HSN/SAC..."
                  className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-1.5 text-xs text-slate-900"
                />
              </div>
              <span className="text-xs text-slate-500 shrink-0">
                Showing <strong className="text-slate-900">{filteredGeneral.length}</strong> Shared Default Charges
              </span>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                  <tr>
                    <th className="p-3">Code</th>
                    <th className="p-3">Charge Name &amp; Description</th>
                    <th className="p-3 text-center">HSN/SAC</th>
                    <th className="p-3">Unit</th>
                    <th className="p-3 text-right">Default Rate</th>
                    <th className="p-3 text-center">GST Rate</th>
                    <th className="p-3 text-center">Status</th>
                    {canManageTariffs && <th className="p-3 text-center">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingCharges ? (
                    <tr>
                      <td colSpan={8} className="text-center py-8 text-slate-400">
                        <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-[#0F294A]" />
                        Loading shared defaults...
                      </td>
                    </tr>
                  ) : filteredGeneral.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="text-center py-8 text-slate-400">
                        No shared default charges found matching your search.
                      </td>
                    </tr>
                  ) : (
                    filteredGeneral.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="p-3 font-mono font-bold text-blue-700">{c.code}</td>
                        <td className="p-3">
                          <p className="font-bold text-slate-900">{c.name}</p>
                          {c.description && <p className="text-[11px] text-slate-500">{c.description}</p>}
                        </td>
                        <td className="p-3 text-center font-mono font-semibold text-slate-700">
                          {c.hsnSacCode}
                        </td>
                        <td className="p-3 text-slate-600 font-medium">{formatUnitLabel(c.unit)}</td>
                        <td className="p-3 text-right font-bold text-slate-900 font-mono">
                          ₹{Number(c.defaultRate || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="p-3 text-center">
                          <Badge variant="blue" size="sm">
                            {c.gstRate}%
                          </Badge>
                        </td>
                        <td className="p-3 text-center">
                          <Badge variant={c.isActive ? 'green' : 'slate'} size="sm">
                            {c.isActive ? 'Active' : 'Inactive'}
                          </Badge>
                        </td>
                        {canManageTariffs && (
                          <td className="p-3 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenEditGeneral(c)}
                                className="p-1 rounded text-slate-500 hover:bg-slate-100 hover:text-blue-600 cursor-pointer"
                                title="Edit Default Charge"
                              >
                                <Edit className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteGeneral(c.id, c.name)}
                                className="p-1 rounded text-slate-500 hover:bg-slate-100 hover:text-rose-600 cursor-pointer"
                                title="Delete Default Charge"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* ============================================================
          MODAL 1: ADD / EDIT PARTY-WISE TARIFFS (MULTI-ROW ON ADD)
          ============================================================ */}
      <Modal
        isOpen={isTariffModalOpen}
        onClose={() => setIsTariffModalOpen(false)}
        title={isEditingTariff ? 'Edit Party-Specific Tariff' : 'Add Party-Specific Tariffs'}
        subtitle={
          isEditingTariff
            ? 'Modify description, HSN/SAC, container size, cargo/container type, rate, GST, or active status for this party'
            : 'Add one or multiple party rates by Container Size (20 FT / 40 FT) and Container / Cargo Type (HAZ, GEN, REF, FT, OT)'
        }
        maxWidth="4xl"
      >
        <form onSubmit={handleTariffModalSubmit} className="space-y-4 text-xs">
          {tariffModalError && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
              {tariffModalError}
            </div>
          )}

          <div>
            <label className="block font-bold text-slate-700 mb-1">Party</label>
            <select
              required
              disabled={tariffModalLockParty}
              value={tariffModalPartyId}
              onChange={(e) => setTariffModalPartyId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 p-2 bg-white disabled:bg-slate-100 disabled:text-slate-700 font-semibold"
            >
              <option value="">-- Select Active Party --</option>
              {parties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.legalName || p.tradeName} {p.gstin ? `(${p.gstin})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
            {tariffDraftRows.map((row, idx) => (
              <div
                key={row.tempId}
                className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-[#0F294A] uppercase tracking-wide">
                    Tariff Row #{idx + 1}
                  </span>
                  <div className="flex items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={row.isActive}
                        onChange={(e) => updateDraftRow(row.tempId, 'isActive', e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      Active
                    </label>
                    {!isEditingTariff && tariffDraftRows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeDraftRow(row.tempId)}
                        className="text-rose-600 hover:text-rose-800 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        Remove
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <div className="sm:col-span-4">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Service Description
                    </label>
                    <input
                      type="text"
                      required
                      list="charge-master-suggestions"
                      value={row.description}
                      onChange={(e) => updateDraftRow(row.tempId, 'description', e.target.value)}
                      placeholder="e.g. Logistics Service"
                      className="w-full rounded border border-slate-300 p-2 bg-white"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      HSN / SAC
                    </label>
                    <input
                      type="text"
                      required
                      value={row.hsnSacCode}
                      onChange={(e) => updateDraftRow(row.tempId, 'hsnSacCode', e.target.value)}
                      placeholder="996719"
                      className="w-full rounded border border-slate-300 p-2 bg-white font-mono"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Container Size
                    </label>
                    <select
                      value={row.containerSize}
                      onChange={(e) => updateDraftRow(row.tempId, 'containerSize', e.target.value)}
                      data-testid={`tariff-size-select-${idx}`}
                      className="w-full rounded border border-slate-300 px-2 py-2 bg-white font-semibold"
                    >
                      {isEditingTariff && !row.containerSize && (
                        <option value="">Legacy ({formatUnitLabel(row.unit)})</option>
                      )}
                      {CONTAINER_SIZE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-1">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Type
                    </label>
                    <select
                      value={row.containerType}
                      onChange={(e) => updateDraftRow(row.tempId, 'containerType', e.target.value)}
                      data-testid={`tariff-type-select-${idx}`}
                      className="w-full rounded border border-slate-300 px-1.5 py-2 bg-white font-semibold"
                    >
                      {isEditingTariff && !row.containerType && (
                        <option value="">Any</option>
                      )}
                      {CONTAINER_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Rate (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      value={row.rate}
                      onChange={(e) => updateDraftRow(row.tempId, 'rate', parseFloat(e.target.value) || 0)}
                      className="w-full rounded border border-slate-300 p-2 bg-white font-mono font-bold text-right"
                    />
                  </div>

                  <div className="sm:col-span-1">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      GST %
                    </label>
                    <select
                      value={row.gstRate}
                      onChange={(e) => updateDraftRow(row.tempId, 'gstRate', Number(e.target.value))}
                      className="w-full rounded border border-slate-300 px-1 py-2 bg-white"
                    >
                      <option value={18}>18%</option>
                      <option value={12}>12%</option>
                      <option value={5}>5%</option>
                      <option value={0}>0%</option>
                    </select>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <datalist id="charge-master-suggestions">
            {Array.from(new Map(charges.map((c) => [canonicalUpper(c.name), c])).values()).map((c) => (
              <option key={c.id} value={canonicalUpper(c.name)} />
            ))}
          </datalist>

          {!isEditingTariff && (
            <button
              type="button"
              onClick={addDraftRow}
              className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-blue-300 bg-blue-50/70 px-3 py-1.5 text-xs font-bold text-[#0F294A] hover:bg-blue-100 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Another Service Row</span>
            </button>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsTariffModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={tariffModalSaving}
              className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-red-600 text-white font-bold hover:bg-red-700 disabled:opacity-50 cursor-pointer"
            >
              {tariffModalSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{isEditingTariff ? 'Update Tariff' : `Save Party Tariff (${tariffDraftRows.length})`}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* ============================================================
          MODAL 2: ADD / EDIT GENERAL CHARGE MASTER (SHARED DEFAULT)
          ============================================================ */}
      <Modal
        isOpen={isGeneralModalOpen}
        onClose={() => setIsGeneralModalOpen(false)}
        title={isEditingGeneral ? `Edit Shared Default: ${generalForm.name}` : 'Add General Default Charge'}
        subtitle="Shared fallback logistics service name, SAC code, and default GST rate"
        maxWidth="lg"
      >
        <form onSubmit={handleGeneralSubmit} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Charge Name</label>
              <input
                type="text"
                required
                value={generalForm.name}
                onChange={(e) => setGeneralForm({ ...generalForm, name: e.target.value.toUpperCase() })}
                placeholder="e.g. HANDLING & TRANSPORTATION LOADED CONTAINER"
                className="w-full rounded border border-slate-300 p-2 uppercase"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">HSN / SAC Code</label>
              <input
                type="text"
                required
                value={generalForm.hsnSacCode}
                onChange={(e) => setGeneralForm({ ...generalForm, hsnSacCode: e.target.value })}
                placeholder="e.g. 996719"
                className="w-full rounded border border-slate-300 p-2 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Unit</label>
              <select
                value={generalForm.unit}
                onChange={(e) => setGeneralForm({ ...generalForm, unit: e.target.value })}
                className="w-full rounded border border-slate-300 p-2 bg-white"
              >
                {UNIT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Default Rate (₹)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={generalForm.defaultRate}
                onChange={(e) => setGeneralForm({ ...generalForm, defaultRate: parseFloat(e.target.value) || 0 })}
                className="w-full rounded border border-slate-300 p-2 font-medium"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">GST Rate (%)</label>
              <input
                type="number"
                min="0"
                value={generalForm.gstRate}
                onChange={(e) => setGeneralForm({ ...generalForm, gstRate: parseFloat(e.target.value) || 0 })}
                className="w-full rounded border border-slate-300 p-2"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Description</label>
              <textarea
                rows={2}
                value={generalForm.description}
                onChange={(e) => setGeneralForm({ ...generalForm, description: e.target.value })}
                placeholder="Brief description for invoice footnotes..."
                className="w-full rounded border border-slate-300 p-2"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsGeneralModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingGeneral}
              className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#0F294A] text-white font-bold hover:bg-[#193b68] disabled:opacity-50 cursor-pointer"
            >
              {savingGeneral ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Save Default Charge</span>
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

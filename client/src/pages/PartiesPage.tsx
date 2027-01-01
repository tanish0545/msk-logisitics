import React, { useState, useEffect } from 'react';
import {
  Users,
  Search,
  Plus,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  FileText,
  Ship,
  Box,
  Eye,
  Edit,
  Trash2,
  Loader2,
  Save,
  X,
  Phone,
  Mail,
  MapPin,
  Building2,
  Tag,
  Archive,
  RotateCcw,
  AlertCircle,
} from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Party } from '../types/index';
import { Badge } from '../components/common/Badge';
import { Modal } from '../components/common/Modal';

interface PartiesPageProps {
  onSelectParty: (id: string) => void;
  onCreateInvoiceForParty: (party: Party) => void;
}

export const PartiesPage: React.FC<PartiesPageProps> = ({
  onSelectParty,
  onCreateInvoiceForParty,
}) => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const canArchive = user?.role === 'ADMIN' || user?.role === 'ACCOUNT_MANAGER';

  const [parties, setParties] = useState<Party[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ACTIVE' | 'ARCHIVED' | 'ALL'>('ACTIVE');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingParty, setEditingParty] = useState<any>(null);
  const [editSection, setEditSection] = useState<string>('all');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Archive / Permanent Delete Modal State
  const [partyActionTarget, setPartyActionTarget] = useState<Party | null>(null);
  const [archiveReason, setArchiveReason] = useState('');
  const [purgeConfirmPhrase, setPurgeConfirmPhrase] = useState('');
  const [partyActionBusy, setPartyActionBusy] = useState(false);
  const [partyActionError, setPartyActionError] = useState<string | null>(null);
  const [forceArchiveOnly, setForceArchiveOnly] = useState(false);
  const [canPurgeCancelled, setCanPurgeCancelled] = useState(false);

  // New Party Form
  const [newParty, setNewParty] = useState({
    legalName: '',
    tradeName: '',
    gstin: '',
    registeredAddress: '',
    billingAddress: '',
    city: 'Mumbai',
    state: 'Maharashtra',
    stateCode: '27',
    pincode: '400001',
    contactPerson: '',
    mobile: '',
    email: '',
    vendorCode: '',
    notes: '',
  });

  const stripRatesTag = (raw?: string | null) =>
    String(raw || '')
      .replace(/\[PARTY_RATES_START\][\s\S]*?\[PARTY_RATES_END\]/g, '')
      .replace(/\[PARTY_RATES:[\s\S]*?\]/g, '')
      .trim();

  const fetchParties = async (forceRefresh = false) => {
    setLoading(true);
    try {
      const data = await api.getParties(search, { status: statusFilter }, forceRefresh);
      setParties(data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchParties();
  }, [search, statusFilter]);

  useEffect(() => {
    const onUpdated = () => {
      fetchParties(true);
    };
    window.addEventListener('msk:parties-updated', onUpdated);
    return () => window.removeEventListener('msk:parties-updated', onUpdated);
  }, [search, statusFilter]);

  const handleCreateParty = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    if (newParty.email && newParty.email.trim()) {
      const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
      if (!emailRegex.test(newParty.email.trim())) {
        setError(`"${newParty.email.trim()}" is not a valid email address format. Please provide a valid email or leave it blank.`);
        setSaving(false);
        return;
      }
    }
    try {
      await api.createParty({
        ...newParty,
        email: newParty.email ? newParty.email.trim() : '',
      });
      setIsAddModalOpen(false);
      setNewParty({
        legalName: '',
        tradeName: '',
        gstin: '',
        registeredAddress: '',
        billingAddress: '',
        city: 'Mumbai',
        state: 'Maharashtra',
        stateCode: '27',
        pincode: '400001',
        contactPerson: '',
        mobile: '',
        email: '',
        vendorCode: '',
        notes: '',
      });
      fetchParties();
    } catch (err: any) {
      setError(err.message || 'Failed to create party');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateParty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingParty) return;
    setSaving(true);
    setError(null);
    if (editingParty.email && editingParty.email.trim()) {
      const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
      if (!emailRegex.test(editingParty.email.trim())) {
        setError(`"${editingParty.email.trim()}" is not a valid email address format. Please provide a valid email or leave it blank.`);
        setSaving(false);
        return;
      }
    }
    try {
      const payload = {
        legalName: String(editingParty.legalName || '').trim(),
        tradeName: editingParty.tradeName ? String(editingParty.tradeName).trim() : '',
        gstin: String(editingParty.gstin || '').trim().toUpperCase(),
        vendorCode: editingParty.vendorCode ? String(editingParty.vendorCode).trim() : '',
        registeredAddress: String(editingParty.registeredAddress || '').trim(),
        billingAddress: String(editingParty.billingAddress || '').trim(),
        shippingAddress: String(editingParty.shippingAddress || '').trim(),
        city: String(editingParty.city || '').trim(),
        state: String(editingParty.state || '').trim(),
        stateCode: String(editingParty.stateCode || '').trim(),
        pincode: String(editingParty.pincode || '').trim(),
        contactPerson: editingParty.contactPerson ? String(editingParty.contactPerson).trim() : '',
        mobile: editingParty.mobile ? String(editingParty.mobile).trim() : '',
        email: editingParty.email ? editingParty.email.trim() : '',
        notes: stripRatesTag(editingParty.notes),
      };
      const updated = await api.updateParty(editingParty.id, payload);
      setIsEditModalOpen(false);
      setEditingParty(null);
      setError(null);
      setParties((prev) =>
        prev.map((p) => (p.id === updated?.id ? { ...p, ...updated } : p))
      );
      setBanner({ type: 'success', text: `Saved changes to "${updated?.legalName || payload.legalName}" successfully.` });
      void fetchParties(true);
    } catch (err: any) {
      setError(err?.message || 'Failed to update party. Your changes were kept so you can retry.');
    } finally {
      setSaving(false);
    }
  };

  const openRemoveModal = (party: Party) => {
    setPartyActionTarget(party);
    setArchiveReason('');
    setPurgeConfirmPhrase('');
    setPartyActionError(null);
    const activeInvs = party.activeInvoicesCount ?? (party.invoicesCount || 0);
    const cancelledInvs = party.cancelledInvoicesCount ?? 0;
    const postedPmts = party.postedPaymentsCount ?? (party.paymentsCount || 0);
    const reversedPmts = party.reversedPaymentsCount ?? 0;
    const hasHardDeps =
      activeInvs > 0 ||
      postedPmts > 0 ||
      (party.jobsCount || 0) > 0 ||
      (party.containersCount || 0) > 0;
    const hasOnlyCancelledOrReversed = !hasHardDeps && (cancelledInvs > 0 || reversedPmts > 0);
    setForceArchiveOnly(hasHardDeps);
    setCanPurgeCancelled(hasOnlyCancelledOrReversed);
  };

  const handleArchiveParty = async () => {
    if (!partyActionTarget) return;
    setPartyActionBusy(true);
    setPartyActionError(null);
    try {
      const res = await api.archiveParty(partyActionTarget.id, archiveReason.trim() || undefined);
      const archivedId = partyActionTarget.id;
      const archivedName = partyActionTarget.legalName;
      setPartyActionTarget(null);
      setParties((prev) =>
        statusFilter === 'ACTIVE'
          ? prev.filter((p) => p.id !== archivedId)
          : prev.map((p) => (p.id === archivedId ? { ...p, isActive: false, archivedAt: new Date().toISOString() } : p))
      );
      setBanner({ type: 'success', text: res.message || `${archivedName} archived.` });
      void fetchParties(true);
    } catch (err: any) {
      setPartyActionError(err?.message || 'Failed to archive company.');
    } finally {
      setPartyActionBusy(false);
    }
  };

  const handlePermanentDeleteParty = async () => {
    if (!partyActionTarget || !isAdmin) return;
    if (canPurgeCancelled && purgeConfirmPhrase.trim().toUpperCase() !== 'DELETE') {
      setPartyActionError('Please type DELETE to confirm audited purge of cancelled/reversed test records and permanent deletion of this company.');
      return;
    }
    setPartyActionBusy(true);
    setPartyActionError(null);
    try {
      const res = await api.deleteParty(
        partyActionTarget.id,
        canPurgeCancelled
          ? { purgeCancelled: true, confirmPhrase: 'DELETE', reason: archiveReason.trim() || undefined }
          : undefined
      );
      const deletedId = partyActionTarget.id;
      const deletedName = partyActionTarget.legalName;
      setPartyActionTarget(null);
      setPurgeConfirmPhrase('');
      setParties((prev) => prev.filter((p) => p.id !== deletedId));
      setBanner({ type: 'success', text: res.message || `${deletedName} permanently deleted.` });
      void fetchParties(true);
    } catch (err: any) {
      setPartyActionError(err?.message || 'Failed to delete company.');
      if (err?.data?.canPurgeCancelledTestData) {
        setCanPurgeCancelled(true);
        setForceArchiveOnly(false);
      } else if (err?.data?.canArchive) {
        setForceArchiveOnly(true);
        setCanPurgeCancelled(false);
      }
    } finally {
      setPartyActionBusy(false);
    }
  };

  const handleRestoreParty = async (party: Party) => {
    try {
      const res = await api.restoreParty(party.id);
      await fetchParties();
      setBanner({ type: 'success', text: res.message || `${party.legalName} restored to active list.` });
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to restore party.' });
    }
  };

  const openSectionEditor = (party: Party, section: string) => {
    setError(null);
    setEditingParty({
      id: party.id,
      legalName: party.legalName || '',
      tradeName: party.tradeName || '',
      gstin: party.gstin || '',
      vendorCode: party.vendorCode || '',
      registeredAddress: party.registeredAddress || '',
      billingAddress: party.billingAddress || '',
      shippingAddress: party.shippingAddress || '',
      city: party.city || '',
      state: party.state || '',
      stateCode: party.stateCode || '',
      pincode: party.pincode || '',
      contactPerson: party.contactPerson || '',
      mobile: party.mobile || '',
      email: party.email || '',
      notes: stripRatesTag(party.notes),
      isGstVerified: Boolean(party.isGstVerified),
    });
    setEditSection(section);
    setIsEditModalOpen(true);
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-blue-600" />
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">Party Master Management</h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Maintain freight forwarders, consignees, GST credentials, billing addresses, and payment balances.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-red-700 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add New Party</span>
          </button>
        </div>
      </div>

      {/* Search and Archive Filters */}
      {banner && (
        <div
          data-testid="parties-feedback-banner"
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs font-semibold ${
            banner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="p-1 rounded hover:bg-black/5 cursor-pointer"
            aria-label="Dismiss banner"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md w-full">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search party by name, GSTIN, city, contact..."
            className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-1.5 text-xs text-slate-900 focus:outline-blue-500"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold">
            {(['ACTIVE', 'ARCHIVED', 'ALL'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                data-testid={`parties-filter-${st.toLowerCase()}`}
                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                  statusFilter === st ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {st === 'ACTIVE' ? 'Active' : st === 'ARCHIVED' ? 'Archived' : 'All'}
              </button>
            ))}
          </div>
          <div className="text-xs text-slate-500 shrink-0">
            Showing <span className="font-bold text-slate-900">{parties.length}</span> Parties
          </div>
        </div>
      </div>

      {/* Parties Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
              <tr>
                <th className="p-3.5">Party Name & Exporter Name</th>
                <th className="p-3.5">GSTIN & Status</th>
                <th className="p-3.5">Contact Person</th>
                <th className="p-3.5">Location</th>
                <th className="p-3.5 text-center">Invoices</th>
                <th className="p-3.5 text-center">Containers</th>
                <th className="p-3.5 text-right">Outstanding</th>
                <th className="p-3.5 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="text-center py-10 text-slate-400">
                    <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-blue-600" />
                    Loading parties...
                  </td>
                </tr>
              ) : parties.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center py-10 text-slate-400">
                    No parties found. Click "+ Add New Party" or search via GSTIN.
                  </td>
                </tr>
              ) : (
                parties.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="p-3.5">
                      <div className="font-bold text-slate-900 hover:text-blue-600 cursor-pointer" onClick={() => onSelectParty(p.id)}>
                        {p.legalName}
                      </div>
                      {p.tradeName && <p className="text-[11px] text-slate-500">{p.tradeName}</p>}
                    </td>
                    <td className="p-3.5">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-blue-700">{p.gstin}</span>
                        {p.isGstVerified && (
                          <span title="GST Verified via Portal">
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1 mt-0.5">
                        <Badge variant={p.gstStatus === 'Active' ? 'green' : 'amber'} size="sm">
                          {p.gstStatus}
                        </Badge>
                        {p.isActive === false && (
                          <Badge variant="red" size="sm">
                            ARCHIVED
                          </Badge>
                        )}
                        {p.hasManualOverride && (
                          <Badge variant="amber" size="sm">
                            Manually Updated
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="p-3.5">
                      <p className="font-medium text-slate-800">{p.contactPerson || 'N/A'}</p>
                      <div className="flex flex-col text-[10.5px] text-slate-500 font-mono mt-0.5 space-y-0.5">
                        {p.mobile && <span>{p.mobile}</span>}
                        {p.email && (
                          <span className="text-blue-600 truncate max-w-[170px]" title={p.email}>
                            {p.email}
                          </span>
                        )}
                        {!p.mobile && !p.email && <span>-</span>}
                      </div>
                    </td>
                    <td className="p-3.5">
                      <p className="text-slate-800">{p.city}</p>
                      <p className="text-[10px] text-slate-500">
                        {p.state} ({p.stateCode})
                      </p>
                    </td>
                    <td className="p-3.5 text-center font-bold text-slate-800">
                      {p.invoicesCount || 0}
                    </td>
                    <td className="p-3.5 text-center font-bold text-slate-800">
                      {p.containersCount || 0}
                    </td>
                    <td className="p-3.5 text-right font-bold text-rose-600">
                      ₹{(p.outstanding || 0).toLocaleString('en-IN')}
                    </td>
                    <td className="p-3.5">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          onClick={() => onSelectParty(p.id)}
                          title="View Details"
                          className="p-1 rounded text-slate-500 hover:bg-slate-100 hover:text-blue-600"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => onSelectParty(p.id)}
                          title="Party Rates & Tariff Configuration"
                          className="p-1 rounded text-slate-500 hover:bg-slate-100 hover:text-teal-600 flex items-center gap-0.5"
                        >
                          <Tag className="w-3.5 h-3.5" />
                          {p.partyCharges && p.partyCharges.length > 0 && (
                            <span className="text-[9px] font-bold text-teal-700 bg-teal-50 px-1 rounded-full">
                              {p.partyCharges.length}
                            </span>
                          )}
                        </button>
                        <button
                          onClick={() => openSectionEditor(p, 'all')}
                          title="Edit Party"
                          className="p-1 rounded text-slate-500 hover:bg-slate-100 hover:text-blue-600 cursor-pointer"
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                        {p.isActive !== false && (
                          <button
                            onClick={() => onCreateInvoiceForParty(p)}
                            title="Create Invoice"
                            className="p-1 rounded text-slate-500 hover:bg-slate-100 hover:text-emerald-600 cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {p.isActive === false && canArchive && (
                          <button
                            onClick={() => handleRestoreParty(p)}
                            title="Restore Archived Company"
                            data-testid={`restore-party-btn-${p.id}`}
                            className="p-1 rounded text-emerald-600 hover:bg-emerald-50 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {(isAdmin || (canArchive && p.isActive !== false)) && (
                          <button
                            onClick={() => openRemoveModal(p)}
                            title={
                              p.isActive === false
                                ? (isAdmin ? 'Permanently Delete Archived Company' : 'Archived Company')
                                : (isAdmin ? 'Archive / Deactivate or Delete Company' : 'Archive / Deactivate Company')
                            }
                            data-testid={`delete-party-btn-${p.id}`}
                            className="p-1 rounded text-slate-500 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                          >
                            {isAdmin && ((p.activeInvoicesCount ?? (p.invoicesCount || 0)) === 0 && (p.postedPaymentsCount ?? (p.paymentsCount || 0)) === 0 && (p.jobsCount || 0) === 0 && (p.containersCount || 0) === 0) ? (
                              <Trash2 className="w-3.5 h-3.5" />
                            ) : (
                              <Archive className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Party Modal */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title="Add New Party to Master"
        subtitle="Register customer details, GST credentials, and billing terms"
        maxWidth="3xl"
      >
        <form onSubmit={handleCreateParty} className="space-y-4 text-xs">
          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Party Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={newParty.legalName}
                onChange={(e) => setNewParty({ ...newParty, legalName: e.target.value })}
                placeholder="e.g. MSK Logistics"
                className="w-full rounded border border-slate-300 p-2 text-xs"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Exporter Name</label>
              <input
                type="text"
                value={newParty.tradeName}
                onChange={(e) => setNewParty({ ...newParty, tradeName: e.target.value })}
                placeholder="e.g. MSK Logistics Exporter"
                className="w-full rounded border border-slate-300 p-2 text-xs"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">
                GSTIN <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={15}
                value={newParty.gstin}
                onChange={(e) => {
                  const g = e.target.value.toUpperCase();
                  setNewParty({
                    ...newParty,
                    gstin: g,
                    stateCode: g.length >= 2 ? g.substring(0, 2) : newParty.stateCode,
                  });
                }}
                placeholder="e.g. 27AABCG6715G2ZO"
                className="w-full rounded border border-slate-300 p-2 text-xs font-mono uppercase"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Vendor Code</label>
              <input
                type="text"
                value={newParty.vendorCode}
                onChange={(e) => setNewParty({ ...newParty, vendorCode: e.target.value })}
                placeholder="e.g. VND-GML-09"
                className="w-full rounded border border-slate-300 p-2 text-xs"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">
                Registered Address <span className="text-rose-500">*</span>
              </label>
              <textarea
                required
                rows={2}
                value={newParty.registeredAddress}
                onChange={(e) =>
                  setNewParty({
                    ...newParty,
                    registeredAddress: e.target.value,
                    billingAddress: e.target.value,
                  })
                }
                placeholder="Complete official address with building and street..."
                className="w-full rounded border border-slate-300 p-2 text-xs"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">City</label>
              <input
                type="text"
                value={newParty.city}
                onChange={(e) => setNewParty({ ...newParty, city: e.target.value })}
                className="w-full rounded border border-slate-300 p-2 text-xs"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">State</label>
              <input
                type="text"
                value={newParty.state}
                onChange={(e) => setNewParty({ ...newParty, state: e.target.value })}
                className="w-full rounded border border-slate-300 p-2 text-xs"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">State Code</label>
              <input
                type="text"
                value={newParty.stateCode}
                onChange={(e) => setNewParty({ ...newParty, stateCode: e.target.value })}
                className="w-full rounded border border-slate-300 p-2 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Pincode</label>
              <input
                type="text"
                value={newParty.pincode}
                onChange={(e) => setNewParty({ ...newParty, pincode: e.target.value })}
                className="w-full rounded border border-slate-300 p-2 text-xs font-mono"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Contact Person</label>
              <input
                type="text"
                value={newParty.contactPerson}
                onChange={(e) => setNewParty({ ...newParty, contactPerson: e.target.value })}
                placeholder="e.g. Sanjay Varma"
                className="w-full rounded border border-slate-300 p-2 text-xs"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Mobile</label>
              <input
                type="text"
                value={newParty.mobile}
                onChange={(e) => setNewParty({ ...newParty, mobile: e.target.value })}
                placeholder="+91 98200 12345"
                className="w-full rounded border border-slate-300 p-2 text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Email ID</label>
              <input
                type="email"
                value={newParty.email}
                onChange={(e) => setNewParty({ ...newParty, email: e.target.value })}
                placeholder="e.g. accounts@clientcompany.com"
                className="w-full rounded border border-slate-300 p-2 text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsAddModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-red-600 text-white font-bold hover:bg-red-700 disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Save Party</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Party Modal */}
      {editingParty && (
        <Modal
          isOpen={isEditModalOpen}
          onClose={() => setIsEditModalOpen(false)}
          title={`Edit Party: ${editingParty.legalName}`}
          subtitle="Modifications will update system records and be logged in the audit trail"
          maxWidth="3xl"
        >
          <form onSubmit={handleUpdateParty} className="space-y-4 text-xs">
            {error && (
              <div
                data-testid="edit-party-error"
                className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2 font-medium"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}
            {editingParty.isGstVerified && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-900 text-xs flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  This party is GST Verified. Manual edits will be recorded with a <strong>"Manually Updated"</strong> status tag.
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Party Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={editingParty.legalName}
                  onChange={(e) => setEditingParty({ ...editingParty, legalName: e.target.value })}
                  placeholder="e.g. MSK Logistics"
                  className="w-full rounded border border-slate-300 p-2 text-xs"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Exporter Name</label>
                <input
                  type="text"
                  value={editingParty.tradeName || ''}
                  onChange={(e) => setEditingParty({ ...editingParty, tradeName: e.target.value })}
                  placeholder="e.g. MSK Logistics Exporter"
                  className="w-full rounded border border-slate-300 p-2 text-xs"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">GSTIN</label>
                <input
                  type="text"
                  required
                  value={editingParty.gstin}
                  onChange={(e) => setEditingParty({ ...editingParty, gstin: e.target.value.toUpperCase() })}
                  className="w-full rounded border border-slate-300 p-2 text-xs font-mono uppercase"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Vendor Code</label>
                <input
                  type="text"
                  value={editingParty.vendorCode || ''}
                  onChange={(e) => setEditingParty({ ...editingParty, vendorCode: e.target.value })}
                  className="w-full rounded border border-slate-300 p-2 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Registered Address</label>
                <textarea
                  rows={2}
                  value={editingParty.registeredAddress || ''}
                  onChange={(e) => setEditingParty({ ...editingParty, registeredAddress: e.target.value })}
                  className="w-full rounded border border-slate-300 p-2 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Billing Address</label>
                <textarea
                  rows={2}
                  value={editingParty.billingAddress || ''}
                  onChange={(e) => setEditingParty({ ...editingParty, billingAddress: e.target.value })}
                  className="w-full rounded border border-slate-300 p-2 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Shipping / Delivery Yard Address</label>
                <textarea
                  rows={2}
                  value={editingParty.shippingAddress || ''}
                  onChange={(e) => setEditingParty({ ...editingParty, shippingAddress: e.target.value })}
                  className="w-full rounded border border-slate-300 p-2 text-xs"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">City</label>
                <input
                  type="text"
                  value={editingParty.city || ''}
                  onChange={(e) => setEditingParty({ ...editingParty, city: e.target.value })}
                  className="w-full rounded border border-slate-300 p-2 text-xs"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">State</label>
                <input
                  type="text"
                  value={editingParty.state || ''}
                  onChange={(e) => setEditingParty({ ...editingParty, state: e.target.value })}
                  className="w-full rounded border border-slate-300 p-2 text-xs"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">State Code</label>
                <input
                  type="text"
                  value={editingParty.stateCode || ''}
                  onChange={(e) => setEditingParty({ ...editingParty, stateCode: e.target.value })}
                  className="w-full rounded border border-slate-300 p-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Pincode</label>
                <input
                  type="text"
                  value={editingParty.pincode || ''}
                  onChange={(e) => setEditingParty({ ...editingParty, pincode: e.target.value })}
                  className="w-full rounded border border-slate-300 p-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Contact Person</label>
                <input
                  type="text"
                  value={editingParty.contactPerson || ''}
                  onChange={(e) => setEditingParty({ ...editingParty, contactPerson: e.target.value })}
                  className="w-full rounded border border-slate-300 p-2 text-xs"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Mobile</label>
                <input
                  type="text"
                  value={editingParty.mobile || ''}
                  onChange={(e) => setEditingParty({ ...editingParty, mobile: e.target.value })}
                  className="w-full rounded border border-slate-300 p-2 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Email ID</label>
                <input
                  type="email"
                  value={editingParty.email || ''}
                  onChange={(e) => setEditingParty({ ...editingParty, email: e.target.value })}
                  placeholder="e.g. accounts@clientcompany.com"
                  className="w-full rounded border border-slate-300 p-2 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={editingParty.notes || ''}
                  onChange={(e) => setEditingParty({ ...editingParty, notes: e.target.value })}
                  placeholder="Credit period, special handling instructions, or internal notes..."
                  className="w-full rounded border border-slate-300 p-2 text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsEditModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-red-600 text-white font-bold hover:bg-red-700 disabled:opacity-50"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>Save Changes</span>
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Archive / Permanent Delete Company Confirmation Modal */}
      {partyActionTarget && (
        <Modal
          isOpen={Boolean(partyActionTarget)}
          onClose={() => !partyActionBusy && setPartyActionTarget(null)}
          title={forceArchiveOnly || !isAdmin ? `Archive ${partyActionTarget.legalName}` : `Manage / Delete ${partyActionTarget.legalName}`}
          subtitle="Historical invoices, payments, jobs, and audit logs are always preserved."
          maxWidth="md"
        >
          <div className="space-y-4 text-xs">
            {partyActionError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{partyActionError}</span>
              </div>
            )}

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500">GSTIN:</span>
                <span className="font-mono font-bold text-slate-900">{partyActionTarget.gstin}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Status:</span>
                <span className="font-semibold text-slate-800">{partyActionTarget.isActive === false ? 'Archived / Deactivated' : 'Active'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Active Invoices / Posted Payments:</span>
                <span className="font-semibold text-slate-800">
                  {partyActionTarget.activeInvoicesCount ?? (partyActionTarget.invoicesCount || 0)} · {partyActionTarget.postedPaymentsCount ?? (partyActionTarget.paymentsCount || 0)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Cancelled Invoices / Reversed Payments:</span>
                <span className="font-semibold text-slate-800">
                  {partyActionTarget.cancelledInvoicesCount ?? 0} · {partyActionTarget.reversedPaymentsCount ?? 0}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Jobs / Containers / Linked Exporters:</span>
                <span className="font-semibold text-slate-800">
                  {partyActionTarget.jobsCount || 0} · {partyActionTarget.containersCount || 0} · {partyActionTarget.exportersCount || 0}
                </span>
              </div>
            </div>

            {forceArchiveOnly ? (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900">
                Permanent deletion is locked because active/finalized financial records, jobs, or containers reference this company. You can{' '}
                <strong>Archive / Deactivate</strong> it to hide it from active selection lists while preserving all past invoices and ledgers intact.
              </div>
            ) : canPurgeCancelled ? (
              <div className="space-y-2.5 p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-950">
                <p>
                  This company has <strong>no active/finalized invoices, posted payments, jobs, or containers</strong> — only{' '}
                  <strong>{partyActionTarget.cancelledInvoicesCount || 0} cancelled invoice(s)</strong> and{' '}
                  <strong>{partyActionTarget.reversedPaymentsCount || 0} reversed payment(s)</strong>.
                  {(partyActionTarget.exportersCount || 0) > 0 && ' Linked exporters will be safely unlinked (not deleted).'}
                </p>
                <p className="text-[11px] text-amber-900">
                  An authorized Administrator can purge those cancelled/reversed test records and permanently delete this company (a full audit snapshot is preserved), or archive it instead.
                </p>
                {isAdmin && (
                  <div>
                    <label className="block font-bold text-rose-800 mb-1">Type DELETE to confirm permanent purge</label>
                    <input
                      type="text"
                      value={purgeConfirmPhrase}
                      onChange={(e) => setPurgeConfirmPhrase(e.target.value)}
                      placeholder="DELETE"
                      data-testid="purge-confirm-input"
                      className="w-full rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-mono uppercase"
                    />
                  </div>
                )}
              </div>
            ) : (
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-slate-700">
                No linked invoices, jobs, containers, or payments exist.{' '}
                {(partyActionTarget.exportersCount || 0) > 0 && 'Linked exporters will be safely unlinked (not deleted). '}
                {isAdmin
                  ? (partyActionTarget.isActive === false
                      ? 'This archived company is eligible for permanent deletion or restoration.'
                      : 'You may Archive / Deactivate it or Permanently Delete it.')
                  : 'You may Archive / Deactivate this company.'}
              </div>
            )}

            {canArchive && (
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {partyActionTarget.isActive === false ? 'Deletion Reason (Optional)' : 'Archive / Deletion Reason (Optional)'}
                </label>
                <input
                  type="text"
                  value={archiveReason}
                  onChange={(e) => setArchiveReason(e.target.value)}
                  placeholder="e.g. Test record cleanup, duplicate company profile..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                disabled={partyActionBusy}
                onClick={() => setPartyActionTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold cursor-pointer"
              >
                Cancel
              </button>
              {partyActionTarget.isActive === false && canArchive && (
                <button
                  type="button"
                  disabled={partyActionBusy}
                  onClick={async () => {
                    setPartyActionBusy(true);
                    try {
                      await handleRestoreParty(partyActionTarget);
                      setPartyActionTarget(null);
                    } finally {
                      setPartyActionBusy(false);
                    }
                  }}
                  data-testid="modal-restore-party-btn"
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Restore Company</span>
                </button>
              )}
              {partyActionTarget.isActive !== false && canArchive && (
                <button
                  type="button"
                  disabled={partyActionBusy}
                  onClick={handleArchiveParty}
                  data-testid="confirm-archive-party-btn"
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold disabled:opacity-50 cursor-pointer"
                >
                  {partyActionBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Archive className="w-3.5 h-3.5" />}
                  <span>Archive / Deactivate</span>
                </button>
              )}
              {isAdmin && !forceArchiveOnly && (
                <button
                  type="button"
                  disabled={partyActionBusy || (canPurgeCancelled && purgeConfirmPhrase.trim().toUpperCase() !== 'DELETE')}
                  onClick={handlePermanentDeleteParty}
                  data-testid="confirm-delete-party-btn"
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold disabled:opacity-50 cursor-pointer"
                >
                  {partyActionBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                  <span>{canPurgeCancelled ? 'Purge & Delete Permanently' : 'Delete Permanently'}</span>
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};

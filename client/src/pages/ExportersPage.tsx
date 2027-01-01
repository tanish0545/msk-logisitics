import React, { useState, useEffect, useMemo } from 'react';
import { Truck, Plus, Search, Edit, Trash2, Loader2, Save, Archive, RotateCcw, Building2 } from 'lucide-react';
import { api } from '../services/api';
import { Exporter, Party } from '../types/index';
import { Modal } from '../components/common/Modal';
import { Badge } from '../components/common/Badge';
import { SearchablePartySelect } from '../components/common/SearchablePartySelect';
import { useAuth } from '../context/AuthContext';

export const ExportersPage: React.FC = () => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const canArchive = isAdmin || user?.role === 'ACCOUNT_MANAGER';

  const [exporters, setExporters] = useState<Exporter[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ACTIVE' | 'ARCHIVED' | 'ALL'>('ACTIVE');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [formData, setFormData] = useState<any>({
    id: '',
    name: '',
    partyId: '',
    gstin: '',
    iecCode: '',
    address: '',
    city: 'Navi Mumbai',
    state: 'Maharashtra',
    stateCode: '27',
    pincode: '410208',
    contactPerson: '',
    phone: '',
    email: '',
    notes: '',
  });

  const fetchExporters = async (forceRefresh = false) => {
    setLoading(true);
    try {
      const [expList, pList] = await Promise.all([
        api.getExporters({ status: statusFilter }, forceRefresh),
        api.getParties(undefined, { status: 'ACTIVE' }, forceRefresh),
      ]);
      setExporters(Array.isArray(expList) ? expList : []);
      setParties(Array.isArray(pList) ? pList : []);
    } catch (e: any) {
      setFeedback({ type: 'error', text: e?.message || 'Failed to load exporters.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchExporters(true);
  }, [statusFilter]);

  useEffect(() => {
    const onPartiesUpdated = () => {
      api.getParties(undefined, { status: 'ACTIVE' }, true).then(setParties).catch(() => {});
      fetchExporters(true);
    };
    const onExportersUpdated = () => {
      fetchExporters(true);
    };
    window.addEventListener('msk:parties-updated', onPartiesUpdated);
    window.addEventListener('msk:exporters-updated', onExportersUpdated);
    return () => {
      window.removeEventListener('msk:parties-updated', onPartiesUpdated);
      window.removeEventListener('msk:exporters-updated', onExportersUpdated);
    };
  }, [statusFilter]);

  const filteredExporters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return exporters;
    return exporters.filter(
      (exp) =>
        (exp.name || '').toLowerCase().includes(q) ||
        (exp.iecCode || '').toLowerCase().includes(q) ||
        (exp.gstin || '').toLowerCase().includes(q) ||
        (exp.party?.legalName || '').toLowerCase().includes(q) ||
        (exp.party?.gstin || '').toLowerCase().includes(q) ||
        (exp.city || '').toLowerCase().includes(q)
    );
  }, [exporters, searchQuery]);

  const handleOpenAdd = () => {
    setIsEditing(false);
    setFormData({
      id: '',
      name: '',
      partyId: '',
      gstin: '',
      iecCode: '',
      address: '',
      city: 'Navi Mumbai',
      state: 'Maharashtra',
      stateCode: '27',
      pincode: '410208',
      contactPerson: '',
      phone: '',
      email: '',
      notes: '',
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (exp: Exporter) => {
    setIsEditing(true);
    setFormData({
      ...exp,
      partyId: exp.partyId || '',
      gstin: exp.gstin || '',
      iecCode: exp.iecCode || '',
      address: exp.address || '',
      city: exp.city || '',
      state: exp.state || '',
      stateCode: exp.stateCode || '',
      pincode: exp.pincode || '',
      contactPerson: exp.contactPerson || '',
      phone: exp.phone || '',
      email: exp.email || '',
      notes: exp.notes || '',
    });
    setIsModalOpen(true);
  };

  const handleSelectParty = (partyId: string, party?: Party | null) => {
    setFormData((prev: any) => ({
      ...prev,
      partyId,
      // Auto-populate blank exporter fields from linked party to avoid duplicate entry
      gstin: prev.gstin || party?.gstin || '',
      address: prev.address || party?.billingAddress || party?.registeredAddress || '',
      city: prev.city || party?.city || '',
      state: prev.state || party?.state || '',
      stateCode: prev.stateCode || party?.stateCode || '',
      pincode: prev.pincode || party?.pincode || '',
      contactPerson: prev.contactPerson || party?.contactPerson || '',
      phone: prev.phone || party?.mobile || '',
      email: prev.email || party?.email || '',
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const payload = { ...formData, partyId: formData.partyId || null };
      if (isEditing) {
        await api.updateExporter(formData.id, payload);
        setFeedback({ type: 'success', text: `Updated exporter "${formData.name}".` });
      } else {
        await api.createExporter(payload);
        setFeedback({ type: 'success', text: `Created exporter "${formData.name}".` });
      }
      setIsModalOpen(false);
      fetchExporters(true);
    } catch (err: any) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async (exp: Exporter) => {
    if (!window.confirm(`Archive / deactivate exporter "${exp.name}"? Linked historical records remain intact.`)) return;
    try {
      await api.archiveExporter(exp.id);
      setFeedback({ type: 'success', text: `Archived exporter "${exp.name}".` });
      fetchExporters(true);
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handleRestore = async (exp: Exporter) => {
    try {
      await api.restoreExporter(exp.id);
      setFeedback({ type: 'success', text: `Restored exporter "${exp.name}" to active list.` });
      fetchExporters(true);
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handleDelete = async (exp: Exporter) => {
    if (!window.confirm(`Permanently delete unused exporter "${exp.name}"?`)) return;
    try {
      await api.deleteExporter(exp.id);
      setFeedback({ type: 'success', text: `Permanently deleted exporter "${exp.name}".` });
      fetchExporters(true);
    } catch (err: any) {
      alert(err.message);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <Truck className="w-5 h-5 text-blue-600" />
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">Exporters Master</h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Maintain consignees, cargo manufacturers, linked parties, Import Export Codes (IEC), and shipping bill contacts.
          </p>
        </div>
        <button
          onClick={handleOpenAdd}
          className="flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-red-700 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Exporter</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`px-4 py-2.5 rounded-lg border text-xs font-medium flex items-center justify-between ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-xs underline ml-3">Dismiss</button>
        </div>
      )}

      {/* Search & Status Filter */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search exporter name, linked party, IEC or GSTIN..."
            className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-2 text-xs"
          />
        </div>
        <div className="flex items-center gap-1.5">
          {(['ACTIVE', 'ARCHIVED', 'ALL'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                statusFilter === st
                  ? 'bg-[#0F294A] text-white border-[#0F294A]'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {st === 'ACTIVE' ? 'Active' : st === 'ARCHIVED' ? 'Archived' : 'All'}
            </button>
          ))}
        </div>
      </div>

      {/* Exporters Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
              <tr>
                <th className="p-3.5">Exporter Name</th>
                <th className="p-3.5">Linked Party</th>
                <th className="p-3.5">IEC Code</th>
                <th className="p-3.5">GSTIN</th>
                <th className="p-3.5">Location</th>
                <th className="p-3.5">Contact</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="text-center py-10 text-slate-400">
                    <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-blue-600" />
                    Loading exporters...
                  </td>
                </tr>
              ) : filteredExporters.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center py-10 text-slate-400">
                    No exporters found. Click "+ Add Exporter" to add one.
                  </td>
                </tr>
              ) : (
                filteredExporters.map((exp) => {
                  const isArchived = exp.isActive === false;
                  const linkCount =
                    (exp._count?.jobs || 0) +
                    (exp._count?.containers || 0) +
                    (exp._count?.invoices || 0) +
                    (exp._count?.dataEntryRecords || 0);
                  return (
                    <tr key={exp.id} className={`hover:bg-slate-50/70 ${isArchived ? 'opacity-65 bg-slate-50/40' : ''}`}>
                      <td className="p-3.5 font-bold text-slate-900">{exp.name}</td>
                      <td className="p-3.5">
                        {exp.party ? (
                          <div className="flex items-start gap-1.5">
                            <Building2 className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-800 truncate max-w-[180px]">{exp.party.legalName}</p>
                              <p className="text-[10px] font-mono text-slate-500">{exp.party.gstin}</p>
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400 italic">Not linked</span>
                        )}
                      </td>
                      <td className="p-3.5 font-mono font-semibold text-blue-700">{exp.iecCode || '—'}</td>
                      <td className="p-3.5 font-mono text-slate-600">{exp.gstin || '—'}</td>
                      <td className="p-3.5 text-slate-600">
                        {[exp.city, exp.state].filter(Boolean).join(', ') || '—'}
                      </td>
                      <td className="p-3.5">
                        <p className="font-medium text-slate-800">{exp.contactPerson || '—'}</p>
                        {exp.phone && <p className="text-[10px] text-slate-400 font-mono">{exp.phone}</p>}
                      </td>
                      <td className="p-3.5">
                        <Badge variant={isArchived ? 'slate' : 'green'} size="sm">
                          {isArchived ? 'Archived' : 'Active'}
                        </Badge>
                      </td>
                      <td className="p-3.5 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={() => handleOpenEdit(exp)}
                            title="Edit Exporter"
                            className="p-1.5 rounded text-slate-500 hover:bg-slate-100 hover:text-blue-600 cursor-pointer"
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                          {canArchive && !isArchived && (
                            <button
                              onClick={() => handleArchive(exp)}
                              title="Archive / Deactivate Exporter"
                              className="p-1.5 rounded text-slate-500 hover:bg-amber-50 hover:text-amber-700 cursor-pointer"
                            >
                              <Archive className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canArchive && isArchived && (
                            <button
                              onClick={() => handleRestore(exp)}
                              title="Restore Exporter"
                              className="p-1.5 rounded text-slate-500 hover:bg-emerald-50 hover:text-emerald-700 cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {isAdmin && linkCount === 0 && (
                            <button
                              onClick={() => handleDelete(exp)}
                              title="Delete Unused Exporter Permanently"
                              className="p-1.5 rounded text-slate-500 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Exporter Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={isEditing ? `Edit Exporter: ${formData.name}` : 'Add Exporter'}
        maxWidth="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <SearchablePartySelect
            label="Linked Party / Customer"
            optional={true}
            value={formData.partyId || ''}
            parties={parties}
            onChange={handleSelectParty}
            emptyOptionLabel="— No linked party (Standalone Exporter) —"
          />

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Exporter Name <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="w-full rounded border border-slate-300 p-2"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">IEC Code</label>
              <input
                type="text"
                value={formData.iecCode}
                onChange={(e) => setFormData({ ...formData, iecCode: e.target.value.toUpperCase() })}
                className="w-full rounded border border-slate-300 p-2 font-mono uppercase"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">GSTIN</label>
              <input
                type="text"
                value={formData.gstin}
                onChange={(e) => setFormData({ ...formData, gstin: e.target.value.toUpperCase() })}
                className="w-full rounded border border-slate-300 p-2 font-mono uppercase"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Registered Address</label>
            <input
              type="text"
              value={formData.address}
              onChange={(e) => setFormData({ ...formData, address: e.target.value })}
              className="w-full rounded border border-slate-300 p-2"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Contact Person</label>
              <input
                type="text"
                value={formData.contactPerson}
                onChange={(e) => setFormData({ ...formData, contactPerson: e.target.value })}
                className="w-full rounded border border-slate-300 p-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Phone</label>
              <input
                type="text"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                className="w-full rounded border border-slate-300 p-2"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 text-white font-bold hover:bg-red-700"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Save Exporter</span>
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Search, Plus, X, Building2, Check, Loader2, ChevronDown } from 'lucide-react';
import { api } from '../../services/api';
import { Party } from '../../types/index';

interface SearchablePartySelectProps {
  value: string;
  onChange: (partyId: string, party?: Party | null) => void;
  parties?: Party[];
  label?: string;
  optional?: boolean;
  placeholder?: string;
  allowQuickCreate?: boolean;
  className?: string;
  disabled?: boolean;
  emptyOptionLabel?: string;
}

const GST_STATE_MAP: Record<string, string> = {
  '27': 'Maharashtra',
  '24': 'Gujarat',
  '07': 'Delhi',
  '29': 'Karnataka',
  '33': 'Tamil Nadu',
  '36': 'Telangana',
  '19': 'West Bengal',
  '09': 'Uttar Pradesh',
  '08': 'Rajasthan',
  '06': 'Haryana',
};

export const SearchablePartySelect: React.FC<SearchablePartySelectProps> = ({
  value,
  onChange,
  parties: externalParties,
  label = 'Party / Customer',
  optional = true,
  placeholder = 'Select or search party by name / GSTIN...',
  allowQuickCreate = true,
  className = '',
  disabled = false,
  emptyOptionLabel = '— None / Manual Entry —',
}) => {
  const [internalParties, setInternalParties] = useState<Party[]>(externalParties || []);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [loadingList, setLoadingList] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [newParty, setNewParty] = useState({
    legalName: '',
    gstin: '',
    registeredAddress: '',
    city: 'Navi Mumbai',
    state: 'Maharashtra',
    stateCode: '27',
    pincode: '400614',
    email: '',
    mobile: '',
  });
  const wrapRef = useRef<HTMLDivElement>(null);

  const loadParties = async (forceRefresh = false) => {
    setLoadingList(true);
    try {
      const list = await api.getParties(undefined, { status: 'ACTIVE' }, forceRefresh);
      setInternalParties(Array.isArray(list) ? list : []);
    } catch {
      // keep existing list
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    if (externalParties && externalParties.length > 0) {
      setInternalParties(externalParties.filter((p) => p.isActive !== false));
    }
  }, [externalParties]);

  useEffect(() => {
    if (!externalParties || externalParties.length === 0) {
      void loadParties(false);
    }
    const onUpdated = () => {
      void loadParties(true);
    };
    window.addEventListener('msk:parties-updated', onUpdated);
    return () => window.removeEventListener('msk:parties-updated', onUpdated);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  const activeParties = useMemo(() => {
    return internalParties.filter((p) => p.isActive !== false);
  }, [internalParties]);

  const selectedParty = useMemo(
    () => activeParties.find((p) => p.id === value) || null,
    [activeParties, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return activeParties;
    return activeParties.filter(
      (p) =>
        (p.legalName || '').toLowerCase().includes(q) ||
        (p.tradeName || '').toLowerCase().includes(q) ||
        (p.gstin || '').toLowerCase().includes(q) ||
        (p.city || '').toLowerCase().includes(q)
    );
  }, [activeParties, query]);

  const handleQuickCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const legalName = newParty.legalName.trim();
    if (!legalName) {
      setCreateError('Legal Party Name is required.');
      return;
    }
    const gstin = newParty.gstin.trim().toUpperCase();
    const stateCode = gstin.length >= 2 && /^\d{2}/.test(gstin) ? gstin.slice(0, 2) : newParty.stateCode || '27';
    const state = GST_STATE_MAP[stateCode] || newParty.state || 'Maharashtra';

    setCreating(true);
    setCreateError(null);
    try {
      const created = await api.createParty({
        legalName,
        gstin: gstin || `URP-${Date.now().toString().slice(-6)}`,
        registeredAddress: newParty.registeredAddress.trim() || 'Not specified',
        billingAddress: newParty.registeredAddress.trim() || 'Not specified',
        city: newParty.city.trim() || 'Navi Mumbai',
        state,
        stateCode,
        pincode: newParty.pincode.trim() || '400614',
        email: newParty.email.trim() || undefined,
        mobile: newParty.mobile.trim() || undefined,
      });
      setInternalParties((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
      onChange(created.id, created);
      setShowCreate(false);
      setOpen(false);
      setQuery('');
      setNewParty({
        legalName: '',
        gstin: '',
        registeredAddress: '',
        city: 'Navi Mumbai',
        state: 'Maharashtra',
        stateCode: '27',
        pincode: '400614',
        email: '',
        mobile: '',
      });
    } catch (err: any) {
      setCreateError(err?.message || 'Unable to create party.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className={`relative ${className}`} ref={wrapRef}>
      {label && (
        <label className="block font-medium text-slate-700 mb-1 text-xs">
          {label}{' '}
          {optional ? (
            <span className="text-[10px] font-normal text-slate-400">(Optional)</span>
          ) : (
            <span className="text-rose-500">*</span>
          )}
        </label>
      )}

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            setOpen((v) => !v);
            if (!open && activeParties.length === 0) void loadParties(true);
          }}
          className="w-full flex items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-left text-xs hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500 disabled:opacity-50"
        >
          <span className="flex items-center gap-2 min-w-0 truncate">
            <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            {selectedParty ? (
              <span className="truncate">
                <span className="font-semibold text-slate-900">{selectedParty.legalName}</span>
                {selectedParty.gstin && (
                  <span className="ml-1.5 text-[10px] font-mono text-slate-500">({selectedParty.gstin})</span>
                )}
              </span>
            ) : (
              <span className="text-slate-400 truncate">{placeholder}</span>
            )}
          </span>
          <span className="flex items-center gap-1 shrink-0">
            {optional && value && !disabled && (
              <span
                role="button"
                tabIndex={0}
                onClick={(e) => {
                  e.stopPropagation();
                  onChange('', null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.stopPropagation();
                    onChange('', null);
                  }
                }}
                title="Clear selected party"
                className="p-0.5 rounded hover:bg-slate-200 text-slate-400 hover:text-slate-700"
              >
                <X className="w-3 h-3" />
              </span>
            )}
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </span>
        </button>

        {allowQuickCreate && !disabled && (
          <button
            type="button"
            onClick={() => {
              setCreateError(null);
              setShowCreate((v) => !v);
              setOpen(false);
            }}
            title="Quick-create a new Party"
            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 text-[11px] font-bold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">New</span>
          </button>
        )}
      </div>

      {open && (
        <div className="absolute z-50 mt-1 w-full rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
          <div className="p-2 border-b border-slate-100 bg-slate-50 flex items-center gap-2">
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search party name or GSTIN..."
              className="w-full bg-transparent text-xs outline-none text-slate-800 placeholder-slate-400"
            />
            {loadingList && <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 shrink-0" />}
          </div>
          <div className="max-h-56 overflow-y-auto divide-y divide-slate-50 text-xs">
            {optional && (
              <button
                type="button"
                onClick={() => {
                  onChange('', null);
                  setOpen(false);
                }}
                className="w-full px-3 py-2 text-left text-slate-500 hover:bg-slate-50 flex items-center justify-between"
              >
                <span>{emptyOptionLabel}</span>
                {!value && <Check className="w-3.5 h-3.5 text-emerald-600" />}
              </button>
            )}
            {filtered.length === 0 ? (
              <div className="px-3 py-4 text-center text-slate-400">
                No matching active parties.
              </div>
            ) : (
              filtered.map((p) => {
                const isSelected = p.id === value;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      onChange(p.id, p);
                      setOpen(false);
                      setQuery('');
                    }}
                    className={`w-full px-3 py-2 text-left hover:bg-blue-50/70 flex items-center justify-between gap-2 ${
                      isSelected ? 'bg-blue-50 text-blue-900' : 'text-slate-800'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{p.legalName}</p>
                      <p className="text-[10px] font-mono text-slate-500 truncate">
                        {p.gstin || 'No GSTIN'} {p.city ? `· ${p.city}` : ''}
                      </p>
                    </div>
                    {isSelected && <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}

      {showCreate && (
        <div className="mt-2 p-3 rounded-xl border border-blue-200 bg-blue-50/40 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-bold text-blue-900">Quick-Create Party</span>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="text-slate-400 hover:text-slate-700"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {createError && (
            <div className="p-2 rounded bg-rose-50 border border-rose-200 text-rose-700 text-[11px]">
              {createError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              placeholder="Party Legal Name *"
              value={newParty.legalName}
              onChange={(e) => setNewParty({ ...newParty, legalName: e.target.value })}
              className="rounded border border-slate-300 bg-white px-2.5 py-1.5"
            />
            <input
              type="text"
              placeholder="GSTIN (Optional)"
              value={newParty.gstin}
              onChange={(e) => {
                const g = e.target.value.toUpperCase();
                setNewParty({
                  ...newParty,
                  gstin: g,
                  stateCode: g.length >= 2 && /^\d{2}/.test(g) ? g.slice(0, 2) : newParty.stateCode,
                });
              }}
              className="rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono uppercase"
            />
            <input
              type="text"
              placeholder="Email (Optional)"
              value={newParty.email}
              onChange={(e) => setNewParty({ ...newParty, email: e.target.value })}
              className="rounded border border-slate-300 bg-white px-2.5 py-1.5"
            />
            <input
              type="text"
              placeholder="Mobile (Optional)"
              value={newParty.mobile}
              onChange={(e) => setNewParty({ ...newParty, mobile: e.target.value })}
              className="rounded border border-slate-300 bg-white px-2.5 py-1.5"
            />
            <input
              type="text"
              placeholder="Address (Optional)"
              value={newParty.registeredAddress}
              onChange={(e) => setNewParty({ ...newParty, registeredAddress: e.target.value })}
              className="sm:col-span-2 rounded border border-slate-300 bg-white px-2.5 py-1.5"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-600"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={creating}
              onClick={handleQuickCreate}
              className="inline-flex items-center gap-1 px-3 py-1 rounded bg-blue-600 text-white font-bold hover:bg-blue-700 disabled:opacity-50"
            >
              {creating && <Loader2 className="w-3 h-3 animate-spin" />}
              Create &amp; Select
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

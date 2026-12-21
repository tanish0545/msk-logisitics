import React, { useEffect, useState } from 'react';
import { Plus, Check, X } from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';

export interface BillTypeOptionItem {
  id: string;
  label: string;
  normalizedKey: string;
  isDefault: boolean;
  isActive: boolean;
}

interface BillTypeSelectProps {
  value: string;
  onChange: (value: string) => void;
  testId?: string;
}

const FALLBACK_DEFAULTS: BillTypeOptionItem[] = [
  { id: 'bt-default-docks-stuff', label: 'Docks stuff', normalizedKey: 'docks stuff', isDefault: true, isActive: true },
  { id: 'bt-default-buffer', label: 'Buffer', normalizedKey: 'buffer', isDefault: true, isActive: true },
  { id: 'bt-default-on-wheel', label: 'On wheel', normalizedKey: 'on wheel', isDefault: true, isActive: true },
];

export const BillTypeSelect: React.FC<BillTypeSelectProps> = ({
  value,
  onChange,
  testId = 'ht-bill-type-select',
}) => {
  const { user } = useAuth();
  const canAddCustom = user?.role === 'ADMIN' || user?.role === 'ACCOUNT_MANAGER';

  const [options, setOptions] = useState<BillTypeOptionItem[]>(FALLBACK_DEFAULTS);
  const [addingCustom, setAddingCustom] = useState(false);
  const [customInput, setCustomInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .getBillTypes()
      .then((res) => {
        if (!active || !Array.isArray(res) || res.length === 0) return;
        setOptions(res);
      })
      .catch(() => {
        // Keep fallback defaults if offline
      });
    return () => {
      active = false;
    };
  }, []);

  const trimmedVal = String(value || '').trim();
  const hasHistoricalOption =
    Boolean(trimmedVal) &&
    !options.some((o) => o.label.toLowerCase() === trimmedVal.toLowerCase());

  const handleSaveCustom = async () => {
    const clean = customInput.trim().replace(/\s+/g, ' ');
    if (!clean) {
      setErr('Bill Type cannot be blank.');
      return;
    }
    const dup = options.find((o) => o.normalizedKey === clean.toLowerCase());
    if (dup) {
      setErr(`"${dup.label}" already exists.`);
      return;
    }
    setSaving(true);
    setErr(null);
    try {
      const created = await api.createBillType(clean);
      setOptions((prev) => {
        if (prev.some((o) => o.normalizedKey === created.normalizedKey)) return prev;
        return [...prev, created];
      });
      onChange(created.label);
      setCustomInput('');
      setAddingCustom(false);
    } catch (e: any) {
      setErr(e?.message || 'Unable to save custom Bill Type.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-1">
      <select
        value={addingCustom ? '__ADD_CUSTOM__' : value}
        onChange={(e) => {
          const val = e.target.value;
          if (val === '__ADD_CUSTOM__') {
            setErr(null);
            setCustomInput('');
            setAddingCustom(true);
            return;
          }
          setAddingCustom(false);
          setErr(null);
          onChange(val);
        }}
        data-testid={testId}
        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-900"
      >
        <option value="">-- Select Bill Type --</option>
        {options.map((opt) => (
          <option key={opt.id} value={opt.label}>
            {opt.label}
          </option>
        ))}
        {hasHistoricalOption && (
          <option value={trimmedVal}>{trimmedVal} (Saved)</option>
        )}
        {canAddCustom && (
          <option value="__ADD_CUSTOM__">+ Add Custom Bill Type</option>
        )}
      </select>

      {addingCustom && canAddCustom && (
        <div className="p-2 bg-white border border-slate-300 rounded-lg space-y-1.5 shadow-xs">
          <div className="flex items-center gap-1">
            <input
              type="text"
              value={customInput}
              onChange={(e) => {
                setCustomInput(e.target.value);
                if (err) setErr(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSaveCustom();
                }
              }}
              data-testid="custom-bill-type-input"
              placeholder="Enter custom Bill Type"
              className="flex-1 min-w-0 px-2 py-1 border border-slate-300 rounded text-xs text-slate-900"
              autoFocus
            />
            <button
              type="button"
              onClick={handleSaveCustom}
              disabled={saving}
              data-testid="custom-bill-type-save"
              className="px-2 py-1 bg-[#0F294A] text-white rounded text-[11px] font-bold hover:bg-slate-800 disabled:opacity-50 inline-flex items-center gap-1 cursor-pointer"
              title="Save Custom Bill Type"
            >
              <Check className="w-3 h-3" />
              <span>Save</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAddingCustom(false);
                setErr(null);
              }}
              className="p-1 text-slate-500 hover:text-slate-800 rounded cursor-pointer"
              title="Cancel"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {err && (
            <p className="text-[10px] font-semibold text-red-600" data-testid="custom-bill-type-error">
              {err}
            </p>
          )}
        </div>
      )}

      {!addingCustom && canAddCustom && (
        <button
          type="button"
          onClick={() => {
            setErr(null);
            setCustomInput('');
            setAddingCustom(true);
          }}
          data-testid="add-custom-bill-type-btn"
          className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#0F294A] hover:text-red-600 transition-colors cursor-pointer"
        >
          <Plus className="w-3 h-3" />
          <span>Add Custom Bill Type</span>
        </button>
      )}
    </div>
  );
};

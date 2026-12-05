import React, { useState, useEffect, useRef } from 'react';
import { Search, Building, CheckCircle2, AlertCircle, Plus, X, ChevronDown } from 'lucide-react';
import { Party } from '../../types/index';
import { api } from '../../services/api';

interface CompanyPartySelectorProps {
  value?: string; // selected partyId
  onSelect: (party: Party) => void;
  onClear?: () => void;
  onCreateNew?: (name: string) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  required?: boolean;
  label?: string;
}

export const CompanyPartySelector: React.FC<CompanyPartySelectorProps> = ({
  value,
  onSelect,
  onClear,
  onCreateNew,
  placeholder = 'Search company by name, trade name, or GSTIN...',
  className = '',
  disabled = false,
  autoFocus = false,
  required = false,
  label = 'Party / Customer Company',
}) => {
  const [parties, setParties] = useState<Party[]>([]);
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [selectedParty, setSelectedParty] = useState<Party | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Load parties
  useEffect(() => {
    let isMounted = true;
    setLoading(true);
    api.getParties()
      .then((data) => {
        if (isMounted) {
          setParties(data || []);
          if (value) {
            const found = data.find((p) => p.id === value);
            if (found) {
              setSelectedParty(found);
              setQuery(found.legalName || found.tradeName || '');
            }
          }
        }
      })
      .catch((err) => console.error('Failed to load parties in selector:', err))
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [value]);

  // Handle outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Filter parties based on search query
  const filteredParties = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return parties.slice(0, 15);
    return parties.filter((p) => {
      const legal = (p.legalName || '').toLowerCase();
      const trade = (p.tradeName || '').toLowerCase();
      const gstin = (p.gstin || '').toLowerCase();
      const city = (p.city || '').toLowerCase();
      return legal.includes(q) || trade.includes(q) || gstin.includes(q) || city.includes(q);
    }).slice(0, 20);
  }, [parties, query]);

  const handleSelect = (party: Party) => {
    setSelectedParty(party);
    setQuery(party.legalName || party.tradeName || '');
    setIsOpen(false);
    onSelect(party);
  };

  const handleClear = () => {
    setSelectedParty(null);
    setQuery('');
    setIsOpen(false);
    if (onClear) onClear();
    if (inputRef.current) inputRef.current.focus();
  };

  return (
    <div className={`relative ${className}`} ref={containerRef}>
      {label && (
        <label className="block text-xs font-semibold text-slate-700 mb-1">
          {label} {required && <span className="text-red-500">*</span>}
        </label>
      )}

      <div className="relative">
        <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-slate-400">
          <Building className="w-4 h-4" />
        </div>

        <input
          ref={inputRef}
          type="text"
          value={query}
          disabled={disabled}
          autoFocus={autoFocus}
          placeholder={placeholder}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!isOpen) setIsOpen(true);
            if (selectedParty && e.target.value !== selectedParty.legalName) {
              setSelectedParty(null);
            }
          }}
          onFocus={() => {
            if (!disabled) setIsOpen(true);
          }}
          className={`w-full pl-9 pr-16 py-2 text-xs border rounded-lg shadow-sm transition-all outline-none font-medium ${
            selectedParty
              ? 'border-blue-500 ring-1 ring-blue-500/20 bg-blue-50/20 text-slate-900'
              : 'border-slate-300 hover:border-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 bg-white text-slate-800'
          }`}
        />

        <div className="absolute inset-y-0 right-0 pr-2 flex items-center space-x-1">
          {query && !disabled && (
            <button
              type="button"
              onClick={handleClear}
              className="p-1 text-slate-400 hover:text-slate-600 rounded-md"
              title="Clear selection"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => !disabled && setIsOpen(!isOpen)}
            className="p-1 text-slate-400 hover:text-slate-600 rounded-md"
          >
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
          </button>
        </div>
      </div>

      {/* Selected Party Summary Pill (when active) */}
      {selectedParty && !isOpen && (
        <div className="mt-1 flex items-center justify-between text-[11px] text-slate-600 px-1 py-0.5">
          <div className="flex items-center space-x-2 truncate">
            <span className="font-mono text-slate-800 font-bold">GSTIN: {selectedParty.gstin}</span>
            <span>•</span>
            <span className="text-slate-600 truncate">{selectedParty.city || selectedParty.state || 'Maharashtra'}</span>
          </div>
          {selectedParty.isGstVerified && (
            <span className="inline-flex items-center text-[10px] text-emerald-700 bg-emerald-50 px-1.5 py-0.2 rounded font-semibold border border-emerald-200">
              <CheckCircle2 className="w-3 h-3 mr-0.5 text-emerald-600" /> GST Verified
            </span>
          )}
        </div>
      )}

      {/* Dropdown Menu */}
      {isOpen && !disabled && (
        <div className="absolute z-50 left-0 right-0 mt-1 max-h-64 overflow-y-auto bg-white rounded-lg border border-slate-200 shadow-xl divide-y divide-slate-100 animate-in fade-in zoom-in-95 duration-100">
          {loading ? (
            <div className="p-3 text-center text-xs text-slate-400">Loading companies...</div>
          ) : filteredParties.length === 0 ? (
            <div className="p-3 text-center">
              <p className="text-xs text-slate-500 mb-2">No matching company found for "{query}"</p>
              {onCreateNew && (
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    onCreateNew(query.trim());
                  }}
                  className="inline-flex items-center text-xs font-semibold text-blue-600 hover:text-blue-700 bg-blue-50 px-2.5 py-1 rounded-md"
                >
                  <Plus className="w-3.5 h-3.5 mr-1" /> Add "{query.trim()}" as New Party
                </button>
              )}
            </div>
          ) : (
            filteredParties.map((party) => {
              const isSelected = selectedParty?.id === party.id;
              return (
                <div
                  key={party.id}
                  onClick={() => handleSelect(party)}
                  className={`p-2.5 hover:bg-blue-50/60 cursor-pointer transition-colors text-left flex items-start justify-between ${
                    isSelected ? 'bg-blue-50/80 font-semibold' : ''
                  }`}
                >
                  <div className="min-w-0 pr-2">
                    <div className="flex items-center space-x-1.5">
                      <span className="text-xs font-bold text-slate-900 truncate">
                        {party.legalName}
                      </span>
                      {party.tradeName && party.tradeName !== party.legalName && (
                        <span className="text-[10px] text-slate-500 truncate">
                          ({party.tradeName})
                        </span>
                      )}
                    </div>
                    <div className="flex items-center space-x-2 text-[10.5px] text-slate-500 mt-0.5">
                      <span className="font-mono text-slate-700 font-semibold">{party.gstin}</span>
                      <span>•</span>
                      <span>{party.city || 'Mumbai'}, {party.state || 'Maharashtra'}</span>
                      {party.stateCode && (
                        <span className="text-slate-400 font-mono">({party.stateCode})</span>
                      )}
                    </div>
                  </div>
                  <div className="flex-shrink-0 text-right">
                    {party.isGstVerified ? (
                      <span className="inline-flex items-center text-[9px] text-emerald-700 bg-emerald-50 px-1 py-0.5 rounded border border-emerald-200">
                        <CheckCircle2 className="w-2.5 h-2.5 mr-0.5 text-emerald-600" /> Verified
                      </span>
                    ) : (
                      <span className="text-[9px] text-slate-400 font-medium">Standard</span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};

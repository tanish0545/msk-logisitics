import React, { useState, useEffect } from 'react';
import {
  Truck,
  Search,
  ShieldCheck,
  Ship,
  Activity,
  Plus,
} from 'lucide-react';
import { api } from '../services/api';
import { OperatorDataEntryWorkspace } from '../components/dataEntry/OperatorDataEntryWorkspace';

interface OperatorDashboardProps {
  onNavigateTab?: (tab: string) => void;
}

export const OperatorDashboard: React.FC<OperatorDashboardProps> = ({ onNavigateTab }) => {
  const [totalRecords, setTotalRecords] = useState<number>(0);
  const [searchQuery, setSearchQuery] = useState<string>('');

  useEffect(() => {
    let mounted = true;
    api
      .getDataEntries({ limit: 1 })
      .then((res) => {
        if (mounted) setTotalRecords(res?.total || 0);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  return (
    <div className="space-y-5 pb-12 font-sans animate-fade-in">
      {/* ========================================================
          1. COMPACT HERO BANNER — OPERATIONS CONTROL
          ======================================================== */}
      <div className="relative overflow-hidden rounded-2xl border border-[#DCE6F1] bg-white shadow-xs p-4 sm:p-5 font-sans">
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none opacity-25 z-0"
          viewBox="0 0 800 200"
          fill="none"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M 20 120 Q 240 40 440 100 T 780 80"
            stroke="#94A3B8"
            strokeWidth="1.2"
            strokeDasharray="4 4"
          />
          <path
            d="M 50 150 Q 280 90 520 130 T 790 110"
            stroke="#CBD5E1"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
          <circle cx="190" cy="85" r="3" fill="#94A3B8" />
          <circle cx="360" cy="65" r="3" fill="#94A3B8" />
          <circle cx="560" cy="80" r="3" fill="#94A3B8" />
          <circle cx="360" cy="65" r="6" fill="#ED1C24" fillOpacity="0.2" />
          <circle cx="360" cy="65" r="2.5" fill="#ED1C24" />
        </svg>

        <div className="relative z-10 flex flex-col gap-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="w-4 h-[2.5px] bg-[#ED1C24] rounded-full inline-block shrink-0" />
                <span className="text-[10px] sm:text-[11px] font-black uppercase tracking-[0.22em] text-[#062746]">
                  OPERATIONS CONTROL &amp; DISPATCH
                </span>
              </div>

              <h1 className="text-xl sm:text-2xl lg:text-[26px] font-heading font-black tracking-tight text-[#062746] uppercase leading-tight">
                <span className="text-[#ED1C24]">MSK OPERATIONS</span> DATA ENTRY
              </h1>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5">
                <p className="text-xs sm:text-[13px] font-semibold text-[#102B4E] leading-normal">
                  Carting Details <span className="text-[#ED1C24] mx-1 font-bold">•</span> Stuffing Details{' '}
                  <span className="text-[#ED1C24] mx-1 font-bold">•</span> Single-Page Operational Export
                </p>
                <div className="flex items-center gap-1.5 text-xs text-slate-600 italic font-serif shrink-0">
                  <span className="font-semibold text-[#102B4E]">
                    {totalRecords > 0 ? `${totalRecords} Logged Shift Records` : 'Unified Daily Dispatch Log'}
                  </span>
                  <Truck className="w-3.5 h-3.5 text-[#ED1C24] inline shrink-0" />
                </div>
              </div>
            </div>

            <div className="hidden md:flex items-center gap-3 shrink-0">
              <div className="relative h-16 lg:h-20 w-36 lg:w-48 rounded-xl overflow-hidden border border-[#DCE6F1] shadow-2xs group">
                <img
                  src="/images/transport-montage.png"
                  alt="MSK Operational Port Terminal"
                  className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
                  loading="eager"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent pointer-events-none" />
                <div className="absolute bottom-1.5 left-2 right-2 flex items-center justify-between text-white text-[9px] font-bold pointer-events-none">
                  <span className="flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3 text-emerald-400 shrink-0" />
                    Terminal Active
                  </span>
                  <span className="flex items-center gap-1 text-amber-300 font-mono">
                    <Activity className="w-2.5 h-2.5 text-amber-300 animate-pulse" />
                    Live Sync
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
            {onNavigateTab && (
              <button
                onClick={() => onNavigateTab('jobs')}
                className="h-9 px-3.5 sm:px-4 rounded-xl bg-[#ED1C24] hover:bg-[#c91219] active:scale-95 text-white font-bold text-xs shadow-sm shadow-red-600/20 transition-all inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                title="Open Jobs & Shipments master"
              >
                <Ship className="w-4 h-4" />
                <span>Jobs &amp; Shipments</span>
              </button>
            )}

            {onNavigateTab && (
              <button
                onClick={() => onNavigateTab('containers')}
                className="h-9 px-3 sm:px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 font-bold text-xs transition-all active:scale-95 inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                title="Open Containers Master"
              >
                <Plus className="w-3.5 h-3.5 text-[#0F294A]" />
                <span>Containers Master</span>
              </button>
            )}

            <div className="h-9 flex-1 flex items-center justify-between bg-white hover:bg-slate-50 border border-[#DCE6F1] rounded-xl px-3 text-xs text-slate-500 transition-all shadow-2xs group min-w-0">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#ED1C24] transition-colors shrink-0" />
                <input
                  type="text"
                  placeholder="Search saved container numbers, job numbers, parties..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="bg-transparent border-none outline-none text-slate-700 text-xs w-full placeholder:text-slate-400"
                />
              </div>
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-slate-400 hover:text-slate-600 text-xs font-bold shrink-0 ml-1.5"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ========================================================
          2. UNIFIED SINGLE-PAGE DATA ENTRY (CARTING ABOVE + STUFFING BELOW)
          ======================================================== */}
      <OperatorDataEntryWorkspace externalSearch={searchQuery} />
    </div>
  );
};

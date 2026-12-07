import React, { useEffect } from 'react';
import {
  X,
  Truck,
  FileText,
  ChevronRight,
  ShieldCheck,
  CheckCircle,
  FileCheck,
} from 'lucide-react';

interface HtBillTypeOptionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectOption: (option: 'HT_BILL' | 'PROFORMA') => void;
}

export const HtBillTypeOptionModal: React.FC<HtBillTypeOptionModalProps> = ({
  isOpen,
  onClose,
  onSelectOption,
}) => {
  // Support Escape key to close
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Centered Modal Container */}
      <div className="flex min-h-full items-center justify-center p-4 text-center sm:p-6">
        <div
          className="relative transform overflow-hidden rounded-2xl bg-white text-left shadow-2xl transition-all w-full max-w-xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Branded Header */}
          <div className="flex items-start justify-between border-b border-slate-100 px-6 py-5 bg-gradient-to-r from-slate-50 via-white to-red-50/20">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-600 text-white flex items-center justify-center shadow-md shadow-amber-900/20 shrink-0">
                <Truck className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-amber-700 bg-amber-100/70 px-2 py-0.5 rounded">
                    H&T BILLING OPTIONS
                  </span>
                </div>
                <h3 className="text-lg font-bold text-slate-900 tracking-tight mt-1">
                  Select H&T Document Type
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Choose whether to generate an official H&T Bill or a Proforma Bill
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="text-slate-400 hover:text-slate-700 hover:bg-slate-100 p-2 rounded-lg transition-colors cursor-pointer"
              title="Close (Esc)"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Options Grid */}
          <div className="p-6 space-y-3.5">
            {/* Option 1: H&T Bill */}
            <button
              type="button"
              onClick={() => onSelectOption('HT_BILL')}
              className="w-full text-left p-4 rounded-xl border border-slate-200 hover:border-amber-500 bg-white hover:bg-amber-50/30 hover:shadow-md transition-all duration-150 flex items-center justify-between gap-4 group cursor-pointer focus:outline-none focus:ring-2 focus:ring-amber-500/30"
            >
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="w-11 h-11 rounded-xl bg-amber-100 text-amber-800 border border-amber-200 flex items-center justify-center shrink-0 group-hover:bg-amber-600 group-hover:text-white group-hover:border-amber-600 transition-all shadow-2xs mt-0.5">
                  <FileCheck className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-900 group-hover:text-amber-800 transition-colors">
                      1. H&T Bill
                    </span>
                    <span className="text-[9.5px] font-bold text-amber-800 bg-amber-100 border border-amber-200 px-2 py-0.5 rounded">
                      TAX INVOICE
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    Official Handling & Transportation Tax Invoice with sequential H&T numbering (<span className="font-mono font-semibold text-slate-700">MSK/HT/...</span>) and standard accounting GST records.
                  </p>
                  <div className="flex items-center gap-2 mt-2 text-[10.5px] font-medium text-slate-600">
                    <CheckCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>Heading: <strong className="text-slate-800 font-bold">H&T BILL</strong></span>
                  </div>
                </div>
              </div>

              <div className="shrink-0 pl-2">
                <div className="w-8 h-8 rounded-lg bg-slate-50 group-hover:bg-amber-600 text-slate-400 group-hover:text-white flex items-center justify-center transition-all group-hover:translate-x-0.5">
                  <ChevronRight className="w-4 h-4" />
                </div>
              </div>
            </button>

            {/* Option 2: Proforma H&T Bill */}
            <button
              type="button"
              onClick={() => onSelectOption('PROFORMA')}
              className="w-full text-left p-4 rounded-xl border border-slate-200 hover:border-indigo-500 bg-white hover:bg-indigo-50/30 hover:shadow-md transition-all duration-150 flex items-center justify-between gap-4 group cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            >
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="w-11 h-11 rounded-xl bg-indigo-100 text-indigo-800 border border-indigo-200 flex items-center justify-center shrink-0 group-hover:bg-indigo-600 group-hover:text-white group-hover:border-indigo-600 transition-all shadow-2xs mt-0.5">
                  <FileText className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-900 group-hover:text-indigo-800 transition-colors">
                      2. Proforma H&T Bill
                    </span>
                    <span className="text-[9.5px] font-bold text-indigo-800 bg-indigo-100 border border-indigo-200 px-2 py-0.5 rounded">
                      PROFORMA ESTIMATE
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    Client quotation & advance payment approval document with safe proforma reference (<span className="font-mono font-semibold text-slate-700">MSK/PI/...</span>) without creating unintended tax liability.
                  </p>
                  <div className="flex items-center gap-2 mt-2 text-[10.5px] font-medium text-slate-600">
                    <CheckCircle className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                    <span>Heading: <strong className="text-slate-800 font-bold">PROFORMA H&T BILL</strong></span>
                  </div>
                </div>
              </div>

              <div className="shrink-0 pl-2">
                <div className="w-8 h-8 rounded-lg bg-slate-50 group-hover:bg-indigo-600 text-slate-400 group-hover:text-white flex items-center justify-center transition-all group-hover:translate-x-0.5">
                  <ChevronRight className="w-4 h-4" />
                </div>
              </div>
            </button>
          </div>

          {/* Footer */}
          <div className="border-t border-slate-100 px-6 py-3.5 bg-slate-50/70 flex items-center justify-between text-xs">
            <div className="flex items-center gap-1.5 text-slate-500">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Uses identical H&T container tracking, milestones and party-wise rates</span>
            </div>
            <button
              onClick={onClose}
              className="px-3.5 py-1.5 font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 rounded-lg transition-colors cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

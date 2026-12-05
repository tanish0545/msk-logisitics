import React from 'react';
import { LogOut, Shield } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { OperatorDataEntryWorkspace } from '../components/dataEntry/OperatorDataEntryWorkspace';

interface DataEntryModuleProps {
  onSignOut: () => void;
}

export const DataEntryModule: React.FC<DataEntryModuleProps> = ({ onSignOut }) => {
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-slate-50 font-sans">
      {/* Top Bar */}
      <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex items-center justify-between shadow-2xs sticky top-0 z-20">
        <div className="flex items-center gap-3">
          <img
            src="/images/msk-logistics-logo-transparent.png"
            alt="MSK Logistic Solution"
            className="h-10 w-auto object-contain"
          />
          <div className="border-l border-slate-200 pl-3">
            <h1 className="text-sm font-black text-[#0F294A] uppercase tracking-wide">
              MSK Operations — Data Entry Workspace
            </h1>
            <p className="text-[11px] text-slate-500">
              Logged in as <span className="font-bold text-slate-800">{user?.name || user?.email}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#EEF3F8] text-[#0F294A] text-[11px] font-bold border border-slate-300">
            <Shield className="w-3.5 h-3.5 text-[#DC2626]" />
            <span>OPERATOR</span>
          </span>
          <button
            type="button"
            onClick={onSignOut}
            className="h-8 px-3 rounded-lg bg-slate-100 hover:bg-red-50 text-slate-700 hover:text-red-700 border border-slate-300 hover:border-red-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </header>

      <main className="max-w-[1440px] mx-auto p-4 sm:p-6">
        <OperatorDataEntryWorkspace />
      </main>
    </div>
  );
};

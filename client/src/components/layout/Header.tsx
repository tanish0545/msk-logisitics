import React, { useState, useRef, useEffect } from 'react';
import {
  Search,
  Plus,
  Box,
  Users,
  FileText,
  LogOut,
  Loader2,
  Menu,
  RefreshCw,
  Wifi,
  WifiOff,
  CloudOff,
  CheckCircle2,
  AlertCircle,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';
import {
  subscribeNetwork,
  NetworkSnapshot,
  listPendingDrafts,
  syncPendingDrafts,
  removePendingDraft,
  PendingDraft,
} from '../../services/networkCache';

interface HeaderProps {
  onOpenSearch: () => void;
  onOpenInvoiceWizard: () => void;
  onOpenAddPartyModal: () => void;
  onOpenAddJobModal: () => void;
  onOpenAddContainerModal: () => void;
  onSignOut?: () => Promise<void> | void;
  onToggleMobileNav?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  onOpenSearch,
  onOpenInvoiceWizard,
  onOpenAddPartyModal,
  onOpenAddJobModal,
  onOpenAddContainerModal,
  onSignOut,
  onToggleMobileNav,
}) => {
  const { user, logout } = useAuth();
  const isOperator = user?.role === 'DATA_ENTRY';
  const canBill = !isOperator && user?.role !== 'VIEWER';
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [appVersion, setAppVersion] = useState<string>(() => window.electronAPI?.version || '');
  const [netSnap, setNetSnap] = useState<NetworkSnapshot>({
    state: 'online',
    latencyMs: null,
    pendingCount: 0,
    lastSyncAt: null,
    lastSyncMessage: null,
    syncError: null,
    usingCachedData: false,
    cachedDataAt: null,
  });
  const [netMenuOpen, setNetMenuOpen] = useState(false);
  const [pendingList, setPendingList] = useState<PendingDraft[]>([]);
  const netMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const unsub = subscribeNetwork((snap) => {
      setNetSnap(snap);
      if (snap.pendingCount > 0 || netMenuOpen) {
        setPendingList(listPendingDrafts());
      } else {
        setPendingList([]);
      }
    });
    return unsub;
  }, [netMenuOpen]);

  useEffect(() => {
    if (!netMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (netMenuRef.current && !netMenuRef.current.contains(e.target as Node)) {
        setNetMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [netMenuOpen]);

  useEffect(() => {
    if (window.electronAPI?.isDesktop) {
      window.electronAPI.getVersion().then((v) => { if (v) setAppVersion(v); }).catch(() => {});
    } else {
      api.getSystemVersion()
        .then((d) => { if (d?.version) setAppVersion(d.version); })
        .catch(() => {});
    }
  }, []);

  const profileMenuRef = useRef<HTMLDivElement>(null);

  // Close dropdown menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (profileMenuRef.current && !profileMenuRef.current.contains(target)) {
        setProfileMenuOpen(false);
      }
    };

    if (profileMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [profileMenuOpen]);

  const handleSignOut = async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    try {
      setProfileMenuOpen(false);
      if (onSignOut) {
        await onSignOut();
      } else {
        await logout();
      }
    } catch (err) {
      console.error('Sign out error:', err);
    } finally {
      setIsSigningOut(false);
    }
  };

  const roleDisplay =
    user?.role === 'ACCOUNT_MANAGER'
      ? 'ACCOUNT'
      : user?.role === 'DATA_ENTRY'
      ? 'OPERATOR'
      : (user?.role || 'ADMIN');
  const userInitials = user?.name ? user.name.charAt(0).toUpperCase() : 'A';

  return (
    <header className="h-16 bg-white border-b border-[#DCE6F1] px-3 sm:px-6 flex items-center justify-between z-20 shrink-0 select-none shadow-xs">
      {/* Left: Mobile Hamburger Menu Button & Global Search trigger */}
      <div className="flex items-center gap-2 sm:gap-4 flex-1 max-w-xl min-w-0 mr-2 sm:mr-3">
        {/* Professional Hamburger Menu Toggle Button (Mobile/Tablet < 1024px) */}
        <button
          type="button"
          onClick={onToggleMobileNav}
          className="lg:hidden flex items-center justify-center w-10 h-10 rounded-xl text-slate-700 hover:text-red-600 hover:bg-slate-100 transition-colors shrink-0 cursor-pointer border border-[#DCE6F1] shadow-2xs"
          aria-label="Open Navigation Menu"
          title="Open Navigation Menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Global Search trigger with responsive placeholder */}
        <button
          type="button"
          onClick={onOpenSearch}
          className="w-full flex items-center justify-between bg-white hover:bg-slate-50 border border-[#DCE6F1] rounded-lg px-2.5 sm:px-3.5 py-2 text-xs text-slate-500 transition-all text-left shadow-2xs group min-w-0"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Search className="w-4 h-4 text-slate-400 group-hover:text-[#ED1C24] transition-colors shrink-0" />
            <span className="font-normal text-slate-600 truncate text-[11px] sm:text-xs">
              <span className="inline md:hidden">Search ERP...</span>
              <span className="hidden md:inline">Search GSTIN, Party, Invoice, Container, Job, Shipping Line...</span>
            </span>
          </div>
          <kbd className="hidden sm:inline-block bg-slate-50 border border-[#DCE6F1] rounded px-1.5 py-0.5 text-[10px] text-slate-500 font-mono shadow-2xs font-bold shrink-0 ml-1.5">
            Ctrl + K
          </kbd>
        </button>
      </div>

      {/* Right: Connection Status, Quick Action Buttons & User Profile */}
      <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
        {/* Live Connection & Offline Draft Sync Status Pill */}
        <div className="relative" ref={netMenuRef}>
          <button
            type="button"
            onClick={() => {
              setPendingList(listPendingDrafts());
              setNetMenuOpen((v) => !v);
            }}
            data-testid="connection-status-pill"
            className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
              netSnap.state === 'offline'
                ? 'bg-rose-50 text-rose-700 border-rose-200'
                : netSnap.state === 'syncing'
                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                  : netSnap.syncError
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : netSnap.pendingCount > 0
                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                      : netSnap.state === 'slow'
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-emerald-50/70 text-emerald-700 border-emerald-200/80'
            }`}
            title="Connection & offline draft sync status"
          >
            {netSnap.state === 'offline' ? (
              <WifiOff className="w-3.5 h-3.5 shrink-0" />
            ) : netSnap.state === 'syncing' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : netSnap.syncError ? (
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            ) : netSnap.pendingCount > 0 ? (
              <CloudOff className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Wifi className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="hidden xl:inline whitespace-nowrap">
              {netSnap.state === 'offline'
                ? 'Offline'
                : netSnap.state === 'syncing'
                  ? 'Synchronizing...'
                  : netSnap.syncError
                    ? 'Unable to sync'
                    : netSnap.pendingCount > 0
                      ? `${netSnap.pendingCount} pending sync`
                      : netSnap.state === 'slow'
                        ? 'Slow connection'
                        : netSnap.lastSyncMessage || 'Connected'}
            </span>
          </button>

          {netMenuOpen && (
            <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-1.5rem)] bg-white border border-slate-200 rounded-xl shadow-xl p-3 z-50 text-xs space-y-2.5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <span className="font-bold text-slate-900">Network &amp; Sync Status</span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  netSnap.state === 'offline' ? 'bg-rose-100 text-rose-700' :
                  netSnap.state === 'slow' ? 'bg-amber-100 text-amber-800' :
                  'bg-emerald-100 text-emerald-700'
                }`}>
                  {netSnap.state === 'offline' ? 'Offline' : netSnap.state === 'slow' ? 'Slow' : netSnap.state === 'syncing' ? 'Syncing' : 'Connected'}
                  {netSnap.latencyMs !== null && netSnap.state !== 'offline' ? ` · ${netSnap.latencyMs}ms` : ''}
                </span>
              </div>

              {netSnap.usingCachedData && (
                <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px]">
                  Showing cached data{netSnap.cachedDataAt ? ` from ${new Date(netSnap.cachedDataAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : ''}. Final invoices &amp; payments require live connection.
                </div>
              )}

              {netSnap.syncError && (
                <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-[11px] flex items-center justify-between gap-2">
                  <span>{netSnap.syncError}</span>
                  <button
                    type="button"
                    onClick={() => syncPendingDrafts()}
                    className="px-2 py-1 rounded bg-rose-600 text-white font-bold text-[10px] cursor-pointer shrink-0"
                  >
                    Retry
                  </button>
                </div>
              )}

              {pendingList.length === 0 ? (
                <div className="flex items-center gap-2 text-slate-500 text-[11px] py-1">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>All drafts are synchronized.{netSnap.lastSyncAt ? ` Last sync ${new Date(netSnap.lastSyncAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}.` : ''}</span>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-700 text-[11px]">Pending Offline Drafts ({pendingList.length})</span>
                    <button
                      type="button"
                      onClick={() => syncPendingDrafts()}
                      disabled={netSnap.state === 'offline' || netSnap.state === 'syncing'}
                      className="px-2 py-0.5 rounded bg-[#0F294A] text-white font-bold text-[10px] disabled:opacity-40 cursor-pointer"
                    >
                      Sync Now
                    </button>
                  </div>
                  <div className="max-h-40 overflow-y-auto space-y-1">
                    {pendingList.map((d) => (
                      <div key={d.localId} className="p-2 rounded-lg bg-slate-50 border border-slate-200 flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-800 truncate">{d.label}</p>
                          <p className="text-[10px] text-slate-500">
                            {new Date(d.createdAt).toLocaleString('en-IN')} · {d.status === 'failed' ? (d.lastError || 'Sync failed') : 'Pending sync'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await removePendingDraft(d.localId);
                            setPendingList(listPendingDrafts());
                          }}
                          title="Discard local draft"
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Create Invoice Primary Button (Billing / Admin / Accounts only) */}
        {canBill && (
          <button
            onClick={onOpenInvoiceWizard}
            className="flex items-center gap-1 sm:gap-1.5 text-xs font-bold bg-[#ED1C24] text-white hover:bg-[#c91219] px-2.5 sm:px-4 py-2 rounded-lg shadow-xs shadow-red-500/20 transition-all hover:scale-[1.01] active:scale-95 cursor-pointer shrink-0 min-h-[38px]"
            title="Create New Invoice"
          >
            <Plus className="w-3.5 h-3.5 stroke-[3]" />
            <span className="hidden sm:inline">Create Invoice</span>
            <span className="sm:hidden font-bold">Invoice</span>
          </button>
        )}

        {/* Quick Action Pill Buttons (Role-scoped) */}
        {user?.role !== 'VIEWER' && (
          <div className="hidden md:flex items-center gap-1 sm:gap-1.5 border-r border-[#DCE6F1] pr-2 sm:pr-3">
            {canBill && (
              <button
                onClick={onOpenAddPartyModal}
                className="flex items-center gap-1 text-xs font-semibold bg-white text-[#102B4E] hover:bg-slate-50 border border-[#DCE6F1] px-2 sm:px-2.5 py-1.5 rounded-lg transition-all shadow-2xs cursor-pointer"
                title="Add Party"
              >
                <Users className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                <span className="hidden xl:inline">Party</span>
              </button>
            )}
            <button
              onClick={onOpenAddJobModal}
              className="flex items-center gap-1 text-xs font-semibold bg-white text-[#102B4E] hover:bg-slate-50 border border-[#DCE6F1] px-2 sm:px-2.5 py-1.5 rounded-lg transition-all shadow-2xs cursor-pointer"
              title="Add Job"
            >
              <FileText className="w-3.5 h-3.5 text-slate-600 shrink-0" />
              <span className="hidden xl:inline">Job</span>
            </button>
            <button
              onClick={onOpenAddContainerModal}
              className="flex items-center gap-1 text-xs font-semibold bg-white text-[#102B4E] hover:bg-slate-50 border border-[#DCE6F1] px-2 sm:px-2.5 py-1.5 rounded-lg transition-all shadow-2xs cursor-pointer"
              title="Add Container"
            >
              <Box className="w-3.5 h-3.5 text-slate-600 shrink-0" />
              <span className="hidden xl:inline">Container</span>
            </button>
          </div>
        )}

        {/* User Profile */}
        <div className="relative" ref={profileMenuRef}>
          <button
            onClick={() => setProfileMenuOpen(!profileMenuOpen)}
            className="flex items-center gap-2.5 p-1 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer text-left"
          >
            <div className="w-8 h-8 rounded-full bg-[#b85b6b] text-white flex items-center justify-center font-bold text-xs uppercase shadow-xs shrink-0">
              {userInitials}
            </div>
            <div className="hidden sm:block leading-tight min-w-0">
              <span className="font-black text-xs text-slate-900 tracking-tight block uppercase truncate max-w-[120px]">
                {roleDisplay}
              </span>
              <span className="text-[10.5px] text-slate-500 font-medium block truncate max-w-[110px] md:max-w-[130px] xl:max-w-[160px]">
                {user?.name || 'MSK System Administrator'}
              </span>
            </div>
          </button>

          {profileMenuOpen && (
            <div className="absolute right-0 mt-2 w-64 max-w-[calc(100vw-1.5rem)] bg-white border border-slate-200 rounded-xl shadow-xl py-2 z-50 text-xs">
              <div className="px-3.5 py-2 border-b border-slate-100">
                <p className="font-bold text-slate-900">{user?.name || 'MSK System Administrator'}</p>
                <p className="text-[11px] text-slate-500 font-mono truncate">{user?.email}</p>
                <div className="flex items-center justify-between mt-1">
                  <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-red-50 text-red-600 border border-red-200 uppercase">
                    {user?.role}
                  </span>
                  {appVersion && (
                    <span className="font-mono text-[10px] font-semibold text-slate-500" data-testid="app-version-badge">
                      v{appVersion}
                    </span>
                  )}
                </div>
              </div>

              {typeof window !== 'undefined' && Boolean(window.electronAPI?.isDesktop) && (
                <div className="pt-1 px-1">
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      window.dispatchEvent(new CustomEvent('open-updater-modal'));
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-[#0F294A] hover:bg-slate-100 font-semibold transition-colors cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <RefreshCw className="w-3.5 h-3.5 text-[#0F294A]" />
                      <span>Check for Updates</span>
                    </span>
                    {appVersion && (
                      <span className="font-mono text-[10px] text-slate-500">v{appVersion}</span>
                    )}
                  </button>
                </div>
              )}

              {/* Sign Out Option */}
              <div className="pt-1 px-1">
                <button
                  onClick={handleSignOut}
                  disabled={isSigningOut}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-rose-600 hover:bg-rose-50 font-bold transition-colors cursor-pointer"
                >
                  {isSigningOut ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <LogOut className="w-3.5 h-3.5" />
                  )}
                  <span>Sign Out Session</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};

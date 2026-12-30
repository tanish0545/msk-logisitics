import React, { useState, useEffect } from 'react';
import {
  Users,
  Ship,
  Box,
  BadgePercent,
  FileText,
  CreditCard,
  Settings,
  Truck,
  ShieldCheck,
  Landmark,
  ChevronRight,
  ChevronLeft,
  Home,
  X,
  ClipboardList,
  BarChart3,
  RefreshCw,
  BookOpen,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';

interface SidebarProps {
  currentTab: string;
  setCurrentTab: (tab: string) => void;
  onOpenInvoiceWizard: () => void;
  isOpen?: boolean;
  onClose?: () => void;
}

interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

const getInitials = (name?: string): string => {
  if (!name) return 'MS';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'MS';
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  setCurrentTab,
  isOpen = false,
  onClose,
}) => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const isOperator = user?.role === 'DATA_ENTRY';
  const isDesktop = typeof window !== 'undefined' && Boolean(window.electronAPI?.isDesktop);

  const [appVersion, setAppVersion] = useState<string>(() => window.electronAPI?.version || '');
  const [isCollapsed, setIsCollapsed] = useState(() => {
    try {
      if (typeof window !== 'undefined') {
        if (window.location.search.includes('collapsed=true')) return true;
        if (window.location.search.includes('collapsed=false')) return false;
      }
      return localStorage.getItem('msk_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (window.electronAPI?.isDesktop) {
      window.electronAPI.getVersion().then((v) => {
        if (v) setAppVersion(v);
      }).catch(() => {});
    } else {
      api.getSystemVersion()
        .then((d) => {
          if (d?.version) setAppVersion(d.version);
        })
        .catch(() => {});
    }
  }, []);

  const toggleCollapse = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('msk_sidebar_collapsed', String(next));
      } catch { }
      return next;
    });
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen && onClose) {
        onClose();
      }
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const navGroups: NavGroup[] = isAdmin
    ? [
      {
        id: 'operations',
        label: 'OPERATIONS',
        items: [
          { id: 'dashboard', label: 'Dashboard', icon: Home },
          { id: 'parties', label: 'Parties Master', icon: Users },
          { id: 'exporters', label: 'Exporters Master', icon: Truck },
          { id: 'jobs', label: 'Jobs & Shipments', icon: Ship },
          { id: 'containers', label: 'Containers Operations', icon: Box },
          { id: 'carting', label: 'Carting Details', icon: ClipboardList },
        ],
      },
      {
        id: 'financial',
        label: 'FINANCIAL',
        items: [
          { id: 'charges', label: 'Charges & Rates', icon: BadgePercent },
          { id: 'invoices', label: 'Invoices & Billing', icon: FileText },
          { id: 'payments', label: 'Payment Register', icon: CreditCard },
          { id: 'reports', label: 'Reports & Ledgers', icon: BarChart3 },
        ],
      },
      {
        id: 'admin',
        label: 'ADMINISTRATION',
        items: [
          { id: 'users', label: 'User Management', icon: Users },
          { id: 'settings', label: 'Company Settings', icon: Settings },
          { id: 'help', label: 'Software Guide', icon: BookOpen },
        ],
      },
    ]
    : isOperator
      ? [
        {
          id: 'operations',
          label: 'OPERATIONS',
          items: [
            { id: 'dashboard', label: 'Dashboard', icon: Home },
            { id: 'carting', label: 'Carting Details', icon: ClipboardList },
            { id: 'containers', label: 'Containers Operations', icon: Box },
            { id: 'jobs', label: 'Jobs & Shipments', icon: Ship },
            { id: 'exporters', label: 'Exporters Master', icon: Truck },
          ],
        },
        {
          id: 'support',
          label: 'SUPPORT',
          items: [
            { id: 'help', label: 'Software Guide', icon: BookOpen },
          ],
        },
      ]
      : [
        {
          id: 'operations',
          label: 'OPERATIONS',
          items: [
            { id: 'dashboard', label: 'Dashboard', icon: Home },
            { id: 'parties', label: 'Parties Master', icon: Users },
            { id: 'exporters', label: 'Exporters Master', icon: Truck },
            { id: 'jobs', label: 'Jobs & Shipments', icon: Ship },
            { id: 'containers', label: 'Containers Operations', icon: Box },
            { id: 'carting', label: 'Carting Details', icon: ClipboardList },
          ],
        },
        {
          id: 'financial',
          label: 'FINANCIAL',
          items: [
            { id: 'charges', label: 'Charges & Rates', icon: BadgePercent },
            { id: 'invoices', label: 'Invoices & Billing', icon: FileText },
            { id: 'payments', label: 'Payment Register', icon: CreditCard },
            { id: 'reports', label: 'Reports & Ledgers', icon: BarChart3 },
          ],
        },
        {
          id: 'support',
          label: 'SUPPORT',
          items: [
            { id: 'help', label: 'Software Guide', icon: BookOpen },
          ],
        },
      ];

  const userInitials = getInitials(user?.name);
  const userRoleDisplay =
    user?.role === 'ACCOUNT_MANAGER'
      ? 'Account Manager'
      : user?.role === 'DATA_ENTRY'
        ? 'Data Entry Operator'
        : user?.role === 'ADMIN'
          ? 'ADMIN'
          : (user?.role || 'User');

  return (
    <>
      {/* Mobile / Tablet Drawer Backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-[2px] lg:hidden transition-opacity duration-200"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      {/* Original Dark Navy Sidebar Shell: Fixed Brand Header + Scrollable Nav + Fixed Footer */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-50 flex flex-col h-screen select-none shrink-0 text-[#F7FAFF] border-r border-[rgba(55,148,220,0.30)] transition-all duration-200 ease-in-out shadow-2xl lg:shadow-[4px_0_24px_rgba(3,26,53,0.45)] ${
          isCollapsed ? 'w-[76px]' : 'w-[272px] xl:w-[282px]'
        } max-w-[85vw] ${isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
        style={{
          background: 'linear-gradient(180deg, #031A35 0%, #06264A 50%, #031A35 100%)',
        }}
        aria-label="Sidebar Navigation"
      >
        {/* Subtle Background Maritime Watermark */}
        <svg
          className="absolute bottom-14 left-0 right-0 w-full h-72 pointer-events-none z-0 opacity-[0.22]"
          viewBox="0 0 300 260"
          fill="none"
          preserveAspectRatio="xMidYMax slice"
          aria-hidden="true"
        >
          <path d="M 15 100 Q 100 25 210 65 T 285 45" stroke="#3794DC" strokeWidth="0.8" strokeDasharray="4 4" />
          <path d="M 45 140 Q 155 75 275 115" stroke="#3794DC" strokeWidth="0.8" strokeDasharray="3 3" />
          <line x1="0" y1="215" x2="300" y2="215" stroke="#3794DC" strokeWidth="0.9" />
          <path d="M 24 215 L 48 194 L 195 194 L 218 215 Z" fill="#06264A" fillOpacity="0.4" stroke="#3794DC" strokeWidth="0.8" />
          <rect x="65" y="179" width="24" height="14" stroke="#3794DC" strokeWidth="0.7" />
          <rect x="92" y="179" width="24" height="14" stroke="#3794DC" strokeWidth="0.7" />
          <rect x="119" y="179" width="24" height="14" stroke="#3794DC" strokeWidth="0.7" />
        </svg>

        {/* ============================================================
            1. FIXED BRAND HEADER (Screenshot-Matched Original Card)
            ============================================================ */}
        <div className="relative z-10 shrink-0 px-3 pt-3 pb-2">
          {/* Mobile Drawer Top Action Row (keeps X cleanly spaced outside logo card) */}
          <div className="flex items-center justify-between lg:hidden mb-2 px-0.5">
            <span className="text-[10px] font-bold tracking-[0.12em] uppercase text-[#A9C3DF]">
              MSK ERP Menu
            </span>
            <button
              type="button"
              onClick={onClose}
              className="w-7 h-7 rounded-lg bg-[#06264A] hover:bg-[#0B3764] text-[#D8E9FF] hover:text-white flex items-center justify-center transition-colors cursor-pointer border border-[rgba(55,148,220,0.40)] shadow-sm"
              aria-label="Close navigation menu"
              title="Close Menu"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {isCollapsed ? (
            <div className="flex flex-col items-center">
              <div className="relative rounded-2xl bg-gradient-to-b from-white via-[#F8FAFC] to-[#EEF3F8] p-2 border border-white/90 shadow-md flex flex-col items-center w-full">
                <button
                  type="button"
                  onClick={toggleCollapse}
                  className="w-11 h-11 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 flex items-center justify-center cursor-pointer transition-colors p-1.5"
                  title="Expand Sidebar"
                >
                  <img
                    src="/images/msk-favicon.png"
                    alt="MSK Logistics Emblem"
                    className="w-full h-full object-contain block select-none"
                    loading="eager"
                  />
                </button>
                <div className="h-[2px] w-6 rounded-full bg-gradient-to-r from-transparent via-[#ED171F] to-transparent my-1.5" />
                <button
                  type="button"
                  onClick={toggleCollapse}
                  className="w-full py-1 rounded-lg hover:bg-slate-200/70 text-[#0F294A] hover:text-[#ED171F] flex items-center justify-center transition-colors cursor-pointer"
                  title="Expand Sidebar"
                  aria-label="Expand Sidebar"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
              <div className="w-full mt-2.5 border-b border-[rgba(55,148,220,0.25)]" />
            </div>
          ) : (
            <>
              <div className="relative rounded-2xl bg-gradient-to-b from-white via-[#F8FAFC] to-[#EEF3F8] px-3 pt-2.5 pb-2 border border-white/95 shadow-[0_6px_20px_rgba(2,19,38,0.48)] overflow-hidden">
                <div className="absolute top-0 left-0 right-0 h-[3px] bg-gradient-to-r from-[#ED171F] via-[#DC2626] to-[#0F294A]" />

                {/* Desktop Collapse Button */}
                <button
                  type="button"
                  onClick={toggleCollapse}
                  className="hidden lg:flex absolute top-2 right-2 z-20 w-6 h-6 items-center justify-center rounded-md text-slate-500 hover:text-[#0F294A] hover:bg-slate-200/70 transition-colors cursor-pointer"
                  title="Collapse Sidebar"
                  aria-label="Collapse Sidebar"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>

                {/* Original MSK Transparent Logo */}
                <div className="flex items-center justify-center pt-0.5 pb-1.5 px-2 pr-5">
                  <img
                    src="/images/msk-logistics-logo-transparent.png"
                    alt="MSK Logistic Solution"
                    className="w-full max-h-[72px] object-contain object-center block select-none"
                    loading="eager"
                    onError={(e) => {
                      const img = e.currentTarget as HTMLImageElement;
                      if (!img.dataset.fallbackApplied) {
                        img.dataset.fallbackApplied = '1';
                        img.src = '/images/msk-logo.png';
                      }
                    }}
                  />
                </div>

                {/* Role Badge (Left) + Crisp Small ISO 9001:2015 Circle Emblem (Right) */}
                <div className="flex items-center justify-between pt-2 border-t border-slate-200/90 mt-0.5">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[9px] font-bold tracking-wider uppercase bg-[#0F294A] text-white border border-[#1E3A5F]">
                    {isAdmin ? (
                      <>
                        <ShieldCheck className="w-3 h-3 text-[#FF4D4F] shrink-0" />
                        <span>ADMIN</span>
                      </>
                    ) : isOperator ? (
                      <>
                        <Box className="w-3 h-3 text-[#60A5FA] shrink-0" />
                        <span>OPERATOR</span>
                      </>
                    ) : (
                      <>
                        <Landmark className="w-3 h-3 text-[#60A5FA] shrink-0" />
                        <span>ACCOUNTS</span>
                      </>
                    )}
                  </div>

                  <div
                    className="w-7 h-7 inline-flex items-center justify-center p-0.5 rounded-full bg-white border border-slate-200 shrink-0"
                    title="ISO 9001:2015 Certified"
                  >
                    <img
                      src="/images/iso-logo.png"
                      alt="ISO 9001:2015 Certified"
                      className="w-6 h-6 object-contain rounded-full block select-none"
                      loading="eager"
                    />
                  </div>
                </div>
              </div>
              <div className="mt-2.5 border-b border-[rgba(55,148,220,0.25)]" />
            </>
          )}
        </div>

        {/* ============================================================
            2. SCROLLABLE NAVIGATION SECTION ONLY
            ============================================================ */}
        <nav className="relative z-10 flex-1 min-h-0 overflow-y-auto px-2.5 py-1.5 space-y-2 custom-dark-scrollbar">
          {navGroups.map((group, groupIdx) => (
            <div key={group.id} className="space-y-0.5">
              {groupIdx > 0 && (
                <div className="pt-1 pb-1">
                  <div className="border-t border-[rgba(55,148,220,0.28)] mx-1" />
                </div>
              )}

              {!isCollapsed && (
                <div className="px-2.5 pt-0.5 pb-1 text-[9.5px] font-bold tracking-[0.09em] text-[#A9C3DF] uppercase select-none">
                  {group.label}
                </div>
              )}

              <div className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = currentTab === item.id;

                  return isCollapsed ? (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setCurrentTab(item.id);
                        if (onClose) onClose();
                      }}
                      className={`w-full relative flex items-center justify-center py-2.5 rounded-xl transition-all duration-150 cursor-pointer ${
                        isActive
                          ? 'bg-gradient-to-r from-[#F5222D] to-[#C90012] text-white shadow-md border border-red-400/35'
                          : 'text-[#DCEBFA] hover:text-white hover:bg-[#0B3764]/80 border border-transparent hover:border-[rgba(55,148,220,0.28)]'
                      }`}
                      title={item.label}
                      aria-label={item.label}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                    </button>
                  ) : (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setCurrentTab(item.id);
                        if (onClose) onClose();
                      }}
                      className={`w-full group relative flex items-center justify-between px-2.5 py-1.5 min-h-[34px] rounded-xl text-[12.5px] transition-all duration-150 cursor-pointer ${
                        isActive
                          ? 'bg-gradient-to-r from-[#F5222D] to-[#C90012] text-[#F7FAFF] font-bold shadow-[0_4px_16px_rgba(245,34,45,0.38)] border border-red-400/35'
                          : 'text-[#EAF2FD] hover:text-white hover:bg-[#0B3764]/75 font-medium border border-transparent hover:border-[rgba(55,148,220,0.28)]'
                      }`}
                    >
                      {isActive && (
                        <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-4 bg-white rounded-r-full shadow-sm" />
                      )}

                      <div className="flex items-center gap-2.5 min-w-0 pr-1">
                        <div
                          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                            isActive
                              ? 'bg-white/20 border border-white/30 text-white'
                              : 'bg-[#06264A] border border-[#124276] text-[#D8E9FF] group-hover:bg-[#0E3F73] group-hover:border-[rgba(55,148,220,0.40)] group-hover:text-white'
                          }`}
                        >
                          <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'stroke-[2.2]' : 'stroke-[1.8]'}`} />
                        </div>
                        <span className="truncate text-left tracking-tight">{item.label}</span>
                      </div>

                      <ChevronRight
                        className={`w-3.5 h-3.5 shrink-0 transition-all duration-150 ${
                          isActive
                            ? 'text-white stroke-[2.2]'
                            : 'text-[#A9C3DF]/55 group-hover:text-white group-hover:translate-x-0.5 stroke-[1.8]'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* ============================================================
            3. FIXED DESKTOP UPDATER & USER FOOTER
            ============================================================ */}
        <div className="relative z-10 shrink-0 border-t border-[rgba(55,148,220,0.28)] bg-[#031A35]/95">
          {isDesktop && (
            <div className="px-2.5 pt-2 pb-1">
              <button
                type="button"
                onClick={() => {
                  window.dispatchEvent(new CustomEvent('open-updater-modal'));
                  if (onClose) onClose();
                }}
                data-testid="sidebar-check-updates-btn"
                className={`w-full flex items-center ${
                  isCollapsed ? 'justify-center px-1.5' : 'justify-between px-3'
                } py-2 rounded-xl bg-[#0B3764]/85 hover:bg-[#124B85] border border-[rgba(55,148,220,0.42)] text-[#D8E9FF] hover:text-white text-[11.5px] font-bold transition-colors cursor-pointer`}
                title="About & Check for Updates"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <RefreshCw className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" />
                  {!isCollapsed && <span className="truncate">Check for Updates</span>}
                </span>
                {!isCollapsed && appVersion && (
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#031A35] text-sky-300 border border-[#1E3A5F] shrink-0">
                    v{appVersion}
                  </span>
                )}
              </button>
            </div>
          )}

          <div className="px-3 py-2.5 border-t border-[rgba(55,148,220,0.18)]">
            {isCollapsed ? (
              <div className="flex items-center justify-center">
                <div
                  className="w-8 h-8 rounded-full bg-[#ED171F] border-2 border-white/25 text-white flex items-center justify-center text-xs font-black uppercase shrink-0 shadow-[0_0_10px_rgba(237,23,31,0.45)]"
                  title={`${user?.name || 'Administrator'} (${userRoleDisplay})`}
                >
                  {userInitials}
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="w-8 h-8 rounded-full bg-[#ED171F] border-2 border-white/25 text-white flex items-center justify-center text-xs font-black uppercase shrink-0 shadow-[0_0_10px_rgba(237,23,31,0.45)]"
                  title={user?.name || 'Administrator'}
                >
                  {userInitials}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="text-[12px] font-bold text-[#F7FAFF] truncate leading-tight">
                      {user?.name || 'Administrator'}
                    </p>
                    <span
                      className="w-2 h-2 rounded-full bg-emerald-400 shrink-0 shadow-[0_0_6px_#34d399] ring-2 ring-[#031A35]"
                      title="Online"
                    />
                  </div>
                  <p className="text-[9.5px] text-[#A9C3DF] font-bold uppercase tracking-wider truncate mt-0.5">
                    {userRoleDisplay}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </aside>
    </>
  );
};

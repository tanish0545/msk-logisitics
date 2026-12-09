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

  const [appVersion, setAppVersion] = useState<string>(() => window.electronAPI?.version || '1.0.2');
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
          className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-[2px] lg:hidden transition-opacity duration-200"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      {/* Fixed-Height Sidebar Shell: Fixed Header + Scrollable Nav + Fixed Footer */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-50 flex flex-col h-screen select-none shrink-0 text-[#F7FAFF] border-r border-[#183E6B] transition-all duration-200 ease-out shadow-2xl lg:shadow-[2px_0_16px_rgba(3,26,53,0.28)] ${
          isCollapsed ? 'w-[74px]' : 'w-[264px] xl:w-[274px]'
        } max-w-[85vw] ${isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
        style={{
          background: 'linear-gradient(180deg, #041C38 0%, #072A52 52%, #031730 100%)',
        }}
        aria-label="Sidebar Navigation"
      >
        {/* Subtle Background Maritime Watermark */}
        <svg
          className="absolute bottom-14 left-0 right-0 w-full h-56 pointer-events-none z-0 opacity-[0.12]"
          viewBox="0 0 300 220"
          fill="none"
          preserveAspectRatio="xMidYMax slice"
          aria-hidden="true"
        >
          <path d="M 15 95 Q 110 25 210 60 T 285 40" stroke="#60A5FA" strokeWidth="0.9" strokeDasharray="4 4" />
          <path d="M 0 180 L 300 180" stroke="#3794DC" strokeWidth="0.9" />
          <path d="M 24 180 L 48 160 L 195 160 L 218 180 Z" fill="#0B3764" stroke="#3794DC" strokeWidth="0.9" />
          <rect x="65" y="145" width="24" height="14" stroke="#3794DC" strokeWidth="0.7" />
          <rect x="92" y="145" width="24" height="14" stroke="#3794DC" strokeWidth="0.7" />
          <rect x="119" y="145" width="24" height="14" stroke="#3794DC" strokeWidth="0.7" />
        </svg>

        {/* ============================================================
            1. FIXED BRAND HEADER
            ============================================================ */}
        <div className="relative z-10 shrink-0 px-2.5 pt-2.5 pb-2.5 border-b border-[#183E6B]/80">
          {/* Mobile Drawer Top Action Row (keeps X cleanly outside logo box) */}
          <div className="flex items-center justify-between lg:hidden mb-2 px-1">
            <span className="text-[10px] font-bold tracking-widest uppercase text-[#93C5FD]">
              MSK ERP Menu
            </span>
            <button
              type="button"
              onClick={onClose}
              className="w-7 h-7 rounded-lg bg-[#0A3260] hover:bg-[#10447F] text-[#D8E9FF] hover:text-white flex items-center justify-center transition-colors cursor-pointer border border-[#23548E]"
              aria-label="Close navigation menu"
              title="Close Menu"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {isCollapsed ? (
            <div className="flex flex-col items-center gap-2">
              <div className="w-full rounded-xl bg-white p-1.5 border border-white/90 shadow-sm flex flex-col items-center">
                <button
                  type="button"
                  onClick={toggleCollapse}
                  className="w-11 h-11 rounded-lg bg-white hover:bg-slate-50 flex items-center justify-center cursor-pointer transition-colors p-1"
                  title="Expand Sidebar"
                >
                  <img
                    src="/images/msk-favicon.png"
                    alt="MSK Logistics Emblem"
                    className="w-full h-full object-contain block select-none"
                    loading="eager"
                  />
                </button>
                <div className="h-[2px] w-7 rounded-full bg-[#ED171F] my-1.5" />
                <button
                  type="button"
                  onClick={toggleCollapse}
                  className="w-full py-1 rounded-md hover:bg-slate-100 text-[#0F294A] hover:text-[#ED171F] flex items-center justify-center transition-colors cursor-pointer"
                  title="Expand Sidebar"
                  aria-label="Expand Sidebar"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : (
            <div className="relative rounded-xl bg-white p-2.5 border border-white/95 shadow-[0_4px_16px_rgba(2,19,38,0.4)] overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-[3px] bg-gradient-to-r from-[#ED171F] via-[#DC2626] to-[#0F294A]" />

              {/* Desktop Collapse Button */}
              <button
                type="button"
                onClick={toggleCollapse}
                className="hidden lg:flex absolute top-2 right-2 z-20 w-6 h-6 items-center justify-center rounded-md text-slate-500 hover:text-[#0F294A] hover:bg-slate-100 transition-colors cursor-pointer"
                title="Collapse Sidebar"
                aria-label="Collapse Sidebar"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>

              {/* Original MSK Transparent Logo */}
              <div className="flex items-center justify-center pt-1 pb-1.5 px-2 pr-5">
                <img
                  src="/images/msk-logistics-logo-transparent.png"
                  alt="MSK Logistic Solution"
                  className="w-full max-h-[68px] object-contain object-center block select-none"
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

              {/* Role Pill + ISO Badge */}
              <div className="flex items-center justify-between pt-2 border-t border-slate-200/90 mt-0.5">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[9.5px] font-bold tracking-wider uppercase bg-[#0F294A] text-white">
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
                  className="inline-flex items-center justify-center p-0.5 rounded-full bg-white border border-slate-200"
                  title="ISO 9001:2015 Certified"
                >
                  <img
                    src="/images/iso-logo.png"
                    alt="ISO 9001:2015 Certified"
                    className="h-5.5 w-5.5 object-contain rounded-full block select-none"
                    loading="eager"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ============================================================
            2. SCROLLABLE NAVIGATION SECTION ONLY
            ============================================================ */}
        <nav className="relative z-10 flex-1 min-h-0 overflow-y-auto px-2.5 py-2.5 space-y-3 custom-dark-scrollbar">
          {navGroups.map((group, groupIdx) => (
            <div key={group.id} className="space-y-1">
              {groupIdx > 0 && (
                <div className="pb-1">
                  <div className="border-t border-[#183E6B]/80 mx-1" />
                </div>
              )}

              {!isCollapsed && (
                <div className="px-2.5 pb-0.5 text-[10px] font-bold tracking-widest text-[#8AB4DF] uppercase select-none">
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
                      className={`w-full relative flex items-center justify-center py-2.5 rounded-lg transition-all cursor-pointer ${
                        isActive
                          ? 'bg-[#ED171F] text-white shadow-sm'
                          : 'text-[#CFE2FA] hover:text-white hover:bg-[#0D3868]'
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
                      className={`w-full group relative flex items-center justify-between px-2.5 py-2 rounded-lg text-[12.5px] transition-all duration-150 cursor-pointer ${
                        isActive
                          ? 'bg-[#ED171F] text-white font-bold shadow-[0_3px_12px_rgba(237,23,31,0.35)]'
                          : 'text-[#DCEBFA] hover:text-white hover:bg-[#0B3563] font-medium'
                      }`}
                    >
                      {isActive && (
                        <span className="absolute left-0 top-1.5 bottom-1.5 w-1 bg-white rounded-r-full" />
                      )}

                      <div className="flex items-center gap-2.5 min-w-0 pr-1">
                        <div
                          className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 transition-colors ${
                            isActive
                              ? 'bg-white/20 text-white'
                              : 'bg-[#092C54] border border-[#1B4A7E] text-[#93C5FD] group-hover:bg-[#11427A] group-hover:text-white'
                          }`}
                        >
                          <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'stroke-[2.2]' : 'stroke-[1.8]'}`} />
                        </div>
                        <span className="truncate text-left tracking-tight">{item.label}</span>
                      </div>

                      <ChevronRight
                        className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                          isActive
                            ? 'text-white stroke-[2.2]'
                            : 'text-[#8AB4DF]/60 group-hover:text-white group-hover:translate-x-0.5'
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
        <div className="relative z-10 shrink-0 border-t border-[#183E6B]/85 bg-[#03162D]/95">
          {isDesktop && (
            <div className="px-2.5 pt-2.5 pb-1">
              <button
                type="button"
                onClick={() => {
                  window.dispatchEvent(new CustomEvent('open-updater-modal'));
                  if (onClose) onClose();
                }}
                data-testid="sidebar-check-updates-btn"
                className={`w-full flex items-center ${
                  isCollapsed ? 'justify-center px-1.5' : 'justify-between px-2.5'
                } py-2 rounded-lg bg-[#092E57] hover:bg-[#104076] border border-[#1F548E] text-[#D8E9FF] hover:text-white text-[11.5px] font-bold transition-colors cursor-pointer`}
                title="About & Check for Updates"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <RefreshCw className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" />
                  {!isCollapsed && <span className="truncate">Check for Updates</span>}
                </span>
                {!isCollapsed && (
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#031A35] text-sky-300 border border-[#1E3A5F] shrink-0">
                    v{appVersion}
                  </span>
                )}
              </button>
            </div>
          )}

          <div className="px-3 py-3">
            {isCollapsed ? (
              <div className="flex items-center justify-center">
                <div
                  className="w-8 h-8 rounded-full bg-[#ED171F] border-2 border-white/25 text-white flex items-center justify-center text-xs font-black uppercase shrink-0"
                  title={`${user?.name || 'Administrator'} (${userRoleDisplay})`}
                >
                  {userInitials}
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="w-8.5 h-8.5 rounded-full bg-[#ED171F] border-2 border-white/25 text-white flex items-center justify-center text-xs font-black uppercase shrink-0"
                  title={user?.name || 'Administrator'}
                >
                  {userInitials}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="text-[12px] font-bold text-white truncate leading-tight">
                      {user?.name || 'Administrator'}
                    </p>
                    <span
                      className="w-2 h-2 rounded-full bg-emerald-400 shrink-0 ring-2 ring-[#03162D]"
                      title="Online"
                    />
                  </div>
                  <p className="text-[10px] text-[#93C5FD] font-semibold uppercase tracking-wider truncate mt-0.5">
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

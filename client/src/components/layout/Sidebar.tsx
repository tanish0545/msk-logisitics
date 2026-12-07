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


/**
 * Dynamic extraction of initials from user name
 */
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

  const toggleCollapse = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('msk_sidebar_collapsed', String(next));
      } catch { }
      return next;
    });
  };

  // Support Escape key to close navigation drawer on mobile/tablet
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

  // Structured 3-section navigation menu as specified
  const isOperator = user?.role === 'DATA_ENTRY';
  const isDesktop = typeof window !== 'undefined' && Boolean(window.electronAPI?.isDesktop);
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
      {/* Mobile/Tablet Backdrop Overlay with Outside Tap to Close */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs lg:hidden transition-opacity duration-300"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      {/* Sidebar Drawer: Premium Dark Navy-to-Steel Logistics Navigation Panel */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-50 ${isCollapsed ? 'w-[78px] lg:w-[78px]' : 'w-[280px] lg:w-[290px] xl:w-[300px]'
          } max-w-[85vw] text-[#F7FAFF] border-r border-[rgba(55,148,220,0.30)] flex flex-col h-screen select-none shrink-0 transition-all duration-300 ease-in-out shadow-2xl lg:shadow-[4px_0_24px_rgba(3,26,53,0.50)] ${isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          }`}
        style={{
          background: 'linear-gradient(180deg, #031A35 0%, #06264A 50%, #031A35 100%)',
        }}
        aria-label="Sidebar Navigation"
      >
        {/* Mobile Close Button (X) */}
        <button
          type="button"
          onClick={onClose}
          className="lg:hidden absolute top-3.5 right-3.5 z-20 w-8 h-8 rounded-lg bg-[#06264A] hover:bg-[#0B3764] text-[#D8E9FF] hover:text-white flex items-center justify-center transition-colors cursor-pointer border border-[rgba(55,148,220,0.40)] shadow-sm"
          aria-label="Close navigation menu"
          title="Close Navigation"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Background Logistics Vector Artwork (Layered at bottom in background - subtle decorative watermark) */}
        <svg
          className="absolute bottom-0 left-0 right-0 w-full h-80 pointer-events-none z-0 opacity-[0.35]"
          viewBox="0 0 300 260"
          fill="none"
          preserveAspectRatio="xMidYMax slice"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="sidebarShipGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#3794DC" stopOpacity="0.25" />
              <stop offset="100%" stopColor="#0B3764" stopOpacity="0.05" />
            </linearGradient>
            <radialGradient id="nodeGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#3794DC" stopOpacity="0.3" />
              <stop offset="100%" stopColor="#3794DC" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Dotted Global Shipping Route Paths */}
          <path
            d="M 15 100 Q 100 25 210 65 T 285 45"
            stroke="#3794DC"
            strokeWidth="0.8"
            strokeDasharray="4 4"
          />
          <path
            d="M 45 140 Q 155 75 275 115"
            stroke="#3794DC"
            strokeWidth="0.8"
            strokeDasharray="3 3"
          />

          {/* Logistics Route Nodes */}
          <circle cx="210" cy="65" r="4" fill="url(#nodeGlow)" />
          <circle cx="210" cy="65" r="1.5" fill="#D8E9FF" />
          <circle cx="100" cy="50" r="3.5" fill="url(#nodeGlow)" />
          <circle cx="100" cy="50" r="1.5" fill="#D8E9FF" />
          <circle cx="275" cy="115" r="3.5" fill="url(#nodeGlow)" />
          <circle cx="275" cy="115" r="1.5" fill="#D8E9FF" />

          {/* Port Terminal Dock Line */}
          <path
            d="M 0 215 L 300 215 L 300 260 L 0 260 Z"
            fill="#06264A"
            fillOpacity="0.3"
          />
          <line x1="0" y1="215" x2="300" y2="215" stroke="#3794DC" strokeWidth="0.9" />

          {/* Container Cargo Ship Hull Outline */}
          <path
            d="M 20 215 L 48 192 L 195 192 L 222 215 Z"
            fill="url(#sidebarShipGrad)"
            stroke="#3794DC"
            strokeWidth="0.9"
          />
          <rect x="165" y="165" width="26" height="27" fill="#0B3764" stroke="#3794DC" strokeWidth="0.8" rx="1" />
          <line x1="165" y1="175" x2="191" y2="175" stroke="#3794DC" strokeWidth="0.6" />
          <line x1="178" y1="154" x2="178" y2="165" stroke="#3794DC" strokeWidth="0.9" />

          {/* Minimal Container-Stack Outline Line Art */}
          <g stroke="#3794DC" strokeWidth="0.7" fill="#06264A" fillOpacity="0.4">
            <rect x="52" y="179" width="25" height="13" rx="0.5" />
            <rect x="79" y="179" width="25" height="13" rx="0.5" />
            <rect x="106" y="179" width="25" height="13" rx="0.5" />
            <rect x="133" y="179" width="25" height="13" rx="0.5" />
            <rect x="65" y="165" width="25" height="13" rx="0.5" />
            <rect x="92" y="165" width="25" height="13" rx="0.5" />
            <rect x="119" y="165" width="25" height="13" rx="0.5" />
          </g>

          {/* Port STS Gantry Crane (Left) */}
          <g stroke="#3794DC" strokeWidth="0.8" strokeLinecap="round">
            <line x1="25" y1="215" x2="50" y2="115" />
            <line x1="65" y1="215" x2="50" y2="115" />
            <line x1="32" y1="182" x2="59" y2="182" strokeWidth="0.6" />
            <line x1="39" y1="149" x2="54" y2="149" strokeWidth="0.6" />
            <line x1="15" y1="115" x2="98" y2="115" strokeWidth="1" />
            <line x1="15" y1="111" x2="98" y2="111" strokeWidth="0.6" strokeDasharray="2 2" />
            <line x1="35" y1="115" x2="50" y2="82" />
            <line x1="65" y1="115" x2="50" y2="82" />
            <line x1="20" y1="115" x2="50" y2="82" strokeWidth="0.6" />
            <line x1="92" y1="115" x2="50" y2="82" strokeWidth="0.6" />
            <line x1="75" y1="115" x2="75" y2="142" strokeWidth="0.8" strokeDasharray="1 1" />
            <rect x="70" y="142" width="10" height="5" fill="#3794DC" stroke="none" />
          </g>

          {/* Port Gantry Crane (Right) */}
          <g stroke="#3794DC" strokeWidth="0.8" strokeLinecap="round" opacity="0.7">
            <line x1="215" y1="215" x2="238" y2="125" />
            <line x1="255" y1="215" x2="238" y2="125" />
            <line x1="205" y1="125" x2="285" y2="125" strokeWidth="0.9" />
            <line x1="225" y1="125" x2="238" y2="98" />
            <line x1="251" y1="125" x2="238" y2="98" />
          </g>

          {/* Water Surface Lines */}
          <path
            d="M 0 222 Q 35 220 70 222 T 140 222 T 210 222 T 280 222"
            stroke="#3794DC"
            strokeWidth="0.6"
            strokeDasharray="6 4"
          />
        </svg>

        {/* Top Branding Section — Crisp Original MSK Logo Card */}
        {isCollapsed ? (
          /* Collapsed Brand Hub */
          <div className="relative z-10 px-2 pt-3.5 pb-2 shrink-0 flex flex-col items-center">
            <div className="relative rounded-2xl bg-gradient-to-b from-white via-[#F8FAFC] to-[#EEF3F8] p-2 border border-white/85 shadow-md flex flex-col items-center w-full">
              <button
                type="button"
                onClick={toggleCollapse}
                className="relative group overflow-hidden shrink-0 w-12 h-12 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 flex items-center justify-center cursor-pointer transition-colors p-1.5 shadow-2xs"
                title="Expand Sidebar (MSK Logistics)"
              >
                <img
                  src="/images/msk-favicon.png"
                  alt="MSK Logistics Emblem"
                  className="w-full h-full object-contain block select-none"
                  loading="eager"
                />
                <div className="logo-shine-streak" aria-hidden="true" />
              </button>

              <div className="my-1.5 flex items-center justify-center w-7" aria-hidden="true">
                <div className="h-[2px] w-6 rounded-full bg-gradient-to-r from-transparent via-[#ED171F] to-transparent" />
              </div>

              <button
                type="button"
                onClick={toggleCollapse}
                className="p-1 rounded-lg hover:bg-slate-200/70 text-[#0F294A] hover:text-[#ED171F] transition-colors cursor-pointer"
                title="Expand Sidebar"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <div className="w-full mt-2.5 border-b border-[rgba(55,148,220,0.25)]" />
          </div>
        ) : (
          /* Expanded Brand Hub — Clean White Corporate Card Preserving Original Black Road & Black Text */
          <div className="relative z-10 px-3 pt-3.5 pb-2 shrink-0">
            <div className="relative rounded-2xl bg-gradient-to-b from-white via-[#F8FAFC] to-[#EEF3F8] p-3 border border-white/90 shadow-[0_6px_22px_rgba(2,19,38,0.55)] overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-[3px] bg-gradient-to-r from-[#ED171F] via-[#DC2626] to-[#0F294A]" />

              {/* Clean Top-Right Collapse Button */}
              <button
                type="button"
                onClick={toggleCollapse}
                className="hidden lg:flex absolute top-2 right-2 z-20 p-1 rounded-md text-slate-500 hover:text-[#0F294A] hover:bg-slate-200/70 transition-colors cursor-pointer"
                title="Collapse Sidebar"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>

              {/* Original Transparent MSK Logo (Red MSK, Black Logistic Solution, Black Road Curve) */}
              <div className="relative group overflow-hidden flex items-center justify-center pt-1 pb-1.5 px-1 pr-4">
                <img
                  src="/images/msk-logistics-logo-transparent.png"
                  alt="MSK Logistic Solution"
                  className="w-full max-h-[84px] sm:max-h-[90px] object-contain object-center block select-none"
                  loading="eager"
                  onError={(e) => {
                    const img = e.currentTarget as HTMLImageElement;
                    if (!img.dataset.fallbackApplied) {
                      img.dataset.fallbackApplied = '1';
                      img.src = '/images/msk-logo.png';
                    }
                  }}
                />
                <div className="logo-shine-streak" aria-hidden="true" />
              </div>

              {/* Divider & Footer: [ ROLE BADGE ] & [ GENUINE ISO 9001:2015 LOGO ] */}
              <div className="flex items-center justify-between pt-2 border-t border-slate-200/90 mt-1">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[9px] font-bold tracking-wider uppercase bg-[#0F294A] text-white border border-[#1E3A5F] shadow-2xs">
                  {isAdmin ? (
                    <>
                      <ShieldCheck className="w-3.5 h-3.5 text-[#FF4D4F]" />
                      <span>ADMIN</span>
                    </>
                  ) : isOperator ? (
                    <>
                      <Box className="w-3.5 h-3.5 text-[#60A5FA]" />
                      <span>OPERATOR</span>
                    </>
                  ) : (
                    <>
                      <Landmark className="w-3.5 h-3.5 text-[#60A5FA]" />
                      <span>ACCOUNTS</span>
                    </>
                  )}
                </div>

                <div
                  className="inline-flex items-center justify-center p-0.5 rounded-full bg-white border border-slate-200 shadow-2xs"
                  title="ISO 9001:2015 Certified"
                >
                  <img
                    src="/images/iso-logo.png"
                    alt="ISO 9001:2015 Certified"
                    className="h-6 w-6 object-contain rounded-full block select-none"
                    loading="eager"
                  />
                </div>
              </div>
            </div>

            <div className="mt-2.5 border-b border-[rgba(55,148,220,0.25)]" />
          </div>
        )}

        {/* Navigation Menu with 3 Sections */}
        <nav className="relative z-10 flex-1 overflow-y-auto px-2 sm:px-3 py-1 space-y-2 custom-dark-scrollbar">
          {navGroups.map((group, groupIdx) => (
            <div key={group.id} className="space-y-0.5">
              {groupIdx > 0 && (
                <div className="pt-1.5 pb-0.5">
                  <div className="border-t border-[rgba(55,148,220,0.30)] mx-1" />
                </div>
              )}

              {!isCollapsed && (
                <div className="px-3 pt-1 pb-0.5 text-[9.5px] font-bold tracking-wider text-[#A9C3DF]/90 uppercase select-none drop-shadow-[0_1px_2px_rgba(3,26,53,0.95)]">
                  {group.label}
                </div>
              )}

              <div className="space-y-0.5">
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
                      className={`w-full group relative flex items-center justify-center py-2.5 rounded-xl transition-all cursor-pointer ${isActive
                        ? 'bg-gradient-to-r from-[#F5222D] to-[#C90012] text-white shadow-md'
                        : 'text-[#F7FAFF]/80 hover:text-white hover:bg-[#06264A]/80'
                        }`}
                      title={item.label}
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
                      className={`w-full group relative flex items-center justify-between px-2.5 py-1.5 min-h-[36px] rounded-xl text-[12.5px] transition-all duration-150 cursor-pointer ${isActive
                        ? 'bg-gradient-to-r from-[#F5222D] to-[#C90012] text-[#F7FAFF] font-bold shadow-[0_4px_20px_rgba(245,34,45,0.40)] border border-red-500/30'
                        : 'text-[#F7FAFF]/90 hover:text-white hover:bg-[#06264A]/80 font-medium border border-transparent hover:border-[rgba(55,148,220,0.30)]'
                        }`}
                    >
                      {isActive && (
                        <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1.5 h-4.5 bg-white rounded-r-full shadow-sm" />
                      )}

                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-7.5 h-7.5 rounded-lg flex items-center justify-center shrink-0 transition-colors ${isActive
                            ? 'bg-white/20 border border-white/30 text-white'
                            : 'bg-[#06264A] border border-[#0B3764] text-[#D8E9FF] group-hover:bg-[#0B3764] group-hover:border-[rgba(55,148,220,0.40)] group-hover:text-white'
                            }`}
                        >
                          <Icon
                            className={`w-3.5 h-3.5 transition-colors ${isActive ? 'stroke-[2.2]' : 'stroke-[1.8]'
                              }`}
                          />
                        </div>

                        <span className="truncate text-left tracking-tight drop-shadow-[0_1px_2px_rgba(3,26,53,0.95)]">
                          {item.label}
                        </span>
                      </div>

                      <ChevronRight
                        className={`w-3.5 h-3.5 shrink-0 transition-all duration-150 ${isActive
                          ? 'text-white stroke-[2.2]'
                          : 'text-[#D8E9FF]/50 group-hover:text-white group-hover:translate-x-0.5 stroke-[1.8]'
                          }`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Desktop-Only Visible Software Update Control (Accessible to All Desktop Roles) */}
        {isDesktop && (
          <div className="relative z-10 px-2 sm:px-3 pb-2 pt-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                window.dispatchEvent(new CustomEvent('open-updater-modal'));
                if (onClose) onClose();
              }}
              data-testid="sidebar-check-updates-btn"
              className={`w-full flex items-center ${isCollapsed ? 'justify-center px-1.5' : 'justify-between px-3'} py-2 rounded-xl bg-[#0B3764]/80 hover:bg-[#124B85] border border-[rgba(55,148,220,0.45)] text-[#D8E9FF] hover:text-white text-[11.5px] font-bold transition-colors cursor-pointer`}
              title="About & Check for Updates"
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <RefreshCw className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" />
                {!isCollapsed && <span className="truncate">Check for Updates</span>}
              </span>
              {!isCollapsed && (
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#031A35] text-sky-300 border border-[#1E3A5F]">
                  v1.0.2
                </span>
              )}
            </button>
          </div>
        )}

        {/* Bottom Profile Section */}
        <div className="relative z-10 px-2 sm:px-3.5 py-3 border-t border-[rgba(55,148,220,0.30)] bg-[#031A35]/95 backdrop-blur-md">
          {isCollapsed ? (
            <div className="flex items-center justify-center">
              <div
                className="w-8 h-8 rounded-full bg-[#ED171F] border-2 border-white/20 text-[#F7FAFF] flex items-center justify-center text-xs font-black uppercase shrink-0 shadow-[0_0_12px_rgba(237,23,31,0.50)] tracking-wider"
                title={`${user?.name || 'Administrator'} (${userRoleDisplay})`}
              >
                {userInitials}
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5 overflow-hidden min-w-0">
                <div
                  className="w-8.5 h-8.5 rounded-full bg-[#ED171F] border-2 border-white/20 text-[#F7FAFF] flex items-center justify-center text-xs font-black uppercase shrink-0 shadow-[0_0_12px_rgba(237,23,31,0.50)] tracking-wider"
                  title={user?.name || 'Administrator'}
                >
                  {userInitials}
                </div>

                <div className="truncate min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="text-[12px] font-bold text-[#F7FAFF] truncate leading-tight">
                      {user?.name || 'Administrator'}
                    </p>
                    <span
                      className="w-2 h-2 rounded-full bg-emerald-400 shrink-0 shadow-[0_0_8px_#34d399] ring-2 ring-[#031A35]"
                      title="Online"
                    />
                  </div>
                  <p className="text-[9.5px] text-[#A9C3DF] font-bold uppercase tracking-wider truncate mt-0.5">
                    {userRoleDisplay}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </aside>
    </>
  );
};

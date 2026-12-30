import React, { useState, useEffect } from 'react';
import {
  Settings,
  Save,
  Loader2,
  Building,
  FileText,
  CreditCard,
  Box,
  Image as ImageIcon,
  CheckCircle2,
  PenTool,
  Award,
  Laptop,
  ShieldCheck,
  Globe,
  Upload,
  Trash2,
  RefreshCw,
  Download,
  RotateCw,
  AlertCircle,
} from 'lucide-react';
import { api } from '../services/api';
import {
  CompanySettings,
  UpdaterStatus,
  UpdateInfo,
  DownloadProgress,
  InvoiceNumberingConfig,
  InvoiceNumberingRule,
  NumberingBillTypeKey,
  PeriodFormat,
  SequenceResetMode,
  DEFAULT_INVOICE_NUMBERING_CONFIG,
  formatInvoiceNumberPreview,
} from '../types/index';
import { MSK_REGISTERED_OFFICE_ADDRESS, MSK_GOOGLE_MAPS_URL, resolveStandardInvoiceTermsLines } from '../constants/company';
import { WhatsNewPanel } from '../components/common/WhatsNewPanel';

const NUMBERING_BILL_ORDER: NumberingBillTypeKey[] = [
  'TAX_INVOICE',
  'HT_BILL',
  'EMPTY_CONTAINER',
  'CREDIT_NOTE',
  'FORWARDING',
  'CLEARANCE_BILL',
  'PROFORMA',
];

const SEPARATOR_OPTIONS = [
  { value: '/', label: '/' },
  { value: '-', label: '-' },
  { value: '_', label: '_' },
  { value: '.', label: '.' },
  { value: '', label: 'None' },
];

const PERIOD_FORMAT_OPTIONS: { value: PeriodFormat; label: string }[] = [
  { value: 'MonYY', label: 'Dec26 (Title)' },
  { value: 'MMMYY', label: 'DEC26 (Upper)' },
  { value: 'MMYY', label: '1226 (MMYY)' },
  { value: 'FY', label: '2026-27 (FY)' },
  { value: 'YYYY', label: '2026 (Year)' },
  { value: 'NONE', label: 'No Period' },
];

const RESET_PERIOD_OPTIONS: { value: SequenceResetMode; label: string }[] = [
  { value: 'MONTHLY', label: 'Monthly' },
  { value: 'YEARLY_FY', label: 'Yearly (FY)' },
  { value: 'NEVER', label: 'Continuous' },
];

const mergeNumberingConfig = (incoming?: Partial<InvoiceNumberingConfig> | null): InvoiceNumberingConfig => {
  const merged = {} as InvoiceNumberingConfig;
  for (const key of NUMBERING_BILL_ORDER) {
    merged[key] = {
      ...DEFAULT_INVOICE_NUMBERING_CONFIG[key],
      ...(incoming?.[key] || {}),
      billType: key,
      label: DEFAULT_INVOICE_NUMBERING_CONFIG[key].label,
    };
  }
  return merged;
};

const compareSemver = (a: string, b: string): number => {
  const pa = a.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
};

export const SettingsPage: React.FC = () => {
  const [settings, setSettings] = useState<CompanySettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [sampleNumberDate, setSampleNumberDate] = useState<string>(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  });

  const isDesktop = typeof window !== 'undefined' && Boolean(window.electronAPI?.isDesktop);
  const [currentVersion, setCurrentVersion] = useState<string>(() => window.electronAPI?.version || '');
  const [updateStatus, setUpdateStatus] = useState<UpdaterStatus>('idle');
  const [latestVersion, setLatestVersion] = useState<string | null>(null);
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgress | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [updateNote, setUpdateNote] = useState<string | null>(null);
  const [justUpdatedFrom, setJustUpdatedFrom] = useState<string | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const [data, verRes] = await Promise.all([
          api.getSettings(),
          api.getSystemVersion().catch(() => null),
        ]);
        setSettings(data ? {
          ...data,
          termsAndConditions: resolveStandardInvoiceTermsLines(data.termsAndConditions).join('\n'),
          invoiceNumberingConfig: mergeNumberingConfig(data.invoiceNumberingConfig),
        } : data);
        if (verRes?.version && !window.electronAPI?.isDesktop) {
          setCurrentVersion(verRes.version);
        }
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    };
    fetchSettings();
  }, []);

  useEffect(() => {
    if (!isDesktop || !window.electronAPI) return;

    window.electronAPI.getVersion().then((v) => {
      if (v) setCurrentVersion(v);
    }).catch(() => {});

    window.electronAPI.getUpdaterState?.().then((state) => {
      if (!state) return;
      if (state.status) setUpdateStatus(state.status);
      if (state.currentVersion) setCurrentVersion(state.currentVersion);
      if (state.latestVersion !== undefined) setLatestVersion(state.latestVersion || null);
      if (state.lastCheckedAt) setLastCheckedAt(state.lastCheckedAt);
      if (state.justUpdatedFrom !== undefined) setJustUpdatedFrom(state.justUpdatedFrom || null);
      if (state.info) setUpdateInfo(state.info);
      if (state.progress) setDownloadProgress(state.progress);
      if (state.error) setUpdateError(state.error);
    }).catch(() => {});

    const unsubStatus = window.electronAPI.onUpdaterStatus((payload) => {
      setUpdateStatus(payload.status);
      if (payload.currentVersion) setCurrentVersion(payload.currentVersion);
      if (payload.latestVersion !== undefined) setLatestVersion(payload.latestVersion || null);
      if (payload.lastCheckedAt) setLastCheckedAt(payload.lastCheckedAt);
      if (payload.justUpdatedFrom !== undefined) setJustUpdatedFrom(payload.justUpdatedFrom || null);
      if (payload.info !== undefined) setUpdateInfo(payload.info || null);
      if (payload.progress !== undefined) setDownloadProgress(payload.progress || null);
      setUpdateError(payload.error || null);
      if (payload.status === 'not-available') {
        const ver = payload.currentVersion || currentVersion;
        setUpdateNote(`MSK Logistics ERP${ver ? ` v${ver}` : ''} is the latest version available.`);
      } else if (payload.status === 'available' || payload.status === 'downloaded' || payload.status === 'updated') {
        setUpdateNote(null);
      }
    });

    const unsubProg = window.electronAPI.onDownloadProgress((prog) => {
      setDownloadProgress(prog);
      setUpdateStatus('downloading');
    });

    return () => {
      unsubStatus();
      unsubProg();
    };
  }, [isDesktop]);

  const handleCheckForUpdates = async () => {
    setUpdateError(null);
    setUpdateNote(null);
    setLastCheckedAt(new Date().toISOString());

    if (isDesktop && window.electronAPI) {
      setUpdateStatus('checking');
      try {
        const res = await window.electronAPI.checkForUpdates();
        if (res.version) setCurrentVersion(res.version);
        if (res.latestVersion) setLatestVersion(res.latestVersion);
        if (!res.success || res.error) {
          setLatestVersion(null);
          if (res.info) setUpdateInfo(res.info);
          setUpdateError(res.error || 'Unable to check for updates right now. Please try again later.');
          setUpdateStatus('error');
        } else if (res.updateAvailable) {
          setUpdateStatus('available');
          if (res.info) setUpdateInfo(res.info);
        } else {
          setUpdateStatus('not-available');
          setLatestVersion(res.latestVersion || res.version || currentVersion);
          if (res.info) setUpdateInfo(res.info);
          setUpdateNote(res.message || 'You are running the latest version of MSK Logistics ERP.');
        }
      } catch {
        setLatestVersion(null);
        setUpdateError('Unable to check for updates right now. Please try again later.');
        setUpdateStatus('error');
      }
      return;
    }

    // Web runtime: check via server-side update metadata service (keeps provider details private)
    setUpdateStatus('checking');
    try {
      const [verRes, latest] = await Promise.all([
        api.getSystemVersion().catch(() => null),
        api.getLatestUpdateInfo(),
      ]);
      const cur = verRes?.version || currentVersion;
      if (verRes?.version) setCurrentVersion(verRes.version);
      const remoteVer = latest?.version || cur;
      const realInfo: UpdateInfo = {
        version: remoteVer,
        releaseDate: latest?.releaseDate,
        releaseName: latest?.releaseName || `MSK Logistics ERP v${remoteVer}`,
        releaseNotes: typeof latest?.releaseNotes === 'string' ? latest.releaseNotes : '',
        fileSize: latest?.fileSize ?? undefined,
      };
      setUpdateInfo(realInfo);

      if (!latest?.hasDesktopInstaller) {
        setLatestVersion(remoteVer || null);
        setUpdateStatus('error');
        setUpdateError('No desktop update package is currently available. Please check again later.');
        return;
      }
      setLatestVersion(remoteVer);
      if (cur && remoteVer && compareSemver(remoteVer, cur) > 0) {
        setUpdateStatus('available');
      } else {
        setUpdateStatus('not-available');
        setUpdateNote(`Your MSK Logistics ERP (v${cur || remoteVer}) is up to date.`);
      }
    } catch (err: any) {
      setLatestVersion(null);
      setUpdateError(err?.message || 'Unable to reach the update service right now. Please try again later.');
      setUpdateStatus('error');
    }
  };

  const handleDownloadUpdate = async () => {
    if (!isDesktop || !window.electronAPI) return;
    setUpdateError(null);
    setUpdateStatus('downloading');
    try {
      const res = await window.electronAPI.downloadUpdate();
      if (!res.success && res.error) {
        setUpdateError(res.error);
        setUpdateStatus('error');
      }
    } catch (err: any) {
      setUpdateError(err?.message || 'Download failed.');
      setUpdateStatus('error');
    }
  };

  const handleInstallUpdate = () => {
    if (!isDesktop || !window.electronAPI) return;
    window.electronAPI.installUpdate();
  };

  const formatBytes = (bytes: number) => {
    if (!bytes) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setSavedSuccess(false);
    try {
      const normalizedConfig = mergeNumberingConfig(settings.invoiceNumberingConfig);
      const payload = {
        ...settings,
        invoicePrefix: `${normalizedConfig.HT_BILL.prefix}/${normalizedConfig.HT_BILL.code}`,
        invoiceNumberingConfig: normalizedConfig,
      };
      const updated = await api.updateSettings(payload);
      setSettings(updated ? {
        ...updated,
        termsAndConditions: resolveStandardInvoiceTermsLines(updated.termsAndConditions).join('\n'),
        invoiceNumberingConfig: mergeNumberingConfig(updated.invoiceNumberingConfig),
      } : updated);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    } catch (e) {
      alert('Error updating settings');
    } finally {
      setSaving(false);
    }
  };

  const updateNumberingRule = (key: NumberingBillTypeKey, patch: Partial<InvoiceNumberingRule>) => {
    setSettings((prev) => {
      if (!prev) return prev;
      const cfg = mergeNumberingConfig(prev.invoiceNumberingConfig);
      const nextRule: InvoiceNumberingRule = { ...cfg[key], ...patch, billType: key, label: DEFAULT_INVOICE_NUMBERING_CONFIG[key].label };
      const nextCfg: InvoiceNumberingConfig = { ...cfg, [key]: nextRule };
      return {
        ...prev,
        invoicePrefix: `${nextCfg.HT_BILL.prefix}/${nextCfg.HT_BILL.code}`,
        invoiceNumberingConfig: nextCfg,
      };
    });
  };

  const handleSignatureFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !settings) return;
    if (!file.type.startsWith('image/')) {
      alert('Please select a PNG, JPG, or WebP image file.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) return;
      const img = new Image();
      img.onload = () => {
        const maxW = 500;
        const maxH = 180;
        let w = img.width;
        let h = img.height;
        const ratio = Math.min(maxW / w, maxH / h, 1);
        w = Math.max(1, Math.round(w * ratio));
        h = Math.max(1, Math.round(h * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const pngDataUrl = canvas.toDataURL('image/png');
          setSettings((prev) => (prev ? { ...prev, signatureUrl: pngDataUrl } : prev));
        } else {
          setSettings((prev) => (prev ? { ...prev, signatureUrl: result } : prev));
        }
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-400">
        <Loader2 className="w-6 h-6 animate-spin text-red-600 mr-2" />
        <span>Loading Settings...</span>
      </div>
    );
  }

  if (!settings) return null;

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-6 rounded-xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <Settings className="w-5 h-5 text-red-600" />
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">System & Company Settings</h1>
            {currentVersion && (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-[#EEF3F8] text-[#0F294A] border border-slate-300">
                v{currentVersion}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Configure MSK LOGISTIC SOLUTION branding, logos, ISO stamp, banking credentials, software updates, and operational rules.
          </p>
        </div>
      </div>

      {/* Application Version & Software Update Section (Always Visible Above the Fold) */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-xs space-y-4 text-xs" data-testid="settings-software-updates-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-red-50 border border-red-100 flex items-center justify-center text-red-600">
              <Laptop className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Application Version &amp; Software Updates</h2>
              <p className="text-[11px] text-slate-500">
                View your installed version, check for new features and fixes, and install software updates safely.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!isDesktop && (
              <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                <Globe className="w-3 h-3 text-emerald-600" />
                <span>Web Edition</span>
              </span>
            )}
            <button
              type="button"
              onClick={handleCheckForUpdates}
              disabled={updateStatus === 'checking' || updateStatus === 'downloading'}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F294A] hover:bg-[#1a3f70] text-white font-bold text-xs shadow-xs transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${updateStatus === 'checking' ? 'animate-spin' : ''}`} />
              <span>{updateStatus === 'checking' ? 'Checking Updates...' : updateStatus === 'error' ? 'Retry Check for Updates' : 'Check for Updates'}</span>
            </button>
          </div>
        </div>

        {/* Version Information Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
          <div className="p-3.5 bg-slate-50 rounded-lg border border-slate-200">
            <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Application</span>
            <span className="font-bold text-slate-900 text-xs mt-0.5 block">MSK Logistics ERP</span>
            <span className="text-[10px] text-slate-500">
              {isDesktop ? 'Windows Desktop Edition' : 'Web Application'}
            </span>
          </div>

          <div className="p-3.5 bg-slate-50 rounded-lg border border-slate-200">
            <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Installed Version</span>
            <span className="font-mono font-bold text-[#0F294A] text-sm mt-0.5 block">
              {currentVersion ? `v${currentVersion}` : '—'}
            </span>
            <span className="text-[10px] text-slate-500">Current Release</span>
          </div>

          <div className="p-3.5 bg-slate-50 rounded-lg border border-slate-200">
            <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Available Version</span>
            <span className="font-mono font-bold text-slate-900 text-sm mt-0.5 block">
              {latestVersion ? `v${latestVersion}` : '—'}
            </span>
            <span className="text-[10px] text-slate-500">
              {lastCheckedAt ? `Checked ${new Date(lastCheckedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : 'Click Check for Updates'}
            </span>
          </div>

          <div className="p-3.5 bg-slate-50 rounded-lg border border-slate-200">
            <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Update Status</span>
            <div className="mt-1">
              {updateStatus === 'available' ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                  <Download className="w-3 h-3 text-amber-600" />
                  Update Available
                </span>
              ) : updateStatus === 'downloading' ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                  <RefreshCw className="w-3 h-3 animate-spin" />
                  Downloading {downloadProgress?.percent || 0}%
                </span>
              ) : updateStatus === 'downloaded' ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  Restart Required
                </span>
              ) : updateStatus === 'installing' ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                  <RefreshCw className="w-3 h-3 animate-spin" />
                  Installing Update
                </span>
              ) : updateStatus === 'updated' ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  Update Successful
                </span>
              ) : updateStatus === 'error' ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                  <AlertCircle className="w-3 h-3 text-rose-600" />
                  Update Failed
                </span>
              ) : updateStatus === 'not-available' ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  Up to Date
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <ShieldCheck className="w-3 h-3 text-emerald-600" />
                  Ready
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Dynamic Update Result / Download / Install Controls */}
        {updateStatus === 'not-available' && (
          <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-2.5 text-emerald-900">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-xs">Your software is up to date.</p>
              <p className="text-[11px] text-emerald-800 mt-0.5">
                {updateNote || `MSK Logistics ERP${currentVersion ? ` v${currentVersion}` : ''} is the latest version available.`}
              </p>
            </div>
          </div>
        )}

        {updateStatus === 'updated' && (
          <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-2.5 text-emerald-900">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-xs">Update successful — now running v{currentVersion}</p>
              <p className="text-[11px] text-emerald-800 mt-0.5">
                {justUpdatedFrom ? `Updated cleanly from v${justUpdatedFrom} to v${currentVersion}. ` : ''}
                All company settings and records are safely preserved.
              </p>
            </div>
          </div>
        )}

        {updateStatus === 'installing' && (
          <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-xl flex items-center gap-2.5 text-blue-900">
            <RefreshCw className="w-4 h-4 text-blue-700 animate-spin shrink-0" />
            <div>
              <p className="font-bold text-xs">Installing update...</p>
              <p className="text-[11px] text-blue-800 mt-0.5">
                Closing safely and applying the update. The application will reopen automatically.
              </p>
            </div>
          </div>
        )}

        {updateStatus === 'available' && updateInfo && (
          <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-amber-950">
            <div>
              <p className="font-bold text-xs">New Software Update Available: v{updateInfo.version}</p>
              <p className="text-[11px] text-amber-800 mt-0.5">
                {isDesktop
                  ? 'MSK Logistics ERP updates are available to improve your software experience, performance and reliability.'
                  : 'Open the installed MSK Logistics ERP desktop app and click Check for Updates to install this version.'}
              </p>
            </div>
            {isDesktop && (
              <button
                type="button"
                onClick={handleDownloadUpdate}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold text-xs cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Update</span>
              </button>
            )}
          </div>
        )}

        {updateStatus === 'downloading' && downloadProgress && (
          <div className="p-4 bg-blue-50/70 border border-blue-200 rounded-xl space-y-2">
            <div className="flex items-center justify-between font-bold text-blue-900">
              <span>Downloading Software Update...</span>
              <span className="font-mono">{downloadProgress.percent}%</span>
            </div>
            <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
              <div className="h-full bg-red-600 transition-all duration-200" style={{ width: `${downloadProgress.percent}%` }} />
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-600">
              <span>{formatBytes(downloadProgress.transferred)} / {formatBytes(downloadProgress.total)}</span>
              {downloadProgress.bytesPerSecond > 0 && <span>{formatBytes(downloadProgress.bytesPerSecond)}/s</span>}
            </div>
          </div>
        )}

        {updateStatus === 'downloaded' && (
          <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-emerald-950">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-xs">Download completed — Restart required (v{updateInfo?.version || latestVersion})</p>
                <p className="text-[11px] text-emerald-800">
                  Click Restart to Update to close, install, and relaunch while keeping all company settings and business records intact.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleInstallUpdate}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>Restart to Update</span>
            </button>
          </div>
        )}

        {updateInfo && (
          <WhatsNewPanel
            version={updateInfo.version}
            releaseDate={updateInfo.releaseDate}
            releaseNotes={updateInfo.releaseNotes}
            fileSize={updateInfo.fileSize}
            defaultExpanded={updateStatus === 'available' || updateStatus === 'downloaded' || updateStatus === 'not-available'}
            isAvailableUpdate={updateStatus === 'available' || updateStatus === 'downloaded'}
          />
        )}

        {updateError && (
          <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-rose-900">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-xs">Update Check Error</p>
                <p className="text-[11px] text-rose-800 mt-0.5">{updateError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleCheckForUpdates}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-6 text-xs">
        {/* Company Branding & Asset Logos Section */}
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-xs space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <ImageIcon className="w-4 h-4 text-red-600" />
            <h2 className="text-sm font-bold text-slate-900">Branding & Official Certificate Assets</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            {/* MSK Logo Field & Preview */}
            <div className="space-y-2 border border-slate-200 rounded-lg p-3 bg-slate-50/50">
              <label className="block font-bold text-slate-800">MSK Company Logo Asset</label>
              <input
                type="text"
                value={settings.logoUrl || '/images/msk-logo.png'}
                onChange={(e) => setSettings({ ...settings, logoUrl: e.target.value })}
                className="w-full rounded border border-slate-300 p-2 font-mono text-[11px]"
                placeholder="/images/msk-logo.png"
              />
              <div className="h-20 bg-white border border-slate-200 rounded flex items-center justify-center p-2">
                <img
                  src={settings.logoUrl || '/images/msk-logo.png'}
                  alt="MSK Logo Preview"
                  className="max-h-full max-w-full object-contain"
                  onError={(e) => {
                    (e.target as HTMLElement).style.display = 'none';
                  }}
                />
              </div>
              <p className="text-[10px] text-slate-500">Official MSK LOGISTIC SOLUTION logo asset</p>
            </div>

            {/* ISO 9001:2015 Logo Field & Preview */}
            <div className="space-y-2 border border-slate-200 rounded-lg p-3 bg-slate-50/50">
              <label className="block font-bold text-slate-800 flex items-center gap-1">
                <Award className="w-3.5 h-3.5 text-blue-600" />
                <span>ISO 9001:2015 Certification</span>
              </label>
              <input
                type="text"
                value={settings.isoLogoUrl || '/images/iso-logo.png'}
                onChange={(e) => setSettings({ ...settings, isoLogoUrl: e.target.value })}
                className="w-full rounded border border-slate-300 p-2 font-mono text-[11px]"
                placeholder="/images/iso-logo.png"
              />
              <div className="h-20 bg-white border border-slate-200 rounded flex items-center justify-center p-2">
                <img
                  src={settings.isoLogoUrl || '/images/iso-logo.png'}
                  alt="ISO Logo Preview"
                  className="max-h-full max-w-full object-contain"
                  onError={(e) => {
                    (e.target as HTMLElement).style.display = 'none';
                  }}
                />
              </div>
              <p className="text-[10px] text-slate-500">Appears on tax invoice header & official PDF</p>
            </div>

            {/* Authorized Signature Field & Upload Preview */}
            <div className="space-y-2 border border-slate-200 rounded-lg p-3 bg-slate-50/50">
              <label className="block font-bold text-slate-800 flex items-center justify-between gap-1">
                <span className="inline-flex items-center gap-1">
                  <PenTool className="w-3.5 h-3.5 text-amber-600" />
                  <span>Authorized Signature</span>
                </span>
                <div className="flex items-center gap-1.5">
                  <label className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[10px] font-bold cursor-pointer">
                    <Upload className="w-3 h-3" />
                    <span>Upload</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleSignatureFileChange}
                      className="hidden"
                    />
                  </label>
                  {settings.signatureUrl && (
                    <button
                      type="button"
                      onClick={() => setSettings({ ...settings, signatureUrl: '' })}
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-[10px] font-bold cursor-pointer"
                      title="Remove Signature"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </label>
              <input
                type="text"
                value={settings.signatureUrl?.startsWith('data:') ? 'Uploaded image ready (click Save to apply)' : (settings.signatureUrl || '')}
                onChange={(e) => setSettings({ ...settings, signatureUrl: e.target.value })}
                readOnly={Boolean(settings.signatureUrl?.startsWith('data:'))}
                className="w-full rounded border border-slate-300 p-2 font-mono text-[11px] bg-white"
                placeholder="Upload PNG/JPG or enter /images/signature.png"
              />
              <div className="h-20 bg-white border border-slate-200 rounded flex items-center justify-center p-2 text-slate-400">
                {settings.signatureUrl ? (
                  <img
                    src={settings.signatureUrl}
                    alt="Signature Preview"
                    className="max-h-full max-w-full object-contain"
                    onError={(e) => {
                      (e.target as HTMLElement).style.display = 'none';
                    }}
                  />
                ) : (
                  <span className="italic text-[11px]">No signature image configured (prints blank sign box)</span>
                )}
              </div>
              <p className="text-[10px] text-slate-500">Transparent PNG recommended; prints above Authorised Signatory.</p>
            </div>
          </div>

          <div className="pt-2">
            <label className="block font-medium text-slate-700 mb-1">Tax Invoice Official Title</label>
            <input
              type="text"
              value={settings.invoiceTitle || 'TAX INVOICE (EXPORT STUFFING CONTAINER)'}
              onChange={(e) => setSettings({ ...settings, invoiceTitle: e.target.value })}
              className="w-full rounded border border-slate-300 p-2 font-semibold"
            />
          </div>
        </div>

        {/* Company Profile Section */}
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-xs space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Building className="w-4 h-4 text-red-600" />
            <h2 className="text-sm font-bold text-slate-900">Company Information & Tax Credentials</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Company Legal Name</label>
              <input
                type="text"
                value={settings.companyName}
                onChange={(e) => setSettings({ ...settings, companyName: e.target.value })}
                className="w-full rounded border border-slate-300 p-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Trade Brand Name</label>
              <input
                type="text"
                value={settings.tradeName}
                onChange={(e) => setSettings({ ...settings, tradeName: e.target.value })}
                className="w-full rounded border border-slate-300 p-2"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Company GSTIN</label>
              <input
                type="text"
                value={settings.gstin}
                onChange={(e) => setSettings({ ...settings, gstin: e.target.value.toUpperCase() })}
                className="w-full rounded border border-slate-300 p-2 font-mono uppercase"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Permanent Account Number (PAN)</label>
              <input
                type="text"
                value={settings.pan}
                onChange={(e) => setSettings({ ...settings, pan: e.target.value.toUpperCase() })}
                className="w-full rounded border border-slate-300 p-2 font-mono uppercase"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Tax Deduction Account Number (TAN)</label>
              <input
                type="text"
                value={settings.tan || 'PNES72845D'}
                onChange={(e) => setSettings({ ...settings, tan: e.target.value.toUpperCase() })}
                className="w-full rounded border border-slate-300 p-2 font-mono uppercase"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Contact Phone / Mobile</label>
              <input
                type="text"
                value={settings.phone}
                onChange={(e) => setSettings({ ...settings, phone: e.target.value })}
                className="w-full rounded border border-slate-300 p-2 font-mono"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Billing Email</label>
              <input
                type="email"
                value={settings.email}
                onChange={(e) => setSettings({ ...settings, email: e.target.value })}
                className="w-full rounded border border-slate-300 p-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Website</label>
              <input
                type="text"
                value={settings.website}
                onChange={(e) => setSettings({ ...settings, website: e.target.value })}
                className="w-full rounded border border-slate-300 p-2"
              />
            </div>

            <div className="sm:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label className="block font-medium text-slate-700">Registered Office Address</label>
                <div className="flex items-center gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() => setSettings({ ...settings, address: MSK_REGISTERED_OFFICE_ADDRESS })}
                    className="text-red-600 hover:text-red-700 font-semibold cursor-pointer underline"
                  >
                    Reset to Standard Address
                  </button>
                  <a
                    href={MSK_GOOGLE_MAPS_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-600 hover:text-blue-700 hover:underline inline-flex items-center gap-0.5"
                  >
                    Google Maps ↗
                  </a>
                </div>
              </div>
              <input
                type="text"
                value={settings.address}
                onChange={(e) => setSettings({ ...settings, address: e.target.value })}
                className="w-full rounded border border-slate-300 p-2"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">City</label>
              <input
                type="text"
                value={settings.city}
                onChange={(e) => setSettings({ ...settings, city: e.target.value })}
                className="w-full rounded border border-slate-300 p-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">PIN Code</label>
              <input
                type="text"
                value={settings.pincode}
                onChange={(e) => setSettings({ ...settings, pincode: e.target.value })}
                className="w-full rounded border border-slate-300 p-2 font-mono"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Home State</label>
              <input
                type="text"
                value={settings.state}
                onChange={(e) => setSettings({ ...settings, state: e.target.value })}
                className="w-full rounded border border-slate-300 p-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">State Code</label>
              <input
                type="text"
                value={settings.stateCode}
                onChange={(e) => setSettings({ ...settings, stateCode: e.target.value })}
                className="w-full rounded border border-slate-300 p-2 font-mono"
              />
            </div>
          </div>
        </div>

        {/* Invoice & Bank Settings */}
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-xs space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <FileText className="w-4 h-4 text-red-600" />
            <h2 className="text-sm font-bold text-slate-900">Invoice Numbering & Banking Details</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Configurable Per-Bill-Type Invoice Numbering Matrix (All 6 Bill Types + Proforma) */}
            <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3" data-testid="settings-invoice-numbering-section">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-slate-900">
                    Invoice Numbering Format — All 6 Bill Types &amp; Proforma
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Default pattern: <span className="font-mono font-bold text-[#0F294A]">MSK/HT0001/Dec26</span>. Period uses the invoice date automatically. Existing saved invoice numbers are never modified.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                    <span>Preview Date:</span>
                    <input
                      type="date"
                      value={sampleNumberDate}
                      onChange={(e) => setSampleNumberDate(e.target.value)}
                      className="px-2 py-1 rounded border border-slate-300 bg-white font-mono text-[11px] text-slate-800"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const defaults = mergeNumberingConfig(DEFAULT_INVOICE_NUMBERING_CONFIG);
                      setSettings((prev) => prev ? {
                        ...prev,
                        invoicePrefix: `${defaults.HT_BILL.prefix}/${defaults.HT_BILL.code}`,
                        invoiceNumberingConfig: defaults,
                      } : prev);
                    }}
                    className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-bold text-slate-700 cursor-pointer"
                  >
                    Reset Defaults
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto bg-white rounded-lg border border-slate-200">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead className="bg-slate-100 text-slate-600 font-bold border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-2.5 whitespace-nowrap">Bill Type</th>
                      <th className="py-2 px-1.5 whitespace-nowrap">Prefix</th>
                      <th className="py-2 px-1 whitespace-nowrap">Sep</th>
                      <th className="py-2 px-1.5 whitespace-nowrap">Code</th>
                      <th className="py-2 px-1 whitespace-nowrap">Sep</th>
                      <th className="py-2 px-1.5 whitespace-nowrap">Digits</th>
                      <th className="py-2 px-1 whitespace-nowrap">Sep</th>
                      <th className="py-2 px-1.5 whitespace-nowrap">Period Format</th>
                      <th className="py-2 px-1.5 whitespace-nowrap">Reset</th>
                      <th className="py-2 px-2.5 whitespace-nowrap">Live Preview</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {NUMBERING_BILL_ORDER.map((key) => {
                      const cfg = mergeNumberingConfig(settings.invoiceNumberingConfig);
                      const rule = cfg[key];
                      const previewDateObj = sampleNumberDate ? new Date(`${sampleNumberDate}T12:00:00`) : new Date();
                      const preview = formatInvoiceNumberPreview(rule, previewDateObj, 1);
                      return (
                        <tr key={key} data-testid={`numbering-row-${key}`} className="hover:bg-slate-50/70">
                          <td className="py-2 px-2.5 font-semibold text-slate-800 whitespace-nowrap">
                            {rule.label}
                          </td>
                          <td className="py-1.5 px-1.5">
                            <input
                              type="text"
                              value={rule.prefix}
                              maxLength={10}
                              aria-label={`${rule.label} prefix`}
                              onChange={(e) => updateNumberingRule(key, { prefix: e.target.value })}
                              className="w-16 rounded border border-slate-300 px-1.5 py-1 font-mono font-bold text-slate-900"
                            />
                          </td>
                          <td className="py-1.5 px-1">
                            <select
                              value={rule.separator1}
                              aria-label={`${rule.label} prefix separator`}
                              onChange={(e) => updateNumberingRule(key, { separator1: e.target.value })}
                              className="rounded border border-slate-300 px-1 py-1 font-mono bg-white"
                            >
                              {SEPARATOR_OPTIONS.map((o) => <option key={o.label} value={o.value}>{o.label}</option>)}
                            </select>
                          </td>
                          <td className="py-1.5 px-1.5">
                            <input
                              type="text"
                              value={rule.code}
                              maxLength={8}
                              aria-label={`${rule.label} code`}
                              onChange={(e) => updateNumberingRule(key, { code: e.target.value })}
                              className="w-14 rounded border border-slate-300 px-1.5 py-1 font-mono font-bold text-slate-900"
                            />
                          </td>
                          <td className="py-1.5 px-1">
                            <select
                              value={rule.codeSeqSeparator}
                              aria-label={`${rule.label} code sequence separator`}
                              onChange={(e) => updateNumberingRule(key, { codeSeqSeparator: e.target.value })}
                              className="rounded border border-slate-300 px-1 py-1 font-mono bg-white"
                            >
                              {SEPARATOR_OPTIONS.map((o) => <option key={o.label} value={o.value}>{o.label}</option>)}
                            </select>
                          </td>
                          <td className="py-1.5 px-1.5">
                            <select
                              value={rule.padding}
                              aria-label={`${rule.label} sequence digits`}
                              onChange={(e) => updateNumberingRule(key, { padding: Number(e.target.value) || 4 })}
                              className="rounded border border-slate-300 px-1.5 py-1 font-mono bg-white"
                            >
                              {[2, 3, 4, 5, 6].map((d) => <option key={d} value={d}>{d}</option>)}
                            </select>
                          </td>
                          <td className="py-1.5 px-1">
                            <select
                              value={rule.separator2}
                              aria-label={`${rule.label} period separator`}
                              onChange={(e) => updateNumberingRule(key, { separator2: e.target.value })}
                              className="rounded border border-slate-300 px-1 py-1 font-mono bg-white"
                            >
                              {SEPARATOR_OPTIONS.map((o) => <option key={o.label} value={o.value}>{o.label}</option>)}
                            </select>
                          </td>
                          <td className="py-1.5 px-1.5">
                            <select
                              value={rule.periodFormat}
                              aria-label={`${rule.label} period format`}
                              onChange={(e) => updateNumberingRule(key, { periodFormat: e.target.value as PeriodFormat })}
                              className="rounded border border-slate-300 px-1.5 py-1 bg-white"
                            >
                              {PERIOD_FORMAT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                            </select>
                          </td>
                          <td className="py-1.5 px-1.5">
                            <select
                              value={rule.resetPeriod}
                              aria-label={`${rule.label} reset mode`}
                              onChange={(e) => updateNumberingRule(key, { resetPeriod: e.target.value as SequenceResetMode })}
                              className="rounded border border-slate-300 px-1.5 py-1 bg-white"
                            >
                              {RESET_PERIOD_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                            </select>
                          </td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap">
                            <span
                              data-testid={`numbering-preview-${key}`}
                              className="inline-block px-2 py-0.5 rounded bg-[#EEF3F8] border border-slate-300 font-mono font-bold text-[#0F294A]"
                            >
                              {preview}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="text-[10.5px] text-slate-500">
                Sequences increment safely per bill type inside atomic database transactions and never reuse finalized or cancelled bill numbers.
              </p>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Default Billing Currency</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSettings({ ...settings, defaultCurrency: 'INR' })}
                  className={`p-2 rounded border text-xs font-bold transition-all ${
                    (settings.defaultCurrency || 'INR') === 'INR'
                      ? 'bg-red-600 text-white border-red-600 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  INR (₹) - Indian Rupee
                </button>
                <button
                  type="button"
                  onClick={() => setSettings({ ...settings, defaultCurrency: 'USD' })}
                  className={`p-2 rounded border text-xs font-bold transition-all ${
                    settings.defaultCurrency === 'USD'
                      ? 'bg-red-600 text-white border-red-600 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  USD ($) - US Dollar
                </button>
              </div>
              <span className="text-[10px] text-slate-500">Default currency pre-selected when creating new invoices</span>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Bank Name</label>
              <input
                type="text"
                value={settings.bankName}
                onChange={(e) => setSettings({ ...settings, bankName: e.target.value })}
                className="w-full rounded border border-slate-300 p-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Company / Account Name</label>
              <input
                type="text"
                value={settings.bankAccountName || settings.companyName}
                onChange={(e) => setSettings({ ...settings, bankAccountName: e.target.value })}
                className="w-full rounded border border-slate-300 p-2 font-medium"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Account Number</label>
              <input
                type="text"
                value={settings.bankAccountNo}
                onChange={(e) => setSettings({ ...settings, bankAccountNo: e.target.value })}
                className="w-full rounded border border-slate-300 p-2 font-mono font-bold"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Bank IFSC Code</label>
              <input
                type="text"
                value={settings.bankIfsc}
                onChange={(e) => setSettings({ ...settings, bankIfsc: e.target.value })}
                className="w-full rounded border border-slate-300 p-2 font-mono uppercase"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Branch Name</label>
              <input
                type="text"
                value={settings.bankBranch}
                onChange={(e) => setSettings({ ...settings, bankBranch: e.target.value })}
                className="w-full rounded border border-slate-300 p-2"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Invoice Terms & Conditions</label>
              <textarea
                rows={3}
                value={settings.termsAndConditions}
                onChange={(e) => setSettings({ ...settings, termsAndConditions: e.target.value })}
                className="w-full rounded border border-slate-300 p-2"
              />
            </div>
          </div>
        </div>

        {/* Operational Business Rules: Free Days & Taxes */}
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-xs space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Box className="w-4 h-4 text-red-600" />
            <h2 className="text-sm font-bold text-slate-900">Container Ground Rent Rules & Default Tax Rates</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Free Empty Ground Days Allowance</label>
              <input
                type="number"
                min="0"
                value={settings.freeEmptyGroundDays}
                onChange={(e) => setSettings({ ...settings, freeEmptyGroundDays: parseInt(e.target.value) || 0 })}
                className="w-full rounded border border-slate-300 p-2"
              />
              <span className="text-[10px] text-slate-400">Deducted from Empty Gate-In to Stuffing period</span>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Free Loaded Ground Days Allowance</label>
              <input
                type="number"
                min="0"
                value={settings.freeLoadedGroundDays}
                onChange={(e) => setSettings({ ...settings, freeLoadedGroundDays: parseInt(e.target.value) || 0 })}
                className="w-full rounded border border-slate-300 p-2"
              />
              <span className="text-[10px] text-slate-400">Deducted from Stuffing to LDD Gate-Out period</span>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Default CGST Rate (%)</label>
              <input
                type="number"
                value={settings.cgstDefaultRate}
                onChange={(e) => setSettings({ ...settings, cgstDefaultRate: parseFloat(e.target.value) || 0 })}
                className="w-full rounded border border-slate-300 p-2"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Default SGST Rate (%)</label>
              <input
                type="number"
                value={settings.sgstDefaultRate}
                onChange={(e) => setSettings({ ...settings, sgstDefaultRate: parseFloat(e.target.value) || 0 })}
                className="w-full rounded border border-slate-300 p-2"
              />
            </div>
          </div>
        </div>

        {savedSuccess && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>Settings successfully saved and applied to all invoice templates and calculations!</span>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-1.5 px-6 py-2.5 rounded-lg bg-red-600 text-white font-bold hover:bg-red-700 disabled:opacity-50 shadow-sm transition-colors"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>Save Configuration</span>
          </button>
        </div>
      </form>
    </div>
  );
};

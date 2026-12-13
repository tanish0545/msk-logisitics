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
  ExternalLink,
} from 'lucide-react';
import { api, API_BASE } from '../services/api';
import { CompanySettings, UpdaterStatus, UpdateInfo, DownloadProgress } from '../types/index';
import { MSK_REGISTERED_OFFICE_ADDRESS, MSK_GOOGLE_MAPS_URL, resolveStandardInvoiceTermsLines } from '../constants/company';
import { WhatsNewPanel } from '../components/common/WhatsNewPanel';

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

  const isDesktop = typeof window !== 'undefined' && Boolean(window.electronAPI?.isDesktop);
  const [currentVersion, setCurrentVersion] = useState<string>('1.1.0');
  const [buildId, setBuildId] = useState<string>('1.1.0');
  const [releaseChannel, setReleaseChannel] = useState<string>('https://github.com/tanish0545/msk-logisitics/releases');
  const [cloudConnectionInfo, setCloudConnectionInfo] = useState<{ mode: string; host: string; api: string } | null>(null);
  const [updateStatus, setUpdateStatus] = useState<UpdaterStatus>('idle');
  const [latestVersion, setLatestVersion] = useState<string | null>(null);
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgress | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [updateNote, setUpdateNote] = useState<string | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const [data, verRes, healthRes, runtimeInfo] = await Promise.all([
          api.getSettings(),
          api.getSystemVersion().catch(() => null),
          api.getHealth().catch(() => null),
          window.electronAPI?.getRuntimeInfo?.().catch(() => null) ?? Promise.resolve(null),
        ]);
        setSettings(data ? {
          ...data,
          termsAndConditions: resolveStandardInvoiceTermsLines(data.termsAndConditions).join('\n'),
        } : data);
        if (verRes?.version) {
          setCurrentVersion(verRes.version);
        }
        if (verRes?.buildId) {
          setBuildId(verRes.buildId);
        }
        if (verRes?.releaseChannelUrl) {
          setReleaseChannel(verRes.releaseChannelUrl);
        }
        if (healthRes) {
          setCloudConnectionInfo({
            mode: healthRes.databaseMode || (healthRes.databaseHealthy ? 'CLOUD_POSTGRESQL' : 'DISCONNECTED'),
            host: healthRes.databaseHost || 'configured-database',
            api: runtimeInfo?.cloudOrigin || (API_BASE.startsWith('http') ? API_BASE : window.location.origin + API_BASE),
          });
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
      if (state.releaseChannel) setReleaseChannel(state.releaseChannel);
      if (state.lastCheckedAt) setLastCheckedAt(state.lastCheckedAt);
      if (state.info) setUpdateInfo(state.info);
      if (state.progress) setDownloadProgress(state.progress);
      if (state.error) setUpdateError(state.error);
    }).catch(() => {});

    const unsubStatus = window.electronAPI.onUpdaterStatus((payload) => {
      setUpdateStatus(payload.status);
      if (payload.currentVersion) setCurrentVersion(payload.currentVersion);
      if (payload.latestVersion !== undefined) setLatestVersion(payload.latestVersion || null);
      if (payload.releaseChannel) setReleaseChannel(payload.releaseChannel);
      if (payload.lastCheckedAt) setLastCheckedAt(payload.lastCheckedAt);
      if (payload.info !== undefined) setUpdateInfo(payload.info || null);
      if (payload.progress !== undefined) setDownloadProgress(payload.progress || null);
      setUpdateError(payload.error || null);
      if (payload.info?.releaseNotes) {
        setUpdateNote(typeof payload.info.releaseNotes === 'string' ? payload.info.releaseNotes : '');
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
        if (res.releaseChannel) setReleaseChannel(res.releaseChannel);
        if (!res.success || res.error) {
          setLatestVersion(null);
          if (res.info) setUpdateInfo(res.info);
          setUpdateError(res.error || 'Failed to check GitHub Releases for updates.');
          setUpdateStatus('error');
        } else if (res.updateAvailable) {
          setUpdateStatus('available');
          if (res.info) setUpdateInfo(res.info);
        } else {
          setUpdateStatus('not-available');
          setLatestVersion(res.latestVersion || res.version || currentVersion);
          if (res.info) setUpdateInfo(res.info);
          setUpdateNote(res.message || 'You are running the latest published release.');
        }
      } catch (err: any) {
        setLatestVersion(null);
        setUpdateError(err?.message || 'Failed to check for updates.');
        setUpdateStatus('error');
      }
      return;
    }

    // Web / Localhost mode: verify backend version & GitHub Releases HTTPS API live
    setUpdateStatus('checking');
    try {
      const verRes = await api.getSystemVersion().catch(() => null);
      if (verRes?.version) setCurrentVersion(verRes.version);
      if (verRes?.releaseChannelUrl) setReleaseChannel(verRes.releaseChannelUrl);
      const owner = verRes?.releaseOwner || 'tanish0545';
      const repo = verRes?.releaseRepo || 'msk-logisitics';
      const ghRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/releases/latest`, {
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (ghRes.status === 404) {
        setLatestVersion(null);
        setUpdateStatus('error');
        setUpdateError(`No published desktop release exists at https://github.com/${owner}/${repo}/releases yet.`);
        return;
      }
      if (!ghRes.ok) {
        throw new Error(`GitHub Releases check returned HTTP ${ghRes.status}`);
      }
      const release = await ghRes.json();
      const assets = Array.isArray(release?.assets) ? release.assets : [];
      const exeAsset = assets.find((a: any) => String(a?.name || '').toLowerCase().endsWith('.exe'));
      const hasUpdaterManifest = assets.some((a: any) => String(a?.name || '').toLowerCase() === 'latest.yml');
      const tag = String(release?.tag_name || '').replace(/^v/i, '');
      const cur = verRes?.version || currentVersion;
      const realInfo: UpdateInfo = {
        version: tag || cur,
        releaseDate: release.published_at,
        releaseName: release.name || `MSK Logistics ERP v${tag || cur}`,
        releaseNotes: typeof release.body === 'string' ? release.body : '',
        fileSize: exeAsset?.size ? Number(exeAsset.size) : undefined,
        releaseUrl: release.html_url || `https://github.com/${owner}/${repo}/releases`,
      };
      setUpdateInfo(realInfo);

      if (!hasUpdaterManifest || !exeAsset) {
        setLatestVersion(tag || null);
        setUpdateStatus('error');
        setUpdateError(`GitHub Release ${release?.tag_name || ''} is missing desktop updater artifacts (latest.yml / Setup .exe).`);
        return;
      }
      setLatestVersion(tag || cur);
      if (tag && compareSemver(tag, cur) > 0) {
        setUpdateStatus('available');
      } else {
        setUpdateStatus('not-available');
        setUpdateNote(`Published desktop release v${tag || cur} matches or precedes current runtime v${cur}.`);
      }
    } catch (err: any) {
      setLatestVersion(null);
      setUpdateError(err?.message || 'Unable to reach GitHub Releases HTTPS endpoint.');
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
      const updated = await api.updateSettings(settings);
      setSettings(updated);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    } catch (e) {
      alert('Error updating settings');
    } finally {
      setSaving(false);
    }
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
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-6 rounded-xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <Settings className="w-5 h-5 text-red-600" />
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">System & Company Settings</h1>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-[#EEF3F8] text-[#0F294A] border border-slate-300">
              v{currentVersion}
            </span>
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
                Installed version verification, HTTPS GitHub Releases update channel, and safe desktop upgrades.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!isDesktop && (
              <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                <Globe className="w-3 h-3 text-emerald-600" />
                <span>Local / Cloud Web Edition</span>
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
              {isDesktop ? 'Windows Desktop (x64 EXE)' : 'Web Runtime'}
            </span>
          </div>

          <div className="p-3.5 bg-slate-50 rounded-lg border border-slate-200">
            <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Installed Version</span>
            <span className="font-mono font-bold text-[#0F294A] text-sm mt-0.5 block">v{currentVersion}</span>
            <span className="text-[10px] text-slate-500 font-mono">Build {buildId}</span>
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
                  Ready to Install
                </span>
              ) : updateStatus === 'error' ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                  <AlertCircle className="w-3 h-3 text-rose-600" />
                  Check Failed
                </span>
              ) : updateStatus === 'not-available' ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  Up to Date
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <ShieldCheck className="w-3 h-3 text-emerald-600" />
                  Production Build
                </span>
              )}
            </div>
          </div>
        </div>

        {/* HTTPS Release Feed & Cloud Database Connection Info */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-600">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="truncate">
              Release Channel: <strong className="font-mono text-slate-800">{releaseChannel}</strong> (HTTPS + SHA-512 Verification)
            </span>
          </div>
          <a
            href={releaseChannel}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-bold text-[#0F294A] hover:text-red-600 shrink-0"
          >
            <span>View Releases</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
        {cloudConnectionInfo && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-[#F4F8FC] border border-[#DCE6F1] rounded-lg text-[11px] text-[#0F294A]" data-testid="cloud-connection-info">
            <span>
              <strong>Shared Data Sync:</strong> {cloudConnectionInfo.mode} ({cloudConnectionInfo.host})
            </span>
            <span className="font-mono text-[10px] text-slate-500 truncate max-w-[320px]">
              API: {cloudConnectionInfo.api}
            </span>
          </div>
        )}

        {/* Dynamic Update Result / Download / Install Controls */}
        {updateStatus === 'not-available' && (
          <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-2.5 text-emerald-900">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-xs">Up to Date (v{currentVersion})</p>
              <p className="text-[11px] text-emerald-800 mt-0.5">
                {updateNote || `Your installed MSK Logistics ERP (v${currentVersion}) is up to date.`}
              </p>
            </div>
          </div>
        )}

        {updateStatus === 'available' && updateInfo && (
          <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-amber-950">
            <div>
              <p className="font-bold text-xs">New Release Available: v{updateInfo.version}</p>
              <p className="text-[11px] text-amber-800 mt-0.5">
                A newer official desktop release is published on GitHub Releases and ready for HTTPS download.
              </p>
            </div>
            {isDesktop ? (
              <button
                type="button"
                onClick={handleDownloadUpdate}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold text-xs cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Update</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => window.open(updateInfo.releaseUrl || releaseChannel, '_blank', 'noopener,noreferrer')}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold text-xs cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Desktop Release</span>
              </button>
            )}
          </div>
        )}

        {updateStatus === 'downloading' && downloadProgress && (
          <div className="p-4 bg-blue-50/70 border border-blue-200 rounded-xl space-y-2">
            <div className="flex items-center justify-between font-bold text-blue-900">
              <span>Downloading Installer over HTTPS...</span>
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
                <p className="font-bold text-xs">Update Verified &amp; Ready to Install (v{updateInfo?.version || latestVersion})</p>
                <p className="text-[11px] text-emerald-800">
                  SHA-512 package checksum passed. Restart MSK Logistics ERP to apply while preserving company settings and database data.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleInstallUpdate}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>Restart &amp; Apply</span>
            </button>
          </div>
        )}

        {updateInfo && (
          <WhatsNewPanel
            version={updateInfo.version}
            releaseDate={updateInfo.releaseDate}
            releaseNotes={updateInfo.releaseNotes}
            releaseUrl={updateInfo.releaseUrl || releaseChannel}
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
            <div>
              <label className="block font-medium text-slate-700 mb-1">Invoice Prefix (supports auto-increment format e.g. MSK/HT)</label>
              <input
                type="text"
                value={settings.invoicePrefix}
                onChange={(e) => setSettings({ ...settings, invoicePrefix: e.target.value })}
                className="w-full rounded border border-slate-300 p-2 font-mono font-bold"
              />
              <span className="text-[10px] text-slate-500">Shared monthly structure uses each bill&apos;s code: MSK/HT0001/DEC26, MSK/CLR0001/DEC26, MSK/TI0001/DEC26, MSK/EC0001/DEC26, MSK/FWD0001/DEC26, MSK/CN0001/DEC26, MSK/PI0001/DEC26</span>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Next Sequence Number</label>
              <input
                type="number"
                value={settings.nextInvoiceSeq}
                onChange={(e) => setSettings({ ...settings, nextInvoiceSeq: parseInt(e.target.value) || 1 })}
                className="w-full rounded border border-slate-300 p-2 font-mono"
              />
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

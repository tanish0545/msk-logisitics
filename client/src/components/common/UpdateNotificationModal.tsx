import React, { useState, useEffect, useRef } from 'react';
import {
  Sparkles,
  Download,
  RotateCw,
  X,
  CheckCircle2,
  AlertCircle,
  Clock,
  ArrowRight,
  ShieldCheck,
  RefreshCw,
  Package,
} from 'lucide-react';
import { api } from '../../services/api';
import { UpdaterStatus, UpdateInfo, DownloadProgress } from '../../types/index';
import { WhatsNewPanel } from './WhatsNewPanel';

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

export const UpdateNotificationModal: React.FC = () => {
  const isDesktop = typeof window !== 'undefined' && Boolean(window.electronAPI?.isDesktop);

  const [isOpen, setIsOpen] = useState(false);
  const [status, setStatus] = useState<UpdaterStatus>('idle');
  const [currentVersion, setCurrentVersion] = useState<string>(() => window.electronAPI?.version || '');
  const [latestVersion, setLatestVersion] = useState<string | null>(null);
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [progress, setProgress] = useState<DownloadProgress | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [justUpdatedFrom, setJustUpdatedFrom] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const statusRef = useRef<UpdaterStatus>('idle');
  statusRef.current = status;

  const handleCheckForUpdates = async () => {
    setErrorMessage(null);
    setStatus('checking');
    setLastCheckedAt(new Date().toISOString());

    if (isDesktop && window.electronAPI) {
      try {
        const res = await window.electronAPI.checkForUpdates();
        if (res.version) setCurrentVersion(res.version);
        if (res.info) setUpdateInfo(res.info);

        if (!res.success && res.error) {
          setLatestVersion(null);
          setErrorMessage(res.error);
          setStatus('error');
        } else if (res.devMode) {
          setStatus('error');
          setErrorMessage(res.error || 'Software updates are available in the installed desktop application.');
        } else if (res.updateAvailable) {
          setLatestVersion(res.latestVersion || res.info?.version || null);
          setStatus('available');
        } else {
          setLatestVersion(res.latestVersion || res.version || currentVersion);
          setStatus('not-available');
        }
      } catch {
        setLatestVersion(null);
        setErrorMessage('Unable to connect to the update service. Please try again later.');
        setStatus('error');
      }
      return;
    }

    // Web runtime: check via server-side update metadata service (keeps provider details private)
    try {
      const [verRes, latest] = await Promise.all([
        api.getSystemVersion().catch(() => null),
        api.getLatestUpdateInfo(),
      ]);
      const installedVer = verRes?.version || currentVersion;
      if (verRes?.version) setCurrentVersion(verRes.version);
      const remoteVer = latest?.version || installedVer;

      const realInfo: UpdateInfo = {
        version: remoteVer,
        releaseDate: latest?.releaseDate,
        releaseName: latest?.releaseName || `MSK Logistics ERP v${remoteVer}`,
        releaseNotes: typeof latest?.releaseNotes === 'string' ? latest.releaseNotes : '',
        fileSize: latest?.fileSize ?? undefined,
      };
      setUpdateInfo(realInfo);
      setLatestVersion(remoteVer);

      if (!latest?.hasDesktopInstaller) {
        setStatus('error');
        setErrorMessage('No desktop update package is currently available. Please check again later.');
        return;
      }

      if (installedVer && remoteVer && compareSemver(remoteVer, installedVer) > 0) {
        setStatus('available');
      } else {
        setStatus('not-available');
      }
    } catch (err: any) {
      setLatestVersion(null);
      setErrorMessage(err?.message || 'Unable to reach the software update service right now.');
      setStatus('error');
    }
  };

  useEffect(() => {
    const handleOpenModal = () => {
      setIsOpen(true);
      setErrorMessage(null);
      if (statusRef.current === 'idle') {
        handleCheckForUpdates();
      }
    };
    window.addEventListener('open-updater-modal', handleOpenModal);
    (window as any).openUpdaterModal = handleOpenModal;

    if (!isDesktop || !window.electronAPI) {
      api.getSystemVersion()
        .then((ver) => {
          if (ver?.version) setCurrentVersion(ver.version);
        })
        .catch(() => {});

      return () => {
        window.removeEventListener('open-updater-modal', handleOpenModal);
      };
    }

    window.electronAPI.getVersion().then((v) => {
      if (v) setCurrentVersion(v);
    }).catch(() => {});

    window.electronAPI.getUpdaterState?.().then((state) => {
      if (!state) return;
      if (state.currentVersion) setCurrentVersion(state.currentVersion);
      if (state.latestVersion !== undefined) setLatestVersion(state.latestVersion || null);
      if (state.lastCheckedAt) setLastCheckedAt(state.lastCheckedAt);
      if (state.justUpdatedFrom !== undefined) setJustUpdatedFrom(state.justUpdatedFrom || null);
      if (state.info) setUpdateInfo(state.info);
      if (state.progress) setProgress(state.progress);
      if (state.error) setErrorMessage(state.error);
      if (state.status && state.status !== 'idle') {
        setStatus(state.status);
        setIsDownloading(state.status === 'downloading');
        if (state.status === 'updated' || state.status === 'error') {
          setIsOpen(true);
        }
      }
    }).catch(() => {});

    const unsubscribeStatus = window.electronAPI.onUpdaterStatus((payload) => {
      setStatus(payload.status);
      if (payload.currentVersion) setCurrentVersion(payload.currentVersion);
      if (payload.latestVersion !== undefined) setLatestVersion(payload.latestVersion || null);
      if (payload.lastCheckedAt) setLastCheckedAt(payload.lastCheckedAt);
      if (payload.justUpdatedFrom !== undefined) setJustUpdatedFrom(payload.justUpdatedFrom || null);

      if (payload.status === 'checking') {
        setErrorMessage(null);
      } else if (payload.status === 'available' && payload.info) {
        setUpdateInfo(payload.info);
        setLatestVersion(payload.info.version);
        setIsDownloading(false);
        setIsOpen(true);
      } else if (payload.status === 'downloading') {
        setIsDownloading(true);
        if (payload.progress) setProgress(payload.progress);
        if (payload.info) setUpdateInfo(payload.info);
      } else if (payload.status === 'downloaded') {
        setIsDownloading(false);
        if (payload.progress) setProgress(payload.progress);
        if (payload.info) setUpdateInfo(payload.info);
        setIsOpen(true);
      } else if (payload.status === 'installing') {
        setIsDownloading(false);
        setErrorMessage(null);
        setIsOpen(true);
      } else if (payload.status === 'updated') {
        setIsDownloading(false);
        setErrorMessage(null);
        setIsOpen(true);
      } else if (payload.status === 'not-available') {
        setIsDownloading(false);
        setErrorMessage(null);
        if (payload.info) setUpdateInfo(payload.info);
        if (payload.info?.version) setLatestVersion(payload.info.version);
      } else if (payload.status === 'error') {
        setIsDownloading(false);
        if (payload.latestVersion === undefined) setLatestVersion(null);
        setErrorMessage(payload.error || 'Update failed. Please check your connection and try again.');
        setIsOpen(true);
      }
    });

    const unsubscribeProgress = window.electronAPI.onDownloadProgress((prog) => {
      setProgress(prog);
      setIsDownloading(true);
    });

    return () => {
      window.removeEventListener('open-updater-modal', handleOpenModal);
      unsubscribeStatus();
      unsubscribeProgress();
    };
  }, [isDesktop]);

  if (!isOpen) {
    return null;
  }

  const handleUpdateNow = async () => {
    if (!isDesktop || !window.electronAPI) return;
    setIsDownloading(true);
    setErrorMessage(null);
    setStatus('downloading');
    try {
      const res = await window.electronAPI.downloadUpdate();
      if (!res.success && res.error) {
        setErrorMessage(res.error);
        setIsDownloading(false);
        setStatus('error');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to initiate download.');
      setIsDownloading(false);
      setStatus('error');
    }
  };

  const handleInstallNow = () => {
    if (!isDesktop || !window.electronAPI) return;
    window.electronAPI.installUpdate();
  };

  const handleClose = () => {
    setIsOpen(false);
  };

  const formatBytes = (bytes: number) => {
    if (!bytes || bytes <= 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
  };

  const formatSpeed = (bytesPerSec?: number) => {
    if (!bytesPerSec || bytesPerSec <= 0) return '';
    return `${formatBytes(bytesPerSec)}/s`;
  };

  const isUpdateAvailable = status === 'available' && Boolean(updateInfo);

  const renderStatusPill = () => {
    if (status === 'available') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
          <Download className="w-3 h-3 text-amber-600" />
          Update Available
        </span>
      );
    }
    if (status === 'downloading') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-50 text-[#0F294A] border border-sky-200">
          <RefreshCw className="w-3 h-3 animate-spin" />
          Downloading {progress?.percent || 0}%
        </span>
      );
    }
    if (status === 'downloaded') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
          Restart Required
        </span>
      );
    }
    if (status === 'installing') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-50 text-[#0F294A] border border-sky-200">
          <RefreshCw className="w-3 h-3 animate-spin" />
          Installing Update...
        </span>
      );
    }
    if (status === 'updated') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
          Update Successful
        </span>
      );
    }
    if (status === 'not-available') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
          Up to Date
        </span>
      );
    }
    if (status === 'checking') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-50 text-[#0F294A] border border-sky-200">
          <RefreshCw className="w-3 h-3 animate-spin" />
          Checking for Updates
        </span>
      );
    }
    if (status === 'error') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
          <AlertCircle className="w-3 h-3 text-rose-600" />
          Update Failed
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
        Idle
      </span>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/65 backdrop-blur-xs animate-in fade-in duration-150"
      data-testid="updater-modal"
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full overflow-hidden flex flex-col max-h-[90vh]">
        {/* Clean Commercial Header Banner (Deep Navy + MSK Red Accent) */}
        <div className="bg-[#0F294A] border-b-2 border-[#DC2626] px-5 py-4 text-white flex items-start justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
              {status === 'available' || status === 'downloaded' ? (
                <Sparkles className="w-5 h-5 text-amber-300" />
              ) : (
                <Package className="w-5 h-5 text-sky-200" />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-bold text-base tracking-tight">
                  {status === 'available'
                    ? 'New Update Available'
                    : status === 'downloaded'
                    ? 'Download Completed — Restart Required'
                    : status === 'installing'
                    ? 'Installing Update...'
                    : status === 'updated'
                    ? 'Update Successful'
                    : status === 'downloading'
                    ? 'Downloading Update'
                    : 'MSK Logistics ERP — Software Updates'}
                </h3>
                {(updateInfo?.version || latestVersion || currentVersion) && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-bold bg-[#DC2626] text-white">
                    v{updateInfo?.version || latestVersion || currentVersion}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                {status === 'available'
                  ? 'MSK Logistics ERP updates are available to improve your software experience, performance and reliability.'
                  : status === 'downloaded'
                  ? 'Download completed. Restart to install and finish updating.'
                  : status === 'installing'
                  ? 'Closing MSK Logistics ERP safely and applying the update...'
                  : status === 'updated'
                  ? `Confirmed installed version: v${currentVersion}.`
                  : status === 'downloading'
                  ? 'Downloading the latest MSK Logistics ERP software update...'
                  : 'Official software updates for MSK Logistics ERP'}
              </p>
            </div>
          </div>

          {!isDownloading && status !== 'downloaded' && status !== 'installing' && (
            <button
              type="button"
              onClick={handleClose}
              className="text-slate-300 hover:text-white p-1.5 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
              title="Close"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Scrollable Content Body */}
        <div className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1 text-slate-700 text-xs">
          {/* 3-Card Status Telemetry Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
              <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">
                Installed Version
              </span>
              <span className="font-mono font-bold text-[#0F294A] text-sm mt-0.5 block" data-testid="updater-installed-version">
                {currentVersion ? `v${currentVersion}` : '—'}
              </span>
              <span className="text-[10px] text-slate-500">
                {isDesktop ? 'Windows Desktop Edition' : 'Web Edition'}
              </span>
            </div>

            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
              <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">
                Available Version
              </span>
              <span className="font-mono font-bold text-slate-900 text-sm mt-0.5 block" data-testid="updater-available-version">
                {latestVersion ? `v${latestVersion}` : '—'}
              </span>
              <span className="text-[10px] text-slate-500">
                {lastCheckedAt
                  ? `Checked ${new Date(lastCheckedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`
                  : 'Software Update Service'}
              </span>
            </div>

            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex flex-col justify-between">
              <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">
                Update Status
              </span>
              <div className="mt-1" data-testid="updater-status-badge">
                {renderStatusPill()}
              </div>
            </div>
          </div>

          {/* Checking Banner */}
          {status === 'checking' && (
            <div className="p-4 bg-[#EEF3F8] border border-[#CBD8E6] rounded-xl flex items-center gap-3 text-[#0F294A]">
              <RefreshCw className="w-5 h-5 text-[#0F294A] animate-spin shrink-0" />
              <div>
                <p className="font-bold text-xs">Checking for software updates...</p>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Checking for the latest features, improvements, and fixes for MSK Logistics ERP.
                </p>
              </div>
            </div>
          )}

          {/* Up to Date Banner */}
          {status === 'not-available' && (
            <div className="p-3.5 bg-emerald-50 rounded-xl border border-emerald-200 flex items-start gap-2.5 text-emerald-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-xs">Your software is up to date.</p>
                <p className="text-[11px] text-emerald-800 mt-0.5">
                  MSK Logistics ERP{currentVersion ? ` v${currentVersion}` : ''} is the latest version available.
                </p>
              </div>
            </div>
          )}

          {/* Update Successful Banner (shown ONLY after relaunch verifies installed version) */}
          {status === 'updated' && (
            <div className="p-4 bg-emerald-50 rounded-xl border border-emerald-200 flex items-start gap-3 text-emerald-900">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-xs">
                  Update successful{currentVersion ? ` — now running v${currentVersion}` : ''}
                </p>
                <p className="text-[11px] text-emerald-800 mt-0.5">
                  {justUpdatedFrom
                    ? `MSK Logistics ERP updated cleanly from v${justUpdatedFrom} to v${currentVersion}. `
                    : ''}
                  All your company settings and records are safely preserved.
                </p>
              </div>
            </div>
          )}

          {/* Installing Banner */}
          {status === 'installing' && (
            <div className="p-4 bg-[#EEF3F8] border border-[#CBD8E6] rounded-xl flex items-center gap-3 text-[#0F294A]">
              <RefreshCw className="w-5 h-5 text-[#0F294A] animate-spin shrink-0" />
              <div>
                <p className="font-bold text-xs">Installing update...</p>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  The application will close briefly and reopen automatically once installation finishes.
                </p>
              </div>
            </div>
          )}

          {/* Download Progress Bar */}
          {isDownloading && progress && (
            <div className="space-y-2 p-4 bg-red-50/50 rounded-xl border border-red-200" data-testid="updater-progress-panel">
              <div className="flex items-center justify-between font-bold text-slate-900 text-xs">
                <span className="flex items-center gap-1.5 text-[#DC2626]">
                  <Download className="w-4 h-4 animate-bounce" />
                  Downloading MSK Logistics ERP Setup...
                </span>
                <span className="font-mono text-[#DC2626]">{progress.percent}%</span>
              </div>
              <div className="w-full bg-slate-200 h-2.5 rounded-full overflow-hidden">
                <div
                  className="bg-[#DC2626] h-full rounded-full transition-all duration-200 ease-out"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-600 font-mono">
                <span>
                  {formatBytes(progress.transferred)} of {formatBytes(progress.total)}
                </span>
                {progress.bytesPerSecond > 0 && <span>{formatSpeed(progress.bytesPerSecond)}</span>}
              </div>
            </div>
          )}

          {/* Downloaded / Ready to Restart & Apply */}
          {status === 'downloaded' && (
            <div className="p-4 bg-emerald-50 rounded-xl border border-emerald-200 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-emerald-900 text-xs">
                  Download completed — Restart required (v{updateInfo?.version || latestVersion})
                </p>
                <p className="text-emerald-800 text-[11px] mt-0.5">
                  Click <strong>Restart to Update</strong> to close the application, install the update, and relaunch automatically while keeping all company settings and business records intact.
                </p>
              </div>
            </div>
          )}

          {/* Error Banner */}
          {errorMessage && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2.5 text-rose-800">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-xs block">Update Status Notice</span>
                <span className="text-[11px] leading-relaxed block mt-0.5">{errorMessage}</span>
              </div>
            </div>
          )}

          {/* Play Store-Style Structured "What's New" Card */}
          {updateInfo && (
            <WhatsNewPanel
              version={updateInfo.version}
              releaseDate={updateInfo.releaseDate}
              releaseNotes={updateInfo.releaseNotes}
              fileSize={updateInfo.fileSize}
              isAvailableUpdate={isUpdateAvailable || status === 'downloaded'}
              defaultExpanded={true}
            />
          )}

          {/* Security Footer Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-1">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Secure update delivery with automatic package verification.</span>
            </span>
          </div>
        </div>

        {/* Sticky Footer Actions */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2.5 shrink-0">
          {status === 'downloaded' ? (
            <button
              type="button"
              onClick={handleInstallNow}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm transition-all cursor-pointer"
            >
              <RotateCw className="w-4 h-4" />
              <span>Restart to Update</span>
            </button>
          ) : status === 'installing' ? (
            <button
              type="button"
              disabled
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-200 text-slate-500 font-bold text-xs cursor-not-allowed"
            >
              <RefreshCw className="w-4 h-4 animate-spin" />
              <span>Installing Update...</span>
            </button>
          ) : isDownloading ? (
            <button
              type="button"
              disabled
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-200 text-slate-500 font-bold text-xs cursor-not-allowed"
            >
              <Download className="w-4 h-4 animate-spin" />
              <span>Downloading ({progress?.percent || 0}%)...</span>
            </button>
          ) : isUpdateAvailable ? (
            <>
              <button
                type="button"
                onClick={handleClose}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-semibold text-xs hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <Clock className="w-3.5 h-3.5 text-slate-500" />
                <span>Later</span>
              </button>
              {isDesktop && (
                <button
                  type="button"
                  onClick={handleUpdateNow}
                  className="flex items-center gap-2 px-5 py-2 rounded-xl bg-[#DC2626] hover:bg-red-700 text-white font-bold text-xs shadow-sm transition-all cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Download &amp; Install Update</span>
                  <ArrowRight className="w-3.5 h-3.5 opacity-80" />
                </button>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-semibold text-xs hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={handleCheckForUpdates}
                disabled={status === 'checking'}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#DC2626] hover:bg-red-700 text-white font-bold text-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${status === 'checking' ? 'animate-spin' : ''}`} />
                <span>{status === 'checking' ? 'Checking...' : status === 'error' ? 'Retry Update' : 'Check for Updates'}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

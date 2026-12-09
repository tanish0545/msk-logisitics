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
  Info,
} from 'lucide-react';
import { UpdaterStatus, UpdateInfo, DownloadProgress } from '../../types/index';

export const UpdateNotificationModal: React.FC = () => {
  const isDesktop = typeof window !== 'undefined' && Boolean(window.electronAPI?.isDesktop);

  const [isOpen, setIsOpen] = useState(false);
  const [status, setStatus] = useState<UpdaterStatus>('idle');
  const [currentVersion, setCurrentVersion] = useState<string>('1.1.0');
  const [latestVersion, setLatestVersion] = useState<string | null>(null);
  const [releaseChannel, setReleaseChannel] = useState<string>('https://github.com/tanish0545/msk-logisitics/releases');
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [progress, setProgress] = useState<DownloadProgress | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const statusRef = useRef<UpdaterStatus>('idle');
  statusRef.current = status;

  useEffect(() => {
    if (!isDesktop || !window.electronAPI) return;

    // Fetch initial installed desktop version & updater state
    window.electronAPI.getVersion().then((v) => {
      if (v) setCurrentVersion(v);
    }).catch(() => {});

    window.electronAPI.getUpdaterState?.().then((state) => {
      if (!state) return;
      if (state.currentVersion) setCurrentVersion(state.currentVersion);
      if (state.latestVersion !== undefined) setLatestVersion(state.latestVersion || null);
      if (state.releaseChannel) setReleaseChannel(state.releaseChannel);
      if (state.info) setUpdateInfo(state.info);
      if (state.progress) setDownloadProgressIfPresent(state.progress);
      if (state.error) setErrorMessage(state.error);
      if (state.status && state.status !== 'idle') setStatus(state.status);
    }).catch(() => {});

    function setDownloadProgressIfPresent(p: DownloadProgress) {
      setProgress(p);
    }

    // Global event listener to open modal from Header, Sidebar, or Settings
    const handleOpenModal = () => {
      setIsOpen(true);
      setErrorMessage(null);
      if (statusRef.current === 'idle') {
        handleCheckForUpdates();
      }
    };
    window.addEventListener('open-updater-modal', handleOpenModal);

    // Expose convenient global helper
    (window as any).openUpdaterModal = handleOpenModal;

    // Listen for updater status events from main process
    const unsubscribeStatus = window.electronAPI.onUpdaterStatus((payload) => {
      setStatus(payload.status);
      if (payload.currentVersion) setCurrentVersion(payload.currentVersion);
      if (payload.latestVersion !== undefined) setLatestVersion(payload.latestVersion || null);
      if (payload.releaseChannel) setReleaseChannel(payload.releaseChannel);

      if (payload.status === 'checking') {
        setErrorMessage(null);
      } else if (payload.status === 'available' && payload.info) {
        setUpdateInfo(payload.info);
        setLatestVersion(payload.info.version);
        setIsOpen(true);
      } else if (payload.status === 'downloading') {
        setIsDownloading(true);
        if (payload.progress) setProgress(payload.progress);
        if (payload.info) setUpdateInfo(payload.info);
      } else if (payload.status === 'downloaded') {
        setIsDownloading(false);
        if (payload.info) setUpdateInfo(payload.info);
        setIsOpen(true);
      } else if (payload.status === 'not-available') {
        setIsDownloading(false);
        setErrorMessage(null);
        if (payload.info) setUpdateInfo(payload.info);
        if (payload.info?.version) {
          setLatestVersion(payload.info.version);
        }
      } else if (payload.status === 'error') {
        setIsDownloading(false);
        setLatestVersion(null);
        setErrorMessage(payload.error || 'Failed to check or apply update.');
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

  if (!isDesktop || !isOpen) {
    return null;
  }

  const handleCheckForUpdates = async () => {
    if (!window.electronAPI) return;
    setStatus('checking');
    setErrorMessage(null);
    try {
      const res = await window.electronAPI.checkForUpdates();
      if (!res.success && res.error) {
        setErrorMessage(res.error);
        setStatus('error');
      } else if (res.devMode) {
        setStatus('not-available');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Unable to connect to update service.');
      setStatus('error');
    }
  };

  const handleUpdateNow = async () => {
    if (!window.electronAPI) return;
    setIsDownloading(true);
    setErrorMessage(null);
    try {
      const res = await window.electronAPI.downloadUpdate();
      if (!res.success && res.error) {
        setErrorMessage(res.error);
        setIsDownloading(false);
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to initiate download.');
      setIsDownloading(false);
    }
  };

  const handleInstallNow = () => {
    if (!window.electronAPI) return;
    window.electronAPI.installUpdate();
  };

  const handleClose = () => {
    setIsOpen(false);
  };

  const formatBytes = (bytes: number) => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
  };

  const formatSpeed = (bytesPerSec?: number) => {
    if (!bytesPerSec) return '';
    return `${formatBytes(bytesPerSec)}/s`;
  };

  const isUpdateAvailable = status === 'available' && Boolean(updateInfo);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header Banner */}
        <div className="bg-gradient-to-r from-red-600 to-rose-700 p-5 text-white flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 backdrop-blur-xs flex items-center justify-center border border-white/20 shadow-xs">
              <Sparkles className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base tracking-tight">
                  {status === 'available'
                    ? 'Software Update Available'
                    : status === 'downloaded'
                    ? 'Update Ready to Install'
                    : status === 'downloading'
                    ? 'Downloading Software Update'
                    : 'MSK Logistics ERP Desktop'}
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-white/20 text-white border border-white/30">
                  {updateInfo?.version ? `v${updateInfo.version}` : `v${currentVersion}`}
                </span>
              </div>
              <p className="text-xs text-red-100 mt-0.5">
                {status === 'available'
                  ? 'A new official release of MSK Logistics ERP is ready for download.'
                  : status === 'downloaded'
                  ? 'Update package verified. Restart application to complete.'
                  : status === 'downloading'
                  ? 'Downloading release packages over secure HTTPS channel...'
                  : 'Installed Windows Desktop Application Management'}
              </p>
            </div>
          </div>
          {!isDownloading && status !== 'downloaded' && (
            <button
              onClick={handleClose}
              className="text-white/70 hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
              title="Close"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-4 overflow-y-auto flex-1 text-slate-700 text-xs">
          {/* Current & Latest Version Information Badges */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-200">
              <div className="flex items-center gap-2">
                <Info className="w-4 h-4 text-slate-500 shrink-0" />
                <div>
                  <p className="font-bold text-slate-800 text-[11px]">Installed</p>
                  <p className="text-slate-500 text-[10px]">Windows x64</p>
                </div>
              </div>
              <span className="font-mono font-bold text-xs px-2 py-0.5 bg-white border border-slate-200 rounded-md text-slate-800">
                v{currentVersion}
              </span>
            </div>

            <div className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-200">
              <div>
                <p className="font-bold text-slate-800 text-[11px]">Latest Release</p>
                <p className="text-slate-500 text-[10px] truncate max-w-[120px]" title={releaseChannel}>GitHub HTTPS</p>
              </div>
              <span className="font-mono font-bold text-xs px-2 py-0.5 bg-white border border-slate-200 rounded-md text-slate-800">
                {latestVersion ? `v${latestVersion}` : '—'}
              </span>
            </div>
          </div>

          {/* Status: Checking for Updates */}
          {status === 'checking' && (
            <div className="p-4 bg-blue-50 border border-blue-200 rounded-xl flex items-center gap-3 text-blue-900">
              <RefreshCw className="w-5 h-5 text-blue-600 animate-spin shrink-0" />
              <div>
                <p className="font-bold text-xs">Checking for Updates...</p>
                <p className="text-[11px] text-blue-700 mt-0.5">
                  Contacting official MSK release servers to check for updates.
                </p>
              </div>
            </div>
          )}

          {/* Status: Up to Date */}
          {status === 'not-available' && (
            <div className="p-4 bg-emerald-50 rounded-xl border border-emerald-200 flex items-start gap-3 text-emerald-900">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-xs">You are on the latest version</p>
                <p className="text-[11px] text-emerald-700 mt-0.5">
                  Your installed MSK Logistics ERP desktop client is up to date (v{currentVersion}). No new updates are currently required.
                </p>
              </div>
            </div>
          )}

          {/* Status: Update Available - Release Notes */}
          {isUpdateAvailable && updateInfo && (
            <div className="space-y-1.5">
              <span className="font-bold text-slate-800 text-[11px] uppercase tracking-wider block">
                What's New in v{updateInfo.version}:
              </span>
              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 text-slate-600 font-mono text-[11px] max-h-40 overflow-y-auto whitespace-pre-line leading-relaxed">
                {updateInfo.releaseNotes
                  ? (typeof updateInfo.releaseNotes === 'string'
                      ? updateInfo.releaseNotes
                      : JSON.stringify(updateInfo.releaseNotes, null, 2))
                  : 'This release contains critical performance improvements, PDF rendering updates, and system fixes.'}
              </div>
            </div>
          )}

          {/* Downloading Progress Bar */}
          {isDownloading && progress && (
            <div className="space-y-2 p-4 bg-red-50/60 rounded-xl border border-red-100">
              <div className="flex items-center justify-between font-bold text-slate-800 text-xs">
                <span className="flex items-center gap-1.5 text-red-700">
                  <Download className="w-4 h-4 animate-bounce" />
                  Downloading Update...
                </span>
                <span className="font-mono text-red-700">{progress.percent}%</span>
              </div>

              {/* Progress track */}
              <div className="w-full bg-slate-200 h-2.5 rounded-full overflow-hidden shadow-inner">
                <div
                  className="bg-red-600 h-full rounded-full transition-all duration-200 ease-out"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono">
                <span>
                  {formatBytes(progress.transferred)} of {formatBytes(progress.total)}
                </span>
                {progress.bytesPerSecond > 0 && <span>{formatSpeed(progress.bytesPerSecond)}</span>}
              </div>
            </div>
          )}

          {/* Downloaded State */}
          {status === 'downloaded' && (
            <div className="p-4 bg-emerald-50 rounded-xl border border-emerald-200 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-emerald-900 text-xs">Update Ready to Install</p>
                <p className="text-emerald-700 text-[11px] mt-0.5">
                  The update package has been downloaded and verified. Click below to restart MSK Logistics ERP and apply the update.
                </p>
              </div>
            </div>
          )}

          {/* Error Message */}
          {errorMessage && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2.5 text-rose-800">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-xs block">Update Status</span>
                <span className="text-[11px] leading-relaxed block mt-0.5">{errorMessage}</span>
              </div>
            </div>
          )}

          {/* Security Guarantee Note */}
          <div className="flex items-center gap-2 text-[11px] text-slate-500 pt-1">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Secure automatic update over encrypted HTTPS with cryptographic checksum validation.</span>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
          {status === 'downloaded' ? (
            <button
              onClick={handleInstallNow}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm transition-all cursor-pointer"
            >
              <RotateCw className="w-4 h-4" />
              <span>Restart & Apply Update</span>
            </button>
          ) : isDownloading ? (
            <button
              disabled
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-200 text-slate-500 font-bold text-xs cursor-not-allowed"
            >
              <Download className="w-4 h-4 animate-spin" />
              <span>Downloading ({progress?.percent || 0}%)...</span>
            </button>
          ) : isUpdateAvailable ? (
            <>
              <button
                onClick={handleClose}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-medium text-xs hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <Clock className="w-3.5 h-3.5 text-slate-500" />
                <span>Later</span>
              </button>
              <button
                onClick={handleUpdateNow}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs shadow-sm transition-all cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Download & Install Now</span>
                <ArrowRight className="w-3.5 h-3.5 opacity-80" />
              </button>
            </>
          ) : (
            <>
              <button
                onClick={handleClose}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-medium text-xs hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Close
              </button>
              <button
                onClick={handleCheckForUpdates}
                disabled={status === 'checking'}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${status === 'checking' ? 'animate-spin' : ''}`} />
                <span>{status === 'checking' ? 'Checking...' : status === 'error' ? 'Retry Check' : 'Check for Updates'}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

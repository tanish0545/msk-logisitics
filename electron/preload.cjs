const { contextBridge, ipcRenderer } = require('electron');

const getArgValue = (prefix) => {
  const found = process.argv.find((arg) => arg.startsWith(prefix));
  return found ? found.slice(prefix.length) : '';
};

const appVersion = getArgValue('--app-version=');
const apiBaseUrl = getArgValue('--api-base=');

contextBridge.exposeInMainWorld('electronAPI', {
  isDesktop: true,
  platform: process.platform,
  version: appVersion,
  apiBaseUrl: apiBaseUrl || '/api',

  // Runtime & Version / Updater methods
  getVersion: () => ipcRenderer.invoke('updater:get-version'),
  getRuntimeInfo: () => ipcRenderer.invoke('app:get-runtime-info'),
  getUpdaterState: () => ipcRenderer.invoke('updater:get-state'),
  checkForUpdates: () => ipcRenderer.invoke('updater:check-for-updates'),
  downloadUpdate: () => ipcRenderer.invoke('updater:download-update'),
  installUpdate: () => ipcRenderer.invoke('updater:install-update'),
  openPdfBuffer: (bytes, fileName) => ipcRenderer.invoke('pdf:open-buffer', { bytes, fileName }),
  loadOfflineDrafts: () => ipcRenderer.invoke('drafts:load-queue'),
  saveOfflineDrafts: (drafts) => ipcRenderer.invoke('drafts:save-queue', drafts),

  // Event Listeners with safe teardown callbacks
  onUpdaterStatus: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('updater:status', handler);
    return () => ipcRenderer.removeListener('updater:status', handler);
  },

  onDownloadProgress: (callback) => {
    const handler = (_event, progress) => callback(progress);
    ipcRenderer.on('updater:download-progress', handler);
    return () => ipcRenderer.removeListener('updater:download-progress', handler);
  },
});

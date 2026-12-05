const { ipcMain, app } = require('electron');
const { autoUpdater } = require('electron-updater');

let isInitialized = false;
let currentUpdateInfo = null;

function setupUpdater(mainWindow, getServerProcess, logToFile) {
  if (isInitialized) return;
  isInitialized = true;

  // Configure autoUpdater defaults
  autoUpdater.autoDownload = false; // User controls download via notification or Settings UI
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowPrerelease = false;
  autoUpdater.allowDowngrade = false;

  // Custom logging
  autoUpdater.logger = {
    info: (msg) => logToFile(`[Updater Info] ${msg}`),
    warn: (msg) => logToFile(`[Updater Warn] ${msg}`),
    error: (msg) => logToFile(`[Updater Error] ${msg}`),
  };

  // Optional custom HTTPS update server override via environment
  if (process.env.UPDATE_SERVER_URL && process.env.UPDATE_SERVER_URL.startsWith('https://')) {
    logToFile(`[Updater] Using custom HTTPS update server: ${process.env.UPDATE_SERVER_URL}`);
    autoUpdater.setFeedURL({
      provider: 'generic',
      url: process.env.UPDATE_SERVER_URL,
    });
  }

  function sendToWindow(channel, data) {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(channel, data);
    }
  }

  // --- AutoUpdater Events ---

  let isQuietStartupCheck = false;

  const formatUpdaterError = (err) => {
    const raw = err?.message || String(err);
    if (raw.includes('404') || raw.includes('latest.yml') || raw.includes('Cannot find')) {
      return {
        isUnavailableRelease: true,
        message: 'No remote releases found on the update channel. You are running the latest installed build.',
      };
    }
    if (
      raw.includes('net::ERR_INTERNET_DISCONNECTED') ||
      raw.includes('ENOTFOUND') ||
      raw.includes('ECONNREFUSED') ||
      raw.includes('ETIMEDOUT')
    ) {
      return {
        isUnavailableRelease: true,
        message: 'Unable to reach the update server right now. Check your internet connection and try again.',
      };
    }
    return { isUnavailableRelease: false, message: raw };
  };

  autoUpdater.on('checking-for-update', () => {
    logToFile('[Updater] Checking for updates...');
    if (!isQuietStartupCheck) {
      sendToWindow('updater:status', { status: 'checking' });
    }
  });

  autoUpdater.on('update-available', (info) => {
    isQuietStartupCheck = false;
    currentUpdateInfo = info;
    logToFile(`[Updater] Update available: v${info.version}`);
    sendToWindow('updater:status', {
      status: 'available',
      info: {
        version: info.version,
        releaseDate: info.releaseDate,
        releaseNotes: Array.isArray(info.releaseNotes)
          ? info.releaseNotes.map((n) => (typeof n === 'string' ? n : n.note || '')).join('\n')
          : (typeof info.releaseNotes === 'string' ? info.releaseNotes : ''),
        releaseName: info.releaseName || `Release v${info.version}`,
      },
    });
  });

  autoUpdater.on('update-not-available', (info) => {
    isQuietStartupCheck = false;
    currentUpdateInfo = null;
    logToFile(`[Updater] App is up to date (current: v${app.getVersion()})`);
    sendToWindow('updater:status', {
      status: 'not-available',
      info: {
        version: app.getVersion(),
      },
    });
  });

  autoUpdater.on('download-progress', (progressObj) => {
    sendToWindow('updater:download-progress', {
      percent: Math.round(progressObj.percent * 10) / 10,
      bytesPerSecond: progressObj.bytesPerSecond,
      transferred: progressObj.transferred,
      total: progressObj.total,
    });
    sendToWindow('updater:status', {
      status: 'downloading',
      progress: {
        percent: Math.round(progressObj.percent * 10) / 10,
        bytesPerSecond: progressObj.bytesPerSecond,
        transferred: progressObj.transferred,
        total: progressObj.total,
      },
      info: currentUpdateInfo,
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    logToFile(`[Updater] Update v${info.version} downloaded successfully and verified.`);
    sendToWindow('updater:status', {
      status: 'downloaded',
      info: {
        version: info.version,
        releaseDate: info.releaseDate,
        releaseNotes: info.releaseNotes,
      },
    });
  });

  autoUpdater.on('error', (err) => {
    const wasQuiet = isQuietStartupCheck;
    isQuietStartupCheck = false;
    const formatted = formatUpdaterError(err);
    logToFile(`[Updater Error] ${formatted.message}`);
    if (wasQuiet) {
      sendToWindow('updater:status', {
        status: 'not-available',
        info: { version: app.getVersion() },
      });
      return;
    }
    sendToWindow('updater:status', {
      status: 'error',
      error: formatted.message,
    });
  });

  // --- IPC Handlers for Safe Renderer Control ---

  ipcMain.handle('updater:get-version', () => {
    return app.getVersion();
  });

  ipcMain.handle('updater:check-for-updates', async () => {
    isQuietStartupCheck = false;
    logToFile('[Updater IPC] Manual check for updates triggered.');
    if (!app.isPackaged) {
      logToFile('[Updater] App is unpackaged (dev mode). Simulating check.');
      sendToWindow('updater:status', {
        status: 'not-available',
        info: {
          version: app.getVersion(),
        },
      });
      return {
        success: true,
        updateAvailable: false,
        devMode: true,
        version: app.getVersion(),
        message: 'Running in development mode. Auto-updates apply to installed desktop releases.',
      };
    }
    try {
      const result = await autoUpdater.checkForUpdates();
      return {
        success: true,
        updateAvailable: Boolean(result && result.updateInfo && result.updateInfo.version !== app.getVersion()),
        info: result ? result.updateInfo : null,
      };
    } catch (err) {
      const formatted = formatUpdaterError(err);
      logToFile(`[Updater IPC Error] Check failed: ${formatted.message}`);
      return {
        success: false,
        error: formatted.message,
      };
    }
  });

  ipcMain.handle('updater:download-update', async () => {
    logToFile('[Updater IPC] Download update requested by user.');
    if (!app.isPackaged) {
      return {
        success: false,
        error: 'Cannot download updates in development/unpacked mode.',
      };
    }
    try {
      await autoUpdater.downloadUpdate();
      return { success: true };
    } catch (err) {
      logToFile(`[Updater IPC Error] Download failed: ${err.message}`);
      return {
        success: false,
        error: err.message,
      };
    }
  });

  ipcMain.handle('updater:install-update', () => {
    logToFile('[Updater IPC] Install update requested. Gracefully terminating backend server before relaunch...');
    const serverProcess = getServerProcess();
    if (serverProcess) {
      try {
        serverProcess.kill();
        logToFile('[Updater] Embedded backend server terminated cleanly.');
      } catch (e) {
        logToFile(`[Updater] Error killing server process: ${e.message}`);
      }
    }

    // Give child process 500ms to release port 5000 and file handles
    setTimeout(() => {
      autoUpdater.quitAndInstall(false, true);
    }, 500);
  });

  // Automatically check for updates quietly in the background 4 seconds after startup
  if (app.isPackaged) {
    setTimeout(() => {
      isQuietStartupCheck = true;
      logToFile('[Updater] Running quiet startup check for updates...');
      autoUpdater.checkForUpdates().catch((err) => {
        isQuietStartupCheck = false;
        const formatted = formatUpdaterError(err);
        logToFile(`[Updater Startup Check] Quiet check handled: ${formatted.message}`);
      });
    }, 4000);
  }
}

module.exports = { setupUpdater };

const { ipcMain, app } = require('electron');
const { autoUpdater } = require('electron-updater');
const packageJson = require('../package.json');

let isInitialized = false;
let currentUpdateInfo = null;
const publishCfg = Array.isArray(packageJson?.build?.publish)
  ? packageJson.build.publish[0]
  : packageJson?.build?.publish;
const defaultReleaseChannel = publishCfg?.owner && publishCfg?.repo
  ? `https://github.com/${publishCfg.owner}/${publishCfg.repo}/releases`
  : 'https://github.com/manasmhatre-2005/msk-logisitics/releases';

function setupUpdater(getMainWindow, getServerProcess, logToFile) {
  if (isInitialized) return;
  isInitialized = true;

  // Configure autoUpdater defaults — never allow unsafe downgrades or unrequested auto-download
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowPrerelease = false;
  autoUpdater.allowDowngrade = false;

  // On Windows with oneClick:false NSIS installers, electron-updater's NsisUpdater omits /currentuser
  // when invoking the downloaded installer silently (--updated /S --force-run), causing NSIS to stall
  // on the per-user vs all-users scope check. Inject /currentuser (or /allusers) when missing.
  if (process.platform === 'win32' && typeof autoUpdater.spawnLog === 'function') {
    const origSpawnLog = autoUpdater.spawnLog.bind(autoUpdater);
    autoUpdater.spawnLog = (cmd, args = [], env = undefined, stdio = 'ignore') => {
      const nextArgs = Array.isArray(args) ? [...args] : [];
      if (
        nextArgs.includes('--updated') &&
        !nextArgs.includes('/currentuser') &&
        !nextArgs.includes('/allusers')
      ) {
        const isMachineInstall = process.execPath.toLowerCase().includes('\\program files');
        const scopeFlag = isMachineInstall ? '/allusers' : '/currentuser';
        const idx = nextArgs.indexOf('--updated');
        nextArgs.splice(idx + 1, 0, scopeFlag);
      }
      return origSpawnLog(cmd, nextArgs, env, stdio);
    };
  }

  // Custom logging
  autoUpdater.logger = {
    info: (msg) => logToFile(`[Updater Info] ${msg}`),
    warn: (msg) => logToFile(`[Updater Warn] ${msg}`),
    error: (msg) => logToFile(`[Updater Error] ${msg}`),
  };

  // Optional custom HTTPS update server override via environment (must strictly use HTTPS)
  let releaseChannel = defaultReleaseChannel;
  if (process.env.UPDATE_SERVER_URL) {
    if (process.env.UPDATE_SERVER_URL.startsWith('https://')) {
      releaseChannel = process.env.UPDATE_SERVER_URL;
      logToFile(`[Updater] Using configured HTTPS update feed: ${releaseChannel}`);
      autoUpdater.setFeedURL({
        provider: 'generic',
        url: releaseChannel,
      });
    } else {
      logToFile('[Updater Warn] Ignoring non-HTTPS UPDATE_SERVER_URL override; HTTPS is mandatory.');
    }
  }

  let updaterState = {
    status: 'idle',
    currentVersion: app.getVersion(),
    latestVersion: null,
    releaseChannel,
    lastCheckedAt: null,
    info: null,
    progress: null,
    error: null,
    noReleasePublished: false,
  };

  function sendToWindow(channel, data) {
    const win = typeof getMainWindow === 'function' ? getMainWindow() : getMainWindow;
    if (win && !win.isDestroyed()) {
      win.webContents.send(channel, data);
    }
  }

  function updateAndBroadcast(partial) {
    updaterState = {
      ...updaterState,
      ...partial,
      currentVersion: app.getVersion(),
      releaseChannel,
    };
    sendToWindow('updater:status', updaterState);
  }

  // --- AutoUpdater Events ---

  let isQuietStartupCheck = false;
  let suppressErrorEvent = false;

  const formatUpdaterError = (err) => {
    const raw = err?.message || String(err);
    const lower = raw.toLowerCase();
    // No GitHub release published yet (HTTP 404 on /releases/latest or latest.yml / atom)
    if (
      lower.includes('no published versions on github') ||
      lower.includes('cannot find latest.yml') ||
      (lower.includes('404') && (lower.includes('releases') || lower.includes('latest.yml') || lower.includes('atom')))
    ) {
      return {
        isNoReleasePublished: true,
        message: 'No newer release is published on the HTTPS update channel yet. You are running the latest installed version.',
      };
    }
    if (
      raw.includes('net::ERR_INTERNET_DISCONNECTED') ||
      raw.includes('ENOTFOUND') ||
      raw.includes('ECONNREFUSED') ||
      raw.includes('ETIMEDOUT') ||
      raw.includes('EAI_AGAIN')
    ) {
      return {
        isNoReleasePublished: false,
        message: 'Unable to reach the HTTPS update server. Verify your internet connection and retry.',
      };
    }
    if (lower.includes('sha512') || lower.includes('checksum') || lower.includes('signature')) {
      return {
        isNoReleasePublished: false,
        message: `Update package integrity verification failed: ${raw}`,
      };
    }
    return { isNoReleasePublished: false, message: raw };
  };

  autoUpdater.on('checking-for-update', () => {
    logToFile('[Updater] Checking HTTPS release feed for updates...');
    if (!isQuietStartupCheck) {
      updateAndBroadcast({
        status: 'checking',
        error: null,
        noReleasePublished: false,
      });
    }
  });

  autoUpdater.on('update-available', (info) => {
    isQuietStartupCheck = false;
    currentUpdateInfo = info;
    const normalizedInfo = {
      version: info.version,
      releaseDate: info.releaseDate,
      releaseNotes: Array.isArray(info.releaseNotes)
        ? info.releaseNotes.map((n) => (typeof n === 'string' ? n : n.note || '')).join('\n')
        : (typeof info.releaseNotes === 'string' ? info.releaseNotes : ''),
      releaseName: info.releaseName || `Release v${info.version}`,
    };
    logToFile(`[Updater] Update available: v${info.version}`);
    updateAndBroadcast({
      status: 'available',
      latestVersion: info.version,
      lastCheckedAt: new Date().toISOString(),
      info: normalizedInfo,
      error: null,
      noReleasePublished: false,
    });
  });

  autoUpdater.on('update-not-available', (info) => {
    isQuietStartupCheck = false;
    currentUpdateInfo = null;
    const latestVer = info?.version || app.getVersion();
    logToFile(`[Updater] App is up to date (installed: v${app.getVersion()}, remote: v${latestVer})`);
    updateAndBroadcast({
      status: 'not-available',
      latestVersion: latestVer,
      lastCheckedAt: new Date().toISOString(),
      info: {
        version: latestVer,
        releaseDate: info?.releaseDate,
        releaseName: `v${latestVer}`,
      },
      error: null,
      noReleasePublished: false,
    });
  });

  autoUpdater.on('download-progress', (progressObj) => {
    const progress = {
      percent: Math.round(progressObj.percent * 10) / 10,
      bytesPerSecond: progressObj.bytesPerSecond,
      transferred: progressObj.transferred,
      total: progressObj.total,
    };
    sendToWindow('updater:download-progress', progress);
    updateAndBroadcast({
      status: 'downloading',
      progress,
      error: null,
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    logToFile(`[Updater] Update v${info.version} downloaded successfully and SHA-512 verified.`);
    updateAndBroadcast({
      status: 'downloaded',
      latestVersion: info.version,
      progress: {
        percent: 100,
        bytesPerSecond: 0,
        transferred: updaterState.progress?.total || 0,
        total: updaterState.progress?.total || 0,
      },
      info: {
        version: info.version,
        releaseDate: info.releaseDate,
        releaseNotes: Array.isArray(info.releaseNotes)
          ? info.releaseNotes.map((n) => (typeof n === 'string' ? n : n.note || '')).join('\n')
          : (typeof info.releaseNotes === 'string' ? info.releaseNotes : ''),
        releaseName: info.releaseName || `Release v${info.version}`,
      },
      error: null,
    });
  });

  autoUpdater.on('error', (err) => {
    if (suppressErrorEvent) return;
    const wasQuiet = isQuietStartupCheck;
    isQuietStartupCheck = false;
    const formatted = formatUpdaterError(err);
    logToFile(`[Updater Error] ${formatted.message}`);

    if (formatted.isNoReleasePublished) {
      updateAndBroadcast({
        status: 'not-available',
        latestVersion: app.getVersion(),
        lastCheckedAt: new Date().toISOString(),
        noReleasePublished: true,
        info: {
          version: app.getVersion(),
          releaseName: 'Up to Date (No newer release published yet)',
          releaseNotes: formatted.message,
        },
        error: null,
      });
      return;
    }

    if (wasQuiet) {
      return;
    }

    updateAndBroadcast({
      status: 'error',
      lastCheckedAt: new Date().toISOString(),
      error: formatted.message,
    });
  });

  // --- IPC Handlers for Safe Renderer Control ---

  ipcMain.handle('updater:get-version', () => {
    return app.getVersion();
  });

  ipcMain.handle('updater:get-state', () => {
    return {
      ...updaterState,
      currentVersion: app.getVersion(),
      releaseChannel,
    };
  });

  ipcMain.handle('updater:check-for-updates', async () => {
    isQuietStartupCheck = false;
    suppressErrorEvent = false;
    logToFile('[Updater IPC] Manual check for updates triggered.');

    const canCheckDev = Boolean(process.env.UPDATE_SERVER_URL?.startsWith('https://'));
    if (!app.isPackaged && !canCheckDev) {
      logToFile('[Updater] Unpackaged development mode without UPDATE_SERVER_URL override.');
      const msg = 'Running in development mode. Packaged Windows releases check GitHub Releases over HTTPS.';
      updateAndBroadcast({
        status: 'not-available',
        latestVersion: app.getVersion(),
        lastCheckedAt: new Date().toISOString(),
        noReleasePublished: true,
        info: {
          version: app.getVersion(),
          releaseNotes: msg,
        },
        error: null,
      });
      return {
        success: true,
        updateAvailable: false,
        devMode: true,
        version: app.getVersion(),
        latestVersion: app.getVersion(),
        releaseChannel,
        message: msg,
      };
    }

    try {
      const result = await autoUpdater.checkForUpdates();
      const remoteVersion = result?.updateInfo?.version || app.getVersion();
      const updateAvailable = Boolean(result?.updateInfo && result.updateInfo.version !== app.getVersion());
      return {
        success: true,
        updateAvailable,
        version: app.getVersion(),
        latestVersion: remoteVersion,
        releaseChannel,
        info: result ? result.updateInfo : null,
      };
    } catch (err) {
      const formatted = formatUpdaterError(err);
      logToFile(`[Updater IPC Error] Check failed: ${formatted.message}`);
      if (formatted.isNoReleasePublished) {
        updateAndBroadcast({
          status: 'not-available',
          latestVersion: app.getVersion(),
          lastCheckedAt: new Date().toISOString(),
          noReleasePublished: true,
          info: {
            version: app.getVersion(),
            releaseName: 'Up to Date (No newer release published yet)',
            releaseNotes: formatted.message,
          },
          error: null,
        });
        return {
          success: true,
          updateAvailable: false,
          noReleasePublished: true,
          version: app.getVersion(),
          latestVersion: app.getVersion(),
          releaseChannel,
          message: formatted.message,
        };
      }
      updateAndBroadcast({
        status: 'error',
        lastCheckedAt: new Date().toISOString(),
        error: formatted.message,
      });
      return {
        success: false,
        version: app.getVersion(),
        releaseChannel,
        error: formatted.message,
      };
    }
  });

  ipcMain.handle('updater:download-update', async () => {
    logToFile('[Updater IPC] Download update requested by user.');
    const canCheckDev = Boolean(process.env.UPDATE_SERVER_URL?.startsWith('https://'));
    if (!app.isPackaged && !canCheckDev) {
      return {
        success: false,
        error: 'Cannot download updates in unpacked development mode.',
      };
    }
    try {
      updateAndBroadcast({
        status: 'downloading',
        progress: { percent: 0, bytesPerSecond: 0, transferred: 0, total: 0 },
        error: null,
      });
      await autoUpdater.downloadUpdate();
      return { success: true };
    } catch (err) {
      const formatted = formatUpdaterError(err);
      logToFile(`[Updater IPC Error] Download failed: ${formatted.message}`);
      updateAndBroadcast({
        status: 'error',
        error: formatted.message,
      });
      return {
        success: false,
        error: formatted.message,
      };
    }
  });

  ipcMain.handle('updater:install-update', () => {
    logToFile('[Updater IPC] Install update requested. Gracefully shutting down backend server before relaunch...');
    const serverProcess = getServerProcess();

    const triggerInstall = () => {
      try {
        autoUpdater.quitAndInstall(true, true);
      } catch (installErr) {
        logToFile(`[Updater] quitAndInstall failed: ${installErr.message}`);
      }
    };

    if (!serverProcess || serverProcess.killed || serverProcess.exitCode !== null) {
      triggerInstall();
      return { success: true };
    }

    let installed = false;
    const safeTrigger = () => {
      if (installed) return;
      installed = true;
      triggerInstall();
    };

    const forceTimer = setTimeout(() => {
      try {
        if (serverProcess && serverProcess.exitCode === null) {
          serverProcess.kill('SIGTERM');
        }
      } catch { }
      safeTrigger();
    }, 1500);

    serverProcess.once('exit', () => {
      clearTimeout(forceTimer);
      safeTrigger();
    });

    try {
      if (typeof serverProcess.send === 'function' && serverProcess.connected) {
        serverProcess.send({ type: 'SHUTDOWN' });
      } else {
        serverProcess.kill('SIGTERM');
      }
    } catch {
      try {
        serverProcess.kill('SIGTERM');
      } catch { }
    }

    return { success: true };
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

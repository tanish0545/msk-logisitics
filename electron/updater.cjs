const { ipcMain, app } = require('electron');
const https = require('https');
const { autoUpdater } = require('electron-updater');
const packageJson = require('../package.json');

let isInitialized = false;
let currentUpdateInfo = null;
const publishCfg = Array.isArray(packageJson?.build?.publish)
  ? packageJson.build.publish[0]
  : packageJson?.build?.publish;
const ghOwner = publishCfg?.owner || 'tanish0545';
const ghRepo = publishCfg?.repo || 'msk-logisitics';
const defaultReleaseChannel = `https://github.com/${ghOwner}/${ghRepo}/releases`;

function sanitizeReleaseNotesForClient(rawNotes) {
  if (!rawNotes || typeof rawNotes !== 'string') return '';
  const out = [];
  for (const rawLine of rawNotes.replace(/\r\n/g, '\n').split('\n')) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      out.push('');
      continue;
    }
    if (/^#{1,6}\s+/.test(trimmed)) {
      const heading = trimmed.replace(/^#{1,6}\s+/, '');
      if (/unsigned|pipeline|ci\/cd|github|developer|repository/i.test(heading)) {
        out.push('### Important Changes');
      } else {
        out.push(trimmed);
      }
      continue;
    }
    const lower = trimmed.toLowerCase();
    if (
      /certificate-free release pipeline|allow_unsigned_windows_release|verify-win-unsigned|asar parity|github actions|workflow|ci\/cd|reset-operational-data\.cjs|commit\s+[0-9a-f]{7,}|pull request|push to main|git tag/.test(
        lower
      )
    ) {
      continue;
    }
    if (/unsigned installer notice/.test(lower)) {
      out.push(
        '- **Installation Notice**: Windows may display a SmartScreen or Unknown Publisher prompt during installation. Choose More info -> Run anyway to continue installing MSK Logistics ERP.'
      );
      continue;
    }
    if (/important upgrade note/.test(lower)) {
      out.push(
        '- **Upgrade Guidance**: Existing v1.1.4 desktop users can update directly from Check for Updates. Earlier versions should run the new Setup installer over the existing installation without uninstalling so all settings and records remain preserved.'
      );
      continue;
    }
    if (/clean client-ready seed|server\/prisma\/seed\.ts/.test(lower)) {
      out.push(
        '- **Clean Client Setup**: Removed all sample/test records and demo accounts while preserving company profile, official contact details, GST rates, standard invoice terms, bill types, and service presets.'
      );
      continue;
    }
    if (/zero-state form defaults/.test(lower)) {
      out.push(
        '- **Cleaner Invoice Forms**: Empty Container, Credit Note, and Charge Master forms now start with ₹0 default rates and require selecting a party before billing.'
      );
      continue;
    }
    if (/canonical 4-clause terms default|companysettings\.termsandconditions/.test(lower)) {
      out.push(
        '- **Standard Invoice Terms**: Updated default Terms & Conditions to the approved four-clause MSMED payment and GST format.'
      );
      continue;
    }
    if (/all v1\.1\.4 features preserved/.test(lower)) {
      out.push(
        '- **Included Modules**: Party-Wise Charges & Tariffs, official contact number 8425070994, two-table H&T invoice layout, Remarks section, custom Bill Type options, Copy Type selection, and 20/40 container size options.'
      );
      continue;
    }
    const clean = trimmed
      .replace(/https?:\/\/(?:api\.)?github\.com\/\S+/gi, '')
      .replace(/\b(?:tanish0545|msk-logisitics|msk-logistics)\b/gi, '')
      .replace(/\b(?:verifyUpdateCodeSignature|ALLOW_UNSIGNED_WINDOWS_RELEASE|electron-updater|latest\.yml|app-update\.yml|blockmap|SHA-512|sha512|ASAR|Prisma|Neon PostgreSQL|PostgreSQL|seed\.ts|reset-operational-data\.cjs|verify-win-unsigned\.cjs)\b/gi, '')
      .replace(/\b(?:server|client|scripts|resources)\/[a-zA-Z0-9._/-]+/g, '')
      .replace(/\b[0-9a-f]{7,40}\b/g, (m) => (/^[0-9]+$/.test(m) ? m : ''))
      .replace(/\(\s*[,;:\s]*\)/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    if (clean && clean !== '-' && clean.length >= 6) out.push(clean);
  }
  return out.join('\n').trim();
}

function normalizeReleaseNotes(rawNotes) {
  if (!rawNotes) return '';
  if (typeof rawNotes === 'string') return sanitizeReleaseNotesForClient(rawNotes);
  if (Array.isArray(rawNotes)) {
    return sanitizeReleaseNotesForClient(
      rawNotes
        .map((entry) => {
          if (typeof entry === 'string') return entry;
          if (entry && typeof entry === 'object') return entry.note || entry.body || '';
          return '';
        })
        .filter(Boolean)
        .join('\n\n')
    );
  }
  return '';
}

function extractReleaseFileSize(info) {
  if (!info || !Array.isArray(info.files)) return undefined;
  let maxSize = 0;
  for (const f of info.files) {
    const s = Number(f?.size || 0);
    if (s > maxSize) maxSize = s;
  }
  return maxSize > 0 ? maxSize : undefined;
}

function fetchGitHubReleaseByTag(version, timeoutMs = 4000) {
  if (!version) return Promise.resolve(null);
  const tag = String(version).startsWith('v') ? String(version) : `v${version}`;
  return new Promise((resolve) => {
    const req = https.get(
      {
        hostname: 'api.github.com',
        path: `/repos/${encodeURIComponent(ghOwner)}/${encodeURIComponent(ghRepo)}/releases/tags/${encodeURIComponent(tag)}`,
        headers: {
          'User-Agent': `MSK-Logistics-ERP/${packageJson.version || '1.1.0'}`,
          Accept: 'application/vnd.github+json',
        },
        timeout: timeoutMs,
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          resolve(null);
          return;
        }
        let raw = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          raw += chunk;
          if (raw.length > 262144) req.destroy();
        });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(raw);
            const exeAsset = Array.isArray(parsed?.assets)
              ? parsed.assets.find((a) => String(a?.name || '').toLowerCase().endsWith('.exe'))
              : null;
            resolve({
              releaseNotes: typeof parsed?.body === 'string' ? parsed.body.trim() : '',
              releaseName: parsed?.name || `MSK Logistics ERP ${tag}`,
              releaseDate: parsed?.published_at || undefined,
              releaseUrl: parsed?.html_url || `${defaultReleaseChannel}/tag/${tag}`,
              fileSize: exeAsset?.size ? Number(exeAsset.size) : undefined,
            });
          } catch {
            resolve(null);
          }
        });
      }
    );
    req.on('timeout', () => {
      req.destroy();
      resolve(null);
    });
    req.on('error', () => resolve(null));
  });
}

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
    };
    sendToWindow('updater:status', updaterState);
  }

  // --- AutoUpdater Events ---

  let isQuietStartupCheck = false;
  let suppressErrorEvent = false;

  const formatUpdaterError = (err) => {
    const raw = err?.message || String(err);
    const lower = raw.toLowerCase();
    // Missing release / manifest MUST NEVER be reported as "Up to Date"
    if (
      lower.includes('no published versions on github') ||
      lower.includes('cannot find latest.yml') ||
      (lower.includes('404') && (lower.includes('releases') || lower.includes('latest.yml') || lower.includes('atom')))
    ) {
      return {
        isNoReleasePublished: true,
        message: 'No software update package is currently available. Please check again later.',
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
        message: 'Unable to reach the software update service. Please check your internet connection and retry.',
      };
    }
    if (lower.includes('sha512') || lower.includes('checksum') || lower.includes('signature')) {
      logToFile(`[Updater Technical Integrity Detail] ${raw}`);
      return {
        isNoReleasePublished: false,
        message: 'The downloaded update package could not be verified. Please retry the download.',
      };
    }
    logToFile(`[Updater Technical Error Detail] ${raw}`);
    return {
      isNoReleasePublished: false,
      message: 'Unable to complete the software update check right now. Please try again later.',
    };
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

  const buildNormalizedInfo = async (info, fallbackVersion) => {
    const ver = info?.version || fallbackVersion || app.getVersion();
    const baseNotes = normalizeReleaseNotes(info?.releaseNotes);
    let fileSize = extractReleaseFileSize(info);
    let releaseDate = info?.releaseDate;
    let releaseName = `MSK Logistics ERP v${ver}`;
    let releaseNotes = baseNotes;

    if (releaseChannel === defaultReleaseChannel && (!releaseNotes || !fileSize)) {
      const ghMeta = await fetchGitHubReleaseByTag(ver);
      if (ghMeta) {
        if (!releaseNotes && ghMeta.releaseNotes) releaseNotes = sanitizeReleaseNotesForClient(ghMeta.releaseNotes);
        if (!fileSize && ghMeta.fileSize) fileSize = ghMeta.fileSize;
        if (!releaseDate && ghMeta.releaseDate) releaseDate = ghMeta.releaseDate;
      }
    }

    return {
      version: ver,
      releaseDate,
      releaseNotes,
      releaseName,
      fileSize,
    };
  };

  autoUpdater.on('update-available', async (info) => {
    isQuietStartupCheck = false;
    currentUpdateInfo = info;
    const normalizedInfo = await buildNormalizedInfo(info);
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

  autoUpdater.on('update-not-available', async (info) => {
    isQuietStartupCheck = false;
    currentUpdateInfo = null;
    const latestVer = info?.version || app.getVersion();
    const normalizedInfo = await buildNormalizedInfo(info, latestVer);
    logToFile(`[Updater] App is up to date (installed: v${app.getVersion()}, remote: v${latestVer})`);
    updateAndBroadcast({
      status: 'not-available',
      latestVersion: latestVer,
      lastCheckedAt: new Date().toISOString(),
      info: normalizedInfo,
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

  autoUpdater.on('update-downloaded', async (info) => {
    logToFile(`[Updater] Update v${info.version} downloaded successfully and SHA-512 verified.`);
    const normalizedInfo = await buildNormalizedInfo(info);
    updateAndBroadcast({
      status: 'downloaded',
      latestVersion: info.version,
      progress: {
        percent: 100,
        bytesPerSecond: 0,
        transferred: updaterState.progress?.total || normalizedInfo.fileSize || 0,
        total: updaterState.progress?.total || normalizedInfo.fileSize || 0,
      },
      info: normalizedInfo,
      error: null,
    });
  });

  autoUpdater.on('error', (err) => {
    if (suppressErrorEvent) return;
    const wasQuiet = isQuietStartupCheck;
    isQuietStartupCheck = false;
    const formatted = formatUpdaterError(err);
    logToFile(`[Updater Error] ${formatted.message}`);

    if (wasQuiet) {
      return;
    }

    updateAndBroadcast({
      status: 'error',
      latestVersion: null,
      lastCheckedAt: new Date().toISOString(),
      noReleasePublished: formatted.isNoReleasePublished,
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
    };
  });

  ipcMain.handle('updater:check-for-updates', async () => {
    isQuietStartupCheck = false;
    suppressErrorEvent = false;
    logToFile('[Updater IPC] Manual check for updates triggered.');

    const canCheckDev = Boolean(process.env.UPDATE_SERVER_URL?.startsWith('https://'));
    if (!app.isPackaged && !canCheckDev) {
      logToFile('[Updater] Unpackaged development mode without UPDATE_SERVER_URL override.');
      const msg = 'Direct software updates are available in the installed desktop application.';
      updateAndBroadcast({
        status: 'error',
        latestVersion: null,
        lastCheckedAt: new Date().toISOString(),
        noReleasePublished: false,
        info: null,
        error: msg,
      });
      return {
        success: false,
        updateAvailable: false,
        devMode: true,
        version: app.getVersion(),
        latestVersion: null,
        error: msg,
      };
    }

    try {
      const result = await autoUpdater.checkForUpdates();
      const remoteVersion = result?.updateInfo?.version || null;
      const updateAvailable = Boolean(
        result?.isUpdateAvailable ??
          (remoteVersion && remoteVersion !== app.getVersion())
      );
      const normalized = result?.updateInfo
        ? await buildNormalizedInfo(result.updateInfo, remoteVersion || app.getVersion())
        : null;
      return {
        success: true,
        updateAvailable,
        version: app.getVersion(),
        latestVersion: remoteVersion,
        info: normalized,
      };
    } catch (err) {
      const formatted = formatUpdaterError(err);
      logToFile(`[Updater IPC Error] Check failed: ${formatted.message}`);
      updateAndBroadcast({
        status: 'error',
        latestVersion: null,
        lastCheckedAt: new Date().toISOString(),
        noReleasePublished: formatted.isNoReleasePublished,
        error: formatted.message,
      });
      return {
        success: false,
        noReleasePublished: formatted.isNoReleasePublished,
        version: app.getVersion(),
        latestVersion: null,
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

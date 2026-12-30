const { ipcMain, app } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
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

function compareSemver(a, b) {
  const pa = String(a || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function getStateFilePath() {
  return path.join(app.getPath('userData'), 'updater-state.json');
}

function readPersistedUpdaterState() {
  try {
    const p = getStateFilePath();
    if (!fs.existsSync(p)) return {};
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writePersistedUpdaterState(state) {
  try {
    const p = getStateFilePath();
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, JSON.stringify(state, null, 2), 'utf8');
  } catch { }
}

function getPendingCacheDir() {
  const localAppData = process.env.LOCALAPPDATA || '';
  return localAppData ? path.join(localAppData, 'logistics-erp-updater', 'pending') : '';
}

function clearStalePendingUpdateCache(installedVersion, logToFile) {
  try {
    const pendingDir = getPendingCacheDir();
    if (!pendingDir || !fs.existsSync(pendingDir)) return;
    const infoFile = path.join(pendingDir, 'update-info.json');
    if (fs.existsSync(infoFile)) {
      const info = JSON.parse(fs.readFileSync(infoFile, 'utf8'));
      // Remove stale installer cache if no explicit newer target is known or if it looks already applied
      const fileName = String(info?.fileName || '');
      if (fileName && installedVersion) {
        logToFile(`[Updater] Clearing stale pending update cache (installed v${installedVersion}).`);
      }
    }
    fs.rmSync(pendingDir, { recursive: true, force: true });
  } catch (err) {
    logToFile(`[Updater Warn] Could not clear pending update cache: ${err.message}`);
  }
}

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
      /certificate-free release pipeline|allow_unsigned_windows_release|verify-win-unsigned|asar parity|github actions|github release|deployment pipeline|workflow|ci\/cd|reset-operational-data\.cjs|commit\s+[0-9a-f]{7,}|pull request|push to main|git tag/.test(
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
        '- **Upgrade Guidance**: Existing v1.1.4+ desktop users can update directly from Check for Updates. Earlier versions should run the new Setup installer over the existing installation without uninstalling so all settings and records remain preserved.'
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
        '- **Cleaner Invoice Forms**: Empty Container, Credit Note, and Charge Master forms keep clean defaults without preselecting a customer.'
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
      .replace(/https?:\/\/(?:api\.|raw\.)?(?:github(?:usercontent)?|gitlab|bitbucket)\.(?:com|io)\/\S+/gi, '')
      .replace(/\b(?:github\s+releases?|github\s+actions|github|gitlab|bitbucket|repository\s+url|repository|release\s+page|release\s+feed|ci\/cd)\b/gi, '')
      .replace(/\b(?:tanish0545|manasmhatre-2005|msk-logisitics|msk-logistics)\b/gi, '')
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
          'User-Agent': `MSK-Logistics-ERP/${packageJson.version || '1.1.6'}`,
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
              releaseName: `MSK Logistics ERP ${tag}`,
              releaseDate: parsed?.published_at || undefined,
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

  // Authoritative installed version comes strictly from the packaged Electron application
  const installedVersion = app.getVersion();
  const runningInstallDir = path.dirname(process.execPath).replace(/[\\/]+$/, '');

  // Never auto-download or silently auto-install on window close (avoids surprise installs
  // bypassing backend shutdown & pendingUpdateAttempt verification).
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.allowPrerelease = false;
  autoUpdater.allowDowngrade = false;

  // On Windows NSIS oneClick:false installers, two critical fixes prevent the update loop:
  //   1. Always inject /currentuser or /allusers scope matching the running EXE.
  //   2. Always append unquoted /D=<runningInstallDir> as the LAST argument (per multiUser.nsh GetDParameter)
  //      with windowsVerbatimArguments:true so NSIS updates the EXACT running directory rather than
  //      silently installing into a different HKCU InstallLocation while relaunching the old EXE.
  if (process.platform === 'win32' && typeof autoUpdater.spawnLog === 'function') {
    autoUpdater.spawnLog = (cmd, args = [], env = undefined, stdio = 'ignore') => {
      const nextArgs = Array.isArray(args)
        ? args.filter((a) => !/^\/D=/i.test(String(a || '')))
        : [];
      if (nextArgs.includes('--updated')) {
        if (!nextArgs.includes('/currentuser') && !nextArgs.includes('/allusers')) {
          const isMachineInstall = runningInstallDir.toLowerCase().includes('\\program files');
          nextArgs.splice(nextArgs.indexOf('--updated') + 1, 0, isMachineInstall ? '/allusers' : '/currentuser');
        }
        if (app.isPackaged && runningInstallDir) {
          nextArgs.push(`/D=${runningInstallDir}`);
        }
      }
      const formattedArgs = nextArgs.map((arg) => {
        const s = String(arg ?? '');
        if (/^\/D=/i.test(s)) return s; // NSIS GetDParameter forbids quotes around /D=
        if (/\s/.test(s) && !(s.startsWith('"') && s.endsWith('"'))) {
          return `"${s}"`;
        }
        return s;
      });
      logToFile(`[Updater] Executing installer: ${cmd} with args: ${formattedArgs.join(' ')}`);
      return new Promise((resolve, reject) => {
        try {
          // Do NOT manually wrap cmd in quotes: Node's child_process.spawn expects an unquoted path
          // even with windowsVerbatimArguments:true (manual quotes throw ENOENT when path has spaces).
          const p = spawn(cmd, formattedArgs, {
            stdio,
            env,
            detached: true,
            windowsVerbatimArguments: true,
          });
          p.on('error', (err) => reject(err));
          p.unref();
          if (p.pid !== undefined) {
            resolve(true);
          }
        } catch (err) {
          reject(err);
        }
      });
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

  // Verify any pending update attempt recorded before the last restart!
  let initialStatus = 'idle';
  let initialLatestVersion = null;
  let initialError = null;
  let initialJustUpdatedFrom = null;
  const persisted = readPersistedUpdaterState();
  if (persisted?.pendingUpdateAttempt?.targetVersion) {
    const attempt = persisted.pendingUpdateAttempt;
    writePersistedUpdaterState({ ...persisted, pendingUpdateAttempt: null });
    if (compareSemver(installedVersion, attempt.targetVersion) >= 0) {
      initialStatus = 'updated';
      initialLatestVersion = installedVersion;
      initialJustUpdatedFrom = attempt.fromVersion || null;
      logToFile(`[Updater] Confirmed successful upgrade: v${attempt.fromVersion} -> v${installedVersion}`);
      clearStalePendingUpdateCache(installedVersion, logToFile);
    } else {
      initialStatus = 'error';
      initialLatestVersion = attempt.targetVersion;
      initialError = `The previous update to v${attempt.targetVersion} did not complete (still running v${installedVersion}). Close any other open copies of MSK Logistics ERP and click Retry Update, or run the latest Setup installer manually.`;
      logToFile(`[Updater Error] Post-restart version check failed: expected >= v${attempt.targetVersion}, running v${installedVersion} from ${runningInstallDir}`);
    }
  }

  let updaterState = {
    status: initialStatus,
    currentVersion: installedVersion,
    latestVersion: initialLatestVersion,
    lastCheckedAt: null,
    info: null,
    progress: null,
    error: initialError,
    noReleasePublished: false,
    justUpdatedFrom: initialJustUpdatedFrom,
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
      message: 'Unable to complete the software update right now. Please try again later.',
    };
  };

  autoUpdater.on('checking-for-update', () => {
    logToFile('[Updater] Checking for software updates...');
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
    const curVer = app.getVersion();
    const remoteVer = info?.version || curVer;
    // Defensive semver guard: never prompt to update to an already-installed or older version
    if (compareSemver(remoteVer, curVer) <= 0) {
      currentUpdateInfo = null;
      clearStalePendingUpdateCache(curVer, logToFile);
      const normalizedInfo = await buildNormalizedInfo(info, curVer);
      logToFile(`[Updater] Remote version v${remoteVer} <= installed v${curVer}; treating as up to date.`);
      updateAndBroadcast({
        status: updaterState.status === 'updated' ? 'updated' : 'not-available',
        latestVersion: remoteVer,
        lastCheckedAt: new Date().toISOString(),
        info: normalizedInfo,
        error: null,
        noReleasePublished: false,
      });
      return;
    }

    // If a previous restart failed to apply this exact version, surface the failure notice
    // instead of silently popping up the download prompt in a loop.
    if (updaterState.status === 'error' && updaterState.error && updaterState.latestVersion === remoteVer) {
      currentUpdateInfo = info;
      const normalizedInfo = await buildNormalizedInfo(info);
      logToFile(`[Updater] Preserving failed-update recovery notice for v${remoteVer} (installed v${curVer}).`);
      updateAndBroadcast({
        info: normalizedInfo,
        lastCheckedAt: new Date().toISOString(),
      });
      return;
    }

    currentUpdateInfo = info;
    const normalizedInfo = await buildNormalizedInfo(info);
    logToFile(`[Updater] Update available: v${remoteVer} (installed: v${curVer})`);
    updateAndBroadcast({
      status: 'available',
      latestVersion: remoteVer,
      lastCheckedAt: new Date().toISOString(),
      info: normalizedInfo,
      error: null,
      noReleasePublished: false,
      justUpdatedFrom: null,
    });
  });

  autoUpdater.on('update-not-available', async (info) => {
    isQuietStartupCheck = false;
    currentUpdateInfo = null;
    const curVer = app.getVersion();
    const latestVer = info?.version || curVer;
    clearStalePendingUpdateCache(curVer, logToFile);
    const normalizedInfo = await buildNormalizedInfo(info, latestVer);
    logToFile(`[Updater] App is up to date (installed: v${curVer}, remote: v${latestVer})`);
    updateAndBroadcast({
      status: updaterState.status === 'updated' ? 'updated' : 'not-available',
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

    // Clear prior failed-attempt notice when the user explicitly clicks Retry / Check for Updates
    if (updaterState.status === 'error') {
      updaterState.error = null;
      updaterState.status = 'checking';
    }

    try {
      const result = await autoUpdater.checkForUpdates();
      const curVer = app.getVersion();
      const remoteVersion = result?.updateInfo?.version || null;
      const updateAvailable = Boolean(remoteVersion && compareSemver(remoteVersion, curVer) > 0);
      const normalized = result?.updateInfo
        ? await buildNormalizedInfo(result.updateInfo, remoteVersion || curVer)
        : null;
      if (!updateAvailable) {
        clearStalePendingUpdateCache(curVer, logToFile);
      }
      return {
        success: true,
        updateAvailable,
        version: curVer,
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
        error: 'Software downloads are available in the installed desktop application.',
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
    const curVer = app.getVersion();
    const targetVer = currentUpdateInfo?.version || updaterState.latestVersion || null;
    logToFile(`[Updater IPC] Install update requested (v${curVer} -> v${targetVer || '?'} in ${runningInstallDir}).`);

    if (!targetVer || compareSemver(targetVer, curVer) <= 0) {
      clearStalePendingUpdateCache(curVer, logToFile);
      updateAndBroadcast({
        status: 'not-available',
        latestVersion: curVer,
        error: null,
      });
      return { success: false, error: 'Your software is already up to date.' };
    }

    // Record pending update attempt so the relaunched process can prove the upgrade actually succeeded
    writePersistedUpdaterState({
      ...readPersistedUpdaterState(),
      pendingUpdateAttempt: {
        fromVersion: curVer,
        targetVersion: targetVer,
        installDir: runningInstallDir,
        startedAt: new Date().toISOString(),
      },
    });

    updateAndBroadcast({
      status: 'installing',
      error: null,
    });

    const serverProcess = getServerProcess();

    const triggerInstall = () => {
      try {
        autoUpdater.quitAndInstall(true, true);
      } catch (installErr) {
        writePersistedUpdaterState({
          ...readPersistedUpdaterState(),
          pendingUpdateAttempt: null,
        });
        logToFile(`[Updater Error] quitAndInstall failed: ${installErr.message}`);
        updateAndBroadcast({
          status: 'error',
          error: 'Could not start the update installer. Please retry or close any other running copy of MSK Logistics ERP.',
        });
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
  // (skipped if we just confirmed a successful upgrade or failed-upgrade notice so the user sees it cleanly!)
  if (app.isPackaged && initialStatus === 'idle') {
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

const fs = require('fs');
const os = require('os');
const path = require('path');

// Ensure the main process runs in GUI mode even if invoked in an environment with ELECTRON_RUN_AS_NODE
delete process.env.ELECTRON_RUN_AS_NODE;

const electron = require('electron');
const app = electron.app;
const BrowserWindow = electron.BrowserWindow;
const Menu = electron.Menu;
const shell = electron.shell;
const dialog = electron.dialog;
const ipcMain = electron.ipcMain;

if (!app) {
  console.error('Electron app module is not available. Please launch with electron binary.');
  process.exit(1);
}

const { spawn } = require('child_process');
const http = require('http');
const https = require('https');
const net = require('net');
const { URL } = require('url');
const { setupUpdater } = require('./updater.cjs');

// Consistently set Application Name so data resolves to "MSK Logistics ERP"
app.name = 'MSK Logistics ERP';
try {
  const customUserData = process.env.MSK_USER_DATA_DIR && process.env.MSK_USER_DATA_DIR.trim();
  const appData = app.getPath('appData');
  app.setPath('userData', customUserData || path.join(appData, 'MSK Logistics ERP'));
} catch { }

let mainWindow = null;
let serverProcess = null;
let staticServer = null;
let activeCloudOrigin = '';
let activeApiBaseUrl = '/api';

const DEFAULT_CLOUD_API_ORIGIN = 'https://msk-logisticsolution-erp.vercel.app';

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
  process.exit(0);
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
});

const EXPLICIT_PROCESS_PORT = process.env.PORT ? Number(process.env.PORT) : null;
const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;
let serverPort = EXPLICIT_PROCESS_PORT || (app.isPackaged ? 5150 : 5000);
const getClientUrl = () => (isDev ? 'http://localhost:3000' : `http://localhost:${serverPort}`);

// Strip passwords and secrets from URLs for safe logging
function sanitizeUrl(rawUrl) {
  if (!rawUrl) return '(not configured)';
  try {
    const u = new URL(rawUrl);
    return `${u.protocol}//${u.username ? u.username + ':***@' : ''}${u.hostname}:${u.port || '5432'}${u.pathname}`;
  } catch {
    return '(invalid url format)';
  }
}

// Strip credentials from arbitrary log strings
function sanitizeLog(msg) {
  if (typeof msg !== 'string') return msg;
  return msg.replace(/(postgres(?:ql)?:\/\/[^:]+:)([^@]+)(@)/gi, '$1***$3');
}

function logToFile(msg) {
  const sanitized = sanitizeLog(msg);
  const line = `[${new Date().toISOString()}] ${sanitized}\n`;
  try {
    const logDir = app.getPath('userData');
    if (!fs.existsSync(logDir)) {
      fs.mkdirSync(logDir, { recursive: true });
    }
    const logPath = path.join(logDir, 'app-runtime.log');
    // Rotate log if larger than 2 MB so disk usage and startup remain fast
    try {
      if (fs.existsSync(logPath) && fs.statSync(logPath).size > 2 * 1024 * 1024) {
        fs.renameSync(logPath, `${logPath}.old`);
      }
    } catch { }
    fs.appendFileSync(logPath, line);
  } catch { }
}

process.on('uncaughtException', (err) => {
  logToFile(`[UNCAUGHT EXCEPTION] ${err.stack || err.message}`);
});

process.on('unhandledRejection', (reason) => {
  logToFile(`[UNHANDLED REJECTION] ${reason}`);
});

// Load environment variables & optional cloud configuration cleanly
function loadEnvVariables() {
  const jsonCandidates = [
    path.join(app.getPath('userData'), 'config.json'),
    path.join(process.resourcesPath || '', 'config.json'),
    path.join(path.dirname(process.execPath || ''), 'config.json'),
  ];
  for (const cfgPath of jsonCandidates) {
    try {
      if (fs.existsSync(cfgPath)) {
        const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
        if (parsed.CLOUD_API_URL || parsed.cloudApiUrl) {
          const u = String(parsed.CLOUD_API_URL || parsed.cloudApiUrl).trim();
          if (u.startsWith('https://') || u.startsWith('http://')) {
            activeCloudOrigin = u.replace(/\/api\/?$/, '').replace(/\/+$/, '');
          }
        }
        if (parsed.DATABASE_URL && !process.env.DATABASE_URL) process.env.DATABASE_URL = parsed.DATABASE_URL;
        if (parsed.JWT_SECRET && !process.env.JWT_SECRET) process.env.JWT_SECRET = parsed.JWT_SECRET;
        if (parsed.PORT && !process.env.PORT && (!app.isPackaged || EXPLICIT_PROCESS_PORT)) {
          process.env.PORT = String(parsed.PORT);
        }
      }
    } catch (e) {
      logToFile(`Error reading config ${cfgPath}: ${e.message}`);
    }
  }

  const explicitCloud = (process.env.MSK_CLOUD_API_URL || process.env.CLOUD_API_URL || '').trim();
  if (explicitCloud.startsWith('https://') || explicitCloud.startsWith('http://')) {
    activeCloudOrigin = explicitCloud.replace(/\/api\/?$/, '').replace(/\/+$/, '');
  }

  const candidates = [
    // 1. UserData directory: %APPDATA%\MSK Logistics ERP\.env
    path.join(app.getPath('userData'), '.env'),
    // 2. Packaged resources path: <InstallDir>\resources\.env
    path.join(process.resourcesPath || '', '.env'),
    // 3. Program directory: <InstallDir>\.env
    path.join(path.dirname(process.execPath || ''), '.env'),
    // 4. ASAR root or workspace root: __dirname/../.env
    path.join(__dirname, '..', '.env'),
    path.join(__dirname, '..', '..', '.env'),
    path.join(__dirname, '..', 'server', '.env'),
    // 5. CWD paths
    path.join(process.cwd(), '.env'),
    path.join(process.cwd(), 'server', '.env'),
  ];

  for (const envFile of candidates) {
    try {
      if (fs.existsSync(envFile)) {
        logToFile(`Loading environment from: ${envFile}`);
        const content = fs.readFileSync(envFile, 'utf8');
        for (const line of content.split('\n')) {
          const trimmed = line.trim();
          if (trimmed && !trimmed.startsWith('#')) {
            const eqIdx = trimmed.indexOf('=');
            if (eqIdx > 0) {
              const key = trimmed.slice(0, eqIdx).trim();
              let val = trimmed.slice(eqIdx + 1).trim();
              if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
                val = val.slice(1, -1);
              }
              if (key === 'PORT' && app.isPackaged && !EXPLICIT_PROCESS_PORT) {
                continue;
              }
              if ((key === 'MSK_CLOUD_API_URL' || key === 'CLOUD_API_URL') && !activeCloudOrigin && val.startsWith('http')) {
                activeCloudOrigin = val.replace(/\/api\/?$/, '').replace(/\/+$/, '');
              }
              if (!process.env[key]) {
                process.env[key] = val;
              }
            }
          }
        }
        if (process.env.DATABASE_URL) {
          break;
        }
      }
    } catch (e) {
      logToFile(`Error reading ${envFile}: ${e.message}`);
    }
  }

  logToFile(`Runtime connection: ${activeCloudOrigin ? `Cloud HTTPS API (${activeCloudOrigin})` : `Embedded Server -> ${process.env.DATABASE_URL ? sanitizeUrl(process.env.DATABASE_URL) : 'NOT CONFIGURED'}`}`);
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

async function startStaticRendererServer(preferredPort) {
  const resolved = await resolveServerPort(preferredPort);
  serverPort = resolved.port;
  const distDir = path.join(__dirname, '..', 'client', 'dist');
  const indexHtml = path.join(distDir, 'index.html');

  return new Promise((resolve) => {
    staticServer = http.createServer((req, res) => {
      const rawUrl = req.url || '/';
      const reqPath = decodeURIComponent(rawUrl.split('?')[0]);

      // Proxy all /api requests transparently to the configured Central Cloud API origin
      // so the packaged renderer stays same-origin (zero CORS preflight failures).
      if (activeCloudOrigin && (reqPath === '/api' || reqPath.startsWith('/api/'))) {
        try {
          const targetUrl = new URL(rawUrl, activeCloudOrigin);
          const client = targetUrl.protocol === 'https:' ? https : http;
          const forwardHeaders = { ...req.headers };
          delete forwardHeaders.host;
          delete forwardHeaders.origin;
          delete forwardHeaders.referer;
          forwardHeaders.host = targetUrl.host;

          const proxyReq = client.request(
            {
              protocol: targetUrl.protocol,
              hostname: targetUrl.hostname,
              port: targetUrl.port || (targetUrl.protocol === 'https:' ? 443 : 80),
              path: `${targetUrl.pathname}${targetUrl.search}`,
              method: req.method,
              headers: forwardHeaders,
            },
            (proxyRes) => {
              const outHeaders = { ...proxyRes.headers };
              delete outHeaders['transfer-encoding'];
              res.writeHead(proxyRes.statusCode || 502, outHeaders);
              proxyRes.pipe(res);
            }
          );

          // Match client timeoutMs (70s) + buffer so heavy invoice/PDF/number-correction requests never falsely abort on slow links
          proxyReq.setTimeout(90000, () => {
            proxyReq.destroy(new Error('Upstream cloud API request timed out'));
          });

          proxyReq.on('error', (err) => {
            logToFile(`[Cloud Proxy Error] ${req.method} ${rawUrl} -> ${err.message}`);
            if (!res.headersSent) {
              res.writeHead(502, { 'Content-Type': 'application/json' });
            }
            res.end(JSON.stringify({ error: `Cloud API unreachable (${err.message})` }));
          });

          req.pipe(proxyReq);
        } catch (err) {
          if (!res.headersSent) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
          }
          res.end(JSON.stringify({ error: `Invalid cloud API proxy target: ${err.message}` }));
        }
        return;
      }

      const safeRel = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
      const candidate = path.resolve(distDir, safeRel);
      const isInsideDist = candidate.startsWith(path.resolve(distDir));
      const target = isInsideDist && fs.existsSync(candidate) && fs.statSync(candidate).isFile() ? candidate : indexHtml;
      const ext = path.extname(target).toLowerCase();
      res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
      if (target === indexHtml) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      } else if (/[\\/]assets[\\/].*-[A-Za-z0-9_-]{6,}\.(js|css|woff2?)$/i.test(target)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      } else if (/[\\/]images[\\/]/i.test(target)) {
        res.setHeader('Cache-Control', 'public, max-age=604800, stale-while-revalidate=86400');
      }
      fs.createReadStream(target).pipe(res);
    });
    staticServer.listen(serverPort, '127.0.0.1', () => {
      logToFile(`Static desktop renderer server ready on http://localhost:${serverPort} -> proxying /api to ${activeCloudOrigin}`);
      resolve(true);
    });
  });
}

// Pre-flight non-destructive check to verify the database server is reachable over internet
function testDatabaseReachability(dbUrl, timeoutMs = 8000) {
  return new Promise((resolve) => {
    if (!dbUrl || typeof dbUrl !== 'string') {
      return resolve({ ok: false, error: 'DATABASE_URL is missing' });
    }
    try {
      const u = new URL(dbUrl);
      const port = parseInt(u.port || '5432', 10);
      const host = u.hostname;
      if (!host) {
        return resolve({ ok: false, error: 'Database host is invalid' });
      }

      logToFile(`Testing network reachability to database host: ${host}:${port}`);
      const socket = net.createConnection({ host, port }, () => {
        socket.destroy();
        logToFile(`Database host ${host}:${port} is reachable`);
        resolve({ ok: true, host });
      });

      socket.setTimeout(timeoutMs);
      socket.on('timeout', () => {
        socket.destroy();
        const err = `Connection to cloud database host ${host}:${port} timed out after ${timeoutMs / 1000}s.`;
        logToFile(`[DB Timeout] ${err}`);
        resolve({ ok: false, error: err, host });
      });

      socket.on('error', (err) => {
        socket.destroy();
        logToFile(`[DB Socket Error] ${err.message}`);
        resolve({ ok: false, error: err.message, host });
      });
    } catch (err) {
      resolve({ ok: false, error: err.message });
    }
  });
}

function checkServerHealth(port) {
  return new Promise((resolve) => {
    const req = http.get(`http://localhost:${port}/api/health`, (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => {
        try {
          const json = JSON.parse(body);
          const isMsk = json && json.app === 'MSK Logistic Solution ERP';
          const dbVal = json?.database || 'UNKNOWN';
          const databaseConfigured =
            typeof json?.databaseConfigured === 'boolean'
              ? json.databaseConfigured
              : ['CONNECTED', 'CONFIGURED', 'DISCONNECTED'].includes(dbVal);
          resolve({
            active: res.statusCode < 500,
            isMsk,
            database: dbVal,
            databaseConfigured,
            databaseHealthy: Boolean(json?.databaseHealthy ?? (dbVal === 'CONNECTED' || dbVal === 'CONFIGURED')),
          });
        } catch {
          resolve({ active: res.statusCode < 500, isMsk: false, database: 'UNKNOWN', databaseConfigured: false, databaseHealthy: false });
        }
      });
    });
    req.on('error', () => resolve({ active: false, isMsk: false, database: 'NONE', databaseConfigured: false, databaseHealthy: false }));
    req.setTimeout(1500, () => {
      req.destroy();
      resolve({ active: false, isMsk: false, database: 'NONE', databaseConfigured: false, databaseHealthy: false });
    });
  });
}

function canBindPort(port, host) {
  return new Promise((resolve) => {
    const tester = net.createServer()
      .once('error', () => resolve(false))
      .once('listening', () => {
        tester.close(() => resolve(true));
      });
    if (host) {
      tester.listen(port, host);
    } else {
      tester.listen(port);
    }
  });
}

async function isPortAvailable(port) {
  const anyInterfaceFree = await canBindPort(port, null);
  if (!anyInterfaceFree) return false;
  return await canBindPort(port, '127.0.0.1');
}

async function resolveServerPort(preferredPort) {
  // In packaged desktop mode, NEVER reuse an external process running on port 5000
  // (e.g., localhost dev server or an older installation's background process).
  // Always claim a free port so this EXE strictly serves its own bundled app.asar build.
  if (!app.isPackaged) {
    for (let p = preferredPort; p <= preferredPort + 10; p++) {
      const health = await checkServerHealth(p);
      if (health.active && health.isMsk && health.databaseConfigured) {
        return { port: p, reuseExisting: true };
      }
      if (await isPortAvailable(p)) {
        return { port: p, reuseExisting: false };
      }
    }
  } else {
    for (let p = preferredPort; p <= preferredPort + 50; p++) {
      if (await isPortAvailable(p)) {
        return { port: p, reuseExisting: false };
      }
    }
  }
  return { port: preferredPort, reuseExisting: false };
}

async function waitForServer(port, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const health = await checkServerHealth(port);
    if (health.active && health.isMsk && health.databaseConfigured) {
      return true;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  return false;
}

async function startServerIfNeeded() {
  const basePort = EXPLICIT_PROCESS_PORT || (app.isPackaged ? 5150 : 5000);
  logToFile(`Checking port availability starting at ${basePort}...`);
  const resolved = await resolveServerPort(basePort);
  serverPort = resolved.port;

  if (resolved.reuseExisting) {
    logToFile(`Verified MSK backend server already active on port ${serverPort}`);
    return true;
  }

  const serverDir = path.join(__dirname, '..', 'server');
  const serverScript = fs.existsSync(path.join(serverDir, 'dist', 'server.js'))
    ? path.join(serverDir, 'dist', 'server.js')
    : path.join(serverDir, 'dist', 'index.js');
  const workingDir = app.isPackaged ? path.dirname(process.execPath) : path.join(__dirname, '..');

  logToFile(`Spawning server process on port ${serverPort}: execPath=${process.execPath}, script=${serverScript}`);

  try {
    const env = {
      ...process.env,
      PORT: String(serverPort),
      ELECTRON_RUN_AS_NODE: '1',
      RESOURCES_PATH: process.resourcesPath || '',
    };

    serverProcess = spawn(process.execPath, [serverScript], {
      cwd: workingDir,
      env,
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    });

    serverProcess.stdout.on('data', (data) => {
      const msg = sanitizeLog(data.toString().trim());
      logToFile(`[Server stdout] ${msg}`);
      console.log(`[Backend Server] ${msg}`);
    });

    serverProcess.stderr.on('data', (data) => {
      const msg = sanitizeLog(data.toString().trim());
      logToFile(`[Server stderr] ${msg}`);
      console.error(`[Backend Server Error] ${msg}`);
    });

    serverProcess.on('error', (err) => {
      logToFile(`[Server error] ${err.message}`);
      console.error('Failed to start embedded server:', err);
    });

    serverProcess.on('exit', (code, signal) => {
      logToFile(`[Server exit] code=${code}, signal=${signal}`);
      console.log(`[Backend Server] Exited with code ${code}, signal ${signal}`);
    });

    return true;
  } catch (err) {
    logToFile(`[Server spawn exception] ${err.message}`);
    console.warn('Could not launch server child process:', err.message);
    return false;
  }
}

function createMenu() {
  const template = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Reload',
          accelerator: 'CmdOrCtrl+R',
          click: () => mainWindow?.webContents.reload(),
        },
        {
          label: 'Force Reload',
          accelerator: 'CmdOrCtrl+Shift+R',
          click: () => mainWindow?.webContents.reloadIgnoringCache(),
        },
        { type: 'separator' },
        {
          label: 'Exit',
          accelerator: 'CmdOrCtrl+Q',
          click: () => app.quit(),
        },
      ],
    },
    {
      label: 'View',
      submenu: [
        {
          label: 'Zoom In',
          accelerator: 'CmdOrCtrl+Plus',
          role: 'zoomIn',
        },
        {
          label: 'Zoom Out',
          accelerator: 'CmdOrCtrl+-',
          role: 'zoomOut',
        },
        {
          label: 'Reset Zoom (100%)',
          accelerator: 'CmdOrCtrl+0',
          role: 'resetZoom',
        },
        { type: 'separator' },
        {
          label: 'Toggle Full Screen',
          accelerator: 'F11',
          role: 'togglefullscreen',
        },
        {
          label: 'Developer Tools',
          accelerator: 'F12',
          click: () => mainWindow?.webContents.toggleDevTools(),
        },
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Check for Updates...',
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents
                .executeJavaScript("window.dispatchEvent(new CustomEvent('open-updater-modal'))")
                .catch(() => {});
            }
          },
        },
        { type: 'separator' },
        {
          label: 'About MSK Logistics',
          click: () => {
            shell.openExternal('https://www.msklogisticsolution.in');
          },
        },
      ],
    },
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

function createWindow() {
  if (mainWindow) return;

  const distIcon = path.join(__dirname, '..', 'client', 'dist', 'images', 'msk-favicon.png');
  const publicIcon = path.join(__dirname, '..', 'client', 'public', 'images', 'msk-favicon.png');
  const windowIcon = fs.existsSync(distIcon) ? distIcon : publicIcon;

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: 'MSK Logistics — Enterprise Logistics Solution',
    icon: windowIcon,
    backgroundColor: '#062746',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      preload: path.join(__dirname, 'preload.cjs'),
      additionalArguments: [
        `--app-version=${app.getVersion()}`,
        `--api-base=${activeApiBaseUrl}`,
      ],
    },
    show: false,
  });

  mainWindow.once('ready-to-show', () => {
    logToFile('mainWindow ready-to-show emitted, calling show()');
    mainWindow.show();
  });

  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL) => {
    logToFile(`[did-fail-load] code=${errorCode}, desc=${errorDescription}, url=${validatedURL}`);
  });

  mainWindow.webContents.on('did-finish-load', () => {
    logToFile('mainWindow successfully loaded page');
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http:') || url.startsWith('https:')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

async function clearStaleRendererCacheIfNeeded() {
  if (!mainWindow || isDev) return;
  try {
    const indexPath = path.join(__dirname, '..', 'client', 'dist', 'index.html');
    const stat = fs.existsSync(indexPath) ? fs.statSync(indexPath) : null;
    const stamp = `${app.getVersion()}:${stat ? `${Math.round(stat.mtimeMs)}:${stat.size}` : 'unknown'}`;
    const stampFile = path.join(app.getPath('userData'), 'last-build-stamp.txt');
    const prevStamp = fs.existsSync(stampFile) ? fs.readFileSync(stampFile, 'utf8').trim() : '';
    if (prevStamp !== stamp) {
      logToFile(`New application build detected (${prevStamp || 'none'} -> ${stamp}). Clearing cached renderer resources...`);
      await mainWindow.webContents.session.clearCache();
      fs.writeFileSync(stampFile, stamp, 'utf8');
    }
  } catch (err) {
    logToFile(`[Cache Clear Warning] ${err.message}`);
  }
}

async function loadMainApp() {
  createWindow();
  setupUpdater(() => mainWindow, () => serverProcess, logToFile);
  await clearStaleRendererCacheIfNeeded();
  const targetUrl = getClientUrl();
  logToFile(`Loading main application: ${targetUrl}`);
  mainWindow.loadURL(targetUrl).catch((err) => {
    logToFile(`Initial loadURL failed, retrying in 1s: ${err.message}`);
    setTimeout(() => {
      mainWindow?.loadURL(targetUrl).catch((retryErr) => {
        logToFile(`Retry loadURL failed: ${retryErr.message}`);
      });
    }, 1000);
  });
}

ipcMain.handle('pdf:open-buffer', async (_event, payload) => {
  try {
    const rawBytes = payload?.bytes;
    const requestedName = String(payload?.fileName || 'Invoice.pdf');
    if (!rawBytes || !(rawBytes instanceof Uint8Array || Array.isArray(rawBytes) || Buffer.isBuffer(rawBytes))) {
      return { success: false, error: 'Invalid PDF data received.' };
    }
    const buf = Buffer.from(rawBytes);
    if (buf.length < 5 || buf.slice(0, 5).toString('ascii') !== '%PDF-') {
      return { success: false, error: 'Generated file is not a valid PDF document.' };
    }
    const pdfDir = path.join(os.tmpdir(), 'msk-erp-pdfs');
    fs.mkdirSync(pdfDir, { recursive: true });
    // Prune temporary preview PDFs older than 24h
    try {
      const cutoff = Date.now() - 24 * 60 * 60 * 1000;
      for (const name of fs.readdirSync(pdfDir)) {
        const fp = path.join(pdfDir, name);
        try {
          if (fs.statSync(fp).mtimeMs < cutoff) fs.unlinkSync(fp);
        } catch { }
      }
    } catch { }
    const baseName = requestedName.replace(/\.pdf$/i, '').replace(/[/\\?%*:|"<>]/g, '_').slice(0, 120) || 'Invoice';
    const filePath = path.join(pdfDir, `${baseName}_${Date.now()}.pdf`);
    fs.writeFileSync(filePath, buf);
    const openErr = await shell.openPath(filePath);
    if (openErr) {
      logToFile(`[PDF Open Error] ${openErr} (${filePath})`);
      return { success: false, error: openErr, filePath };
    }
    logToFile(`[PDF Open] Opened fresh PDF in external viewer: ${filePath} (${buf.length} bytes)`);
    return { success: true, filePath, size: buf.length };
  } catch (err) {
    logToFile(`[PDF Open Exception] ${err.message}`);
    return { success: false, error: err.message || 'Unable to open PDF externally.' };
  }
});

// Durable offline DRAFT invoice queue persistence in userData (never stores finalized/payments)
const getOfflineDraftsPath = () => path.join(app.getPath('userData'), 'offline-drafts.json');
ipcMain.handle('drafts:load-queue', () => {
  try {
    const p = getOfflineDraftsPath();
    if (!fs.existsSync(p)) return [];
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
    return Array.isArray(parsed) ? parsed.filter((d) => d?.payload?.status === 'DRAFT') : [];
  } catch {
    return [];
  }
});
ipcMain.handle('drafts:save-queue', (_event, drafts) => {
  try {
    const safe = Array.isArray(drafts) ? drafts.filter((d) => d?.payload?.status === 'DRAFT') : [];
    const p = getOfflineDraftsPath();
    fs.mkdirSync(path.dirname(p), { recursive: true });
    const tmp = `${p}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(safe), 'utf8');
    fs.renameSync(tmp, p);
    return { success: true };
  } catch (err) {
    logToFile(`[Drafts Save Error] ${err.message}`);
    return { success: false };
  }
});

// Application Lifecycle
ipcMain.handle('app:get-runtime-info', () => ({
  version: app.getVersion(),
  apiBaseUrl: activeApiBaseUrl,
  cloudMode: Boolean(activeCloudOrigin),
  cloudOrigin: activeCloudOrigin || null,
  serverPort,
  databaseConfigured: Boolean(process.env.DATABASE_URL || activeCloudOrigin),
}));

app.whenReady().then(async () => {
  loadEnvVariables();
  createMenu();

  // If no explicit local DATABASE_URL exists on client PC, automatically connect via central HTTPS Cloud API
  if (!activeCloudOrigin && !process.env.DATABASE_URL) {
    activeCloudOrigin = DEFAULT_CLOUD_API_ORIGIN;
    logToFile(`No local DATABASE_URL present; switching desktop app to Central HTTPS Cloud API (${activeCloudOrigin}).`);
  }

  if (activeCloudOrigin) {
    activeApiBaseUrl = '/api';
    await startStaticRendererServer(EXPLICIT_PROCESS_PORT || (app.isPackaged ? 5150 : 5000));
  } else {
    activeApiBaseUrl = '/api';
    // Pre-flight check network reachability with fast 3s timeout so slow links don't stall launch
    const reachability = await testDatabaseReachability(process.env.DATABASE_URL, 3000);
    if (!reachability.ok) {
      logToFile(`Database unreachable: ${reachability.error}`);
      console.warn('Database host is currently unreachable. Launching application in offline/recovery mode.');
    }

    logToFile('Starting embedded backend server...');
    await startServerIfNeeded();

    if (!isDev) {
      const ready = await waitForServer(serverPort, 10000);
      if (!ready) {
        logToFile('Backend server still warming up; opening window immediately for fast UX.');
      }
    }
  }

  loadMainApp();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      loadMainApp();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

let isCleaningUp = false;
app.on('will-quit', (event) => {
  if (!serverProcess || serverProcess.killed || serverProcess.exitCode !== null || isCleaningUp) {
    return;
  }

  isCleaningUp = true;
  event.preventDefault();

  const finishQuit = () => {
    serverProcess = null;
    app.quit();
  };

  const forceTimer = setTimeout(() => {
    try {
      if (serverProcess && serverProcess.exitCode === null) {
        serverProcess.kill('SIGTERM');
      }
    } catch { }
    finishQuit();
  }, 1500);

  serverProcess.once('exit', () => {
    clearTimeout(forceTimer);
    finishQuit();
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
});

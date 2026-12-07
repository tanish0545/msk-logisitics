/**
 * Coordinated Development Runner (`npm run dev`)
 * - Prevents duplicate backend instances on port 5000
 * - Detects port conflicts with clear PID diagnostics
 * - Starts backend FIRST and waits until /api/health responds before opening Vite (:3000)
 * - Passes the exact backend port via VITE_API_TARGET so Vite proxy never points to a dead port
 * - Terminates companion processes cleanly if either backend or frontend exits
 */
const net = require('net');
const http = require('http');
const path = require('path');
const { spawn, execSync } = require('child_process');
const fs = require('fs');

const rootDir = path.resolve(__dirname, '..');

function loadEnvPort() {
  try {
    const envPath = path.join(rootDir, '.env');
    if (fs.existsSync(envPath)) {
      const m = fs.readFileSync(envPath, 'utf8').match(/^\s*PORT\s*=\s*(\d+)/m);
      if (m) return parseInt(m[1], 10);
    }
  } catch {}
  return 5000;
}

function canBind(port, host) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => resolve(false));
    srv.once('listening', () => srv.close(() => resolve(true)));
    if (host) srv.listen(port, host);
    else srv.listen(port);
  });
}

async function isPortFree(port) {
  return (await canBind(port, null)) && (await canBind(port, '127.0.0.1'));
}

function checkMskHealth(port) {
  return new Promise((resolve) => {
    const req = http.get(`http://127.0.0.1:${port}/api/health`, (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => {
        try {
          const j = JSON.parse(body);
          resolve({ up: res.statusCode < 500, isMsk: j?.app === 'MSK Logistic Solution ERP', json: j });
        } catch {
          resolve({ up: res.statusCode < 500, isMsk: false });
        }
      });
    });
    req.on('error', () => resolve({ up: false, isMsk: false }));
    req.setTimeout(4500, () => {
      req.destroy();
      resolve({ up: false, isMsk: false });
    });
  });
}

function findPortOwner(port) {
  if (process.platform !== 'win32') return 'unknown';
  try {
    const out = execSync(
      `powershell.exe -NoProfile -Command "$c = Get-NetTCPConnection -LocalPort ${port} -ErrorAction SilentlyContinue | Select-Object -First 1; if ($c) { $p = Get-Process -Id $c.OwningProcess -ErrorAction SilentlyContinue; \"$($p.ProcessName) (PID $($c.OwningProcess))\" }"`,
      { encoding: 'utf8' }
    ).trim();
    return out || 'unknown process';
  } catch {
    return 'unknown process';
  }
}

async function main() {
  let backendPort = parseInt(process.env.PORT || '', 10) || loadEnvPort();
  const clientPort = 3000;

  if (!(await isPortFree(clientPort))) {
    const owner = findPortOwner(clientPort);
    console.error(`\n[DEV BLOCKED] Frontend port ${clientPort} is already in use by ${owner}.`);
    console.error(`Stop the existing Vite/frontend process before launching a duplicate dev session.\n`);
    process.exit(1);
  }

  if (!(await isPortFree(backendPort))) {
    const health = await checkMskHealth(backendPort);
    const owner = findPortOwner(backendPort);
    if (health.isMsk) {
      console.error(`\n[DEV BLOCKED] An MSK Logistics ERP backend is already running on port ${backendPort} (${owner}).`);
      console.error(`To prevent duplicate backends or EADDRINUSE crashes, stop the existing server first or set PORT=<port> explicitly.\n`);
      process.exit(1);
    }

    console.warn(`[DEV] Port ${backendPort} is occupied by unrelated process (${owner}). Searching for a free backend port...`);
    let resolved = null;
    for (let p = backendPort + 1; p <= backendPort + 20; p++) {
      if (await isPortFree(p)) {
        resolved = p;
        break;
      }
    }
    if (!resolved) {
      console.error(`[DEV BLOCKED] No free backend port found between ${backendPort} and ${backendPort + 20}.`);
      process.exit(1);
    }
    backendPort = resolved;
  }

  const apiTarget = `http://127.0.0.1:${backendPort}`;
  console.log(`[DEV] Starting single backend instance on port ${backendPort}...`);

  const tsxCli = [
    path.join(rootDir, 'server', 'node_modules', 'tsx', 'dist', 'cli.mjs'),
    path.join(rootDir, 'node_modules', 'tsx', 'dist', 'cli.mjs'),
  ].find((p) => fs.existsSync(p));

  const serverProc = tsxCli
    ? spawn(process.execPath, [tsxCli, 'watch', 'src/server.ts'], {
        cwd: path.join(rootDir, 'server'),
        shell: false,
        stdio: 'inherit',
        env: { ...process.env, PORT: String(backendPort) },
      })
    : spawn('cmd.exe', ['/d', '/s', '/c', 'npm run dev:server'], {
        cwd: rootDir,
        shell: false,
        stdio: 'inherit',
        env: { ...process.env, PORT: String(backendPort) },
      });

  let clientProc = null;
  let shuttingDown = false;

  const killTree = (p) => {
    if (!p || !p.pid || p.exitCode !== null) return;
    try {
      if (process.platform === 'win32') {
        execSync(`taskkill /PID ${p.pid} /T /F`, { stdio: 'ignore' });
      } else {
        p.kill('SIGTERM');
      }
    } catch {}
  };

  const shutdownAll = (code = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    killTree(clientProc);
    killTree(serverProc);
    setTimeout(() => process.exit(code), 300);
  };

  process.on('SIGINT', () => shutdownAll(0));
  process.on('SIGTERM', () => shutdownAll(0));

  serverProc.on('exit', (code) => {
    if (!shuttingDown) {
      console.error(`[DEV] Backend server exited unexpectedly (code=${code}). Stopping frontend to prevent HTTP 502 errors.`);
      shutdownAll(code || 1);
    }
  });

  // Wait for backend health readiness before starting Vite proxy (allows cold DB wake-up)
  let ready = false;
  let lastHealthJson = null;
  for (let i = 0; i < 90; i++) {
    if (serverProc.exitCode !== null) break;
    const h = await checkMskHealth(backendPort);
    if (h.up && h.isMsk) {
      ready = true;
      lastHealthJson = h.json || null;
      break;
    }
    if (i > 0 && i % 10 === 0) {
      console.log(`[DEV] Still waiting for backend health on ${apiTarget} (${Math.round(i * 0.5)}s)...`);
    }
    await new Promise((r) => setTimeout(r, 500));
  }

  if (!ready) {
    console.error(`[DEV] Backend did not become healthy on ${apiTarget} within 45s. Aborting Vite startup.`);
    shutdownAll(1);
    return;
  }

  console.log(
    `[DEV] Backend ready on ${apiTarget} (DB: ${lastHealthJson?.database || 'UNKNOWN'}). Starting Vite on http://localhost:${clientPort} (proxy -> ${apiTarget})...`
  );
  const viteBin = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');
  clientProc = fs.existsSync(viteBin)
    ? spawn(process.execPath, [viteBin, '--port', String(clientPort), '--strictPort'], {
        cwd: path.join(rootDir, 'client'),
        shell: false,
        stdio: 'inherit',
        env: { ...process.env, VITE_API_TARGET: apiTarget, BACKEND_PORT: String(backendPort) },
      })
    : spawn('cmd.exe', ['/d', '/s', '/c', 'npm run dev:client'], {
        cwd: rootDir,
        shell: false,
        stdio: 'inherit',
        env: { ...process.env, VITE_API_TARGET: apiTarget, BACKEND_PORT: String(backendPort) },
      });

  clientProc.on('exit', (code) => {
    if (!shuttingDown) {
      console.log(`[DEV] Vite frontend exited (code=${code}). Stopping backend server...`);
      shutdownAll(code || 0);
    }
  });
}

main().catch((err) => {
  console.error('[DEV] Runner error:', err);
  process.exit(1);
});

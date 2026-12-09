/**
 * Verifies 100% file-by-file parity between the current workspace build
 * (client/dist, server/dist, electron/, package.json) and the packaged
 * Electron resources (dist-electron/win-unpacked/resources/app.asar).
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const asar = require('@electron/asar');

const root = path.resolve(__dirname, '..');
const argOut = process.argv.find((a) => a.startsWith('--output='));
const outputRel = (argOut ? argOut.slice('--output='.length) : process.env.PARITY_OUTPUT_DIR) || 'dist-electron';
const asarPath = path.join(root, outputRel, 'win-unpacked', 'resources', 'app.asar');

if (!fs.existsSync(asarPath)) {
  console.error(`[PARITY FAIL] Packaged ASAR not found: ${asarPath}`);
  process.exit(1);
}

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

const list = asar.listPackage(asarPath);
const findAsarRel = (rel) => {
  const norm = '/' + rel.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
  const match = list.find((x) => x.replace(/\\/g, '/').toLowerCase() === norm);
  return match ? match.slice(1) : null;
};

const exactFiles = [
  'electron/main.cjs',
  'electron/preload.cjs',
  'electron/updater.cjs',
  'client/dist/index.html',
  'server/dist/server.js',
  'server/dist/app.js',
];

function collectFiles(dir, prefix) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) {
      out.push(...collectFiles(full, rel));
    } else if (entry.isFile()) {
      out.push(rel);
    }
  }
  return out;
}

const allToVerify = [
  ...exactFiles,
  ...collectFiles(path.join(root, 'client', 'dist', 'assets'), 'client/dist/assets'),
  ...collectFiles(path.join(root, 'client', 'dist', 'images'), 'client/dist/images'),
];

const mismatches = [];
for (const rel of allToVerify) {
  const localPath = path.join(root, rel);
  if (!fs.existsSync(localPath)) {
    mismatches.push(`Missing local file: ${rel}`);
    continue;
  }
  const asarRel = findAsarRel(rel);
  if (!asarRel) {
    mismatches.push(`Missing inside app.asar: ${rel}`);
    continue;
  }
  const localHash = sha256(fs.readFileSync(localPath));
  const asarHash = sha256(asar.extractFile(asarPath, asarRel));
  if (localHash !== asarHash) {
    mismatches.push(`Hash mismatch for ${rel} (local=${localHash.slice(0, 10)} vs asar=${asarHash.slice(0, 10)})`);
  }
}

// Ensure no extra orphaned JS bundles exist in app.asar client/dist/assets compared to workspace client/dist/assets
const localAssets = new Set(collectFiles(path.join(root, 'client', 'dist', 'assets'), 'client/dist/assets').map((x) => x.toLowerCase()));
const asarAssets = list
  .map((x) => x.replace(/\\/g, '/').replace(/^\/+/, ''))
  .filter((x) => x.toLowerCase().startsWith('client/dist/assets/') && /\.[a-z0-9]+$/i.test(x));
for (const a of asarAssets) {
  if (!localAssets.has(a.toLowerCase())) {
    mismatches.push(`Stale asset inside app.asar not present in local client/dist/assets: ${a}`);
  }
}

const localPkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const asarPkgRel = findAsarRel('package.json');
if (!asarPkgRel) {
  mismatches.push('Missing package.json inside app.asar');
} else {
  const asarPkg = JSON.parse(asar.extractFile(asarPath, asarPkgRel).toString('utf8'));
  if (asarPkg.version !== localPkg.version || asarPkg.name !== localPkg.name || asarPkg.main !== localPkg.main) {
    mismatches.push(`package.json metadata mismatch (local=${localPkg.version}/${localPkg.name} vs asar=${asarPkg.version}/${asarPkg.name})`);
  }
}

if (mismatches.length > 0) {
  console.error('[PARITY FAIL] Local build and packaged Electron app.asar differ:');
  for (const m of mismatches) console.error(' - ' + m);
  process.exit(1);
}

console.log(`[PARITY PASS] ${allToVerify.length + 1} files/manifests verified identical between workspace build and app.asar (v${localPkg.version}).`);

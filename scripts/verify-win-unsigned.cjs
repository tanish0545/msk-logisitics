/**
 * Dedicated Verification Script for Explicitly Unsigned Windows Releases.
 * Does NOT weaken or replace scripts/verify-win-signing.cjs (which remains strict).
 *
 * Requires ALLOW_UNSIGNED_WINDOWS_RELEASE=true to allow Authenticode status "NotSigned".
 */
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const asar = require('@electron/asar');

const allowUnsigned = process.env.ALLOW_UNSIGNED_WINDOWS_RELEASE === 'true';
if (!allowUnsigned) {
  console.error('\n[UNSIGNED VERIFY BLOCKED] ALLOW_UNSIGNED_WINDOWS_RELEASE=true is required to run verify-win-unsigned.cjs.');
  console.error('Use scripts/verify-win-signing.cjs --strict for normal signed production releases.\n');
  process.exit(1);
}

const rootDir = path.resolve(__dirname, '..');
const argOut = process.argv.find((a) => a.startsWith('--output='));
const outputRel = (argOut ? argOut.slice('--output='.length) : process.env.UNSIGNED_OUTPUT_DIR) || 'dist-electron';
const outDir = path.join(rootDir, outputRel);

const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
const expectedVersion = String(pkg.version || '').trim();
const publishCfg = Array.isArray(pkg?.build?.publish) ? pkg.build.publish[0] : pkg?.build?.publish;
const expectedOwner = publishCfg?.owner || 'tanish0545';
const expectedRepo = publishCfg?.repo || 'msk-logisitics';

const appExe = path.join(outDir, 'win-unpacked', 'MSK Logistics ERP.exe');
const setupExe = path.join(outDir, 'MSK Logistics ERP Setup.exe');
const blockmapFile = path.join(outDir, 'MSK Logistics ERP Setup.exe.blockmap');
const latestYmlFile = path.join(outDir, 'latest.yml');
const appUpdateYmlFile = path.join(outDir, 'win-unpacked', 'resources', 'app-update.yml');
const asarFile = path.join(outDir, 'win-unpacked', 'resources', 'app.asar');

const errors = [];
const checks = {};

function fail(msg) {
  errors.push(msg);
  console.error(`[UNSIGNED VERIFY FAIL] ${msg}`);
}

function pass(key, detail) {
  checks[key] = detail;
  console.log(`[UNSIGNED VERIFY PASS] ${key}: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`);
}

function inspectAuthenticode(filePath) {
  const psScript = `
    $ErrorActionPreference = 'Stop';
    Import-Module Microsoft.PowerShell.Security -ErrorAction Stop;
    $p = '${filePath.replace(/'/g, "''")}';
    $sig = Get-AuthenticodeSignature -FilePath $p;
    $vi = (Get-Item -LiteralPath $p).VersionInfo;
    [pscustomobject]@{
      path = $p;
      status = [string]$sig.Status;
      statusMessage = [string]$sig.StatusMessage;
      companyName = [string]$vi.CompanyName;
      productName = [string]$vi.ProductName;
      fileVersion = [string]$vi.FileVersion;
      legalCopyright = [string]$vi.LegalCopyright;
    } | ConvertTo-Json -Compress
  `;
  // Strip inherited PSModulePath so Windows PowerShell 5.1 does not try loading PowerShell 7 (pwsh) modules on GitHub runners.
  const cleanEnv = { ...process.env };
  delete cleanEnv.PSModulePath;
  const raw = execFileSync('powershell.exe', ['-NoProfile', '-Command', psScript], {
    encoding: 'utf8',
    env: cleanEnv,
  });
  return JSON.parse(raw.trim());
}

function computeSha512Base64(filePath) {
  const hash = crypto.createHash('sha512');
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.alloc(1024 * 1024);
    let bytesRead = 0;
    while ((bytesRead = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
      hash.update(bytesRead === buf.length ? buf : buf.subarray(0, bytesRead));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('base64');
}

function parseSimpleYamlValue(content, key) {
  const re = new RegExp(`^\\s*${key}\\s*:\\s*(.+?)\\s*$`, 'm');
  const m = content.match(re);
  if (!m) return null;
  return m[1].replace(/^['"]|['"]$/g, '').trim();
}

// 1. Verify required binaries & metadata files exist and are non-empty
if (!fs.existsSync(appExe) || fs.statSync(appExe).size === 0) {
  fail(`Packaged application EXE missing or empty: ${appExe}`);
} else {
  pass('appExeExists', `${appExe} (${fs.statSync(appExe).size} bytes)`);
}

let actualSetupSize = 0;
let actualSetupSha512 = '';
if (!fs.existsSync(setupExe) || fs.statSync(setupExe).size === 0) {
  fail(`Setup EXE missing or empty: ${setupExe}`);
} else {
  actualSetupSize = fs.statSync(setupExe).size;
  actualSetupSha512 = computeSha512Base64(setupExe);
  pass('setupExeExists', `${setupExe} (${actualSetupSize} bytes)`);
}

if (!fs.existsSync(blockmapFile) || fs.statSync(blockmapFile).size === 0) {
  fail(`Installer blockmap missing or empty: ${blockmapFile}`);
} else {
  pass('blockmapExists', `${blockmapFile} (${fs.statSync(blockmapFile).size} bytes)`);
}

// 2. Verify packaged resources/app-update.yml explicitly contains verifyUpdateCodeSignature: false
if (!fs.existsSync(appUpdateYmlFile)) {
  fail(`Packaged app-update.yml missing: ${appUpdateYmlFile}`);
} else {
  const appUpdate = fs.readFileSync(appUpdateYmlFile, 'utf8');
  const verifyVal = parseSimpleYamlValue(appUpdate, 'verifyUpdateCodeSignature');
  const ownerVal = parseSimpleYamlValue(appUpdate, 'owner');
  const repoVal = parseSimpleYamlValue(appUpdate, 'repo');
  const providerVal = parseSimpleYamlValue(appUpdate, 'provider');
  const hasPublisherName = /^\s*publisherName\s*:/m.test(appUpdate);

  if (verifyVal !== 'false') {
    fail(`resources/app-update.yml must explicitly contain "verifyUpdateCodeSignature: false" (got: ${JSON.stringify(verifyVal)})`);
  } else if (hasPublisherName) {
    fail('resources/app-update.yml unexpectedly contains publisherName in unsigned release mode.');
  } else if (ownerVal !== expectedOwner || repoVal !== expectedRepo || providerVal !== 'github') {
    fail(`resources/app-update.yml publish metadata mismatch (provider=${providerVal}, owner=${ownerVal}, repo=${repoVal})`);
  } else {
    pass('appUpdateYml', { provider: providerVal, owner: ownerVal, repo: repoVal, verifyUpdateCodeSignature: false, hasPublisherName: false });
  }
}

// 3. Verify latest.yml matches version, SHA-512, and file size
if (!fs.existsSync(latestYmlFile)) {
  fail(`latest.yml missing: ${latestYmlFile}`);
} else {
  const latestYml = fs.readFileSync(latestYmlFile, 'utf8');
  const ymlVersion = parseSimpleYamlValue(latestYml, 'version');
  const ymlPath = parseSimpleYamlValue(latestYml, 'path');
  const ymlSha512 = parseSimpleYamlValue(latestYml, 'sha512');
  const ymlSizeMatch = latestYml.match(/^\s*size\s*:\s*(\d+)\s*$/m);
  const ymlSize = ymlSizeMatch ? Number(ymlSizeMatch[1]) : null;
  const ymlFileUrl = parseSimpleYamlValue(latestYml, '-\\s*url');

  if (ymlVersion !== expectedVersion) {
    fail(`latest.yml version mismatch: expected ${expectedVersion}, got ${JSON.stringify(ymlVersion)}`);
  }
  if (!ymlSha512 || (actualSetupSha512 && ymlSha512 !== actualSetupSha512)) {
    fail(`latest.yml sha512 mismatch: expected ${actualSetupSha512}, got ${JSON.stringify(ymlSha512)}`);
  }
  if (!ymlSize || (actualSetupSize && ymlSize !== actualSetupSize)) {
    fail(`latest.yml size mismatch: expected ${actualSetupSize}, got ${JSON.stringify(ymlSize)}`);
  }
  if (!ymlPath || !/\.exe$/i.test(ymlPath)) {
    fail(`latest.yml path missing or invalid: ${JSON.stringify(ymlPath)}`);
  }
  if (ymlVersion === expectedVersion && ymlSha512 === actualSetupSha512 && ymlSize === actualSetupSize) {
    pass('latestYml', { version: ymlVersion, path: ymlPath, url: ymlFileUrl, size: ymlSize, sha512: ymlSha512 });
  }
}

// 4. Inspect Authenticode status — allow NotSigned ONLY in this explicit unsigned mode
const allowedStatuses = new Set(['NotSigned', 'Valid']);
const signatureResults = [];
for (const [label, targetPath] of [
  ['appExe', appExe],
  ['setupExe', setupExe],
]) {
  if (!fs.existsSync(targetPath)) continue;
  const sig = inspectAuthenticode(targetPath);
  signatureResults.push(sig);
  if (!allowedStatuses.has(sig.status)) {
    fail(`${label} has disallowed Authenticode status "${sig.status}" (${sig.statusMessage})`);
  }
  if (label === 'appExe' && sig.fileVersion !== expectedVersion) {
    fail(`appExe FileVersion mismatch: expected ${expectedVersion}, got ${JSON.stringify(sig.fileVersion)}`);
  }
  if (allowedStatuses.has(sig.status) && (label !== 'appExe' || sig.fileVersion === expectedVersion)) {
    pass(`${label}Authenticode`, {
      status: sig.status,
      fileVersion: sig.fileVersion,
      productName: sig.productName,
      companyName: sig.companyName,
    });
  }
}

// 5. Ensure no sensitive files leaked into app.asar
if (!fs.existsSync(asarFile)) {
  fail(`app.asar missing: ${asarFile}`);
} else {
  const entries = asar.listPackage(asarFile);
  const sensitive = entries.filter((f) => /(^|[\\/])\.env($|\.)|dev\.db|([\\/])backups([\\/])|([\\/])\.git([\\/])/i.test(f));
  if (sensitive.length > 0) {
    fail(`Sensitive files found inside app.asar: ${JSON.stringify(sensitive)}`);
  } else {
    pass('asarHygiene', { totalFiles: entries.length, sensitiveFiles: [] });
  }
}

const summary = {
  mode: 'EXPLICIT_UNSIGNED_WINDOWS_RELEASE',
  allowUnsigned: true,
  outputDir: outDir,
  expectedVersion,
  passed: errors.length === 0,
  errorCount: errors.length,
  errors,
  checks,
  signatureResults,
};

console.log('\n' + JSON.stringify(summary, null, 2));

if (errors.length > 0) {
  console.error(`\n[UNSIGNED VERIFY FAILED] ${errors.length} verification check(s) failed.`);
  process.exit(1);
}
console.log('\n[UNSIGNED VERIFY OK] All unsigned Windows release checks passed cleanly.');

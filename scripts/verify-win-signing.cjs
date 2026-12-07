const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const strictMode = process.argv.includes('--strict') || process.env.REQUIRE_SIGNING === '1';

const rootDir = path.resolve(__dirname, '..');
const targets = [
  path.join(rootDir, 'dist-electron', 'win-unpacked', 'MSK Logistics ERP.exe'),
  path.join(rootDir, 'dist-electron', 'MSK Logistics ERP Setup.exe'),
];

function findSignTool() {
  const candidates = [
    'C:\\Program Files (x86)\\Windows Kits\\10\\bin\\10.0.26100.0\\x64\\signtool.exe',
    'C:\\Program Files (x86)\\Windows Kits\\10\\bin\\10.0.22621.0\\x64\\signtool.exe',
    'C:\\Program Files (x86)\\Windows Kits\\10\\bin\\10.0.19041.0\\x64\\signtool.exe',
    'C:\\Program Files (x86)\\Windows Kits\\10\\App Certification Kit\\signtool.exe',
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

function inspectAuthenticode(filePath) {
  const psScript = `
    $p = '${filePath.replace(/'/g, "''")}';
    $sig = Get-AuthenticodeSignature -FilePath $p;
    $vi = (Get-Item -LiteralPath $p).VersionInfo;
    [pscustomobject]@{
      path = $p;
      status = [string]$sig.Status;
      statusMessage = [string]$sig.StatusMessage;
      subject = if ($sig.SignerCertificate) { $sig.SignerCertificate.Subject } else { '' };
      issuer = if ($sig.SignerCertificate) { $sig.SignerCertificate.Issuer } else { '' };
      notAfter = if ($sig.SignerCertificate) { $sig.SignerCertificate.NotAfter.ToString('o') } else { '' };
      hashAlgorithm = if ($sig.SignerCertificate) { [string]$sig.SignerCertificate.SignatureAlgorithm.FriendlyName } else { '' };
      timestampSigner = if ($sig.TimeStamperCertificate) { $sig.TimeStamperCertificate.Subject } else { '' };
      companyName = $vi.CompanyName;
      productName = $vi.ProductName;
      fileVersion = $vi.FileVersion;
      legalCopyright = $vi.LegalCopyright;
    } | ConvertTo-Json -Compress
  `;
  const raw = execFileSync('powershell.exe', ['-NoProfile', '-Command', psScript], { encoding: 'utf8' });
  return JSON.parse(raw.trim());
}

function verifyWithSignTool(signToolPath, filePath) {
  if (!signToolPath) {
    return { ok: false, output: 'signtool.exe not installed on system' };
  }
  try {
    const out = execFileSync(signToolPath, ['verify', '/pa', '/v', filePath], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { ok: true, output: out.trim() };
  } catch (err) {
    const combined = `${err.stdout || ''}\n${err.stderr || ''}\n${err.message || ''}`.trim();
    return { ok: false, output: combined };
  }
}

const signToolPath = findSignTool();
let allValid = true;
const results = [];

for (const filePath of targets) {
  if (!fs.existsSync(filePath)) {
    console.error(`[SIGN VERIFY] Missing target binary: ${filePath}`);
    allValid = false;
    continue;
  }

  const meta = inspectAuthenticode(filePath);
  const st = verifyWithSignTool(signToolPath, filePath);
  const isSha256 = /sha256/i.test(meta.hashAlgorithm) || /sha256/i.test(st.output);
  const hasTimestamp = Boolean(meta.timestampSigner) || /Timestamp/i.test(st.output);
  const signedOk = meta.status === 'Valid' && st.ok && isSha256 && hasTimestamp;

  if (!signedOk) {
    allValid = false;
  }

  results.push({
    ...meta,
    signToolOk: st.ok,
    signToolOutput: st.output.split(/\r?\n/).slice(0, 12).join(' | '),
    isSha256,
    hasTimestamp,
    signedOk,
  });
}

console.log(JSON.stringify({ signToolPath, strictMode, allValid, results }, null, 2));

if (strictMode && !allValid) {
  console.error('\n[SIGN VERIFY FAILED] Production release failed Authenticode SHA-256 + RFC 3161 timestamp verification.');
  process.exit(1);
}

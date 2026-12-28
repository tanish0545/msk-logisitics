/**
 * Production Release Pre-flight Guard (Authenticode Code Signing)
 * Fails immediately when production builds run without legitimate Windows Code Signing credentials.
 * Unsigned releases are allowed ONLY when ALLOW_UNSIGNED_WINDOWS_RELEASE=true is explicitly set.
 */
const allowUnsigned = process.env.ALLOW_UNSIGNED_WINDOWS_RELEASE === 'true';

const hasPfxEnv = Boolean(process.env.WIN_CSC_LINK || process.env.CSC_LINK);
const hasCertThumbprint = Boolean(process.env.WIN_CERT_THUMBPRINT || process.env.CSC_NAME);
const hasAzureSigning = Boolean(process.env.AZURE_KEY_VAULT_URI && process.env.AZURE_CERT_NAME);

if (!hasPfxEnv && !hasCertThumbprint && !hasAzureSigning) {
  if (allowUnsigned) {
    console.warn('\n[RELEASE GUARD] Explicit unsigned Windows release mode enabled (ALLOW_UNSIGNED_WINDOWS_RELEASE=true).');
    console.warn('[RELEASE GUARD] Proceeding WITHOUT Authenticode code-signing credentials.');
    console.warn('[RELEASE GUARD] Users may see Windows SmartScreen / Unknown Publisher warnings on installation.\n');
    process.exit(0);
  }
  console.error('\n[RELEASE BLOCKED] Legitimate Windows Authenticode code-signing credentials are missing.');
  console.error('Production Windows releases MUST NOT ship unsigned by default.');
  console.error('Configure one of the following via secure CI secrets or local Hardware/PFX token:');
  console.error('  1) WIN_CSC_LINK + WIN_CSC_KEY_PASSWORD (PKCS#12 / PFX Code Signing Certificate)');
  console.error('  2) WIN_CERT_THUMBPRINT / CSC_NAME (Hardware EV USB Token in Windows Cert Store)');
  console.error('  3) AZURE_KEY_VAULT_URI + AZURE_CERT_NAME + Azure OIDC / Service Principal');
  console.error('To intentionally run the unsigned release pipeline, explicitly set ALLOW_UNSIGNED_WINDOWS_RELEASE=true.\n');
  process.exit(1);
}

if (hasPfxEnv && !(process.env.WIN_CSC_KEY_PASSWORD || process.env.CSC_KEY_PASSWORD)) {
  console.error('\n[RELEASE BLOCKED] WIN_CSC_LINK / CSC_LINK is set without WIN_CSC_KEY_PASSWORD / CSC_KEY_PASSWORD.\n');
  process.exit(1);
}

console.log('[RELEASE GUARD] Authenticode signing configuration detected cleanly.');

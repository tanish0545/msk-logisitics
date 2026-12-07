/**
 * Production Release Pre-flight Guard (Authenticode Code Signing)
 * Fails immediately when production builds run without legitimate Windows Code Signing credentials.
 */
const hasPfxEnv = Boolean(process.env.WIN_CSC_LINK || process.env.CSC_LINK);
const hasCertThumbprint = Boolean(process.env.WIN_CERT_THUMBPRINT || process.env.CSC_NAME);
const hasAzureSigning = Boolean(process.env.AZURE_KEY_VAULT_URI && process.env.AZURE_CERT_NAME);

if (!hasPfxEnv && !hasCertThumbprint && !hasAzureSigning) {
  console.error('\n[RELEASE BLOCKED] Legitimate Windows Authenticode code-signing credentials are missing.');
  console.error('Production Windows releases MUST NOT ship unsigned.');
  console.error('Configure one of the following via secure CI secrets or local Hardware/PFX token:');
  console.error('  1) WIN_CSC_LINK + WIN_CSC_KEY_PASSWORD (PKCS#12 / PFX Code Signing Certificate)');
  console.error('  2) WIN_CERT_THUMBPRINT / CSC_NAME (Hardware EV USB Token in Windows Cert Store)');
  console.error('  3) AZURE_KEY_VAULT_URI + AZURE_CERT_NAME + Azure OIDC / Service Principal\n');
  process.exit(1);
}

if (hasPfxEnv && !(process.env.WIN_CSC_KEY_PASSWORD || process.env.CSC_KEY_PASSWORD)) {
  console.error('\n[RELEASE BLOCKED] WIN_CSC_LINK / CSC_LINK is set without WIN_CSC_KEY_PASSWORD / CSC_KEY_PASSWORD.\n');
  process.exit(1);
}

console.log('[RELEASE GUARD] Authenticode signing configuration detected cleanly.');

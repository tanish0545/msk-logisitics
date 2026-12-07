# MSK Logistics ERP — Signed Production Release & Desktop Update Process

This project distributes its Windows desktop application (`MSK Logistics ERP Setup.exe`) and automatic updates over **GitHub Releases (HTTPS)** using `electron-builder` and `electron-updater`.

- **Configured Provider:** `github`
- **Owner / Repository:** `manasmhatre-2005/msk-logisitics`
- **Official HTTPS Release URL:** `https://github.com/manasmhatre-2005/msk-logisitics/releases`
- **Artifacts:** `MSK-Logistics-ERP-Setup.exe`, `MSK-Logistics-ERP-Setup.exe.blockmap`, `latest.yml`

---

## Why Previous Client Warnings Occurred (And How This Process Solves Them)

1. **Google Drive ("Unable to scan the file for viruses"):**
   - Google Drive's automated virus scanner rejects files larger than ~100 MB. Because Electron + Chromium + Prisma desktop installers exceed ~100 MB even with normal NSIS compression, Google Drive always skips scanning and shows this warning.
   - **Solution:** Distribute installers strictly via **GitHub Releases (HTTPS)** or an official HTTPS web download endpoint rather than Google Drive. Run Microsoft Defender (`MpCmdRun.exe`) before every release.

2. **Windows Defender SmartScreen ("Windows protected your PC"):**
   - The earlier build was **unsigned (`NotSigned`)** and showed blank/`GitHub, Inc.` publisher metadata instead of `MSK LOGISTIC SOLUTION`.
   - **Solution:** Embed `"author": { "name": "MSK LOGISTIC SOLUTION" }` & copyright metadata, and **sign both `MSK Logistics ERP.exe` and `MSK Logistics ERP Setup.exe` with a legitimate Windows Authenticode SHA-256 Code Signing Certificate + RFC 3161 Timestamp** (`http://timestamp.digicert.com`).
   - *Important realistic expectation:* Even after valid OV Code Signing, Microsoft SmartScreen reputation builds gradually over initial downloads; EV / Azure Trusted Signing typically establishes trust much faster. Never instruct users to disable Defender or SmartScreen.

---

## Code Signing Requirements (Required Before Production Release)

Obtain one of the following **before publishing to end users**:
1. **Standard/OV or EV Windows Code Signing Certificate** issued to `MSK LOGISTIC SOLUTION` from a trusted CA (DigiCert, Sectigo, GlobalSign, SSL.com, or Azure Trusted Signing), exported securely as PKCS#12 (`.pfx`) or on an EV USB Hardware Token.
2. Provide credentials strictly via CI/release environment variables (never commit to Git or `.env`):
   - `WIN_CSC_LINK` (file path or base64 `.pfx`) and `WIN_CSC_KEY_PASSWORD`
   - OR `AZURE_KEY_VAULT_URI` + `AZURE_CERT_NAME` (for Azure Trusted Signing)
   - AND `GH_TOKEN` (GitHub token with `repo` release upload permission)

---

## Step-by-Step Repeatable Release Workflow

1. **Align Version Numbers**
   Update `"version"` identically in `package.json`, `client/package.json`, and `server/package.json` (e.g., `1.0.2`).

2. **Build & Verify Application**
   ```powershell
   npm run build
   ```

3. **Build, Sign & Strictly Verify Windows Installer**
   With signing environment variables (`WIN_CSC_LINK` & `WIN_CSC_KEY_PASSWORD`) loaded in your secure terminal or GitHub Actions secret vault:
   ```powershell
   npm run release:prod
   ```
   This runs:
   - `node scripts/require-signing-env.cjs` (fails immediately if signing secrets are missing)
   - `npm run build`
   - `electron-builder --win --publish never` (`compression: normal`, SHA-256 + RFC 3161 timestamp)
   - `node scripts/verify-win-signing.cjs --strict` (verifies BOTH `win-unpacked\MSK Logistics ERP.exe` and `MSK Logistics ERP Setup.exe` via `signtool verify /pa /v` and `Get-AuthenticodeSignature`; exits non-zero if unsigned or invalid)

4. **Antivirus Scan**
   ```powershell
   & "C:\Program Files\Windows Defender\MpCmdRun.exe" -Scan -ScanType 3 -File "c:\MSK-Software\msk-logisitics\dist-electron\MSK Logistics ERP Setup.exe"
   ```

5. **Publish Signed Release**
   Push the version tag (`git tag vX.Y.Z`) to trigger `.github/workflows/release.yml`, OR run with explicit user approval:
   ```powershell
   npx electron-builder --win --publish always
   ```

6. **Client Upgrade**
   Clients open **MSK Logistics ERP** -> **Company Settings -> Check for Updates** (or **Profile Menu -> Check for Updates**, or **Help -> Check for Updates...**) -> click **Download Update** -> **Restart & Apply Update**. Database data (`Neon PostgreSQL`), Company Settings, and `%APPDATA%\MSK Logistics ERP` remain untouched.

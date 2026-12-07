# LOCALHOST vs INSTALLED WINDOWS EXE PARITY AUDIT — MSK LOGISTICS ERP

**Audit Date:** 2026-12-06  
**Project Directory:** `c:\MSK-Software\msk-logisitics`  
**Synchronized Application Version:** `1.0.2`  
**Verified Build Identifier:** `1.0.2+0f27bd54`  
**Verified Client Bundle Entry:** `index-BerEPMle.js` (`client/dist/index.html` SHA-256 prefix `0f27bd54`)

---

## 1. Root Cause of the Mismatch

Phase 1 investigation uncovered **four distinct structural & environmental causes** behind the installed Windows app appearing outdated compared to `localhost`:

1. **Stale Pre-Existing All-Users Installation (`C:\Program Files\MSK Logistics ERP`) & Public Desktop Shortcut (`PASS` — Diagnosed):**
   - Inspection of `C:\Users\Public\Desktop\MSK Logistics ERP.lnk` and `C:\ProgramData\Microsoft\Windows\Start Menu\Programs\MSK Logistics ERP.lnk` showed both shortcuts still pointed to `C:\Program Files\MSK Logistics ERP\MSK Logistics ERP.exe` installed on **12/4/2026 at 11:44:52 AM**.
   - Direct `@electron/asar` extraction of `C:\Program Files\MSK Logistics ERP\resources\app.asar` (`85,387,511` bytes) proved it contained older bundles (`index-aksuWcUM.js`, `index-CJgNTFDY.css`, `SettingsPage-BucRYqDL.js`, `Dashboard-DX5sWlY3.js`, `HtBillPrintView-CkHn8L9v.js`), `author: undefined`, and an older `electron/main.cjs` (`setupUpdater: false`), while `client/src` had newer commits from 12/4–12/6.
   - Because recent rebuilds only wrote `dist-electron\MSK Logistics ERP Setup.exe` inside the workspace and the non-elevated shell (`IS_ADMIN=False`) cannot overwrite `C:\Program Files` without UAC, the Public Desktop shortcut continued launching the 12/4 installation.

2. **Electron Packaged Port-Reuse & Windows Dual-Stack IPv6/IPv4 Port Collision (`electron/main.cjs` — Fixed):**
   - Previously, `resolveServerPort()` reused *any* process answering `/api/health` on ports `5000..5010` (`reuseExisting: true`). Whenever a localhost server or older MSK background process held port `5000`, the packaged EXE skipped launching its own bundled `server/dist/server.js` and loaded `http://localhost:5000` instead.
   - Furthermore, Express `app.listen(port)` binds dual-stack (`::`), whereas `isPortAvailable(port)` tested only `'127.0.0.1'`. On Windows, binding `127.0.0.1` succeeds even when another Node process listens on `:::port`, causing Chromium loading `http://localhost:port` (`::1`) to hit the other localhost process.

3. **HTML Caching & Missing Runtime Build Identifier (`server/src/app.ts`, `electron/main.cjs`, `SettingsPage.tsx` — Fixed):**
   - `express.static(clientDist)` and the SPA fallback served `index.html` without `Cache-Control: no-store, no-cache, must-revalidate`, and `electron/main.cjs` never cleared Chromium HTTP cache in `%APPDATA%\MSK Logistics ERP\Cache` across builds sharing the same version string (`1.0.1`).
   - Both the 12/4 build and 12/6 rebuild shared `version: 1.0.1`, making it impossible to distinguish builds from the UI or API.

4. **Non-Cleaned Build Outputs & Synced Public Assets (`package.json`, `scripts/` — Fixed):**
   - `tsc` and `vite` accumulated stale build artifacts without cleaning `server/dist` and `client/dist` first, `server/public/images` lagged `client/public/images` (`msk-favicon.png` missing in `server/public/images`), and packaging did not enforce byte-for-byte `app.asar` parity against `client/dist` and `server/dist`.

---

## 2. Exact Files Changed

- [package.json](file:///c:/MSK-Software/msk-logisitics/package.json) — Synchronized version `1.0.2`; added `clean:dist`, asset sync in `build`, `parity:verify`, and parity enforcement in `electron:pack`, `electron:dist`, and `release:prod`.
- [client/package.json](file:///c:/MSK-Software/msk-logisitics/client/package.json) & [server/package.json](file:///c:/MSK-Software/msk-logisitics/server/package.json) — Synchronized version `1.0.2`.
- [electron/main.cjs](file:///c:/MSK-Software/msk-logisitics/electron/main.cjs) — Fixed `isPortAvailable` with dual-stack (`null` + `'127.0.0.1'`) bind checks; disabled `reuseExisting` in `app.isPackaged` so packaged EXE always runs its own bundled server/frontend; added `clearStaleRendererCacheIfNeeded()` on build stamp change; removed `file://` localhost fallback confusion.
- [server/src/app.ts](file:///c:/MSK-Software/msk-logisitics/server/src/app.ts) — Added `getClientBuildMetadata()` exposing `version`, `buildId` (`1.0.2+<sha8>`), `buildHash`, `clientBundleEntry`, and `builtAt` on `/api/health` and `/api/system/version`; added `Cache-Control: no-store, no-cache, must-revalidate` for `index.html`.
- [client/src/pages/SettingsPage.tsx](file:///c:/MSK-Software/msk-logisitics/client/src/pages/SettingsPage.tsx) — Displayed dynamic `Build {buildId}` fetched from `/api/system/version` and updated default version baseline to `1.0.2`.
- [scripts/sync-public-assets.cjs](file:///c:/MSK-Software/msk-logisitics/scripts/sync-public-assets.cjs) — Syncs `client/public/images` cleanly into `server/public/images` on every `npm run build`.
- [scripts/verify-exe-parity.cjs](file:///c:/MSK-Software/msk-logisitics/scripts/verify-exe-parity.cjs) — Verifies byte-for-byte SHA-256 identity across `electron/`, `client/dist/`, `server/dist/`, images, and manifest inside `dist-electron\win-unpacked\resources\app.asar`.

---

## 3. Build & Packaging Commands Used

```powershell
# Clean build (server/dist + client/dist wipe, Prisma generate, TS compile, Vite bundle, asset sync),
# Windows NSIS packaging, and byte-for-byte app.asar parity check:
$env:CSC_IDENTITY_AUTO_DISCOVERY = 'false'
npm run electron:dist

# Executed underlying pipeline:
# 1) npm run clean:dist
# 2) npm run build:server        (prisma generate + tsc -p server)
# 3) npm run build:client        (tsc -b && vite build -> client/dist)
# 4) node scripts/sync-public-assets.cjs
# 5) electron-builder --win      (win-unpacked + MSK Logistics ERP Setup.exe)
# 6) node scripts/verify-exe-parity.cjs
```

- **Frontend Build Location:** [client/dist](file:///c:/MSK-Software/msk-logisitics/client/dist/index.html) (`index.html`, `assets/index-BerEPMle.js`, `assets/index-SMhjagi5.css`)
- **Packaged Unpacked App Location:** [MSK Logistics ERP.exe](file:///c:/MSK-Software/msk-logisitics/dist-electron/win-unpacked/MSK%20Logistics%20ERP.exe) (`250,011,648` bytes)
- **Windows Installer Output Location:** [MSK Logistics ERP Setup.exe](file:///c:/MSK-Software/msk-logisitics/dist-electron/MSK%20Logistics%20ERP%20Setup.exe) (`217,121,551` bytes)
- **Installed Per-User App Location:** `C:\Users\tanis\AppData\Local\Programs\MSK Logistics ERP\MSK Logistics ERP.exe` (`250,011,648` bytes, `FileVersion: 1.0.2`)
- **Application Version / Build Identifier:** `v1.0.2` / `Build 1.0.2+0f27bd54` / `index-BerEPMle.js`

---

## 4. Verification Matrix (`PASS` / `FAIL` / `NOT TESTED` / `BLOCKED`)

| Check Area | Localhost (`127.0.0.1:5096`) | Installed Windows EXE (`v1.0.2`, `:5097`) | Status | Observed Evidence |
|---|---|---|---|---|
| **ASAR Byte-for-Byte Build Parity** | `client/dist` + `server/dist` | `win-unpacked\resources\app.asar` | **PASS** | `node scripts/verify-exe-parity.cjs` verified `85` files/manifests SHA-256 identical (`v1.0.2`). |
| **Port Isolation (No Localhost Hijack)** | Running on `:5096` | Auto-allocated `:5097` | **PASS** | Launching installed EXE with `PORT=5096` detected dual-stack conflict and booted bundled server on `:5097` (`task-16783`). |
| **Version & Build ID Parity** | `1.0.2+0f27bd54` / `index-BerEPMle.js` | `1.0.2+0f27bd54` / `index-BerEPMle.js` | **PASS** | `/api/system/version` and Settings UI match across localhost & EXE (`localhost_settings.png`, `installed_exe_settings.png`). |
| **Sidebar Appearance, Logos & Navigation** | 12 nav items, 0 broken images, `Inter` font | 12 nav items, 0 broken images, `Inter` font | **PASS** | Exact nav array equality & pixel parity (`localhost_dashboard.png` vs `installed_exe_dashboard.png`). |
| **Dashboard & UI Branding** | MSK crimson logo, ISO badge, hero & KPIs | MSK crimson logo, ISO badge, hero & KPIs | **PASS** | Visual inspection confirmed identical sidebar, header, hero, KPI cards, and TEU panel. |
| **Invoice Preview, Logos, QR & Creation Wizard** | `MSK/CLR/2026-27/0002` + 6-category Wizard | `MSK/CLR/2026-27/0002` + 6-category Wizard | **PASS** | Canonical header, captionless scannable QR, 0 broken images (`localhost_invoice_preview.png`, `installed_exe_invoice_preview.png`, `localhost_wizard.png`, `installed_exe_wizard.png`). |
| **All 7 Invoice Types PDF Download** | Tested via shared API/storage | All 7 types generated HTTP `200` `%PDF-` | **PASS** | `CLEARANCE_BILL` (`961,321` B), `TAX_INVOICE` (`939,262` B), `HT_BILL` (`951,762` B), `EMPTY_CONTAINER` (`943,142` B), `PROFORMA` (`944,174` B), `FORWARDING` (`942,187` B), `STANDARD` (`944,008` B). |
| **Authentication, RBAC & Live Neon DB** | `CONNECTED`, `33` invoices | `CONNECTED`, `33` invoices, `401` guard, `3` RBAC users | **PASS** | Admin login, unauthenticated `401` enforcement, `/api/auth/users` (`3` roles/users), live invoice count (`33`) verified without DB reset or mock data. |
| **Microsoft Defender Malware Scan** | N/A | `MSK Logistics ERP Setup.exe` | **PASS** | `MpCmdRun.exe -Scan -ScanType 3` returned `found no threats`, `DEFENDER_SETUP_EXIT=0` (`task-16796`). |
| **Per-User Shortcut Refresh** | N/A | Start Menu `.lnk` -> `v1.0.2` | **PASS** | `C:\Users\tanis\AppData\Roaming\Microsoft\Windows\Start Menu\Programs\MSK Logistics ERP.lnk` targets `AppData\Local\Programs\MSK Logistics ERP\MSK Logistics ERP.exe` (`1.0.2`). |
| **Overwrite All-Users `C:\Program Files` & `Public\Desktop`** | N/A | `1.0.1` (`12/4/2026`) still on `C:\Program Files` | **BLOCKED (Requires Admin UAC)** | Non-elevated shell (`IS_ADMIN=False`) cannot modify `C:\Program Files\MSK Logistics ERP` or `C:\Users\Public\Desktop\MSK Logistics ERP.lnk`. User should uninstall old 1.0.1 from Apps & Features or run `MSK Logistics ERP Setup.exe` (choosing All Users + clicking UAC Yes) to overwrite Public Desktop. |
| **Authenticode Code Signing** | N/A | `Status: NotSigned` | **BLOCKED (No Signing Cert)** | Zero code-signing certificates or CI secrets configured on this machine; `npm run release:prod` enforces strict signing block until CA cert is configured. |

---

## 5. Side-by-Side Screenshots

Saved in `C:\Users\tanis\.gemini\antigravity\brain\c72c07c8-f5c9-4914-ba35-f186c78c346f\scratch\parity_out\pngs\`:
- Dashboard & Sidebar: `localhost_dashboard.png` vs `installed_exe_dashboard.png`
- Settings & Build ID (`v1.0.2 / Build 1.0.2+0f27bd54`): `localhost_settings.png` vs `installed_exe_settings.png`
- Invoice Preview: `localhost_invoice_preview.png` vs `installed_exe_invoice_preview.png`
- Create Invoice Wizard: `localhost_wizard.png` vs `installed_exe_wizard.png`

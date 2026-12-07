# KNOWN ISSUES & OPERATIONAL LIMITATIONS — MSK LOGISTICS ERP (v1.0.2)

This document records verified environmental constraints, unconfigured external integrations, and scope boundaries observed on `2026-12-07` (`buildId: 1.0.2+4bb4d5d0`).

---

## 1. Windows Code Signing & SmartScreen Warning (`BLOCKED` — Certificate Required)
- **Status:** `MSK Logistics ERP.exe` and `MSK Logistics ERP Setup.exe` are currently **unsigned** (`SignTool Error: No signature found`), because no commercial Authenticode `.pfx` / HSM / EV/OV code signing certificate (`CSC_LINK` / `CSC_KEY_PASSWORD`) is present in the workspace.
- **Impact:** Windows Defender SmartScreen may display *"Windows protected your PC — unrecognized app"* on download/first launch until an organization Code Signing Certificate is configured in `CSC_LINK` / `CSC_KEY_PASSWORD` and `npm run electron:dist` is re-run.
- **Malware Check:** Scanned locally with Windows Defender (`MpCmdRun.exe -Scan -ScanType 3`) on the final build (`217,124,896` B) — **0 threats found**.

---

## 2. Google Drive Large-File Scan Banner
- **Status:** `MSK Logistics ERP Setup.exe` is `217,124,896` bytes (~`207.07 MB`, compressing Chromium/Electron + Node + server runtime + assets).
- **Impact:** Hosting files larger than Google Drive's automated virus-scan threshold causes Google Drive downloads to display *"Unable to scan the file for viruses."*
- **Recommended Delivery Channel:** Distribute releases via GitHub Releases HTTPS (`https://github.com/manasmhatre-2005/msk-logisitics/releases`) paired with `latest.yml` SHA-512 verification (used automatically by the in-app updater).

---

## 3. Legacy `v1.0.1` Installation in `C:\Program Files\MSK Logistics ERP`
- **Status:** On the local development machine, an older `v1.0.1` copy exists under `C:\Program Files\MSK Logistics ERP\` (`Admin`-owned), alongside the current verified per-user `v1.0.2` installation under `%LocalAppData%\Programs\MSK Logistics ERP\`.
- **Impact:** Non-elevated installs cannot overwrite `C:\Program Files\MSK Logistics ERP\`. Uninstall legacy `v1.0.1` via **Windows Settings -> Apps** using an Administrator account before launching desktop shortcuts.

---

## 4. External Email, WhatsApp & Live GST APIs Running in Sandbox / Unconfigured Mode (`NOT TESTED`)
- **Email (`server/src/services/emailService.ts`):** Without `RESEND_API_KEY`, `SMTP_HOST`, or `SENDGRID_API_KEY` set in `.env`, email dispatch operates in simulated sandbox mode (`isMock: true`).
- **GST & WhatsApp (`CompanySettings`):** `isGstMock: true` and `isWhatsappMock: true` remain enabled in the database until production credentials are configured.

---

## 5. Desktop Auto-Updater Remote Release Asset Download
- **Status:** `electron-updater` checks GitHub Releases HTTPS cleanly (`You are on the latest version` at `v1.0.2`), and local code/build parity is verified. Downloading and applying a **future remote** `v1.0.3` upgrade end-to-end depends on publishing signed/hashed `latest.yml` + `MSK-Logistics-ERP-Setup.exe` assets to `https://github.com/manasmhatre-2005/msk-logisitics/releases`.

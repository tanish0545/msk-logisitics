# KNOWN ISSUES & OPERATIONAL LIMITATIONS — MSK LOGISTICS ERP (v1.0.2)

This document records verified environmental constraints, identity notes, unconfigured external integrations, and scope boundaries as of `2026-12-07` (`buildId: 1.0.2+0cef4d69`).

---

## 1. Windows Code Signing & SmartScreen Warning (`BLOCKED` — Certificate Required)
- **Status:** `MSK Logistics ERP.exe` and `MSK Logistics ERP Setup.exe` are currently **unsigned** (`SignTool Error: No signature found`, `status: NotSigned`), because no commercial Authenticode `.pfx` / HSM / EV/OV code signing certificate (`CSC_LINK` / `CSC_KEY_PASSWORD`) is configured.
- **Impact:** Windows Defender SmartScreen may display *"Windows protected your PC — unrecognized app"* on download/first launch on clean client PCs until a commercial Code Signing Certificate is configured in `CSC_LINK` / `CSC_KEY_PASSWORD` and `npm run electron:dist` is rebuilt.
- **Malware Check:** Scanned locally with Windows Defender (`MpCmdRun.exe -Scan -ScanType 3`) on the final build (`183,975,977` B) — **0 threats found**.

---

## 2. Public Download Channel, Large-File Warning & Clean Physical PC Check (`NOT TESTED`)
- **Installer Size:** `MSK Logistics ERP Setup.exe` is `183,975,977` bytes (~`175.45 MB`).
- **Google Drive Notice:** Hosting files over Google Drive's automated scan limit causes Google Drive to display *"Unable to scan the file for viruses."*
- **GitHub Releases Status:** `https://api.github.com/repos/manasmhatre-2005/msk-logisitics/releases` currently returns `0` published releases (`assets: []`). Until `MSK-Logistics-ERP-Setup.exe`, `MSK-Logistics-ERP-Setup.exe.blockmap`, and `latest.yml` are published as GitHub Release `v1.0.2`, direct release downloads and remote auto-updates cannot pull from GitHub publicly.
- **Physical 2nd Clean PC:** Only local clean-profile EXE testing (`--user-data-dir`) was performed; testing on a separate physical Windows machine remains `NOT TESTED`.

---

## 3. Company Legal Name Variation Between Public Website & Billing Masters
- **Observed Discrepancy:** Public website (`https://www.msklogisticsolution.in/`) and `C:\MSK-Logistics\src\data\company.ts` display `MSK Logistics Pvt. Ltd.` in body text while the website graphic logo shows `MSK Logistic Solution`.
- **ERP Decision:** `MSK LOGISTIC SOLUTION` is retained across `CompanySettings`, invoice headers, PDFs, GSTIN `27AXWPK4562G1ZX` (4th PAN char `P`), and ICICI Bank `574005000006` (`MSK LOGISTIC SOLUTION`) to match registered GST/bank records and approved invoices. Official contact phone (`+91 81086 72929`), email (`info@msklogisticsolution.com`), website (`www.msklogisticsolution.in`), and CBD Belapur address are synchronized across all modules.

---

## 4. Legacy `C:\Program Files\MSK Logistics ERP` Folder on Dev Machine
- **Status:** An older `v1.0.1` directory still exists at `C:\Program Files\MSK Logistics ERP` on this machine alongside the verified per-user `v1.0.2` install at `%LocalAppData%\Programs\MSK Logistics ERP`.
- **Impact:** Non-elevated installs cannot remove/overwrite `C:\Program Files\MSK Logistics ERP`. Uninstall any legacy per-machine copy via **Windows Settings -> Apps** with Administrator rights if needed.

---

## 5. External Email, WhatsApp & Live GST APIs Running in Sandbox Mode (`NOT TESTED`)
- **Email (`emailService.ts`):** Without `RESEND_API_KEY`, `SMTP_HOST`, or `SENDGRID_API_KEY` set in `.env`, email dispatch operates in simulated sandbox mode (`isMock: true`).
- **WhatsApp & GST (`CompanySettings`):** `isWhatsappMock: true` and `isGstMock: true` remain enabled in Neon DB until live Meta Cloud API and GSP credentials are configured.

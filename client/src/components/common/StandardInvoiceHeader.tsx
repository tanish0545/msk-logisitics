import React from 'react';
import {
  MSK_COMPANY_NAME,
  MSK_REGISTERED_OFFICE_ADDRESS,
  MSK_PHONE,
  MSK_EMAIL,
  MSK_WEBSITE,
  MSK_GSTIN,
  MSK_PAN,
  MSK_TAN,
  normalizeCompanyWebsite,
} from '../../constants/company';

interface StandardInvoiceHeaderProps {
  settings?: any;
  documentTitle: string;
  copyType?: string | null;
  qrDataUrl?: string;
}

/**
 * Resolve company/ISO image paths reliably in web, localhost, and Electron desktop runtime.
 * Prefers transparent MSK logo when settings point to legacy white-box msk-logo.png.
 */
function resolveLogoSrc(rawUrl?: string | null, fallback = '/images/msk-logistics-logo-transparent.png'): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed || trimmed === '/images/msk-logo.png' || trimmed === 'msk-logo.png') {
    return fallback;
  }
  return trimmed;
}

/**
 * Shared Master 3-Column Corporate Invoice Header across all MSK Bill Types.
 * Layout:
 * - Left: Transparent MSK red/black logo + ISO 9001:2015 certification badge below
 * - Centre: MSK LOGISTIC SOLUTION, registered address, GSTIN/PAN/TAN, Phone/Email/Website
 * - Right: Centered high-resolution scannable QR code ONLY (zero surrounding caption text)
 * - Full-width corporate Navy (#0F294A) document title strip below
 */
export const StandardInvoiceHeader: React.FC<StandardInvoiceHeaderProps> = ({
  settings,
  documentTitle,
  copyType,
  qrDataUrl,
}) => {
  const companyName = settings?.companyName || MSK_COMPANY_NAME;
  const address = settings?.address || MSK_REGISTERED_OFFICE_ADDRESS;
  const gstin = settings?.gstin || MSK_GSTIN;
  const pan = settings?.pan || MSK_PAN;
  const tan = settings?.tan || MSK_TAN;
  const phone = settings?.phone || MSK_PHONE;
  const email = settings?.email || MSK_EMAIL;
  const website = normalizeCompanyWebsite(settings?.website);

  return (
    <div className="w-full bg-transparent">
      {/* Subtle top corporate red accent rule */}
      <div className="h-[3px] w-full bg-[#DC2626]" />

      {/* 3-Column Header Box: Enlarged Left Logos (27%), Centre Company Block (53%), Enlarged QR (20%) */}
      <div className="border-b-2 border-[#0F294A] grid grid-cols-[27%_52%_21%] items-stretch bg-transparent">
        {/* LEFT COLUMN: Enlarged Original MSK Logo + ISO 9001:2015 Logo */}
        <div className="border-r-2 border-[#0F294A] px-2 py-2 flex flex-col items-center justify-center gap-1.5 bg-[#EEF3F8]/45">
          <img
            src={resolveLogoSrc(settings?.logoUrl)}
            alt="MSK Logistic Solution"
            className="h-[66px] w-full max-w-[186px] object-contain object-center block"
            onError={(e) => {
              const img = e.currentTarget as HTMLImageElement;
              if (!img.dataset.fallbackApplied) {
                img.dataset.fallbackApplied = '1';
                img.src = '/images/msk-logo.png';
              }
            }}
          />
          <div className="w-full flex items-center justify-center gap-2 pt-1.5 border-t border-slate-300/80">
            <img
              src={resolveLogoSrc(settings?.isoLogoUrl, '/images/iso-logo.png')}
              alt="ISO 9001:2015 Certified"
              className="h-9 w-9 object-contain shrink-0 block"
              onError={(e) => {
                const img = e.currentTarget as HTMLImageElement;
                if (img.src !== `${window.location.origin}/images/iso-logo.png`) {
                  img.src = '/images/iso-logo.png';
                }
              }}
            />
            <span className="text-[8px] font-extrabold text-[#0F294A] leading-tight uppercase text-left tracking-tight">
              ISO 9001:2015
              <br />
              CERTIFIED
            </span>
          </div>
        </div>

        {/* CENTRE COLUMN: Company Title, Address, Registration & Contacts */}
        <div className="px-3 py-2.5 text-center flex flex-col justify-center space-y-1">
          <h1 className="text-[21px] leading-tight font-black tracking-tight text-[#DC2626] uppercase font-sans">
            {companyName}
          </h1>
          <p className="text-[8.8px] text-slate-800 font-medium leading-snug max-w-[430px] mx-auto">
            {address}
          </p>
          <p className="text-[9.2px] font-bold text-[#0F294A] tracking-tight pt-0.5">
            GSTIN: <span className="font-mono text-slate-950">{gstin}</span> &nbsp;|&nbsp; PAN:{' '}
            <span className="font-mono text-slate-950">{pan}</span> &nbsp;|&nbsp; TAN:{' '}
            <span className="font-mono text-slate-950">{tan}</span>
          </p>
          <p className="text-[8.5px] text-slate-700 font-medium">
            Phone: <span className="font-semibold text-slate-900">{phone}</span> &nbsp;|&nbsp; Email:{' '}
            <span className="font-semibold text-slate-900">{email}</span> &nbsp;|&nbsp; Web:{' '}
            <span className="font-semibold text-[#0F294A]">{website}</span>
          </p>
        </div>

        {/* RIGHT COLUMN: Centered Scannable QR Verification Box (QR Only — No Surrounding Text) */}
        <div className="border-l-2 border-[#0F294A] p-1.5 flex items-center justify-center bg-[#EEF3F8]/45">
          <div className="p-1.5 bg-white border border-slate-400 rounded-xs shadow-2xs flex items-center justify-center aspect-square">
            {qrDataUrl ? (
              <img src={qrDataUrl} alt="Invoice Verification QR Code" className="w-[104px] h-[104px] object-contain block" />
            ) : (
              <div className="w-[92px] h-[92px] bg-slate-50 flex items-center justify-center text-[9px] text-slate-400 font-semibold">
                QR
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Full-Width Deep Navy Title Strip */}
      <div className="relative bg-[#0F294A] text-white text-center py-1.5 px-4 font-extrabold text-[11px] tracking-widest uppercase border-b-2 border-[#0F294A] flex items-center justify-center">
        <span>{documentTitle}</span>
        {copyType && String(copyType).trim() ? (
          <span className="sm:absolute sm:right-3 ml-2 text-[9px] font-bold tracking-wider text-slate-200">
            ({String(copyType).trim().toUpperCase()})
          </span>
        ) : null}
      </div>
    </div>
  );
};

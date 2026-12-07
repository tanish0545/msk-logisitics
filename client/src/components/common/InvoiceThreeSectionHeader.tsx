import React from 'react';
import { ShieldCheck } from 'lucide-react';

interface InvoiceThreeSectionHeaderProps {
  companySettings?: any;
  qrDataUrl?: string;
  invoiceNumber?: string;
  scanLabel?: string;
}

export const InvoiceThreeSectionHeader: React.FC<InvoiceThreeSectionHeaderProps> = ({
  companySettings,
  qrDataUrl,
  invoiceNumber,
  scanLabel = 'SCAN TO VERIFY',
}) => {
  const companyName = companySettings?.companyName || 'MSK LOGISTIC SOLUTION';
  const address =
    companySettings?.address ||
    'OFFICE NO-A-428, 4th FLOOR, BALAJI BHAWAN, PLOT NO-42A, SECTOR 11, CBD BELAPUR, NAVI MUMBAI 400 614.';
  const gstin = companySettings?.gstin || '27AXWPK4562G1ZX';
  const pan = companySettings?.pan || 'AXWPK4562G';
  const tan = companySettings?.tan || 'PNEA12948F';
  const phone = companySettings?.phone || '+91 8104592823';
  const email = companySettings?.email || 'accounts@msklogisticsolution.com';
  const website = companySettings?.website || 'www.msklogisticsolution.com';

  const mskLogoUrl = companySettings?.logoUrl || '/images/msk-logo.png';
  const isoLogoUrl = companySettings?.isoLogoUrl || '/images/iso-logo.png';

  return (
    <div className="border border-slate-900 grid grid-cols-12 items-center p-2.5 gap-2 bg-white">
      {/* LEFT CORNER: Both MSK Logo & ISO 9001:2015 Logo together */}
      <div className="col-span-3 flex items-center justify-center gap-2 border-r border-slate-200 pr-2">
        <div className="flex flex-col items-center justify-center">
          <img
            src={mskLogoUrl}
            alt="MSK Logistic Solution"
            className="h-10 w-auto max-w-[90px] object-contain"
            onError={(e) => {
              (e.target as HTMLElement).style.display = 'none';
            }}
          />
        </div>
        <div className="h-10 w-[1px] bg-slate-300" />
        <div className="flex flex-col items-center justify-center text-center">
          <img
            src={isoLogoUrl}
            alt="ISO 9001:2015 Certified"
            className="h-9 w-auto object-contain"
            onError={(e) => {
              (e.target as HTMLElement).style.display = 'none';
            }}
          />
          <span className="text-[6.5px] font-bold text-slate-700 tracking-tight leading-none mt-0.5">
            ISO 9001:2015
          </span>
        </div>
      </div>

      {/* CENTER SECTION: Company Details */}
      <div className="col-span-7 text-center space-y-0.5 px-1">
        <h1 className="text-lg font-black tracking-tight text-slate-950 uppercase">
          {companyName}
        </h1>
        <p className="text-[9.5px] text-slate-700 leading-snug font-medium">
          {address}
        </p>
        <p className="text-[9px] font-bold text-slate-900">
          GSTIN: <span className="font-mono">{gstin}</span> &nbsp;|&nbsp; PAN: <span className="font-mono">{pan}</span> &nbsp;|&nbsp; TAN: <span className="font-mono">{tan}</span>
        </p>
        <p className="text-[8.5px] text-slate-600">
          Phone: <span className="text-slate-800 font-semibold">{phone}</span> &nbsp;|&nbsp; Email: <span className="text-slate-800">{email}</span> &nbsp;|&nbsp; Web: <span className="text-red-600 font-semibold">{website}</span>
        </p>
      </div>

      {/* RIGHT CORNER: Verification QR Code */}
      <div className="col-span-2 flex flex-col items-center justify-center border border-slate-200 rounded p-1 bg-slate-50/70 border-l border-slate-200 pl-2">
        <span className="text-[7px] font-black text-slate-800 mb-0.5 uppercase tracking-tight text-center">
          {scanLabel}
        </span>
        {qrDataUrl ? (
          <img src={qrDataUrl} alt="QR Verification" className="w-13 h-13 object-contain" />
        ) : (
          <div className="w-13 h-13 bg-slate-100 flex items-center justify-center text-[8px] text-slate-400">
            QR Code
          </div>
        )}
        <span className="text-[6.5px] text-slate-500 font-mono mt-0.5 flex items-center gap-0.5">
          <ShieldCheck className="w-2.5 h-2.5 text-emerald-600 inline" />
          MSK ERP
        </span>
      </div>
    </div>
  );
};

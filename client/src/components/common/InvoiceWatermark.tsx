import React from 'react';

interface InvoiceWatermarkProps {
  opacity?: number; // Default 0.25 (25% opacity: clear professional corporate watermark with high legibility)
  maxWidth?: string; // Default 360px (square emblem)
  className?: string;
}

/**
 * Shared official MSK Logistic Solution Standalone Emblem Invoice Watermark Component
 * Renders the standalone MSK symbol/favicon emblem prominently in the exact horizontal
 * and vertical center of every invoice page, strictly behind all text, tables, and totals.
 */
export const InvoiceWatermark: React.FC<InvoiceWatermarkProps> = ({
  opacity = 0.14,
  maxWidth = '320px',
  className = '',
}) => {
  return (
    <div
      className={`absolute inset-0 flex items-center justify-center pointer-events-none select-none overflow-hidden z-0 ${className}`}
      aria-hidden="true"
      style={{
        zIndex: 0,
        pointerEvents: 'none',
        printColorAdjust: 'exact',
        WebkitPrintColorAdjust: 'exact',
      }}
    >
      <img
        src="/images/msk-invoice-watermark.png"
        alt=""
        className="w-[46%] max-w-[320px] object-contain block select-none pointer-events-none"
        style={{
          opacity,
          maxWidth,
          aspectRatio: '1 / 1',
          pointerEvents: 'none',
          userSelect: 'none',
          printColorAdjust: 'exact',
          WebkitPrintColorAdjust: 'exact',
        }}
        onError={(e) => {
          const target = e.target as HTMLImageElement;
          if (target && !target.src.includes('msk-favicon.png')) {
            target.src = '/images/msk-favicon.png';
          }
        }}
      />
    </div>
  );
};

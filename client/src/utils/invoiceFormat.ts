import { Invoice } from '../types/index';

export type CanonicalFormatKey =
  | 'TAX_INVOICE'
  | 'EMPTY_CONTAINER'
  | 'CREDIT_NOTE'
  | 'HT_BILL'
  | 'PERFORMO'
  | 'FORWARDING'
  | 'CLEARANCE_BILL';

export interface CanonicalInvoiceFormatInfo {
  key: CanonicalFormatKey;
  label: string;
  emailLabel: string;
  isHtSubtype: boolean;
}

const PROFORMO_TOKENS = new Set(['PROFORMA', 'PROFORMO', 'PERFORMO']);

export function extractInvoiceSubtype(inv?: Partial<Invoice> | null): string | null {
  if (!inv) return null;
  const rawSubtype = (inv as any).subtype;
  if (rawSubtype && String(rawSubtype).trim()) {
    return String(rawSubtype).trim().toUpperCase();
  }
  const notes = String(inv.notes || '');
  const match = notes.match(/\[SUBTYPE:([A-Za-z_]+)\]/i);
  if (match && match[1]) {
    return match[1].trim().toUpperCase();
  }
  return null;
}

export function isProformoBillRecord(inv?: Partial<Invoice> | null): boolean {
  if (!inv) return false;
  const bt = String(inv.billType || '').trim().toUpperCase();
  if (PROFORMO_TOKENS.has(bt)) return true;
  const sub = extractInvoiceSubtype(inv);
  return Boolean(sub && PROFORMO_TOKENS.has(sub));
}

/**
 * Authoritative invoice format mapper based strictly on stored `billType` & `subtype`/`[SUBTYPE:...]`
 * metadata — never reconstructs or overrides format from invoiceNumber prefixes.
 */
export function resolveInvoiceFormat(inv?: Partial<Invoice> | null): CanonicalInvoiceFormatInfo {
  const bt = String(inv?.billType || 'TAX_INVOICE').trim().toUpperCase();

  if (bt === 'EMPTY_CONTAINER') {
    return {
      key: 'EMPTY_CONTAINER',
      label: 'EMPTY CONTAINER BILL',
      emailLabel: 'Empty Container Bill',
      isHtSubtype: false,
    };
  }
  if (bt === 'CREDIT_NOTE') {
    return {
      key: 'CREDIT_NOTE',
      label: 'CREDIT NOTE',
      emailLabel: 'Credit Note',
      isHtSubtype: false,
    };
  }
  if (bt === 'FORWARDING') {
    return {
      key: 'FORWARDING',
      label: 'FORWARDING BILL',
      emailLabel: 'Forwarding Bill',
      isHtSubtype: false,
    };
  }
  if (bt === 'CLEARANCE_BILL') {
    return {
      key: 'CLEARANCE_BILL',
      label: 'CLEARANCE BILL',
      emailLabel: 'Clearance Bill',
      isHtSubtype: false,
    };
  }
  if (isProformoBillRecord(inv)) {
    return {
      key: 'PERFORMO',
      label: 'PERFORMO BILL',
      emailLabel: 'Performo Bill (H&T)',
      isHtSubtype: true,
    };
  }
  if (bt === 'HT_BILL') {
    return {
      key: 'HT_BILL',
      label: 'H&T BILL',
      emailLabel: 'H&T Bill',
      isHtSubtype: false,
    };
  }

  return {
    key: 'TAX_INVOICE',
    label: 'TAX INVOICE',
    emailLabel: 'Tax Invoice',
    isHtSubtype: false,
  };
}

/**
 * Centralized MSK Logistics Company & Registered Office Configuration
 * 
 * Standardized across all 4 invoice types, email templates, PDF generators,
 * dashboard, verification pages, and print views.
 */

export const MSK_COMPANY_NAME = 'MSK LOGISTIC SOLUTION';

export const MSK_REGISTERED_OFFICE_ADDRESS =
  'Office No-A-428, 4th Floor, Balaji Bhawan, Plot No-42A, Sector 11, CBD Belapur, Navi Mumbai 400 614, Maharashtra, India';

export const MSK_GOOGLE_MAPS_URL =
  'https://www.google.com/maps/search/?api=1&query=18.9894,73.0416';

export const MSK_BRANCH_OFFICE_ADDRESS =
  'JNPT Township Colony, Sector - 3, Building No. B/48, Office No. 3, Navi Mumbai 400702, Maharashtra, India';

export const MSK_PHONE = '+91 81086 72929';
export const MSK_EMAIL = 'info@msklogisticsolution.com';
export const MSK_WEBSITE = 'www.msklogisticsolution.in';
export const MSK_GSTIN = '27AXWPK4562G1ZX';
export const MSK_PAN = 'AXWPK4562G';
export const MSK_TAN = 'PNES72845D';

export function normalizeCompanyWebsite(raw?: string | null): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed || /msklogisticsolution\.com$/i.test(trimmed)) {
    return MSK_WEBSITE;
  }
  return trimmed;
}

export const MSK_BANK_DETAILS = {
  bankName: 'ICICI Bank',
  accountName: 'MSK LOGISTIC SOLUTION',
  accountNo: '574005000006',
  ifsc: 'ICIC0005740',
  branch: 'Dronagiri Node (Nhava Sheva)',
};

export const STANDARD_INVOICE_TERMS_LIST = [
  '1. Payment must be made within the agreed credit period of 30 days from the invoice date. In case of delay, interest at 18% per annum will be applicable as per Section 16 of the MSMED Act, 2006, subject to applicable MSME provisions.',
  '2. GST will be charged as applicable under prevailing GST laws.',
  '3. Any discrepancy in the invoice must be reported within 5 days of receipt.',
  '4. Please note that this document does not guarantee the delivery of the container or cargo. Delivery is contingent upon completion of customs and other statutory formalities.',
] as const;

export const STANDARD_INVOICE_TERMS_TEXT = STANDARD_INVOICE_TERMS_LIST.join('\n\n');

const LEGACY_BOILERPLATE_PATTERN =
  /within 14 credit days|within 15 days of invoice date|freight forwarders association conditions|unless notified in writing within 7 days|attention within 7 days|all disputes.*mumbai jurisdiction|eir verification and physical condition/i;

export function resolveStandardInvoiceTermsLines(rawTerms?: string | null): string[] {
  const cleaned = String(rawTerms || '').trim();
  if (!cleaned || LEGACY_BOILERPLATE_PATTERN.test(cleaned)) {
    return [...STANDARD_INVOICE_TERMS_LIST];
  }
  const lines = cleaned
    .split(/\r?\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return lines.length > 0 ? lines : [...STANDARD_INVOICE_TERMS_LIST];
}

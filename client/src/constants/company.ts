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

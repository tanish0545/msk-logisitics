/**
 * Centralized MSK Logistics Company & Registered Office Configuration
 *
 * Standardized across all 4 invoice types, email templates, PDF generators,
 * dashboard, verification pages, and print views.
 */
export declare const MSK_COMPANY_NAME = "MSK LOGISTIC SOLUTION";
export declare const MSK_REGISTERED_OFFICE_ADDRESS = "Office No-A-428, 4th Floor, Balaji Bhawan, Plot No-42A, Sector 11, CBD Belapur, Navi Mumbai 400 614, Maharashtra, India";
export declare const MSK_GOOGLE_MAPS_URL = "https://www.google.com/maps/search/?api=1&query=18.9894,73.0416";
export declare const MSK_BRANCH_OFFICE_ADDRESS = "JNPT Township Colony, Sector - 3, Building No. B/48, Office No. 3, Navi Mumbai 400702, Maharashtra, India";
export declare const MSK_PHONE = "+91 81086 72929";
export declare const MSK_EMAIL = "info@msklogisticsolution.com";
export declare const MSK_WEBSITE = "www.msklogisticsolution.in";
export declare const MSK_GSTIN = "27AXWPK4562G1ZX";
export declare const MSK_PAN = "AXWPK4562G";
export declare const MSK_TAN = "PNES72845D";
export declare function normalizeCompanyWebsite(raw?: string | null): string;
export declare const MSK_BANK_DETAILS: {
    bankName: string;
    accountName: string;
    accountNo: string;
    ifsc: string;
    branch: string;
};
export declare const STANDARD_INVOICE_TERMS_LIST: readonly ["1. Payment must be made within the agreed credit period of 30 days from the invoice date. In case of delay, interest at 18% per annum will be applicable as per Section 16 of the MSMED Act, 2006, subject to applicable MSME provisions.", "2. GST will be charged as applicable under prevailing GST laws.", "3. Any discrepancy in the invoice must be reported within 5 days of receipt.", "4. Please note that this document does not guarantee the delivery of the container or cargo. Delivery is contingent upon completion of customs and other statutory formalities."];
export declare const STANDARD_INVOICE_TERMS_TEXT: string;
export declare function resolveStandardInvoiceTermsLines(rawTerms?: string | null): string[];

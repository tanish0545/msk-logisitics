export interface ContainerDateCalculation {
    emptyGroundRentDays: number;
    daysAfterCarting: number;
    loadedGroundDays: number;
    explanation: {
        emptyRentFormula: string;
        cartingDaysFormula: string;
        loadedRentFormula: string;
    };
}
export interface TaxCalculationResult {
    currency: string;
    subtotal: number;
    discountAmount: number;
    taxableAmount: number;
    isInterState: boolean;
    cgstRate: number;
    cgstAmount: number;
    sgstRate: number;
    sgstAmount: number;
    igstRate: number;
    igstAmount: number;
    totalGst: number;
    roundOff: number;
    grandTotal: number;
    amountInWords: string;
}
export interface TaxCalculationOptions {
    customCgstRate?: number;
    customSgstRate?: number;
    customIgstRate?: number;
    customTotalGstRate?: number;
    forceInterState?: boolean;
}
export interface ClearanceTaxCalculationResult extends TaxCalculationResult {
    nonGstTotal: number;
    advanceReceived: number;
    netPayable: number;
    reverseChargeTax: number;
    lineResults: Array<{
        currency: string;
        rate: number;
        quantity: number;
        amountCur: number;
        exchangeRate: number;
        amountInr: number;
        taxType: 'T' | 'P' | 'E' | 'R' | 'N';
        nonGstValue: number;
        taxableValue: number;
        cgstRate: number;
        cgstAmount: number;
        sgstRate: number;
        sgstAmount: number;
        igstRate: number;
        igstAmount: number;
        totalInr: number;
    }>;
}
export declare class CalculationService {
    /**
     * Calculate difference in full calendar days between two dates, INCLUSIVE of both start and end date (+1 day).
     * Validates date presence and order. Returns 0 if either date is missing or invalid, or if end < start.
     */
    static getInclusiveDaysDifference(start?: Date | string | null, end?: Date | string | null): number;
    /**
     * Calculate difference in full calendar days between two dates
     */
    static getDaysDifference(start?: Date | string | null, end?: Date | string | null): number;
    /**
     * Calculate Container Operational Days based on configured client business rules:
     * 1. Empty Ground Rent Days = Stuffing Date - Empty Container In Date + 1 (inclusive)
     * 2. Carting Days = Stuffing Date - Carting Date + 1 (inclusive)
     * 3. Loaded Container Ground Rent Days = Loaded Container Out Date - Stuffing Date + 1 (inclusive)
     */
    static calculateContainerDays(cartingDate?: Date | string | null, emptyGateInDate?: Date | string | null, stuffingDate?: Date | string | null, lddOutDate?: Date | string | null, manualEmptyDays?: number | null, manualCartingDays?: number | null, manualLoadedDays?: number | null, isOverride?: boolean): Promise<ContainerDateCalculation>;
    /**
     * Calculate Clearance Bill totals with per-line Currency, Exchange Rate, Tax Classification (T/P/E/R/N),
     * CGST/SGST/IGST, Advance Received, Round-Off, Net Payable, and Reverse Charge GST.
     */
    static calculateClearanceTaxes(items: Array<{
        description?: string;
        hsnSacCode?: string;
        currency?: string;
        rate: number;
        quantity: number;
        exchangeRate?: number;
        taxType?: string;
        discount?: number;
        cgstRate?: number;
        sgstRate?: number;
        igstRate?: number;
    }>, partyStateCode: string, advanceReceived?: number, options?: TaxCalculationOptions & {
        manualRoundOff?: number;
    }): Promise<ClearanceTaxCalculationResult>;
    /**
     * Calculate Invoice Totals and Taxes based on party state vs company state
     */
    static calculateInvoiceTaxes(items: Array<{
        quantity: number;
        rate: number;
        discount?: number;
        amount?: number;
        hsnSacCode?: string;
    }>, partyStateCode: string, invoiceLevelDiscount?: number, currency?: string, options?: TaxCalculationOptions): Promise<TaxCalculationResult>;
    /**
     * Universal currency words converter
     */
    static numberToWords(num: number, currency?: string): string;
    /**
     * Convert number to USD Currency words (e.g., US Dollars One Thousand Two Hundred Fifty and 50/100 Only)
     */
    static numberToUSDWords(num: number): string;
    /**
     * Convert number to Indian Currency words (e.g., INR One Lakh Forty-Five Thousand...)
     */
    static numberToIndianWords(num: number): string;
}

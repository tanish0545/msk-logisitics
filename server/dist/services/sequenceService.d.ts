import type { Prisma } from '@prisma/client';
export type NumberingBillTypeKey = 'TAX_INVOICE' | 'HT_BILL' | 'EMPTY_CONTAINER' | 'CREDIT_NOTE' | 'FORWARDING' | 'CLEARANCE_BILL' | 'PROFORMA';
export type PeriodFormat = 'MonYY' | 'MMMYY' | 'FY' | 'MMYY' | 'YYYY' | 'NONE';
export type SequenceResetMode = 'MONTHLY' | 'YEARLY_FY' | 'NEVER';
export interface InvoiceNumberingRule {
    billType: NumberingBillTypeKey;
    label: string;
    prefix: string;
    code: string;
    padding: number;
    separator1: string;
    codeSeqSeparator: string;
    separator2: string;
    periodFormat: PeriodFormat;
    resetPeriod: SequenceResetMode;
}
export type InvoiceNumberingConfig = Record<NumberingBillTypeKey, InvoiceNumberingRule>;
export declare const DEFAULT_INVOICE_NUMBERING_CONFIG: InvoiceNumberingConfig;
export declare class SequenceService {
    /**
     * Ensure PostgreSQL search_path matches the active DATABASE_URL schema inside raw-SQL transactions
     * (prevents PgBouncer connection pooling from falling back to `public` during `$queryRaw`/`$executeRaw`).
     */
    private static ensureTransactionSearchPath;
    static normalizeBillTypeKey(billType: string): NumberingBillTypeKey;
    /**
     * Derive clean company root (default "MSK") from configured CompanySettings.invoicePrefix
     * Strictly ignores digits/month codes so malformed legacy prefixes like "MSK/HT1094/DEC26" resolve safely to "MSK".
     */
    static getCompanyRoot(companyPrefix?: string | null): string;
    static parseNumberingConfig(rawConfig?: string | Record<string, any> | null, legacyPrefix?: string | null): InvoiceNumberingConfig;
    static sanitizeConfigForSave(rawConfig: any, legacyPrefix?: string | null): InvoiceNumberingConfig;
    static resolveRule(billType: string, settingsOrPrefix?: {
        invoicePrefix?: string | null;
        invoiceNumberingConfig?: string | Record<string, any> | null;
    } | string | null): InvoiceNumberingRule;
    /**
     * Determine Indian Financial Year (e.g. April 2026 - March 2027 => "2026-27")
     */
    static getFinancialYear(date?: Date): string;
    /**
     * Title-case 3-letter Month + 2-digit Year (e.g. "Dec26", "Jan26", "Feb26")
     */
    static getTitleMonthYearCode(date?: Date): string;
    /**
     * Uppercase 3-letter Month + 2-digit Year (e.g. "DEC26")
     */
    static getMonthYearCode(date?: Date): string;
    static formatPeriod(periodFormat: PeriodFormat, date?: Date): string;
    /**
     * Canonical reset bucket key stored in InvoiceSequence.financialYear (case-normalized so DEC26 and Dec26 share 1 counter!)
     */
    static getResetBucketKey(rule: InvoiceNumberingRule, invoiceDate?: Date): string;
    static buildParts(rule: InvoiceNumberingRule, invoiceDate?: Date): {
        prefixPart: string;
        suffixPart: string;
        seqPrefixKey: string;
        bucketKey: string;
    };
    static formatInvoiceNumber(rule: InvoiceNumberingRule, seq: number, invoiceDate?: Date): string;
    static isMonthlyHtType(_billType: string): boolean;
    static getPrefixForBillType(billType: string, companyPrefix?: string): string;
    /**
     * Check whether a supplied invoice number matches the managed auto-sequence format for this bill type
     */
    static isManagedInvoiceNumber(billType: string, invoiceNumber: string, invoiceDate?: Date, settingsOrPrefix?: {
        invoicePrefix?: string | null;
        invoiceNumberingConfig?: string | Record<string, any> | null;
    } | string | null): boolean;
    /**
     * Atomically generate a concurrency-safe, unique, never-reused invoice number
     * inside an active Prisma transaction using InvoiceDate for the period component.
     */
    static getNextInvoiceNumber(tx: Prisma.TransactionClient, billType: string, invoiceDate?: Date, settingsOrPrefix?: {
        invoicePrefix?: string | null;
        invoiceNumberingConfig?: string | Record<string, any> | null;
    } | string | null): Promise<string>;
    /**
     * Preview the next invoice sequence number without incrementing or locking
     */
    static peekNextInvoiceNumber(billType: string, invoiceDate?: Date, settingsOrPrefix?: {
        invoicePrefix?: string | null;
        invoiceNumberingConfig?: string | Record<string, any> | null;
    } | string | null): Promise<string>;
    /**
     * Synchronize sequence counter upward if a user provides a higher manual number matching this rule & period.
     */
    static synchronizeSequenceIfHigher(tx: Prisma.TransactionClient, billType: string, invoiceNumber: string, invoiceDate?: Date, settingsOrPrefix?: {
        invoicePrefix?: string | null;
        invoiceNumberingConfig?: string | Record<string, any> | null;
    } | string | null): Promise<void>;
}

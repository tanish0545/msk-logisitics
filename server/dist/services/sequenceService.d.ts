import type { Prisma } from '@prisma/client';
export declare class SequenceService {
    /**
     * Determine Indian Financial Year (e.g. April 2026 - March 2027 => "2026-27")
     */
    static getFinancialYear(date?: Date): string;
    /**
     * Determine uppercase 3-letter Month + 2-digit Year code (e.g. "NOV26")
     */
    static getMonthYearCode(date?: Date): string;
    /**
     * Monthly H&T numbering applies exclusively to HT_BILL (MSK/HT0001/NOV26).
     * Proformo and all other categories continue on their existing FY sequence format.
     */
    static isMonthlyHtType(billType: string): boolean;
    /**
     * Check whether a supplied invoice number belongs to the managed auto-sequence format
     * for the specified billType and invoice date.
     */
    static isManagedInvoiceNumber(billType: string, invoiceNumber: string, invoiceDate?: Date, companyPrefix?: string): boolean;
    /**
     * Get standard prefix for bill type
     */
    static getPrefixForBillType(billType: string, companyPrefix?: string): string;
    /**
     * Atomically generate a concurrency-safe, gapless, conflict-free sequence number
     * inside an active Prisma transaction. Guaranteed never to collide with existing invoices.
     */
    static getNextInvoiceNumber(tx: Prisma.TransactionClient, billType: string, invoiceDate?: Date, companyPrefix?: string): Promise<string>;
    /**
     * Preview the next invoice sequence number without incrementing or locking
     */
    static peekNextInvoiceNumber(billType: string, invoiceDate?: Date, companyPrefix?: string): Promise<string>;
    /**
     * If an invoice is created with a custom number matching this prefix & period/FY,
     * ensure the sequence table is at least as high as that number so subsequent
     * auto-generations will never collide with it.
     */
    static synchronizeSequenceIfHigher(tx: Prisma.TransactionClient, billType: string, invoiceNumber: string, invoiceDate?: Date, companyPrefix?: string): Promise<void>;
}

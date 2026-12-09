import type { Prisma } from '@prisma/client';
export declare class SequenceService {
    /**
     * Ensure PostgreSQL search_path matches the active DATABASE_URL schema inside raw-SQL transactions
     * (prevents PgBouncer connection pooling from falling back to `public` during `$queryRaw`/`$executeRaw`).
     */
    private static ensureTransactionSearchPath;
    /**
     * Determine Indian Financial Year (e.g. April 2026 - March 2027 => "2026-27")
     */
    static getFinancialYear(date?: Date): string;
    /**
     * Determine uppercase 3-letter Month + 2-digit Year code (e.g. "NOV26")
     */
    static getMonthYearCode(date?: Date): string;
    /**
     * All active MSK invoice categories share the unified monthly numbering convention:
     * `<COMPANY_ROOT>/<BILL_CODE><4-DIGIT_SEQ>/<MMMYY>` (e.g. `MSK/HT0001/DEC26`, `MSK/CLR0001/DEC26`, `MSK/TI0001/DEC26`).
     * Legacy FY numbers (`MSK/CLR/2026-27/0001`) remain recognized read-only in historical checks.
     */
    static isMonthlyHtType(_billType: string): boolean;
    /**
     * Check whether a supplied invoice number belongs to the managed auto-sequence format
     * (either current `<PREFIX><SEQ>/<MMMYY>` or historical `<PREFIX>/<FY>/<SEQ>`)
     */
    static isManagedInvoiceNumber(billType: string, invoiceNumber: string, invoiceDate?: Date, companyPrefix?: string): boolean;
    /**
     * Derive company root (default "MSK") from configured CompanySettings.invoicePrefix (e.g. "MSK/HT" -> "MSK")
     */
    static getCompanyRoot(companyPrefix?: string): string;
    /**
     * Get standard prefix `<ROOT>/<CODE>` for each configured bill type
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

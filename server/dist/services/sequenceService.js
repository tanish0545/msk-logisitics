import prisma from '../prisma.js';
export class SequenceService {
    /**
     * Determine Indian Financial Year (e.g. April 2026 - March 2027 => "2026-27")
     */
    static getFinancialYear(date = new Date()) {
        const d = isNaN(date.getTime()) ? new Date() : date;
        const month = d.getMonth(); // 0-11 (April is 3)
        const year = d.getFullYear();
        if (month >= 3) {
            const nextYear = String(year + 1).slice(-2);
            return `${year}-${nextYear}`;
        }
        else {
            const prevYear = year - 1;
            const currentYear = String(year).slice(-2);
            return `${prevYear}-${currentYear}`;
        }
    }
    /**
     * Determine uppercase 3-letter Month + 2-digit Year code (e.g. "NOV26")
     */
    static getMonthYearCode(date = new Date()) {
        const d = isNaN(date.getTime()) ? new Date() : date;
        const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
        const mon = months[d.getMonth()] || 'JAN';
        const yr = String(d.getFullYear()).slice(-2);
        return `${mon}${yr}`;
    }
    /**
     * Monthly H&T numbering applies exclusively to HT_BILL (MSK/HT0001/NOV26).
     * Proformo and all other categories continue on their existing FY sequence format.
     */
    static isMonthlyHtType(billType) {
        return billType === 'HT_BILL';
    }
    /**
     * Check whether a supplied invoice number belongs to the managed auto-sequence format
     * for the specified billType and invoice date.
     */
    static isManagedInvoiceNumber(billType, invoiceNumber, invoiceDate = new Date(), companyPrefix) {
        const prefix = this.getPrefixForBillType(billType, companyPrefix);
        if (this.isMonthlyHtType(billType)) {
            const period = this.getMonthYearCode(invoiceDate);
            const suffix = `/${period}`;
            if (!invoiceNumber.startsWith(prefix) || !invoiceNumber.endsWith(suffix))
                return false;
            const middle = invoiceNumber.slice(prefix.length, invoiceNumber.length - suffix.length);
            return /^\d{1,7}$/.test(middle);
        }
        const finYear = this.getFinancialYear(invoiceDate);
        return invoiceNumber.startsWith(`${prefix}/${finYear}/`);
    }
    /**
     * Get standard prefix for bill type
     */
    static getPrefixForBillType(billType, companyPrefix) {
        const cleanPrefix = (companyPrefix || 'MSK/HT').trim().replace(/\/+$/, '');
        switch (billType) {
            case 'CREDIT_NOTE':
                return 'MSK/CN';
            case 'EMPTY_CONTAINER':
                return 'MSK/EC';
            case 'HT_BILL':
            case 'PROFORMO':
            case 'PERFORMO':
                return cleanPrefix || 'MSK/HT';
            case 'FORWARDING':
                return 'MSK/FWD';
            case 'CLEARANCE_BILL':
                return 'MSK/CLR';
            case 'TAX_INVOICE':
                return 'MSK/TI';
            default:
                return cleanPrefix || 'MSK/HT';
        }
    }
    /**
     * Atomically generate a concurrency-safe, gapless, conflict-free sequence number
     * inside an active Prisma transaction. Guaranteed never to collide with existing invoices.
     */
    static async getNextInvoiceNumber(tx, billType, invoiceDate = new Date(), companyPrefix) {
        const prefix = this.getPrefixForBillType(billType, companyPrefix);
        if (this.isMonthlyHtType(billType)) {
            const period = this.getMonthYearCode(invoiceDate);
            const suffix = `/${period}`;
            const sequenceId = `${prefix.replace(/[\/\\]/g, '_')}_${period}`;
            const padLength = 4;
            const updated = await tx.$queryRaw `
        WITH max_existing AS (
          SELECT COALESCE(
            MAX(
              CAST(
                substr(
                  "invoiceNumber",
                  ${prefix.length + 1}::integer,
                  CHAR_LENGTH("invoiceNumber") - ${prefix.length + suffix.length}::integer
                ) AS INTEGER
              )
            ),
            0
          ) AS max_seq
          FROM "Invoice"
          WHERE LEFT("invoiceNumber", ${prefix.length}::integer) = ${prefix}
            AND RIGHT("invoiceNumber", ${suffix.length}::integer) = ${suffix}
            AND CHAR_LENGTH("invoiceNumber") > ${prefix.length + suffix.length}::integer
            AND substr(
              "invoiceNumber",
              ${prefix.length + 1}::integer,
              CHAR_LENGTH("invoiceNumber") - ${prefix.length + suffix.length}::integer
            ) ~ '^[0-9]{1,7}$'
        )
        INSERT INTO "InvoiceSequence" ("id", "prefix", "financialYear", "currentSeq", "updatedAt")
        SELECT ${sequenceId}, ${prefix}, ${period}, (SELECT max_seq FROM max_existing) + 1, NOW()
        ON CONFLICT ("prefix", "financialYear")
        DO UPDATE SET
          "currentSeq" = GREATEST("InvoiceSequence"."currentSeq", (SELECT max_seq FROM max_existing)) + 1,
          "updatedAt" = NOW()
        RETURNING "currentSeq";
      `;
            const nextNumber = updated && updated.length > 0 ? updated[0].currentSeq : 1;
            return `${prefix}${String(nextNumber).padStart(padLength, '0')}${suffix}`;
        }
        const finYear = this.getFinancialYear(invoiceDate);
        const sequenceId = `${prefix.replace(/[\/\\]/g, '_')}_${finYear}`;
        const padLength = billType === 'CREDIT_NOTE' ? 3 : 4;
        const fullPrefix = `${prefix}/${finYear}/`;
        // Single atomic round trip: scan max numeric suffix (1..7 digits), upsert & row-lock InvoiceSequence, increment, and return next sequence
        const updated = await tx.$queryRaw `
      WITH max_existing AS (
        SELECT COALESCE(
          MAX(CAST(substr("invoiceNumber", ${fullPrefix.length + 1}::integer) AS INTEGER)),
          0
        ) AS max_seq
        FROM "Invoice"
        WHERE LEFT("invoiceNumber", ${fullPrefix.length}::integer) = ${fullPrefix}
          AND substr("invoiceNumber", ${fullPrefix.length + 1}::integer) ~ '^[0-9]{1,7}$'
      )
      INSERT INTO "InvoiceSequence" ("id", "prefix", "financialYear", "currentSeq", "updatedAt")
      SELECT ${sequenceId}, ${prefix}, ${finYear}, (SELECT max_seq FROM max_existing) + 1, NOW()
      ON CONFLICT ("prefix", "financialYear")
      DO UPDATE SET
        "currentSeq" = GREATEST("InvoiceSequence"."currentSeq", (SELECT max_seq FROM max_existing)) + 1,
        "updatedAt" = NOW()
      RETURNING "currentSeq";
    `;
        const nextNumber = updated && updated.length > 0 ? updated[0].currentSeq : 1;
        return `${fullPrefix}${String(nextNumber).padStart(padLength, '0')}`;
    }
    /**
     * Preview the next invoice sequence number without incrementing or locking
     */
    static async peekNextInvoiceNumber(billType, invoiceDate = new Date(), companyPrefix) {
        const prefix = this.getPrefixForBillType(billType, companyPrefix);
        if (this.isMonthlyHtType(billType)) {
            const period = this.getMonthYearCode(invoiceDate);
            const suffix = `/${period}`;
            const padLength = 4;
            const existingSeq = await prisma.invoiceSequence.findUnique({
                where: {
                    prefix_financialYear: { prefix, financialYear: period },
                },
            });
            const existingInvoices = await prisma.invoice.findMany({
                where: {
                    AND: [
                        { invoiceNumber: { startsWith: prefix } },
                        { invoiceNumber: { endsWith: suffix } },
                    ],
                },
                select: { invoiceNumber: true },
            });
            let maxInDb = 0;
            for (const inv of existingInvoices) {
                if (inv.invoiceNumber.length <= prefix.length + suffix.length)
                    continue;
                const middle = inv.invoiceNumber.slice(prefix.length, inv.invoiceNumber.length - suffix.length);
                if (/^\d{1,7}$/.test(middle)) {
                    const num = parseInt(middle, 10);
                    if (!isNaN(num) && num > maxInDb) {
                        maxInDb = num;
                    }
                }
            }
            const baseSeq = existingSeq ? existingSeq.currentSeq : 0;
            let nextNumber = Math.max(baseSeq, maxInDb) + 1;
            let candidate = `${prefix}${String(nextNumber).padStart(padLength, '0')}${suffix}`;
            while (await prisma.invoice.findUnique({ where: { invoiceNumber: candidate }, select: { id: true } })) {
                nextNumber++;
                candidate = `${prefix}${String(nextNumber).padStart(padLength, '0')}${suffix}`;
            }
            return candidate;
        }
        const finYear = this.getFinancialYear(invoiceDate);
        const padLength = billType === 'CREDIT_NOTE' ? 3 : 4;
        const existingSeq = await prisma.invoiceSequence.findUnique({
            where: {
                prefix_financialYear: { prefix, financialYear: finYear },
            },
        });
        const existingInvoices = await prisma.invoice.findMany({
            where: {
                invoiceNumber: { startsWith: `${prefix}/${finYear}/` },
            },
            select: { invoiceNumber: true },
        });
        let maxInDb = 0;
        for (const inv of existingInvoices) {
            const parts = inv.invoiceNumber.split('/');
            const lastPart = parts[parts.length - 1];
            const num = parseInt(lastPart, 10);
            if (!isNaN(num) && num > maxInDb) {
                maxInDb = num;
            }
        }
        const baseSeq = existingSeq ? existingSeq.currentSeq : 0;
        let nextNumber = Math.max(baseSeq, maxInDb) + 1;
        let candidate = `${prefix}/${finYear}/${String(nextNumber).padStart(padLength, '0')}`;
        while (await prisma.invoice.findUnique({ where: { invoiceNumber: candidate }, select: { id: true } })) {
            nextNumber++;
            candidate = `${prefix}/${finYear}/${String(nextNumber).padStart(padLength, '0')}`;
        }
        return candidate;
    }
    /**
     * If an invoice is created with a custom number matching this prefix & period/FY,
     * ensure the sequence table is at least as high as that number so subsequent
     * auto-generations will never collide with it.
     */
    static async synchronizeSequenceIfHigher(tx, billType, invoiceNumber, invoiceDate = new Date(), companyPrefix) {
        const prefix = this.getPrefixForBillType(billType, companyPrefix);
        if (this.isMonthlyHtType(billType)) {
            const period = this.getMonthYearCode(invoiceDate);
            const suffix = `/${period}`;
            if (!invoiceNumber.startsWith(prefix) || !invoiceNumber.endsWith(suffix)) {
                return;
            }
            const middle = invoiceNumber.slice(prefix.length, invoiceNumber.length - suffix.length);
            if (!/^\d{1,7}$/.test(middle)) {
                return;
            }
            const num = parseInt(middle, 10);
            if (isNaN(num) || num <= 0 || num >= 10000000) {
                return;
            }
            const sequenceId = `${prefix.replace(/[\/\\]/g, '_')}_${period}`;
            await tx.$executeRaw `
        INSERT INTO "InvoiceSequence" ("id", "prefix", "financialYear", "currentSeq", "updatedAt")
        VALUES (${sequenceId}, ${prefix}, ${period}, ${num}::integer, NOW())
        ON CONFLICT ("prefix", "financialYear")
        DO UPDATE SET
          "currentSeq" = GREATEST("InvoiceSequence"."currentSeq", EXCLUDED."currentSeq"),
          "updatedAt" = NOW();
      `;
            return;
        }
        const finYear = this.getFinancialYear(invoiceDate);
        const sequenceId = `${prefix.replace(/[\/\\]/g, '_')}_${finYear}`;
        const fullPrefix = `${prefix}/${finYear}/`;
        if (!invoiceNumber.startsWith(fullPrefix)) {
            return;
        }
        const suffix = invoiceNumber.slice(fullPrefix.length);
        if (!/^\d{1,7}$/.test(suffix)) {
            return;
        }
        const num = parseInt(suffix, 10);
        if (isNaN(num) || num <= 0 || num >= 10000000) {
            return;
        }
        await tx.$executeRaw `
      INSERT INTO "InvoiceSequence" ("id", "prefix", "financialYear", "currentSeq", "updatedAt")
      VALUES (${sequenceId}, ${prefix}, ${finYear}, ${num}::integer, NOW())
      ON CONFLICT ("prefix", "financialYear")
      DO UPDATE SET
        "currentSeq" = GREATEST("InvoiceSequence"."currentSeq", EXCLUDED."currentSeq"),
        "updatedAt" = NOW();
    `;
    }
}

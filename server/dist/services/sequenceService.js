import prisma from '../prisma.js';
export class SequenceService {
    /**
     * Ensure PostgreSQL search_path matches the active DATABASE_URL schema inside raw-SQL transactions
     * (prevents PgBouncer connection pooling from falling back to `public` during `$queryRaw`/`$executeRaw`).
     */
    static async ensureTransactionSearchPath(tx) {
        try {
            const rawUrl = process.env.DATABASE_URL;
            if (!rawUrl)
                return;
            const schema = new URL(rawUrl).searchParams.get('schema')?.trim();
            if (schema && /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(schema) && schema !== 'public') {
                await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${schema}"`);
            }
        }
        catch {
            // Non-fatal fallback
        }
    }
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
     * All active MSK invoice categories share the unified monthly numbering convention:
     * `<COMPANY_ROOT>/<BILL_CODE><4-DIGIT_SEQ>/<MMMYY>` (e.g. `MSK/HT0001/DEC26`, `MSK/CLR0001/DEC26`, `MSK/TI0001/DEC26`).
     * Legacy FY numbers (`MSK/CLR/2026-27/0001`) remain recognized read-only in historical checks.
     */
    static isMonthlyHtType(_billType) {
        return true;
    }
    /**
     * Check whether a supplied invoice number belongs to the managed auto-sequence format
     * (either current `<PREFIX><SEQ>/<MMMYY>` or historical `<PREFIX>/<FY>/<SEQ>`)
     */
    static isManagedInvoiceNumber(billType, invoiceNumber, invoiceDate = new Date(), companyPrefix) {
        const prefix = this.getPrefixForBillType(billType, companyPrefix);
        const period = this.getMonthYearCode(invoiceDate);
        const suffix = `/${period}`;
        if (invoiceNumber.startsWith(prefix) && invoiceNumber.endsWith(suffix)) {
            const middle = invoiceNumber.slice(prefix.length, invoiceNumber.length - suffix.length);
            if (/^\d{1,7}$/.test(middle))
                return true;
        }
        const finYear = this.getFinancialYear(invoiceDate);
        return invoiceNumber.startsWith(`${prefix}/${finYear}/`);
    }
    /**
     * Derive company root (default "MSK") from configured CompanySettings.invoicePrefix (e.g. "MSK/HT" -> "MSK")
     */
    static getCompanyRoot(companyPrefix) {
        const raw = (companyPrefix || 'MSK/HT').trim().replace(/\/+$/, '');
        if (!raw)
            return 'MSK';
        const firstSeg = raw.split('/')[0]?.trim();
        return firstSeg || 'MSK';
    }
    /**
     * Get standard prefix `<ROOT>/<CODE>` for each configured bill type
     */
    static getPrefixForBillType(billType, companyPrefix) {
        const cleanPrefix = (companyPrefix || 'MSK/HT').trim().replace(/\/+$/, '');
        const root = this.getCompanyRoot(companyPrefix);
        const cleanType = String(billType || 'TAX_INVOICE').trim().toUpperCase();
        switch (cleanType) {
            case 'CREDIT_NOTE':
                return `${root}/CN`;
            case 'EMPTY_CONTAINER':
                return `${root}/EC`;
            case 'PROFORMA':
            case 'PROFORMO':
            case 'PERFORMO':
                return `${root}/PI`;
            case 'HT_BILL':
                return cleanPrefix || `${root}/HT`;
            case 'FORWARDING':
                return `${root}/FWD`;
            case 'CLEARANCE_BILL':
                return `${root}/CLR`;
            case 'TAX_INVOICE':
            case 'STANDARD':
                return `${root}/TI`;
            default:
                return `${root}/TI`;
        }
    }
    /**
     * Atomically generate a concurrency-safe, gapless, conflict-free sequence number
     * inside an active Prisma transaction. Guaranteed never to collide with existing invoices.
     */
    static async getNextInvoiceNumber(tx, billType, invoiceDate = new Date(), companyPrefix) {
        await this.ensureTransactionSearchPath(tx);
        const prefix = this.getPrefixForBillType(billType, companyPrefix);
        if (this.isMonthlyHtType(billType)) {
            const period = this.getMonthYearCode(invoiceDate);
            const suffix = `/${period}`;
            const sequenceId = `${prefix.replace(/[\/\\]/g, '_')}_${period}`;
            const padLength = 4;
            // Ensure sequence row exists without racing on either PK ("id") or ("prefix", "financialYear")
            await tx.$executeRaw `
        INSERT INTO "InvoiceSequence" ("id", "prefix", "financialYear", "currentSeq", "updatedAt")
        VALUES (${sequenceId}, ${prefix}, ${period}, 0, NOW())
        ON CONFLICT DO NOTHING;
      `;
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
        UPDATE "InvoiceSequence"
        SET
          "currentSeq" = GREATEST("InvoiceSequence"."currentSeq", (SELECT max_seq FROM max_existing)) + 1,
          "updatedAt" = NOW()
        WHERE "prefix" = ${prefix}
          AND "financialYear" = ${period}
        RETURNING "currentSeq";
      `;
            const nextNumber = updated && updated.length > 0 ? updated[0].currentSeq : 1;
            return `${prefix}${String(nextNumber).padStart(padLength, '0')}${suffix}`;
        }
        const finYear = this.getFinancialYear(invoiceDate);
        const sequenceId = `${prefix.replace(/[\/\\]/g, '_')}_${finYear}`;
        const padLength = billType === 'CREDIT_NOTE' ? 3 : 4;
        const fullPrefix = `${prefix}/${finYear}/`;
        // Ensure sequence row exists without racing on either PK ("id") or ("prefix", "financialYear")
        await tx.$executeRaw `
      INSERT INTO "InvoiceSequence" ("id", "prefix", "financialYear", "currentSeq", "updatedAt")
      VALUES (${sequenceId}, ${prefix}, ${finYear}, 0, NOW())
      ON CONFLICT DO NOTHING;
    `;
        // Single atomic update: scan max numeric suffix (1..7 digits), row-lock InvoiceSequence, increment, and return next sequence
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
      UPDATE "InvoiceSequence"
      SET
        "currentSeq" = GREATEST("InvoiceSequence"."currentSeq", (SELECT max_seq FROM max_existing)) + 1,
        "updatedAt" = NOW()
      WHERE "prefix" = ${prefix}
        AND "financialYear" = ${finYear}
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
        await this.ensureTransactionSearchPath(tx);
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
        VALUES (${sequenceId}, ${prefix}, ${period}, 0, NOW())
        ON CONFLICT DO NOTHING;
      `;
            await tx.$executeRaw `
        UPDATE "InvoiceSequence"
        SET
          "currentSeq" = GREATEST("InvoiceSequence"."currentSeq", ${num}::integer),
          "updatedAt" = NOW()
        WHERE "prefix" = ${prefix}
          AND "financialYear" = ${period};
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
      VALUES (${sequenceId}, ${prefix}, ${finYear}, 0, NOW())
      ON CONFLICT DO NOTHING;
    `;
        await tx.$executeRaw `
      UPDATE "InvoiceSequence"
      SET
        "currentSeq" = GREATEST("InvoiceSequence"."currentSeq", ${num}::integer),
        "updatedAt" = NOW()
      WHERE "prefix" = ${prefix}
        AND "financialYear" = ${finYear};
    `;
    }
}

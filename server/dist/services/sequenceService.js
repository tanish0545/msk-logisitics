import prisma from '../prisma.js';
export const DEFAULT_INVOICE_NUMBERING_CONFIG = {
    TAX_INVOICE: {
        billType: 'TAX_INVOICE',
        label: 'Tax Invoice',
        prefix: 'MSK',
        code: 'TI',
        padding: 4,
        separator1: '/',
        codeSeqSeparator: '',
        separator2: '/',
        periodFormat: 'MonYY',
        resetPeriod: 'MONTHLY',
    },
    HT_BILL: {
        billType: 'HT_BILL',
        label: 'H & T Bill',
        prefix: 'MSK',
        code: 'HT',
        padding: 4,
        separator1: '/',
        codeSeqSeparator: '',
        separator2: '/',
        periodFormat: 'MonYY',
        resetPeriod: 'MONTHLY',
    },
    EMPTY_CONTAINER: {
        billType: 'EMPTY_CONTAINER',
        label: 'Empty Container Bill',
        prefix: 'MSK',
        code: 'EC',
        padding: 4,
        separator1: '/',
        codeSeqSeparator: '',
        separator2: '/',
        periodFormat: 'MonYY',
        resetPeriod: 'MONTHLY',
    },
    CREDIT_NOTE: {
        billType: 'CREDIT_NOTE',
        label: 'Credit Note Bill',
        prefix: 'MSK',
        code: 'CN',
        padding: 4,
        separator1: '/',
        codeSeqSeparator: '',
        separator2: '/',
        periodFormat: 'MonYY',
        resetPeriod: 'MONTHLY',
    },
    FORWARDING: {
        billType: 'FORWARDING',
        label: 'Forwarding Bill',
        prefix: 'MSK',
        code: 'FWD',
        padding: 4,
        separator1: '/',
        codeSeqSeparator: '',
        separator2: '/',
        periodFormat: 'MonYY',
        resetPeriod: 'MONTHLY',
    },
    CLEARANCE_BILL: {
        billType: 'CLEARANCE_BILL',
        label: 'Clearance Bill',
        prefix: 'MSK',
        code: 'CLR',
        padding: 4,
        separator1: '/',
        codeSeqSeparator: '',
        separator2: '/',
        periodFormat: 'MonYY',
        resetPeriod: 'MONTHLY',
    },
    PROFORMA: {
        billType: 'PROFORMA',
        label: 'Proforma Bill (H&T Subtype)',
        prefix: 'MSK',
        code: 'PI',
        padding: 4,
        separator1: '/',
        codeSeqSeparator: '',
        separator2: '/',
        periodFormat: 'MonYY',
        resetPeriod: 'MONTHLY',
    },
};
const TITLE_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const UPPER_MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const VALID_PERIOD_FORMATS = new Set(['MonYY', 'MMMYY', 'FY', 'MMYY', 'YYYY', 'NONE']);
const VALID_RESET_MODES = new Set(['MONTHLY', 'YEARLY_FY', 'NEVER']);
function sanitizeToken(val, fallback, maxLen = 12) {
    const s = String(val ?? '').trim().replace(/\s+/g, '').replace(/[^A-Za-z0-9_-]/g, '');
    if (!s)
        return fallback;
    return s.slice(0, maxLen);
}
function sanitizeSeparator(val, fallback) {
    if (val === undefined || val === null)
        return fallback;
    const s = String(val);
    if (s === '' || s === '/' || s === '-' || s === '_' || s === '.')
        return s;
    return fallback;
}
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
    static normalizeBillTypeKey(billType) {
        const clean = String(billType || 'TAX_INVOICE').trim().toUpperCase();
        if (clean === 'PROFORMA' || clean === 'PROFORMO' || clean === 'PERFORMO')
            return 'PROFORMA';
        if (clean === 'HT_BILL')
            return 'HT_BILL';
        if (clean === 'EMPTY_CONTAINER')
            return 'EMPTY_CONTAINER';
        if (clean === 'CREDIT_NOTE')
            return 'CREDIT_NOTE';
        if (clean === 'FORWARDING')
            return 'FORWARDING';
        if (clean === 'CLEARANCE_BILL')
            return 'CLEARANCE_BILL';
        return 'TAX_INVOICE';
    }
    /**
     * Derive clean company root (default "MSK") from configured CompanySettings.invoicePrefix
     * Strictly ignores digits/month codes so malformed legacy prefixes like "MSK/HT1094/DEC26" resolve safely to "MSK".
     */
    static getCompanyRoot(companyPrefix) {
        const raw = String(companyPrefix || 'MSK/HT').trim().replace(/\/+$/, '');
        if (!raw)
            return 'MSK';
        const firstSeg = raw.split('/')[0]?.trim() || 'MSK';
        const cleaned = firstSeg.replace(/[^A-Za-z0-9_-]/g, '');
        return cleaned || 'MSK';
    }
    static parseNumberingConfig(rawConfig, legacyPrefix) {
        const root = this.getCompanyRoot(legacyPrefix);
        let parsed = {};
        if (rawConfig && typeof rawConfig === 'string') {
            try {
                const j = JSON.parse(rawConfig);
                if (j && typeof j === 'object')
                    parsed = j;
            }
            catch {
                parsed = {};
            }
        }
        else if (rawConfig && typeof rawConfig === 'object') {
            parsed = rawConfig;
        }
        const result = {};
        for (const key of Object.keys(DEFAULT_INVOICE_NUMBERING_CONFIG)) {
            const def = DEFAULT_INVOICE_NUMBERING_CONFIG[key];
            const override = parsed[key] && typeof parsed[key] === 'object' ? parsed[key] : {};
            const padRaw = Number(override.padding ?? def.padding);
            const padding = Number.isFinite(padRaw) ? Math.min(6, Math.max(2, Math.round(padRaw))) : def.padding;
            const periodFormat = VALID_PERIOD_FORMATS.has(override.periodFormat)
                ? override.periodFormat
                : def.periodFormat;
            const resetPeriod = VALID_RESET_MODES.has(override.resetPeriod)
                ? override.resetPeriod
                : def.resetPeriod;
            result[key] = {
                billType: key,
                label: def.label,
                prefix: sanitizeToken(override.prefix ?? root, root, 10),
                code: sanitizeToken(override.code ?? def.code, def.code, 8),
                padding,
                separator1: sanitizeSeparator(override.separator1, def.separator1),
                codeSeqSeparator: sanitizeSeparator(override.codeSeqSeparator, def.codeSeqSeparator),
                separator2: sanitizeSeparator(override.separator2, def.separator2),
                periodFormat,
                resetPeriod,
            };
        }
        return result;
    }
    static sanitizeConfigForSave(rawConfig, legacyPrefix) {
        return this.parseNumberingConfig(rawConfig, legacyPrefix);
    }
    static resolveRule(billType, settingsOrPrefix) {
        const key = this.normalizeBillTypeKey(billType);
        if (typeof settingsOrPrefix === 'string' || settingsOrPrefix === undefined || settingsOrPrefix === null) {
            return this.parseNumberingConfig(null, settingsOrPrefix)[key];
        }
        return this.parseNumberingConfig(settingsOrPrefix.invoiceNumberingConfig, settingsOrPrefix.invoicePrefix)[key];
    }
    /**
     * Determine Indian Financial Year (e.g. April 2026 - March 2027 => "2026-27")
     */
    static getFinancialYear(date = new Date()) {
        const d = isNaN(date.getTime()) ? new Date() : date;
        const month = d.getMonth();
        const year = d.getFullYear();
        if (month >= 3) {
            return `${year}-${String(year + 1).slice(-2)}`;
        }
        return `${year - 1}-${String(year).slice(-2)}`;
    }
    /**
     * Title-case 3-letter Month + 2-digit Year (e.g. "Dec26", "Jan26", "Feb26")
     */
    static getTitleMonthYearCode(date = new Date()) {
        const d = isNaN(date.getTime()) ? new Date() : date;
        const mon = TITLE_MONTHS[d.getMonth()] || 'Jan';
        const yr = String(d.getFullYear()).slice(-2);
        return `${mon}${yr}`;
    }
    /**
     * Uppercase 3-letter Month + 2-digit Year (e.g. "DEC26")
     */
    static getMonthYearCode(date = new Date()) {
        const d = isNaN(date.getTime()) ? new Date() : date;
        const mon = UPPER_MONTHS[d.getMonth()] || 'JAN';
        const yr = String(d.getFullYear()).slice(-2);
        return `${mon}${yr}`;
    }
    static formatPeriod(periodFormat, date = new Date()) {
        const d = isNaN(date.getTime()) ? new Date() : date;
        switch (periodFormat) {
            case 'MonYY':
                return this.getTitleMonthYearCode(d);
            case 'MMMYY':
                return this.getMonthYearCode(d);
            case 'FY':
                return this.getFinancialYear(d);
            case 'MMYY':
                return `${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getFullYear()).slice(-2)}`;
            case 'YYYY':
                return String(d.getFullYear());
            case 'NONE':
                return '';
            default:
                return this.getTitleMonthYearCode(d);
        }
    }
    /**
     * Canonical reset bucket key stored in InvoiceSequence.financialYear (case-normalized so DEC26 and Dec26 share 1 counter!)
     */
    static getResetBucketKey(rule, invoiceDate = new Date()) {
        const d = isNaN(invoiceDate.getTime()) ? new Date() : invoiceDate;
        if (rule.resetPeriod === 'NEVER')
            return 'ALL';
        if (rule.resetPeriod === 'YEARLY_FY')
            return this.getFinancialYear(d);
        // MONTHLY (default): uppercase YYYY-MM or MonYY? Use MMMYY (e.g. DEC26) so existing counters map cleanly!
        return this.getMonthYearCode(d);
    }
    static buildParts(rule, invoiceDate = new Date()) {
        const periodText = this.formatPeriod(rule.periodFormat, invoiceDate);
        const prefixPart = `${rule.prefix}${rule.separator1}${rule.code}${rule.codeSeqSeparator}`;
        const suffixPart = periodText ? `${rule.separator2}${periodText}` : '';
        const seqPrefixKey = `${rule.prefix}/${rule.code}`;
        const bucketKey = this.getResetBucketKey(rule, invoiceDate);
        return { prefixPart, suffixPart, seqPrefixKey, bucketKey };
    }
    static formatInvoiceNumber(rule, seq, invoiceDate = new Date()) {
        const { prefixPart, suffixPart } = this.buildParts(rule, invoiceDate);
        return `${prefixPart}${String(Math.max(1, seq)).padStart(rule.padding, '0')}${suffixPart}`;
    }
    static isMonthlyHtType(_billType) {
        return true;
    }
    static getPrefixForBillType(billType, companyPrefix) {
        const rule = this.resolveRule(billType, companyPrefix);
        return `${rule.prefix}${rule.separator1}${rule.code}`;
    }
    /**
     * Check whether a supplied invoice number matches the managed auto-sequence format for this bill type
     */
    static isManagedInvoiceNumber(billType, invoiceNumber, invoiceDate = new Date(), settingsOrPrefix) {
        const rule = this.resolveRule(billType, settingsOrPrefix);
        const { prefixPart, suffixPart } = this.buildParts(rule, invoiceDate);
        const lowerInv = invoiceNumber.toLowerCase();
        const lowerPre = prefixPart.toLowerCase();
        const lowerSuf = suffixPart.toLowerCase();
        if (lowerInv.startsWith(lowerPre) && (!lowerSuf || lowerInv.endsWith(lowerSuf))) {
            const middle = invoiceNumber.slice(prefixPart.length, invoiceNumber.length - suffixPart.length);
            if (/^\d{1,7}$/.test(middle))
                return true;
        }
        const finYear = this.getFinancialYear(invoiceDate);
        return lowerInv.startsWith(`${rule.prefix}/${rule.code}/${finYear}/`.toLowerCase());
    }
    /**
     * Atomically generate a concurrency-safe, unique, never-reused invoice number
     * inside an active Prisma transaction using InvoiceDate for the period component.
     */
    static async getNextInvoiceNumber(tx, billType, invoiceDate = new Date(), settingsOrPrefix) {
        await this.ensureTransactionSearchPath(tx);
        const rule = this.resolveRule(billType, settingsOrPrefix);
        const { prefixPart, suffixPart, seqPrefixKey, bucketKey } = this.buildParts(rule, invoiceDate);
        const sequenceId = `${seqPrefixKey.replace(/[\/\\]/g, '_')}_${bucketKey}`;
        await tx.$executeRaw `
      INSERT INTO "InvoiceSequence" ("id", "prefix", "financialYear", "currentSeq", "updatedAt")
      VALUES (${sequenceId}, ${seqPrefixKey}, ${bucketKey}, 0, NOW())
      ON CONFLICT DO NOTHING;
    `;
        // Case-insensitive scan ensures DEC26 & Dec26 share the same max sequence and never collide or reuse issued numbers.
        const preLen = prefixPart.length;
        const sufLen = suffixPart.length;
        const lowerPre = prefixPart.toLowerCase();
        const lowerSuf = suffixPart.toLowerCase();
        const updated = sufLen > 0
            ? await tx.$queryRaw `
          WITH max_existing AS (
            SELECT COALESCE(
              MAX(
                CAST(
                  substr(
                    "invoiceNumber",
                    ${preLen + 1}::integer,
                    CHAR_LENGTH("invoiceNumber") - ${preLen + sufLen}::integer
                  ) AS INTEGER
                )
              ),
              0
            ) AS max_seq
            FROM "Invoice"
            WHERE LOWER(LEFT("invoiceNumber", ${preLen}::integer)) = ${lowerPre}
              AND LOWER(RIGHT("invoiceNumber", ${sufLen}::integer)) = ${lowerSuf}
              AND CHAR_LENGTH("invoiceNumber") > ${preLen + sufLen}::integer
              AND substr(
                "invoiceNumber",
                ${preLen + 1}::integer,
                CHAR_LENGTH("invoiceNumber") - ${preLen + sufLen}::integer
              ) ~ '^[0-9]{1,7}$'
          )
          UPDATE "InvoiceSequence"
          SET
            "currentSeq" = GREATEST("InvoiceSequence"."currentSeq", (SELECT max_seq FROM max_existing)) + 1,
            "updatedAt" = NOW()
          WHERE "prefix" = ${seqPrefixKey}
            AND "financialYear" = ${bucketKey}
          RETURNING "currentSeq";
        `
            : await tx.$queryRaw `
          WITH max_existing AS (
            SELECT COALESCE(
              MAX(CAST(substr("invoiceNumber", ${preLen + 1}::integer) AS INTEGER)),
              0
            ) AS max_seq
            FROM "Invoice"
            WHERE LOWER(LEFT("invoiceNumber", ${preLen}::integer)) = ${lowerPre}
              AND substr("invoiceNumber", ${preLen + 1}::integer) ~ '^[0-9]{1,7}$'
          )
          UPDATE "InvoiceSequence"
          SET
            "currentSeq" = GREATEST("InvoiceSequence"."currentSeq", (SELECT max_seq FROM max_existing)) + 1,
            "updatedAt" = NOW()
          WHERE "prefix" = ${seqPrefixKey}
            AND "financialYear" = ${bucketKey}
          RETURNING "currentSeq";
        `;
        const nextNumber = updated && updated.length > 0 ? updated[0].currentSeq : 1;
        return this.formatInvoiceNumber(rule, nextNumber, invoiceDate);
    }
    /**
     * Preview the next invoice sequence number without incrementing or locking
     */
    static async peekNextInvoiceNumber(billType, invoiceDate = new Date(), settingsOrPrefix) {
        const rule = this.resolveRule(billType, settingsOrPrefix);
        const { prefixPart, suffixPart, seqPrefixKey, bucketKey } = this.buildParts(rule, invoiceDate);
        const existingSeq = await prisma.invoiceSequence.findUnique({
            where: {
                prefix_financialYear: { prefix: seqPrefixKey, financialYear: bucketKey },
            },
        });
        const existingInvoices = await prisma.invoice.findMany({
            where: suffixPart
                ? {
                    AND: [
                        { invoiceNumber: { startsWith: prefixPart, mode: 'insensitive' } },
                        { invoiceNumber: { endsWith: suffixPart, mode: 'insensitive' } },
                    ],
                }
                : {
                    invoiceNumber: { startsWith: prefixPart, mode: 'insensitive' },
                },
            select: { invoiceNumber: true },
        });
        let maxInDb = 0;
        for (const inv of existingInvoices) {
            if (inv.invoiceNumber.length <= prefixPart.length + suffixPart.length)
                continue;
            const middle = inv.invoiceNumber.slice(prefixPart.length, inv.invoiceNumber.length - suffixPart.length);
            if (/^\d{1,7}$/.test(middle)) {
                const num = parseInt(middle, 10);
                if (!isNaN(num) && num > maxInDb) {
                    maxInDb = num;
                }
            }
        }
        const baseSeq = existingSeq ? existingSeq.currentSeq : 0;
        let nextNumber = Math.max(baseSeq, maxInDb) + 1;
        let candidate = this.formatInvoiceNumber(rule, nextNumber, invoiceDate);
        while (await prisma.invoice.findUnique({ where: { invoiceNumber: candidate }, select: { id: true } })) {
            nextNumber++;
            candidate = this.formatInvoiceNumber(rule, nextNumber, invoiceDate);
        }
        return candidate;
    }
    /**
     * Synchronize sequence counter upward if a user provides a higher manual number matching this rule & period.
     */
    static async synchronizeSequenceIfHigher(tx, billType, invoiceNumber, invoiceDate = new Date(), settingsOrPrefix) {
        await this.ensureTransactionSearchPath(tx);
        const rule = this.resolveRule(billType, settingsOrPrefix);
        const { prefixPart, suffixPart, seqPrefixKey, bucketKey } = this.buildParts(rule, invoiceDate);
        const lowerInv = invoiceNumber.toLowerCase();
        if (!lowerInv.startsWith(prefixPart.toLowerCase()) || (suffixPart && !lowerInv.endsWith(suffixPart.toLowerCase()))) {
            return;
        }
        const middle = invoiceNumber.slice(prefixPart.length, invoiceNumber.length - suffixPart.length);
        if (!/^\d{1,7}$/.test(middle))
            return;
        const num = parseInt(middle, 10);
        if (isNaN(num) || num <= 0 || num >= 10000000)
            return;
        const sequenceId = `${seqPrefixKey.replace(/[\/\\]/g, '_')}_${bucketKey}`;
        await tx.$executeRaw `
      INSERT INTO "InvoiceSequence" ("id", "prefix", "financialYear", "currentSeq", "updatedAt")
      VALUES (${sequenceId}, ${seqPrefixKey}, ${bucketKey}, 0, NOW())
      ON CONFLICT DO NOTHING;
    `;
        await tx.$executeRaw `
      UPDATE "InvoiceSequence"
      SET
        "currentSeq" = GREATEST("InvoiceSequence"."currentSeq", ${num}::integer),
        "updatedAt" = NOW()
      WHERE "prefix" = ${seqPrefixKey}
        AND "financialYear" = ${bucketKey};
    `;
    }
}

import crypto from 'crypto';
import prisma, { handleDatabaseError } from '../prisma.js';
import { logAudit } from '../middleware/audit.js';
import { CalculationService } from '../services/calculationService.js';
import { PDFService } from '../services/pdfService.js';
import { EmailService } from '../services/emailService.js';
import { SequenceService } from '../services/sequenceService.js';
import { DocumentService } from '../services/documentService.js';
import { invalidateDashboardCache } from './reportController.js';
import { sendJsonWithEtag } from '../utils/httpCache.js';
let billTypesSeeded = false;
let cachedSuggestions = null;
const SUGGESTIONS_CACHE_TTL_MS = 60_000;
export function invalidateSuggestionsCache() { cachedSuggestions = null; }
import { normalizeWaraiVehicles } from '../utils/warai.js';
import { MSK_REGISTERED_OFFICE_ADDRESS, MSK_EMAIL, MSK_WEBSITE, MSK_PHONE, MSK_TAN, resolveStandardInvoiceTermsLines, } from '../constants/company.js';
const STANDARD_HT_OPTIONS_NORMALIZED = new Set([
    'EXPORT DOCKSTUFF H&T CHARGES',
    'LOGISTICS SERVICE CHARGES',
    'LASHING & CHOCKING',
    'HAZ STICKER CHARGES',
    'WOODEN PLYWOOD CHARGES',
    'AIR CHARGES',
    'FUMIGATION CHARGES',
    'FORM 13 VGM CHARGES',
    'ODC SURVEY REPORT CHARGES',
    'PLUG IN CHARGES',
    'HANDLING & LIFTING YARD CHARGES',
]);
function normalizeHtOptionKey(val) {
    return String(val || '')
        .trim()
        .toUpperCase()
        .replace(/[-–—]/g, ' ')
        .replace(/\s+/g, ' ');
}
function formatDotDate(d) {
    if (!d)
        return '';
    if (typeof d === 'string') {
        const trimmed = d.trim();
        const dmy = trimmed.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
        if (dmy) {
            return `${dmy[1].padStart(2, '0')}.${dmy[2].padStart(2, '0')}.${dmy[3]}`;
        }
    }
    const date = new Date(d);
    if (isNaN(date.getTime()))
        return '';
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    return `${day}.${month}.${year}`;
}
function findClearanceMetaSpan(notes) {
    const tag = '[CLEARANCE_META:';
    const tagStart = notes.indexOf(tag);
    if (tagStart < 0)
        return null;
    const jsonStart = tagStart + tag.length;
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = jsonStart; i < notes.length; i++) {
        const ch = notes[i];
        if (esc) {
            esc = false;
            continue;
        }
        if (ch === '\\') {
            esc = true;
            continue;
        }
        if (ch === '"') {
            inStr = !inStr;
            continue;
        }
        if (!inStr) {
            if (ch === '{')
                depth++;
            else if (ch === '}') {
                depth--;
                if (depth === 0) {
                    const jsonEnd = i + 1;
                    const fullEnd = notes[jsonEnd] === ']' ? jsonEnd + 1 : jsonEnd;
                    return { tagStart, jsonStart, jsonEnd, fullEnd };
                }
            }
        }
    }
    return null;
}
function stripClearanceMetaTag(notes) {
    let out = String(notes || '');
    while (true) {
        const span = findClearanceMetaSpan(out);
        if (!span)
            break;
        out = `${out.slice(0, span.tagStart)}${out.slice(span.fullEnd)}`;
    }
    return out.replace(/\n{2,}/g, '\n').trim();
}
const PROFORMO_SUBTYPE_TOKENS = new Set(['PROFORMA', 'PROFORMO', 'PERFORMO']);
function isProformoSubtypeToken(raw) {
    if (!raw)
        return false;
    return PROFORMO_SUBTYPE_TOKENS.has(String(raw).trim().toUpperCase());
}
function normalizeHtSubtypeInput(raw) {
    if (!raw)
        return null;
    const upper = String(raw).trim().toUpperCase();
    if (PROFORMO_SUBTYPE_TOKENS.has(upper))
        return 'PERFORMO';
    if (upper === 'HT_BILL')
        return 'HT_BILL';
    return null;
}
// Helper to enrich invoice objects with structured metadata (CHA, Job Details, Shipping Bills)
function enrichInvoiceWithMetadata(inv) {
    if (!inv)
        return inv;
    const notes = inv.notes || '';
    const chaMatch = notes.match(/\[CHA:(.+?)\]/);
    if (chaMatch && chaMatch[1]) {
        inv.chaName = chaMatch[1].trim();
    }
    const jobNoMatch = notes.match(/\[JOB_NO:(.+?)\]/);
    if (jobNoMatch && jobNoMatch[1]) {
        inv.jobNumber = jobNoMatch[1].trim();
    }
    const jobDateMatch = notes.match(/\[JOB_DATE:(.+?)\]/);
    if (jobDateMatch && jobDateMatch[1]) {
        inv.jobDate = jobDateMatch[1].trim();
    }
    const expMatch = notes.match(/\[EXPORTER_NAME:(.+?)\]/);
    if (expMatch && expMatch[1]) {
        inv.exporterName = expMatch[1].trim();
    }
    const subMatch = notes.match(/\[SUBTYPE:([A-Za-z_]+)\]/i);
    if (subMatch && subMatch[1]) {
        const rawSub = subMatch[1].trim();
        inv.subtype = isProformoSubtypeToken(rawSub) ? 'PERFORMO' : rawSub;
    }
    else if (PROFORMO_SUBTYPE_TOKENS.has(String(inv.billType || '').trim().toUpperCase())) {
        inv.subtype = 'PERFORMO';
    }
    const clrSpan = findClearanceMetaSpan(notes);
    if (clrSpan) {
        try {
            inv.clearanceMeta = JSON.parse(notes.slice(clrSpan.jsonStart, clrSpan.jsonEnd));
        }
        catch { }
    }
    if (Array.isArray(inv.containers)) {
        inv.containers = [...inv.containers].sort((a, b) => (Number(a.srNo || 0) - Number(b.srNo || 0)));
    }
    if (Array.isArray(inv.shippingBills) && inv.shippingBills.length > 0) {
        inv.shippingBills = [...inv.shippingBills]
            .sort((a, b) => (Number(a.srNo || 0) - Number(b.srNo || 0)))
            .map((s, idx) => ({
            ...s,
            srNo: s.srNo || idx + 1,
            sbNumber: s.sbNumber || '',
            cargoDescription: s.cargoDescription || '',
            storageDays: Number(s.storageDays || 0),
            amount: Number(s.amount || 0),
        }));
    }
    else {
        const sbMatch = notes.match(/\[SHIPPING_BILLS:(\[.*?\])\]/s);
        if (sbMatch && sbMatch[1]) {
            try {
                inv.shippingBills = JSON.parse(sbMatch[1]);
            }
            catch { }
        }
        else if (inv.sbNumbers) {
            const parts = String(inv.sbNumbers).split(',').map((p) => p.trim()).filter(Boolean);
            inv.shippingBills = parts.map((part, idx) => {
                const [num, dt] = part.split('/').map((s) => s.trim());
                return {
                    id: `sb-${idx + 1}`,
                    srNo: idx + 1,
                    sbNumber: num || part,
                    sbDate: dt || '',
                };
            });
        }
    }
    const cMetaMatch = notes.match(/\[CONTAINER_META:(\[.*?\])\]/s);
    if (cMetaMatch && cMetaMatch[1] && Array.isArray(inv.containers)) {
        try {
            const metaList = JSON.parse(cMetaMatch[1]);
            if (Array.isArray(metaList)) {
                inv.containers = inv.containers.map((c, idx) => {
                    const matchedMeta = metaList.find((m) => m.containerNumber && c.containerNumber && m.containerNumber === c.containerNumber) ||
                        metaList[idx];
                    if (!matchedMeta)
                        return c;
                    return {
                        ...c,
                        bookingRef: c.bookingRef || matchedMeta.bookingRef || matchedMeta.workNumber || c.workNumber || '',
                        workNumber: matchedMeta.workNumber || c.workNumber || c.bookingRef || '',
                        emptyOutDate: matchedMeta.emptyOutDate || c.emptyOutDate || null,
                        loadedGr: matchedMeta.loadedGr || c.loadedGr || '',
                        stuffingRelatedDate: matchedMeta.stuffingRelatedDate || c.stuffingRelatedDate || null,
                        logisticsService: matchedMeta.logisticsService || c.logisticsService || '',
                        emptyInCfs: c.emptyInCfs || matchedMeta.emptyInCfs || inv.fromCfs || '',
                        emptyOutSfs: c.emptyOutSfs || matchedMeta.emptyOutSfs || matchedMeta.emptyOutCfs || c.emptyOutCfs || inv.toCfs || '',
                        emptyOutCfs: c.emptyOutSfs || matchedMeta.emptyOutSfs || matchedMeta.emptyOutCfs || c.emptyOutCfs || inv.toCfs || '',
                    };
                });
            }
        }
        catch { }
    }
    return inv;
}
function validateManualInvoiceNumber(raw) {
    const value = String(raw ?? '').trim().replace(/\s+/g, ' ');
    if (!value) {
        return { ok: false, error: 'Invoice number cannot be blank.' };
    }
    if (value.length > 64) {
        return { ok: false, error: 'Invoice number must be 64 characters or fewer.' };
    }
    if (/[\x00-\x1F\x7F*?"<>|\\]/.test(value)) {
        return { ok: false, error: 'Invoice number contains invalid characters (avoid \\ * ? " < > |).' };
    }
    if (!/^[A-Za-z0-9][A-Za-z0-9/_\-. ]*[A-Za-z0-9]$/.test(value) && !/^[A-Za-z0-9]$/.test(value)) {
        return { ok: false, error: 'Invoice number must start and end with a letter or digit and use only letters, digits, /, -, _, ., or spaces.' };
    }
    return { ok: true, value };
}
export class InvoiceController {
    static async getAll(req, res) {
        try {
            const { status, paymentStatus, partyId, exporterId, dateFrom, dateTo, search, billType, financialYear, sortBy = 'invoiceDate', sortOrder = 'desc', paginate, } = req.query;
            const where = {};
            const andClauses = [];
            // 1. Bill Type Filter (handles canonical aliases + H&T Performo/Proformo subtypes cleanly)
            if (billType && billType !== 'ALL') {
                const bt = String(billType).trim().toUpperCase();
                if (bt === 'STANDARD' || bt === 'TAX_INVOICE') {
                    where.billType = { in: ['STANDARD', 'TAX_INVOICE'] };
                }
                else if (PROFORMO_SUBTYPE_TOKENS.has(bt)) {
                    andClauses.push({
                        OR: [
                            { billType: { in: ['PROFORMA', 'PROFORMO', 'PERFORMO', 'Proforma'] } },
                            {
                                AND: [
                                    { billType: 'HT_BILL' },
                                    {
                                        OR: [
                                            { notes: { contains: '[SUBTYPE:PERFORMO]', mode: 'insensitive' } },
                                            { notes: { contains: '[SUBTYPE:PROFORMO]', mode: 'insensitive' } },
                                            { notes: { contains: '[SUBTYPE:PROFORMA]', mode: 'insensitive' } },
                                        ],
                                    },
                                ],
                            },
                        ],
                    });
                }
                else {
                    where.billType = String(billType);
                }
            }
            // 2. Invoice Document Status Filter (DRAFT, FINALIZED, CANCELLED)
            if (status && status !== 'ALL') {
                if (status === 'CREDIT_NOTE') {
                    where.billType = 'CREDIT_NOTE';
                }
                else if (status === 'HT_BILL') {
                    where.billType = 'HT_BILL';
                }
                else if (status === 'EMPTY_CONTAINER') {
                    where.billType = 'EMPTY_CONTAINER';
                }
                else {
                    where.status = String(status);
                }
            }
            // 3. Financial Payment Status Filter (PAID, PARTIALLY_PAID, UNPAID, OVERDUE)
            if (paymentStatus && paymentStatus !== 'ALL') {
                if (paymentStatus === 'PAID') {
                    where.status = { not: 'CANCELLED' };
                    where.balanceAmount = { lte: 0.01 };
                }
                else if (paymentStatus === 'PARTIALLY_PAID') {
                    where.status = { not: 'CANCELLED' };
                    where.paidAmount = { gt: 0 };
                    where.balanceAmount = { gt: 0.01 };
                }
                else if (paymentStatus === 'UNPAID') {
                    where.status = { not: 'CANCELLED' };
                    where.paidAmount = { lte: 0 };
                    where.balanceAmount = { gt: 0.01 };
                }
                else if (paymentStatus === 'OVERDUE') {
                    where.status = { not: 'CANCELLED' };
                    where.balanceAmount = { gt: 0.01 };
                    where.dueDate = { lt: new Date() };
                }
            }
            // 4. Entity References (Party & Exporter)
            if (partyId) {
                where.partyId = String(partyId);
            }
            if (exporterId) {
                where.exporterId = String(exporterId);
            }
            // 5. Date Range & Financial Year
            if (dateFrom || dateTo) {
                where.invoiceDate = where.invoiceDate || {};
                if (dateFrom)
                    where.invoiceDate.gte = new Date(String(dateFrom));
                if (dateTo) {
                    const toD = new Date(String(dateTo));
                    toD.setHours(23, 59, 59, 999);
                    where.invoiceDate.lte = toD;
                }
            }
            if (financialYear && financialYear !== 'ALL') {
                const parts = String(financialYear).split('-');
                if (parts.length === 2) {
                    const startYear = parseInt(parts[0], 10);
                    if (!isNaN(startYear)) {
                        const startFy = new Date(startYear, 3, 1); // 1st April
                        const endFy = new Date(startYear + 1, 2, 31, 23, 59, 59, 999); // 31st March
                        where.invoiceDate = {
                            ...(where.invoiceDate || {}),
                            gte: startFy,
                            lte: endFy,
                        };
                    }
                }
            }
            // 6. Case-insensitive Global Search across all relevant identifiers
            if (search) {
                const query = String(search).trim();
                andClauses.push({
                    OR: [
                        { invoiceNumber: { contains: query, mode: 'insensitive' } },
                        { originalInvoiceNumber: { contains: query, mode: 'insensitive' } },
                        { billToName: { contains: query, mode: 'insensitive' } },
                        { billToGstin: { contains: query, mode: 'insensitive' } },
                        { sbNumbers: { contains: query, mode: 'insensitive' } },
                        { party: { legalName: { contains: query, mode: 'insensitive' } } },
                        { exporter: { name: { contains: query, mode: 'insensitive' } } },
                        { containers: { some: { containerNumber: { contains: query, mode: 'insensitive' } } } },
                        { job: { jobNumber: { contains: query, mode: 'insensitive' } } },
                    ],
                });
            }
            if (andClauses.length > 0) {
                where.AND = andClauses;
            }
            // 7. Dynamic Sorting
            const validSortFields = ['invoiceDate', 'grandTotal', 'taxableAmount', 'totalGst', 'balanceAmount', 'paidAmount', 'invoiceNumber', 'createdAt'];
            const field = validSortFields.includes(String(sortBy)) ? String(sortBy) : 'invoiceDate';
            const order = String(sortOrder).toLowerCase() === 'asc' ? 'asc' : 'desc';
            const orderBy = { [field]: order };
            // 8. Server-side Pagination
            const limit = req.query.limit ? Math.min(Math.max(Number(req.query.limit), 1), 500) : 250;
            const page = req.query.page ? Math.max(Number(req.query.page), 1) : 1;
            const skip = (page - 1) * limit;
            const [totalCount, invoices] = await Promise.all([
                prisma.invoice.count({ where }),
                prisma.invoice.findMany({
                    where,
                    take: limit,
                    skip,
                    include: {
                        party: { select: { id: true, legalName: true, gstin: true, mobile: true, email: true } },
                        exporter: { select: { id: true, name: true } },
                        job: { select: { id: true, jobNumber: true, port: true, createdAt: true } },
                        containers: {
                            orderBy: { srNo: 'asc' },
                        },
                        shippingBills: {
                            orderBy: { srNo: 'asc' },
                        },
                        items: {
                            orderBy: { srNo: 'asc' },
                        },
                        waraiVehicles: {
                            orderBy: { srNo: 'asc' },
                        },
                        _count: { select: { items: true, payments: true } },
                    },
                    orderBy,
                }),
            ]);
            const enrichedInvoices = invoices.map((inv) => enrichInvoiceWithMetadata(inv));
            res.setHeader('X-Total-Count', String(totalCount));
            if (paginate === 'true' || req.query.page) {
                return res.json({
                    invoices: enrichedInvoices,
                    totalCount,
                    page,
                    limit,
                    totalPages: Math.ceil(totalCount / limit) || 1,
                });
            }
            return res.json(enrichedInvoices);
        }
        catch (err) {
            return res.status(500).json({ error: err.message });
        }
    }
    static async getById(req, res) {
        try {
            const { id } = req.params;
            const invoice = await prisma.invoice.findUnique({
                where: { id },
                include: {
                    party: true,
                    exporter: true,
                    job: true,
                    containers: {
                        orderBy: { srNo: 'asc' },
                    },
                    shippingBills: {
                        orderBy: { srNo: 'asc' },
                    },
                    items: {
                        orderBy: { srNo: 'asc' },
                    },
                    waraiVehicles: {
                        orderBy: { srNo: 'asc' },
                    },
                    payments: {
                        orderBy: { paymentDate: 'desc' },
                    },
                    whatsAppMessages: {
                        orderBy: { sentAt: 'desc' },
                    },
                },
            });
            if (!invoice)
                return res.status(404).json({ error: 'Invoice not found' });
            const documents = await DocumentService.listInvoiceDocuments(id);
            return res.json({ ...enrichInvoiceWithMetadata(invoice), documents });
        }
        catch (err) {
            return res.status(500).json({ error: err.message });
        }
    }
    static async getNextInvoiceNumber(req, res) {
        try {
            const { billType = 'STANDARD', subtype, invoiceDate } = req.query;
            const settings = await prisma.companySettings.findUnique({ where: { id: 'default' } });
            const d = invoiceDate ? new Date(String(invoiceDate)) : new Date();
            const effectiveBillType = String(billType).toUpperCase() === 'HT_BILL' && isProformoSubtypeToken(subtype)
                ? 'PROFORMA'
                : String(billType);
            const nextNumber = await SequenceService.peekNextInvoiceNumber(effectiveBillType, d, settings);
            return res.json({ nextInvoiceNumber: nextNumber });
        }
        catch (err) {
            return res.status(500).json({ error: err.message });
        }
    }
    static async calculate(req, res) {
        try {
            const { billType = 'STANDARD', items = [], waraiVehicles = [], partyStateCode = '27', discountAmount = 0, currency = 'INR', advanceReceived = 0, customCgstRate, customSgstRate, customIgstRate, customTotalGstRate, forceInterState, clearanceMeta, } = req.body;
            if (billType === 'CLEARANCE_BILL') {
                const clrCalc = await CalculationService.calculateClearanceTaxes(items, partyStateCode, Number(advanceReceived || 0), {
                    customCgstRate: customCgstRate !== undefined ? Number(customCgstRate) : undefined,
                    customSgstRate: customSgstRate !== undefined ? Number(customSgstRate) : undefined,
                    customIgstRate: customIgstRate !== undefined ? Number(customIgstRate) : undefined,
                    customTotalGstRate: customTotalGstRate !== undefined ? Number(customTotalGstRate) : undefined,
                    forceInterState: typeof forceInterState === 'boolean' ? forceInterState : undefined,
                });
                return res.json(clrCalc);
            }
            const normalizedWaraiCalc = normalizeWaraiVehicles(waraiVehicles);
            const combinedCalcItems = [...(Array.isArray(items) ? items : []), ...normalizedWaraiCalc];
            const calculation = await CalculationService.calculateInvoiceTaxes(combinedCalcItems, partyStateCode, Number(discountAmount || 0), currency, {
                customCgstRate: customCgstRate !== undefined ? Number(customCgstRate) : undefined,
                customSgstRate: customSgstRate !== undefined ? Number(customSgstRate) : undefined,
                customIgstRate: customIgstRate !== undefined ? Number(customIgstRate) : undefined,
                customTotalGstRate: customTotalGstRate !== undefined ? Number(customTotalGstRate) : undefined,
                forceInterState: typeof forceInterState === 'boolean' ? forceInterState : undefined,
            });
            return res.json(calculation);
        }
        catch (err) {
            return res.status(400).json({ error: err.message });
        }
    }
    static buildContainerRecords(containers) {
        return containers.map((c, idx) => ({
            id: crypto.randomUUID(),
            srNo: Number(c.srNo || idx + 1),
            containerId: c.containerId || null,
            containerNumber: String(c.containerNumber || '').trim().toUpperCase(),
            size: c.size ? String(c.size).trim() : '20',
            type: c.type || 'DRY',
            cargoType: c.cargoType ? String(c.cargoType).trim() : null,
            packages: c.packages !== undefined && c.packages !== null && String(c.packages).trim() !== '' ? String(c.packages).trim() : null,
            grossWeight: c.grossWeight !== undefined && c.grossWeight !== null && String(c.grossWeight).trim() !== '' ? String(c.grossWeight).trim() : null,
            cartingDate: c.cartingDate ? new Date(c.cartingDate) : null,
            emptyGateInDate: c.emptyGateInDate ? new Date(c.emptyGateInDate) : null,
            stuffingDate: c.stuffingDate ? new Date(c.stuffingDate) : null,
            movementDate: c.movementDate ? new Date(c.movementDate) : null,
            lddOutDate: c.lddOutDate ? new Date(c.lddOutDate) : null,
            bookingRef: c.bookingRef ? String(c.bookingRef).trim() : (c.workNumber ? String(c.workNumber).trim() : null),
            emptyGroundDays: Number(c.emptyGroundDays ?? c.emptyGroundRentDays ?? 0) || 0,
            daysAfterCarting: Number(c.daysAfterCarting || 0) || 0,
            loadedGroundDays: Number(c.loadedGroundDays || 0) || 0,
            htCharges: Number(c.htCharges || 0),
            logisticsCharges: Number(c.logisticsCharges || 0),
            emptyTransportCharges: Number(c.emptyTransportCharges || 0),
            emptyInCfs: c.emptyInCfs ? String(c.emptyInCfs).trim() : (c.fromCfs ? String(c.fromCfs).trim() : null),
            emptyOutSfs: c.emptyOutSfs
                ? String(c.emptyOutSfs).trim()
                : (c.emptyOutCfs ? String(c.emptyOutCfs).trim() : (c.toCfs ? String(c.toCfs).trim() : null)),
        }));
    }
    static buildShippingBillRecords(shippingBills) {
        return shippingBills
            .filter((s) => s && (String(s.sbNumber || '').trim() || String(s.cargoDescription || '').trim() || String(s.vehicleNumber || '').trim() || Number(s.amount || 0) > 0))
            .map((s, idx) => ({
            id: crypto.randomUUID(),
            srNo: Number(s.srNo || idx + 1),
            sbNumber: String(s.sbNumber || '').trim(),
            sbDate: s.sbDate ? new Date(s.sbDate) : null,
            packages: s.packages !== undefined && s.packages !== null && String(s.packages).trim() !== '' ? String(s.packages).trim() : null,
            cartingWeight: s.cartingWeight !== undefined && s.cartingWeight !== null && String(s.cartingWeight).trim() !== '' ? String(s.cartingWeight).trim() : null,
            area: s.area ? String(s.area).trim() : null,
            cartingDate: s.cartingDate ? new Date(s.cartingDate) : null,
            stuffingDate: s.stuffingDate ? new Date(s.stuffingDate) : null,
            cargoDescription: s.cargoDescription ? String(s.cargoDescription).trim() : null,
            storageDays: Number(s.storageDays || 0) || 0,
            vehicleNumber: s.vehicleNumber ? String(s.vehicleNumber).trim().toUpperCase() : null,
            amount: Number(s.amount || 0) || 0,
        }));
    }
    static buildItemRecords(items, taxCalc, options) {
        const uppercaseDescriptions = options?.uppercaseDescriptions === true;
        const defaultHsn = options?.defaultHsn !== undefined ? options.defaultHsn : '996719';
        const clearanceLines = Array.isArray(taxCalc?.lineResults) ? taxCalc.lineResults : null;
        return items.map((item, idx) => {
            const clrLine = clearanceLines?.[idx];
            const lineQty = Number(item.quantity ?? 1);
            const lineRate = Number(item.rate || 0);
            const lineAmt = clrLine ? clrLine.amountInr : (lineQty * lineRate);
            const lineDisc = Number(item.discount || 0);
            const lineTaxable = clrLine ? clrLine.taxableValue : Math.max(0, lineAmt - lineDisc);
            const cgstRateLine = clrLine ? clrLine.cgstRate : taxCalc.cgstRate;
            const sgstRateLine = clrLine ? clrLine.sgstRate : taxCalc.sgstRate;
            const igstRateLine = clrLine ? clrLine.igstRate : taxCalc.igstRate;
            const cgstAmt = clrLine ? clrLine.cgstAmount : (taxCalc.isInterState ? 0 : Math.round(lineTaxable * (taxCalc.cgstRate / 100) * 100) / 100);
            const sgstAmt = clrLine ? clrLine.sgstAmount : (taxCalc.isInterState ? 0 : Math.round(lineTaxable * (taxCalc.sgstRate / 100) * 100) / 100);
            const igstAmt = clrLine ? clrLine.igstAmount : (taxCalc.isInterState ? Math.round(lineTaxable * (taxCalc.igstRate / 100) * 100) / 100 : 0);
            const totalAmt = clrLine ? clrLine.totalInr : (lineTaxable + cgstAmt + sgstAmt + igstAmt);
            const rawDesc = String(item.description || '').trim();
            const rawHsn = item.hsnSacCode !== undefined && item.hsnSacCode !== null ? String(item.hsnSacCode).trim() : '';
            const isStdHtPreset = uppercaseDescriptions && STANDARD_HT_OPTIONS_NORMALIZED.has(normalizeHtOptionKey(rawDesc));
            const finalDesc = isStdHtPreset && normalizeHtOptionKey(rawDesc) === 'PLUG IN CHARGES'
                ? 'PLUG IN CHARGES'
                : (uppercaseDescriptions ? rawDesc.toUpperCase() : rawDesc);
            return {
                id: crypto.randomUUID(),
                containerId: item.containerId || null,
                containerNumber: item.containerNumber || null,
                containerSize: item.containerSize || null,
                chargeMasterId: item.chargeMasterId || null,
                srNo: idx + 1,
                description: finalDesc,
                hsnSacCode: rawHsn || (isStdHtPreset ? '999799' : defaultHsn),
                quantity: lineQty,
                unit: item.unit || 'PER_CONTAINER',
                rate: lineRate,
                amount: lineAmt,
                discount: lineDisc,
                taxableValue: lineTaxable,
                cgstRate: cgstRateLine,
                cgstAmount: cgstAmt,
                sgstRate: sgstRateLine,
                sgstAmount: sgstAmt,
                igstRate: igstRateLine,
                igstAmount: igstAmt,
                totalAmount: totalAmt,
            };
        });
    }
    static async create(req, res) {
        try {
            const { billType = 'STANDARD', headerBillType, copyType, subtype, idempotencyKey: bodyIdempotencyKey, originalInvoiceId, originalInvoiceNumber, originalInvoiceDate, reasonForCredit, verificationToken, vesselVoyage, mblHbl, portOfLoading, portOfDischarge, fromCfs, toCfs, invoiceDate, dueDate, partyId, exporterId, exporterName, chaName, jobId, jobNumber, jobDate, shippingBills, sbNumbers, consigneeName, consigneeAddress, currency = 'INR', items = [], waraiVehicles = [], waraiInsertAfter, containers = [], discountAmount = 0, notes, remarks, terms, status = 'DRAFT', templateId = 'format-1', customCgstRate, customSgstRate, customIgstRate, customTotalGstRate, forceInterState, clearanceMeta, } = req.body;
            // 1. Concurrency & Retry Idempotency + Master Validation in parallel
            const rawKey = req.headers['idempotency-key'] || bodyIdempotencyKey;
            const idempotencyKey = typeof rawKey === 'string' && rawKey.trim().length > 0 ? rawKey.trim() : null;
            let effectivePartyId = partyId;
            const [idempotentMatch, preloadedParty, settings, exporterExists, jobRecord] = await Promise.all([
                idempotencyKey
                    ? prisma.invoice.findUnique({ where: { idempotencyKey }, select: { id: true } })
                    : Promise.resolve(null),
                effectivePartyId
                    ? prisma.party.findUnique({ where: { id: effectivePartyId } })
                    : Promise.resolve(null),
                prisma.companySettings.findUnique({ where: { id: 'default' } }),
                exporterId
                    ? prisma.exporter.findUnique({ where: { id: exporterId }, select: { id: true } })
                    : Promise.resolve(true),
                jobId
                    ? prisma.job.findUnique({ where: { id: jobId }, select: { id: true, jobNumber: true } })
                    : Promise.resolve(null),
            ]);
            if (idempotentMatch) {
                const existingInvoice = await prisma.invoice.findUnique({
                    where: { id: idempotentMatch.id },
                    include: {
                        party: { select: { id: true, legalName: true, gstin: true } },
                        job: { select: { id: true, jobNumber: true } },
                        containers: true,
                        items: { orderBy: { srNo: 'asc' } },
                        waraiVehicles: { orderBy: { srNo: 'asc' } },
                        payments: { orderBy: { paymentDate: 'desc' } },
                    },
                });
                if (existingInvoice) {
                    res.setHeader('Idempotent-Replay', 'true');
                    return res.status(200).json(enrichInvoiceWithMetadata(existingInvoice));
                }
            }
            let party = preloadedParty;
            if (!party && (req.body.billToName || req.body.customerName)) {
                const candidateName = String(req.body.billToName || req.body.customerName).trim();
                if (candidateName) {
                    let matchedParty = await prisma.party.findFirst({
                        where: {
                            OR: [
                                { legalName: { equals: candidateName, mode: 'insensitive' } },
                                { tradeName: { equals: candidateName, mode: 'insensitive' } },
                                ...(req.body.billToGstin && req.body.billToGstin !== 'URP' ? [{ gstin: req.body.billToGstin.trim().toUpperCase() }] : []),
                            ],
                        },
                    });
                    if (!matchedParty) {
                        const cleanGstin = (req.body.billToGstin && req.body.billToGstin.trim().toUpperCase()) || `URP${Date.now().toString().slice(-10)}`;
                        matchedParty = await prisma.party.create({
                            data: {
                                legalName: candidateName,
                                tradeName: candidateName,
                                gstin: cleanGstin,
                                registeredAddress: req.body.billToAddress || 'Navi Mumbai',
                                billingAddress: req.body.billToAddress || 'Navi Mumbai',
                                shippingAddress: req.body.billToAddress || 'Navi Mumbai',
                                state: req.body.billToState || 'Maharashtra',
                                stateCode: req.body.billToStateCode || '27',
                                city: 'Navi Mumbai',
                                pincode: '400614',
                                email: req.body.billToEmail ? String(req.body.billToEmail).trim() : null,
                            },
                        });
                    }
                    party = matchedParty;
                    effectivePartyId = matchedParty.id;
                }
            }
            if (!effectivePartyId || !party) {
                return res.status(partyId ? 404 : 400).json({
                    error: partyId ? 'Party not found' : 'Party is required to create an invoice',
                });
            }
            if (party.isActive === false) {
                return res.status(400).json({
                    error: `Company "${party.legalName}" is archived and cannot be used for new invoices. Restore it first or select an active party.`,
                });
            }
            if (exporterId && !exporterExists) {
                return res.status(400).json({ error: 'Selected exporter record was not found. Please reselect an exporter.' });
            }
            if (jobId && !jobRecord) {
                return res.status(400).json({ error: 'Selected job record was not found. Please reselect a valid job.' });
            }
            // Generate persistent secure verification token for QR code
            const token = verificationToken || crypto.randomBytes(16).toString('hex');
            // Calculate totals and taxes using Clearance engine or standard engine
            const isClearanceCreate = billType === 'CLEARANCE_BILL';
            const waraiRecords = normalizeWaraiVehicles(waraiVehicles);
            const parsedWaraiInsertAfter = waraiInsertAfter !== undefined && waraiInsertAfter !== null && waraiInsertAfter !== ''
                ? Math.max(0, Math.floor(Number(waraiInsertAfter)))
                : null;
            const calcInputItems = isClearanceCreate
                ? items
                : [...(Array.isArray(items) ? items : []), ...waraiRecords];
            const advanceReceivedVal = Number(clearanceMeta?.advanceReceived ?? req.body.advanceReceived ?? 0) || 0;
            const taxCalc = isClearanceCreate
                ? await CalculationService.calculateClearanceTaxes(calcInputItems, req.body.billToStateCode || party.stateCode || '27', advanceReceivedVal, {
                    customCgstRate: customCgstRate !== undefined ? Number(customCgstRate) : undefined,
                    customSgstRate: customSgstRate !== undefined ? Number(customSgstRate) : undefined,
                    customIgstRate: customIgstRate !== undefined ? Number(customIgstRate) : undefined,
                    customTotalGstRate: customTotalGstRate !== undefined ? Number(customTotalGstRate) : undefined,
                    forceInterState: typeof forceInterState === 'boolean' ? forceInterState : undefined,
                    manualRoundOff: clearanceMeta?.manualRoundOff !== undefined ? Number(clearanceMeta.manualRoundOff) : undefined,
                })
                : await CalculationService.calculateInvoiceTaxes(calcInputItems, party.stateCode, discountAmount, currency, {
                    customCgstRate: customCgstRate !== undefined ? Number(customCgstRate) : undefined,
                    customSgstRate: customSgstRate !== undefined ? Number(customSgstRate) : undefined,
                    customIgstRate: customIgstRate !== undefined ? Number(customIgstRate) : undefined,
                    customTotalGstRate: customTotalGstRate !== undefined ? Number(customTotalGstRate) : undefined,
                    forceInterState: typeof forceInterState === 'boolean' ? forceInterState : undefined,
                });
            // Persist template selection cleanly in notes metadata
            const cleanTemplate = ['format-1', 'format-2', 'format-3', 'format-4', 'format-5'].includes(templateId)
                ? templateId
                : 'format-1';
            let notesWithTemplate = notes
                ? (notes.includes('[TEMPLATE:') ? notes.replace(/\[TEMPLATE:format-[1-5]\]/, `[TEMPLATE:${cleanTemplate}]`) : `${notes}\n[TEMPLATE:${cleanTemplate}]`)
                : `[TEMPLATE:${cleanTemplate}]`;
            const cleanSubtype = normalizeHtSubtypeInput(subtype);
            if (cleanSubtype) {
                notesWithTemplate = /\[SUBTYPE:[A-Za-z_]+\]/i.test(notesWithTemplate)
                    ? notesWithTemplate.replace(/\[SUBTYPE:[A-Za-z_]+\]/i, `[SUBTYPE:${cleanSubtype}]`)
                    : `${notesWithTemplate}\n[SUBTYPE:${cleanSubtype}]`;
            }
            if (Array.isArray(shippingBills) && shippingBills.length > 50) {
                return res.status(400).json({ error: 'Maximum 50 shipping bill entries are allowed per invoice.' });
            }
            let effectiveSbNumbers = sbNumbers;
            if (Array.isArray(shippingBills) && shippingBills.length > 0) {
                const formattedSbs = shippingBills
                    .filter((s) => s && s.sbNumber && String(s.sbNumber).trim().length > 0)
                    .map((s) => {
                    const num = String(s.sbNumber).trim();
                    const dt = formatDotDate(s.sbDate);
                    return dt ? `${num} / ${dt}` : num;
                })
                    .join(', ');
                if (formattedSbs) {
                    effectiveSbNumbers = formattedSbs;
                }
                notesWithTemplate += `\n[SHIPPING_BILLS:${JSON.stringify(shippingBills)}]`;
            }
            if (chaName)
                notesWithTemplate += `\n[CHA:${String(chaName).trim()}]`;
            if (jobNumber)
                notesWithTemplate += `\n[JOB_NO:${String(jobNumber).trim()}]`;
            if (jobDate)
                notesWithTemplate += `\n[JOB_DATE:${String(jobDate).trim()}]`;
            if (exporterName)
                notesWithTemplate += `\n[EXPORTER_NAME:${String(exporterName).trim()}]`;
            if (isClearanceCreate && clearanceMeta && typeof clearanceMeta === 'object') {
                const enrichedClearanceMeta = {
                    ...clearanceMeta,
                    subtotalBeforeTax: taxCalc.subtotal,
                    taxableAmount: taxCalc.taxableAmount,
                    nonGstTotal: taxCalc.nonGstTotal,
                    cgstAmount: taxCalc.cgstAmount,
                    sgstAmount: taxCalc.sgstAmount,
                    igstAmount: taxCalc.igstAmount,
                    totalGst: taxCalc.totalGst,
                    totalInvoiceValue: taxCalc.grandTotal,
                    advanceReceived: taxCalc.advanceReceived,
                    roundOff: taxCalc.roundOff,
                    netPayable: taxCalc.netPayable,
                    reverseChargeTax: taxCalc.reverseChargeTax,
                    lineDetails: taxCalc.lineResults,
                };
                notesWithTemplate += `\n[CLEARANCE_META:${JSON.stringify(enrichedClearanceMeta)}]`;
            }
            if (Array.isArray(containers) && containers.length > 0) {
                const containerMeta = containers.map((c) => ({
                    containerNumber: String(c.containerNumber || '').trim().toUpperCase(),
                    workNumber: c.workNumber || '',
                    emptyOutDate: c.emptyOutDate || null,
                    loadedGr: c.loadedGr || '',
                    stuffingRelatedDate: c.stuffingRelatedDate || null,
                    logisticsService: c.logisticsService || '',
                    emptyInCfs: c.emptyInCfs || c.fromCfs || '',
                    emptyOutSfs: c.emptyOutSfs || c.emptyOutCfs || c.toCfs || '',
                    emptyOutCfs: c.emptyOutSfs || c.emptyOutCfs || c.toCfs || '',
                }));
                const hasAnyMeta = containerMeta.some((m) => m.workNumber || m.emptyOutDate || m.loadedGr || m.stuffingRelatedDate || m.logisticsService || m.emptyInCfs || m.emptyOutSfs || m.emptyOutCfs);
                if (hasAnyMeta) {
                    notesWithTemplate += `\n[CONTAINER_META:${JSON.stringify(containerMeta)}]`;
                }
            }
            const invDate = invoiceDate ? new Date(invoiceDate) : new Date();
            let requestedInvoiceNumber = (req.body.customInvoiceNumber || req.body.invoiceNumber ? String(req.body.customInvoiceNumber || req.body.invoiceNumber).trim() : '') || undefined;
            const isProformoCreate = billType === 'HT_BILL' && cleanSubtype === 'PERFORMO';
            const seqBillType = isProformoCreate ? 'PROFORMA' : billType;
            // Pre-build container, shipping bill & line-item batch payloads outside the database transaction
            const containerRecords = InvoiceController.buildContainerRecords(Array.isArray(containers) ? containers : []);
            const shippingBillRecords = InvoiceController.buildShippingBillRecords(Array.isArray(shippingBills) ? shippingBills : []);
            const itemRecords = InvoiceController.buildItemRecords(Array.isArray(items) ? items : [], taxCalc, {
                uppercaseDescriptions: billType === 'HT_BILL' && !isProformoCreate,
                defaultHsn: billType === 'HT_BILL' ? '' : '996719',
            });
            // Execute atomic transaction with bounded retry ONLY for invoiceNumber collisions (P2002)
            const maxAttempts = 5;
            let attempt = 0;
            let invoice = null;
            while (attempt < maxAttempts) {
                attempt++;
                try {
                    invoice = await prisma.$transaction(async (tx) => {
                        let invoiceNumber = requestedInvoiceNumber ? String(requestedInvoiceNumber).trim() : '';
                        // Check if a custom invoice number was requested
                        if (invoiceNumber) {
                            const existing = await tx.invoice.findUnique({
                                where: { invoiceNumber },
                                select: { id: true },
                            });
                            if (existing) {
                                const isStandardFormat = SequenceService.isManagedInvoiceNumber(seqBillType, invoiceNumber, invDate, settings);
                                if (isStandardFormat) {
                                    console.log(`[InvoiceController] Sequence number "${invoiceNumber}" already in use. Reallocating next available number...`);
                                    invoiceNumber = await SequenceService.getNextInvoiceNumber(tx, seqBillType, invDate, settings);
                                }
                                else {
                                    throw new Error(`Invoice number "${invoiceNumber}" is already in use by another invoice.`);
                                }
                            }
                            else {
                                await SequenceService.synchronizeSequenceIfHigher(tx, seqBillType, invoiceNumber, invDate, settings);
                            }
                        }
                        else {
                            invoiceNumber = await SequenceService.getNextInvoiceNumber(tx, seqBillType, invDate, settings);
                        }
                        // Atomic create (children inserted via createMany below to avoid N+1 nested queries)
                        const newInv = await tx.invoice.create({
                            data: {
                                idempotencyKey,
                                invoiceNumber,
                                billType,
                                headerBillType: headerBillType ? String(headerBillType).trim() : null,
                                copyType: copyType ? String(copyType).trim() : null,
                                originalInvoiceId: originalInvoiceId || null,
                                originalInvoiceNumber: originalInvoiceNumber || null,
                                originalInvoiceDate: originalInvoiceDate ? new Date(originalInvoiceDate) : null,
                                reasonForCredit: reasonForCredit || null,
                                verificationToken: token,
                                vesselVoyage: vesselVoyage || null,
                                mblHbl: mblHbl || null,
                                portOfLoading: portOfLoading || null,
                                portOfDischarge: portOfDischarge || null,
                                fromCfs: fromCfs || null,
                                toCfs: toCfs || null,
                                waraiInsertAfter: parsedWaraiInsertAfter,
                                invoiceDate: invDate,
                                dueDate: dueDate ? new Date(dueDate) : null,
                                partyId: effectivePartyId,
                                exporterId: exporterId || null,
                                jobId: jobId || null,
                                status,
                                currency: currency || 'INR',
                                billToName: req.body.billToName ? String(req.body.billToName).trim() : party.legalName,
                                billToGstin: req.body.billToGstin ? String(req.body.billToGstin).trim().toUpperCase() : party.gstin,
                                billToAddress: req.body.billToAddress !== undefined ? String(req.body.billToAddress).trim() : (party.billingAddress || party.registeredAddress || ''),
                                billToState: req.body.billToState ? String(req.body.billToState).trim() : party.state,
                                billToStateCode: req.body.billToStateCode ? String(req.body.billToStateCode).trim() : party.stateCode,
                                consigneeName,
                                consigneeAddress,
                                sbNumbers: effectiveSbNumbers,
                                subtotal: taxCalc.subtotal,
                                discountAmount: taxCalc.discountAmount,
                                taxableAmount: taxCalc.taxableAmount,
                                isInterState: taxCalc.isInterState,
                                cgstRate: taxCalc.cgstRate,
                                cgstAmount: taxCalc.cgstAmount,
                                sgstRate: taxCalc.sgstRate,
                                sgstAmount: taxCalc.sgstAmount,
                                igstRate: taxCalc.igstRate,
                                igstAmount: taxCalc.igstAmount,
                                totalGst: taxCalc.totalGst,
                                roundOff: taxCalc.roundOff,
                                grandTotal: taxCalc.grandTotal,
                                amountInWords: taxCalc.amountInWords,
                                paidAmount: isClearanceCreate ? (taxCalc.advanceReceived || 0) : 0,
                                balanceAmount: isClearanceCreate ? Math.max(0, taxCalc.netPayable ?? taxCalc.grandTotal) : taxCalc.grandTotal,
                                terms: billType === 'CREDIT_NOTE'
                                    ? (terms || '')
                                    : resolveStandardInvoiceTermsLines(terms || settings?.termsAndConditions).join('\n'),
                                remarks: remarks !== undefined && remarks !== null ? String(remarks) : null,
                                notes: notesWithTemplate || settings?.invoiceNotes,
                                finalizedAt: status === 'FINALIZED' ? new Date() : null,
                                finalizedBy: status === 'FINALIZED' ? req.user?.name : null,
                            },
                        });
                        if (containerRecords.length > 0) {
                            await tx.invoiceContainer.createMany({
                                data: containerRecords.map((c) => ({ ...c, invoiceId: newInv.id })),
                            });
                        }
                        if (shippingBillRecords.length > 0) {
                            await tx.invoiceShippingBill.createMany({
                                data: shippingBillRecords.map((sb) => ({ ...sb, invoiceId: newInv.id })),
                            });
                        }
                        if (itemRecords.length > 0) {
                            await tx.invoiceItem.createMany({
                                data: itemRecords.map((it) => ({ ...it, invoiceId: newInv.id })),
                            });
                        }
                        if (waraiRecords.length > 0) {
                            await tx.invoiceWaraiVehicle.createMany({
                                data: waraiRecords.map((w) => ({
                                    id: crypto.randomUUID(),
                                    invoiceId: newInv.id,
                                    ...w,
                                })),
                            });
                        }
                        // Atomic credit note adjustment on original invoice
                        if (originalInvoiceId && billType === 'CREDIT_NOTE') {
                            const origInv = await tx.invoice.findUnique({ where: { id: originalInvoiceId }, select: { id: true, balanceAmount: true } });
                            if (origInv) {
                                const adjustedBalance = Math.max(0, origInv.balanceAmount - taxCalc.grandTotal);
                                await tx.invoice.update({
                                    where: { id: originalInvoiceId },
                                    data: { balanceAmount: adjustedBalance },
                                });
                            }
                        }
                        return newInv;
                    }, {
                        maxWait: 10000,
                        timeout: 60000,
                    });
                    // Successfully committed transaction!
                    break;
                }
                catch (txErr) {
                    const target = Array.isArray(txErr.meta?.target)
                        ? txErr.meta.target.join(',')
                        : String(txErr.meta?.target || txErr.message || '');
                    if (txErr.code === 'P2002' && idempotencyKey && target.includes('idempotencyKey')) {
                        const replayed = await prisma.invoice.findUnique({
                            where: { idempotencyKey },
                            include: {
                                party: { select: { id: true, legalName: true, gstin: true } },
                                job: { select: { id: true, jobNumber: true } },
                                containers: { orderBy: { srNo: 'asc' } },
                                shippingBills: { orderBy: { srNo: 'asc' } },
                                items: { orderBy: { srNo: 'asc' } },
                                payments: { orderBy: { paymentDate: 'desc' } },
                            },
                        });
                        if (replayed) {
                            res.setHeader('Idempotent-Replay', 'true');
                            return res.status(200).json(enrichInvoiceWithMetadata(replayed));
                        }
                    }
                    const rawCode = String(txErr.meta?.code || '');
                    const msgText = String(txErr.message || '');
                    const isSequenceOrConcurrencyConflict = txErr.code === 'P2034' ||
                        (txErr.code === 'P2002' && (target.includes('invoiceNumber') || target.includes('InvoiceSequence'))) ||
                        (txErr.code === 'P2010' && ['23505', '40001', '40P01'].includes(rawCode)) ||
                        msgText.includes('Unique constraint failed on the fields: (`invoiceNumber`)') ||
                        msgText.includes('Unique constraint failed on the fields: (invoiceNumber)') ||
                        msgText.includes('InvoiceSequence_pkey') ||
                        msgText.includes('InvoiceSequence_prefix_financialYear_key');
                    const canReallocateNumber = !requestedInvoiceNumber ||
                        SequenceService.isManagedInvoiceNumber(seqBillType, requestedInvoiceNumber, invDate, settings);
                    if (isSequenceOrConcurrencyConflict && canReallocateNumber && attempt < maxAttempts) {
                        console.warn(`[InvoiceController] Transient sequence/concurrency conflict (${txErr.code || rawCode || 'conflict'}, attempt ${attempt}/${maxAttempts}). Retrying...`);
                        requestedInvoiceNumber = undefined;
                        await new Promise((r) => setTimeout(r, 40 * attempt + Math.floor(Math.random() * 30)));
                        continue;
                    }
                    throw txErr;
                }
            }
            // Assemble complete response in memory using persisted header + pre-generated UUID child records (avoids 4-5s post-TX re-fetch)
            invoice = {
                ...invoice,
                party: { id: party.id, legalName: party.legalName, gstin: party.gstin },
                job: jobRecord || null,
                containers: containerRecords.map((c) => ({ ...c, invoiceId: invoice.id })),
                shippingBills: shippingBillRecords.map((sb) => ({ ...sb, invoiceId: invoice.id })),
                items: itemRecords.map((it) => ({ ...it, invoiceId: invoice.id })),
                waraiVehicles: waraiRecords.map((w) => ({ ...w, invoiceId: invoice.id })),
            };
            // Background document archiving with checksum in durable storage
            setImmediate(async () => {
                try {
                    const pdfBuffer = await PDFService.generateInvoicePDF(invoice.id);
                    await DocumentService.saveInvoiceDocument(invoice.id, invoice.invoiceNumber, invoice.billType || 'STANDARD', pdfBuffer, { createdBy: req.user?.id, autoArchived: true });
                }
                catch (pdfErr) {
                    console.warn(`[DocumentService] Async PDF generation for ${invoice.invoiceNumber}:`, pdfErr);
                }
            });
            const sym = invoice.currency === 'USD' ? '$' : '₹';
            const docLabel = invoice.billType === 'CREDIT_NOTE' ? 'credit note' : 'invoice';
            await logAudit({
                action: 'CREATE',
                entityType: 'INVOICE',
                entityId: invoice.id,
                details: `Created ${docLabel} ${invoice.invoiceNumber} (${invoice.status}) for ${sym}${invoice.grandTotal}`,
                req,
            });
            invalidateDashboardCache();
            invalidateSuggestionsCache();
            return res.status(201).json(enrichInvoiceWithMetadata(invoice));
        }
        catch (err) {
            console.error('Invoice create error:', err);
            if (handleDatabaseError(res, err))
                return;
            const isTimeoutError = err.code === 'P2028' ||
                (typeof err.message === 'string' &&
                    (err.message.includes('Transaction already closed') ||
                        err.message.includes('expired transaction')));
            if (isTimeoutError) {
                return res.status(504).json({
                    error: 'Database transaction timed out while saving the invoice. Please check the Invoices list to confirm whether it was saved, or click Save/Generate again to retry safely.',
                });
            }
            const isUniqueError = err.code === 'P2002' ||
                (typeof err.message === 'string' && err.message.includes('Unique constraint failed'));
            const userFriendlyMessage = isUniqueError
                ? 'Could not allocate a unique invoice number due to concurrent submissions. Please try again.'
                : (err.message || 'Failed to create invoice. Please check the provided details and try again.');
            return res.status(400).json({ error: userFriendlyMessage });
        }
    }
    static async update(req, res) {
        try {
            const { id } = req.params;
            const existing = await prisma.invoice.findUnique({
                where: { id },
                include: {
                    items: { orderBy: { srNo: 'asc' } },
                    containers: { orderBy: { srNo: 'asc' } },
                    shippingBills: { orderBy: { srNo: 'asc' } },
                    waraiVehicles: { orderBy: { srNo: 'asc' } },
                },
            });
            if (!existing)
                return res.status(404).json({ error: 'Invoice not found' });
            if (existing.status === 'CANCELLED') {
                return res.status(400).json({
                    error: `Invoice ${existing.invoiceNumber} has been cancelled/voided and cannot be edited.`,
                });
            }
            // If finalized and user is not admin, prevent modifying financial lines
            if (existing.status === 'FINALIZED' && req.user?.role !== 'ADMIN') {
                return res.status(403).json({ error: 'Finalized invoices cannot be modified without Admin authorization.' });
            }
            const { invoiceNumber: incomingInvoiceNumber, customInvoiceNumber: incomingCustomInvoiceNumber, invoiceNumberCorrectionReason, confirmInvoiceNumberChange, invoiceDate, dueDate, partyId, exporterId, jobId, exporterName, jobNumber, jobDate, shippingBills, chaName, sbNumbers, subtype, billToName, billToAddress, billToGstin, billToState, billToStateCode, consigneeName, consigneeAddress, fromCfs, toCfs, vesselVoyage, headerBillType, copyType, mblHbl, portOfLoading, portOfDischarge, reasonForCredit, currency, items, waraiVehicles, waraiInsertAfter, containers, discountAmount, notes, remarks, terms, status, templateId, customCgstRate, customSgstRate, customIgstRate, customTotalGstRate, forceInterState, clearanceMeta, } = req.body;
            const requestedManualNumberRaw = incomingCustomInvoiceNumber !== undefined
                ? incomingCustomInvoiceNumber
                : incomingInvoiceNumber;
            const wantsNumberChange = requestedManualNumberRaw !== undefined &&
                String(requestedManualNumberRaw ?? '').trim() !== existing.invoiceNumber;
            let validatedNewNumber = null;
            let existingDocCountBefore = 0;
            let requiresControlledCorrection = false;
            if (wantsNumberChange) {
                if (req.user?.role !== 'ADMIN') {
                    return res.status(403).json({
                        error: 'Only an authorized Administrator can manually change an invoice number.',
                    });
                }
                const check = validateManualInvoiceNumber(requestedManualNumberRaw);
                if (!check.ok) {
                    return res.status(400).json({ error: check.error });
                }
                validatedNewNumber = check.value;
                const dupInv = await prisma.invoice.findFirst({
                    where: {
                        id: { not: id },
                        invoiceNumber: { equals: validatedNewNumber, mode: 'insensitive' },
                    },
                    select: { id: true, invoiceNumber: true },
                });
                if (dupInv) {
                    return res.status(409).json({
                        error: `Invoice number "${validatedNewNumber}" is already in use by another invoice (${dupInv.invoiceNumber}).`,
                    });
                }
                existingDocCountBefore = await prisma.document.count({
                    where: { entityType: 'INVOICE', entityId: id, documentType: 'INVOICE_PDF' },
                });
                requiresControlledCorrection = existing.status !== 'DRAFT' || existingDocCountBefore > 0;
                if (requiresControlledCorrection) {
                    const reasonClean = String(invoiceNumberCorrectionReason || '').trim();
                    if (!confirmInvoiceNumberChange || reasonClean.length < 3) {
                        return res.status(400).json({
                            error: `Changing the invoice number of a ${existing.status === 'DRAFT' ? 'previously generated' : 'finalized'} bill requires explicit confirmation and a correction reason (at least 3 characters). Use "Edit Invoice Number" to complete the audited correction.`,
                            requiresControlledCorrection: true,
                        });
                    }
                }
            }
            const targetParty = partyId !== undefined && partyId !== existing.partyId && partyId
                ? await prisma.party.findUnique({ where: { id: partyId }, select: { id: true, stateCode: true } })
                : null;
            const partyStateCode = billToStateCode || targetParty?.stateCode || existing.billToStateCode;
            const activeCurrency = currency !== undefined ? currency : (existing.currency || 'INR');
            let activeNotes = notes !== undefined ? notes : existing.notes;
            if (templateId && ['format-1', 'format-2', 'format-3', 'format-4', 'format-5'].includes(templateId)) {
                if (activeNotes && activeNotes.includes('[TEMPLATE:')) {
                    activeNotes = activeNotes.replace(/\[TEMPLATE:format-[1-5]\]/, `[TEMPLATE:${templateId}]`);
                }
                else if (activeNotes) {
                    activeNotes = `${activeNotes}\n[TEMPLATE:${templateId}]`;
                }
                else {
                    activeNotes = `[TEMPLATE:${templateId}]`;
                }
            }
            if (shippingBills !== undefined) {
                if (Array.isArray(shippingBills) && shippingBills.length > 50) {
                    return res.status(400).json({ error: 'Maximum 50 shipping bill entries are allowed per invoice.' });
                }
                if (activeNotes) {
                    activeNotes = activeNotes.replace(/\n?\[SHIPPING_BILLS:[\s\S]*?\]/g, '').trim();
                }
                if (Array.isArray(shippingBills) && shippingBills.length > 0) {
                    activeNotes = activeNotes ? `${activeNotes}\n[SHIPPING_BILLS:${JSON.stringify(shippingBills)}]` : `[SHIPPING_BILLS:${JSON.stringify(shippingBills)}]`;
                }
            }
            if (chaName !== undefined) {
                if (activeNotes) {
                    activeNotes = activeNotes.replace(/\n?\[CHA:[^\]]*\]/g, '').trim();
                }
                if (chaName && String(chaName).trim()) {
                    activeNotes = activeNotes ? `${activeNotes}\n[CHA:${String(chaName).trim()}]` : `[CHA:${String(chaName).trim()}]`;
                }
            }
            if (jobNumber !== undefined) {
                if (activeNotes) {
                    activeNotes = activeNotes.replace(/\n?\[JOB_NO:[^\]]*\]/g, '').trim();
                }
                if (jobNumber && String(jobNumber).trim()) {
                    activeNotes = activeNotes ? `${activeNotes}\n[JOB_NO:${String(jobNumber).trim()}]` : `[JOB_NO:${String(jobNumber).trim()}]`;
                }
            }
            if (jobDate !== undefined) {
                if (activeNotes) {
                    activeNotes = activeNotes.replace(/\n?\[JOB_DATE:[^\]]*\]/g, '').trim();
                }
                if (jobDate && String(jobDate).trim()) {
                    activeNotes = activeNotes ? `${activeNotes}\n[JOB_DATE:${String(jobDate).trim()}]` : `[JOB_DATE:${String(jobDate).trim()}]`;
                }
            }
            if (exporterName !== undefined) {
                if (activeNotes) {
                    activeNotes = activeNotes.replace(/\n?\[EXPORTER_NAME:[^\]]*\]/g, '').trim();
                }
                if (exporterName && String(exporterName).trim()) {
                    activeNotes = activeNotes ? `${activeNotes}\n[EXPORTER_NAME:${String(exporterName).trim()}]` : `[EXPORTER_NAME:${String(exporterName).trim()}]`;
                }
            }
            if (containers !== undefined) {
                if (activeNotes) {
                    activeNotes = activeNotes.replace(/\n?\[CONTAINER_META:\[.*?\]\]/gs, '').trim();
                }
                if (Array.isArray(containers) && containers.length > 0) {
                    const containerMeta = containers.map((c) => ({
                        containerNumber: String(c.containerNumber || '').trim().toUpperCase(),
                        workNumber: c.workNumber || '',
                        emptyOutDate: c.emptyOutDate || null,
                        loadedGr: c.loadedGr || '',
                        stuffingRelatedDate: c.stuffingRelatedDate || null,
                        logisticsService: c.logisticsService || '',
                        emptyInCfs: c.emptyInCfs || c.fromCfs || '',
                        emptyOutSfs: c.emptyOutSfs || c.emptyOutCfs || c.toCfs || '',
                        emptyOutCfs: c.emptyOutSfs || c.emptyOutCfs || c.toCfs || '',
                    }));
                    const hasAnyMeta = containerMeta.some((m) => m.workNumber || m.emptyOutDate || m.loadedGr || m.stuffingRelatedDate || m.logisticsService || m.emptyInCfs || m.emptyOutSfs || m.emptyOutCfs);
                    if (hasAnyMeta) {
                        activeNotes = activeNotes ? `${activeNotes}\n[CONTAINER_META:${JSON.stringify(containerMeta)}]` : `[CONTAINER_META:${JSON.stringify(containerMeta)}]`;
                    }
                }
            }
            if (subtype !== undefined) {
                const cleanSubtype = normalizeHtSubtypeInput(subtype);
                if (cleanSubtype) {
                    if (activeNotes && /\[SUBTYPE:[A-Za-z_]+\]/i.test(activeNotes)) {
                        activeNotes = activeNotes.replace(/\[SUBTYPE:[A-Za-z_]+\]/i, `[SUBTYPE:${cleanSubtype}]`);
                    }
                    else if (activeNotes) {
                        activeNotes = `${activeNotes}\n[SUBTYPE:${cleanSubtype}]`;
                    }
                    else {
                        activeNotes = `[SUBTYPE:${cleanSubtype}]`;
                    }
                }
            }
            let effectiveSbNumbers = sbNumbers !== undefined ? sbNumbers : existing.sbNumbers;
            if (Array.isArray(shippingBills) && shippingBills.length > 0) {
                const formattedSbs = shippingBills
                    .filter((s) => s && s.sbNumber && String(s.sbNumber).trim().length > 0)
                    .map((s) => {
                    const num = String(s.sbNumber).trim();
                    const dt = formatDotDate(s.sbDate);
                    return dt ? `${num} / ${dt}` : num;
                })
                    .join(', ');
                if (formattedSbs) {
                    effectiveSbNumbers = formattedSbs;
                }
            }
            let updateData = {
                ...(validatedNewNumber ? { invoiceNumber: validatedNewNumber } : {}),
                invoiceDate: invoiceDate ? new Date(invoiceDate) : existing.invoiceDate,
                dueDate: dueDate ? new Date(dueDate) : existing.dueDate,
                exporterId: exporterId !== undefined ? exporterId : existing.exporterId,
                partyId: partyId !== undefined ? partyId : existing.partyId,
                jobId: jobId !== undefined ? jobId : existing.jobId,
                billToName: billToName !== undefined ? billToName : existing.billToName,
                billToAddress: billToAddress !== undefined ? billToAddress : existing.billToAddress,
                billToGstin: billToGstin !== undefined ? billToGstin : existing.billToGstin,
                billToState: billToState !== undefined ? billToState : existing.billToState,
                billToStateCode: billToStateCode !== undefined ? billToStateCode : existing.billToStateCode,
                sbNumbers: effectiveSbNumbers,
                consigneeName: consigneeName !== undefined ? consigneeName : existing.consigneeName,
                consigneeAddress: consigneeAddress !== undefined ? consigneeAddress : existing.consigneeAddress,
                fromCfs: fromCfs !== undefined ? fromCfs : existing.fromCfs,
                toCfs: toCfs !== undefined ? toCfs : existing.toCfs,
                vesselVoyage: vesselVoyage !== undefined ? vesselVoyage : existing.vesselVoyage,
                headerBillType: headerBillType !== undefined ? (headerBillType ? String(headerBillType).trim() : null) : existing.headerBillType,
                copyType: copyType !== undefined ? (copyType ? String(copyType).trim() : null) : existing.copyType,
                mblHbl: mblHbl !== undefined ? mblHbl : existing.mblHbl,
                portOfLoading: portOfLoading !== undefined ? portOfLoading : existing.portOfLoading,
                portOfDischarge: portOfDischarge !== undefined ? portOfDischarge : existing.portOfDischarge,
                reasonForCredit: reasonForCredit !== undefined ? reasonForCredit : existing.reasonForCredit,
                notes: activeNotes,
                remarks: remarks !== undefined ? (remarks === null ? null : String(remarks)) : existing.remarks,
                terms: terms !== undefined ? terms : existing.terms,
                status: status !== undefined ? status : existing.status,
            };
            if (currency !== undefined) {
                updateData.currency = currency;
            }
            if (waraiInsertAfter !== undefined) {
                updateData.waraiInsertAfter =
                    waraiInsertAfter === null || waraiInsertAfter === ''
                        ? null
                        : Math.max(0, Math.floor(Number(waraiInsertAfter)));
            }
            const normalizedWaraiUpdate = waraiVehicles !== undefined ? normalizeWaraiVehicles(waraiVehicles) : null;
            const effectiveItemsForCalc = items && Array.isArray(items) ? items : (existing.items || []);
            const effectiveWaraiForCalc = normalizedWaraiUpdate !== null ? normalizedWaraiUpdate : (existing.waraiVehicles || []);
            let taxCalc = null;
            const isClearanceUpd = existing.billType === 'CLEARANCE_BILL';
            if ((items && Array.isArray(items)) || normalizedWaraiUpdate !== null) {
                const advVal = Number(clearanceMeta?.advanceReceived ?? req.body.advanceReceived ?? 0) || 0;
                const calcInput = isClearanceUpd ? effectiveItemsForCalc : [...effectiveItemsForCalc, ...effectiveWaraiForCalc];
                taxCalc = isClearanceUpd
                    ? await CalculationService.calculateClearanceTaxes(calcInput, billToStateCode || partyStateCode, advVal, {
                        customCgstRate: customCgstRate !== undefined ? Number(customCgstRate) : undefined,
                        customSgstRate: customSgstRate !== undefined ? Number(customSgstRate) : undefined,
                        customIgstRate: customIgstRate !== undefined ? Number(customIgstRate) : undefined,
                        customTotalGstRate: customTotalGstRate !== undefined ? Number(customTotalGstRate) : undefined,
                        forceInterState: typeof forceInterState === 'boolean' ? forceInterState : undefined,
                        manualRoundOff: clearanceMeta?.manualRoundOff !== undefined ? Number(clearanceMeta.manualRoundOff) : undefined,
                    })
                    : await CalculationService.calculateInvoiceTaxes(calcInput, partyStateCode, discountAmount !== undefined ? discountAmount : existing.discountAmount, activeCurrency, {
                        customCgstRate: customCgstRate !== undefined ? Number(customCgstRate) : undefined,
                        customSgstRate: customSgstRate !== undefined ? Number(customSgstRate) : undefined,
                        customIgstRate: customIgstRate !== undefined ? Number(customIgstRate) : undefined,
                        customTotalGstRate: customTotalGstRate !== undefined ? Number(customTotalGstRate) : undefined,
                        forceInterState: typeof forceInterState === 'boolean' ? forceInterState : undefined,
                    });
                const updatedPaidAmt = isClearanceUpd
                    ? (clearanceMeta?.advanceReceived !== undefined || req.body.advanceReceived !== undefined ? taxCalc.advanceReceived : existing.paidAmount)
                    : existing.paidAmount;
                updateData = {
                    ...updateData,
                    subtotal: taxCalc.subtotal,
                    discountAmount: taxCalc.discountAmount,
                    taxableAmount: taxCalc.taxableAmount,
                    isInterState: taxCalc.isInterState,
                    cgstRate: taxCalc.cgstRate,
                    cgstAmount: taxCalc.cgstAmount,
                    sgstRate: taxCalc.sgstRate,
                    sgstAmount: taxCalc.sgstAmount,
                    igstRate: taxCalc.igstRate,
                    igstAmount: taxCalc.igstAmount,
                    totalGst: taxCalc.totalGst,
                    roundOff: taxCalc.roundOff,
                    grandTotal: taxCalc.grandTotal,
                    paidAmount: updatedPaidAmt,
                    amountInWords: taxCalc.amountInWords,
                    balanceAmount: isClearanceUpd
                        ? Math.max(0, taxCalc.grandTotal - updatedPaidAmt)
                        : Math.max(0, taxCalc.grandTotal - existing.paidAmount),
                };
            }
            if (isClearanceUpd && clearanceMeta && typeof clearanceMeta === 'object') {
                const cleaned = stripClearanceMetaTag(updateData.notes || existing.notes || '');
                const enrichedClearanceMeta = {
                    ...clearanceMeta,
                    ...(taxCalc
                        ? {
                            subtotalBeforeTax: taxCalc.subtotal,
                            taxableAmount: taxCalc.taxableAmount,
                            nonGstTotal: taxCalc.nonGstTotal,
                            cgstAmount: taxCalc.cgstAmount,
                            sgstAmount: taxCalc.sgstAmount,
                            igstAmount: taxCalc.igstAmount,
                            totalGst: taxCalc.totalGst,
                            totalInvoiceValue: taxCalc.grandTotal,
                            advanceReceived: taxCalc.advanceReceived,
                            roundOff: taxCalc.roundOff,
                            netPayable: taxCalc.netPayable,
                            reverseChargeTax: taxCalc.reverseChargeTax,
                            lineDetails: taxCalc.lineResults,
                        }
                        : {}),
                };
                updateData.notes = cleaned ? `${cleaned}\n[CLEARANCE_META:${JSON.stringify(enrichedClearanceMeta)}]` : `[CLEARANCE_META:${JSON.stringify(enrichedClearanceMeta)}]`;
            }
            const isRegularHtUpdate = existing.billType === 'HT_BILL' &&
                !isProformoSubtypeToken(subtype) &&
                !(/\[SUBTYPE:(PROFORMA|PROFORMO|PERFORMO)\]/i.test(activeNotes || ''));
            // Pre-build child records outside transaction so update stays compact and fast
            const itemRecords = (items && Array.isArray(items) && taxCalc)
                ? InvoiceController.buildItemRecords(items, taxCalc, {
                    uppercaseDescriptions: isRegularHtUpdate,
                    defaultHsn: existing.billType === 'HT_BILL' ? '' : '996719',
                })
                : null;
            const containerRecords = (containers && Array.isArray(containers))
                ? InvoiceController.buildContainerRecords(containers)
                : null;
            const shippingBillRecords = (shippingBills !== undefined && Array.isArray(shippingBills))
                ? InvoiceController.buildShippingBillRecords(shippingBills)
                : null;
            // Atomically update invoice header, replace items and containers in a single batch transaction
            const updatedHeader = await prisma.$transaction(async (tx) => {
                if (itemRecords) {
                    await tx.invoiceItem.deleteMany({ where: { invoiceId: id } });
                    if (itemRecords.length > 0) {
                        await tx.invoiceItem.createMany({
                            data: itemRecords.map((it) => ({ ...it, invoiceId: id })),
                        });
                    }
                }
                if (containerRecords) {
                    await tx.invoiceContainer.deleteMany({ where: { invoiceId: id } });
                    if (containerRecords.length > 0) {
                        await tx.invoiceContainer.createMany({
                            data: containerRecords.map((c) => ({ ...c, invoiceId: id })),
                        });
                    }
                }
                if (shippingBillRecords) {
                    await tx.invoiceShippingBill.deleteMany({ where: { invoiceId: id } });
                    if (shippingBillRecords.length > 0) {
                        await tx.invoiceShippingBill.createMany({
                            data: shippingBillRecords.map((sb) => ({ ...sb, invoiceId: id })),
                        });
                    }
                }
                if (normalizedWaraiUpdate !== null) {
                    await tx.invoiceWaraiVehicle.deleteMany({ where: { invoiceId: id } });
                    if (normalizedWaraiUpdate.length > 0) {
                        await tx.invoiceWaraiVehicle.createMany({
                            data: normalizedWaraiUpdate.map((w) => ({
                                id: crypto.randomUUID(),
                                invoiceId: id,
                                ...w,
                            })),
                        });
                    }
                }
                return tx.invoice.update({
                    where: { id },
                    data: updateData,
                });
            }, {
                maxWait: 10000,
                timeout: 60000,
            });
            if (validatedNewNumber) {
                try {
                    const settingsSync = await prisma.companySettings.findUnique({ where: { id: 'default' } });
                    const effectiveSub = subtype !== undefined
                        ? normalizeHtSubtypeInput(subtype)
                        : (enrichInvoiceWithMetadata({ ...existing, notes: activeNotes }).subtype || '');
                    const seqType = existing.billType === 'HT_BILL' && isProformoSubtypeToken(effectiveSub)
                        ? 'PROFORMA'
                        : (existing.billType || 'TAX_INVOICE');
                    await prisma.$transaction(async (tx) => {
                        await SequenceService.synchronizeSequenceIfHigher(tx, seqType, validatedNewNumber, updateData.invoiceDate || existing.invoiceDate, settingsSync);
                    }, { maxWait: 10000, timeout: 15000 });
                }
                catch (seqErr) {
                    console.warn('[SequenceService] Post-update sequence reconcile note:', seqErr);
                }
            }
            const updated = {
                ...updatedHeader,
                items: itemRecords ? itemRecords.map((it) => ({ ...it, invoiceId: id })) : existing.items,
                containers: containerRecords ? containerRecords.map((c) => ({ ...c, invoiceId: id })) : existing.containers,
                shippingBills: shippingBillRecords ? shippingBillRecords.map((sb) => ({ ...sb, invoiceId: id })) : existing.shippingBills,
                waraiVehicles: normalizedWaraiUpdate !== null
                    ? normalizedWaraiUpdate.map((w) => ({ ...w, invoiceId: id }))
                    : existing.waraiVehicles,
            };
            let supersededCount = 0;
            let pdfRegenerated = false;
            if (validatedNewNumber) {
                const corrReason = String(invoiceNumberCorrectionReason || '').trim() || 'Admin manual invoice number correction';
                try {
                    if (existingDocCountBefore > 0) {
                        supersededCount = await DocumentService.markInvoiceDocumentsSuperseded(id, {
                            previousInvoiceNumber: existing.invoiceNumber,
                            replacementInvoiceNumber: validatedNewNumber,
                            reason: corrReason,
                            correctedBy: req.user?.name || req.user?.email || 'Admin',
                        });
                    }
                    const pdfBuffer = await PDFService.generateInvoicePDF(updated.id);
                    await DocumentService.saveInvoiceDocument(updated.id, updated.invoiceNumber, updated.billType || 'STANDARD', pdfBuffer, {
                        updatedBy: req.user?.id,
                        correctedFrom: existing.invoiceNumber,
                        correctionReason: corrReason,
                        isCorrectedRevision: true,
                    });
                    pdfRegenerated = true;
                }
                catch (pdfErr) {
                    console.warn(`[DocumentService] Sync PDF update for corrected ${updated.invoiceNumber}:`, pdfErr);
                }
                await logAudit({
                    action: 'CORRECT_INVOICE_NUMBER',
                    entityType: 'INVOICE',
                    entityId: id,
                    details: `Corrected invoice number from "${existing.invoiceNumber}" to "${validatedNewNumber}" (${existing.status}). Superseded docs: ${supersededCount}. Reason: ${corrReason}`,
                    oldValues: { invoiceNumber: existing.invoiceNumber, status: existing.status },
                    newValues: { invoiceNumber: validatedNewNumber, reason: corrReason, supersededDocumentCount: supersededCount, pdfRegenerated },
                    req,
                });
            }
            else {
                // Background document re-archiving with checksum in durable storage
                setImmediate(async () => {
                    try {
                        const pdfBuffer = await PDFService.generateInvoicePDF(updated.id);
                        await DocumentService.saveInvoiceDocument(updated.id, updated.invoiceNumber, updated.billType || 'STANDARD', pdfBuffer, { updatedBy: req.user?.id, autoUpdated: true });
                    }
                    catch (pdfErr) {
                        console.warn(`[DocumentService] Async PDF update for ${updated.invoiceNumber}:`, pdfErr);
                    }
                });
            }
            await logAudit({
                action: 'UPDATE',
                entityType: 'INVOICE',
                entityId: id,
                details: `Updated invoice ${updated.invoiceNumber}`,
                oldValues: existing,
                newValues: updated,
                req,
            });
            invalidateDashboardCache();
            invalidateSuggestionsCache();
            const documents = await DocumentService.listInvoiceDocuments(id);
            return res.json({
                ...enrichInvoiceWithMetadata(updated),
                documents,
                ...(validatedNewNumber ? { previousInvoiceNumber: existing.invoiceNumber, supersededCount, pdfRegenerated } : {}),
            });
        }
        catch (err) {
            if (err?.statusCode === 409) {
                return res.status(409).json({ error: err.message });
            }
            if (err?.code === 'P2002') {
                return res.status(409).json({ error: 'That invoice number is already used by another invoice. Please choose a unique number.' });
            }
            if (handleDatabaseError(res, err))
                return;
            const isTimeoutError = err.code === 'P2028' ||
                (typeof err.message === 'string' &&
                    (err.message.includes('Transaction already closed') ||
                        err.message.includes('expired transaction')));
            if (isTimeoutError) {
                return res.status(504).json({
                    error: 'Database transaction timed out while updating the invoice. Please refresh and retry safely.',
                });
            }
            return res.status(500).json({ error: err.message });
        }
    }
    /**
     * Controlled Admin-only manual invoice number correction for ANY supported bill type (including finalized/printed).
     * Preserves all UUID relations (payments, party, exporter, job, QR verificationToken) and marks prior PDFs as superseded.
     */
    static async correctNumber(req, res) {
        try {
            if (req.user?.role !== 'ADMIN') {
                return res.status(403).json({
                    error: 'Only an authorized Administrator can manually change an invoice number.',
                });
            }
            const { id } = req.params;
            const { newInvoiceNumber, reason, confirmCorrection } = req.body || {};
            const existing = await prisma.invoice.findUnique({
                where: { id },
                include: {
                    items: { orderBy: { srNo: 'asc' } },
                    containers: { orderBy: { srNo: 'asc' } },
                    shippingBills: { orderBy: { srNo: 'asc' } },
                    waraiVehicles: { orderBy: { srNo: 'asc' } },
                    payments: { orderBy: { paymentDate: 'desc' } },
                },
            });
            if (!existing)
                return res.status(404).json({ error: 'Invoice not found.' });
            if (existing.status === 'CANCELLED') {
                return res.status(400).json({
                    error: `Invoice ${existing.invoiceNumber} is cancelled/voided. Restore it first before correcting its invoice number.`,
                });
            }
            const check = validateManualInvoiceNumber(newInvoiceNumber);
            if (!check.ok) {
                return res.status(400).json({ error: check.error });
            }
            const nextNo = check.value;
            const previousNo = existing.invoiceNumber;
            if (nextNo === previousNo) {
                return res.status(400).json({ error: 'New invoice number must be different from the current invoice number.' });
            }
            const existingDocCount = await prisma.document.count({
                where: { entityType: 'INVOICE', entityId: id, documentType: 'INVOICE_PDF' },
            });
            const requiresConfirmation = existing.status !== 'DRAFT' || existingDocCount > 0;
            const reasonClean = String(reason || '').trim();
            if (requiresConfirmation && (!confirmCorrection || reasonClean.length < 3)) {
                return res.status(400).json({
                    error: `Correcting a ${existing.status === 'DRAFT' ? 'previously generated' : 'finalized'} invoice number requires explicit confirmation and a correction reason (minimum 3 characters).`,
                    requiresConfirmation: true,
                });
            }
            const effectiveReason = reasonClean || 'Admin manual invoice number correction';
            // Ensure Credit Notes referencing this invoice are flagged in audit/advisory without silently altering issued docs
            const linkedCreditNotes = await prisma.invoice.findMany({
                where: { originalInvoiceId: id },
                select: { id: true, invoiceNumber: true, status: true },
            });
            // Case-insensitive duplicate check before updating (DB unique index enforces exact concurrency safety)
            const dupOutside = await prisma.invoice.findFirst({
                where: {
                    id: { not: id },
                    invoiceNumber: { equals: nextNo, mode: 'insensitive' },
                },
                select: { id: true, invoiceNumber: true },
            });
            if (dupOutside) {
                return res.status(409).json({
                    error: `Invoice number "${nextNo}" is already used by another invoice (${dupOutside.invoiceNumber}).`,
                });
            }
            const settingsOutside = await prisma.companySettings.findUnique({ where: { id: 'default' } });
            const meta = enrichInvoiceWithMetadata({ ...existing });
            const seqType = existing.billType === 'HT_BILL' && isProformoSubtypeToken(meta.subtype)
                ? 'PROFORMA'
                : (existing.billType || 'TAX_INVOICE');
            // Single fast atomic update (avoids Neon PgBouncer interactive-transaction timeouts)
            const updatedHeader = await prisma.invoice.update({
                where: { id },
                data: { invoiceNumber: nextNo },
            });
            try {
                await prisma.$transaction(async (tx) => {
                    await SequenceService.synchronizeSequenceIfHigher(tx, seqType, nextNo, existing.invoiceDate, settingsOutside);
                }, { maxWait: 10000, timeout: 15000 });
            }
            catch (seqErr) {
                console.warn('[SequenceService] Post-correction sequence reconcile note:', seqErr);
            }
            // Mark previous PDF Document rows superseded (preserving files & DB rows as historical evidence!)
            let supersededCount = 0;
            if (existingDocCount > 0) {
                supersededCount = await DocumentService.markInvoiceDocumentsSuperseded(id, {
                    previousInvoiceNumber: previousNo,
                    replacementInvoiceNumber: nextNo,
                    reason: effectiveReason,
                    correctedBy: req.user?.name || req.user?.email || 'Admin',
                });
            }
            // Regenerate fresh PDF synchronously with corrected invoice number (no auto email/WhatsApp resend!)
            let pdfRegenerated = false;
            try {
                const pdfBuffer = await PDFService.generateInvoicePDF(id);
                await DocumentService.saveInvoiceDocument(id, nextNo, existing.billType || 'STANDARD', pdfBuffer, {
                    correctedFrom: previousNo,
                    correctionReason: effectiveReason,
                    correctedBy: req.user?.name || req.user?.email || 'Admin',
                    isCorrectedRevision: true,
                });
                pdfRegenerated = true;
            }
            catch (pdfErr) {
                console.warn(`[DocumentService] Sync PDF regeneration failed for ${nextNo}:`, pdfErr);
            }
            await logAudit({
                action: 'CORRECT_INVOICE_NUMBER',
                entityType: 'INVOICE',
                entityId: id,
                details: `Corrected invoice number from "${previousNo}" to "${nextNo}" (${existing.status}). Superseded docs: ${supersededCount}. PDF regenerated: ${pdfRegenerated}. Reason: ${effectiveReason}`,
                oldValues: { invoiceNumber: previousNo, status: existing.status, grandTotal: existing.grandTotal },
                newValues: {
                    invoiceNumber: nextNo,
                    reason: effectiveReason,
                    supersededDocumentCount: supersededCount,
                    pdfRegenerated,
                    linkedCreditNotes: linkedCreditNotes.map((c) => c.invoiceNumber),
                    timestamp: new Date().toISOString(),
                },
                req,
            });
            invalidateDashboardCache();
            invalidateSuggestionsCache();
            const fullUpdated = await prisma.invoice.findUnique({
                where: { id },
                include: {
                    party: true,
                    exporter: true,
                    job: true,
                    containers: { orderBy: { srNo: 'asc' } },
                    shippingBills: { orderBy: { srNo: 'asc' } },
                    items: { orderBy: { srNo: 'asc' } },
                    waraiVehicles: { orderBy: { srNo: 'asc' } },
                    payments: { orderBy: { paymentDate: 'desc' } },
                    whatsAppMessages: { orderBy: { sentAt: 'desc' } },
                },
            });
            const documents = await DocumentService.listInvoiceDocuments(id);
            return res.json({
                success: true,
                previousInvoiceNumber: previousNo,
                invoiceNumber: updatedHeader.invoiceNumber,
                supersededDocumentCount: supersededCount,
                pdfRegenerated,
                linkedCreditNoteWarning: linkedCreditNotes.length > 0
                    ? `${linkedCreditNotes.length} linked Credit Note(s) (${linkedCreditNotes.map((c) => c.invoiceNumber).join(', ')}) retain their original statutory reference number snapshot. Review manually if a GST credit-note revision is required.`
                    : null,
                invoice: { ...enrichInvoiceWithMetadata(fullUpdated || updatedHeader), documents },
            });
        }
        catch (err) {
            if (err?.statusCode === 409) {
                return res.status(409).json({ error: err.message });
            }
            if (err?.code === 'P2002') {
                return res.status(409).json({ error: 'That invoice number is already used by another invoice. Please choose a unique number.' });
            }
            if (handleDatabaseError(res, err))
                return;
            return res.status(500).json({ error: err.message || 'Failed to correct invoice number.' });
        }
    }
    static async listDocuments(req, res) {
        try {
            const { id } = req.params;
            const exists = await prisma.invoice.findUnique({ where: { id }, select: { id: true } });
            if (!exists)
                return res.status(404).json({ error: 'Invoice not found.' });
            const documents = await DocumentService.listInvoiceDocuments(id);
            return res.json(documents);
        }
        catch (err) {
            return res.status(500).json({ error: err.message });
        }
    }
    static async downloadDocumentById(req, res) {
        try {
            const { id, docId } = req.params;
            const doc = await DocumentService.getDocumentById(id, docId);
            if (!doc) {
                return res.status(404).json({ error: 'Historical PDF file is not available on this server storage.' });
            }
            res.setHeader('Content-Type', doc.mimeType || 'application/pdf');
            res.setHeader('Content-Disposition', `attachment; filename="${doc.fileName.replace(/["\r\n]/g, '_')}"`);
            res.setHeader('Content-Length', doc.buffer.length);
            return res.send(doc.buffer);
        }
        catch (err) {
            return res.status(500).json({ error: err.message });
        }
    }
    static async finalize(req, res) {
        try {
            const { id } = req.params;
            const invoice = await prisma.invoice.findUnique({ where: { id } });
            if (!invoice)
                return res.status(404).json({ error: 'Invoice not found' });
            if (invoice.status === 'CANCELLED') {
                return res.status(400).json({
                    error: `Invoice ${invoice.invoiceNumber} is cancelled/voided and cannot be finalized.`,
                });
            }
            if (invoice.status === 'FINALIZED') {
                return res.status(400).json({ error: 'Invoice is already finalized' });
            }
            const updated = await prisma.invoice.update({
                where: { id },
                data: {
                    status: 'FINALIZED',
                    finalizedAt: new Date(),
                    finalizedBy: req.user?.name || 'Authorized User',
                },
            });
            const sym = updated.currency === 'USD' ? '$' : '₹';
            await logAudit({
                action: 'FINALIZE',
                entityType: 'INVOICE',
                entityId: id,
                details: `Finalized invoice ${updated.invoiceNumber} for ${sym}${updated.grandTotal}`,
                req,
            });
            invalidateDashboardCache();
            invalidateSuggestionsCache();
            return res.json(enrichInvoiceWithMetadata(updated));
        }
        catch (err) {
            return res.status(500).json({ error: err.message });
        }
    }
    static async cancel(req, res) {
        try {
            const { id } = req.params;
            const reason = String(req.body?.reason || '').trim();
            if (!reason || reason.length < 3) {
                return res.status(400).json({
                    error: 'A valid cancellation reason (at least 3 characters) is required to void an invoice.',
                });
            }
            const invoice = await prisma.invoice.findUnique({
                where: { id },
                include: { payments: { where: { status: 'POSTED' }, select: { id: true, amount: true } } },
            });
            if (!invoice)
                return res.status(404).json({ error: 'Invoice not found' });
            if (invoice.status === 'CANCELLED') {
                return res.status(400).json({
                    error: `Invoice ${invoice.invoiceNumber} is already voided / cancelled.`,
                });
            }
            const paid = Number(invoice.paidAmount || 0);
            if (paid > 0 || (invoice.payments && invoice.payments.length > 0)) {
                return res.status(400).json({
                    error: `Cannot void invoice ${invoice.invoiceNumber} because active payments (₹${paid.toLocaleString('en-IN')}) are recorded against it. Reverse or adjust recorded payments first.`,
                });
            }
            const cleanExistingNotes = (invoice.notes || '')
                .replace(/\n?\[CANCELLED[^\]]*\]:[^\n]*/g, '')
                .trim();
            const cancelTag = `[CANCELLED ${new Date().toISOString().slice(0, 10)} by ${req.user?.name || 'Authorized User'}]: ${reason}`;
            const updated = await prisma.invoice.update({
                where: { id },
                data: {
                    status: 'CANCELLED',
                    balanceAmount: 0,
                    notes: cleanExistingNotes ? `${cleanExistingNotes}\n${cancelTag}` : cancelTag,
                },
                include: {
                    party: true,
                    exporter: true,
                    job: true,
                    containers: {
                        orderBy: { srNo: 'asc' },
                    },
                    shippingBills: {
                        orderBy: { srNo: 'asc' },
                    },
                    items: { orderBy: { srNo: 'asc' } },
                    waraiVehicles: { orderBy: { srNo: 'asc' } },
                },
            });
            await logAudit({
                action: 'CANCEL',
                entityType: 'INVOICE',
                entityId: id,
                details: `Voided/Cancelled invoice ${updated.invoiceNumber} (Grand Total: ₹${updated.grandTotal}). Reason: ${reason}`,
                oldValues: { status: invoice.status, balanceAmount: invoice.balanceAmount },
                newValues: { status: 'CANCELLED', balanceAmount: 0, reason },
                req,
            });
            invalidateDashboardCache();
            invalidateSuggestionsCache();
            return res.json(enrichInvoiceWithMetadata(updated));
        }
        catch (err) {
            return res.status(500).json({ error: err.message });
        }
    }
    static async restore(req, res) {
        try {
            const { id } = req.params;
            const reason = String(req.body?.reason || '').trim();
            if (!reason || reason.length < 3) {
                return res.status(400).json({
                    error: 'An Admin authorization reason (at least 3 characters) is required to restore a voided invoice.',
                });
            }
            const invoice = await prisma.invoice.findUnique({ where: { id } });
            if (!invoice)
                return res.status(404).json({ error: 'Invoice not found' });
            if (invoice.status !== 'CANCELLED') {
                return res.status(400).json({ error: `Invoice ${invoice.invoiceNumber} is not cancelled/voided.` });
            }
            const restoredStatus = invoice.finalizedAt ? 'FINALIZED' : 'DRAFT';
            const restoredBalance = Math.max(0, Number(invoice.grandTotal || 0) - Number(invoice.paidAmount || 0) - Number(invoice.tdsAmount || 0));
            const restoreTag = `[RESTORED ${new Date().toISOString().slice(0, 10)} by ${req.user?.name || 'Admin'}]: ${reason}`;
            const nextNotes = invoice.notes ? `${invoice.notes}\n${restoreTag}` : restoreTag;
            const updated = await prisma.invoice.update({
                where: { id },
                data: {
                    status: restoredStatus,
                    balanceAmount: restoredBalance,
                    notes: nextNotes,
                },
                include: {
                    party: true,
                    exporter: true,
                    job: true,
                    containers: {
                        orderBy: { srNo: 'asc' },
                    },
                    shippingBills: {
                        orderBy: { srNo: 'asc' },
                    },
                    items: { orderBy: { srNo: 'asc' } },
                    waraiVehicles: { orderBy: { srNo: 'asc' } },
                },
            });
            await logAudit({
                action: 'RESTORE',
                entityType: 'INVOICE',
                entityId: id,
                details: `Restored voided invoice ${updated.invoiceNumber} to ${restoredStatus}. Reason: ${reason}`,
                oldValues: { status: 'CANCELLED', balanceAmount: 0 },
                newValues: { status: restoredStatus, balanceAmount: restoredBalance, reason },
                req,
            });
            invalidateDashboardCache();
            invalidateSuggestionsCache();
            return res.json(enrichInvoiceWithMetadata(updated));
        }
        catch (err) {
            return res.status(500).json({ error: err.message });
        }
    }
    static async delete(req, res) {
        try {
            const { id } = req.params;
            const invoice = await prisma.invoice.findUnique({
                where: { id },
                include: { payments: true },
            });
            if (!invoice) {
                return res.status(404).json({ error: 'Invoice not found' });
            }
            // Preserve audit trail & accounting history: only unissued DRAFT bills may be permanently deleted.
            if (invoice.status !== 'DRAFT') {
                return res.status(400).json({
                    error: `Issued/finalized invoice ${invoice.invoiceNumber} (${invoice.status}) cannot be permanently deleted. Use Void / Cancel with a reason to preserve the audit trail and accounting history.`,
                });
            }
            if (invoice.payments && invoice.payments.length > 0) {
                return res.status(400).json({
                    error: 'Cannot delete invoice with recorded payments. Please reverse or cancel the payments first.',
                });
            }
            await prisma.$transaction([
                prisma.invoiceWaraiVehicle.deleteMany({ where: { invoiceId: id } }),
                prisma.invoiceItem.deleteMany({ where: { invoiceId: id } }),
                prisma.invoiceContainer.deleteMany({ where: { invoiceId: id } }),
                prisma.invoiceShippingBill.deleteMany({ where: { invoiceId: id } }),
                prisma.document.deleteMany({ where: { entityType: 'INVOICE', entityId: id } }),
                prisma.invoice.delete({ where: { id } }),
            ]);
            await logAudit({
                action: 'DELETE',
                entityType: 'INVOICE',
                entityId: id,
                details: `Deleted invoice ${invoice.invoiceNumber} (${invoice.status})`,
                req,
            });
            invalidateDashboardCache();
            invalidateSuggestionsCache();
            return res.json({ success: true, message: `Invoice ${invoice.invoiceNumber} deleted successfully` });
        }
        catch (err) {
            return res.status(500).json({ error: err.message });
        }
    }
    static async getPdf(req, res) {
        try {
            const { id } = req.params;
            const { templateId, forceRegenerate, download } = req.query;
            const invoice = await prisma.invoice.findUnique({ where: { id } });
            if (!invoice)
                return res.status(404).json({ error: 'Invoice not found' });
            // Always generate the authoritative, fresh invoice PDF to guarantee 100% single-source-of-truth
            const pdfBuffer = await PDFService.generateInvoicePDF(id, undefined, {
                templateId: templateId ? String(templateId) : undefined,
            });
            // Synchronize durable document store with latest generated buffer
            try {
                await DocumentService.saveInvoiceDocument(invoice.id, invoice.invoiceNumber, invoice.billType || 'STANDARD', pdfBuffer, { requestedBy: req.user?.id, templateId: templateId || 'default' });
            }
            catch (saveErr) {
                console.warn('[DocumentService] Caching PDF warning:', saveErr);
            }
            const filename = `Invoice_${invoice.invoiceNumber.replace(/[\/\\]/g, '_')}.pdf`;
            const isDownload = download === '1' || download === 'true';
            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', `${isDownload ? 'attachment' : 'inline'}; filename="${filename}"`);
            res.setHeader('Content-Length', pdfBuffer.length);
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
            return res.send(pdfBuffer);
        }
        catch (err) {
            return res.status(500).json({ error: err.message });
        }
    }
    static async sendEmail(req, res) {
        try {
            const { id } = req.params;
            const { recipientEmail, recipientName, ccEmail, subject, customMessage, templateId = 'format-1', } = req.body;
            if (!recipientEmail || !String(recipientEmail).trim()) {
                return res.status(400).json({ error: 'Recipient email address is required.' });
            }
            const result = await EmailService.sendInvoiceEmail({
                invoiceId: id,
                recipientEmail: String(recipientEmail).trim(),
                recipientName: recipientName ? String(recipientName) : undefined,
                ccEmail: ccEmail ? String(ccEmail).trim() : undefined,
                subject: subject ? String(subject) : undefined,
                customMessage: customMessage ? String(customMessage) : undefined,
                templateId: String(templateId),
                userId: req.user?.id,
                userName: req.user?.name,
            });
            return res.json(result);
        }
        catch (err) {
            return res.status(400).json({ error: err.message || 'Failed to dispatch invoice email' });
        }
    }
    /**
     * Unified Public Bill Verification Endpoint
     * Works for all bill types: Forwarding, Tax Invoice, Credit Note, H&T Bill, Empty Container Bill
     * If accessed from a mobile browser (camera QR scan), immediately streams the original PDF directly.
     * If accessed via JSON API fetch, returns document metadata.
     */
    static async verifyBill(req, res) {
        // If not an explicit JSON API request, stream the PDF directly into the mobile browser
        const acceptsJson = req.headers.accept?.includes('application/json');
        if (!acceptsJson) {
            return InvoiceController.streamDirectBillPdf(req, res);
        }
        try {
            const rawToken = req.params.token;
            if (!rawToken || typeof rawToken !== 'string' || rawToken.trim() === '') {
                return res.status(400).json({ verified: false, error: 'Verification token is required.' });
            }
            const token = rawToken.replace(/\.pdf$/i, '').trim();
            const invoice = await prisma.invoice.findFirst({
                where: { verificationToken: token },
                include: {
                    party: true,
                    exporter: true,
                    job: true,
                    containers: {
                        include: { container: true },
                        orderBy: { srNo: 'asc' },
                    },
                    shippingBills: {
                        orderBy: { srNo: 'asc' },
                    },
                    items: {
                        orderBy: { srNo: 'asc' },
                    },
                    waraiVehicles: {
                        orderBy: { srNo: 'asc' },
                    },
                },
            });
            if (!invoice) {
                return res.status(404).json({
                    verified: false,
                    error: 'Bill verification link is invalid or unavailable.',
                });
            }
            const settings = await prisma.companySettings.findUnique({ where: { id: 'default' } });
            const enrichedVerified = enrichInvoiceWithMetadata(invoice);
            return res.json({
                verified: true,
                id: invoice.id,
                verificationToken: invoice.verificationToken,
                invoiceNumber: invoice.invoiceNumber,
                billType: invoice.billType || 'TAX_INVOICE',
                subtype: enrichedVerified.subtype || null,
                templateId: invoice.templateId || 'format-1',
                invoiceDate: invoice.invoiceDate,
                dueDate: invoice.dueDate,
                status: invoice.status,
                currency: invoice.currency || 'INR',
                taxableAmount: invoice.taxableAmount,
                subTotal: invoice.subtotal,
                cgstRate: invoice.cgstRate,
                cgstAmount: invoice.cgstAmount,
                sgstRate: invoice.sgstRate,
                sgstAmount: invoice.sgstAmount,
                igstRate: invoice.igstRate,
                igstAmount: invoice.igstAmount,
                totalGst: invoice.totalGst,
                grandTotal: invoice.grandTotal,
                totalAmount: invoice.grandTotal,
                paidAmount: invoice.paidAmount,
                balanceAmount: invoice.balanceAmount,
                amountInWords: invoice.amountInWords,
                isInterState: invoice.isInterState,
                discountAmount: invoice.discountAmount,
                terms: invoice.terms,
                notes: invoice.notes,
                // Maritime / Consignment Details
                vesselVoyage: invoice.vesselVoyage,
                mblHbl: invoice.mblHbl,
                portOfLoading: invoice.portOfLoading,
                portOfDischarge: invoice.portOfDischarge,
                // Credit note specific
                originalInvoiceNumber: invoice.originalInvoiceNumber,
                originalInvoiceDate: invoice.originalInvoiceDate,
                reasonForCredit: invoice.reasonForCredit,
                // Billed To / Recipient Details
                billToName: invoice.billToName || invoice.party?.legalName || 'N/A',
                billToGstin: invoice.billToGstin || invoice.party?.gstin || 'URP',
                billToAddress: invoice.billToAddress || invoice.party?.registeredAddress || '',
                billToState: invoice.billToState || invoice.party?.state || 'Maharashtra',
                billToStateCode: invoice.billToStateCode || invoice.party?.stateCode || '27',
                // Associated entities
                party: invoice.party ? {
                    id: invoice.party.id,
                    legalName: invoice.party.legalName,
                    tradeName: invoice.party.tradeName,
                    gstin: invoice.party.gstin,
                    pan: invoice.party.pan || (invoice.party.gstin && invoice.party.gstin.length >= 12 ? invoice.party.gstin.slice(2, 12) : null),
                    address: invoice.party.registeredAddress,
                    state: invoice.party.state,
                    stateCode: invoice.party.stateCode,
                    contactPerson: invoice.party.contactPerson,
                    mobile: invoice.party.mobile,
                    email: invoice.party.email,
                } : null,
                exporter: invoice.exporter ? {
                    id: invoice.exporter.id,
                    name: invoice.exporter.name,
                    iec: invoice.exporter.iecCode,
                    gstin: invoice.exporter.gstin,
                    address: invoice.exporter.address,
                } : null,
                job: invoice.job ? {
                    id: invoice.job.id,
                    jobNumber: invoice.job.jobNumber,
                    customJobNumber: invoice.job.jobNumber,
                    shippingBillNumber: invoice.job.sbNumber,
                    blNumber: invoice.job.shipmentRef,
                    shippingLine: invoice.job.bookingDetails,
                } : null,
                containersCount: invoice.containers.length,
                itemsCount: invoice.items.length,
                containers: (enrichedVerified.containers || invoice.containers).map((c, idx) => ({
                    id: c.id,
                    srNo: c.srNo || idx + 1,
                    containerNumber: c.containerNumber,
                    size: c.size,
                    type: c.type,
                    cargoType: c.cargoType || null,
                    packages: c.packages || null,
                    grossWeight: c.grossWeight || null,
                    sealNumber: c.sealNumber || null,
                    cartingDate: c.cartingDate,
                    emptyGateInDate: c.emptyGateInDate,
                    stuffingDate: c.stuffingDate,
                    movementDate: c.movementDate || null,
                    lddOutDate: c.lddOutDate,
                    bookingRef: c.bookingRef || c.workNumber || null,
                    emptyGroundDays: c.emptyGroundDays,
                    daysAfterCarting: c.daysAfterCarting,
                    loadedGroundDays: c.loadedGroundDays,
                })),
                shippingBills: Array.isArray(enrichedVerified.shippingBills) ? enrichedVerified.shippingBills : [],
                items: invoice.items.map((i) => ({
                    id: i.id,
                    srNo: i.srNo,
                    description: i.description,
                    hsnSacCode: i.hsnSacCode,
                    rate: i.rate,
                    quantity: i.quantity,
                    taxableValue: i.taxableValue,
                })),
                waraiInsertAfter: invoice.waraiInsertAfter ?? null,
                waraiVehicles: Array.isArray(invoice.waraiVehicles) ? invoice.waraiVehicles : [],
                company: {
                    name: settings?.companyName || 'MSK LOGISTIC SOLUTION',
                    gstin: settings?.gstin || '27AXWPK4562G1ZX',
                    pan: settings?.pan || 'AXWPK4562G',
                    tan: settings?.tan || MSK_TAN,
                    address: MSK_REGISTERED_OFFICE_ADDRESS,
                    city: settings?.city || 'Navi Mumbai',
                    pincode: settings?.pincode || '400 614',
                    phone: settings?.phone || MSK_PHONE,
                    email: settings?.email || MSK_EMAIL,
                    website: settings?.website || MSK_WEBSITE,
                    bankName: settings?.bankName || 'ICICI Bank',
                    bankAccountName: settings?.bankAccountName || 'MSK LOGISTIC SOLUTION',
                    bankAccountNo: settings?.bankAccountNo || '574005000006',
                    bankBranch: settings?.bankBranch || 'Dronagiri Node (Nhava Sheva)',
                    bankIfsc: settings?.bankIfsc || 'ICIC0005740',
                },
                verifiedAt: new Date().toISOString(),
            });
        }
        catch (err) {
            console.error('Bill verification error:', err);
            return res.status(500).json({ verified: false, error: 'Internal verification service error.' });
        }
    }
    /**
     * Direct Bill PDF Stream for Scannable QR Codes
     * Mobile phone camera / QR scan opens the original bill PDF directly in native viewer
     * No intermediate verification portal, no landing page, no login required
     */
    static async streamDirectBillPdf(req, res) {
        try {
            const rawToken = req.params.token;
            if (!rawToken || typeof rawToken !== 'string') {
                res.setHeader('Content-Type', 'text/html; charset=utf-8');
                return res.status(400).send(`
          <!DOCTYPE html>
          <html>
            <head><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Bill Not Found</title></head>
            <body style="font-family:sans-serif;text-align:center;padding:40px 20px;color:#1e293b;">
              <h2 style="color:#dc2626;">Invalid Bill Link</h2>
              <p>A verification token is required to open this document.</p>
            </body>
          </html>
        `);
            }
            // Strip .pdf suffix if present in URL path
            const token = rawToken.replace(/\.pdf$/i, '').trim();
            const invoice = await prisma.invoice.findFirst({
                where: { verificationToken: token },
                select: { id: true, invoiceNumber: true, status: true, billType: true },
            });
            if (!invoice) {
                res.setHeader('Content-Type', 'text/html; charset=utf-8');
                return res.status(404).send(`
          <!DOCTYPE html>
          <html>
            <head><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Bill Not Found - MSK Logistic Solution</title></head>
            <body style="font-family:sans-serif;text-align:center;padding:40px 20px;color:#1e293b;background:#f8fafc;">
              <div style="max-width:480px;margin:40px auto;background:#ffffff;padding:32px;border-radius:16px;box-shadow:0 10px 25px rgba(0,0,0,0.05);border:1px solid #e2e8f0;">
                <h2 style="color:#dc2626;margin-top:0;">Bill Not Found</h2>
                <p style="font-size:14px;color:#64748b;line-height:1.6;">Bill verification link is invalid or unavailable.</p>
                <p style="font-size:12px;color:#94a3b8;margin-top:20px;">MSK Logistic Solution ERP Document System</p>
              </div>
            </body>
          </html>
        `);
            }
            // Single Source of Truth: Always generate the exact authoritative PDF buffer for this bill
            // This guarantees that scanning the QR code opens the 100% exact, latest invoice layout
            const pdfBuffer = await PDFService.generateInvoicePDF(invoice.id);
            // Asynchronously update durable document storage with the latest buffer
            DocumentService.saveInvoiceDocument(invoice.id, invoice.invoiceNumber, invoice.billType || 'STANDARD', pdfBuffer, { source: 'qr_verification' }).catch((e) => console.warn('[streamDirectBillPdf] caching warning:', e));
            const safeInvoiceNumber = (invoice.invoiceNumber || 'MSK_Bill').replace(/[/\\?%*:|"<>]/g, '_');
            res.setHeader('Content-Type', 'application/pdf');
            // 'inline' disposition instructs mobile Safari / Chrome to open the PDF viewer directly
            res.setHeader('Content-Disposition', `inline; filename="${safeInvoiceNumber}.pdf"`);
            res.setHeader('Content-Length', pdfBuffer.length);
            // Strict no-cache headers ensure Vercel Edge CDN and phone browsers never serve stale or obsolete PDFs
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
            res.setHeader('Accept-Ranges', 'bytes');
            return res.send(pdfBuffer);
        }
        catch (err) {
            console.error('Error streaming direct bill PDF:', err);
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            return res.status(500).send(`
        <!DOCTYPE html>
        <html>
          <head><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Error Opening Bill</title></head>
          <body style="font-family:sans-serif;text-align:center;padding:40px 20px;color:#1e293b;">
            <h2 style="color:#dc2626;">Error Opening Bill</h2>
            <p>An unexpected server error occurred while rendering the bill PDF. Please try again.</p>
          </body>
        </html>
      `);
        }
    }
    static async downloadVerifiedPdf(req, res) {
        return InvoiceController.streamDirectBillPdf(req, res);
    }
    static async verifyCreditNote(req, res) {
        return InvoiceController.verifyBill(req, res);
    }
    static async verifyInvoice(req, res) {
        return InvoiceController.verifyBill(req, res);
    }
    /**
     * Connected company-configured defaults and real master/historical suggestions
     * for Shipping Bills (number + date), CHAs, Vessels, Ports, and Shipping Lines.
     */
    static async getSuggestions(req, res) {
        try {
            const nowMs = Date.now();
            if (cachedSuggestions && cachedSuggestions.expiresAt > nowMs) {
                return sendJsonWithEtag(req, res, cachedSuggestions.payload, 'private, max-age=60, must-revalidate');
            }
            const [settings, jobs, invoices, dataEntries] = await Promise.all([
                prisma.companySettings.findUnique({ where: { id: 'default' } }),
                prisma.job.findMany({
                    include: {
                        party: { select: { id: true, legalName: true } },
                    },
                    orderBy: { createdAt: 'desc' },
                    take: 250,
                }),
                prisma.invoice.findMany({
                    select: {
                        id: true,
                        invoiceNumber: true,
                        sbNumbers: true,
                        notes: true,
                        exporterId: true,
                        partyId: true,
                        vesselVoyage: true,
                        headerBillType: true,
                        portOfLoading: true,
                        portOfDischarge: true,
                        exporter: { select: { id: true, name: true } },
                        party: { select: { id: true, legalName: true } },
                        job: { select: { id: true, jobNumber: true } },
                        shippingBills: {
                            select: { sbNumber: true, sbDate: true },
                            orderBy: { srNo: 'asc' },
                        },
                    },
                    orderBy: { createdAt: 'desc' },
                    take: 250,
                }),
                prisma.dataEntryRecord.findMany({
                    select: { shippingLine: true },
                    take: 200,
                    orderBy: { createdAt: 'desc' },
                }),
            ]);
            const sbMap = new Map();
            const toIsoDate = (raw) => {
                const clean = String(raw || '').trim();
                if (!clean)
                    return '';
                if (/^\d{4}-\d{2}-\d{2}$/.test(clean))
                    return clean;
                const dmy = clean.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
                if (dmy)
                    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
                const d = new Date(clean);
                return isNaN(d.getTime()) ? '' : d.toISOString().split('T')[0];
            };
            for (const j of jobs) {
                if (j.sbNumber && j.sbNumber.trim()) {
                    const num = j.sbNumber.trim();
                    if (!sbMap.has(num.toUpperCase())) {
                        sbMap.set(num.toUpperCase(), {
                            sbNumber: num,
                            sbDate: j.createdAt ? new Date(j.createdAt).toISOString().split('T')[0] : '',
                            jobNumber: j.jobNumber,
                            partyId: j.partyId || undefined,
                            partyName: j.party?.legalName || undefined,
                            source: 'Job Master',
                        });
                    }
                }
            }
            const chaSet = new Set();
            const vesselSet = new Set();
            const polSet = new Set();
            const podSet = new Set();
            const shippingLineSet = new Set();
            const billTypeLabelSet = new Set();
            for (const inv of invoices) {
                const notes = inv.notes || '';
                const chaMatch = notes.match(/\[CHA:(.+?)\]/);
                if (chaMatch?.[1]?.trim())
                    chaSet.add(chaMatch[1].trim());
                if (inv.vesselVoyage?.trim())
                    vesselSet.add(inv.vesselVoyage.trim());
                if (inv.headerBillType?.trim())
                    billTypeLabelSet.add(inv.headerBillType.trim());
                if (inv.portOfLoading?.trim())
                    polSet.add(inv.portOfLoading.trim());
                if (inv.portOfDischarge?.trim())
                    podSet.add(inv.portOfDischarge.trim());
                if (Array.isArray(inv.shippingBills)) {
                    for (const sbRow of inv.shippingBills) {
                        const num = String(sbRow?.sbNumber || '').trim();
                        if (!num)
                            continue;
                        const key = num.toUpperCase();
                        if (!sbMap.has(key)) {
                            sbMap.set(key, {
                                sbNumber: num,
                                sbDate: toIsoDate(sbRow?.sbDate ? String(sbRow.sbDate) : ''),
                                jobNumber: inv.job?.jobNumber || undefined,
                                exporterId: inv.exporterId || undefined,
                                exporterName: inv.exporter?.name || undefined,
                                partyId: inv.partyId || undefined,
                                partyName: inv.party?.legalName || undefined,
                                source: inv.invoiceNumber,
                            });
                        }
                    }
                }
                const sbTag = notes.match(/\[SHIPPING_BILLS:(\[.*?\])\]/s);
                if (sbTag) {
                    try {
                        const parsed = JSON.parse(sbTag[1]);
                        if (Array.isArray(parsed)) {
                            for (const item of parsed) {
                                const num = String(item?.sbNumber || '').trim();
                                if (!num)
                                    continue;
                                const key = num.toUpperCase();
                                if (!sbMap.has(key)) {
                                    sbMap.set(key, {
                                        sbNumber: num,
                                        sbDate: toIsoDate(item?.sbDate || ''),
                                        jobNumber: inv.job?.jobNumber || undefined,
                                        exporterId: inv.exporterId || undefined,
                                        exporterName: inv.exporter?.name || undefined,
                                        partyId: inv.partyId || undefined,
                                        partyName: inv.party?.legalName || undefined,
                                        source: inv.invoiceNumber,
                                    });
                                }
                            }
                        }
                    }
                    catch { }
                }
                if (inv.sbNumbers && inv.sbNumbers.trim()) {
                    for (const part of inv.sbNumbers.split(',').map((s) => s.trim()).filter(Boolean)) {
                        const [numRaw, dtRaw] = part.split('/').map((s) => s.trim());
                        if (!numRaw)
                            continue;
                        const key = numRaw.toUpperCase();
                        if (!sbMap.has(key)) {
                            sbMap.set(key, {
                                sbNumber: numRaw,
                                sbDate: toIsoDate(dtRaw || ''),
                                jobNumber: inv.job?.jobNumber || undefined,
                                exporterId: inv.exporterId || undefined,
                                exporterName: inv.exporter?.name || undefined,
                                partyId: inv.partyId || undefined,
                                partyName: inv.party?.legalName || undefined,
                                source: inv.invoiceNumber,
                            });
                        }
                    }
                }
            }
            for (const de of dataEntries) {
                if (de.shippingLine?.trim())
                    shippingLineSet.add(de.shippingLine.trim());
            }
            const payload = {
                companyConfig: settings
                    ? {
                        companyName: settings.companyName,
                        state: settings.state,
                        stateCode: settings.stateCode,
                        invoicePrefix: settings.invoicePrefix,
                        cgstDefaultRate: settings.cgstDefaultRate,
                        sgstDefaultRate: settings.sgstDefaultRate,
                        igstDefaultRate: settings.igstDefaultRate,
                        termsAndConditions: settings.termsAndConditions,
                        bankName: settings.bankName,
                        bankAccountNo: settings.bankAccountNo,
                        bankIfsc: settings.bankIfsc,
                    }
                    : null,
                shippingBills: Array.from(sbMap.values()),
                chaNames: Array.from(chaSet),
                vessels: Array.from(vesselSet),
                portsOfLoading: Array.from(polSet),
                portsOfDischarge: Array.from(podSet),
                shippingLines: Array.from(shippingLineSet),
                billTypeLabels: Array.from(billTypeLabelSet),
            };
            cachedSuggestions = { payload, expiresAt: nowMs + SUGGESTIONS_CACHE_TTL_MS };
            return sendJsonWithEtag(req, res, payload, 'private, max-age=60, must-revalidate');
        }
        catch (err) {
            console.error('Error building suggestions:', err);
            return res.status(500).json({ error: 'Unable to load reference suggestions' });
        }
    }
    /**
     * GET /api/invoices/bill-types
     * Ensures default Bill Types ('Docks stuff', 'Buffer', 'On wheel') exist and returns all active options.
     */
    static async getBillTypes(req, res) {
        try {
            if (!billTypesSeeded) {
                const defaults = [
                    { id: 'bt-default-docks-stuff', label: 'Docks stuff', normalizedKey: 'docks stuff', isDefault: true, isActive: true },
                    { id: 'bt-default-buffer', label: 'Buffer', normalizedKey: 'buffer', isDefault: true, isActive: true },
                    { id: 'bt-default-on-wheel', label: 'On wheel', normalizedKey: 'on wheel', isDefault: true, isActive: true },
                ];
                await prisma.billTypeOption.createMany({
                    data: defaults,
                    skipDuplicates: true,
                });
                billTypesSeeded = true;
            }
            const options = await prisma.billTypeOption.findMany({
                where: { isActive: true },
                orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }, { label: 'asc' }],
            });
            return sendJsonWithEtag(req, res, options, 'private, max-age=120, must-revalidate');
        }
        catch (err) {
            if (handleDatabaseError(res, err))
                return;
            console.error('Error fetching bill type options:', err);
            return res.status(500).json({ error: 'Unable to load bill type options' });
        }
    }
    /**
     * POST /api/invoices/bill-types
     * Persists a new custom Bill Type option in PostgreSQL with case/whitespace duplicate prevention.
     */
    static async createBillType(req, res) {
        try {
            const rawLabel = typeof req.body?.label === 'string' ? req.body.label : '';
            const cleanLabel = rawLabel.trim().replace(/\s+/g, ' ');
            if (!cleanLabel) {
                return res.status(400).json({ error: 'Bill Type cannot be blank.' });
            }
            if (cleanLabel.length > 80) {
                return res.status(400).json({ error: 'Bill Type must be 80 characters or fewer.' });
            }
            const normalizedKey = cleanLabel.toLowerCase();
            const existing = await prisma.billTypeOption.findUnique({
                where: { normalizedKey },
            });
            if (existing) {
                return res.status(409).json({
                    error: `Bill Type "${existing.label}" already exists.`,
                    existing,
                });
            }
            const created = await prisma.billTypeOption.create({
                data: {
                    label: cleanLabel,
                    normalizedKey,
                    isDefault: false,
                    isActive: true,
                    createdBy: req.user?.id || null,
                },
            });
            invalidateSuggestionsCache();
            return res.status(201).json(created);
        }
        catch (err) {
            if (handleDatabaseError(res, err))
                return;
            if (err?.code === 'P2002') {
                return res.status(409).json({ error: 'Bill Type already exists.' });
            }
            console.error('Error creating bill type option:', err);
            return res.status(500).json({ error: 'Unable to save custom bill type' });
        }
    }
}

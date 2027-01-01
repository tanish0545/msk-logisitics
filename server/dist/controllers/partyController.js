import prisma, { sendControllerError } from '../prisma.js';
import { logAudit } from '../middleware/audit.js';
import { invalidateDashboardCache } from './reportController.js';
const ALLOWED_CONTAINER_SIZES = new Set(['20 FT', '40 FT']);
const ALLOWED_CONTAINER_TYPES = new Set(['HAZ', 'GEN', 'REF', 'FT', 'OT']);
function normalizeContainerSize(val) {
    const s = String(val || '').trim().toUpperCase();
    if (!s)
        return null;
    if (s === '20' || s === '20FT' || s === '20 FT')
        return '20 FT';
    if (s === '40' || s === '40FT' || s === '40 FT')
        return '40 FT';
    return s;
}
function normalizeContainerType(val) {
    const s = String(val || '').trim().toUpperCase();
    if (!s)
        return null;
    return s;
}
function stripPartyRatesTag(notes) {
    return String(notes || '')
        .replace(/\[PARTY_RATES_START\][\s\S]*?\[PARTY_RATES_END\]/g, '')
        .replace(/\[PARTY_RATES:[\s\S]*?\]/g, '')
        .trim();
}
function extractPartyRates(notes) {
    if (!notes)
        return [];
    const m = notes.match(/\[PARTY_RATES_START\]([\s\S]*?)\[PARTY_RATES_END\]/) ||
        notes.match(/\[PARTY_RATES:(\[[\s\S]*?\])\]/);
    if (!m || !m[1])
        return [];
    try {
        const parsed = JSON.parse(m[1]);
        return Array.isArray(parsed) ? parsed : [];
    }
    catch {
        return [];
    }
}
export class PartyController {
    static async getAll(req, res) {
        try {
            const search = (req.query.search || '').trim();
            const statusParam = String(req.query.status || '').trim().toUpperCase();
            const includeArchived = req.query.includeArchived === 'true' || statusParam === 'ALL';
            const where = {};
            if (statusParam === 'ARCHIVED') {
                where.isActive = false;
            }
            else if (!includeArchived) {
                where.isActive = true;
            }
            if (search) {
                where.OR = [
                    { legalName: { contains: search, mode: 'insensitive' } },
                    { tradeName: { contains: search, mode: 'insensitive' } },
                    { gstin: { contains: search, mode: 'insensitive' } },
                    { city: { contains: search, mode: 'insensitive' } },
                    { contactPerson: { contains: search, mode: 'insensitive' } },
                ];
            }
            const limit = req.query.limit ? Math.min(Math.max(Number(req.query.limit), 1), 500) : 250;
            const page = req.query.page ? Math.max(Number(req.query.page), 1) : 1;
            const skip = req.query.page ? (page - 1) * limit : undefined;
            const parties = await prisma.party.findMany({
                where,
                take: limit,
                ...(skip !== undefined ? { skip } : {}),
                include: {
                    _count: {
                        select: {
                            invoices: true,
                            jobs: true,
                            containers: true,
                            payments: true,
                            cartingRecords: true,
                            exporters: true,
                            dataEntryRecords: true,
                        },
                    },
                    invoices: {
                        select: { status: true, balanceAmount: true, grandTotal: true },
                    },
                    payments: {
                        select: { status: true },
                    },
                },
                orderBy: { createdAt: 'desc' },
            });
            const enriched = parties.map((p) => {
                const activeInvs = p.invoices.filter((inv) => inv.status !== 'CANCELLED');
                const cancelledInvoicesCount = p.invoices.length - activeInvs.length;
                const activeInvoicesCount = activeInvs.length;
                const postedPaymentsCount = p.payments.filter((pm) => pm.status !== 'REVERSED').length;
                const reversedPaymentsCount = p.payments.length - postedPaymentsCount;
                const totalBilled = activeInvs.reduce((sum, inv) => sum + inv.grandTotal, 0);
                const outstanding = activeInvs.reduce((sum, inv) => sum + inv.balanceAmount, 0);
                let parsedRates = [];
                if (p.notes) {
                    const m = p.notes.match(/\[PARTY_RATES_START\]([\s\S]*?)\[PARTY_RATES_END\]/) ||
                        p.notes.match(/\[PARTY_RATES:(\[[\s\S]*?\])\]/);
                    if (m && m[1]) {
                        try {
                            parsedRates = JSON.parse(m[1]);
                        }
                        catch {
                            parsedRates = [];
                        }
                    }
                }
                return {
                    ...p,
                    totalBilled,
                    outstanding,
                    invoicesCount: p._count.invoices,
                    activeInvoicesCount,
                    cancelledInvoicesCount,
                    jobsCount: p._count.jobs,
                    containersCount: p._count.containers,
                    paymentsCount: p._count.payments,
                    postedPaymentsCount,
                    reversedPaymentsCount,
                    cartingRecordsCount: p._count.cartingRecords,
                    exportersCount: p._count.exporters,
                    dataEntryRecordsCount: p._count.dataEntryRecords,
                    partyCharges: Array.isArray(parsedRates) ? parsedRates : [],
                };
            });
            return res.json(enriched);
        }
        catch (err) {
            return sendControllerError(res, err, 'Unable to process party request. Please try again.');
        }
    }
    static async getById(req, res) {
        try {
            const { id } = req.params;
            const party = await prisma.party.findUnique({
                where: { id },
                include: {
                    addresses: true,
                    contacts: true,
                    jobs: {
                        include: { _count: { select: { containers: true } } },
                        orderBy: { createdAt: 'desc' },
                    },
                    containers: {
                        orderBy: { createdAt: 'desc' },
                    },
                    invoices: {
                        orderBy: { invoiceDate: 'desc' },
                    },
                    payments: {
                        orderBy: { paymentDate: 'desc' },
                    },
                    _count: {
                        select: { exporters: true, cartingRecords: true, dataEntryRecords: true },
                    },
                },
            });
            if (!party) {
                return res.status(404).json({ error: 'Party not found' });
            }
            const activeInvs = party.invoices.filter((inv) => inv.status !== 'CANCELLED');
            const cancelledInvoicesCount = party.invoices.length - activeInvs.length;
            const postedPaymentsCount = party.payments.filter((pm) => pm.status !== 'REVERSED').length;
            const reversedPaymentsCount = party.payments.length - postedPaymentsCount;
            const totalBilled = activeInvs.reduce((sum, inv) => sum + inv.grandTotal, 0);
            const outstanding = activeInvs.reduce((sum, inv) => sum + inv.balanceAmount, 0);
            return res.json({
                ...party,
                totalBilled,
                outstanding,
                invoicesCount: party.invoices.length,
                activeInvoicesCount: activeInvs.length,
                cancelledInvoicesCount,
                jobsCount: party.jobs.length,
                containersCount: party.containers.length,
                paymentsCount: party.payments.length,
                postedPaymentsCount,
                reversedPaymentsCount,
                exportersCount: party._count.exporters,
                cartingRecordsCount: party._count.cartingRecords,
                dataEntryRecordsCount: party._count.dataEntryRecords,
            });
        }
        catch (err) {
            return sendControllerError(res, err, 'Unable to process party request. Please try again.');
        }
    }
    static async create(req, res) {
        try {
            const { legalName, tradeName, gstin, gstStatus = 'Active', registeredAddress, billingAddress, shippingAddress, city, state, stateCode, pincode, contactPerson, mobile, email, vendorCode, notes, isGstVerified = false, } = req.body;
            if (!legalName || !gstin || !registeredAddress) {
                return res.status(400).json({ error: 'Legal Name, GSTIN, and Registered Address are required' });
            }
            const cleanGstin = gstin.trim().toUpperCase();
            // Validate and clean optional email if provided
            let cleanEmail = null;
            if (email !== undefined && email !== null && String(email).trim() !== '') {
                const trimmed = String(email).trim();
                const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
                if (!emailRegex.test(trimmed)) {
                    return res.status(400).json({ error: `Invalid email address format: "${trimmed}". Please provide a valid email or leave it blank.` });
                }
                cleanEmail = trimmed;
            }
            // Check duplicate GSTIN
            const existing = await prisma.party.findUnique({ where: { gstin: cleanGstin } });
            if (existing) {
                return res.status(400).json({
                    error: `Party with GSTIN ${cleanGstin} already exists (${existing.legalName}). Please use the existing party.`,
                    existingPartyId: existing.id,
                });
            }
            const party = await prisma.party.create({
                data: {
                    legalName,
                    tradeName,
                    gstin: cleanGstin,
                    gstStatus,
                    registeredAddress,
                    billingAddress: billingAddress || registeredAddress,
                    shippingAddress: shippingAddress || billingAddress || registeredAddress,
                    city: city || 'Mumbai',
                    state: state || 'Maharashtra',
                    stateCode: stateCode || cleanGstin.substring(0, 2),
                    pincode: pincode || '400001',
                    contactPerson,
                    mobile,
                    email: cleanEmail,
                    vendorCode,
                    notes,
                    isGstVerified: Boolean(isGstVerified),
                    gstVerifiedAt: isGstVerified ? new Date() : null,
                    hasManualOverride: false,
                },
            });
            await logAudit({
                action: 'CREATE',
                entityType: 'PARTY',
                entityId: party.id,
                details: `Created new party: ${party.legalName} (${party.gstin})`,
                newValues: party,
                req,
            });
            // If initial charges provided, persist them cleanly in Party.notes [PARTY_RATES_START] metadata
            if (Array.isArray(req.body.charges) && req.body.charges.length > 0) {
                const cleanInitial = req.body.charges
                    .filter((ch) => ch && (ch.chargeName || ch.description))
                    .map((ch, idx) => ({
                    id: `pr-${Date.now()}-${idx + 1}`,
                    chargeMasterId: ch.chargeMasterId || null,
                    chargeName: String(ch.chargeName || ch.description).trim(),
                    billFormat: ch.billFormat || 'ALL',
                    description: String(ch.description || ch.chargeName).trim(),
                    rate: Number(ch.rate) || 0,
                    unit: ch.unit || 'PER_CONTAINER',
                    gstRate: Number(ch.gstRate) || 18.0,
                    isActive: ch.isActive !== false,
                }));
                if (cleanInitial.length > 0) {
                    const baseNotes = (party.notes || '').trim();
                    const newNotes = baseNotes
                        ? `${baseNotes}\n[PARTY_RATES_START]${JSON.stringify(cleanInitial)}[PARTY_RATES_END]`
                        : `[PARTY_RATES_START]${JSON.stringify(cleanInitial)}[PARTY_RATES_END]`;
                    await prisma.party.update({ where: { id: party.id }, data: { notes: newNotes } });
                }
            }
            invalidateDashboardCache();
            return res.status(201).json(party);
        }
        catch (err) {
            return sendControllerError(res, err, 'Unable to process party request. Please try again.');
        }
    }
    static async update(req, res) {
        try {
            const { id } = req.params;
            const existing = await prisma.party.findUnique({ where: { id } });
            if (!existing) {
                return res.status(404).json({ error: 'Party not found' });
            }
            const incoming = req.body || {};
            // Strict allowlist of persisted Prisma Party columns (prevents Prisma 500 errors
            // when frontend sends computed fields like _count, invoices, partyCharges, outstanding, etc.)
            const data = {};
            const strFields = [
                'legalName',
                'tradeName',
                'gstin',
                'gstStatus',
                'registeredAddress',
                'billingAddress',
                'shippingAddress',
                'city',
                'state',
                'stateCode',
                'pincode',
                'contactPerson',
                'mobile',
                'vendorCode',
            ];
            for (const f of strFields) {
                if (incoming[f] !== undefined) {
                    const val = incoming[f] === null ? '' : String(incoming[f]).trim();
                    if (f === 'legalName') {
                        if (!val)
                            return res.status(400).json({ error: 'Party Legal Name cannot be empty.' });
                        data.legalName = val;
                    }
                    else if (f === 'gstin') {
                        if (!val)
                            return res.status(400).json({ error: 'GSTIN cannot be empty.' });
                        data.gstin = val.toUpperCase();
                    }
                    else if (f === 'registeredAddress') {
                        if (!val)
                            return res.status(400).json({ error: 'Registered Address cannot be empty.' });
                        data.registeredAddress = val;
                    }
                    else if (f === 'city' || f === 'state' || f === 'stateCode' || f === 'pincode' || f === 'gstStatus') {
                        if (val)
                            data[f] = val;
                    }
                    else {
                        // Optional fields (tradeName, billingAddress, shippingAddress, contactPerson, mobile, vendorCode) accept empty -> null
                        data[f] = val || null;
                    }
                }
            }
            if (data.gstin && data.gstin !== existing.gstin) {
                const dup = await prisma.party.findUnique({ where: { gstin: data.gstin }, select: { id: true, legalName: true } });
                if (dup && dup.id !== id) {
                    return res.status(409).json({
                        error: `Another party (${dup.legalName}) already uses GSTIN ${data.gstin}.`,
                    });
                }
            }
            if (incoming.isActive !== undefined) {
                data.isActive = Boolean(incoming.isActive);
            }
            // Validate email format if provided during update
            if (incoming.email !== undefined) {
                if (incoming.email !== null && String(incoming.email).trim() !== '') {
                    const trimmed = String(incoming.email).trim();
                    const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
                    if (!emailRegex.test(trimmed)) {
                        return res.status(400).json({ error: `Invalid email address format: "${trimmed}". Please provide a valid email or leave it blank.` });
                    }
                    data.email = trimmed;
                }
                else {
                    data.email = null;
                }
            }
            // Preserve existing [PARTY_RATES_START]...[PARTY_RATES_END] metadata inside Party.notes
            if (incoming.notes !== undefined) {
                const existingRatesMatch = (existing.notes || '').match(/\[PARTY_RATES_START\][\s\S]*?\[PARTY_RATES_END\]/) ||
                    (existing.notes || '').match(/\[PARTY_RATES:[\s\S]*?\]/);
                const cleanedIncoming = stripPartyRatesTag(incoming.notes);
                if (existingRatesMatch && existingRatesMatch[0]) {
                    data.notes = cleanedIncoming ? `${cleanedIncoming}\n${existingRatesMatch[0]}` : existingRatesMatch[0];
                }
                else {
                    data.notes = cleanedIncoming || null;
                }
            }
            if (Object.keys(data).length === 0) {
                return res.json({ ...existing, partyCharges: extractPartyRates(existing.notes) });
            }
            // Mark as manual override if edited after verification
            if (existing.isGstVerified) {
                data.hasManualOverride = true;
            }
            const updated = await prisma.party.update({
                where: { id },
                data,
            });
            await logAudit({
                action: 'UPDATE',
                entityType: 'PARTY',
                entityId: id,
                details: `Updated party details for ${updated.legalName}`,
                oldValues: {
                    legalName: existing.legalName,
                    tradeName: existing.tradeName,
                    gstin: existing.gstin,
                    billingAddress: existing.billingAddress,
                    city: existing.city,
                    state: existing.state,
                    stateCode: existing.stateCode,
                    pincode: existing.pincode,
                    contactPerson: existing.contactPerson,
                    mobile: existing.mobile,
                    email: existing.email,
                    vendorCode: existing.vendorCode,
                },
                newValues: data,
                req,
            });
            invalidateDashboardCache();
            return res.json({
                ...updated,
                partyCharges: extractPartyRates(updated.notes),
            });
        }
        catch (err) {
            return sendControllerError(res, err, 'Unable to process party request. Please try again.');
        }
    }
    static async archive(req, res) {
        try {
            const { id } = req.params;
            const reason = String(req.body?.reason || '').trim() || 'Archived by authorized user';
            const party = await prisma.party.findUnique({ where: { id } });
            if (!party) {
                return res.status(404).json({ error: 'Company / party record not found.' });
            }
            if (!party.isActive) {
                return res.status(400).json({ error: `${party.legalName} is already archived.` });
            }
            const updated = await prisma.party.update({
                where: { id },
                data: {
                    isActive: false,
                    archivedAt: new Date(),
                },
            });
            await logAudit({
                action: 'ARCHIVE',
                entityType: 'PARTY',
                entityId: id,
                details: `Archived party ${party.legalName} (${party.gstin}). Reason: ${reason}`,
                oldValues: { isActive: party.isActive, archivedAt: party.archivedAt },
                newValues: { isActive: updated.isActive, archivedAt: updated.archivedAt, reason },
                req,
            });
            invalidateDashboardCache();
            return res.json({
                success: true,
                message: `${updated.legalName} archived successfully. Historical invoices and audit records remain intact.`,
                party: updated,
            });
        }
        catch (err) {
            return sendControllerError(res, err, 'Unable to process party request. Please try again.');
        }
    }
    static async restore(req, res) {
        try {
            const { id } = req.params;
            const party = await prisma.party.findUnique({ where: { id } });
            if (!party) {
                return res.status(404).json({ error: 'Company / party record not found.' });
            }
            if (party.isActive) {
                return res.status(400).json({ error: `${party.legalName} is already active.` });
            }
            const updated = await prisma.party.update({
                where: { id },
                data: {
                    isActive: true,
                    archivedAt: null,
                },
            });
            await logAudit({
                action: 'RESTORE',
                entityType: 'PARTY',
                entityId: id,
                details: `Restored archived party ${party.legalName} (${party.gstin}) to active master list.`,
                oldValues: { isActive: party.isActive, archivedAt: party.archivedAt },
                newValues: { isActive: updated.isActive, archivedAt: null },
                req,
            });
            invalidateDashboardCache();
            return res.json({
                success: true,
                message: `${updated.legalName} restored to active Party Master.`,
                party: updated,
            });
        }
        catch (err) {
            return sendControllerError(res, err, 'Unable to process party request. Please try again.');
        }
    }
    static async delete(req, res) {
        try {
            const { id } = req.params;
            const purgeCancelled = String(req.query.purgeCancelled || '').toLowerCase() === 'true' ||
                Boolean(req.body?.purgeCancelled);
            const confirmPhrase = String(req.body?.confirmPhrase || '').trim().toUpperCase();
            const reason = String(req.body?.reason || '').trim() || 'Authorized permanent deletion of unused/test party';
            const party = await prisma.party.findUnique({ where: { id } });
            if (!party) {
                return res.status(404).json({ error: 'Company / party record not found.' });
            }
            const [activeInvoices, cancelledInvoices, postedPayments, reversedPayments, jobs, containers, exporters, cartingRecords, dataEntryRecords,] = await Promise.all([
                prisma.invoice.count({ where: { partyId: id, status: { not: 'CANCELLED' } } }),
                prisma.invoice.count({ where: { partyId: id, status: 'CANCELLED' } }),
                prisma.payment.count({ where: { partyId: id, status: { not: 'REVERSED' } } }),
                prisma.payment.count({ where: { partyId: id, status: 'REVERSED' } }),
                prisma.job.count({ where: { partyId: id } }),
                prisma.container.count({ where: { partyId: id } }),
                prisma.exporter.count({ where: { partyId: id } }),
                prisma.cartingRecord.count({ where: { partyId: id } }),
                prisma.dataEntryRecord.count({ where: { partyId: id } }),
            ]);
            const dependencies = {
                invoices: activeInvoices + cancelledInvoices,
                activeInvoices,
                cancelledInvoices,
                payments: postedPayments + reversedPayments,
                postedPayments,
                reversedPayments,
                jobs,
                containers,
                exporters,
                cartingRecords,
                dataEntryRecords,
            };
            const hardBlockers = [];
            if (activeInvoices > 0)
                hardBlockers.push(`${activeInvoices} active/finalized invoice(s)`);
            if (postedPayments > 0)
                hardBlockers.push(`${postedPayments} posted payment(s)`);
            if (jobs > 0)
                hardBlockers.push(`${jobs} job(s)`);
            if (containers > 0)
                hardBlockers.push(`${containers} container(s)`);
            if (hardBlockers.length > 0) {
                return res.status(409).json({
                    error: `Cannot permanently delete ${party.legalName} because it is linked to ${hardBlockers.join(', ')}. Archive / Deactivate this company instead to preserve historical financial and operational records.`,
                    canArchive: true,
                    canPurgeCancelledTestData: false,
                    dependencies,
                });
            }
            const hasCancelledOrReversed = cancelledInvoices > 0 || reversedPayments > 0;
            if (hasCancelledOrReversed && (!purgeCancelled || confirmPhrase !== 'DELETE')) {
                const parts = [];
                if (cancelledInvoices > 0)
                    parts.push(`${cancelledInvoices} cancelled invoice(s)`);
                if (reversedPayments > 0)
                    parts.push(`${reversedPayments} reversed payment(s)`);
                return res.status(409).json({
                    error: `${party.legalName} has ${parts.join(' and ')} (zero active/finalized financial records, jobs, or containers). Confirm with "DELETE" to run an audited purge of those cancelled/reversed records and permanently remove this company, or archive it instead.`,
                    canArchive: true,
                    canPurgeCancelledTestData: true,
                    dependencies,
                });
            }
            const cancelledInvRows = hasCancelledOrReversed
                ? await prisma.invoice.findMany({
                    where: { partyId: id, status: 'CANCELLED' },
                    include: { items: true, payments: true },
                })
                : [];
            const reversedPmtRows = hasCancelledOrReversed
                ? await prisma.payment.findMany({ where: { partyId: id, status: 'REVERSED' } })
                : [];
            const cancelledInvIds = cancelledInvRows.map((inv) => inv.id);
            const docRows = cancelledInvIds.length > 0
                ? await prisma.document.findMany({ where: { entityType: 'INVOICE', entityId: { in: cancelledInvIds } } })
                : [];
            await prisma.$transaction(async (tx) => {
                if (hasCancelledOrReversed) {
                    await tx.auditLog.create({
                        data: {
                            action: 'PURGE_TEST_PARTY',
                            entityType: 'PARTY',
                            entityId: id,
                            details: `Purged ${party.isActive ? 'active' : 'archived'} party ${party.legalName} (${party.gstin}) along with ${cancelledInvoices} cancelled invoice(s), ${reversedPayments} reversed payment(s), and ${docRows.length} linked PDF record(s). Reason: ${reason}`,
                            oldValuesJson: JSON.stringify({ party, cancelledInvoices: cancelledInvRows, reversedPayments: reversedPmtRows, documents: docRows }),
                            userId: req.user?.id || null,
                            userName: req.user?.name || req.user?.email || null,
                        },
                    });
                    if (cancelledInvIds.length > 0) {
                        await tx.document.deleteMany({ where: { entityType: 'INVOICE', entityId: { in: cancelledInvIds } } });
                    }
                    if (reversedPayments > 0) {
                        await tx.payment.deleteMany({ where: { partyId: id, status: 'REVERSED' } });
                    }
                    if (cancelledInvIds.length > 0) {
                        await tx.invoiceItem.deleteMany({ where: { invoiceId: { in: cancelledInvIds } } });
                        await tx.invoice.deleteMany({ where: { id: { in: cancelledInvIds }, status: 'CANCELLED' } });
                    }
                }
                // Safely unlink optional relationships without deleting linked master records
                if (exporters > 0) {
                    await tx.exporter.updateMany({ where: { partyId: id }, data: { partyId: null } });
                }
                if (cartingRecords > 0) {
                    await tx.cartingRecord.updateMany({ where: { partyId: id }, data: { partyId: null } });
                }
                if (dataEntryRecords > 0) {
                    await tx.dataEntryRecord.updateMany({ where: { partyId: id }, data: { partyId: null } });
                }
                await tx.party.delete({ where: { id } });
            });
            await logAudit({
                action: 'DELETE',
                entityType: 'PARTY',
                entityId: id,
                details: hasCancelledOrReversed
                    ? `Permanently deleted ${party.isActive ? 'active' : 'archived'} party ${party.legalName} (${party.gstin}) after audited purge of ${cancelledInvoices} cancelled invoice(s) and ${reversedPayments} reversed payment(s). Reason: ${reason}`
                    : `Permanently deleted ${party.isActive ? 'active' : 'archived'} unused party ${party.legalName} (${party.gstin}).`,
                oldValues: party,
                req,
            });
            invalidateDashboardCache();
            return res.json({
                success: true,
                message: `${party.legalName} permanently deleted${hasCancelledOrReversed ? ' along with its cancelled/reversed test records' : ''}.`,
            });
        }
        catch (err) {
            if (err?.code === 'P2003') {
                return res.status(409).json({
                    error: 'Cannot permanently delete this company because historical records still reference it. Archive / Deactivate it instead.',
                    canArchive: true,
                });
            }
            return sendControllerError(res, err, 'Unable to process party request. Please try again.');
        }
    }
    static async getPartyRates(req, res) {
        try {
            const { id } = req.params;
            const party = await prisma.party.findUnique({
                where: { id },
                select: { id: true, legalName: true, tradeName: true, notes: true },
            });
            if (!party) {
                return res.status(404).json({ error: 'Party not found' });
            }
            let parsedCustomRates = [];
            let hasCustomRates = false;
            if (party.notes) {
                const match = party.notes.match(/\[PARTY_RATES_START\]([\s\S]*?)\[PARTY_RATES_END\]/) ||
                    party.notes.match(/\[PARTY_RATES:(\[[\s\S]*?\])\]/);
                if (match && match[1]) {
                    try {
                        parsedCustomRates = JSON.parse(match[1]);
                        hasCustomRates = Array.isArray(parsedCustomRates) && parsedCustomRates.length > 0;
                    }
                    catch (e) {
                        console.error('Failed to parse party rates JSON:', e);
                    }
                }
            }
            const masterCharges = await prisma.chargeMaster.findMany({
                where: { isActive: true },
                orderBy: { code: 'asc' },
            });
            let rates = [];
            if (hasCustomRates) {
                // Build authoritative resolved rates list:
                // Priority 1: Active party-specific tariff override
                // Priority 2: Active general master tariff (ChargeMaster.defaultRate)
                const matchedCustomIds = new Set();
                rates = masterCharges.map((cm, idx) => {
                    const override = parsedCustomRates.find((p) => {
                        if (p.chargeMasterId && p.chargeMasterId === cm.id)
                            return true;
                        const pDesc = String(p.description || '').trim().toLowerCase();
                        const cmName = cm.name.trim().toLowerCase();
                        return pDesc === cmName;
                    });
                    if (override && override.isActive !== false) {
                        if (override.id)
                            matchedCustomIds.add(override.id);
                        return {
                            id: override.id || `pr-${cm.id}`,
                            chargeMasterId: cm.id,
                            code: cm.code,
                            srNo: idx + 1,
                            description: override.description || cm.name,
                            hsnSacCode: override.hsnSacCode || cm.hsnSacCode || '996719',
                            containerSize: override.containerSize || null,
                            containerType: override.containerType || null,
                            rate: Number(override.rate) !== undefined && !isNaN(Number(override.rate)) ? Number(override.rate) : (cm.defaultRate || 0),
                            unit: override.unit || cm.unit || 'PER_CONTAINER',
                            gstRate: override.gstRate !== undefined ? Number(override.gstRate) : (cm.gstRate || 18),
                            isActive: true,
                            isPartyOverride: true,
                            isDefaultMaster: false,
                        };
                    }
                    // Fallback to Master Tariff (Priority 2)
                    return {
                        id: `cm-${cm.id}`,
                        chargeMasterId: cm.id,
                        code: cm.code,
                        srNo: idx + 1,
                        description: cm.name,
                        hsnSacCode: cm.hsnSacCode || '996719',
                        rate: cm.defaultRate || 0,
                        unit: cm.unit || 'PER_CONTAINER',
                        gstRate: cm.gstRate || 18,
                        isActive: cm.isActive,
                        isPartyOverride: false,
                        isDefaultMaster: true,
                    };
                });
                // Include all remaining custom party tariffs (including extra size/type combinations of the same service)
                const remainingCustom = parsedCustomRates.filter((p) => p.isActive !== false && (!p.id || !matchedCustomIds.has(p.id)));
                remainingCustom.forEach((p) => {
                    rates.push({
                        id: p.id || `pr-extra-${Date.now()}`,
                        chargeMasterId: p.chargeMasterId || null,
                        code: p.code || undefined,
                        srNo: rates.length + 1,
                        description: p.description,
                        hsnSacCode: p.hsnSacCode || '996719',
                        containerSize: p.containerSize || null,
                        containerType: p.containerType || null,
                        rate: Number(p.rate) || 0,
                        unit: p.unit || 'PER_CONTAINER',
                        gstRate: p.gstRate !== undefined ? Number(p.gstRate) : 18,
                        isActive: true,
                        isPartyOverride: true,
                        isDefaultMaster: false,
                    });
                });
            }
            else {
                // No custom rates configured for party: Map directly from active ChargeMaster
                rates = masterCharges.map((ch, idx) => ({
                    id: `cm-${ch.id}`,
                    chargeMasterId: ch.id,
                    code: ch.code,
                    srNo: idx + 1,
                    description: ch.name,
                    hsnSacCode: ch.hsnSacCode || '996719',
                    rate: ch.defaultRate || 0,
                    unit: ch.unit || 'PER_CONTAINER',
                    gstRate: ch.gstRate || 18,
                    isActive: ch.isActive,
                    isPartyOverride: false,
                    isDefaultMaster: true,
                }));
            }
            return res.json({
                partyId: party.id,
                partyName: party.legalName || party.tradeName,
                hasCustomRates,
                rates,
            });
        }
        catch (err) {
            return sendControllerError(res, err, 'Unable to process party request. Please try again.');
        }
    }
    static async updatePartyRates(req, res) {
        try {
            const { id } = req.params;
            const { rates } = req.body;
            if (!Array.isArray(rates)) {
                return res.status(400).json({ error: 'Rates array is required' });
            }
            const party = await prisma.party.findUnique({ where: { id } });
            if (!party) {
                return res.status(404).json({ error: 'Party not found' });
            }
            const cleanRates = rates
                .map((r, idx) => {
                const containerSize = normalizeContainerSize(r.containerSize);
                const containerType = normalizeContainerType(r.containerType);
                return {
                    id: r.id || `pr-${Date.now()}-${idx + 1}`,
                    chargeMasterId: r.chargeMasterId || null,
                    code: r.code || undefined,
                    billFormat: r.billFormat || 'ALL',
                    srNo: idx + 1,
                    description: String(r.description || r.chargeName || '').trim().replace(/\s+/g, ' ').toUpperCase(),
                    hsnSacCode: String(r.hsnSacCode || '996719').trim(),
                    containerSize,
                    containerType,
                    rate: Number(r.rate) || 0,
                    unit: String(r.unit || 'PER_CONTAINER').trim(),
                    gstRate: Number(r.gstRate !== undefined ? r.gstRate : 18),
                    isActive: r.isActive !== false,
                };
            })
                .filter((r) => r.description.length > 0);
            // Validate containerSize/Type if explicitly provided, and reject duplicate (description, size, type) combinations
            const seenCombos = new Set();
            for (const r of cleanRates) {
                if (r.containerSize && !ALLOWED_CONTAINER_SIZES.has(r.containerSize)) {
                    return res.status(400).json({
                        error: `Invalid container size "${r.containerSize}". Allowed values: 20 FT, 40 FT.`,
                    });
                }
                if (r.containerType && !ALLOWED_CONTAINER_TYPES.has(r.containerType)) {
                    return res.status(400).json({
                        error: `Invalid container/cargo type "${r.containerType}". Allowed values: HAZ, GEN, REF, FT, OT.`,
                    });
                }
                const comboKey = `${r.description}||${r.containerSize || ''}||${r.containerType || ''}`;
                if (seenCombos.has(comboKey)) {
                    const spec = [r.containerSize, r.containerType].filter(Boolean).join(' / ') || 'Legacy / Any';
                    return res.status(409).json({
                        error: `Duplicate tariff combination: "${r.description}" (${spec}) already exists for this party.`,
                    });
                }
                seenCombos.add(comboKey);
            }
            const existingNotes = party.notes || '';
            const notesWithoutRates = stripPartyRatesTag(existingNotes);
            const updatedNotes = cleanRates.length > 0
                ? (notesWithoutRates
                    ? `${notesWithoutRates}\n[PARTY_RATES_START]${JSON.stringify(cleanRates)}[PARTY_RATES_END]`
                    : `[PARTY_RATES_START]${JSON.stringify(cleanRates)}[PARTY_RATES_END]`)
                : (notesWithoutRates || null);
            const updated = await prisma.party.update({
                where: { id },
                data: { notes: updatedNotes },
            });
            await logAudit({
                action: 'UPDATE',
                entityType: 'PARTY',
                entityId: id,
                details: `Configured party-specific rates (${cleanRates.length} charges) for ${updated.legalName}`,
                req,
            });
            invalidateDashboardCache();
            return res.json({
                success: true,
                partyId: updated.id,
                hasCustomRates: cleanRates.length > 0,
                rates: cleanRates,
            });
        }
        catch (err) {
            return sendControllerError(res, err, 'Unable to process party request. Please try again.');
        }
    }
    static async resolveRates(req, res) {
        try {
            const { id } = req.params;
            const { billType = 'HT', containerCount = 1, requestedDescriptions } = req.body;
            const party = await prisma.party.findUnique({
                where: { id },
                select: { id: true, legalName: true, notes: true },
            });
            if (!party) {
                return res.status(404).json({ error: 'Party not found' });
            }
            let partyRates = [];
            if (party.notes) {
                const match = party.notes.match(/\[PARTY_RATES_START\]([\s\S]*?)\[PARTY_RATES_END\]/) ||
                    party.notes.match(/\[PARTY_RATES:(\[[\s\S]*?\])\]/);
                if (match && match[1]) {
                    try {
                        partyRates = JSON.parse(match[1]);
                    }
                    catch (e) {
                        console.error('Error parsing party rates in resolveRates:', e);
                    }
                }
            }
            const chargeMasterItems = await prisma.chargeMaster.findMany({
                where: { isActive: true },
                orderBy: { code: 'asc' },
            });
            const descriptionsToResolve = Array.isArray(requestedDescriptions) && requestedDescriptions.length > 0
                ? requestedDescriptions
                : (partyRates.length > 0
                    ? partyRates.filter((r) => r.isActive !== false).map((r) => r.description)
                    : chargeMasterItems.map((cm) => cm.name));
            const resolvedItems = descriptionsToResolve.map((desc, idx) => {
                const normalizedDesc = desc.trim().toLowerCase();
                const cmMatch = chargeMasterItems.find((cm) => cm.name.trim().toLowerCase() === normalizedDesc ||
                    cm.name.trim().toLowerCase().includes(normalizedDesc) ||
                    normalizedDesc.includes(cm.name.trim().toLowerCase()));
                const partyRateMatch = partyRates.find((p) => p.isActive !== false && ((p.chargeMasterId && cmMatch && p.chargeMasterId === cmMatch.id) ||
                    p.description.trim().toLowerCase() === normalizedDesc ||
                    p.description.trim().toLowerCase().includes(normalizedDesc) ||
                    normalizedDesc.includes(p.description.trim().toLowerCase())));
                if (partyRateMatch) {
                    const unit = partyRateMatch.unit || cmMatch?.unit || 'PER_CONTAINER';
                    const qty = unit === 'PER_CONTAINER' ? Math.max(1, Number(containerCount)) : 1;
                    const rate = Number(partyRateMatch.rate) || 0;
                    return {
                        srNo: idx + 1,
                        chargeMasterId: partyRateMatch.chargeMasterId || cmMatch?.id || null,
                        code: cmMatch?.code || undefined,
                        description: partyRateMatch.description,
                        hsnSacCode: partyRateMatch.hsnSacCode || cmMatch?.hsnSacCode || '996719',
                        rate,
                        unit,
                        quantity: qty,
                        amount: rate * qty,
                        gstRate: partyRateMatch.gstRate !== undefined ? Number(partyRateMatch.gstRate) : (cmMatch?.gstRate || 18),
                        source: 'PARTY_RATE',
                    };
                }
                if (cmMatch) {
                    const unit = cmMatch.unit || 'PER_CONTAINER';
                    const qty = unit === 'PER_CONTAINER' ? Math.max(1, Number(containerCount)) : 1;
                    const rate = Number(cmMatch.defaultRate) || 0;
                    return {
                        srNo: idx + 1,
                        chargeMasterId: cmMatch.id,
                        code: cmMatch.code,
                        description: cmMatch.name,
                        hsnSacCode: cmMatch.hsnSacCode || '996719',
                        rate,
                        unit,
                        quantity: qty,
                        amount: rate * qty,
                        gstRate: cmMatch.gstRate || 18,
                        source: 'CHARGE_MASTER',
                    };
                }
                return {
                    srNo: idx + 1,
                    chargeMasterId: null,
                    description: desc,
                    hsnSacCode: '996719',
                    rate: 0,
                    unit: 'PER_CONTAINER',
                    quantity: Math.max(1, Number(containerCount)),
                    amount: 0,
                    gstRate: 18,
                    source: 'ZERO_DEFAULT',
                };
            });
            return res.json({
                partyId: party.id,
                containerCount: Number(containerCount) || 1,
                items: resolvedItems,
            });
        }
        catch (err) {
            return sendControllerError(res, err, 'Unable to process party request. Please try again.');
        }
    }
    // Backward-compatible /parties/:id/charges endpoints backed safely by Party.notes JSON storage
    static async getCharges(req, res) {
        try {
            const { id } = req.params;
            const { billFormat } = req.query;
            const party = await prisma.party.findUnique({
                where: { id },
                select: { id: true, notes: true },
            });
            if (!party)
                return res.status(404).json({ error: 'Party not found' });
            let parsed = [];
            if (party.notes) {
                const m = party.notes.match(/\[PARTY_RATES_START\]([\s\S]*?)\[PARTY_RATES_END\]/) ||
                    party.notes.match(/\[PARTY_RATES:(\[[\s\S]*?\])\]/);
                if (m && m[1]) {
                    try {
                        parsed = JSON.parse(m[1]);
                    }
                    catch {
                        parsed = [];
                    }
                }
            }
            if (!Array.isArray(parsed))
                parsed = [];
            const charges = parsed
                .filter((r) => r && r.isActive !== false && (!billFormat || billFormat === 'ALL' || !r.billFormat || r.billFormat === 'ALL' || r.billFormat === String(billFormat)))
                .map((r, idx) => ({
                id: r.id || `pr-${idx + 1}`,
                partyId: id,
                chargeMasterId: r.chargeMasterId || null,
                chargeMaster: r.hsnSacCode ? { hsnSacCode: r.hsnSacCode } : null,
                chargeName: r.chargeName || r.description || '',
                billFormat: r.billFormat || 'ALL',
                description: r.description || r.chargeName || '',
                containerSize: r.containerSize || null,
                containerType: r.containerType || null,
                rate: Number(r.rate) || 0,
                unit: r.unit || 'PER_CONTAINER',
                gstRate: Number(r.gstRate !== undefined ? r.gstRate : 18),
                isActive: r.isActive !== false,
            }));
            return res.json(charges);
        }
        catch (err) {
            return sendControllerError(res, err, 'Unable to process party request. Please try again.');
        }
    }
    static async saveCharge(req, res) {
        try {
            const { id: partyId } = req.params;
            const { id: chargeId, chargeMasterId, chargeName, billFormat = 'ALL', description, containerSize, containerType, rate = 0, unit = 'PER_CONTAINER', gstRate = 18.0, isActive = true } = req.body;
            const effectiveName = String(chargeName || description || '').trim().replace(/\s+/g, ' ').toUpperCase();
            if (!effectiveName)
                return res.status(400).json({ error: 'Charge Name is required.' });
            const normSize = normalizeContainerSize(containerSize);
            const normType = normalizeContainerType(containerType);
            if (normSize && !ALLOWED_CONTAINER_SIZES.has(normSize)) {
                return res.status(400).json({ error: `Invalid container size "${normSize}". Allowed values: 20 FT, 40 FT.` });
            }
            if (normType && !ALLOWED_CONTAINER_TYPES.has(normType)) {
                return res.status(400).json({ error: `Invalid container/cargo type "${normType}". Allowed values: HAZ, GEN, REF, FT, OT.` });
            }
            const party = await prisma.party.findUnique({ where: { id: partyId } });
            if (!party)
                return res.status(404).json({ error: 'Party not found' });
            let parsed = [];
            if (party.notes) {
                const m = party.notes.match(/\[PARTY_RATES_START\]([\s\S]*?)\[PARTY_RATES_END\]/) ||
                    party.notes.match(/\[PARTY_RATES:(\[[\s\S]*?\])\]/);
                if (m && m[1]) {
                    try {
                        parsed = JSON.parse(m[1]);
                    }
                    catch {
                        parsed = [];
                    }
                }
            }
            if (!Array.isArray(parsed))
                parsed = [];
            const record = {
                id: chargeId || `pr-${Date.now()}`,
                chargeMasterId: chargeMasterId || null,
                chargeName: effectiveName,
                billFormat,
                description: (description && String(description).trim().replace(/\s+/g, ' ').toUpperCase()) || effectiveName,
                containerSize: normSize,
                containerType: normType,
                rate: Number(rate) || 0,
                unit,
                gstRate: Number(gstRate) || 18.0,
                isActive: Boolean(isActive),
            };
            const existingIdx = chargeId ? parsed.findIndex((r) => r.id === chargeId) : -1;
            const dupIdx = parsed.findIndex((r, i) => i !== existingIdx &&
                String(r.description || r.chargeName || '').trim().replace(/\s+/g, ' ').toUpperCase() === record.description &&
                (normalizeContainerSize(r.containerSize) || '') === (normSize || '') &&
                (normalizeContainerType(r.containerType) || '') === (normType || ''));
            if (dupIdx >= 0) {
                const spec = [normSize, normType].filter(Boolean).join(' / ') || 'Legacy / Any';
                return res.status(409).json({
                    error: `Duplicate tariff combination: "${record.description}" (${spec}) already exists for this party.`,
                });
            }
            if (existingIdx >= 0)
                parsed[existingIdx] = { ...parsed[existingIdx], ...record };
            else
                parsed.push(record);
            const cleaned = (party.notes || '')
                .replace(/\[PARTY_RATES_START\][\s\S]*?\[PARTY_RATES_END\]/g, '')
                .replace(/\[PARTY_RATES:[\s\S]*?\]/g, '')
                .trim();
            const updatedNotes = cleaned
                ? `${cleaned}\n[PARTY_RATES_START]${JSON.stringify(parsed)}[PARTY_RATES_END]`
                : `[PARTY_RATES_START]${JSON.stringify(parsed)}[PARTY_RATES_END]`;
            await prisma.party.update({ where: { id: partyId }, data: { notes: updatedNotes } });
            await logAudit({
                action: existingIdx >= 0 ? 'UPDATE' : 'CREATE',
                entityType: 'PARTY',
                entityId: partyId,
                details: `${existingIdx >= 0 ? 'Updated' : 'Added'} party-specific charge '${record.chargeName}' (Rate: ₹${record.rate})`,
                req,
            });
            return res.status(existingIdx >= 0 ? 200 : 201).json({ ...record, partyId });
        }
        catch (err) {
            return sendControllerError(res, err, 'Unable to process party request. Please try again.');
        }
    }
    static async deleteCharge(req, res) {
        try {
            const { id: partyId, chargeId } = req.params;
            const party = await prisma.party.findUnique({ where: { id: partyId } });
            if (!party)
                return res.status(404).json({ error: 'Party not found' });
            let parsed = [];
            if (party.notes) {
                const m = party.notes.match(/\[PARTY_RATES_START\]([\s\S]*?)\[PARTY_RATES_END\]/) ||
                    party.notes.match(/\[PARTY_RATES:(\[[\s\S]*?\])\]/);
                if (m && m[1]) {
                    try {
                        parsed = JSON.parse(m[1]);
                    }
                    catch {
                        parsed = [];
                    }
                }
            }
            const next = Array.isArray(parsed) ? parsed.filter((r) => r.id !== chargeId) : [];
            const cleaned = (party.notes || '')
                .replace(/\[PARTY_RATES_START\][\s\S]*?\[PARTY_RATES_END\]/g, '')
                .replace(/\[PARTY_RATES:[\s\S]*?\]/g, '')
                .trim();
            const updatedNotes = next.length > 0
                ? (cleaned ? `${cleaned}\n[PARTY_RATES_START]${JSON.stringify(next)}[PARTY_RATES_END]` : `[PARTY_RATES_START]${JSON.stringify(next)}[PARTY_RATES_END]`)
                : cleaned;
            await prisma.party.update({ where: { id: partyId }, data: { notes: updatedNotes } });
            await logAudit({
                action: 'DELETE',
                entityType: 'PARTY',
                entityId: partyId,
                details: `Deleted party-specific charge ${chargeId}`,
                req,
            });
            return res.json({ message: 'Party charge configuration removed successfully.' });
        }
        catch (err) {
            return sendControllerError(res, err, 'Unable to process party request. Please try again.');
        }
    }
}

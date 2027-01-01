import prisma, { sendControllerError } from '../prisma.js';
import { logAudit } from '../middleware/audit.js';
import { invalidateDashboardCache } from './reportController.js';
export class ExporterController {
    static async getAll(req, res) {
        try {
            const search = String(req.query.search || '').trim();
            const statusParam = String(req.query.status || '').trim().toUpperCase();
            const includeArchived = req.query.includeArchived === 'true' || statusParam === 'ALL';
            const partyId = req.query.partyId ? String(req.query.partyId) : undefined;
            const where = {};
            if (statusParam === 'ARCHIVED') {
                where.isActive = false;
            }
            else if (!includeArchived) {
                where.isActive = true;
            }
            if (partyId) {
                where.partyId = partyId;
            }
            if (search) {
                where.OR = [
                    { name: { contains: search, mode: 'insensitive' } },
                    { iecCode: { contains: search, mode: 'insensitive' } },
                    { gstin: { contains: search, mode: 'insensitive' } },
                    { city: { contains: search, mode: 'insensitive' } },
                    { contactPerson: { contains: search, mode: 'insensitive' } },
                    { party: { legalName: { contains: search, mode: 'insensitive' } } },
                ];
            }
            const exporters = await prisma.exporter.findMany({
                where,
                orderBy: { name: 'asc' },
                include: {
                    party: { select: { id: true, legalName: true, tradeName: true, gstin: true, isActive: true } },
                    _count: { select: { jobs: true, containers: true, invoices: true, dataEntryRecords: true } },
                },
            });
            return res.json(exporters);
        }
        catch (err) {
            return sendControllerError(res, err, 'Unable to process exporter request. Please try again.');
        }
    }
    static async create(req, res) {
        try {
            const { name, gstin, iecCode, address, city, state, stateCode, pincode, contactPerson, phone, email, notes, partyId, } = req.body;
            const cleanName = String(name || '').trim();
            if (!cleanName) {
                return res.status(400).json({ error: 'Exporter Name is required' });
            }
            const dup = await prisma.exporter.findFirst({
                where: { name: { equals: cleanName, mode: 'insensitive' }, isActive: true },
                select: { id: true, name: true },
            });
            if (dup) {
                return res.status(409).json({
                    error: `An active exporter named "${dup.name}" already exists.`,
                });
            }
            let validPartyId = null;
            if (partyId && String(partyId).trim()) {
                const party = await prisma.party.findUnique({ where: { id: String(partyId).trim() }, select: { id: true } });
                if (!party)
                    return res.status(400).json({ error: 'Selected party does not exist.' });
                validPartyId = party.id;
            }
            const exporter = await prisma.exporter.create({
                data: {
                    name: cleanName,
                    gstin: gstin ? String(gstin).trim().toUpperCase() : null,
                    iecCode: iecCode ? String(iecCode).trim().toUpperCase() : null,
                    address: address || null,
                    city: city || null,
                    state: state || null,
                    stateCode: stateCode || null,
                    pincode: pincode || null,
                    contactPerson: contactPerson || null,
                    phone: phone || null,
                    email: email ? String(email).trim() : null,
                    notes: notes || null,
                    partyId: validPartyId,
                },
                include: {
                    party: { select: { id: true, legalName: true, tradeName: true, gstin: true, isActive: true } },
                    _count: { select: { jobs: true, containers: true, invoices: true, dataEntryRecords: true } },
                },
            });
            await logAudit({
                action: 'CREATE',
                entityType: 'EXPORTER',
                entityId: exporter.id,
                details: `Created exporter: ${exporter.name}${exporter.party ? ` (linked to ${exporter.party.legalName})` : ''}`,
                req,
            });
            invalidateDashboardCache();
            return res.status(201).json(exporter);
        }
        catch (err) {
            return sendControllerError(res, err, 'Unable to process exporter request. Please try again.');
        }
    }
    static async update(req, res) {
        try {
            const { id } = req.params;
            const existing = await prisma.exporter.findUnique({ where: { id } });
            if (!existing) {
                return res.status(404).json({ error: 'Exporter not found.' });
            }
            const { name, gstin, iecCode, address, city, state, stateCode, pincode, contactPerson, phone, email, notes, partyId, } = req.body;
            const data = {};
            if (name !== undefined) {
                const cleanName = String(name || '').trim();
                if (!cleanName)
                    return res.status(400).json({ error: 'Exporter Name cannot be empty.' });
                const dup = await prisma.exporter.findFirst({
                    where: { id: { not: id }, name: { equals: cleanName, mode: 'insensitive' }, isActive: true },
                    select: { id: true, name: true },
                });
                if (dup) {
                    return res.status(409).json({ error: `Another active exporter named "${dup.name}" already exists.` });
                }
                data.name = cleanName;
            }
            if (gstin !== undefined)
                data.gstin = gstin ? String(gstin).trim().toUpperCase() : null;
            if (iecCode !== undefined)
                data.iecCode = iecCode ? String(iecCode).trim().toUpperCase() : null;
            if (address !== undefined)
                data.address = address || null;
            if (city !== undefined)
                data.city = city || null;
            if (state !== undefined)
                data.state = state || null;
            if (stateCode !== undefined)
                data.stateCode = stateCode || null;
            if (pincode !== undefined)
                data.pincode = pincode || null;
            if (contactPerson !== undefined)
                data.contactPerson = contactPerson || null;
            if (phone !== undefined)
                data.phone = phone || null;
            if (email !== undefined)
                data.email = email ? String(email).trim() : null;
            if (notes !== undefined)
                data.notes = notes || null;
            if (partyId !== undefined) {
                if (partyId && String(partyId).trim()) {
                    const party = await prisma.party.findUnique({ where: { id: String(partyId).trim() }, select: { id: true } });
                    if (!party)
                        return res.status(400).json({ error: 'Selected party does not exist.' });
                    data.partyId = party.id;
                }
                else {
                    data.partyId = null;
                }
            }
            const updated = await prisma.exporter.update({
                where: { id },
                data,
                include: {
                    party: { select: { id: true, legalName: true, tradeName: true, gstin: true, isActive: true } },
                    _count: { select: { jobs: true, containers: true, invoices: true, dataEntryRecords: true } },
                },
            });
            await logAudit({
                action: 'UPDATE',
                entityType: 'EXPORTER',
                entityId: id,
                details: `Updated exporter: ${updated.name}`,
                req,
            });
            invalidateDashboardCache();
            return res.json(updated);
        }
        catch (err) {
            return sendControllerError(res, err, 'Unable to process exporter request. Please try again.');
        }
    }
    static async archive(req, res) {
        try {
            const { id } = req.params;
            const existing = await prisma.exporter.findUnique({ where: { id } });
            if (!existing)
                return res.status(404).json({ error: 'Exporter not found.' });
            if (!existing.isActive)
                return res.status(400).json({ error: `${existing.name} is already archived.` });
            const updated = await prisma.exporter.update({
                where: { id },
                data: { isActive: false, archivedAt: new Date() },
                include: { party: { select: { id: true, legalName: true, tradeName: true, gstin: true, isActive: true } } },
            });
            await logAudit({
                action: 'ARCHIVE',
                entityType: 'EXPORTER',
                entityId: id,
                details: `Archived exporter: ${existing.name}`,
                req,
            });
            return res.json({ success: true, message: `${existing.name} archived.`, exporter: updated });
        }
        catch (err) {
            return sendControllerError(res, err, 'Unable to archive exporter.');
        }
    }
    static async restore(req, res) {
        try {
            const { id } = req.params;
            const existing = await prisma.exporter.findUnique({ where: { id } });
            if (!existing)
                return res.status(404).json({ error: 'Exporter not found.' });
            if (existing.isActive)
                return res.status(400).json({ error: `${existing.name} is already active.` });
            const updated = await prisma.exporter.update({
                where: { id },
                data: { isActive: true, archivedAt: null },
                include: { party: { select: { id: true, legalName: true, tradeName: true, gstin: true, isActive: true } } },
            });
            await logAudit({
                action: 'RESTORE',
                entityType: 'EXPORTER',
                entityId: id,
                details: `Restored exporter: ${existing.name}`,
                req,
            });
            return res.json({ success: true, message: `${existing.name} restored to active list.`, exporter: updated });
        }
        catch (err) {
            return sendControllerError(res, err, 'Unable to restore exporter.');
        }
    }
    static async delete(req, res) {
        try {
            const { id } = req.params;
            const existing = await prisma.exporter.findUnique({ where: { id } });
            if (!existing)
                return res.status(404).json({ error: 'Exporter not found.' });
            const [jobs, containers, invoices, dataEntries] = await Promise.all([
                prisma.job.count({ where: { exporterId: id } }),
                prisma.container.count({ where: { exporterId: id } }),
                prisma.invoice.count({ where: { exporterId: id } }),
                prisma.dataEntryRecord.count({ where: { exporterId: id } }),
            ]);
            const blockers = [];
            if (invoices > 0)
                blockers.push(`${invoices} invoice(s)`);
            if (jobs > 0)
                blockers.push(`${jobs} job(s)`);
            if (containers > 0)
                blockers.push(`${containers} container(s)`);
            if (dataEntries > 0)
                blockers.push(`${dataEntries} operational record(s)`);
            if (blockers.length > 0) {
                return res.status(409).json({
                    error: `Cannot permanently delete ${existing.name} because it is linked to ${blockers.join(', ')}. Archive / Deactivate it instead to preserve historical records.`,
                    canArchive: true,
                });
            }
            await prisma.exporter.delete({ where: { id } });
            await logAudit({
                action: 'DELETE',
                entityType: 'EXPORTER',
                entityId: id,
                details: `Permanently deleted unused exporter: ${existing.name}`,
                req,
            });
            return res.json({ success: true, message: `${existing.name} permanently deleted.` });
        }
        catch (err) {
            return sendControllerError(res, err, 'Unable to process exporter request. Please try again.');
        }
    }
}

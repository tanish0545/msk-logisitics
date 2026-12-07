import prisma from '../prisma.js';
import { logAudit } from '../middleware/audit.js';
import { invalidateDashboardCache } from './reportController.js';
export class PartyController {
    static async getAll(req, res) {
        try {
            const search = (req.query.search || '').trim();
            const where = {};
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
                    partyCharges: {
                        include: { chargeMaster: true },
                        orderBy: { createdAt: 'asc' },
                    },
                    _count: {
                        select: { invoices: true, jobs: true, containers: true },
                    },
                    invoices: {
                        select: { balanceAmount: true, grandTotal: true },
                    },
                },
                orderBy: { createdAt: 'desc' },
            });
            const enriched = parties.map((p) => {
                const totalBilled = p.invoices.reduce((sum, inv) => sum + inv.grandTotal, 0);
                const outstanding = p.invoices.reduce((sum, inv) => sum + inv.balanceAmount, 0);
                return {
                    ...p,
                    totalBilled,
                    outstanding,
                    invoicesCount: p._count.invoices,
                    jobsCount: p._count.jobs,
                    containersCount: p._count.containers,
                };
            });
            return res.json(enriched);
        }
        catch (err) {
            return res.status(500).json({ error: err.message });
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
                    partyCharges: {
                        include: { chargeMaster: true },
                        orderBy: { createdAt: 'asc' },
                    },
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
                },
            });
            if (!party) {
                return res.status(404).json({ error: 'Party not found' });
            }
            const totalBilled = party.invoices.reduce((sum, inv) => sum + inv.grandTotal, 0);
            const outstanding = party.invoices.reduce((sum, inv) => sum + inv.balanceAmount, 0);
            return res.json({
                ...party,
                totalBilled,
                outstanding,
            });
        }
        catch (err) {
            return res.status(500).json({ error: err.message });
        }
    }
    static async create(req, res) {
        try {
            const { legalName, tradeName, gstin, gstStatus = 'Active', registeredAddress, billingAddress, shippingAddress, city, state, stateCode, pincode, contactPerson, mobile, email, vendorCode, notes, isGstVerified = false, } = req.body;
            if (!legalName || !gstin || !registeredAddress) {
                return res.status(400).json({ error: 'Legal Name, GSTIN, and Registered Address are required' });
            }
            const cleanGstin = gstin.trim().toUpperCase();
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
                    email,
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
            // If initial charges provided, create them
            if (Array.isArray(req.body.charges) && req.body.charges.length > 0) {
                for (const ch of req.body.charges) {
                    if (ch.chargeName) {
                        await prisma.partyCharge.create({
                            data: {
                                partyId: party.id,
                                chargeMasterId: ch.chargeMasterId || null,
                                chargeName: ch.chargeName.trim(),
                                billFormat: ch.billFormat || 'ALL',
                                description: ch.description || null,
                                rate: Number(ch.rate) || 0,
                                unit: ch.unit || 'PER_CONTAINER',
                                gstRate: Number(ch.gstRate) || 18.0,
                                isActive: ch.isActive !== false,
                            },
                        });
                    }
                }
            }
            invalidateDashboardCache();
            return res.status(201).json(party);
        }
        catch (err) {
            return res.status(500).json({ error: err.message });
        }
    }
    static async update(req, res) {
        try {
            const { id } = req.params;
            const existing = await prisma.party.findUnique({ where: { id } });
            if (!existing) {
                return res.status(404).json({ error: 'Party not found' });
            }
            const data = { ...req.body };
            delete data.id;
            delete data.createdAt;
            delete data.updatedAt;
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
                oldValues: existing,
                newValues: updated,
                req,
            });
            invalidateDashboardCache();
            return res.json(updated);
        }
        catch (err) {
            return res.status(500).json({ error: err.message });
        }
    }
    static async delete(req, res) {
        try {
            const { id } = req.params;
            const invoiceCount = await prisma.invoice.count({ where: { partyId: id } });
            if (invoiceCount > 0) {
                return res.status(400).json({
                    error: `Cannot delete party with ${invoiceCount} existing invoices. Deactivate or archive instead.`,
                });
            }
            const deleted = await prisma.party.delete({ where: { id } });
            await logAudit({
                action: 'DELETE',
                entityType: 'PARTY',
                entityId: id,
                details: `Deleted party ${deleted.legalName}`,
                req,
            });
            invalidateDashboardCache();
            return res.json({ message: 'Party deleted successfully' });
        }
        catch (err) {
            return res.status(500).json({ error: err.message });
        }
    }
    static async getCharges(req, res) {
        try {
            const { id } = req.params;
            const { billFormat } = req.query;
            const where = { partyId: id };
            if (billFormat && billFormat !== 'ALL') {
                where.OR = [
                    { billFormat: String(billFormat) },
                    { billFormat: 'ALL' },
                ];
            }
            const charges = await prisma.partyCharge.findMany({
                where,
                include: { chargeMaster: true },
                orderBy: { createdAt: 'asc' },
            });
            return res.json(charges);
        }
        catch (err) {
            return res.status(500).json({ error: err.message });
        }
    }
    static async saveCharge(req, res) {
        try {
            const { id: partyId } = req.params;
            const { id: chargeId, chargeMasterId, chargeName, billFormat = 'ALL', description, rate = 0, unit = 'PER_CONTAINER', gstRate = 18.0, isActive = true, } = req.body;
            if (!chargeName || !chargeName.trim()) {
                return res.status(400).json({ error: 'Charge Name is required.' });
            }
            let charge;
            if (chargeId) {
                charge = await prisma.partyCharge.update({
                    where: { id: chargeId },
                    data: {
                        chargeMasterId: chargeMasterId || null,
                        chargeName: chargeName.trim(),
                        billFormat,
                        description: description?.trim() || null,
                        rate: Number(rate) || 0,
                        unit,
                        gstRate: Number(gstRate) || 18.0,
                        isActive: Boolean(isActive),
                    },
                    include: { chargeMaster: true },
                });
            }
            else {
                charge = await prisma.partyCharge.create({
                    data: {
                        partyId,
                        chargeMasterId: chargeMasterId || null,
                        chargeName: chargeName.trim(),
                        billFormat,
                        description: description?.trim() || null,
                        rate: Number(rate) || 0,
                        unit,
                        gstRate: Number(gstRate) || 18.0,
                        isActive: Boolean(isActive),
                    },
                    include: { chargeMaster: true },
                });
            }
            await logAudit({
                action: chargeId ? 'UPDATE' : 'CREATE',
                entityType: 'PARTY',
                entityId: partyId,
                details: `${chargeId ? 'Updated' : 'Added'} party-specific charge '${charge.chargeName}' (Rate: ₹${charge.rate})`,
                req,
            });
            return res.status(chargeId ? 200 : 201).json(charge);
        }
        catch (err) {
            return res.status(500).json({ error: err.message });
        }
    }
    static async deleteCharge(req, res) {
        try {
            const { id: partyId, chargeId } = req.params;
            await prisma.partyCharge.delete({
                where: { id: chargeId },
            });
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
            return res.status(500).json({ error: err.message });
        }
    }
}

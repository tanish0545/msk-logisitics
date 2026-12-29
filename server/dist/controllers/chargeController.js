import prisma, { sendControllerError } from '../prisma.js';
import { logAudit } from '../middleware/audit.js';
import { DEFAULT_HT_SERVICE_SPECS, HT_DEFAULT_SAC_CODE } from '../constants/htCharges.js';
let htSeedPromise = null;
let htSeedDone = false;
export async function ensureDefaultHtChargesInDb() {
    if (htSeedDone)
        return;
    if (htSeedPromise)
        return htSeedPromise;
    htSeedPromise = (async () => {
        try {
            const existing = await prisma.chargeMaster.findMany({
                select: { id: true, code: true, name: true, defaultRate: true },
            });
            const byCode = new Map(existing.map((c) => [c.code, c]));
            for (const spec of DEFAULT_HT_SERVICE_SPECS) {
                if (byCode.has(spec.code))
                    continue;
                const legacySource = spec.legacyRateSourceCode ? byCode.get(spec.legacyRateSourceCode) : undefined;
                await prisma.chargeMaster.create({
                    data: {
                        code: spec.code,
                        name: spec.name,
                        category: 'HANDLING_TRANSPORT',
                        hsnSacCode: HT_DEFAULT_SAC_CODE,
                        unit: 'PER_CONTAINER',
                        defaultRate: legacySource?.defaultRate ?? 0,
                        gstRate: 18.0,
                        isActive: true,
                        description: 'Standard H&T service preset (SAC 999799)',
                    },
                });
            }
            htSeedDone = true;
        }
        catch (err) {
            console.warn('[ChargeMaster] Non-fatal H&T preset check warning:', err?.message);
        }
        finally {
            htSeedPromise = null;
        }
    })();
    return htSeedPromise;
}
export class ChargeController {
    static async getAll(req, res) {
        try {
            await ensureDefaultHtChargesInDb();
            const { category, activeOnly } = req.query;
            const where = {};
            if (category)
                where.category = String(category);
            if (activeOnly === 'true')
                where.isActive = true;
            const charges = await prisma.chargeMaster.findMany({
                where,
                orderBy: { code: 'asc' },
            });
            // Keep the 11 standard H&T presets ordered strictly 1..11 when present
            const orderMap = new Map(DEFAULT_HT_SERVICE_SPECS.map((s, idx) => [s.name, idx]));
            charges.sort((a, b) => {
                const idxA = orderMap.get(a.name.trim().toUpperCase());
                const idxB = orderMap.get(b.name.trim().toUpperCase());
                if (idxA !== undefined && idxB !== undefined) {
                    if (idxA !== idxB)
                        return idxA - idxB;
                    const aHt = a.code.startsWith('HT-') ? 0 : 1;
                    const bHt = b.code.startsWith('HT-') ? 0 : 1;
                    if (aHt !== bHt)
                        return aHt - bHt;
                }
                if (idxA !== undefined)
                    return -1;
                if (idxB !== undefined)
                    return 1;
                return a.code.localeCompare(b.code);
            });
            return res.json(charges);
        }
        catch (err) {
            return sendControllerError(res, err, 'Unable to process charge request. Please try again.');
        }
    }
    static async create(req, res) {
        try {
            const { code, name, category = 'LOGISTICS', hsnSacCode = '996719', unit = 'PER_CONTAINER', defaultRate = 0, gstRate = 18.0, isActive = true, description } = req.body;
            if (!name)
                return res.status(400).json({ error: 'Charge Name is required' });
            let chargeCode = code;
            if (!chargeCode) {
                const count = await prisma.chargeMaster.count();
                chargeCode = `CHG-${String(count + 1).padStart(3, '0')}`;
            }
            const charge = await prisma.chargeMaster.create({
                data: {
                    code: chargeCode,
                    name,
                    category,
                    hsnSacCode,
                    unit,
                    defaultRate: Number(defaultRate || 0),
                    gstRate: Number(gstRate || 18.0),
                    isActive: Boolean(isActive),
                    description,
                },
            });
            await logAudit({
                action: 'CREATE',
                entityType: 'CHARGE',
                entityId: charge.id,
                details: `Created charge: ${charge.name} (${charge.code})`,
                req,
            });
            return res.status(201).json(charge);
        }
        catch (err) {
            return sendControllerError(res, err, 'Unable to process charge request. Please try again.');
        }
    }
    static async update(req, res) {
        try {
            const { id } = req.params;
            const data = { ...req.body };
            delete data.id;
            if (data.defaultRate !== undefined)
                data.defaultRate = Number(data.defaultRate);
            if (data.gstRate !== undefined)
                data.gstRate = Number(data.gstRate);
            const updated = await prisma.chargeMaster.update({
                where: { id },
                data,
            });
            return res.json(updated);
        }
        catch (err) {
            return sendControllerError(res, err, 'Unable to process charge request. Please try again.');
        }
    }
    static async delete(req, res) {
        try {
            const { id } = req.params;
            await prisma.chargeMaster.delete({ where: { id } });
            return res.json({ message: 'Charge deleted successfully' });
        }
        catch (err) {
            return sendControllerError(res, err, 'Unable to process charge request. Please try again.');
        }
    }
}

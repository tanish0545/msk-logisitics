import prisma, { sendControllerError } from '../prisma.js';
import { logAudit } from '../middleware/audit.js';
import { DEFAULT_HT_SERVICE_SPECS, HT_DEFAULT_SAC_CODE } from '../constants/htCharges.js';
let htSeedPromise = null;
let htSeedDone = false;
export async function ensureDefaultHtChargesInDb() {
    if (htSeedDone)
        return { ensured: DEFAULT_HT_SERVICE_SPECS.length };
    if (htSeedPromise) {
        await htSeedPromise;
        return { ensured: DEFAULT_HT_SERVICE_SPECS.length };
    }
    const DEFAULT_HT_RATES = {
        'HT-01': 45000,
        'HT-02': 5000,
        'HT-03': 8000,
        'HT-04': 850,
        'HT-05': 4200,
        'HT-06': 0,
        'HT-07': 2800,
        'HT-08': 0,
        'HT-09': 0,
        'HT-10': 0,
        'HT-11': 0,
    };
    htSeedPromise = (async () => {
        try {
            const existing = await prisma.chargeMaster.findMany({
                select: { id: true, code: true, defaultRate: true },
            });
            const byCode = new Map(existing.map((c) => [c.code, c]));
            for (const spec of DEFAULT_HT_SERVICE_SPECS) {
                if (byCode.has(spec.code))
                    continue;
                const legacySource = spec.legacyRateSourceCode ? byCode.get(spec.legacyRateSourceCode) : undefined;
                const fallbackRate = legacySource && legacySource.defaultRate > 0
                    ? legacySource.defaultRate
                    : (DEFAULT_HT_RATES[spec.code] ?? 0);
                // Idempotent race-safe upsert: never throws P2002 and never overwrites existing records
                await prisma.chargeMaster.upsert({
                    where: { code: spec.code },
                    update: {},
                    create: {
                        code: spec.code,
                        name: spec.name,
                        category: 'HANDLING_TRANSPORT',
                        hsnSacCode: HT_DEFAULT_SAC_CODE,
                        unit: 'PER_CONTAINER',
                        defaultRate: fallbackRate,
                        gstRate: 18.0,
                        isActive: true,
                        description: `Standard H&T service preset (SAC ${HT_DEFAULT_SAC_CODE})`,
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
    await htSeedPromise;
    return { ensured: DEFAULT_HT_SERVICE_SPECS.length };
}
export class ChargeController {
    static async syncHtPresets(req, res) {
        try {
            htSeedDone = false;
            const result = await ensureDefaultHtChargesInDb();
            const charges = await prisma.chargeMaster.findMany({ orderBy: { code: 'asc' } });
            return res.json({
                success: true,
                message: 'Standard H&T service presets are synchronized.',
                ensured: result.ensured,
                total: charges.length,
                charges,
            });
        }
        catch (err) {
            return sendControllerError(res, err, 'Unable to synchronize H&T presets. Please try again.');
        }
    }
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
            const trimmedName = String(name || '').trim();
            if (!trimmedName)
                return res.status(400).json({ error: 'Charge Name is required' });
            let chargeCode = String(code || '').trim();
            if (chargeCode) {
                const duplicate = await prisma.chargeMaster.findUnique({ where: { code: chargeCode } });
                if (duplicate) {
                    return res.status(409).json({
                        error: `Charge code '${chargeCode}' already exists (${duplicate.name}). Please edit the existing record or choose a different code.`,
                    });
                }
            }
            else {
                // Allocate max numeric CHG-NNN + 1 (never count + 1, which collides after deletions)
                const existingCodes = await prisma.chargeMaster.findMany({ select: { code: true } });
                let maxNum = 0;
                for (const row of existingCodes) {
                    const m = String(row.code || '').match(/^CHG-(\d+)$/i);
                    if (m) {
                        const n = parseInt(m[1], 10);
                        if (Number.isFinite(n) && n > maxNum)
                            maxNum = n;
                    }
                }
                chargeCode = `CHG-${String(maxNum + 1).padStart(3, '0')}`;
            }
            const charge = await prisma.chargeMaster.create({
                data: {
                    code: chargeCode,
                    name: trimmedName,
                    category,
                    hsnSacCode: String(hsnSacCode || '996719').trim(),
                    unit: String(unit || 'PER_CONTAINER').trim(),
                    defaultRate: Number(defaultRate || 0),
                    gstRate: Number(gstRate !== undefined ? gstRate : 18.0),
                    isActive: Boolean(isActive),
                    description: description !== undefined ? String(description) : null,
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

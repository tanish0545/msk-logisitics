import prisma, { sendControllerError } from '../prisma.js';
import { logAudit } from '../middleware/audit.js';
import { SequenceService } from '../services/sequenceService.js';
import { sendJsonWithEtag } from '../utils/httpCache.js';
import { invalidateTemplateConfigCache } from './templateController.js';
import { invalidateDashboardCache } from './reportController.js';
const SECRET_SETTINGS_KEYS = new Set([
    'whatsappAccessToken',
    'whatsappVerifyToken',
    'gstApiKey',
    'gstApiSecret',
]);
function sanitizeSettingsForClient(settings) {
    const safe = {};
    for (const [key, value] of Object.entries(settings)) {
        if (!SECRET_SETTINGS_KEYS.has(key)) {
            safe[key] = value;
        }
    }
    safe.whatsappConfigured = Boolean(settings.whatsappAccessToken && settings.whatsappPhoneId);
    safe.gstConfigured = Boolean(settings.gstApiKey);
    safe.invoiceNumberingConfig = SequenceService.parseNumberingConfig(settings.invoiceNumberingConfig, settings.invoicePrefix);
    return safe;
}
export class SettingsController {
    static async getSettings(req, res) {
        try {
            let settings = await prisma.companySettings.findUnique({ where: { id: 'default' } });
            if (!settings) {
                settings = await prisma.companySettings.create({
                    data: { id: 'default' },
                });
            }
            return sendJsonWithEtag(req, res, sanitizeSettingsForClient(settings), 'private, max-age=30, must-revalidate');
        }
        catch (err) {
            return sendControllerError(res, err, 'Unable to load company settings. Please try again.');
        }
    }
    static async updateSettings(req, res) {
        try {
            const raw = { ...req.body };
            // Handle field name aliases gracefully
            if (raw.bankAccountNumber && !raw.bankAccountNo) {
                raw.bankAccountNo = raw.bankAccountNumber;
            }
            if (raw.notes && !raw.invoiceNotes) {
                raw.invoiceNotes = raw.notes;
            }
            const allowedFields = [
                'companyName', 'tradeName', 'gstin', 'pan', 'tan', 'address', 'city', 'state', 'stateCode',
                'pincode', 'phone', 'email', 'website', 'logoUrl', 'isoLogoUrl', 'signatureUrl', 'invoiceTitle',
                'invoicePrefix', 'nextInvoiceSeq', 'invoiceNumberingConfig', 'bankName', 'bankAccountName', 'bankAccountNo', 'bankIfsc',
                'bankBranch', 'termsAndConditions', 'invoiceNotes', 'freeEmptyGroundDays', 'freeLoadedGroundDays',
                'cgstDefaultRate', 'sgstDefaultRate', 'igstDefaultRate', 'whatsappPhoneId', 'whatsappBusinessAccountId',
                'whatsappAccessToken', 'whatsappVerifyToken', 'defaultCurrency'
            ];
            const data = {};
            for (const field of allowedFields) {
                if (raw[field] !== undefined) {
                    data[field] = raw[field];
                }
            }
            if (data.nextInvoiceSeq !== undefined)
                data.nextInvoiceSeq = Number(data.nextInvoiceSeq);
            if (data.freeEmptyGroundDays !== undefined)
                data.freeEmptyGroundDays = Number(data.freeEmptyGroundDays);
            if (data.freeLoadedGroundDays !== undefined)
                data.freeLoadedGroundDays = Number(data.freeLoadedGroundDays);
            if (data.cgstDefaultRate !== undefined)
                data.cgstDefaultRate = Number(data.cgstDefaultRate);
            if (data.sgstDefaultRate !== undefined)
                data.sgstDefaultRate = Number(data.sgstDefaultRate);
            if (data.igstDefaultRate !== undefined)
                data.igstDefaultRate = Number(data.igstDefaultRate);
            if (data.invoiceNumberingConfig !== undefined) {
                const sanitizedCfg = SequenceService.sanitizeConfigForSave(data.invoiceNumberingConfig, data.invoicePrefix || raw.invoicePrefix);
                data.invoiceNumberingConfig = JSON.stringify(sanitizedCfg);
                // Keep legacy invoicePrefix cleanly synchronized with the H&T rule root/code
                data.invoicePrefix = `${sanitizedCfg.HT_BILL.prefix}/${sanitizedCfg.HT_BILL.code}`;
            }
            else if (data.invoicePrefix !== undefined) {
                const root = SequenceService.getCompanyRoot(String(data.invoicePrefix));
                data.invoicePrefix = `${root}/HT`;
            }
            const updated = await prisma.companySettings.update({
                where: { id: 'default' },
                data,
            });
            const safeUpdated = sanitizeSettingsForClient(updated);
            invalidateTemplateConfigCache();
            invalidateDashboardCache();
            await logAudit({
                action: 'UPDATE',
                entityType: 'SETTINGS',
                entityId: 'default',
                details: 'Updated company & billing configurations',
                newValues: safeUpdated,
                req,
            });
            return res.json(safeUpdated);
        }
        catch (err) {
            return sendControllerError(res, err, 'Unable to save company settings. Please try again.');
        }
    }
}

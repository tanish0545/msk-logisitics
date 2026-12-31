import crypto from 'crypto';
import prisma, { sendControllerError } from '../prisma.js';
import { SequenceService } from '../services/sequenceService.js';
import { sendJsonWithEtag } from '../utils/httpCache.js';
import { MSK_COMPANY_NAME, MSK_REGISTERED_OFFICE_ADDRESS, MSK_PHONE, MSK_EMAIL, MSK_WEBSITE, MSK_GSTIN, MSK_PAN, MSK_TAN, MSK_BANK_DETAILS, resolveStandardInvoiceTermsLines, } from '../constants/company.js';
const TEMPLATE_SCHEMA_VERSION = 1;
const DOCUMENT_TITLES = {
    TAX_INVOICE: 'TAX INVOICE',
    HT_BILL: 'EXPORT TAX INVOICE',
    PROFORMA: 'PROFORMA INVOICE',
    EMPTY_CONTAINER: 'EMPTY CONTAINER MOVEMENT & STORAGE INVOICE',
    CREDIT_NOTE: 'CREDIT NOTE',
    FORWARDING: 'FREIGHT FORWARDING TAX INVOICE',
    CLEARANCE_BILL: 'TAX INVOICE — CLEARANCE BILL',
};
let cachedTemplateSettings = null;
const SETTINGS_CACHE_TTL_MS = 60_000;
export function invalidateTemplateConfigCache() {
    cachedTemplateSettings = null;
}
async function getSettingsCached() {
    const now = Date.now();
    if (cachedTemplateSettings && cachedTemplateSettings.expiresAt > now) {
        return cachedTemplateSettings.settings;
    }
    let settings = await prisma.companySettings.findUnique({ where: { id: 'default' } });
    if (!settings) {
        settings = await prisma.companySettings.create({ data: { id: 'default' } });
    }
    cachedTemplateSettings = { settings, expiresAt: now + SETTINGS_CACHE_TTL_MS };
    return settings;
}
/**
 * Lightweight, versioned, declarative per-bill-type document configuration endpoint.
 * Clients fetch ONLY the billType they need and revalidate via ETag / 304 Not Modified.
 * Never delivers executable code; never mutates historical issued invoices.
 */
export class TemplateController {
    static async getActiveTemplate(req, res) {
        try {
            const billTypeKey = SequenceService.normalizeBillTypeKey(String(req.params.billType || 'HT_BILL'));
            const settings = await getSettingsCached();
            const numberingConfig = SequenceService.parseNumberingConfig(settings?.invoiceNumberingConfig, settings?.invoicePrefix);
            const numberingRule = numberingConfig[billTypeKey];
            const configBody = {
                schemaVersion: TEMPLATE_SCHEMA_VERSION,
                billType: billTypeKey,
                pageSize: { format: 'A4', widthPt: 595.28, heightPt: 841.89, orientation: 'portrait' },
                title: billTypeKey === 'TAX_INVOICE' ? 'TAX INVOICE' : DOCUMENT_TITLES[billTypeKey],
                qrEnabled: billTypeKey !== 'TAX_INVOICE',
                isoLogoEnabled: billTypeKey !== 'TAX_INVOICE',
                remarksEnabled: true,
                numberingRule,
                company: {
                    companyName: settings?.companyName || MSK_COMPANY_NAME,
                    tradeName: settings?.tradeName || MSK_COMPANY_NAME,
                    gstin: settings?.gstin || MSK_GSTIN,
                    pan: settings?.pan || MSK_PAN,
                    tan: settings?.tan || MSK_TAN,
                    address: settings?.address || MSK_REGISTERED_OFFICE_ADDRESS,
                    city: settings?.city || 'Navi Mumbai',
                    state: settings?.state || 'Maharashtra',
                    stateCode: settings?.stateCode || '27',
                    pincode: settings?.pincode || '400 614',
                    phone: settings?.phone || MSK_PHONE,
                    email: settings?.email || MSK_EMAIL,
                    website: settings?.website || MSK_WEBSITE,
                    logoUrl: settings?.logoUrl || '/images/msk-logo.png',
                    isoLogoUrl: settings?.isoLogoUrl || '/images/iso-logo.png',
                    hasSignature: Boolean(settings?.signatureUrl),
                    bankName: settings?.bankName || MSK_BANK_DETAILS.bankName,
                    bankAccountName: settings?.bankAccountName || MSK_BANK_DETAILS.accountName,
                    bankAccountNo: settings?.bankAccountNo || MSK_BANK_DETAILS.accountNo,
                    bankIfsc: settings?.bankIfsc || MSK_BANK_DETAILS.ifsc,
                    bankBranch: settings?.bankBranch || MSK_BANK_DETAILS.branch,
                },
                taxDefaults: {
                    cgstDefaultRate: settings?.cgstDefaultRate ?? 9,
                    sgstDefaultRate: settings?.sgstDefaultRate ?? 9,
                    igstDefaultRate: settings?.igstDefaultRate ?? 18,
                    defaultCurrency: settings?.defaultCurrency || 'INR',
                    freeEmptyGroundDays: settings?.freeEmptyGroundDays ?? 3,
                    freeLoadedGroundDays: settings?.freeLoadedGroundDays ?? 5,
                },
                termsAndConditions: billTypeKey === 'CREDIT_NOTE' ? [] : resolveStandardInvoiceTermsLines(settings?.termsAndConditions),
                updatedAt: settings?.updatedAt ? new Date(settings.updatedAt).toISOString() : null,
            };
            const versionHash = crypto
                .createHash('sha256')
                .update(JSON.stringify(configBody))
                .digest('hex')
                .slice(0, 12);
            const payload = {
                ...configBody,
                version: `v${TEMPLATE_SCHEMA_VERSION}-${versionHash}`,
            };
            return sendJsonWithEtag(req, res, payload, 'private, max-age=60, must-revalidate');
        }
        catch (err) {
            return sendControllerError(res, err, 'Unable to load document template configuration.');
        }
    }
}

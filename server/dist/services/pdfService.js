import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import prisma from '../prisma.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { MSK_COMPANY_NAME, MSK_REGISTERED_OFFICE_ADDRESS, MSK_PHONE, MSK_EMAIL, MSK_GSTIN, MSK_PAN, MSK_TAN, normalizeCompanyWebsite, resolveStandardInvoiceTermsLines, } from '../constants/company.js';
import { buildTaxInvoiceDisplayRows } from '../utils/warai.js';
function measureTermsBlockHeight(doc, lines, width, fontSize, lineGap, itemSpacing, headerOffset, bottomPad) {
    doc.font('Helvetica').fontSize(fontSize);
    let total = headerOffset + bottomPad;
    for (const line of lines) {
        total += doc.heightOfString(line, { width, lineGap }) + itemSpacing;
    }
    return Math.ceil(total);
}
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// In-memory cache for static assets to eliminate redundant disk reads across PDF generations
const assetPathCache = new Map();
const assetBufferCache = new Map();
function isProformoInvoice(invoice) {
    const billType = String(invoice?.billType || '').trim().toUpperCase();
    if (billType === 'PROFORMA' || billType === 'PERFORMO' || billType === 'PROFORMO') {
        return true;
    }
    const subtype = String(invoice?.subtype || '').trim().toUpperCase();
    if (subtype === 'PROFORMA' || subtype === 'PERFORMO' || subtype === 'PROFORMO') {
        return true;
    }
    const notes = String(invoice?.notes || '');
    return /\[SUBTYPE:(PROFORMA|PERFORMO|PROFORMO)\]/i.test(notes);
}
function getAssetPath(filename) {
    if (assetPathCache.has(filename)) {
        return assetPathCache.get(filename);
    }
    const cleanName = path.basename(filename);
    const resPath = process.env.RESOURCES_PATH || process.resourcesPath || '';
    const candidates = [
        path.resolve(__dirname, '../../assets', cleanName),
        path.resolve(__dirname, '../assets', cleanName),
        path.resolve(__dirname, '../../../client/dist/images', cleanName),
        path.resolve(__dirname, '../../../client/public/images', cleanName),
        path.resolve(process.cwd(), 'assets', cleanName),
        path.resolve(process.cwd(), 'server/assets', cleanName),
        path.resolve(process.cwd(), 'server/public/images', cleanName),
        path.resolve(process.cwd(), 'public/images', cleanName),
        path.resolve(process.cwd(), 'client/dist/images', cleanName),
        path.resolve(process.cwd(), 'client/public/images', cleanName),
        ...(resPath
            ? [
                path.join(resPath, 'assets', cleanName),
                path.join(resPath, 'app.asar', 'client', 'dist', 'images', cleanName),
                path.join(resPath, 'client', 'dist', 'images', cleanName),
            ]
            : []),
        path.resolve(process.cwd(), cleanName),
    ];
    for (const c of candidates) {
        try {
            if (fs.existsSync(c)) {
                assetPathCache.set(filename, c);
                return c;
            }
        }
        catch { }
    }
    assetPathCache.set(filename, null);
    return null;
}
function resolveImageAsset(urlOrPath) {
    if (!urlOrPath || typeof urlOrPath !== 'string')
        return null;
    const trimmed = urlOrPath.trim();
    if (!trimmed)
        return null;
    if (trimmed.startsWith('data:image/')) {
        const commaIdx = trimmed.indexOf(',');
        if (commaIdx > -1) {
            try {
                return Buffer.from(trimmed.slice(commaIdx + 1), 'base64');
            }
            catch {
                return null;
            }
        }
    }
    try {
        if (fs.existsSync(trimmed)) {
            return trimmed;
        }
    }
    catch { }
    if (trimmed.startsWith('/')) {
        const rel = trimmed.replace(/^\/+/, '');
        const resPath = process.env.RESOURCES_PATH || process.resourcesPath || '';
        const relCandidates = [
            path.resolve(process.cwd(), 'client/dist', rel),
            path.resolve(process.cwd(), 'client/public', rel),
            path.resolve(process.cwd(), 'server/public', rel),
            ...(resPath ? [path.join(resPath, 'client', 'dist', rel), path.join(resPath, 'app.asar', 'client', 'dist', rel)] : []),
        ];
        for (const candidate of relCandidates) {
            try {
                if (fs.existsSync(candidate))
                    return candidate;
            }
            catch { }
        }
    }
    return getAssetPath(trimmed);
}
function getPublicBillUrl(invoice) {
    const baseUrl = process.env.PUBLIC_APP_URL ||
        process.env.APP_URL ||
        process.env.CLIENT_URL ||
        'https://msk-logisticsolution-erp.vercel.app';
    const cleanBase = baseUrl.replace(/\/+$/, '');
    return invoice?.verificationToken
        ? `${cleanBase}/bills/${invoice.verificationToken}.pdf`
        : `${cleanBase}/invoices`;
}
function getAssetBuffer(filename) {
    if (assetBufferCache.has(filename)) {
        return assetBufferCache.get(filename);
    }
    const filePath = getAssetPath(filename);
    if (!filePath) {
        assetBufferCache.set(filename, null);
        return null;
    }
    try {
        const buf = fs.readFileSync(filePath);
        assetBufferCache.set(filename, buf);
        return buf;
    }
    catch {
        assetBufferCache.set(filename, null);
        return null;
    }
}
function formatDate(d) {
    if (!d)
        return '';
    if (typeof d === 'string') {
        const trimmed = d.trim();
        const dmy = trimmed.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
        if (dmy) {
            return `${dmy[1].padStart(2, '0')}/${dmy[2].padStart(2, '0')}/${dmy[3]}`;
        }
    }
    const date = new Date(d);
    if (isNaN(date.getTime()))
        return '';
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    return `${day}/${month}/${year}`;
}
function formatDotDate(d) {
    const formatted = formatDate(d);
    return formatted ? formatted.replace(/\//g, '.') : '';
}
function formatCurrency(n, currency = 'INR') {
    if (n === null || n === undefined || isNaN(n))
        return '0.00';
    const locale = currency === 'USD' ? 'en-US' : 'en-IN';
    return n.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function numberToWordsPdf(num, currency = 'INR') {
    const cleanNum = Number.isFinite(num) ? Math.max(0, num) : 0;
    const prefix = currency === 'USD' ? 'US DOLLARS' : 'INR';
    if (cleanNum === 0)
        return `${prefix} ZERO ONLY`;
    const ones = ['', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'TEN', 'ELEVEN', 'TWELVE', 'THIRTEEN', 'FOURTEEN', 'FIFTEEN', 'SIXTEEN', 'SEVENTEEN', 'EIGHTEEN', 'NINETEEN'];
    const tens = ['', '', 'TWENTY', 'THIRTY', 'FORTY', 'FIFTY', 'SIXTY', 'SEVENTY', 'EIGHTY', 'NINETY'];
    const twoDigits = (n) => {
        if (n === 0)
            return '';
        if (n < 20)
            return ones[n];
        return `${tens[Math.floor(n / 10)]}${n % 10 ? ' ' + ones[n % 10] : ''}`.trim();
    };
    const threeDigits = (n) => {
        const h = Math.floor(n / 100);
        const rem = n % 100;
        return `${h ? ones[h] + ' HUNDRED' : ''}${h && rem ? ' ' : ''}${twoDigits(rem)}`.trim();
    };
    const intPart = Math.floor(cleanNum);
    const decPart = Math.round((cleanNum - intPart) * 100);
    let words = '';
    if (intPart === 0) {
        words = 'ZERO';
    }
    else {
        const crore = Math.floor(intPart / 10000000);
        const lakh = Math.floor((intPart % 10000000) / 100000);
        const thousand = Math.floor((intPart % 100000) / 1000);
        const rest = intPart % 1000;
        const parts = [];
        if (crore)
            parts.push(`${twoDigits(crore) || threeDigits(crore)} CRORE`);
        if (lakh)
            parts.push(`${twoDigits(lakh)} LAKH`);
        if (thousand)
            parts.push(`${twoDigits(thousand)} THOUSAND`);
        if (rest)
            parts.push(threeDigits(rest));
        words = parts.join(' ').trim();
    }
    if (decPart > 0) {
        const subUnit = currency === 'USD' ? 'CENTS' : 'PAISE';
        return `${prefix} ${words} AND ${twoDigits(decPart)} ${subUnit} ONLY`;
    }
    return `${prefix} ${words} ONLY`;
}
function drawTranslucentRect(doc, x, y, w, h, fillHex, fillOpacity, strokeHex) {
    doc.save();
    doc.fillOpacity(fillOpacity);
    doc.rect(x, y, w, h).fill(fillHex);
    doc.restore();
    if (strokeHex) {
        doc.rect(x, y, w, h).stroke(strokeHex);
    }
}
function stampPageNumbers(doc, leftX = 22, contentWidth = 551) {
    try {
        const range = doc.bufferedPageRange();
        const total = Math.max(1, range?.count || 1);
        for (let i = 0; i < total; i++) {
            doc.switchToPage(i);
            const prevBottomMargin = doc.page?.margins?.bottom ?? 20;
            if (doc.page?.margins)
                doc.page.margins.bottom = 0;
            const yPos = (doc.page?.height || 841.89) - 18;
            doc.font('Helvetica').fontSize(6.5).fillColor('#64748b')
                .text(`Page ${i + 1} of ${total}`, leftX, yPos, {
                width: contentWidth,
                align: 'right',
                lineBreak: false,
            });
            if (doc.page?.margins)
                doc.page.margins.bottom = prevBottomMargin;
        }
    }
    catch (err) {
        console.error('Failed to stamp PDF page numbers:', err);
    }
}
/**
 * Draw official standalone MSK emblem watermark centered on every PDF page.
 * Opacity is 0.12 so it remains cleanly visible behind translucent cells across print/PDF/email/QR.
 */
function drawPageWatermark(doc) {
    try {
        const watermarkBuf = getAssetBuffer('msk-invoice-watermark.png') ||
            getAssetBuffer('msk-favicon.png');
        if (!watermarkBuf)
            return;
        const pageWidth = doc.page.width || 595.28;
        const pageHeight = doc.page.height || 841.89;
        const wmSize = Math.min(285, pageWidth * 0.48);
        const x = (pageWidth - wmSize) / 2;
        const y = (pageHeight - wmSize) / 2;
        doc.save();
        doc.opacity(0.12);
        doc.image(watermarkBuf, x, y, {
            width: wmSize,
            height: wmSize,
        });
        doc.restore();
    }
    catch (err) {
        console.error('Failed to draw invoice watermark on PDF page:', err);
    }
}
/**
 * Draw bold CANCELLED watermark across the PDF page if the bill has been revoked or cancelled
 */
function drawCancelledWatermark(doc) {
    try {
        const pageWidth = doc.page.width || 595.28;
        const pageHeight = doc.page.height || 841.89;
        doc.save();
        doc.rotate(-35, { origin: [pageWidth / 2, pageHeight / 2] });
        doc.opacity(0.24);
        doc.font('Helvetica-Bold').fontSize(54).fillColor('#dc2626')
            .text('CANCELLED / VOID', 0, pageHeight / 2 - 40, {
            width: pageWidth,
            align: 'center',
        });
        doc.fontSize(14).fillColor('#dc2626')
            .text('OFFICIALLY REVOKED BY MSK LOGISTIC SOLUTION', 0, pageHeight / 2 + 25, {
            width: pageWidth,
            align: 'center',
        });
        doc.restore();
    }
    catch (err) {
        console.error('Failed to draw cancelled watermark on PDF:', err);
    }
}
/**
 * Standardized 3-Column Header for all applicable MSK bill types:
 * - Left column: Enlarged MSK official logo + ISO 9001:2015 logo below it (aspect-ratio preserved)
 * - Centre column: MSK LOGISTIC SOLUTION, Registered address, GSTIN/PAN, Email/Website
 * - Right column: Enlarged scannable QR code ONLY (no captions/text around QR) in dedicated white quiet zone
 * - Clean vertical separators between all 3 columns
 * - Corporate deep navy (#0F294A) document title strip directly below header
 * Returns the new Y coordinate directly below the title strip.
 */
function getCleanRemarksText(invoice, fallback) {
    if (typeof invoice?.remarks === 'string')
        return invoice.remarks;
    if (typeof fallback === 'string')
        return fallback;
    return '';
}
function drawRemarksBlockPdf(doc, leftX, y, width, remarksText, borderDark, headerNavy, textDark, minHeight = 24) {
    const clean = typeof remarksText === 'string' ? remarksText : '';
    const padX = 6;
    const innerW = width - padX * 2;
    doc.font('Helvetica').fontSize(7.0);
    const textH = clean
        ? doc.heightOfString(clean, { width: innerW, lineGap: 1.1 })
        : 9;
    const boxH = Math.max(minHeight, Math.ceil(15 + textH + 5));
    const pageBottom = 815;
    let drawY = y;
    if (drawY + boxH > pageBottom) {
        doc.addPage();
        drawY = 24;
    }
    doc.rect(leftX, drawY, width, boxH).stroke(borderDark);
    doc.font('Helvetica-Bold').fontSize(7.0).fillColor(headerNavy)
        .text('REMARKS:', leftX + padX, drawY + 4, { width: innerW });
    if (clean) {
        doc.font('Helvetica').fontSize(7.0).fillColor(textDark)
            .text(clean, leftX + padX, drawY + 13, { width: innerW, lineGap: 1.1 });
    }
    return drawY + boxH;
}
function drawStandard3ColumnBillHeader(doc, options) {
    const leftX = options.leftX ?? 22;
    const contentWidth = options.contentWidth ?? 551;
    const rightX = leftX + contentWidth;
    const startY = options.y;
    const settings = options.settings;
    const qrBuffer = options.qrBuffer;
    const documentTitle = options.documentTitle;
    const corporateNavy = '#0F294A';
    const borderNavy = '#0F294A';
    const tintBlueGrey = '#EEF3F8';
    const textDark = '#0f172a';
    const textMuted = '#334155';
    const mskRed = '#dc2626';
    // Top restrained red accent bar
    doc.rect(leftX, startY, contentWidth, 2.5).fill(mskRed);
    const y = startY + 2.5;
    const headerBoxHeight = options.headerBoxHeight ?? 104;
    const bannerHeight = options.bannerHeight ?? 20;
    const leftLogoW = 152;
    const qrBoxW = 114;
    const centerW = contentWidth - leftLogoW - qrBoxW;
    const centerX = leftX + leftLogoW;
    const qrX = rightX - qrBoxW;
    // Translucent light blue-grey fills on side panels; center remains transparent
    drawTranslucentRect(doc, leftX, y, leftLogoW, headerBoxHeight, tintBlueGrey, 0.5);
    drawTranslucentRect(doc, qrX, y, qrBoxW, headerBoxHeight, tintBlueGrey, 0.5);
    // Outer border and clean vertical separators between all three columns
    doc.rect(leftX, y, contentWidth, headerBoxHeight).stroke(borderNavy);
    doc.moveTo(centerX, y).lineTo(centerX, y + headerBoxHeight).stroke(borderNavy);
    doc.moveTo(qrX, y).lineTo(qrX, y + headerBoxHeight).stroke(borderNavy);
    // ==========================================
    // A. Left Column: Enlarged Original MSK Logo & ISO 9001:2015 Certification
    // ==========================================
    const rawLogoUrl = String(settings?.logoUrl || '').trim();
    const logoAsset = (!rawLogoUrl || rawLogoUrl.endsWith('msk-logo.png')
        ? getAssetPath('msk-logistics-logo-transparent.png')
        : resolveImageAsset(rawLogoUrl)) ||
        getAssetPath('msk-logistics-logo-transparent.png') ||
        getAssetPath('msk-logo.png');
    const isoLogoAsset = resolveImageAsset(settings?.isoLogoUrl) || getAssetPath('iso-logo.png');
    if (logoAsset) {
        try {
            doc.image(logoAsset, leftX + 6, y + 5, { fit: [leftLogoW - 12, 54], align: 'center', valign: 'center' });
        }
        catch { }
    }
    doc.moveTo(leftX + 10, y + 63).lineTo(leftX + leftLogoW - 10, y + 63).stroke('#cbd5e1');
    if (isoLogoAsset) {
        try {
            doc.image(isoLogoAsset, leftX + 14, y + 67, { fit: [32, 32], align: 'left', valign: 'center' });
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(corporateNavy)
                .text('ISO 9001:2015\nCERTIFIED', leftX + 52, y + 73, { width: 92, align: 'left' });
        }
        catch { }
    }
    // ==========================================
    // B. Centre Column: Prominent RED Company Heading & Details
    // ==========================================
    doc.font('Helvetica-Bold').fontSize(16).fillColor(mskRed)
        .text(settings?.companyName || MSK_COMPANY_NAME, centerX + 4, y + 8, { width: centerW - 8, align: 'center' });
    doc.font('Helvetica').fontSize(7.5).fillColor(textDark)
        .text(settings?.address || MSK_REGISTERED_OFFICE_ADDRESS, centerX + 10, y + 31, { width: centerW - 20, align: 'center', lineGap: 1.4 });
    doc.font('Helvetica-Bold').fontSize(8).fillColor(corporateNavy)
        .text(`GSTIN: ${settings?.gstin || MSK_GSTIN} | PAN: ${settings?.pan || MSK_PAN} | TAN: ${settings?.tan || MSK_TAN}`, centerX + 4, y + 62, { width: centerW - 8, align: 'center' });
    doc.font('Helvetica').fontSize(7.2).fillColor(textMuted)
        .text(`Phone: ${settings?.phone || MSK_PHONE} | Email: ${settings?.email || MSK_EMAIL} | Web: ${normalizeCompanyWebsite(settings?.website)}`, centerX + 4, y + 81, { width: centerW - 8, align: 'center' });
    // ==========================================
    // C. Right Column: Centered High-Res Scannable QR Box (QR Only — No Surrounding Text)
    // ==========================================
    const qrFrameSize = Math.min(qrBoxW - 8, headerBoxHeight - 4);
    const qrFrameX = qrX + (qrBoxW - qrFrameSize) / 2;
    const qrFrameY = y + (headerBoxHeight - qrFrameSize) / 2;
    doc.rect(qrFrameX, qrFrameY, qrFrameSize, qrFrameSize).fillAndStroke('#ffffff', '#64748b');
    if (qrBuffer) {
        try {
            const innerPad = 2;
            const imgSize = qrFrameSize - innerPad * 2;
            doc.image(qrBuffer, qrFrameX + innerPad, qrFrameY + innerPad, {
                fit: [imgSize, imgSize],
                align: 'center',
                valign: 'center',
            });
        }
        catch { }
    }
    // ==========================================
    // D. Full-Width Document Title Strip (Corporate Deep Navy #0F294A)
    // ==========================================
    const bannerY = y + headerBoxHeight;
    doc.rect(leftX, bannerY, contentWidth, bannerHeight).fillAndStroke(corporateNavy, borderNavy);
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#ffffff')
        .text(documentTitle, leftX, bannerY + 5, { width: contentWidth, align: 'center' });
    const normalizedCopyType = String(options.copyType || '').trim();
    if (normalizedCopyType) {
        doc.font('Helvetica-Bold').fontSize(7).fillColor('#e2e8f0')
            .text(`(${normalizedCopyType.toUpperCase()})`, leftX, bannerY + 6, {
            width: contentWidth - 8,
            align: 'right',
        });
    }
    return bannerY + bannerHeight;
}
/**
 * Render complete official EXPORT TAX INVOICE matching the exact marked layout reference
 * (Header with MSK + ISO logos, Center details, Right QR, full-width EXPORT TAX INVOICE bar,
 * 50/50 Bill-To & Details, 4-column Shipment info, Container table + Rest Points,
 * exact 10-column financial table with 6 initial rows minimum, Totals with Discount,
 * Terms with 4th point, Bank Remittance, and Authorized Signatory).
 */
function renderExportTaxInvoiceLayout(doc, invoice, settings, verifyUrl, qrBuffer) {
    // Page coordinates for exact A4 portrait (595.28 pt x 841.89 pt) with balanced 8-10 mm margins
    const leftX = 22;
    const contentWidth = 551;
    const rightX = leftX + contentWidth; // 573 pt (leaving 22.28 pt right margin)
    const borderDark = '#0F294A';
    const borderLight = '#94a3b8';
    const headerNavy = '#0F294A';
    const textDark = '#0f172a';
    const textMuted = '#475569';
    const mskRed = '#dc2626';
    let y = 20; // Top margin: 20 pt (~7 mm)
    // ==========================================
    // 1 & 2. STANDARDIZED 3-COLUMN HEADER & TITLE BANNER
    // Height: 86 pt header + 18 pt title strip
    // ==========================================
    function isProformoInvoice(invoice) {
        if (!invoice)
            return false;
        const sub = String(invoice.subtype || '').trim().toUpperCase();
        const bt = String(invoice.billType || '').trim().toUpperCase();
        if (sub === 'PROFORMA' || sub === 'PROFORMO' || sub === 'PERFORMO')
            return true;
        if (bt === 'PROFORMA' || bt === 'PROFORMO' || bt === 'PERFORMO')
            return true;
        return /\[SUBTYPE:(PROFORMA|PROFORMO|PERFORMO)\]/i.test(String(invoice.notes || ''));
    }
    const isProforma = isProformoInvoice(invoice);
    const bannerTitle = isProforma ? 'PROFORMA INVOICE' : 'EXPORT TAX INVOICE';
    y = drawStandard3ColumnBillHeader(doc, {
        leftX,
        contentWidth,
        y,
        settings,
        qrBuffer,
        documentTitle: bannerTitle,
        copyType: invoice.copyType,
        headerBoxHeight: 104,
        bannerHeight: 20,
    });
    // ==========================================
    // 3. BILL-TO AND DETAILS (50/50 TWO COLUMNS)
    // Extract and format Details information with support for multiple shipping bills
    const invDateStr = formatDate(invoice.invoiceDate);
    const notes = invoice.notes || '';
    const tintBlueGrey = '#EEF3F8';
    const chaNameMatch = notes.match(/\[CHA:(.+?)\]/);
    const chaName = invoice.chaName || (chaNameMatch ? chaNameMatch[1].trim() : '') || '';
    const jobNoMatch = notes.match(/\[JOB_NO:(.+?)\]/);
    const jobNo = invoice.jobNumber || (jobNoMatch ? jobNoMatch[1].trim() : '') || invoice.job?.jobNumber || '';
    const jobDateMatch = notes.match(/\[JOB_DATE:(.+?)\]/);
    const jobDateStr = invoice.jobDate
        ? formatDate(invoice.jobDate)
        : (jobDateMatch
            ? formatDate(jobDateMatch[1].trim())
            : (invoice.job?.createdAt ? formatDate(invoice.job.createdAt) : invDateStr));
    const expMatch = notes.match(/\[EXPORTER_NAME:(.+?)\]/);
    const exporterName = invoice.exporter?.name || invoice.exporterName || (expMatch ? expMatch[1].trim() : '') || '';
    let rawShippingBills = [];
    if (Array.isArray(invoice.shippingBills) && invoice.shippingBills.length > 0) {
        rawShippingBills = invoice.shippingBills.filter(Boolean);
    }
    else {
        const sbMatch = notes.match(/\[SHIPPING_BILLS:(\[.*?\])\]/s);
        if (sbMatch && sbMatch[1]) {
            try {
                rawShippingBills = JSON.parse(sbMatch[1]).filter(Boolean);
            }
            catch { }
        }
    }
    if (rawShippingBills.length === 0 && (invoice.sbNumbers || invoice.shippingBillNo)) {
        const rawSb = String(invoice.sbNumbers || invoice.shippingBillNo);
        const parts = rawSb.split(',').map((s) => s.trim()).filter(Boolean);
        rawShippingBills = parts.map((part) => {
            const [num, dt] = part.split('/').map((s) => s.trim());
            return { sbNumber: num || part, sbDate: dt || '' };
        });
    }
    // Calculate dynamic Details box height based on number of shipping bills (supports up to 10 clearly)
    const displaySbs = rawShippingBills
        .filter((s) => s && s.sbNumber && String(s.sbNumber).trim())
        .slice(0, 10);
    const numSbs = displaySbs.length;
    let sbSectionH = 14;
    if (numSbs >= 2) {
        const numRows = Math.ceil(numSbs / 2);
        sbSectionH = 12 + (numRows * 10) + 4;
    }
    const detailsNeededH = 18 + 14 + 14 + sbSectionH + 14 + 14 + 8;
    const detailsBoxH = Math.max(92, Math.ceil(detailsNeededH));
    const midX = leftX + contentWidth / 2;
    drawTranslucentRect(doc, midX, y, contentWidth / 2, detailsBoxH, tintBlueGrey, 0.45);
    doc.rect(leftX, y, contentWidth, detailsBoxH).stroke(borderDark);
    doc.moveTo(midX, y).lineTo(midX, y + detailsBoxH).stroke(borderDark);
    // Left Column: BILL TO (RECIPIENT CUSTOMER)
    const leftColPad = leftX + 8;
    const leftColW = (contentWidth / 2) - 16;
    doc.font('Helvetica-Bold').fontSize(7.8).fillColor(headerNavy)
        .text('BILL TO (RECIPIENT CUSTOMER):', leftColPad, y + 5, { width: leftColW });
    doc.font('Helvetica-Bold').fontSize(8.8).fillColor(textDark)
        .text(invoice.billToName || invoice.party?.legalName || '', leftColPad, y + 17, { width: leftColW });
    doc.font('Helvetica').fontSize(7.2).fillColor(textDark)
        .text(invoice.billToAddress || invoice.party?.billingAddress || invoice.party?.registeredAddress || '', leftColPad, y + 30, { width: leftColW, lineGap: 1.1 });
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark)
        .text(`GSTIN : ${invoice.billToGstin || invoice.party?.gstin || ''}`, leftColPad, y + 56, { width: leftColW });
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark)
        .text(`State : ${invoice.billToState || invoice.party?.state || ''}    Code : ${invoice.billToStateCode || invoice.party?.stateCode || ''}`, leftColPad, y + 69, { width: leftColW });
    // Right Column: DETAILS
    const rightColPad = midX + 8;
    const rightColW = (contentWidth / 2) - 16;
    const labelW = 68;
    const valX = rightColPad + 70;
    const valW = rightColW - 72;
    doc.font('Helvetica-Bold').fontSize(7.8).fillColor(headerNavy)
        .text('DETAILS :', rightColPad, y + 5, { width: rightColW });
    let dy = y + 18;
    const invNoText = String(invoice.invoiceNumber || '').trim();
    const jobNoText = String(jobNo || '').trim();
    doc.font('Helvetica-Bold').fontSize(7.2);
    const maxRefWidth = Math.max(doc.widthOfString(invNoText || 'MSK/HT0001/NOV26'), doc.widthOfString(jobNoText || ''), 78);
    const slashX = Math.min(valX + maxRefWidth + 10, rightColPad + rightColW - 60);
    const dateTextX = slashX + 12;
    const dateTextW = Math.max(46, rightColPad + rightColW - dateTextX);
    // Row 1: Invoice Number / Date (with distinct separation between Inv No and Date)
    doc.font('Helvetica').fontSize(7.2).fillColor(textMuted)
        .text('Inv no / Date :', rightColPad, dy, { width: labelW });
    doc.font('Helvetica-Bold').fontSize(7.2).fillColor(textDark)
        .text(invNoText, valX, dy, { width: slashX - valX - 4, ellipsis: true });
    doc.font('Helvetica').fontSize(7.2).fillColor(textMuted)
        .text('/', slashX, dy, { width: 8, align: 'center' });
    doc.font('Helvetica-Bold').fontSize(7.2).fillColor(textDark)
        .text(invDateStr, dateTextX, dy, { width: dateTextW });
    dy += 14;
    // Row 2: Job Number / Date (with distinct separation between Job No and Date)
    doc.font('Helvetica').fontSize(7.2).fillColor(textMuted)
        .text('Job no / Date :', rightColPad, dy, { width: labelW });
    if (jobNoText) {
        doc.font('Helvetica-Bold').fontSize(7.2).fillColor(textDark)
            .text(jobNoText, valX, dy, { width: slashX - valX - 4, ellipsis: true });
        if (jobDateStr) {
            doc.font('Helvetica').fontSize(7.2).fillColor(textMuted)
                .text('/', slashX, dy, { width: 8, align: 'center' });
            doc.font('Helvetica-Bold').fontSize(7.2).fillColor(textDark)
                .text(jobDateStr, dateTextX, dy, { width: dateTextW });
        }
    }
    dy += 14;
    // Row 3: Shipping Bill Details (room for up to 10 entries with dates in DD.MM.YYYY format)
    if (numSbs === 0) {
        doc.font('Helvetica').fontSize(7.2).fillColor(textMuted)
            .text('Shipping Bill :', rightColPad, dy, { width: labelW });
        dy += 14;
    }
    else if (numSbs === 1) {
        const sb = displaySbs[0];
        const sbVal = sb.sbDate ? `${sb.sbNumber} / ${formatDotDate(sb.sbDate)}` : sb.sbNumber;
        doc.font('Helvetica').fontSize(7.2).fillColor(textMuted)
            .text('Shipping Bill :', rightColPad, dy, { width: labelW });
        doc.font('Helvetica-Bold').fontSize(7.2).fillColor(textDark)
            .text(sbVal, valX, dy, { width: valW });
        dy += 14;
    }
    else {
        doc.font('Helvetica').fontSize(7.2).fillColor(textMuted)
            .text(`Shipping Bill (${numSbs}) :`, rightColPad, dy, { width: labelW + 25 });
        dy += 11;
        const half = Math.ceil(numSbs / 2);
        const col1X = rightColPad;
        const col2X = rightColPad + 130;
        const startSbY = dy;
        let maxSbDy = dy;
        displaySbs.forEach((sb, sIdx) => {
            const isCol2 = sIdx >= half;
            const rowIdx = isCol2 ? sIdx - half : sIdx;
            const currentY = startSbY + (rowIdx * 10);
            const currentX = isCol2 ? col2X : col1X;
            const sbVal = sb.sbDate ? `${sb.sbNumber} / ${formatDotDate(sb.sbDate)}` : sb.sbNumber;
            doc.font('Helvetica').fontSize(6.6).fillColor(textDark)
                .text(`${sIdx + 1}. ${sbVal}`, currentX, currentY, { width: 126 });
            if (currentY + 10 > maxSbDy)
                maxSbDy = currentY + 10;
        });
        dy = maxSbDy + 4;
    }
    // Row 4: Exporter Name
    doc.font('Helvetica').fontSize(7.2).fillColor(textMuted)
        .text('Exporter :', rightColPad, dy, { width: labelW });
    doc.font('Helvetica-Bold').fontSize(7.2).fillColor(textDark)
        .text(exporterName, valX, dy, { width: valW, ellipsis: true });
    dy += 14;
    // Row 5: CHA Name
    doc.font('Helvetica').fontSize(7.2).fillColor(textMuted)
        .text('CHA name :', rightColPad, dy, { width: labelW });
    doc.font('Helvetica-Bold').fontSize(7.2).fillColor(textDark)
        .text(chaName, valX, dy, { width: valW, ellipsis: true });
    dy += 14;
    y += detailsBoxH;
    // ==========================================
    // 4. SHIPMENT INFORMATION (4-COLUMN HORIZONTAL TABLE)
    // ==========================================
    const shipHeaderH = 15;
    const shipRowH = 19;
    doc.rect(leftX, y, contentWidth, shipHeaderH).fillAndStroke(headerNavy, borderDark);
    const shipColW = [137, 138, 138, 138];
    let sx = leftX;
    const shipHeaders = ['Bill Type', 'Line', 'Port of Loading', 'Port of Discharge'];
    doc.font('Helvetica-Bold').fontSize(7.2).fillColor('#ffffff');
    for (let i = 0; i < 4; i++) {
        if (i > 0)
            doc.moveTo(sx, y).lineTo(sx, y + shipHeaderH).stroke('#1E3A5F');
        doc.text(shipHeaders[i], sx, y + 4, { width: shipColW[i], align: 'center' });
        sx += shipColW[i];
    }
    y += shipHeaderH;
    // Transparent stroke so center watermark remains visible through top row
    doc.rect(leftX, y, contentWidth, shipRowH).stroke(borderDark);
    const rawContainers = Array.isArray(invoice.containers) ? invoice.containers : [];
    const containerSummary = rawContainers.length > 0
        ? `${rawContainers.length} x ${rawContainers[0]?.size || ''} ${rawContainers[0]?.type || ''}`.trim()
        : '';
    const billTypeVal = invoice.headerBillType && String(invoice.headerBillType).trim()
        ? String(invoice.headerBillType).trim()
        : containerSummary;
    const lineVal = invoice.vesselVoyage || invoice.job?.bookingDetails || '';
    const portOfLoadingVal = invoice.portOfLoading || invoice.job?.port || '';
    const portOfDischarge = invoice.portOfDischarge || invoice.job?.destination || '';
    const shipVals = [billTypeVal, lineVal, portOfLoadingVal, portOfDischarge];
    sx = leftX;
    for (let i = 0; i < 4; i++) {
        if (i > 0)
            doc.moveTo(sx, y).lineTo(sx, y + shipRowH).stroke(borderLight);
        doc.font(i === 0 ? 'Helvetica-Bold' : 'Helvetica').fontSize(7.2).fillColor(textDark)
            .text(shipVals[i], sx, y + 5, { width: shipColW[i], align: 'center', ellipsis: true });
        sx += shipColW[i];
    }
    y += shipRowH;
    // ==========================================
    // 5A. CONTAINER DETAILS TABLE (14 EXACT COLUMNS, MULTI-PAGE + WRAP SAFE)
    // ==========================================
    const cColW = [20, 56, 24, 24, 38, 30, 40, 41, 41, 41, 41, 91, 32, 32]; // Sum = 551 pt
    const cHeaders = [
        'Sr.\nNo.',
        'Container No',
        'Size',
        'Type',
        'Cargo\nType',
        'PKGS',
        'Gross\nWeight',
        'In Date',
        'Stuffing\nDate',
        'Movement\nDate',
        'Gate Out\nDate',
        'PO/Ref/\nBooking No',
        'Empty\nDays',
        'Loaded\nDays',
    ];
    const secTitleH = 14;
    const cHeaderH = 22;
    const pageLimitY = 812;
    const drawTableTitleBar = (title, startY) => {
        drawTranslucentRect(doc, leftX, startY, contentWidth, secTitleH, tintBlueGrey, 0.9, borderDark);
        doc.font('Helvetica-Bold').fontSize(7.2).fillColor(headerNavy)
            .text(title, leftX + 6, startY + 3.2, { width: contentWidth - 12 });
        return startY + secTitleH;
    };
    const drawExportContainerHeader = (startY) => {
        doc.rect(leftX, startY, contentWidth, cHeaderH).fillAndStroke(headerNavy, borderDark);
        let hx = leftX;
        doc.font('Helvetica-Bold').fontSize(5.1).fillColor('#ffffff');
        for (let i = 0; i < 14; i++) {
            if (i > 0)
                doc.moveTo(hx, startY).lineTo(hx, startY + cHeaderH).stroke('#1E3A5F');
            const align = i === 1 || i === 11 ? 'left' : 'center';
            const padX = i === 1 || i === 11 ? hx + 2.5 : hx + 1;
            const padW = i === 1 || i === 11 ? cColW[i] - 5 : cColW[i] - 2;
            const textY = cHeaders[i].includes('\n') ? startY + 4 : startY + 8;
            doc.text(cHeaders[i], padX, textY, { width: padW, align });
            hx += cColW[i];
        }
        return startY + cHeaderH;
    };
    y = drawTableTitleBar('Container Details:', y);
    let containerSectionStartY = y;
    y = drawExportContainerHeader(y);
    if (rawContainers.length === 0) {
        const emptyCH = 18;
        doc.rect(leftX, y, contentWidth, emptyCH).stroke(borderDark);
        doc.font('Helvetica-Oblique').fontSize(7).fillColor(textMuted)
            .text('No container entries recorded for this invoice', leftX, y + 5, { width: contentWidth, align: 'center' });
        y += emptyCH;
    }
    else {
        for (let i = 0; i < rawContainers.length; i++) {
            const c = rawContainers[i] || {};
            const coNo = String(c.containerNumber || invoice.containerNumber || '').trim();
            const cSize = String(c.size || '').trim();
            const cType = String(c.type || '').trim();
            const cargoType = String(c.cargoType || '').trim();
            const pkgs = c.packages !== undefined && c.packages !== null ? String(c.packages).trim() : '';
            const grossWt = c.grossWeight !== undefined && c.grossWeight !== null ? String(c.grossWeight).trim() : '';
            const inDate = formatDate(c.emptyGateInDate || c.cartingDate);
            const stuffingDate = formatDate(c.stuffingDate);
            const movementDate = formatDate(c.movementDate);
            const gateOutDate = formatDate(c.lddOutDate);
            const bookingRef = String(c.bookingRef || c.workNumber || '').trim();
            let emptyDaysNum = Number(c.emptyGroundDays ?? c.emptyGr ?? 0) || 0;
            if (!emptyDaysNum && (c.emptyGateInDate || c.cartingDate) && c.stuffingDate) {
                const d1 = new Date(c.emptyGateInDate || c.cartingDate);
                const d2 = new Date(c.stuffingDate);
                if (!isNaN(d1.getTime()) && !isNaN(d2.getTime()) && d2 >= d1) {
                    emptyDaysNum = Math.floor((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24)) + 1;
                }
            }
            let loadedDaysNum = Number(c.loadedGroundDays || 0) || 0;
            if (!loadedDaysNum && c.loadedGr && /^\d+/.test(String(c.loadedGr).trim())) {
                loadedDaysNum = Number(String(c.loadedGr).trim().match(/^(\d+)/)?.[1] || 0);
            }
            if (!loadedDaysNum && c.stuffingDate && (c.lddOutDate || c.movementDate)) {
                const d1 = new Date(c.stuffingDate);
                const d2 = new Date(c.lddOutDate || c.movementDate);
                if (!isNaN(d1.getTime()) && !isNaN(d2.getTime()) && d2 >= d1) {
                    loadedDaysNum = Math.floor((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24)) + 1;
                }
            }
            doc.font('Helvetica').fontSize(5.7);
            const hCo = doc.heightOfString(coNo || ' ', { width: cColW[1] - 5, lineGap: 0.8 });
            const hCargo = doc.heightOfString(cargoType || ' ', { width: cColW[4] - 3, lineGap: 0.8 });
            const hPkgs = doc.heightOfString(pkgs || ' ', { width: cColW[5] - 3, lineGap: 0.8 });
            const hWt = doc.heightOfString(grossWt || ' ', { width: cColW[6] - 3, lineGap: 0.8 });
            const hBook = doc.heightOfString(bookingRef || ' ', { width: cColW[11] - 5, lineGap: 0.8 });
            const cRowH = Math.max(16, Math.ceil(Math.max(hCo, hCargo, hPkgs, hWt, hBook) + 7));
            if (y + cRowH > pageLimitY - 18) {
                doc.rect(leftX, containerSectionStartY, contentWidth, y - containerSectionStartY).stroke(borderDark);
                doc.addPage();
                y = 24;
                y = drawTableTitleBar('Container Details (contd.):', y);
                containerSectionStartY = y;
                y = drawExportContainerHeader(y);
            }
            if (i % 2 === 1) {
                drawTranslucentRect(doc, leftX, y, contentWidth, cRowH, tintBlueGrey, 0.5);
            }
            let curColX = leftX;
            for (let col = 0; col < 14; col++) {
                doc.rect(curColX, y, cColW[col], cRowH).stroke(borderLight);
                curColX += cColW[col];
            }
            const cellTop = y + 4;
            let cx = leftX;
            doc.font('Helvetica').fontSize(5.7).fillColor(textDark).text(String(c.srNo || i + 1), cx, cellTop, { width: cColW[0], align: 'center' });
            cx += cColW[0];
            doc.font('Helvetica-Bold').fontSize(5.7).fillColor(textDark).text(coNo, cx + 2.5, cellTop, { width: cColW[1] - 5, align: 'left', lineGap: 0.8 });
            cx += cColW[1];
            doc.font('Helvetica').fontSize(5.7).text(cSize, cx + 1, cellTop, { width: cColW[2] - 2, align: 'center' });
            cx += cColW[2];
            doc.text(cType, cx + 1, cellTop, { width: cColW[3] - 2, align: 'center' });
            cx += cColW[3];
            doc.text(cargoType, cx + 1.5, cellTop, { width: cColW[4] - 3, align: 'center', lineGap: 0.8 });
            cx += cColW[4];
            doc.text(pkgs, cx + 1.5, cellTop, { width: cColW[5] - 3, align: 'center', lineGap: 0.8 });
            cx += cColW[5];
            doc.text(grossWt, cx + 1.5, cellTop, { width: cColW[6] - 3, align: 'center', lineGap: 0.8 });
            cx += cColW[6];
            doc.text(inDate, cx + 1, cellTop, { width: cColW[7] - 2, align: 'center' });
            cx += cColW[7];
            doc.text(stuffingDate, cx + 1, cellTop, { width: cColW[8] - 2, align: 'center' });
            cx += cColW[8];
            doc.text(movementDate, cx + 1, cellTop, { width: cColW[9] - 2, align: 'center' });
            cx += cColW[9];
            doc.text(gateOutDate, cx + 1, cellTop, { width: cColW[10] - 2, align: 'center' });
            cx += cColW[10];
            doc.font('Helvetica-Bold').text(bookingRef, cx + 2.5, cellTop, { width: cColW[11] - 5, align: 'left', lineGap: 0.8 });
            cx += cColW[11];
            doc.font('Helvetica-Bold').text(emptyDaysNum > 0 ? String(emptyDaysNum) : '', cx + 1, cellTop, { width: cColW[12] - 2, align: 'center' });
            cx += cColW[12];
            doc.font('Helvetica-Bold').text(loadedDaysNum > 0 ? String(loadedDaysNum) : '', cx + 1, cellTop, { width: cColW[13] - 2, align: 'center' });
            y += cRowH;
        }
        doc.rect(leftX, containerSectionStartY, contentWidth, y - containerSectionStartY).stroke(borderDark);
    }
    // ==========================================
    // 5B. SHIPPING BILL DETAILS TABLE (12 EXACT COLUMNS, MULTI-PAGE + WRAP SAFE)
    // ==========================================
    const sbColW = [20, 52, 41, 30, 44, 34, 41, 41, 114, 34, 54, 46]; // Sum = 551 pt
    const sbHeaders = [
        'Sr.\nNo.',
        'SB No.',
        'SB Date',
        'PKGS',
        'Carting\nWeight',
        'Area',
        'Carting\nDate',
        'Stuffing\nDate',
        'Cargo Descriptions',
        'Storage\nDays',
        'Vehicle No',
        'Amount',
    ];
    const sbHeaderH = 22;
    const drawExportShippingBillHeader = (startY) => {
        doc.rect(leftX, startY, contentWidth, sbHeaderH).fillAndStroke(headerNavy, borderDark);
        let hx = leftX;
        doc.font('Helvetica-Bold').fontSize(5.2).fillColor('#ffffff');
        for (let i = 0; i < 12; i++) {
            if (i > 0)
                doc.moveTo(hx, startY).lineTo(hx, startY + sbHeaderH).stroke('#1E3A5F');
            const align = i === 1 || i === 8 || i === 10 ? 'left' : (i === 11 ? 'right' : 'center');
            const padX = align === 'left' ? hx + 2.5 : (align === 'right' ? hx : hx + 1);
            const padW = align === 'left' ? sbColW[i] - 5 : (align === 'right' ? sbColW[i] - 3 : sbColW[i] - 2);
            const textY = sbHeaders[i].includes('\n') ? startY + 4 : startY + 8;
            doc.text(sbHeaders[i], padX, textY, { width: padW, align });
            hx += sbColW[i];
        }
        return startY + sbHeaderH;
    };
    if (y + secTitleH + sbHeaderH + 18 > pageLimitY - 12) {
        doc.addPage();
        y = 24;
    }
    y = drawTableTitleBar('Shipping Bill Details:', y);
    let sbSectionStartY = y;
    y = drawExportShippingBillHeader(y);
    if (rawShippingBills.length === 0) {
        const emptySbH = 18;
        doc.rect(leftX, y, contentWidth, emptySbH).stroke(borderDark);
        doc.font('Helvetica-Oblique').fontSize(7).fillColor(textMuted)
            .text('No shipping bill entries recorded for this invoice', leftX, y + 5, { width: contentWidth, align: 'center' });
        y += emptySbH;
    }
    else {
        for (let i = 0; i < rawShippingBills.length; i++) {
            const sb = rawShippingBills[i] || {};
            const sbNo = String(sb.sbNumber || '').trim();
            const sbDt = formatDate(sb.sbDate);
            const sbPkgs = sb.packages !== undefined && sb.packages !== null ? String(sb.packages).trim() : '';
            const sbWt = sb.cartingWeight !== undefined && sb.cartingWeight !== null ? String(sb.cartingWeight).trim() : '';
            const sbArea = String(sb.area || '').trim();
            const sbCartDt = formatDate(sb.cartingDate);
            const sbStuffDt = formatDate(sb.stuffingDate);
            const sbDesc = String(sb.cargoDescription || '').trim();
            const sbDays = Number(sb.storageDays || 0) || 0;
            const sbVeh = String(sb.vehicleNumber || '').trim().toUpperCase();
            const sbAmt = Number(sb.amount || 0) || 0;
            doc.font('Helvetica').fontSize(5.7);
            const hSbNo = doc.heightOfString(sbNo || ' ', { width: sbColW[1] - 5, lineGap: 0.8 });
            const hArea = doc.heightOfString(sbArea || ' ', { width: sbColW[5] - 3, lineGap: 0.8 });
            const hDesc = doc.heightOfString(sbDesc || ' ', { width: sbColW[8] - 5, lineGap: 0.8 });
            const hVeh = doc.heightOfString(sbVeh || ' ', { width: sbColW[10] - 5, lineGap: 0.8 });
            const sbRowH = Math.max(16, Math.ceil(Math.max(hSbNo, hArea, hDesc, hVeh) + 7));
            if (y + sbRowH > pageLimitY - 18) {
                doc.rect(leftX, sbSectionStartY, contentWidth, y - sbSectionStartY).stroke(borderDark);
                doc.addPage();
                y = 24;
                y = drawTableTitleBar('Shipping Bill Details (contd.):', y);
                sbSectionStartY = y;
                y = drawExportShippingBillHeader(y);
            }
            if (i % 2 === 1) {
                drawTranslucentRect(doc, leftX, y, contentWidth, sbRowH, tintBlueGrey, 0.5);
            }
            let curColX = leftX;
            for (let col = 0; col < 12; col++) {
                doc.rect(curColX, y, sbColW[col], sbRowH).stroke(borderLight);
                curColX += sbColW[col];
            }
            const cellTop = y + 4;
            let sxCol = leftX;
            doc.font('Helvetica').fontSize(5.7).fillColor(textDark).text(String(sb.srNo || i + 1), sxCol, cellTop, { width: sbColW[0], align: 'center' });
            sxCol += sbColW[0];
            doc.font('Helvetica-Bold').fontSize(5.7).text(sbNo, sxCol + 2.5, cellTop, { width: sbColW[1] - 5, align: 'left', lineGap: 0.8 });
            sxCol += sbColW[1];
            doc.font('Helvetica').text(sbDt, sxCol + 1, cellTop, { width: sbColW[2] - 2, align: 'center' });
            sxCol += sbColW[2];
            doc.text(sbPkgs, sxCol + 1, cellTop, { width: sbColW[3] - 2, align: 'center' });
            sxCol += sbColW[3];
            doc.text(sbWt, sxCol + 1, cellTop, { width: sbColW[4] - 2, align: 'center' });
            sxCol += sbColW[4];
            doc.text(sbArea, sxCol + 1.5, cellTop, { width: sbColW[5] - 3, align: 'center', lineGap: 0.8 });
            sxCol += sbColW[5];
            doc.text(sbCartDt, sxCol + 1, cellTop, { width: sbColW[6] - 2, align: 'center' });
            sxCol += sbColW[6];
            doc.text(sbStuffDt, sxCol + 1, cellTop, { width: sbColW[7] - 2, align: 'center' });
            sxCol += sbColW[7];
            doc.text(sbDesc, sxCol + 2.5, cellTop, { width: sbColW[8] - 5, align: 'left', lineGap: 0.8 });
            sxCol += sbColW[8];
            doc.font('Helvetica-Bold').text(sbDays > 0 ? String(sbDays) : '', sxCol + 1, cellTop, { width: sbColW[9] - 2, align: 'center' });
            sxCol += sbColW[9];
            doc.font('Helvetica').text(sbVeh, sxCol + 2.5, cellTop, { width: sbColW[10] - 5, align: 'left', lineGap: 0.8 });
            sxCol += sbColW[10];
            doc.font('Helvetica-Bold').text(sbAmt > 0 ? formatCurrency(sbAmt, invoice.currency) : '', sxCol, cellTop, { width: sbColW[11] - 3, align: 'right' });
            y += sbRowH;
        }
        doc.rect(leftX, sbSectionStartY, contentWidth, y - sbSectionStartY).stroke(borderDark);
    }
    // ==========================================
    // 6. MAIN FINANCIAL TABLE (EXACT 10 COLUMNS IN ORDER, WRAPPING + MULTI-PAGE SAFE)
    // ==========================================
    const fColW = [24, 166, 47, 26, 44, 52, 38, 51, 51, 52]; // Sum = 551 pt
    const fHeaders = [
        'Sr. No.',
        'Description',
        'HSN/SAC Code',
        'Qty',
        'Rate',
        'Amount',
        'Discount',
        'Taxable value',
        'Total GST\n(CGST + SGST)',
        'SubTotal',
    ];
    const fHeaderH = 22;
    const drawExportFinancialHeader = (startY) => {
        doc.rect(leftX, startY, contentWidth, fHeaderH).fillAndStroke(headerNavy, borderDark);
        let hx = leftX;
        doc.font('Helvetica-Bold').fontSize(6.2).fillColor('#ffffff');
        for (let i = 0; i < 10; i++) {
            if (i > 0)
                doc.moveTo(hx, startY).lineTo(hx, startY + fHeaderH).stroke('#1E3A5F');
            const align = i === 1 ? 'left' : (i >= 4 ? 'right' : 'center');
            const padX = i === 1 ? hx + 4 : hx;
            const padW = i === 1 ? fColW[i] - 6 : (i >= 4 ? fColW[i] - 4 : fColW[i]);
            const textY = i === 8 ? startY + 3.5 : startY + 6;
            doc.text(fHeaders[i], padX, textY, { width: padW, align });
            hx += fColW[i];
        }
        return startY + fHeaderH;
    };
    const closeExportFinancialBorders = (startY, endY) => {
        doc.rect(leftX, startY, contentWidth, endY - startY).stroke(borderDark);
        let colX = leftX;
        for (let i = 0; i < fColW.length - 1; i++) {
            colX += fColW[i];
            doc.moveTo(colX, startY + fHeaderH).lineTo(colX, endY).stroke(borderLight);
        }
    };
    if (y + fHeaderH + 22 > pageLimitY - 18) {
        doc.addPage();
        y = 24;
    }
    let finSectionStartY = y;
    y = drawExportFinancialHeader(y);
    const itemsToRender = (Array.isArray(invoice.items) ? [...invoice.items] : [])
        .sort((a, b) => (Number(a.srNo) || 0) - (Number(b.srNo) || 0));
    const isInterState = Boolean(invoice.isInterState || (invoice.igstAmount && invoice.igstAmount > 0));
    const cgstRate = invoice.cgstRate !== undefined ? invoice.cgstRate : 9;
    const sgstRate = invoice.sgstRate !== undefined ? invoice.sgstRate : 9;
    const igstRate = invoice.igstRate !== undefined ? invoice.igstRate : 18;
    const totalGstRate = isInterState ? igstRate : (cgstRate + sgstRate);
    let runningAmount = 0;
    let runningDiscount = 0;
    let runningTaxable = 0;
    if (itemsToRender.length === 0) {
        const emptyH = 22;
        doc.rect(leftX, y, contentWidth, emptyH).stroke(borderLight);
        doc.font('Helvetica-Oblique').fontSize(7.5).fillColor(textMuted)
            .text('No line item charges entered.', leftX + fColW[0] + 6, y + 7);
        y += emptyH;
    }
    else {
        itemsToRender.forEach((item, idx) => {
            const rawDesc = String(item.description || '');
            const isProformaRow = isProformoInvoice(invoice);
            const descText = isProformaRow ? rawDesc : rawDesc.toUpperCase();
            doc.font('Helvetica-Bold').fontSize(7.5);
            const measuredDescH = doc.heightOfString(descText || ' ', { width: fColW[1] - 8, lineGap: 1 });
            const fRowH = Math.max(20, measuredDescH + 8);
            if (y + fRowH > pageLimitY - 18) {
                closeExportFinancialBorders(finSectionStartY, y);
                doc.addPage();
                y = 24;
                finSectionStartY = y;
                y = drawExportFinancialHeader(y);
            }
            if (idx % 2 === 1) {
                drawTranslucentRect(doc, leftX, y, contentWidth, fRowH, tintBlueGrey, 0.5);
            }
            doc.moveTo(leftX, y + fRowH).lineTo(rightX, y + fRowH).stroke(borderLight);
            const qty = Number(item.quantity) || 1;
            const rate = Number(item.rate) || 0;
            const amt = item.amount !== undefined && item.amount !== null ? Number(item.amount) : qty * rate;
            const disc = Number(item.discount) || 0;
            const taxable = item.taxableValue !== undefined && item.taxableValue !== null
                ? Number(item.taxableValue)
                : Math.max(0, amt - disc);
            const lineGst = isInterState
                ? (item.igstAmount !== undefined && item.igstAmount !== null ? Number(item.igstAmount) : Math.round(taxable * (igstRate / 100) * 100) / 100)
                : (item.cgstAmount !== undefined && item.sgstAmount !== undefined
                    ? Number(item.cgstAmount) + Number(item.sgstAmount)
                    : Math.round(taxable * (totalGstRate / 100) * 100) / 100);
            const subTotal = item.totalAmount !== undefined && item.totalAmount !== null
                ? Number(item.totalAmount)
                : taxable + lineGst;
            runningAmount += amt;
            runningDiscount += disc;
            runningTaxable += taxable;
            let fx = leftX;
            const textYOffset = Math.max(4, Math.min(7, Math.floor((fRowH - 9) / 2)));
            doc.font('Helvetica').fontSize(7.5).fillColor(textDark);
            doc.text(String(item.srNo || idx + 1), fx, y + textYOffset, { width: fColW[0], align: 'center' });
            fx += fColW[0];
            doc.font('Helvetica-Bold').fontSize(7.5).text(descText, fx + 4, y + 4, { width: fColW[1] - 8, align: 'left', lineGap: 1 });
            fx += fColW[1];
            doc.font('Helvetica').fontSize(7.4).text(item.hsnSacCode || '', fx, y + textYOffset, { width: fColW[2], align: 'center' });
            fx += fColW[2];
            doc.font('Helvetica-Bold').text(String(qty), fx, y + textYOffset, { width: fColW[3], align: 'center' });
            fx += fColW[3];
            doc.font('Helvetica').text(formatCurrency(rate, invoice.currency), fx, y + textYOffset, { width: fColW[4] - 4, align: 'right' });
            fx += fColW[4];
            doc.text(formatCurrency(amt, invoice.currency), fx, y + textYOffset, { width: fColW[5] - 4, align: 'right' });
            fx += fColW[5];
            doc.text(disc > 0 ? formatCurrency(disc, invoice.currency) : '', fx, y + textYOffset, { width: fColW[6] - 4, align: 'right' });
            fx += fColW[6];
            doc.font('Helvetica-Bold').text(formatCurrency(taxable, invoice.currency), fx, y + textYOffset, { width: fColW[7] - 4, align: 'right' });
            fx += fColW[7];
            doc.font('Helvetica').text(formatCurrency(lineGst, invoice.currency), fx, y + textYOffset, { width: fColW[8] - 4, align: 'right' });
            fx += fColW[8];
            doc.font('Helvetica-Bold').text(formatCurrency(subTotal, invoice.currency), fx, y + textYOffset, { width: fColW[9] - 4, align: 'right' });
            y += fRowH;
        });
    }
    // Reserve structured blank filler rows when items finish high on the page so footer anchors cleanly at bottom
    const termsW = 316;
    const exportTermsList = resolveStandardInvoiceTermsLines(invoice.terms);
    const measuredExportTermsH = measureTermsBlockHeight(doc, exportTermsList, termsW - 16, 6.0, 1.0, 2, 16, 6);
    const totalsBoxH = 100;
    const footerBoxH = Math.max(76, measuredExportTermsH);
    const signH = 48;
    const combinedBottomH = totalsBoxH + footerBoxH + signH;
    const targetBottomStartY = pageLimitY - combinedBottomH;
    if (y <= targetBottomStartY - 18) {
        const emptyRowH = 20;
        while (y + emptyRowH <= targetBottomStartY) {
            doc.moveTo(leftX, y + emptyRowH).lineTo(rightX, y + emptyRowH).stroke('#e2e8f0');
            y += emptyRowH;
        }
        y = targetBottomStartY;
    }
    closeExportFinancialBorders(finSectionStartY, y);
    if (y + combinedBottomH > pageLimitY + 2) {
        doc.addPage();
        y = 24;
    }
    // ==========================================
    // 7. TOTALS SECTION
    // ==========================================
    const totalsW = 235;
    const totalsX = rightX - totalsW;
    const wordsW = contentWidth - totalsW;
    const finalTaxable = invoice.taxableAmount || runningTaxable;
    const cgstAmt = invoice.cgstAmount !== undefined ? invoice.cgstAmount : (isInterState ? 0 : Math.round(finalTaxable * (cgstRate / 100) * 100) / 100);
    const sgstAmt = invoice.sgstAmount !== undefined ? invoice.sgstAmount : (isInterState ? 0 : Math.round(finalTaxable * (sgstRate / 100) * 100) / 100);
    const igstAmt = invoice.igstAmount !== undefined ? invoice.igstAmount : (isInterState ? Math.round(finalTaxable * (igstRate / 100) * 100) / 100 : 0);
    const finalTotalGst = isInterState ? igstAmt : (cgstAmt + sgstAmt);
    const finalGrandTotal = invoice.grandTotal || (finalTaxable + finalTotalGst);
    // Left side: Total invoice amount in words + Remarks (transparent so watermark stays clear)
    doc.rect(leftX, y, wordsW, totalsBoxH).stroke(borderDark);
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor(headerNavy)
        .text('Total Invoice Amount in words:', leftX + 8, y + 5, { width: wordsW - 16 });
    let wordsText = invoice.amountInWords || numberToWordsPdf(finalGrandTotal, invoice.currency || 'INR');
    if (!wordsText.toLowerCase().startsWith('inr') && !wordsText.toLowerCase().startsWith('rs') && !wordsText.toLowerCase().startsWith('us')) {
        wordsText = `INR ${wordsText}`;
    }
    if (!wordsText.toLowerCase().endsWith('only')) {
        wordsText = `${wordsText} Only`;
    }
    doc.font('Helvetica-Bold').fontSize(8.0).fillColor(textDark)
        .text(wordsText.toUpperCase(), leftX + 8, y + 15, { width: wordsW - 16, lineGap: 1.1 });
    const htRemarks = getCleanRemarksText(invoice);
    doc.font('Helvetica').fontSize(7.0);
    const htRemarksH = htRemarks ? doc.heightOfString(htRemarks, { width: wordsW - 16, lineGap: 1.1 }) : 0;
    const htRemarksInline = htRemarksH <= 32;
    const remDividerY = y + 40;
    doc.moveTo(leftX, remDividerY).lineTo(leftX + wordsW, remDividerY).stroke(borderLight);
    doc.font('Helvetica-Bold').fontSize(7.2).fillColor(headerNavy)
        .text('REMARKS:', leftX + 8, remDividerY + 4, { width: wordsW - 16 });
    if (htRemarks && htRemarksInline) {
        doc.font('Helvetica').fontSize(7.0).fillColor(textDark)
            .text(htRemarks, leftX + 8, remDividerY + 14, { width: wordsW - 16, lineGap: 1.1 });
    }
    else if (!htRemarksInline) {
        doc.font('Helvetica').fontSize(6.8).fillColor(textMuted)
            .text('(Continued below)', leftX + 8, remDividerY + 14, { width: wordsW - 16 });
    }
    doc.font('Helvetica').fontSize(6.3).fillColor(textMuted)
        .text('Note: System calculated according to GST Place of Supply rules.', leftX + 8, y + totalsBoxH - 12, { width: wordsW - 16 });
    const hasDiscount = runningDiscount > 0;
    const numSummaryRows = hasDiscount ? 6 : 5;
    const grandH = hasDiscount ? 18 : 22;
    const totalRowH = Math.floor((totalsBoxH - grandH) / numSummaryRows);
    const currPrefix = invoice.currency === 'USD' ? '$ ' : 'Rs. ';
    let ty = y;
    drawTranslucentRect(doc, totalsX, ty, totalsW, totalRowH, tintBlueGrey, 0.35, borderLight);
    doc.font('Helvetica').fontSize(7.2).fillColor(textDark).text('Subtotal', totalsX + 8, ty + 4);
    doc.font('Helvetica-Bold').fontSize(7.8).text(`${currPrefix}${formatCurrency(runningAmount, invoice.currency)}`, totalsX + 110, ty + 4, { width: totalsW - 118, align: 'right' });
    ty += totalRowH;
    if (hasDiscount) {
        doc.rect(totalsX, ty, totalsW, totalRowH).stroke(borderLight);
        doc.font('Helvetica').fontSize(7.2).fillColor('#047857').text('Discount Adjustment', totalsX + 8, ty + 4);
        doc.font('Helvetica-Bold').fontSize(7.8).text(`- ${currPrefix}${formatCurrency(runningDiscount, invoice.currency)}`, totalsX + 110, ty + 4, { width: totalsW - 118, align: 'right' });
        ty += totalRowH;
    }
    drawTranslucentRect(doc, totalsX, ty, totalsW, totalRowH, tintBlueGrey, 0.65, borderLight);
    doc.font('Helvetica-Bold').fontSize(7.2).fillColor(textDark).text('Taxable Value', totalsX + 8, ty + 4);
    doc.font('Helvetica-Bold').fontSize(7.8).text(`${currPrefix}${formatCurrency(finalTaxable, invoice.currency)}`, totalsX + 110, ty + 4, { width: totalsW - 118, align: 'right' });
    ty += totalRowH;
    if (isInterState) {
        doc.rect(totalsX, ty, totalsW, totalRowH).stroke(borderLight);
        doc.font('Helvetica').fontSize(7.2).fillColor(textDark).text(`IGST @ ${igstRate}%`, totalsX + 8, ty + 4);
        doc.font('Helvetica-Bold').fontSize(7.8).text(`${currPrefix}${formatCurrency(igstAmt, invoice.currency)}`, totalsX + 110, ty + 4, { width: totalsW - 118, align: 'right' });
        ty += totalRowH;
    }
    else {
        doc.rect(totalsX, ty, totalsW, totalRowH).stroke(borderLight);
        doc.font('Helvetica').fontSize(7.2).fillColor(textDark).text(`CGST @ ${cgstRate}%`, totalsX + 8, ty + 4);
        doc.font('Helvetica-Bold').fontSize(7.8).text(`${currPrefix}${formatCurrency(cgstAmt, invoice.currency)}`, totalsX + 110, ty + 4, { width: totalsW - 118, align: 'right' });
        ty += totalRowH;
        doc.rect(totalsX, ty, totalsW, totalRowH).stroke(borderLight);
        doc.font('Helvetica').fontSize(7.2).fillColor(textDark).text(`SGST @ ${sgstRate}%`, totalsX + 8, ty + 4);
        doc.font('Helvetica-Bold').fontSize(7.8).text(`${currPrefix}${formatCurrency(sgstAmt, invoice.currency)}`, totalsX + 110, ty + 4, { width: totalsW - 118, align: 'right' });
        ty += totalRowH;
    }
    doc.rect(totalsX, ty, totalsW, totalRowH).stroke(borderLight);
    doc.font('Helvetica').fontSize(7.2).fillColor(textDark).text(`Total GST (${isInterState ? 'IGST' : 'CGST + SGST'})`, totalsX + 8, ty + 4);
    doc.font('Helvetica-Bold').fontSize(7.8).text(`${currPrefix}${formatCurrency(finalTotalGst, invoice.currency)}`, totalsX + 110, ty + 4, { width: totalsW - 118, align: 'right' });
    ty += totalRowH;
    const actualGrandH = (y + totalsBoxH) - ty;
    doc.rect(totalsX, ty, totalsW, actualGrandH).fillAndStroke(headerNavy, borderDark);
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#ffffff').text('Total Invoice Value', totalsX + 8, ty + 5.5);
    doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#ffffff').text(`${currPrefix}${formatCurrency(finalGrandTotal, invoice.currency)}`, totalsX + 110, ty + 4, { width: totalsW - 118, align: 'right' });
    y += totalsBoxH;
    if (htRemarks && !htRemarksInline) {
        y = drawRemarksBlockPdf(doc, leftX, y, contentWidth, htRemarks, borderDark, headerNavy, textDark, 24);
        if (y + footerBoxH > 818) {
            doc.addPage();
            y = 24;
        }
    }
    // ==========================================
    // 8. FOOTER — TERMS & CONDITIONS (LEFT) + BANK DETAILS (RIGHT)
    // ==========================================
    const bankW = contentWidth - termsW;
    const bankX = leftX + termsW;
    doc.rect(leftX, y, termsW, footerBoxH).stroke(borderDark);
    doc.font('Helvetica-Bold').fontSize(7.8).fillColor(headerNavy)
        .text('TERMS & CONDITIONS', leftX + 8, y + 5);
    let tY = y + 16;
    doc.font('Helvetica').fontSize(6.0).fillColor(textDark);
    exportTermsList.forEach((t) => {
        doc.text(t, leftX + 8, tY, { width: termsW - 16, lineGap: 1.0 });
        const itemH = doc.heightOfString(t, { width: termsW - 16, lineGap: 1.0 });
        tY += itemH + 2;
    });
    drawTranslucentRect(doc, bankX, y, bankW, footerBoxH, tintBlueGrey, 0.55, borderDark);
    doc.font('Helvetica-Bold').fontSize(7.8).fillColor(headerNavy)
        .text('Bank Remittance Details:', bankX + 8, y + 5);
    doc.font('Helvetica').fontSize(7.2).fillColor(textDark);
    doc.text(`Bank Name: ${settings?.bankName || 'ICICI Bank'}`, bankX + 8, y + 18);
    doc.text(`A/C Name: ${settings?.bankAccountName || 'MSK LOGISTIC SOLUTION'}`, bankX + 8, y + 31);
    doc.font('Helvetica-Bold').text(`A/C Number: ${settings?.bankAccountNo || '574005000006'}`, bankX + 8, y + 44);
    doc.font('Helvetica').fontSize(6.8).text(`IFSC: ${settings?.bankIfsc || 'ICIC0005740'} | Branch: ${settings?.bankBranch || 'Dronagiri Node (Nhava Sheva)'}`, bankX + 8, y + 57);
    y += footerBoxH;
    // ==========================================
    // 9. SIGNATORY & DOCUMENT REFERENCE BAR
    // ==========================================
    doc.rect(leftX, y, contentWidth, signH).stroke(borderDark);
    const tokenRef = invoice.verificationToken ? invoice.verificationToken.slice(0, 16).toUpperCase() : (invoice.invoiceNumber || 'MSK-BILL');
    doc.font('Helvetica-Bold').fontSize(7.2).fillColor(headerNavy)
        .text('Document Verification Reference', leftX + 8, y + 8, { width: termsW - 16 });
    doc.font('Helvetica').fontSize(6.5).fillColor(textMuted)
        .text(`Ref: ${tokenRef}\nSystem-generated GST invoice. Scan top-right QR code to open PDF copy.`, leftX + 8, y + 21, { width: termsW - 16, lineGap: 1.2 });
    const sigW = bankW;
    const sigX = bankX;
    doc.font('Helvetica-Bold').fontSize(7.8).fillColor(headerNavy)
        .text(`For ${settings?.companyName || MSK_COMPANY_NAME}`, sigX, y + 6, { width: sigW, align: 'center' });
    const htSigAsset = resolveImageAsset(settings?.signatureUrl);
    if (htSigAsset) {
        try {
            doc.image(htSigAsset, sigX + 67, y + 17, { fit: [100, 18], align: 'center' });
        }
        catch { }
    }
    doc.font('Helvetica-Bold').fontSize(7.2).fillColor(textDark)
        .text('Authorised Signatory', sigX, y + 36, { width: sigW, align: 'center' });
}
/**
 * Render independent conventional TAX INVOICE matching the uploaded reference format:
 * - MSK Company logo in TOP-LEFT corner of the invoice header.
 * - "TAX INVOICE" bold heading beside/centered-right in the header box.
 * - NO ISO logo.
 * - NO QR code.
 * - Customer / Recipient details (TO, Legal Name, Address, GSTIN NO) on the left.
 * - Date and Invoice Number on the right.
 * - Full-width Exporter Name and Shipping Reference bar.
 * - 6-column Itemised Particulars table: SR. NO., PARTICULARS, HSN/SAC CODE, QTY, RATE, AMOUNT.
 *   Supports multiline descriptions and vehicle listings.
 * - Subtotal, SGST, CGST (or IGST if interstate), Grand Total on the bottom right of the table.
 * - Total Amount in Words on the bottom left.
 * - Terms & Conditions (4 points).
 * - Bank Remittance Details.
 * - Authorised Signatory for MSK LOGISTIC SOLUTION.
 * - Single-page A4 portrait fit with zero clipping.
 */
function renderCommonTaxInvoiceLayout(doc, invoice, settings, qrBuffer) {
    const leftX = 22;
    const contentWidth = 551;
    const rightX = leftX + contentWidth;
    const borderDark = '#0F294A';
    const borderLight = '#64748b';
    const headerNavy = '#0F294A';
    const tintBlueGrey = '#EEF3F8';
    const textDark = '#0f172a';
    const textMuted = '#475569';
    // 1. APPROVED 2-PART TAX INVOICE HEADER (LEFT: MSK LOGO ONLY | RIGHT: "TAX INVOICE" HEADING ONLY, NO QR)
    const headerTopY = 20;
    doc.rect(leftX, headerTopY, contentWidth, 3).fill('#DC2626');
    let y = headerTopY + 3;
    const taxHeaderH = 68;
    const logoColW = 225;
    const headingColX = leftX + logoColW;
    const headingColW = contentWidth - logoColW;
    drawTranslucentRect(doc, leftX, y, logoColW, taxHeaderH, tintBlueGrey, 0.45);
    doc.rect(leftX, y, contentWidth, taxHeaderH).stroke(borderDark);
    doc.moveTo(headingColX, y).lineTo(headingColX, y + taxHeaderH).stroke(borderDark);
    const rawLogoUrl = String(settings?.logoUrl || '').trim();
    const taxLogoAsset = (!rawLogoUrl || rawLogoUrl.endsWith('msk-logo.png')
        ? getAssetPath('msk-logistics-logo-transparent.png')
        : resolveImageAsset(rawLogoUrl)) ||
        getAssetPath('msk-logistics-logo-transparent.png') ||
        getAssetPath('msk-logo.png');
    if (taxLogoAsset) {
        try {
            doc.image(taxLogoAsset, leftX + 14, y + 6, { fit: [logoColW - 28, taxHeaderH - 12], align: 'center', valign: 'center' });
        }
        catch { }
    }
    doc.font('Helvetica-Bold').fontSize(22).fillColor(headerNavy)
        .text('TAX INVOICE', headingColX + 10, y + 23, { width: headingColW - 20, align: 'center', characterSpacing: 1.5 });
    y += taxHeaderH;
    // 2. CUSTOMER / RECIPIENT DETAILS (LEFT) & DATE / INVOICE NO (RIGHT)
    const custBoxHeight = 72;
    const splitX = leftX + 344;
    drawTranslucentRect(doc, splitX, y, contentWidth - 344, custBoxHeight, tintBlueGrey, 0.45);
    doc.rect(leftX, y, contentWidth, custBoxHeight).stroke(borderDark);
    doc.moveTo(splitX, y).lineTo(splitX, y + custBoxHeight).stroke(borderDark);
    doc.font('Helvetica-Bold').fontSize(8).fillColor(headerNavy).text('TO,', leftX + 8, y + 5);
    const customerName = invoice.party?.legalName || invoice.party?.tradeName || invoice.billToName || '';
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor(textDark)
        .text(String(customerName).toUpperCase(), leftX + 8, y + 16, { width: 328, lineBreak: false });
    const customerAddr = invoice.party?.billingAddress || invoice.party?.registeredAddress || invoice.billToAddress || '';
    doc.font('Helvetica').fontSize(7.4).fillColor(textDark)
        .text(String(customerAddr).toUpperCase(), leftX + 8, y + 28, { width: 328, height: 24, ellipsis: true, lineGap: 1 });
    const partyGstin = invoice.party?.gstin || invoice.billToGstin || '';
    doc.font('Helvetica-Bold').fontSize(7.8).fillColor(textDark)
        .text(`GSTIN NO : ${partyGstin}`, leftX + 8, y + 57);
    const invDateStr = formatDate(invoice.invoiceDate);
    doc.font('Helvetica-Bold').fontSize(8).fillColor(headerNavy)
        .text('DATE', splitX + 8, y + 10, { width: 68 })
        .fillColor(textDark).text(`: ${invDateStr}`, splitX + 76, y + 10, { width: 122 });
    doc.font('Helvetica-Bold').fontSize(8).fillColor(headerNavy)
        .text('INVOICE NO', splitX + 8, y + 36, { width: 68 })
        .fillColor(textDark).text(`: ${invoice.invoiceNumber || ''}`, splitX + 76, y + 36, { width: 122 });
    y += custBoxHeight;
    // 3. EXPORTER NAME & SHIPPING BILL REFERENCE
    const exporterName = invoice.exporter?.name || invoice.exporterName || invoice.consigneeName || '';
    const sbRef = invoice.sbNumbers || invoice.shippingBillNo || invoice.job?.sbNumber || '';
    const sbAvailW = contentWidth - (splitX - leftX) - 16;
    doc.font('Helvetica-Bold').fontSize(7.2);
    const sbTextH = sbRef ? doc.heightOfString(`SHIPPING BILL : ${String(sbRef).toUpperCase()}`, { width: sbAvailW }) : 10;
    const expBoxHeight = Math.max(20, Math.ceil(sbTextH + 9));
    doc.rect(leftX, y, contentWidth, expBoxHeight).stroke(borderDark);
    doc.moveTo(splitX, y).lineTo(splitX, y + expBoxHeight).stroke(borderDark);
    doc.font('Helvetica-Bold').fontSize(7.8).fillColor(textDark)
        .text(`EXPORTER NAME : ${String(exporterName).toUpperCase()}`, leftX + 8, y + 5.5, { width: 328, lineBreak: false, ellipsis: true });
    doc.font('Helvetica-Bold').fontSize(7.2).fillColor(headerNavy)
        .text('SHIPPING BILL : ', splitX + 8, y + 5.5, { width: sbAvailW, continued: true })
        .fillColor(textDark).text(String(sbRef).toUpperCase(), { width: sbAvailW });
    y += expBoxHeight;
    // 4. ITEMIZED PARTICULARS TABLE (6 COLUMNS, DYNAMIC HEIGHT + MULTI-PAGE SAFE)
    const cols = [
        { label: 'SR. NO.', width: 36, align: 'center' },
        { label: 'PARTICULARS', width: 261, align: 'left' },
        { label: 'HSN/SAC\nCODE', width: 66, align: 'center' },
        { label: 'QTY', width: 38, align: 'center' },
        { label: 'RATE', width: 70, align: 'right' },
        { label: 'AMOUNT', width: 80, align: 'right' },
    ];
    const tableHeaderH = 22;
    const rawItems = Array.isArray(invoice.items) ? invoice.items : [];
    const displayRows = buildTaxInvoiceDisplayRows(rawItems, invoice.waraiVehicles, invoice.waraiInsertAfter);
    const measuredItems = displayRows.map((row, idx) => {
        const desc = row.description || '';
        const isWaraiVehicle = row.kind === 'warai-vehicle';
        doc.font('Helvetica-Bold').fontSize(isWaraiVehicle ? 7.2 : 7.5);
        const textH = doc.heightOfString(desc || ' ', { width: cols[1].width - 8, lineGap: 1 });
        const minRowH = isWaraiVehicle ? 15 : 19;
        const rowH = Math.max(minRowH, textH + (isWaraiVehicle ? 5 : 8));
        return { row, idx, desc, rowH };
    });
    const drawTaxTableHeader = (startY) => {
        doc.rect(leftX, startY, contentWidth, tableHeaderH).fillAndStroke(headerNavy, borderDark);
        let cX = leftX;
        cols.forEach((col, idx) => {
            doc.font('Helvetica-Bold').fontSize(7).fillColor('#ffffff')
                .text(col.label, cX + 2, startY + (col.label.includes('\n') ? 3 : 7), { width: col.width - 4, align: col.align, lineGap: 0.8 });
            if (idx < cols.length - 1) {
                doc.moveTo(cX + col.width, startY).lineTo(cX + col.width, startY + tableHeaderH).stroke('#1E3A5F');
            }
            cX += col.width;
        });
    };
    const closeTaxTableSection = (startY, endY) => {
        doc.rect(leftX, startY, contentWidth, endY - startY).stroke(borderDark);
        let cX = leftX;
        cols.forEach((col, idx) => {
            if (idx < cols.length - 1) {
                doc.moveTo(cX + col.width, startY + tableHeaderH).lineTo(cX + col.width, endY).stroke(borderLight);
            }
            cX += col.width;
        });
    };
    let tableStartY = y;
    drawTaxTableHeader(tableStartY);
    let curRowY = tableStartY + tableHeaderH;
    const pageBottomLimit = 805;
    if (measuredItems.length === 0) {
        doc.font('Helvetica-Oblique').fontSize(8).fillColor(textMuted)
            .text('No itemized particulars recorded.', leftX + cols[0].width + 8, curRowY + 12);
        curRowY += 32;
    }
    else {
        measuredRowsLoop: for (let i = 0; i < measuredItems.length; i++) {
            const m = measuredItems[i];
            const nextRowH = m.row.kind === 'warai-header' ? (measuredItems[i + 1]?.rowH || 0) : 0;
            if (curRowY + m.rowH + nextRowH > pageBottomLimit) {
                closeTaxTableSection(tableStartY, curRowY);
                doc.addPage();
                tableStartY = 24;
                drawTaxTableHeader(tableStartY);
                curRowY = tableStartY + tableHeaderH;
            }
            const { row, desc, rowH } = m;
            const isWaraiHeader = row.kind === 'warai-header';
            const isWaraiVehicle = row.kind === 'warai-vehicle';
            if (isWaraiHeader) {
                drawTranslucentRect(doc, leftX, curRowY, contentWidth, rowH, tintBlueGrey, 0.75);
            }
            else if (!isWaraiVehicle && i % 2 === 1) {
                drawTranslucentRect(doc, leftX, curRowY, contentWidth, rowH, tintBlueGrey, 0.45);
            }
            const topPad = isWaraiVehicle ? 3.5 : 4.5;
            let cellX = leftX;
            doc.font(isWaraiHeader ? 'Helvetica-Bold' : 'Helvetica').fontSize(7.5).fillColor(textDark)
                .text(row.srNoDisplay || '', cellX, curRowY + topPad, { width: cols[0].width, align: 'center' });
            cellX += cols[0].width;
            doc.font(isWaraiVehicle ? 'Helvetica' : 'Helvetica-Bold').fontSize(isWaraiVehicle ? 7.2 : 7.5).fillColor(isWaraiHeader ? headerNavy : textDark)
                .text(desc, cellX + (isWaraiVehicle ? 8 : 4), curRowY + topPad, { width: cols[1].width - (isWaraiVehicle ? 12 : 8), lineGap: 1 });
            cellX += cols[1].width;
            doc.font('Helvetica').fontSize(7.3).fillColor(textDark)
                .text(row.hsnSacCode || '', cellX, curRowY + topPad, { width: cols[2].width, align: 'center' });
            cellX += cols[2].width;
            doc.font('Helvetica').fontSize(7.3).fillColor(textDark)
                .text(row.quantity !== null && row.quantity !== undefined ? String(row.quantity) : '', cellX, curRowY + topPad, { width: cols[3].width, align: 'center' });
            cellX += cols[3].width;
            doc.font('Helvetica').fontSize(7.3).fillColor(textDark)
                .text(row.rate !== null && row.rate !== undefined ? formatCurrency(row.rate, invoice.currency) : '', cellX, curRowY + topPad, { width: cols[4].width - 4, align: 'right' });
            cellX += cols[4].width;
            doc.font('Helvetica-Bold').fontSize(7.3).fillColor(textDark)
                .text(row.amount !== null && row.amount !== undefined ? formatCurrency(row.amount, invoice.currency) : '', cellX, curRowY + topPad, { width: cols[5].width - 4, align: 'right' });
            curRowY += rowH;
            doc.moveTo(leftX, curRowY).lineTo(rightX, curRowY).stroke(isWaraiVehicle ? '#f1f5f9' : '#e2e8f0');
            if (false)
                break measuredRowsLoop;
        }
    }
    // Reserve structured horizontal filler rows down to bottom-anchored Totals/Terms/Signatory block
    const totalsLeftW = 363;
    const totalsRightW = contentWidth - totalsLeftW;
    const totalsMidX = leftX + totalsLeftW;
    const taxTermsLines = resolveStandardInvoiceTermsLines(invoice.terms);
    const measuredTaxTermsH = measureTermsBlockHeight(doc, taxTermsLines, totalsLeftW - 16, 5.8, 0.8, 1.8, 16, 6);
    const termsBoxH = Math.max(76, measuredTaxTermsH);
    const totalsBoxH = 68;
    const bottomBoxH = 52;
    const footerHeight = totalsBoxH + termsBoxH + bottomBoxH + 8;
    const targetFooterTopY = 812 - footerHeight;
    if (curRowY <= targetFooterTopY - 18) {
        while (curRowY + 20 <= targetFooterTopY) {
            curRowY += 20;
            doc.moveTo(leftX, curRowY).lineTo(rightX, curRowY).stroke('#e2e8f0');
        }
        curRowY = targetFooterTopY;
    }
    closeTaxTableSection(tableStartY, curRowY);
    y = curRowY;
    if (y + footerHeight > 816) {
        doc.addPage();
        y = 24;
    }
    // 5. TOTALS AND AMOUNT IN WORDS
    drawTranslucentRect(doc, totalsMidX, y, totalsRightW, totalsBoxH - 17, tintBlueGrey, 0.45);
    doc.rect(leftX, y, contentWidth, totalsBoxH).stroke(borderDark);
    doc.moveTo(totalsMidX, y).lineTo(totalsMidX, y + totalsBoxH).stroke(borderDark);
    const subtotal = invoice.subtotal ?? invoice.taxableAmount ?? 0;
    const isInterState = Boolean(invoice.isInterState || (Number(invoice.igstAmount || 0) > 0));
    const cgstRate = invoice.cgstRate !== undefined && invoice.cgstRate !== null
        ? Number(invoice.cgstRate)
        : (isInterState ? 0 : Number(settings?.cgstDefaultRate ?? 9));
    const sgstRate = invoice.sgstRate !== undefined && invoice.sgstRate !== null
        ? Number(invoice.sgstRate)
        : (isInterState ? 0 : Number(settings?.sgstDefaultRate ?? 9));
    const igstRate = invoice.igstRate !== undefined && invoice.igstRate !== null
        ? Number(invoice.igstRate)
        : (isInterState ? Number(settings?.igstDefaultRate ?? 18) : 0);
    const cgstVal = invoice.cgstAmount !== undefined && invoice.cgstAmount !== null
        ? Number(invoice.cgstAmount)
        : (isInterState ? 0 : Math.round(subtotal * (cgstRate / 100) * 100) / 100);
    const sgstVal = invoice.sgstAmount !== undefined && invoice.sgstAmount !== null
        ? Number(invoice.sgstAmount)
        : (isInterState ? 0 : Math.round(subtotal * (sgstRate / 100) * 100) / 100);
    const igstVal = invoice.igstAmount !== undefined && invoice.igstAmount !== null
        ? Number(invoice.igstAmount)
        : (isInterState ? Math.round(subtotal * (igstRate / 100) * 100) / 100 : 0);
    const grandTotalVal = invoice.grandTotal ?? (subtotal + cgstVal + sgstVal + igstVal);
    const wordPad = leftX + 8;
    const rawWords = invoice.amountInWords || numberToWordsPdf(grandTotalVal, invoice.currency || 'INR');
    const formattedWords = String(rawWords).toUpperCase().endsWith('ONLY')
        ? String(rawWords).toUpperCase()
        : `${String(rawWords).toUpperCase()} ONLY`;
    doc.font('Helvetica-Bold').fontSize(7.2).fillColor(headerNavy)
        .text('TOTAL AMOUNT IN WORDS:', wordPad, y + 5, { width: totalsLeftW - 16 });
    doc.font('Helvetica-Bold').fontSize(7.4).fillColor(textDark)
        .text(formattedWords, wordPad, y + 15, { width: totalsLeftW - 16, lineGap: 1.1 });
    const taxRemarks = getCleanRemarksText(invoice);
    doc.font('Helvetica').fontSize(6.8);
    const taxRemarksH = taxRemarks ? doc.heightOfString(taxRemarks, { width: totalsLeftW - 16, lineGap: 1.0 }) : 0;
    const taxRemarksInline = taxRemarksH <= 22;
    const taxRemY = y + 34;
    doc.moveTo(leftX, taxRemY).lineTo(totalsMidX, taxRemY).stroke(borderLight);
    doc.font('Helvetica-Bold').fontSize(7.0).fillColor(headerNavy)
        .text('REMARKS:', wordPad, taxRemY + 3, { width: totalsLeftW - 16 });
    if (taxRemarks && taxRemarksInline) {
        doc.font('Helvetica').fontSize(6.8).fillColor(textDark)
            .text(taxRemarks, wordPad, taxRemY + 12, { width: totalsLeftW - 16, lineGap: 1.0 });
    }
    else if (!taxRemarksInline) {
        doc.font('Helvetica').fontSize(6.5).fillColor(textMuted)
            .text('(Continued below)', wordPad, taxRemY + 12, { width: totalsLeftW - 16 });
    }
    let totY = y;
    const totRowH = 17;
    const drawTotRow = (lbl, val, isGrand = false) => {
        if (isGrand) {
            doc.rect(totalsMidX, totY, totalsRightW, totRowH).fillAndStroke(headerNavy, borderDark);
            doc.font('Helvetica-Bold').fontSize(8).fillColor('#ffffff')
                .text(lbl, totalsMidX + 8, totY + 4, { width: 95 });
            doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#ffffff')
                .text(formatCurrency(val, invoice.currency), totalsMidX + 95, totY + 3.5, { width: totalsRightW - 101, align: 'right' });
        }
        else {
            if (totY > y) {
                doc.moveTo(totalsMidX, totY).lineTo(rightX, totY).stroke(borderDark);
            }
            doc.font('Helvetica-Bold').fontSize(7.2).fillColor(textDark)
                .text(lbl, totalsMidX + 8, totY + 4, { width: 95 });
            doc.font('Helvetica').fontSize(7.5).fillColor(textDark)
                .text(lbl ? formatCurrency(val, invoice.currency) : '', totalsMidX + 95, totY + 4, { width: totalsRightW - 101, align: 'right' });
        }
        totY += totRowH;
    };
    drawTotRow('SUB TOTAL', subtotal);
    if (isInterState) {
        drawTotRow(`IGST ${igstRate}%`, igstVal);
        drawTotRow('', 0);
    }
    else {
        drawTotRow(`SGST ${sgstRate}%`, sgstVal);
        drawTotRow(`CGST ${cgstRate}%`, cgstVal);
    }
    drawTotRow('GRAND TOTAL', grandTotalVal, true);
    y += totalsBoxH;
    if (taxRemarks && !taxRemarksInline) {
        y = drawRemarksBlockPdf(doc, leftX, y, contentWidth, taxRemarks, borderDark, headerNavy, textDark, 24);
        if (y + termsBoxH > 818) {
            doc.addPage();
            y = 24;
        }
    }
    // 6. TERMS & CONDITIONS AND BANK DETAILS
    drawTranslucentRect(doc, totalsMidX, y, totalsRightW, termsBoxH, tintBlueGrey, 0.5);
    doc.rect(leftX, y, contentWidth, termsBoxH).stroke(borderDark);
    doc.moveTo(totalsMidX, y).lineTo(totalsMidX, y + termsBoxH).stroke(borderDark);
    const tPad = leftX + 8;
    const tW = totalsLeftW - 16;
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor(headerNavy).text('TERMS & CONDITIONS', tPad, y + 6);
    let tY = y + 16;
    taxTermsLines.forEach((tl) => {
        doc.font('Helvetica').fontSize(5.8).fillColor(textDark).text(tl, tPad, tY, { width: tW, lineGap: 0.8 });
        const lineH = doc.heightOfString(tl, { width: tW, lineGap: 0.8 });
        tY += lineH + 1.8;
    });
    const bPad = totalsMidX + 8;
    const bW = totalsRightW - 16;
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor(headerNavy).text('BANK REMITTANCE DETAILS:', bPad, y + 6);
    let bY = y + 18;
    const bDy = 10;
    const drawBankRow = (lbl, val) => {
        doc.font('Helvetica-Bold').fontSize(6.5).fillColor(textDark).text(lbl, bPad, bY, { width: 60 });
        doc.font('Helvetica').fontSize(6.5).fillColor(textDark).text(val, bPad + 60, bY, { width: bW - 60, align: 'left' });
        bY += bDy;
    };
    drawBankRow('Bank Name:', settings?.bankName || 'ICICI Bank');
    drawBankRow('A/C Name:', settings?.bankAccountName || MSK_COMPANY_NAME);
    drawBankRow('A/C Number:', settings?.bankAccountNo || '574005000006');
    drawBankRow('IFSC Code:', settings?.bankIfsc || 'ICIC0005740');
    drawBankRow('Branch:', settings?.bankBranch || 'Dronagiri Node (Nhava Sheva)');
    y += termsBoxH;
    // 7. BOTTOM BAR: DOCUMENT REF & AUTHORISED SIGNATURE
    doc.rect(leftX, y, contentWidth, bottomBoxH).stroke(borderDark);
    doc.moveTo(totalsMidX, y).lineTo(totalsMidX, y + bottomBoxH).stroke(borderDark);
    const stampPad = leftX + 8;
    doc.font('Helvetica-Bold').fontSize(7.2).fillColor(headerNavy)
        .text('Official GST Tax Invoice', stampPad, y + 9);
    doc.font('Helvetica').fontSize(6.5).fillColor(textMuted)
        .text(`Invoice No: ${invoice.invoiceNumber || ''}`, stampPad, y + 21);
    doc.font('Helvetica').fontSize(6.3).fillColor(textMuted)
        .text('Subject to Navi Mumbai Jurisdiction. System-generated invoice for GST & billing records.', stampPad, y + 32, { width: totalsLeftW - 16 });
    const sigX = totalsMidX;
    const sigW = totalsRightW;
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor(headerNavy)
        .text(`For ${settings?.companyName || MSK_COMPANY_NAME}`, sigX, y + 6, { width: sigW, align: 'center' });
    const taxSigAsset = resolveImageAsset(settings?.signatureUrl);
    if (taxSigAsset) {
        try {
            doc.image(taxSigAsset, sigX + (sigW - 80) / 2, y + 17, { fit: [80, 20], align: 'center' });
        }
        catch { }
    }
    doc.font('Helvetica-Bold').fontSize(7).fillColor(textDark)
        .text('Authorised Signatory', sigX, y + 39, { width: sigW, align: 'center' });
    doc.font('Helvetica').fontSize(6).fillColor(textMuted)
        .text('Subject to Navi Mumbai Jurisdiction', leftX, y + bottomBoxH + 2, { width: contentWidth - 70, align: 'left' });
}
export class PDFService {
    /**
     * Generate A4 Tax Invoice PDF buffer following the exact MSK Logistic Solution sample invoice layout (Image 3)
     * Supports 5 template slots: format-1 (exact Image 3), format-2, format-3, format-4, format-5
     */
    static async generateInvoicePDF(invoiceOrId, providedSettings, options = {}) {
        let invoice;
        if (typeof invoiceOrId === 'string') {
            invoice = await prisma.invoice.findUnique({
                where: { id: invoiceOrId },
                include: {
                    party: true,
                    exporter: true,
                    job: true,
                    containers: { orderBy: { srNo: 'asc' } },
                    shippingBills: { orderBy: { srNo: 'asc' } },
                    items: { orderBy: { srNo: 'asc' } },
                    waraiVehicles: { orderBy: { srNo: 'asc' } },
                },
            });
            if (!invoice) {
                throw new Error(`Invoice with ID ${invoiceOrId} not found`);
            }
        }
        else {
            invoice = { ...invoiceOrId };
        }
        // Ensure metadata tags inside notes (shippingBills, chaName, container metadata, fromCfs/toCfs)
        // are always hydrated regardless of whether caller passed a raw Prisma row or pre-enriched DTO
        if (invoice && typeof invoice.notes === 'string') {
            const n = invoice.notes;
            if (!invoice.chaName) {
                const m = n.match(/\[CHA:(.+?)\]/);
                if (m?.[1])
                    invoice.chaName = m[1].trim();
            }
            if (!invoice.jobNumber) {
                const m = n.match(/\[JOB_NO:(.+?)\]/);
                if (m?.[1])
                    invoice.jobNumber = m[1].trim();
            }
            if (!invoice.jobDate) {
                const m = n.match(/\[JOB_DATE:(.+?)\]/);
                if (m?.[1])
                    invoice.jobDate = m[1].trim();
            }
            if (!invoice.exporterName) {
                const m = n.match(/\[EXPORTER_NAME:(.+?)\]/);
                if (m?.[1])
                    invoice.exporterName = m[1].trim();
            }
            if (!Array.isArray(invoice.shippingBills) || invoice.shippingBills.length === 0) {
                const m = n.match(/\[SHIPPING_BILLS:(\[.*?\])\]/s);
                if (m?.[1]) {
                    try {
                        invoice.shippingBills = JSON.parse(m[1]);
                    }
                    catch { }
                }
            }
            if (!invoice.fromCfs) {
                const m = n.match(/\[FROM_CFS:(.+?)\]/);
                if (m?.[1])
                    invoice.fromCfs = m[1].trim();
            }
            if (!invoice.toCfs) {
                const m = n.match(/\[TO_CFS:(.+?)\]/);
                if (m?.[1])
                    invoice.toCfs = m[1].trim();
            }
            const cMetaMatch = n.match(/\[CONTAINER_META:(\[.*?\])\]/s);
            if (cMetaMatch?.[1] && Array.isArray(invoice.containers)) {
                try {
                    const metaList = JSON.parse(cMetaMatch[1]);
                    if (Array.isArray(metaList)) {
                        invoice.containers = invoice.containers.map((c, idx) => {
                            const matched = metaList.find((m) => m?.containerNumber && m.containerNumber === c.containerNumber) || metaList[idx] || {};
                            return { ...matched, ...c };
                        });
                    }
                }
                catch { }
            }
        }
        const settings = providedSettings || (await prisma.companySettings.findUnique({ where: { id: 'default' } }));
        if (invoice.billType === 'CREDIT_NOTE') {
            return PDFService.generateCreditNotePDF(invoice, settings);
        }
        if (invoice.billType === 'CLEARANCE_BILL') {
            return PDFService.generateClearanceBillPDF(invoice, settings);
        }
        if (invoice.billType === 'EMPTY_CONTAINER') {
            return PDFService.generateEmptyContainerPDF(invoice, settings);
        }
        if (invoice.billType === 'FORWARDING') {
            return PDFService.generateForwardingBillPDF(invoice, settings);
        }
        if (invoice.billType === 'HT_BILL' ||
            isProformoInvoice(invoice) ||
            String(invoice.subtype || '').toUpperCase() === 'HT_BILL' ||
            /\[SUBTYPE:HT_BILL\]/i.test(String(invoice.notes || '')) ||
            (!invoice.billType && invoice.invoiceNumber && invoice.invoiceNumber.includes('/HT/'))) {
            return PDFService.generateHtBillPDF(invoice, settings);
        }
        return PDFService.generateTaxInvoicePDF(invoice, settings);
    }
    /**
     * Generate conventional Common Tax Invoice PDF buffer with unified 3-col header & watermark
     */
    static async generateTaxInvoicePDF(invoice, settings) {
        return new Promise((resolve, reject) => {
            const doc = new PDFDocument({
                size: 'A4',
                margin: 18,
                bufferPages: true,
                compress: false,
                info: {
                    Title: `Tax Invoice - ${invoice.invoiceNumber}`,
                    Author: settings?.companyName || MSK_COMPANY_NAME,
                },
            });
            const chunks = [];
            doc.on('data', (chunk) => chunks.push(chunk));
            doc.on('end', () => resolve(Buffer.concat(chunks)));
            doc.on('error', (err) => reject(err));
            doc.on('pageAdded', () => drawPageWatermark(doc));
            drawPageWatermark(doc);
            if (invoice.status === 'CANCELLED') {
                doc.on('pageAdded', () => drawCancelledWatermark(doc));
                drawCancelledWatermark(doc);
            }
            renderCommonTaxInvoiceLayout(doc, invoice, settings, null);
            stampPageNumbers(doc, 22, 551);
            doc.end();
        });
    }
    static async generateCreditNotePDF(invoice, settings) {
        const verifyUrl = getPublicBillUrl(invoice);
        let qrBuffer = null;
        try {
            qrBuffer = await QRCode.toBuffer(verifyUrl, {
                width: 450,
                margin: 2,
                color: { dark: '#000000', light: '#ffffff' },
                errorCorrectionLevel: 'M',
            });
        }
        catch (e) {
            console.error('Failed to generate QR code buffer:', e);
        }
        return new Promise((resolve, reject) => {
            const doc = new PDFDocument({
                size: 'A4',
                margin: 20,
                bufferPages: true,
                compress: false,
                info: {
                    Title: `Credit Note - ${invoice.invoiceNumber}`,
                    Author: settings?.companyName || MSK_COMPANY_NAME,
                },
            });
            const chunks = [];
            doc.on('data', (chunk) => chunks.push(chunk));
            doc.on('end', () => resolve(Buffer.concat(chunks)));
            doc.on('error', (err) => reject(err));
            doc.on('pageAdded', () => drawPageWatermark(doc));
            drawPageWatermark(doc);
            if (invoice.status === 'CANCELLED') {
                doc.on('pageAdded', () => drawCancelledWatermark(doc));
                drawCancelledWatermark(doc);
            }
            const leftX = 22;
            const contentWidth = 551;
            const rightX = leftX + contentWidth;
            const borderDark = '#0F294A';
            const borderTable = '#1E3A5F';
            const borderLight = '#94a3b8';
            const fillHeader = '#0F294A';
            const tintBlueGrey = '#EEF3F8';
            const textDark = '#0f172a';
            const textMuted = '#475569';
            const mskRed = '#dc2626';
            let y = 20;
            // 1 & 2. STANDARDIZED 3-COLUMN HEADER & TITLE BANNER
            y = drawStandard3ColumnBillHeader(doc, {
                leftX,
                contentWidth,
                y,
                settings,
                qrBuffer,
                documentTitle: 'CREDIT NOTE',
            });
            // 3. CREDIT NOTE INFORMATION GRID (4 COLUMNS x 2 ROWS)
            const gridRowH = 18;
            const gridTotalH = gridRowH * 2;
            const colW1 = 138;
            const colW2 = 138;
            const colW3 = 138;
            drawTranslucentRect(doc, leftX, y, contentWidth, gridTotalH, tintBlueGrey, 0.35, borderDark);
            doc.moveTo(leftX, y + gridRowH).lineTo(rightX, y + gridRowH).stroke(borderLight);
            const v1 = leftX + colW1;
            const v2 = v1 + colW2;
            const v3 = v2 + colW3;
            doc.moveTo(v1, y).lineTo(v1, y + gridTotalH).stroke(borderLight);
            doc.moveTo(v2, y).lineTo(v2, y + gridTotalH).stroke(borderLight);
            doc.moveTo(v3, y).lineTo(v3, y + gridTotalH).stroke(borderLight);
            doc.font('Helvetica').fontSize(6.6).fillColor(textMuted).text('Credit Note No:', leftX + 4, y + 2.5);
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(mskRed).text(invoice.invoiceNumber || '', leftX + 4, y + 9.5);
            doc.font('Helvetica').fontSize(6.6).fillColor(textMuted).text('Date of Issue:', v1 + 4, y + 2.5);
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark).text(formatDate(invoice.invoiceDate || invoice.issueDate), v1 + 4, y + 9.5);
            doc.font('Helvetica').fontSize(6.6).fillColor(textMuted).text('Original Invoice No:', v2 + 4, y + 2.5);
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark).text(invoice.originalInvoiceNumber || '', v2 + 4, y + 9.5);
            doc.font('Helvetica').fontSize(6.6).fillColor(textMuted).text('Original Invoice Date:', v3 + 4, y + 2.5);
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark).text(formatDate(invoice.originalInvoiceDate), v3 + 4, y + 9.5);
            const r2Y = y + gridRowH;
            const cnState = invoice.billToState || invoice.party?.state || '';
            const cnCode = invoice.billToStateCode || invoice.party?.stateCode || '';
            const cnPlaceOfSupply = invoice.placeOfSupply || (cnState ? (cnCode ? `${cnState} (${cnCode})` : cnState) : '');
            doc.font('Helvetica').fontSize(6.6).fillColor(textMuted).text('Place of Supply:', leftX + 4, r2Y + 2.5);
            doc.font('Helvetica-Bold').fontSize(7.2).fillColor(textDark).text(cnPlaceOfSupply, leftX + 4, r2Y + 9.5, { width: colW1 - 8, ellipsis: true });
            doc.font('Helvetica').fontSize(6.6).fillColor(textMuted).text('Currency:', v1 + 4, r2Y + 2.5);
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark).text(invoice.currency || 'INR', v1 + 4, r2Y + 9.5);
            doc.font('Helvetica').fontSize(6.6).fillColor(textMuted).text('Reason for Credit:', v2 + 4, r2Y + 2.5);
            const cleanCreditReason = (invoice.reasonForCredit || invoice.creditReason || String(invoice.notes || '').replace(/\[[A-Z0-9_]+:[^\]]*\]/gi, '').trim());
            doc.font('Helvetica-Bold').fontSize(7.0).fillColor(textDark).text(cleanCreditReason, v2 + 4, r2Y + 9.5, { width: colW3 - 8, lineBreak: false, ellipsis: true });
            doc.font('Helvetica').fontSize(6.6).fillColor(textMuted).text('Status:', v3 + 4, r2Y + 2.5);
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(fillHeader).text((invoice.status || 'FINAL').toUpperCase(), v3 + 4, r2Y + 9.5);
            y += gridTotalH;
            // 4. RECIPIENT DETAILS
            const partyBoxH = 58;
            doc.rect(leftX, y, contentWidth, partyBoxH).stroke(borderDark);
            const subHeaderH = 15;
            drawTranslucentRect(doc, leftX, y, contentWidth, subHeaderH, tintBlueGrey, 0.6, borderDark);
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(fillHeader)
                .text('BILL TO (RECIPIENT CUSTOMER)', leftX + 8, y + 4);
            const party = invoice.party;
            const billY = y + subHeaderH + 5;
            const col1W = 285;
            const col2X = leftX + 300;
            doc.font('Helvetica-Bold').fontSize(8.5).fillColor(textDark)
                .text(party?.legalName || party?.tradeName || party?.name || invoice.billToName || '', leftX + 8, billY, { width: col1W });
            doc.font('Helvetica').fontSize(7).fillColor(textMuted)
                .text(party?.billingAddress || party?.registeredAddress || party?.address || invoice.billToAddress || '', leftX + 8, billY + 12, { width: col1W, lineGap: 1 });
            const cityPin = [party?.city ? `City: ${party.city}` : '', party?.pincode ? `Pincode: ${party.pincode}` : ''].filter(Boolean).join(' | ');
            if (cityPin) {
                doc.font('Helvetica').fontSize(6.8).fillColor(textMuted).text(cityPin, leftX + 8, billY + 27);
            }
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark)
                .text(`GSTIN: ${party?.gstin || invoice.billToGstin || ''}`, col2X, billY);
            if (party?.pan) {
                doc.font('Helvetica-Bold').fontSize(7).fillColor(textDark)
                    .text(`PAN: ${party.pan}`, col2X, billY + 12);
            }
            const stateDisplay = cnState ? `${cnState}${cnCode ? ` (${cnCode})` : ''}` : '';
            doc.font('Helvetica').fontSize(7).fillColor(textMuted)
                .text(`State: ${stateDisplay}`, col2X, billY + 24);
            y += partyBoxH;
            // 5. CREDIT ADJUSTMENT TABLE (6 COLUMNS WITH NAVY HEADER + MULTI-PAGE + STRUCTURED FILLER ROWS)
            const tableHeaderH = 19;
            const colWidths = [28, 112, 206, 65, 40, 100]; // sum = 551
            const colAligns = ['center', 'left', 'left', 'right', 'center', 'right'];
            const headers = [
                'Sr. No.',
                'CONTAINER NO. & SIZE',
                'DESCRIPTION OF SERVICE ADJUSTMENT',
                'RATE',
                'QTY',
                'CREDIT VALUE',
            ];
            const drawCreditTableHeader = (startY) => {
                doc.rect(leftX, startY, contentWidth, tableHeaderH).fillAndStroke(fillHeader, borderDark);
                let hx = leftX;
                for (let i = 0; i < headers.length; i++) {
                    const w = colWidths[i];
                    if (i > 0)
                        doc.moveTo(hx, startY).lineTo(hx, startY + tableHeaderH).stroke(borderTable);
                    doc.font('Helvetica-Bold').fontSize(6.4).fillColor('#ffffff')
                        .text(headers[i], hx + (colAligns[i] === 'center' ? 0 : 4), startY + 6, {
                        width: colAligns[i] === 'center' ? w : w - 8,
                        align: colAligns[i],
                    });
                    hx += w;
                }
                return startY + tableHeaderH;
            };
            const closeCreditTableBorders = (startY, endY) => {
                doc.rect(leftX, startY, contentWidth, endY - startY).stroke(borderDark);
                let vx = leftX;
                for (let i = 0; i < colWidths.length - 1; i++) {
                    vx += colWidths[i];
                    doc.moveTo(vx, startY + tableHeaderH).lineTo(vx, endY).stroke(borderLight);
                }
            };
            let creditTableStartY = y;
            y = drawCreditTableHeader(y);
            const items = Array.isArray(invoice.items) ? invoice.items : [];
            const pageLimitY = 812;
            const bottomBoxH = 168;
            if (items.length === 0) {
                const emptyH = 22;
                doc.moveTo(leftX, y + emptyH).lineTo(rightX, y + emptyH).stroke(borderLight);
                doc.font('Helvetica-Oblique').fontSize(7.2).fillColor(textMuted)
                    .text('No credit adjustment items recorded.', leftX + colWidths[0] + 6, y + 7);
                y += emptyH;
            }
            else {
                items.forEach((item, idx) => {
                    const descStr = String(item.description || '');
                    doc.font('Helvetica-Bold').fontSize(7.0);
                    const descH = doc.heightOfString(descStr || ' ', { width: colWidths[2] - 8, lineGap: 1 });
                    const itemRowH = Math.max(20, descH + 8);
                    if (y + itemRowH > pageLimitY - 18) {
                        closeCreditTableBorders(creditTableStartY, y);
                        doc.addPage();
                        y = 24;
                        creditTableStartY = y;
                        y = drawCreditTableHeader(y);
                    }
                    if (idx % 2 === 1) {
                        drawTranslucentRect(doc, leftX, y, contentWidth, itemRowH, tintBlueGrey, 0.45);
                    }
                    doc.moveTo(leftX, y + itemRowH).lineTo(rightX, y + itemRowH).stroke(borderLight);
                    let rx = leftX;
                    for (let i = 0; i < colWidths.length; i++) {
                        const w = colWidths[i];
                        let val = '';
                        if (i === 0)
                            val = String(idx + 1);
                        else if (i === 1) {
                            const cNum = item.containerNumber || invoice.containers?.[idx]?.containerNumber || '';
                            const cSize = item.containerSize || invoice.containers?.[idx]?.size || '';
                            val = cNum ? (cSize ? `${cNum} (${cSize})` : cNum) : '';
                        }
                        else if (i === 2)
                            val = descStr;
                        else if (i === 3)
                            val = formatCurrency(item.rate, invoice.currency);
                        else if (i === 4)
                            val = String(item.quantity ?? 1);
                        else if (i === 5)
                            val = formatCurrency(item.amount ?? item.taxableValue ?? 0, invoice.currency);
                        doc.font(i === 2 || i === 5 ? 'Helvetica-Bold' : 'Helvetica').fontSize(7.0).fillColor(textDark)
                            .text(val, rx + (colAligns[i] === 'center' ? 0 : 4), y + 5, {
                            width: colAligns[i] === 'center' ? w : w - 8,
                            align: colAligns[i],
                            lineGap: 1,
                        });
                        rx += w;
                    }
                    y += itemRowH;
                });
            }
            // Reserve structured blank rows down to bottom-anchored Summary & Signatory box
            const targetSummaryTopY = pageLimitY - bottomBoxH;
            if (y <= targetSummaryTopY - 18) {
                while (y + 20 <= targetSummaryTopY) {
                    y += 20;
                    doc.moveTo(leftX, y).lineTo(rightX, y).stroke('#e2e8f0');
                }
                y = targetSummaryTopY;
            }
            closeCreditTableBorders(creditTableStartY, y);
            if (y + bottomBoxH > pageLimitY + 2) {
                doc.addPage();
                y = 24;
            }
            // 6. BOTTOM SUMMARY & SIGNATORY SECTION
            const bottomSplitX = leftX + 316;
            doc.rect(leftX, y, contentWidth, bottomBoxH).stroke(borderDark);
            doc.moveTo(bottomSplitX, y).lineTo(bottomSplitX, y + bottomBoxH).stroke(borderDark);
            const leftPadX = leftX + 8;
            const leftInnerW = 300;
            const reasonBoxH = 34;
            drawTranslucentRect(doc, leftPadX, y + 6, leftInnerW, reasonBoxH, tintBlueGrey, 0.7, borderDark);
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(fillHeader)
                .text('REASON FOR CREDIT / REMARK:', leftPadX + 5, y + 10);
            const creditReasonText = invoice.reasonForCredit || invoice.creditReason || String(invoice.notes || '').replace(/\[[A-Z0-9_]+:[^\]]*\]/gi, '').trim();
            doc.font('Helvetica-Bold').fontSize(7.6).fillColor(textDark)
                .text(creditReasonText, leftPadX + 5, y + 20, { width: leftInnerW - 10, height: 18, ellipsis: true });
            const wordsTopY = y + 46;
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(fillHeader)
                .text('Total credit amount in words:', leftPadX, wordsTopY);
            const grandVal = invoice.grandTotal ?? invoice.subtotal ?? invoice.taxableAmount ?? 0;
            let wordsText = (invoice.amountInWords || numberToWordsPdf(grandVal, invoice.currency || 'INR')).toUpperCase();
            if (!wordsText.endsWith('ONLY')) {
                wordsText = `${wordsText} ONLY`;
            }
            doc.font('Helvetica-Bold').fontSize(7.2).fillColor(textDark)
                .text(wordsText, leftPadX, wordsTopY + 9, { width: leftInnerW, lineGap: 1.1 });
            const cnRemY = y + 73;
            doc.moveTo(leftX, cnRemY).lineTo(bottomSplitX, cnRemY).stroke(borderLight);
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(fillHeader)
                .text('REMARKS:', leftPadX, cnRemY + 3);
            const cnRemarks = getCleanRemarksText(invoice);
            if (cnRemarks) {
                doc.font('Helvetica').fontSize(6.4).fillColor(textDark)
                    .text(cnRemarks, leftPadX, cnRemY + 12, { width: leftInnerW, height: 18, ellipsis: true });
            }
            const noteTopY = y + 105;
            doc.moveTo(leftX, noteTopY - 4).lineTo(bottomSplitX, noteTopY - 4).stroke(borderLight);
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(fillHeader)
                .text('NOTES & STATUTORY COMPLIANCE:', leftPadX, noteTopY);
            doc.font('Helvetica').fontSize(6.1).fillColor(textMuted)
                .text(`1. This Credit Note is issued in accordance with Section 34 of the CGST Act, 2017${invoice.originalInvoiceNumber ? ` against Original Tax Invoice ${invoice.originalInvoiceNumber}` : ''}.\n2. Input Tax Credit (ITC) reversed / credited shall be adjusted in GSTR-1 & GSTR-3B filings.\n3. All credit adjustments are subject to final accounts reconciliation.\n4. Scan the top-right QR code to open the document PDF copy.`, leftPadX, noteTopY + 10, { width: leftInnerW, lineGap: 1.5 });
            const rightPadX = bottomSplitX + 8;
            const rightInnerW = rightX - bottomSplitX - 16;
            const summaryBoxW = rightX - bottomSplitX;
            drawTranslucentRect(doc, bottomSplitX, y, summaryBoxW, 74, tintBlueGrey, 0.35);
            let ry = y + 7;
            const curr = invoice.currency === 'USD' ? '$' : 'Rs.';
            doc.font('Helvetica').fontSize(7.4).fillColor(textDark)
                .text('Subtotal Taxable Amount:', rightPadX, ry);
            doc.font('Helvetica-Bold').fontSize(7.4).fillColor(textDark)
                .text(`${curr} ${formatCurrency(invoice.taxableAmount ?? invoice.subtotal, invoice.currency)}`, rightPadX, ry, {
                width: rightInnerW,
                align: 'right',
            });
            ry += 14;
            if (invoice.isInterState) {
                doc.font('Helvetica').fontSize(7.4).fillColor(fillHeader)
                    .text(`Add: IGST (${invoice.igstRate || 18}%):`, rightPadX, ry);
                doc.font('Helvetica-Bold').fontSize(7.4).fillColor(fillHeader)
                    .text(`${curr} ${formatCurrency(invoice.igstAmount, invoice.currency)}`, rightPadX, ry, {
                    width: rightInnerW,
                    align: 'right',
                });
                ry += 15;
            }
            else {
                doc.font('Helvetica').fontSize(7.4).fillColor(fillHeader)
                    .text(`Add: CGST (${invoice.cgstRate || 9}%):`, rightPadX, ry);
                doc.font('Helvetica-Bold').fontSize(7.4).fillColor(fillHeader)
                    .text(`${curr} ${formatCurrency(invoice.cgstAmount, invoice.currency)}`, rightPadX, ry, {
                    width: rightInnerW,
                    align: 'right',
                });
                ry += 13;
                doc.font('Helvetica').fontSize(7.4).fillColor(fillHeader)
                    .text(`Add: SGST (${invoice.sgstRate || 9}%):`, rightPadX, ry);
                doc.font('Helvetica-Bold').fontSize(7.4).fillColor(fillHeader)
                    .text(`${curr} ${formatCurrency(invoice.sgstAmount, invoice.currency)}`, rightPadX, ry, {
                    width: rightInnerW,
                    align: 'right',
                });
                ry += 14;
            }
            if (invoice.roundOff && Math.abs(invoice.roundOff) > 0.001) {
                doc.font('Helvetica').fontSize(7.0).fillColor(textMuted).text('Round Off:', rightPadX, ry);
                doc.font('Helvetica').fontSize(7.0).fillColor(textMuted)
                    .text(`${curr} ${formatCurrency(invoice.roundOff, invoice.currency)}`, rightPadX, ry, { width: rightInnerW, align: 'right' });
                ry += 12;
            }
            const grandBandY = y + 60;
            const grandBandH = 22;
            doc.rect(bottomSplitX, grandBandY, summaryBoxW, grandBandH).fillAndStroke(fillHeader, borderDark);
            doc.font('Helvetica-Bold').fontSize(8.2).fillColor('#ffffff')
                .text('TOTAL CREDIT VALUE:', rightPadX, grandBandY + 6.5);
            doc.font('Helvetica-Bold').fontSize(9.2).fillColor('#ffffff')
                .text(`${curr} ${formatCurrency(invoice.grandTotal, invoice.currency)}`, rightPadX, grandBandY + 6, {
                width: rightInnerW,
                align: 'right',
            });
            const signY = grandBandY + grandBandH + 6;
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(fillHeader)
                .text(`For ${settings?.companyName || MSK_COMPANY_NAME}`, bottomSplitX, signY, {
                width: summaryBoxW,
                align: 'center',
            });
            const cnSigAsset = resolveImageAsset(settings?.signatureUrl);
            if (cnSigAsset) {
                try {
                    doc.image(cnSigAsset, bottomSplitX + (summaryBoxW - 80) / 2, signY + 12, {
                        fit: [80, 22],
                        align: 'center',
                    });
                }
                catch { }
            }
            doc.font('Helvetica-Bold').fontSize(7).fillColor(textDark)
                .text('Authorised Signatory', bottomSplitX, signY + 42, {
                width: summaryBoxW,
                align: 'center',
            });
            stampPageNumbers(doc, leftX, contentWidth);
            doc.end();
        });
    }
    /**
     * Generate A4 Empty Container Bill PDF buffer
     * Strictly fitted to ONE single A4 portrait page with QR verification code
     * Exactly matching the Empty Container Bill layout format
     */
    static async generateEmptyContainerPDF(invoice, settings) {
        const verifyUrl = getPublicBillUrl(invoice);
        let qrBuffer = null;
        try {
            qrBuffer = await QRCode.toBuffer(verifyUrl, {
                width: 450,
                margin: 2,
                color: { dark: '#000000', light: '#ffffff' },
                errorCorrectionLevel: 'M',
            });
        }
        catch (e) {
            console.error('Failed to generate QR code buffer for Empty Container Bill:', e);
        }
        return new Promise((resolve, reject) => {
            const doc = new PDFDocument({
                size: 'A4',
                margin: 18,
                bufferPages: true,
                compress: false,
                info: {
                    Title: `Empty Container Tax Invoice - ${invoice.invoiceNumber}`,
                    Author: settings?.companyName || MSK_COMPANY_NAME,
                },
            });
            const chunks = [];
            doc.on('data', (chunk) => chunks.push(chunk));
            doc.on('end', () => resolve(Buffer.concat(chunks)));
            doc.on('error', (err) => reject(err));
            doc.on('pageAdded', () => drawPageWatermark(doc));
            drawPageWatermark(doc);
            if (invoice.status === 'CANCELLED') {
                doc.on('pageAdded', () => drawCancelledWatermark(doc));
                drawCancelledWatermark(doc);
            }
            const leftX = 22;
            const contentWidth = 551;
            const rightX = leftX + contentWidth;
            const borderDark = '#0F294A';
            const borderLight = '#94a3b8';
            const headerNavy = '#0F294A';
            const tintBlueGrey = '#EEF3F8';
            const textDark = '#0f172a';
            const textMuted = '#475569';
            const mskRed = '#dc2626';
            const pageLimitY = 812;
            let y = 18;
            // 1 & 2. STANDARDIZED 3-COLUMN HEADER & TITLE BANNER
            y = drawStandard3ColumnBillHeader(doc, {
                leftX,
                contentWidth,
                y,
                settings,
                qrBuffer,
                documentTitle: 'EMPTY CONTAINER MOVEMENT & STORAGE INVOICE',
            });
            y += 3;
            // 2. META BAR (INVOICE NO, DATE, EIR, SUPPLY, TERMS)
            const metaBoxH = 28;
            drawTranslucentRect(doc, leftX, y, contentWidth, metaBoxH, tintBlueGrey, 0.45, borderDark);
            const invDateStr = invoice.invoiceDate
                ? new Date(invoice.invoiceDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
                : '';
            const ecState = invoice.billToState || invoice.party?.state || '';
            const ecCode = invoice.billToStateCode || invoice.party?.stateCode || '';
            const stateDisplay = ecState ? (ecCode ? `${ecState} (Code ${ecCode})` : ecState) : '';
            const eir = invoice.notes?.match(/EIR:\s*([^|\n\[]+)/)?.[1]?.trim() || '';
            const payTerms = invoice.paymentTerms || 'Net 15 Days';
            doc.font('Helvetica-Bold').fontSize(6.5).fillColor(textMuted).text('Invoice No: ', leftX + 6, y + 5, { continued: true })
                .font('Helvetica-Bold').fillColor(mskRed).text(invoice.invoiceNumber || '', { continued: false });
            doc.font('Helvetica-Bold').fontSize(6.5).fillColor(textMuted).text('Date of Issue: ', leftX + 190, y + 5, { continued: true })
                .font('Helvetica').fillColor(textDark).text(invDateStr, { continued: false });
            doc.font('Helvetica-Bold').fontSize(6.5).fillColor(textMuted).text('Place of Supply: ', leftX + 365, y + 5, { continued: true })
                .font('Helvetica').fillColor(textDark).text(stateDisplay, { continued: false });
            doc.font('Helvetica-Bold').fontSize(6.5).fillColor(textMuted).text('EIR / LoLo Receipt: ', leftX + 6, y + 16, { continued: true })
                .font('Helvetica').fillColor(textDark).text(eir, { continued: false });
            doc.font('Helvetica-Bold').fontSize(6.5).fillColor(textMuted).text('Payment Terms: ', leftX + 365, y + 16, { continued: true })
                .font('Helvetica').fillColor(textDark).text(payTerms, { continued: false });
            y += metaBoxH + 4;
            // 3. SUPPLIER / ISSUING DEPOT & BILL TO (TWO COLUMNS)
            const supBoxH = 58;
            doc.rect(leftX, y, contentWidth, supBoxH).stroke(borderDark);
            const colSplitX = leftX + 275;
            doc.moveTo(colSplitX, y).lineTo(colSplitX, y + supBoxH).stroke(borderDark);
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(headerNavy)
                .text('SUPPLIER / ISSUING DEPOT:', leftX + 6, y + 4);
            doc.font('Helvetica-Bold').fontSize(8).fillColor(textDark)
                .text(settings?.companyName || MSK_COMPANY_NAME, leftX + 6, y + 14, { width: 260 });
            doc.font('Helvetica').fontSize(6.5).fillColor(textDark)
                .text(settings?.address || MSK_REGISTERED_OFFICE_ADDRESS, leftX + 6, y + 24, { width: 260 });
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textMuted)
                .text(`GSTIN: ${settings?.gstin || MSK_GSTIN} | State: Maharashtra (27)`, leftX + 6, y + 45);
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(headerNavy)
                .text('BILL TO (RECIPIENT):', colSplitX + 6, y + 4);
            doc.font('Helvetica-Bold').fontSize(8).fillColor(textDark)
                .text(invoice.billToName || invoice.party?.legalName || '', colSplitX + 6, y + 14, { width: 260 });
            doc.font('Helvetica').fontSize(6.5).fillColor(textDark)
                .text(invoice.billToAddress || invoice.party?.billingAddress || invoice.party?.registeredAddress || '', colSplitX + 6, y + 24, { width: 260, height: 19, ellipsis: true });
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textDark)
                .text(`GSTIN: ${invoice.billToGstin || invoice.party?.gstin || ''}   ${ecCode ? `Code: ${ecCode}` : ''}`, colSplitX + 6, y + 45);
            y += supBoxH + 4;
            // 4. CFS & TRANSPORT REFERENCE (CUSTOMER-FACING SAFE FIELDS ONLY)
            const shipBoxH = 32;
            drawTranslucentRect(doc, leftX, y, contentWidth, shipBoxH, tintBlueGrey, 0.45, borderDark);
            doc.font('Helvetica-Bold').fontSize(7).fillColor(headerNavy)
                .text('CFS & TRANSPORT REFERENCE', leftX + 6, y + 4);
            const fromCfsVal = invoice.fromCfs || invoice.portOfLoading || '';
            const toCfsVal = invoice.toCfs || invoice.portOfDischarge || '';
            const transporterVal = invoice.notes?.match(/Transporter:\s*([^|\n\[]+)/)?.[1]?.trim() || invoice.sbNumbers || '';
            const vehicleVal = invoice.notes?.match(/Vehicle:\s*([^|\n\[]+)/)?.[1]?.trim() || invoice.consigneeName || '';
            doc.font('Helvetica-Bold').fontSize(6.5).fillColor(textMuted).text('From CFS: ', leftX + 6, y + 14, { continued: true })
                .font('Helvetica').fillColor(textDark).text(fromCfsVal, { continued: false });
            doc.font('Helvetica-Bold').fontSize(6.5).fillColor(textMuted).text('To CFS: ', leftX + 190, y + 14, { continued: true })
                .font('Helvetica').fillColor(textDark).text(toCfsVal, { continued: false });
            doc.font('Helvetica-Bold').fontSize(6.5).fillColor(textMuted).text('Currency: ', leftX + 380, y + 14, { continued: true })
                .font('Helvetica-Bold').fillColor(textDark).text(invoice.currency || 'INR', { continued: false });
            doc.font('Helvetica-Bold').fontSize(6.5).fillColor(textMuted).text('Transporter: ', leftX + 6, y + 22, { continued: true })
                .font('Helvetica').fillColor(textDark).text(transporterVal, { continued: false });
            doc.font('Helvetica-Bold').fontSize(6.5).fillColor(textMuted).text('Vehicle No.: ', leftX + 190, y + 22, { continued: true })
                .font('Helvetica').fillColor(textDark).text(vehicleVal, { continued: false });
            y += shipBoxH + 5;
            // 5. CONTAINER DETAILS (CLEAN 6-COLUMN CUSTOMER-FACING TABLE - NO INTERNAL TRACKING SECTION)
            const eqColW = [30, 115, 52, 64, 145, 145];
            const eqColX = [leftX];
            for (let i = 0; i < eqColW.length; i++)
                eqColX.push(eqColX[i] + eqColW[i]);
            const eqHeaderH = 15;
            const eqHeaders = ['SR. NO.', 'CONTAINER NO.', 'SIZE', 'TYPE', 'EMPTY IN CFS', 'EMPTY OUT SFS'];
            const drawEcEqHeader = (startY) => {
                doc.rect(leftX, startY, contentWidth, eqHeaderH).fillAndStroke(headerNavy, borderDark);
                doc.font('Helvetica-Bold').fontSize(5.8).fillColor('#ffffff');
                eqHeaders.forEach((h, i) => {
                    if (i > 0)
                        doc.moveTo(eqColX[i], startY).lineTo(eqColX[i], startY + eqHeaderH).stroke('#1E3A5F');
                    const align = i === 1 || i === 4 || i === 5 ? 'left' : 'center';
                    const padX = i === 1 || i === 4 || i === 5 ? eqColX[i] + 4 : eqColX[i];
                    const padW = i === 1 || i === 4 || i === 5 ? eqColW[i] - 6 : eqColW[i];
                    doc.text(h, padX, startY + 4.5, { width: padW, align });
                });
                return startY + eqHeaderH;
            };
            const closeEcEqBorders = (startY, endY) => {
                doc.rect(leftX, startY, contentWidth, endY - startY).stroke(borderDark);
                for (let i = 1; i < eqColW.length; i++) {
                    doc.moveTo(eqColX[i], startY + eqHeaderH).lineTo(eqColX[i], endY).stroke(borderLight);
                }
            };
            let eqTableTop = y;
            y = drawEcEqHeader(y);
            const containers = Array.isArray(invoice.containers) ? invoice.containers : [];
            const eqRowH = 16;
            if (containers.length === 0) {
                doc.moveTo(leftX, y + eqRowH).lineTo(rightX, y + eqRowH).stroke(borderLight);
                doc.font('Helvetica-Oblique').fontSize(6.5).fillColor(textMuted)
                    .text('No container equipment entries recorded.', leftX, y + 4.5, { width: contentWidth, align: 'center' });
                y += eqRowH;
            }
            else {
                containers.forEach((c, idx) => {
                    if (y + eqRowH > pageLimitY - 20) {
                        closeEcEqBorders(eqTableTop, y);
                        doc.addPage();
                        y = 24;
                        eqTableTop = y;
                        y = drawEcEqHeader(y);
                    }
                    if (idx % 2 === 1) {
                        drawTranslucentRect(doc, leftX, y, contentWidth, eqRowH, tintBlueGrey, 0.45);
                    }
                    doc.moveTo(leftX, y + eqRowH).lineTo(rightX, y + eqRowH).stroke(borderLight);
                    const emptyInVal = c.emptyInCfs || c.fromCfs || fromCfsVal;
                    const emptyOutVal = c.emptyOutSfs || c.emptyOutCfs || c.toCfs || toCfsVal;
                    doc.font('Helvetica').fontSize(6.5).fillColor(textDark).text(String(idx + 1), eqColX[0], y + 4.5, { width: eqColW[0], align: 'center' });
                    doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textDark).text(c.containerNumber || '', eqColX[1] + 4, y + 4.5, { width: eqColW[1] - 6, align: 'left', ellipsis: true });
                    doc.font('Helvetica').fontSize(6.5).fillColor(textDark).text(c.size || '', eqColX[2], y + 4.5, { width: eqColW[2], align: 'center' });
                    doc.text(c.type || '', eqColX[3], y + 4.5, { width: eqColW[3], align: 'center' });
                    doc.text(emptyInVal, eqColX[4] + 4, y + 4.5, { width: eqColW[4] - 6, align: 'left', ellipsis: true });
                    doc.text(emptyOutVal, eqColX[5] + 4, y + 4.5, { width: eqColW[5] - 6, align: 'left', ellipsis: true });
                    y += eqRowH;
                });
            }
            closeEcEqBorders(eqTableTop, y);
            y += 5;
            // 6. ITEMISED TARIFF & FINANCIAL CHARGES (WRAPPING + MULTI-PAGE + STRUCTURED FILLER ROWS)
            const chColW = [30, 254, 56, 68, 38, 105];
            const chColX = [leftX];
            for (let i = 0; i < chColW.length; i++)
                chColX.push(chColX[i] + chColW[i]);
            const chargeHeaderH = 15;
            const chHeaders = ['SR. NO.', 'DESCRIPTION OF SERVICE CHARGES', 'SAC CODE', 'RATE', 'QTY', 'TAXABLE VALUE'];
            const drawEcChHeader = (startY) => {
                doc.rect(leftX, startY, contentWidth, chargeHeaderH).fillAndStroke(headerNavy, borderDark);
                doc.font('Helvetica-Bold').fontSize(5.6).fillColor('#ffffff');
                chHeaders.forEach((h, i) => {
                    if (i > 0)
                        doc.moveTo(chColX[i], startY).lineTo(chColX[i], startY + chargeHeaderH).stroke('#1E3A5F');
                    const align = i === 1 ? 'left' : (i >= 3 ? 'right' : 'center');
                    const padX = i === 1 ? chColX[i] + 4 : chColX[i];
                    const padW = i === 1 ? chColW[i] - 8 : (i >= 3 ? chColW[i] - 5 : chColW[i]);
                    doc.text(h, padX, startY + 4.5, { width: padW, align });
                });
                return startY + chargeHeaderH;
            };
            const closeEcChBorders = (startY, endY) => {
                doc.rect(leftX, startY, contentWidth, endY - startY).stroke(borderDark);
                for (let i = 1; i < chColW.length; i++) {
                    doc.moveTo(chColX[i], startY + chargeHeaderH).lineTo(chColX[i], endY).stroke(borderLight);
                }
            };
            if (y + chargeHeaderH + 20 > pageLimitY - 18) {
                doc.addPage();
                y = 24;
            }
            let chargesTableTop = y;
            y = drawEcChHeader(y);
            const items = Array.isArray(invoice.items) ? invoice.items : [];
            const fmtCurrency = (n) => (n || 0).toLocaleString(invoice.currency === 'USD' ? 'en-US' : 'en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            let sumTaxable = 0;
            if (items.length === 0) {
                const emptyH = 18;
                doc.moveTo(leftX, y + emptyH).lineTo(rightX, y + emptyH).stroke(borderLight);
                doc.font('Helvetica-Oblique').fontSize(6.8).fillColor(textMuted).text('No service charges entered.', chColX[1] + 4, y + 5);
                y += emptyH;
            }
            else {
                items.forEach((item, idx) => {
                    const desc = String(item.description || '');
                    doc.font('Helvetica').fontSize(6.6);
                    const descH = doc.heightOfString(desc || ' ', { width: chColW[1] - 8, lineGap: 1 });
                    const chRowH = Math.max(16, descH + 7);
                    if (y + chRowH > pageLimitY - 18) {
                        closeEcChBorders(chargesTableTop, y);
                        doc.addPage();
                        y = 24;
                        chargesTableTop = y;
                        y = drawEcChHeader(y);
                    }
                    if (idx % 2 === 1) {
                        drawTranslucentRect(doc, leftX, y, contentWidth, chRowH, tintBlueGrey, 0.45);
                    }
                    doc.moveTo(leftX, y + chRowH).lineTo(rightX, y + chRowH).stroke(borderLight);
                    const lineTaxable = Number(item.taxableValue ?? item.amount ?? ((Number(item.rate) || 0) * (Number(item.quantity) || 1))) || 0;
                    sumTaxable += lineTaxable;
                    doc.font('Helvetica').fontSize(6.6).fillColor(textDark);
                    doc.text(String(item.srNo || idx + 1), chColX[0], y + 4.5, { width: chColW[0], align: 'center' });
                    doc.font('Helvetica-Bold').text(desc, chColX[1] + 4, y + 4.5, { width: chColW[1] - 8, align: 'left', lineGap: 1 });
                    doc.font('Helvetica').text(item.hsnSacCode || '', chColX[2], y + 4.5, { width: chColW[2], align: 'center' });
                    doc.text(fmtCurrency(item.rate), chColX[3], y + 4.5, { width: chColW[3] - 5, align: 'right' });
                    doc.text(String(item.quantity ?? 1), chColX[4], y + 4.5, { width: chColW[4], align: 'center' });
                    doc.font('Helvetica-Bold').text(fmtCurrency(lineTaxable), chColX[5], y + 4.5, { width: chColW[5] - 5, align: 'right' });
                    y += chRowH;
                });
            }
            // Compute exact footer height to reserve structured empty rows & anchor bottom cleanly
            const subtotalTaxable = invoice.taxableAmount ?? sumTaxable;
            const isInterState = Boolean(invoice.isInterState || (invoice.igstAmount && invoice.igstAmount > 0));
            const cgstRate = invoice.cgstRate ?? 9;
            const sgstRate = invoice.sgstRate ?? 9;
            const igstRate = invoice.igstRate ?? 18;
            const cgstAmt = invoice.cgstAmount !== undefined ? invoice.cgstAmount : (isInterState ? 0 : Math.round(subtotalTaxable * (cgstRate / 100) * 100) / 100);
            const sgstAmt = invoice.sgstAmount !== undefined ? invoice.sgstAmount : (isInterState ? 0 : Math.round(subtotalTaxable * (sgstRate / 100) * 100) / 100);
            const igstAmt = invoice.igstAmount !== undefined ? invoice.igstAmount : (isInterState ? Math.round(subtotalTaxable * (igstRate / 100) * 100) / 100 : 0);
            const grandTotal = invoice.grandTotal ?? (subtotalTaxable + cgstAmt + sgstAmt + igstAmt);
            const termsW = 310;
            const ecTermsList = resolveStandardInvoiceTermsLines(invoice.terms);
            const measuredEcTermsH = measureTermsBlockHeight(doc, ecTermsList, termsW - 12, 5.6, 0.8, 1.8, 15, 6);
            const ecRemarksText = getCleanRemarksText(invoice);
            doc.font('Helvetica').fontSize(7.0);
            const ecRemTextH = ecRemarksText ? doc.heightOfString(ecRemarksText, { width: contentWidth - 12, lineGap: 1.1 }) : 9;
            const ecRemBoxH = Math.max(22, Math.ceil(15 + ecRemTextH + 5));
            const totalRowsH = (isInterState ? 2 : 3) * 13 + 16; // Subtotal + GST rows + Grand Total
            const wordsH = 15;
            const bottomColsH = Math.max(64, measuredEcTermsH);
            const signFooterH = 50;
            const combinedEcFooterH = totalRowsH + 5 + wordsH + 3 + ecRemBoxH + 4 + bottomColsH + 4 + signFooterH;
            const targetEcFooterTop = pageLimitY - combinedEcFooterH;
            if (y <= targetEcFooterTop - 16) {
                while (y + 18 <= targetEcFooterTop) {
                    y += 18;
                    doc.moveTo(leftX, y).lineTo(rightX, y).stroke('#e2e8f0');
                }
                y = targetEcFooterTop;
            }
            closeEcChBorders(chargesTableTop, y);
            if (y + combinedEcFooterH > pageLimitY + 2) {
                doc.addPage();
                y = 24;
            }
            // 7. TOTALS SUMMARY BOX (FLUSH FULL-WIDTH ROW: LEFT GST NOTE + RIGHT TAX TOTALS)
            const totalsW = 215;
            const totalsX = rightX - totalsW;
            const totalRowH = 13;
            const grandTotalH = 16;
            const totalsSectionTopY = y;
            const ecTotalsSectionH = ((isInterState ? 2 : 3) * totalRowH) + grandTotalH;
            // Left matching cell aligned to right Totals block (keeps grid completely flush)
            doc.rect(leftX, totalsSectionTopY, contentWidth - totalsW, ecTotalsSectionH).stroke(borderDark);
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(headerNavy)
                .text('TAX & STATUTORY SUMMARY:', leftX + 6, totalsSectionTopY + 5, { width: contentWidth - totalsW - 12 });
            doc.font('Helvetica').fontSize(6.2).fillColor(textMuted)
                .text(`Tax Regime: ${isInterState ? 'IGST (Inter-State Supply)' : 'CGST + SGST (Intra-State Supply)'}`, leftX + 6, totalsSectionTopY + 16, { width: contentWidth - totalsW - 12 })
                .text(`Place of Supply: ${stateDisplay || 'As per Bill-To'} | Empty Container Customer Copy`, leftX + 6, totalsSectionTopY + 26, { width: contentWidth - totalsW - 12 });
            drawTranslucentRect(doc, totalsX, y, totalsW, totalRowH, tintBlueGrey, 0.45, borderLight);
            doc.font('Helvetica-Bold').fontSize(6.6).fillColor(textDark).text('Subtotal Taxable Amount', totalsX + 6, y + 3.5, { width: 112 });
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textDark).text(fmtCurrency(subtotalTaxable), totalsX + 120, y + 3.5, { width: totalsW - 126, align: 'right' });
            y += totalRowH;
            if (isInterState) {
                doc.rect(totalsX, y, totalsW, totalRowH).stroke(borderLight);
                doc.font('Helvetica').fontSize(6.6).fillColor(textDark).text(`IGST @ ${igstRate}%`, totalsX + 6, y + 3.5, { width: 112 });
                doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textDark).text(fmtCurrency(igstAmt), totalsX + 120, y + 3.5, { width: totalsW - 126, align: 'right' });
                y += totalRowH;
            }
            else {
                doc.rect(totalsX, y, totalsW, totalRowH).stroke(borderLight);
                doc.font('Helvetica').fontSize(6.6).fillColor(textDark).text(`CGST @ ${cgstRate}%`, totalsX + 6, y + 3.5, { width: 112 });
                doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textDark).text(fmtCurrency(cgstAmt), totalsX + 120, y + 3.5, { width: totalsW - 126, align: 'right' });
                y += totalRowH;
                doc.rect(totalsX, y, totalsW, totalRowH).stroke(borderLight);
                doc.font('Helvetica').fontSize(6.6).fillColor(textDark).text(`SGST @ ${sgstRate}%`, totalsX + 6, y + 3.5, { width: 112 });
                doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textDark).text(fmtCurrency(sgstAmt), totalsX + 120, y + 3.5, { width: totalsW - 126, align: 'right' });
                y += totalRowH;
            }
            const currSym = invoice.currency === 'USD' ? '$' : 'Rs.';
            doc.rect(totalsX, y, totalsW, grandTotalH).fillAndStroke(headerNavy, borderDark);
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#ffffff').text(`Total Invoice Value (${invoice.currency || 'INR'})`, totalsX + 6, y + 4.5, { width: 115 });
            doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#ffffff').text(`${currSym} ${fmtCurrency(grandTotal)}`, totalsX + 120, y + 4, { width: totalsW - 126, align: 'right' });
            y += grandTotalH + 5;
            // 8. AMOUNT IN WORDS
            drawTranslucentRect(doc, leftX, y, contentWidth, wordsH, tintBlueGrey, 0.45, borderDark);
            let wordsText = invoice.amountInWords || numberToWordsPdf(grandTotal, invoice.currency || 'INR');
            if (!wordsText.toLowerCase().startsWith('inr') && !wordsText.toLowerCase().startsWith('rs') && !wordsText.toLowerCase().startsWith('us')) {
                wordsText = `INR ${wordsText}`;
            }
            if (!wordsText.toLowerCase().endsWith('only')) {
                wordsText = `${wordsText} Only`;
            }
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textDark)
                .text(`Amount in words: ${wordsText.toUpperCase()}`, leftX + 6, y + 4, { width: contentWidth - 12 });
            y += wordsH + 3;
            y = drawRemarksBlockPdf(doc, leftX, y, contentWidth, getCleanRemarksText(invoice), borderDark, headerNavy, textDark, 22) + 4;
            // 9. TERMS & CONDITIONS AND BANK REMITTANCE
            const bankW = contentWidth - termsW;
            const bankX = leftX + termsW;
            doc.rect(leftX, y, termsW, bottomColsH).stroke(borderDark);
            doc.font('Helvetica-Bold').fontSize(7.0).fillColor(headerNavy).text('TERMS & CONDITIONS', leftX + 6, y + 4.5);
            let termY = y + 15;
            doc.font('Helvetica').fontSize(5.6).fillColor(textDark);
            ecTermsList.forEach((t) => {
                doc.text(t, leftX + 6, termY, { width: termsW - 12, lineGap: 0.8 });
                termY += doc.heightOfString(t, { width: termsW - 12, lineGap: 0.8 }) + 1.8;
            });
            drawTranslucentRect(doc, bankX, y, bankW, bottomColsH, tintBlueGrey, 0.5, borderDark);
            doc.font('Helvetica-Bold').fontSize(7.0).fillColor(headerNavy).text('Bank Remittance Details:', bankX + 6, y + 4.5);
            doc.font('Helvetica').fontSize(6.2).fillColor(textDark);
            doc.text(`Bank Name: ${settings?.bankName || 'ICICI Bank'}`, bankX + 6, y + 16);
            doc.text(`A/C Name: ${settings?.bankAccountName || 'MSK LOGISTIC SOLUTION'}`, bankX + 6, y + 25);
            doc.font('Helvetica-Bold').text(`A/C Number: ${settings?.bankAccountNo || '574005000006'}`, bankX + 6, y + 34);
            doc.font('Helvetica').text(`IFSC: ${settings?.bankIfsc || 'ICIC0005740'} | Branch: ${settings?.bankBranch || 'Dronagiri Node'}`, bankX + 6, y + 43);
            y += bottomColsH + 4;
            // 10. SIGNATURE & DOCUMENT REFERENCE FOOTER
            doc.rect(leftX, y, contentWidth, signFooterH).stroke(borderDark);
            const tokenRef = invoice.verificationToken ? invoice.verificationToken.slice(0, 16).toUpperCase() : (invoice.invoiceNumber || '');
            doc.font('Helvetica').fontSize(6.5).fillColor(textMuted)
                .text(`Document Ref: ${tokenRef} | Scan top-right QR code to open PDF copy`, leftX + 8, y + 15, { width: 320 });
            const sigX = rightX - 190;
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(headerNavy)
                .text(`For ${settings?.companyName || MSK_COMPANY_NAME}`, sigX, y + 5, { width: 180, align: 'center' });
            const ecSigAsset = resolveImageAsset(settings?.signatureUrl);
            if (ecSigAsset) {
                try {
                    doc.image(ecSigAsset, sigX + 50, y + 16, { fit: [80, 18], align: 'center' });
                }
                catch { }
            }
            doc.font('Helvetica-Bold').fontSize(6.5).fillColor(textDark)
                .text('Authorised Signatory', sigX, y + 38, { width: 180, align: 'center' });
            stampPageNumbers(doc, leftX, contentWidth);
            doc.end();
        });
    }
    /**
     * Generate A4 H & T Bill (Handling & Transportation Tax Invoice) PDF buffer
     * Strictly fitted to ONE single A4 portrait page with QR verification code
     * Exactly matching the uploaded Reference Images 1 & 2 layout format
     */
    static async generateHtBillPDF(invoice, settings) {
        const verifyUrl = getPublicBillUrl(invoice);
        let qrBuffer = null;
        try {
            qrBuffer = await QRCode.toBuffer(verifyUrl, {
                width: 450,
                margin: 2,
                color: {
                    dark: '#000000',
                    light: '#ffffff',
                },
                errorCorrectionLevel: 'M',
            });
        }
        catch (e) {
            console.error('Failed to generate QR code buffer for H&T Bill:', e);
        }
        const isProforma = isProformoInvoice(invoice);
        const docTitle = `${isProforma ? 'Proforma Invoice' : 'Export Tax Invoice'} - ${invoice.invoiceNumber}`;
        return new Promise((resolve, reject) => {
            const doc = new PDFDocument({
                size: 'A4',
                margin: 18,
                bufferPages: true,
                compress: false,
                info: {
                    Title: docTitle,
                    Author: settings?.companyName || MSK_COMPANY_NAME,
                },
            });
            const chunks = [];
            doc.on('data', (chunk) => chunks.push(chunk));
            doc.on('end', () => resolve(Buffer.concat(chunks)));
            doc.on('error', (err) => reject(err));
            // Draw subtle MSK watermark behind content on initial page and any subsequent pages
            doc.on('pageAdded', () => drawPageWatermark(doc));
            drawPageWatermark(doc);
            if (invoice.status === 'CANCELLED') {
                doc.on('pageAdded', () => drawCancelledWatermark(doc));
                drawCancelledWatermark(doc);
            }
            renderExportTaxInvoiceLayout(doc, invoice, settings, verifyUrl, qrBuffer);
            stampPageNumbers(doc, 22, 551);
            doc.end();
        });
    }
    static async generateForwardingBillPDF(invoice, settings) {
        const verifyUrl = getPublicBillUrl(invoice);
        let qrBuffer = null;
        try {
            qrBuffer = await QRCode.toBuffer(verifyUrl, {
                width: 450,
                margin: 2,
                color: { dark: '#000000', light: '#ffffff' },
                errorCorrectionLevel: 'M',
            });
        }
        catch (e) {
            console.error('Failed to generate QR buffer for Forwarding Bill:', e);
        }
        return new Promise((resolve, reject) => {
            const doc = new PDFDocument({
                size: 'A4',
                margin: 18,
                bufferPages: true,
                compress: false,
                info: {
                    Title: `Forwarding Tax Invoice - ${invoice.invoiceNumber}`,
                    Author: settings?.companyName || MSK_COMPANY_NAME,
                },
            });
            const chunks = [];
            doc.on('data', (chunk) => chunks.push(chunk));
            doc.on('end', () => resolve(Buffer.concat(chunks)));
            doc.on('error', (err) => reject(err));
            doc.on('pageAdded', () => drawPageWatermark(doc));
            drawPageWatermark(doc);
            if (invoice.status === 'CANCELLED') {
                doc.on('pageAdded', () => drawCancelledWatermark(doc));
                drawCancelledWatermark(doc);
            }
            const leftX = 22;
            const contentWidth = 551;
            const rightX = leftX + contentWidth;
            const borderDark = '#0F294A';
            const borderTable = '#1E3A5F';
            const borderLight = '#94a3b8';
            const headerNavy = '#0F294A';
            const tintBlueGrey = '#EEF3F8';
            const textDark = '#0f172a';
            const textMuted = '#475569';
            const pageLimitY = 812;
            let y = 20;
            // Parse metadata from notes (tolerant of appended ERP system tags like [TEMPLATE:...])
            let meta = {};
            if (invoice.notes) {
                const rawNotes = String(invoice.notes).trim();
                try {
                    meta = JSON.parse(rawNotes);
                }
                catch {
                    const jsonMatch = rawNotes.match(/^(\{[\s\S]*?\})(?:\r?\n\[|$)/);
                    if (jsonMatch?.[1]) {
                        try {
                            meta = JSON.parse(jsonMatch[1]);
                        }
                        catch {
                            meta = {};
                        }
                    }
                }
            }
            const containerNo = meta.containerNo || invoice.containers?.[0]?.containerNumber || '';
            const containerSize = meta.containerSize || invoice.containers?.[0]?.size || '';
            const jobBookingNo = meta.jobBookingNo || invoice.sbNumbers || invoice.job?.jobNumber || '';
            const blAwbNo = meta.blAwbNo || invoice.mblHbl || '';
            const shippingLine = meta.shippingLine || '';
            const vesselVoyage = meta.vesselVoyage || invoice.vesselVoyage || '';
            const cfsPort = meta.cfsPort || invoice.portOfLoading || '';
            const vehicleNo = meta.vehicleNo || '';
            const fState = invoice.billToState || invoice.party?.state || '';
            const fCode = invoice.billToStateCode || invoice.party?.stateCode || '';
            const placeOfSupply = meta.placeOfSupply || (fState ? (fCode ? `${fState} (${fCode})` : fState) : '');
            const supplyType = meta.supplyType || (invoice.isInterState ? 'Inter-state' : 'Intra-state');
            const reverseCharge = meta.reverseCharge || 'No';
            const isInterState = invoice.isInterState ?? false;
            const taxableAmount = invoice.taxableAmount ?? 0;
            const cgstAmount = invoice.cgstAmount ?? 0;
            const sgstAmount = invoice.sgstAmount ?? 0;
            const igstAmount = invoice.igstAmount ?? 0;
            const grandTotal = invoice.grandTotal ?? 0;
            const companyName = settings?.companyName || MSK_COMPANY_NAME;
            const bankName = settings?.bankName || 'ICICI Bank';
            const bankAccountNo = settings?.bankAccountNo || '574005000006';
            const bankIfsc = settings?.bankIfsc || 'ICIC0005740';
            const bankBranch = settings?.bankBranch || 'Dronagiri Node (Nhava Sheva)';
            // 1 & 2. STANDARDIZED 3-COLUMN HEADER & TITLE BANNER
            y = drawStandard3ColumnBillHeader(doc, {
                leftX,
                contentWidth,
                y,
                settings,
                qrBuffer,
                documentTitle: 'FREIGHT FORWARDING TAX INVOICE',
            });
            y += 2;
            // 3. INVOICE METADATA GRID
            const metaRowH = 15;
            drawTranslucentRect(doc, leftX, y, contentWidth, metaRowH, tintBlueGrey, 0.55, borderDark);
            doc.font('Helvetica-Bold').fontSize(7).fillColor(headerNavy).text('Invoice No.', leftX + 6, y + 4);
            doc.font('Helvetica-Bold').fontSize(7).fillColor(textDark).text(invoice.invoiceNumber || '', leftX + 65, y + 4, { width: 120 });
            doc.font('Helvetica-Bold').fontSize(7).fillColor(headerNavy).text('Invoice Date', leftX + 195, y + 4);
            doc.font('Helvetica').fontSize(7).fillColor(textDark).text(formatDate(invoice.invoiceDate), leftX + 255, y + 4, { width: 95 });
            doc.font('Helvetica-Bold').fontSize(7).fillColor(headerNavy).text('Due Date', leftX + 370, y + 4);
            doc.font('Helvetica').fontSize(7).fillColor(textDark).text(formatDate(invoice.dueDate), leftX + 425, y + 4, { width: 95 });
            y += metaRowH;
            doc.rect(leftX, y, contentWidth, metaRowH).stroke(borderDark);
            doc.font('Helvetica-Bold').fontSize(7).fillColor(headerNavy).text('Place of Supply', leftX + 6, y + 4);
            doc.font('Helvetica').fontSize(7).fillColor(textDark).text(placeOfSupply, leftX + 75, y + 4, { width: 110 });
            doc.font('Helvetica-Bold').fontSize(7).fillColor(headerNavy).text('Supply Type', leftX + 195, y + 4);
            doc.font('Helvetica').fontSize(7).fillColor(textDark).text(supplyType, leftX + 255, y + 4, { width: 95 });
            doc.font('Helvetica-Bold').fontSize(7).fillColor(headerNavy).text('Reverse Charge', leftX + 370, y + 4);
            doc.font('Helvetica').fontSize(7).fillColor(textDark).text(reverseCharge, leftX + 445, y + 4, { width: 65 });
            y += metaRowH;
            // 4. TWO-COLUMN BOX: BILL TO & CONTAINER / SHIPMENT DETAILS
            const halfW = contentWidth / 2;
            const midX = leftX + halfW;
            const colHeaderH = 15;
            const boxContentH = 88;
            drawTranslucentRect(doc, leftX, y, halfW, colHeaderH, tintBlueGrey, 0.7, borderDark);
            drawTranslucentRect(doc, midX, y, halfW, colHeaderH, tintBlueGrey, 0.7, borderDark);
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(headerNavy).text('BILL TO', leftX + 8, y + 4, { width: halfW - 16 });
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(headerNavy).text('CONTAINER / SHIPMENT DETAILS', midX + 8, y + 4, { width: halfW - 16 });
            y += colHeaderH;
            doc.rect(leftX, y, halfW, boxContentH).stroke(borderDark);
            doc.font('Helvetica-Bold').fontSize(7).fillColor(textMuted).text('Customer Name:', leftX + 6, y + 6);
            doc.font('Helvetica-Bold').fontSize(7.2).fillColor(textDark).text(invoice.billToName || invoice.party?.legalName || '', leftX + 82, y + 6, { width: halfW - 90 });
            doc.font('Helvetica-Bold').fontSize(7).fillColor(textMuted).text('Billing Address:', leftX + 6, y + 20);
            doc.font('Helvetica').fontSize(6.6).fillColor(textDark).text(invoice.billToAddress || invoice.party?.billingAddress || invoice.party?.registeredAddress || '', leftX + 82, y + 20, { width: halfW - 90, height: 28, ellipsis: true });
            doc.font('Helvetica-Bold').fontSize(7).fillColor(textMuted).text('Customer GSTIN:', leftX + 6, y + 54);
            doc.font('Helvetica-Bold').fontSize(7).fillColor(textDark).text(invoice.billToGstin || invoice.party?.gstin || '', leftX + 82, y + 54, { width: halfW - 90 });
            doc.font('Helvetica-Bold').fontSize(7).fillColor(textMuted).text('State / State Code:', leftX + 6, y + 70);
            doc.font('Helvetica').fontSize(7).fillColor(textDark).text(fState ? `${fState}${fCode ? ` / ${fCode}` : ''}` : (fCode || ''), leftX + 82, y + 70, { width: halfW - 90 });
            doc.rect(midX, y, halfW, boxContentH).stroke(borderDark);
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textMuted).text('Container No.:', midX + 6, y + 5);
            doc.font('Helvetica-Bold').fontSize(7).fillColor(textDark).text(containerNo, midX + 85, y + 5, { width: halfW - 92 });
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textMuted).text('Size:', midX + 6, y + 15);
            doc.font('Helvetica').fontSize(6.8).fillColor(textDark).text(containerSize, midX + 85, y + 15, { width: halfW - 92 });
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textMuted).text('Job / Booking No.:', midX + 6, y + 25);
            doc.font('Helvetica').fontSize(6.8).fillColor(textDark).text(jobBookingNo, midX + 85, y + 25, { width: halfW - 92 });
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textMuted).text('BL / AWB No.:', midX + 6, y + 35);
            doc.font('Helvetica').fontSize(6.8).fillColor(textDark).text(blAwbNo, midX + 85, y + 35, { width: halfW - 92 });
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textMuted).text('Shipping Line:', midX + 6, y + 45);
            doc.font('Helvetica').fontSize(6.8).fillColor(textDark).text(shippingLine, midX + 85, y + 45, { width: halfW - 92 });
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textMuted).text('Vessel / Voyage:', midX + 6, y + 55);
            doc.font('Helvetica').fontSize(6.8).fillColor(textDark).text(vesselVoyage, midX + 85, y + 55, { width: halfW - 92 });
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textMuted).text('CFS / Port:', midX + 6, y + 65);
            doc.font('Helvetica').fontSize(6.8).fillColor(textDark).text(cfsPort, midX + 85, y + 65, { width: halfW - 92 });
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textMuted).text('Vehicle No.:', midX + 6, y + 75);
            doc.font('Helvetica').fontSize(6.8).fillColor(textDark).text(vehicleNo, midX + 85, y + 75, { width: halfW - 92 });
            y += boxContentH;
            // 5. SERVICE / CHARGES DETAILS TITLE + 6. 8-COLUMN CHARGES TABLE (NAVY HEADER + MULTI-PAGE)
            const secH = 15;
            drawTranslucentRect(doc, leftX, y, contentWidth, secH, tintBlueGrey, 0.75, borderDark);
            doc.font('Helvetica-Bold').fontSize(7.4).fillColor(headerNavy)
                .text('SERVICE / CHARGES DETAILS', leftX + 8, y + 4, { width: contentWidth - 16 });
            y += secH;
            const colW = [28, 199, 44, 30, 54, 66, 46, 84];
            const tableHeaderH = 16;
            const drawFwdTableHeader = (startY) => {
                doc.rect(leftX, startY, contentWidth, tableHeaderH).fillAndStroke(headerNavy, borderDark);
                let curX = leftX;
                const fwdHeaders = ['Sr. No.', 'Description of Service', 'SAC Code', 'Qty', 'Rate', 'Taxable', 'GST Rate', 'GST Amount'];
                doc.font('Helvetica-Bold').fontSize(6.5).fillColor('#ffffff');
                for (let i = 0; i < fwdHeaders.length; i++) {
                    if (i > 0)
                        doc.moveTo(curX, startY).lineTo(curX, startY + tableHeaderH).stroke(borderTable);
                    const align = i === 1 ? 'left' : (i === 0 || i === 2 || i === 6 ? 'center' : 'right');
                    const padX = i === 1 ? curX + 4 : curX;
                    const padW = i === 1 ? colW[i] - 6 : (align === 'right' ? colW[i] - 4 : colW[i]);
                    doc.text(fwdHeaders[i], padX, startY + 4.5, { width: padW, align });
                    curX += colW[i];
                }
                return startY + tableHeaderH;
            };
            const closeFwdTableBorders = (startY, endY) => {
                doc.rect(leftX, startY, contentWidth, endY - startY).stroke(borderDark);
                let vx = leftX;
                for (let i = 0; i < colW.length - 1; i++) {
                    vx += colW[i];
                    doc.moveTo(vx, startY + tableHeaderH).lineTo(vx, endY).stroke(borderLight);
                }
            };
            let fwdTableTopY = y;
            y = drawFwdTableHeader(y);
            const items = Array.isArray(invoice.items) ? invoice.items : [];
            if (items.length === 0) {
                const emptyH = 18;
                doc.moveTo(leftX, y + emptyH).lineTo(rightX, y + emptyH).stroke(borderLight);
                doc.font('Helvetica-Oblique').fontSize(6.8).fillColor(textMuted).text('No service charges entered.', leftX + colW[0] + 6, y + 5);
                y += emptyH;
            }
            else {
                items.forEach((item, idx) => {
                    const descStr = String(item.description || '');
                    doc.font('Helvetica-Bold').fontSize(6.6);
                    const descH = doc.heightOfString(descStr || ' ', { width: colW[1] - 8, lineGap: 1 });
                    const rowHeight = Math.max(15, descH + 6);
                    if (y + rowHeight > pageLimitY - 18) {
                        closeFwdTableBorders(fwdTableTopY, y);
                        doc.addPage();
                        y = 24;
                        fwdTableTopY = y;
                        y = drawFwdTableHeader(y);
                    }
                    if (idx % 2 === 1) {
                        drawTranslucentRect(doc, leftX, y, contentWidth, rowHeight, tintBlueGrey, 0.45);
                    }
                    doc.moveTo(leftX, y + rowHeight).lineTo(rightX, y + rowHeight).stroke(borderLight);
                    const taxableVal = item.taxableValue ?? item.amount ?? ((Number(item.quantity) || 1) * (Number(item.rate) || 0));
                    const gstPct = item.igstRate || ((item.cgstRate || 0) + (item.sgstRate || 0)) || 18;
                    const gstVal = item.igstAmount || ((item.cgstAmount || 0) + (item.sgstAmount || 0)) || Math.round(taxableVal * (gstPct / 100) * 100) / 100;
                    let rx = leftX;
                    doc.font('Helvetica').fontSize(6.5).fillColor(textDark);
                    doc.text(String(item.srNo || idx + 1), rx, y + 4, { width: colW[0], align: 'center' });
                    rx += colW[0];
                    doc.font('Helvetica-Bold').text(descStr, rx + 4, y + 4, { width: colW[1] - 8, lineGap: 1 });
                    rx += colW[1];
                    doc.font('Helvetica').text(item.hsnSacCode || '', rx, y + 4, { width: colW[2], align: 'center' });
                    rx += colW[2];
                    doc.text(String(item.quantity || 1), rx, y + 4, { width: colW[3] - 3, align: 'right' });
                    rx += colW[3];
                    doc.text(formatCurrency(item.rate, invoice.currency || 'INR'), rx, y + 4, { width: colW[4] - 4, align: 'right' });
                    rx += colW[4];
                    doc.font('Helvetica-Bold').text(formatCurrency(taxableVal, invoice.currency || 'INR'), rx, y + 4, { width: colW[5] - 4, align: 'right' });
                    rx += colW[5];
                    doc.font('Helvetica').text(`${gstPct}%`, rx, y + 4, { width: colW[6], align: 'center' });
                    rx += colW[6];
                    doc.font('Helvetica-Bold').text(formatCurrency(gstVal, invoice.currency || 'INR'), rx, y + 4, { width: colW[7] - 6, align: 'right' });
                    y += rowHeight;
                });
            }
            // Reserve structured blank rows down to bottom-anchored Totals/Words/Bank/Terms/Signature block
            const totRowH = 14;
            const gtH = 18;
            const totalsBlockH = (isInterState ? 2 : 3) * totRowH + gtH;
            const fwdTermsLines = resolveStandardInvoiceTermsLines(invoice.terms);
            const fwdTermsH = measureTermsBlockHeight(doc, fwdTermsLines, contentWidth - 12, 5.7, 0.8, 1.5, 14, 5);
            const fwdRemarksText = getCleanRemarksText(invoice);
            doc.font('Helvetica').fontSize(7.0);
            const fwdRemTextH = fwdRemarksText ? doc.heightOfString(fwdRemarksText, { width: contentWidth - 12, lineGap: 1.1 }) : 9;
            const fwdRemBoxH = Math.max(22, Math.ceil(15 + fwdRemTextH + 5));
            const combinedFwdBottomH = totalsBlockH + 4 + 14 + 3 + fwdRemBoxH + 4 + 16 + 4 + fwdTermsH + 4 + 46 + 24;
            const targetFwdBottomStart = pageLimitY - combinedFwdBottomH;
            if (y <= targetFwdBottomStart - 16) {
                while (y + 18 <= targetFwdBottomStart) {
                    y += 18;
                    doc.moveTo(leftX, y).lineTo(rightX, y).stroke('#e2e8f0');
                }
                y = targetFwdBottomStart;
            }
            closeFwdTableBorders(fwdTableTopY, y);
            if (y + combinedFwdBottomH > pageLimitY + 2) {
                doc.addPage();
                y = 24;
            }
            // 7. TOTALS BOX (FLUSH LEFT SUMMARY NOTE + RIGHT TOTALS)
            const totalsW = 215;
            const totalsX = rightX - totalsW;
            const fwdCurr = invoice.currency || 'INR';
            doc.rect(leftX, y, contentWidth - totalsW, totalsBlockH).stroke(borderDark);
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(headerNavy)
                .text('TAX & FREIGHT BILLING SUMMARY:', leftX + 6, y + 6, { width: contentWidth - totalsW - 12 });
            doc.font('Helvetica').fontSize(6.2).fillColor(textMuted)
                .text(`Supply Type: ${supplyType} | Reverse Charge: ${reverseCharge}`, leftX + 6, y + 17, { width: contentWidth - totalsW - 12 })
                .text('All charges subject to GST Act provisions & verified tariff.', leftX + 6, y + 27, { width: contentWidth - totalsW - 12 });
            drawTranslucentRect(doc, totalsX, y, totalsW, totRowH, tintBlueGrey, 0.5, borderDark);
            doc.font('Helvetica-Bold').fontSize(7).fillColor(textDark).text('Total Taxable Value', totalsX + 8, y + 3.5);
            doc.font('Helvetica-Bold').fontSize(7.5).text(`${fwdCurr} ${formatCurrency(taxableAmount, fwdCurr)}`, totalsX + 90, y + 3.5, { width: totalsW - 98, align: 'right' });
            y += totRowH;
            if (!isInterState) {
                doc.rect(totalsX, y, totalsW, totRowH).stroke(borderDark);
                doc.font('Helvetica').fontSize(7).fillColor(textDark).text('CGST', totalsX + 8, y + 3.5);
                doc.text(`${fwdCurr} ${formatCurrency(cgstAmount, fwdCurr)}`, totalsX + 90, y + 3.5, { width: totalsW - 98, align: 'right' });
                y += totRowH;
                doc.rect(totalsX, y, totalsW, totRowH).stroke(borderDark);
                doc.font('Helvetica').fontSize(7).fillColor(textDark).text('SGST', totalsX + 8, y + 3.5);
                doc.text(`${fwdCurr} ${formatCurrency(sgstAmount, fwdCurr)}`, totalsX + 90, y + 3.5, { width: totalsW - 98, align: 'right' });
                y += totRowH;
            }
            else {
                doc.rect(totalsX, y, totalsW, totRowH).stroke(borderDark);
                doc.font('Helvetica').fontSize(7).fillColor(textDark).text('IGST', totalsX + 8, y + 3.5);
                doc.text(`${fwdCurr} ${formatCurrency(igstAmount, fwdCurr)}`, totalsX + 90, y + 3.5, { width: totalsW - 98, align: 'right' });
                y += totRowH;
            }
            doc.rect(totalsX, y, totalsW, gtH).fillAndStroke(headerNavy, borderDark);
            doc.font('Helvetica-Bold').fontSize(8.2).fillColor('#ffffff').text('Grand Total', totalsX + 8, y + 4.5);
            doc.font('Helvetica-Bold').fontSize(8.8).fillColor('#ffffff').text(`${fwdCurr} ${formatCurrency(grandTotal, fwdCurr)}`, totalsX + 90, y + 4.5, { width: totalsW - 98, align: 'right' });
            y += gtH + 4;
            // 8. AMOUNT IN WORDS
            const wordsH = 14;
            const amountInWordsStr = (invoice.amountInWords || numberToWordsPdf(grandTotal, fwdCurr)).toUpperCase();
            drawTranslucentRect(doc, leftX, y, contentWidth, wordsH, tintBlueGrey, 0.5, borderDark);
            doc.font('Helvetica-Bold').fontSize(6.6).fillColor(headerNavy).text('Amount in Words:', leftX + 6, y + 4, { width: 75 });
            doc.font('Helvetica-Bold').fontSize(6.6).fillColor(textDark).text(amountInWordsStr, leftX + 82, y + 4, { width: contentWidth - 90 });
            y += wordsH + 3;
            y = drawRemarksBlockPdf(doc, leftX, y, contentWidth, getCleanRemarksText(invoice), borderDark, headerNavy, textDark, 22) + 4;
            // 9. BANK DETAILS
            const bankH = 16;
            doc.rect(leftX, y, contentWidth, bankH).stroke(borderDark);
            doc.font('Helvetica-Bold').fontSize(6.5).fillColor(textDark)
                .text(`Bank Name: ${bankName}     |     A/C No.: ${bankAccountNo}     |     IFSC: ${bankIfsc}     |     Branch: ${bankBranch}`, leftX + 6, y + 4.5, { width: contentWidth - 12, align: 'center' });
            y += bankH + 4;
            // 10. TERMS & CONDITIONS
            doc.rect(leftX, y, contentWidth, fwdTermsH).stroke(borderDark);
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(headerNavy).text('TERMS & CONDITIONS', leftX + 6, y + 4);
            let fwdTY = y + 14;
            doc.font('Helvetica').fontSize(5.7).fillColor(textDark);
            fwdTermsLines.forEach((line) => {
                doc.text(line, leftX + 6, fwdTY, { width: contentWidth - 12, lineGap: 0.8 });
                fwdTY += doc.heightOfString(line, { width: contentWidth - 12, lineGap: 0.8 }) + 1.5;
            });
            y += fwdTermsH + 4;
            // 11. SIGNATURES
            const signH = 46;
            doc.rect(leftX, y, contentWidth, signH).stroke(borderDark);
            doc.moveTo(leftX + 20, y + 33).lineTo(leftX + 160, y + 33).stroke(borderLight);
            doc.font('Helvetica-Bold').fontSize(7).fillColor(textDark).text('Customer Signature / Seal', leftX + 20, y + 35, { width: 140, align: 'center' });
            const authX = rightX - 220;
            doc.font('Helvetica-Bold').fontSize(7).fillColor(headerNavy).text(`For ${companyName}`, authX, y + 5, { width: 210, align: 'center' });
            const fwdSigAsset = resolveImageAsset(settings?.signatureUrl);
            if (fwdSigAsset) {
                try {
                    doc.image(fwdSigAsset, authX + 65, y + 14, { fit: [80, 18], align: 'center' });
                }
                catch { }
            }
            else {
                doc.moveTo(authX + 35, y + 33).lineTo(authX + 175, y + 33).stroke(borderLight);
            }
            doc.font('Helvetica-Bold').fontSize(7).fillColor(textDark).text('Authorised Signatory', authX, y + 35, { width: 210, align: 'center' });
            y += signH + 4;
            // 11. DECLARATION
            doc.font('Helvetica-Oblique').fontSize(6.4).fillColor(textMuted)
                .text('Declaration: We declare that this invoice shows the actual price of the services described and that all particulars are true and correct.', leftX, y, { width: contentWidth - 65, align: 'left' });
            stampPageNumbers(doc, leftX, contentWidth);
            doc.end();
        });
    }
    static async generateClearanceBillPDF(invoice, settings) {
        const verifyUrl = getPublicBillUrl(invoice);
        let qrBuffer = null;
        try {
            qrBuffer = await QRCode.toBuffer(verifyUrl, {
                width: 450,
                margin: 2,
                color: { dark: '#000000', light: '#ffffff' },
                errorCorrectionLevel: 'M',
            });
        }
        catch (e) {
            console.error('Failed to generate QR buffer for Clearance Bill:', e);
        }
        return new Promise((resolve, reject) => {
            const doc = new PDFDocument({
                size: 'A4',
                margin: 18,
                bufferPages: true,
                compress: false,
                info: {
                    Title: `${invoice.status === 'DRAFT' ? 'Clearance Bill (Draft)' : 'Tax Invoice - Clearance Bill'} - ${invoice.invoiceNumber}`,
                    Author: settings?.companyName || MSK_COMPANY_NAME,
                },
            });
            const chunks = [];
            doc.on('data', (chunk) => chunks.push(chunk));
            doc.on('end', () => resolve(Buffer.concat(chunks)));
            doc.on('error', (err) => reject(err));
            doc.on('pageAdded', () => drawPageWatermark(doc));
            drawPageWatermark(doc);
            if (invoice.status === 'CANCELLED') {
                doc.on('pageAdded', () => drawCancelledWatermark(doc));
                drawCancelledWatermark(doc);
            }
            const leftX = 22;
            const contentWidth = 551;
            const rightX = leftX + contentWidth;
            const borderDark = '#0F294A';
            const borderTable = '#1E3A5F';
            const borderLight = '#94a3b8';
            const headerNavy = '#0F294A';
            const tintBlueGrey = '#EEF3F8';
            const textDark = '#0f172a';
            const textMuted = '#475569';
            const mskRed = '#dc2626';
            const pageLimitY = 815;
            let meta = invoice.clearanceMeta || {};
            if ((!meta || Object.keys(meta).length === 0) && invoice.notes) {
                const rawNotes = String(invoice.notes);
                const tag = '[CLEARANCE_META:';
                const tagStart = rawNotes.indexOf(tag);
                if (tagStart >= 0) {
                    const jsonStart = tagStart + tag.length;
                    let depth = 0;
                    let inStr = false;
                    let esc = false;
                    let jsonEnd = -1;
                    for (let i = jsonStart; i < rawNotes.length; i++) {
                        const ch = rawNotes[i];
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
                                    jsonEnd = i + 1;
                                    break;
                                }
                            }
                        }
                    }
                    if (jsonEnd > jsonStart) {
                        try {
                            meta = JSON.parse(rawNotes.slice(jsonStart, jsonEnd));
                        }
                        catch {
                            meta = {};
                        }
                    }
                }
            }
            const isInterState = Boolean(invoice.isInterState);
            const companyName = settings?.companyName || MSK_COMPANY_NAME;
            const bankAccountName = settings?.bankAccountName || companyName;
            const bankName = settings?.bankName || 'ICICI Bank';
            const bankAccountNo = settings?.bankAccountNo || '574005000006';
            const bankIfsc = settings?.bankIfsc || 'ICIC0005740';
            const bankBranch = settings?.bankBranch || 'Dronagiri Node (Nhava Sheva)';
            let y = 18;
            // 1. Standardized 3-Column MSK Header & Title Strip (QR Box = QR Only)
            y = drawStandard3ColumnBillHeader(doc, {
                leftX,
                contentWidth,
                y,
                settings,
                qrBuffer,
                documentTitle: invoice.status === 'DRAFT' ? 'CLEARANCE BILL (DRAFT)' : 'TAX INVOICE — CLEARANCE BILL',
                headerBoxHeight: 100,
                bannerHeight: 18,
            });
            // 2. 50/50 BILL TO (Left) & DETAILS (Right) Matching H&T Layout
            const halfW = contentWidth / 2;
            const midX = leftX + halfW;
            const billToName = invoice.billToName || invoice.party?.legalName || '';
            const billToAddress = invoice.billToAddress || invoice.party?.billingAddress || invoice.party?.registeredAddress || '';
            const billToGstin = invoice.billToGstin || invoice.party?.gstin || '';
            const billToState = invoice.billToState || invoice.party?.state || '';
            const billToCode = invoice.billToStateCode || invoice.party?.stateCode || '';
            const clrNotes = String(invoice.notes || '');
            const jobNo = meta.jobNumber || invoice.jobNumber || (clrNotes.match(/\[JOB_NO:(.+?)\]/)?.[1]?.trim()) || invoice.job?.jobNumber || '';
            const jobDateRaw = meta.jobDate || invoice.jobDate || (clrNotes.match(/\[JOB_DATE:(.+?)\]/)?.[1]?.trim()) || invoice.job?.createdAt || '';
            const chaName = meta.chaName || invoice.chaName || (clrNotes.match(/\[CHA:(.+?)\]/)?.[1]?.trim()) || '';
            const expName = meta.exporterName || invoice.exporter?.name || invoice.exporterName || (clrNotes.match(/\[EXPORTER_NAME:(.+?)\]/)?.[1]?.trim()) || '';
            const sbNoVal = meta.sbNumber || invoice.sbNumbers || '';
            const sbDateVal = meta.sbDate ? formatDotDate(meta.sbDate) : '';
            const sbDisplay = sbDateVal ? `${sbNoVal} / ${sbDateVal}` : sbNoVal;
            const infoBoxH = 92;
            drawTranslucentRect(doc, midX, y, halfW, infoBoxH, tintBlueGrey, 0.42);
            doc.rect(leftX, y, contentWidth, infoBoxH).stroke(borderDark);
            doc.moveTo(midX, y).lineTo(midX, y + infoBoxH).stroke(borderDark);
            // Left Column: BILL TO (RECIPIENT CUSTOMER)
            const lcX = leftX + 8;
            const lcW = halfW - 16;
            doc.font('Helvetica-Bold').fontSize(7.4).fillColor(headerNavy)
                .text('BILL TO (RECIPIENT CUSTOMER):', lcX, y + 5, { width: lcW });
            doc.font('Helvetica-Bold').fontSize(8.2).fillColor(textDark)
                .text(billToName, lcX, y + 16, { width: lcW, height: 11, ellipsis: true });
            doc.font('Helvetica').fontSize(6.9).fillColor(textDark)
                .text(billToAddress, lcX, y + 28, { width: lcW, height: 30, lineGap: 1, ellipsis: true });
            doc.font('Helvetica-Bold').fontSize(7.1).fillColor(textDark)
                .text(`GSTIN : ${billToGstin || ''}`, lcX, y + 63, { width: lcW });
            doc.font('Helvetica-Bold').fontSize(7.1).fillColor(textDark)
                .text(`State : ${billToState || ''}     Code : ${billToCode || ''}`, lcX, y + 76, { width: lcW });
            // Right Column: DETAILS (matching H&T Inv no / Date, Job no / Date, Shipping Bill, Exporter, CHA, Ref)
            const rcX = midX + 8;
            const rcW = halfW - 16;
            const detLblW = 66;
            const detValX = rcX + 68;
            const detValW = rcW - 68;
            doc.font('Helvetica-Bold').fontSize(7.4).fillColor(headerNavy)
                .text('DETAILS :', rcX, y + 5, { width: rcW });
            let dy = y + 17;
            const drawDetailSplitRow = (label, valLeft, valRight, redLeft = false) => {
                doc.font('Helvetica').fontSize(6.7).fillColor(textMuted).text(label, rcX, dy, { width: detLblW });
                doc.font('Helvetica-Bold').fontSize(6.8).fillColor(redLeft ? mskRed : textDark).text(valLeft || '', detValX, dy, { width: 102, height: 9, ellipsis: true });
                if (valLeft || valRight) {
                    doc.font('Helvetica').fontSize(6.7).fillColor(textMuted).text('/', detValX + 104, dy, { width: 7, align: 'center' });
                    doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textDark).text(valRight || '', detValX + 113, dy, { width: detValW - 113, height: 9 });
                }
                dy += 12.2;
            };
            const drawDetailRow = (label, val) => {
                doc.font('Helvetica').fontSize(6.7).fillColor(textMuted).text(label, rcX, dy, { width: detLblW });
                doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textDark).text(val || '', detValX, dy, { width: detValW, height: 9, ellipsis: true });
                dy += 12.2;
            };
            drawDetailSplitRow('Inv no / Date :', invoice.invoiceNumber || '', formatDate(invoice.invoiceDate), true);
            drawDetailSplitRow('Job no / Date :', jobNo, formatDate(jobDateRaw));
            drawDetailRow('Shipping Bill :', sbDisplay);
            drawDetailRow('Exporter Name :', expName);
            drawDetailRow('CHA Name :', chaName);
            const refTerms = [meta.customerRef ? `Ref: ${meta.customerRef}` : '', meta.termsOfInvoice ? `Terms: ${meta.termsOfInvoice}` : ''].filter(Boolean).join('  |  ');
            drawDetailRow('Cust Ref / Terms :', refTerms);
            y += infoBoxH;
            // 3. Clearance & Shipment Particulars Continuation Grid (Preserving Clearance-Specific Structure without duplicating Bill To/Details)
            const contSecHdrH = 13;
            drawTranslucentRect(doc, leftX, y, contentWidth, contSecHdrH, tintBlueGrey, 0.85, borderDark);
            doc.font('Helvetica-Bold').fontSize(6.4).fillColor(headerNavy)
                .text('CLEARANCE & SHIPMENT PARTICULARS', leftX + 6, y + 3.5, { width: contentWidth - 12 });
            y += contSecHdrH;
            const shipGridH = 68;
            doc.rect(leftX, y, halfW, shipGridH).stroke(borderDark);
            drawTranslucentRect(doc, midX, y, halfW, shipGridH, tintBlueGrey, 0.25, borderDark);
            const drawPair = (bx, ry, l1, v1, l2, v2) => {
                doc.font('Helvetica-Bold').fontSize(6).fillColor(headerNavy).text(l1, bx + 5, ry, { width: 58, height: 9, ellipsis: true });
                doc.font('Helvetica').fontSize(6).fillColor(textDark).text(`: ${v1 || ''}`, bx + 63, ry, { width: l2 ? 96 : halfW - 70, height: 9, ellipsis: true });
                if (l2) {
                    doc.font('Helvetica-Bold').fontSize(6).fillColor(headerNavy).text(l2, bx + 162, ry, { width: 42, height: 9, ellipsis: true });
                    doc.font('Helvetica').fontSize(6).fillColor(textDark).text(`: ${v2 || ''}`, bx + 204, ry, { width: halfW - 208, height: 9, ellipsis: true });
                }
            };
            const fmtMetaDate = (d) => formatDate(d);
            const rowStep = 10.6;
            let syL = y + 4;
            drawPair(leftX, syL, 'SB Type', meta.sbType || '', 'Consign.', meta.consignmentType || '');
            syL += rowStep;
            drawPair(leftX, syL, 'MBL No.', meta.mblNo || invoice.mblHbl || '', 'Date', fmtMetaDate(meta.mblDate));
            syL += rowStep;
            drawPair(leftX, syL, 'HBL No.', meta.hblNo || '', 'Date', fmtMetaDate(meta.hblDate));
            syL += rowStep;
            drawPair(leftX, syL, 'Packages', meta.packages || '', 'Chg. Wt.', meta.chargeableWeight || '');
            syL += rowStep;
            drawPair(leftX, syL, 'Gross Weight', meta.grossWeight || '', 'Net Wt.', meta.netWeight || '');
            syL += rowStep;
            drawPair(leftX, syL, 'SB Heading', meta.sbHeading || '');
            let syR = y + 4;
            drawPair(midX, syR, 'Custom House', meta.customHouse || invoice.portOfLoading || '');
            syR += rowStep;
            drawPair(midX, syR, 'Vessel', meta.vessel || invoice.vesselVoyage || '', 'Voyage', meta.voyage || '');
            syR += rowStep;
            drawPair(midX, syR, 'Destination', meta.destination || invoice.portOfDischarge || '');
            syR += rowStep;
            drawPair(midX, syR, 'Consignee', meta.consigneeName || invoice.consigneeName || '');
            syR += rowStep;
            drawPair(midX, syR, 'Invoice Value', meta.invoiceValue ? `${meta.invoiceValue} ${meta.invoiceValueCurrency || ''}`.trim() : '');
            syR += rowStep;
            drawPair(midX, syR, 'FOB Value', meta.fobValue ? `${meta.fobValue} ${meta.fobCurrency || 'INR'}`.trim() : '');
            y += shipGridH;
            // 4. Containers Strip (with Count)
            const containersStr = meta.containersText || (invoice.containers || []).map((c) => `${c.containerNumber}${c.size ? ` (${c.size})` : ''}`).join(', ');
            const contCount = meta.noOfContainers || (invoice.containers?.length ? String(invoice.containers.length) : '');
            const contStripH = 15;
            doc.rect(leftX, y, contentWidth, contStripH).stroke(borderDark);
            doc.font('Helvetica-Bold').fontSize(6.2).fillColor(headerNavy).text('Containers :', leftX + 5, y + 4, { width: 48 });
            doc.font('Helvetica-Bold').fontSize(6.2).fillColor(textDark).text(containersStr, leftX + 54, y + 4, { width: contentWidth - 135, height: 9, ellipsis: true });
            doc.font('Helvetica-Bold').fontSize(6.2).fillColor(headerNavy).text(`Count : ${contCount || '-'}`, rightX - 75, y + 4, { width: 70, align: 'right' });
            y += contStripH;
            // 5. Enrich Charges Lines
            const items = Array.isArray(invoice.items) ? invoice.items : [];
            const lineDetails = Array.isArray(meta.lineDetails) ? meta.lineDetails : [];
            const enrichedLines = items.map((it, idx) => {
                const ld = lineDetails[idx] || {};
                const cur = ld.currency || 'INR';
                const rate = Number(it.rate || 0);
                const qty = Number(it.quantity ?? 1);
                const amtCur = ld.amountCur ?? Math.round(rate * qty * 100) / 100;
                const exRate = Number(ld.exchangeRate ?? 1) || 1;
                const taxType = String(ld.taxType || 'T').toUpperCase();
                const nonGst = Number(ld.nonGstValue ?? (['P', 'E', 'N'].includes(taxType) ? amtCur * exRate : 0));
                const taxable = Number(it.taxableValue ?? (['P', 'E', 'N'].includes(taxType) ? 0 : amtCur * exRate));
                const cgstPct = Number(it.cgstRate ?? 0);
                const cgstAmt = Number(it.cgstAmount ?? 0);
                const sgstPct = Number(it.sgstRate ?? 0);
                const sgstAmt = Number(it.sgstAmount ?? 0);
                const igstPct = Number(it.igstRate ?? 0);
                const igstAmt = Number(it.igstAmount ?? 0);
                const totalInr = Number(ld.totalInr ?? it.totalAmount ?? (nonGst + taxable + cgstAmt + sgstAmt + igstAmt));
                return {
                    srNo: it.srNo || idx + 1,
                    description: String(it.description || ''),
                    sac: String(it.hsnSacCode || ''),
                    cur,
                    rate,
                    qty,
                    amtCur,
                    exRate,
                    taxType,
                    nonGst,
                    taxable,
                    cgstPct,
                    cgstAmt,
                    sgstPct,
                    sgstAmt,
                    igstPct,
                    igstAmt,
                    totalInr,
                };
            });
            const subTaxable = enrichedLines.reduce((s, r) => s + r.taxable, 0);
            const subCgst = enrichedLines.reduce((s, r) => s + (r.taxType === 'R' ? 0 : r.cgstAmt), 0);
            const subSgst = enrichedLines.reduce((s, r) => s + (r.taxType === 'R' ? 0 : r.sgstAmt), 0);
            const subIgst = enrichedLines.reduce((s, r) => s + (r.taxType === 'R' ? 0 : r.igstAmt), 0);
            const subTotalAll = enrichedLines.reduce((s, r) => s + r.totalInr, 0);
            const subNonGst = enrichedLines.reduce((s, r) => s + r.nonGst, 0);
            // Column widths summing strictly to 551
            const cW = isInterState
                ? [16, 90, 34, 18, 39, 27, 42, 28, 15, 40, 45, 36, 70, 51]
                : [16, 90, 34, 18, 39, 27, 42, 28, 15, 40, 45, 21, 32, 21, 32, 51];
            const topHdrH = 14;
            const subHdrH = 10;
            const fullHdrH = topHdrH + subHdrH;
            const drawClearanceTableHeader = (sy) => {
                doc.rect(leftX, sy, contentWidth, topHdrH).fillAndStroke(headerNavy, borderDark);
                doc.rect(leftX, sy + topHdrH, contentWidth, subHdrH).fillAndStroke(tintBlueGrey, borderDark);
                let hx = leftX;
                const baseHeaders = ['Sr', 'Description', 'SAC/HSN', 'Cur', 'Rate', 'Qty', 'Amount\n(Cur)', 'Ex.\nRate', 'TT', 'Non GST/\nExempt', 'Taxable\n(INR)'];
                for (let i = 0; i < baseHeaders.length; i++) {
                    if (i > 0)
                        doc.moveTo(hx, sy).lineTo(hx, sy + fullHdrH).stroke(borderTable);
                    doc.rect(hx, sy, cW[i], fullHdrH).fillAndStroke(headerNavy, borderTable);
                    doc.font('Helvetica-Bold').fontSize(5.4).fillColor('#ffffff')
                        .text(baseHeaders[i], hx + 1, sy + 5, { width: cW[i] - 2, align: i === 1 ? 'left' : 'center' });
                    hx += cW[i];
                }
                if (isInterState) {
                    const igW = cW[11] + cW[12];
                    doc.rect(hx, sy, igW, topHdrH).fillAndStroke(headerNavy, borderTable);
                    doc.font('Helvetica-Bold').fontSize(5.6).fillColor('#ffffff').text('IGST', hx, sy + 3.5, { width: igW, align: 'center' });
                    doc.rect(hx, sy + topHdrH, cW[11], subHdrH).fillAndStroke(tintBlueGrey, borderTable);
                    doc.rect(hx + cW[11], sy + topHdrH, cW[12], subHdrH).fillAndStroke(tintBlueGrey, borderTable);
                    doc.font('Helvetica-Bold').fontSize(5.2).fillColor(headerNavy)
                        .text('%', hx, sy + topHdrH + 2, { width: cW[11] - 2, align: 'right' })
                        .text('Tax', hx + cW[11], sy + topHdrH + 2, { width: cW[12] - 2, align: 'right' });
                    hx += igW;
                }
                else {
                    const cgW = cW[11] + cW[12];
                    const sgW = cW[13] + cW[14];
                    doc.rect(hx, sy, cgW, topHdrH).fillAndStroke(headerNavy, borderTable);
                    doc.font('Helvetica-Bold').fontSize(5.6).fillColor('#ffffff').text('CGST', hx, sy + 3.5, { width: cgW, align: 'center' });
                    doc.rect(hx, sy + topHdrH, cW[11], subHdrH).fillAndStroke(tintBlueGrey, borderTable);
                    doc.rect(hx + cW[11], sy + topHdrH, cW[12], subHdrH).fillAndStroke(tintBlueGrey, borderTable);
                    doc.font('Helvetica-Bold').fontSize(5.2).fillColor(headerNavy)
                        .text('%', hx, sy + topHdrH + 2, { width: cW[11] - 2, align: 'right' })
                        .text('Tax', hx + cW[11], sy + topHdrH + 2, { width: cW[12] - 2, align: 'right' });
                    hx += cgW;
                    doc.rect(hx, sy, sgW, topHdrH).fillAndStroke(headerNavy, borderTable);
                    doc.font('Helvetica-Bold').fontSize(5.6).fillColor('#ffffff').text('SGST', hx, sy + 3.5, { width: sgW, align: 'center' });
                    doc.rect(hx, sy + topHdrH, cW[13], subHdrH).fillAndStroke(tintBlueGrey, borderTable);
                    doc.rect(hx + cW[13], sy + topHdrH, cW[14], subHdrH).fillAndStroke(tintBlueGrey, borderTable);
                    doc.font('Helvetica-Bold').fontSize(5.2).fillColor(headerNavy)
                        .text('%', hx, sy + topHdrH + 2, { width: cW[13] - 2, align: 'right' })
                        .text('Tax', hx + cW[13], sy + topHdrH + 2, { width: cW[14] - 2, align: 'right' });
                    hx += sgW;
                }
                const totIdx = cW.length - 1;
                doc.rect(hx, sy, cW[totIdx], fullHdrH).fillAndStroke(headerNavy, borderTable);
                doc.font('Helvetica-Bold').fontSize(5.4).fillColor('#ffffff')
                    .text('Total\n(INR)', hx + 1, sy + 5, { width: cW[totIdx] - 2, align: 'center' });
                return sy + fullHdrH;
            };
            const closeClearanceTableBorders = (sy, ey) => {
                doc.rect(leftX, sy, contentWidth, ey - sy).stroke(borderDark);
                let vx = leftX;
                for (let i = 0; i < cW.length - 1; i++) {
                    vx += cW[i];
                    doc.moveTo(vx, sy + fullHdrH).lineTo(vx, ey).stroke(borderLight);
                }
            };
            let tblTopY = y;
            y = drawClearanceTableHeader(y);
            if (enrichedLines.length === 0) {
                doc.moveTo(leftX, y + 16).lineTo(rightX, y + 16).stroke(borderLight);
                doc.font('Helvetica-Oblique').fontSize(6.2).fillColor(textMuted).text('No clearance charge items entered.', leftX + cW[0] + 4, y + 4);
                y += 16;
            }
            else {
                enrichedLines.forEach((r, idx) => {
                    doc.font('Helvetica-Bold').fontSize(5.7);
                    const descH = doc.heightOfString(r.description || ' ', { width: cW[1] - 4, lineGap: 0.8 });
                    const rowH = Math.max(14, descH + 6);
                    if (y + rowH > pageLimitY - 22) {
                        closeClearanceTableBorders(tblTopY, y);
                        doc.addPage();
                        y = 22;
                        tblTopY = y;
                        y = drawClearanceTableHeader(y);
                    }
                    if (idx % 2 === 1) {
                        drawTranslucentRect(doc, leftX, y, contentWidth, rowH, tintBlueGrey, 0.42);
                    }
                    doc.moveTo(leftX, y + rowH).lineTo(rightX, y + rowH).stroke(borderLight);
                    let rx = leftX;
                    doc.font('Helvetica').fontSize(5.6).fillColor(textDark);
                    doc.text(String(r.srNo), rx, y + 4, { width: cW[0], align: 'center' });
                    rx += cW[0];
                    doc.font('Helvetica-Bold').text(r.description, rx + 2, y + 4, { width: cW[1] - 4, lineGap: 0.8 });
                    rx += cW[1];
                    doc.font('Helvetica').text(r.sac, rx, y + 4, { width: cW[2], align: 'center' });
                    rx += cW[2];
                    doc.text(r.cur, rx, y + 4, { width: cW[3], align: 'center' });
                    rx += cW[3];
                    doc.text(formatCurrency(r.rate), rx, y + 4, { width: cW[4] - 2, align: 'right' });
                    rx += cW[4];
                    doc.text(r.qty.toFixed(2), rx, y + 4, { width: cW[5] - 2, align: 'right' });
                    rx += cW[5];
                    doc.text(formatCurrency(r.amtCur), rx, y + 4, { width: cW[6] - 2, align: 'right' });
                    rx += cW[6];
                    doc.text(r.exRate.toFixed(2), rx, y + 4, { width: cW[7] - 2, align: 'right' });
                    rx += cW[7];
                    doc.font('Helvetica-Bold').text(r.taxType, rx, y + 4, { width: cW[8], align: 'center' });
                    rx += cW[8];
                    doc.font('Helvetica').text(r.nonGst > 0 ? formatCurrency(r.nonGst) : '', rx, y + 4, { width: cW[9] - 2, align: 'right' });
                    rx += cW[9];
                    doc.font('Helvetica-Bold').text(r.taxable > 0 ? formatCurrency(r.taxable) : '', rx, y + 4, { width: cW[10] - 2, align: 'right' });
                    rx += cW[10];
                    doc.font('Helvetica');
                    if (isInterState) {
                        doc.text(r.igstPct ? r.igstPct.toFixed(2) : '', rx, y + 4, { width: cW[11] - 2, align: 'right' });
                        rx += cW[11];
                        doc.text(r.igstAmt ? formatCurrency(r.igstAmt) : '', rx, y + 4, { width: cW[12] - 2, align: 'right' });
                        rx += cW[12];
                    }
                    else {
                        doc.text(r.cgstPct ? r.cgstPct.toFixed(2) : '', rx, y + 4, { width: cW[11] - 2, align: 'right' });
                        rx += cW[11];
                        doc.text(r.cgstAmt ? formatCurrency(r.cgstAmt) : '', rx, y + 4, { width: cW[12] - 2, align: 'right' });
                        rx += cW[12];
                        doc.text(r.sgstPct ? r.sgstPct.toFixed(2) : '', rx, y + 4, { width: cW[13] - 2, align: 'right' });
                        rx += cW[13];
                        doc.text(r.sgstAmt ? formatCurrency(r.sgstAmt) : '', rx, y + 4, { width: cW[14] - 2, align: 'right' });
                        rx += cW[14];
                    }
                    doc.font('Helvetica-Bold').text(formatCurrency(r.totalInr), rx, y + 4, { width: cW[cW.length - 1] - 2, align: 'right' });
                    y += rowH;
                });
            }
            // Reserve bottom block cleanly
            const clrTermsLines = resolveStandardInvoiceTermsLines(invoice.terms);
            const measuredClrTermsH = measureTermsBlockHeight(doc, clrTermsLines, 348, 5.5, 0.8, 1.4, 13, 14);
            const legendH = 15;
            const finH = 98;
            const wordsRowH = 15;
            const remRowH = 15;
            const termsFooterH = Math.max(64, measuredClrTermsH);
            const totalBottomH = legendH + finH + wordsRowH + remRowH + termsFooterH;
            const targetBottomY = pageLimitY - totalBottomH;
            if (y <= targetBottomY - 14) {
                while (y + 15 <= targetBottomY) {
                    y += 15;
                    doc.moveTo(leftX, y).lineTo(rightX, y).stroke('#e2e8f0');
                }
                y = targetBottomY;
            }
            closeClearanceTableBorders(tblTopY, y);
            if (y + totalBottomH > pageLimitY + 2) {
                doc.addPage();
                y = 22;
            }
            // 6. Tax Legend & Sub Total strip
            drawTranslucentRect(doc, leftX, y, contentWidth, legendH, tintBlueGrey, 0.7, borderDark);
            doc.font('Helvetica-Bold').fontSize(5.8).fillColor(textMuted)
                .text('T: Taxable   P: Pure Agent   E: Exemption   R: Reverse Charge   N: Non Taxable', leftX + 5, y + 4.5, { width: 320 });
            doc.font('Helvetica-Bold').fontSize(6).fillColor(headerNavy)
                .text(`Sub Total: Taxable Rs. ${formatCurrency(subTaxable)}  |  Total Rs. ${formatCurrency(subTotalAll)}`, leftX + 325, y + 4.5, { width: contentWidth - 330, align: 'right' });
            y += legendH;
            // 7. Lower Financial + Bank + SAC Grid
            const leftPanelW = 325;
            const rightPanelW = contentWidth - leftPanelW;
            const rightPanelX = leftX + leftPanelW;
            const sacColX = leftX + 145;
            const sacColW = leftPanelW - 145;
            const bankBodyH = 82;
            const payDetH = 16;
            doc.rect(leftX, y, leftPanelW, finH).stroke(borderDark);
            doc.rect(leftX, y, 145, bankBodyH).stroke(borderLight);
            doc.font('Helvetica-Bold').fontSize(6.5).fillColor(headerNavy).text('BANK DETAILS', leftX + 5, y + 4);
            doc.font('Helvetica').fontSize(5.9).fillColor(textDark)
                .text(`A/c Name: ${bankAccountName}`, leftX + 5, y + 15, { width: 136, height: 15, ellipsis: true })
                .text(`Bank Name: ${bankName}`, leftX + 5, y + 31, { width: 136, height: 10, ellipsis: true })
                .text(`Branch: ${bankBranch}`, leftX + 5, y + 42, { width: 136, height: 15, ellipsis: true })
                .text(`A/c Number: ${bankAccountNo}`, leftX + 5, y + 58, { width: 136 })
                .text(`IFSC Code: ${bankIfsc}`, leftX + 5, y + 69, { width: 136 });
            // SAC Summary Mini Table
            const sacMap = new Map();
            enrichedLines.forEach((r) => {
                if (r.taxable <= 0 || r.taxType === 'R')
                    return;
                const pct = isInterState ? r.igstPct : r.cgstPct;
                const key = `${r.sac}|${pct}`;
                const prev = sacMap.get(key) || { sac: r.sac || '996712', pct, taxable: 0, cgst: 0, sgst: 0, igst: 0 };
                prev.taxable += r.taxable;
                prev.cgst += r.cgstAmt;
                prev.sgst += r.sgstAmt;
                prev.igst += r.igstAmt;
                sacMap.set(key, prev);
            });
            const sacRows = Array.from(sacMap.values()).slice(0, 5);
            drawTranslucentRect(doc, sacColX, y, sacColW, 13, tintBlueGrey, 0.8, borderLight);
            doc.font('Helvetica-Bold').fontSize(5.5).fillColor(headerNavy);
            doc.text('SAC/HSN', sacColX + 3, y + 3.5, { width: 38 });
            doc.text('%', sacColX + 41, y + 3.5, { width: 22, align: 'right' });
            doc.text('Taxable', sacColX + 64, y + 3.5, { width: 42, align: 'right' });
            if (isInterState) {
                doc.text('IGST', sacColX + 108, y + 3.5, { width: sacColW - 112, align: 'right' });
            }
            else {
                doc.text('CGST', sacColX + 106, y + 3.5, { width: 35, align: 'right' });
                doc.text('SGST', sacColX + 141, y + 3.5, { width: sacColW - 145, align: 'right' });
            }
            let syRow = y + 14;
            sacRows.forEach((s) => {
                doc.font('Helvetica').fontSize(5.4).fillColor(textDark);
                doc.text(s.sac, sacColX + 3, syRow + 2, { width: 38 });
                doc.text(s.pct.toFixed(2), sacColX + 41, syRow + 2, { width: 22, align: 'right' });
                doc.text(formatCurrency(s.taxable), sacColX + 64, syRow + 2, { width: 42, align: 'right' });
                if (isInterState) {
                    doc.text(formatCurrency(s.igst), sacColX + 108, syRow + 2, { width: sacColW - 112, align: 'right' });
                }
                else {
                    doc.text(formatCurrency(s.cgst), sacColX + 106, syRow + 2, { width: 35, align: 'right' });
                    doc.text(formatCurrency(s.sgst), sacColX + 141, syRow + 2, { width: sacColW - 145, align: 'right' });
                }
                syRow += 12;
            });
            // Payment Details bar
            doc.rect(leftX, y + bankBodyH, leftPanelW, payDetH).stroke(borderDark);
            doc.font('Helvetica-Bold').fontSize(6).fillColor(headerNavy).text('Payment Details :', leftX + 5, y + bankBodyH + 4.5);
            doc.font('Helvetica').fontSize(6).fillColor(textDark).text(meta.paymentDetails || '', leftX + 66, y + bankBodyH + 4.5, { width: leftPanelW - 72, height: 10, ellipsis: true });
            // Right: 7 financial rows inside finH = 98 (14pt each)
            const beforeTax = Number(meta.subtotalBeforeTax ?? invoice.subtotal ?? (subNonGst + subTaxable));
            const addGst = Number(meta.totalGst ?? invoice.totalGst ?? (subCgst + subSgst + subIgst));
            const totalInvValue = Number(meta.totalInvoiceValue ?? invoice.grandTotal ?? (beforeTax + addGst));
            const advReceived = Number(meta.advanceReceived ?? invoice.paidAmount ?? 0);
            const roundOff = Number(meta.roundOff ?? invoice.roundOff ?? 0);
            const netPayable = Number(meta.netPayable ?? Math.max(0, totalInvValue - advReceived));
            const rcmTax = Number(meta.reverseChargeTax ?? 0);
            const finRows = [
                { label: 'Total Amount Before Tax', val: beforeTax, bold: true },
                { label: 'Add : GST', val: addGst, bold: true },
                { label: 'Total Invoice Value', val: totalInvValue, bold: true },
                { label: 'Less : Advance Received', val: advReceived },
                { label: 'Round-Off', val: roundOff },
                { label: 'Net Payable', val: netPayable, bold: true, net: true },
                { label: 'Tax Payable on Reverse Charges', val: rcmTax },
            ];
            finRows.forEach((fr, idx) => {
                const fy = y + idx * 14;
                drawTranslucentRect(doc, rightPanelX, fy, rightPanelW, 14, tintBlueGrey, fr.net ? 0.9 : 0.45, borderDark);
                doc.font(fr.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(fr.net ? 6.8 : 6.1)
                    .fillColor(fr.net ? headerNavy : textDark)
                    .text(fr.label, rightPanelX + 5, fy + 3.5, { width: 135 });
                doc.font(fr.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(fr.net ? 7.2 : 6.2)
                    .fillColor(fr.net ? mskRed : textDark)
                    .text(`INR  ${formatCurrency(fr.val)}`, rightPanelX + 135, fy + 3.5, { width: rightPanelW - 140, align: 'right' });
            });
            y += finH;
            // 8. Words & Remarks
            const netWords = numberToWordsPdf(Math.max(0, netPayable), 'INR');
            drawTranslucentRect(doc, leftX, y, contentWidth, wordsRowH, tintBlueGrey, 0.5, borderDark);
            doc.font('Helvetica-Bold').fontSize(6.2).fillColor(headerNavy).text('Net Payable In Words (INR):', leftX + 5, y + 4, { width: 105 });
            doc.font('Helvetica-Bold').fontSize(6.2).fillColor(textDark).text(netWords, leftX + 110, y + 4, { width: contentWidth - 116, height: 9, ellipsis: true });
            y += wordsRowH;
            const clrRemarks = getCleanRemarksText(invoice, meta.remarks);
            doc.font('Helvetica').fontSize(6.2);
            const clrRemTextH = clrRemarks ? doc.heightOfString(clrRemarks, { width: contentWidth - 54, lineGap: 1.0 }) : 9;
            const actualClrRemH = Math.max(remRowH, Math.ceil(clrRemTextH + 8));
            doc.rect(leftX, y, contentWidth, actualClrRemH).stroke(borderDark);
            doc.font('Helvetica-Bold').fontSize(6.2).fillColor(headerNavy).text('REMARKS:', leftX + 5, y + 4, { width: 42 });
            if (clrRemarks) {
                doc.font('Helvetica').fontSize(6.2).fillColor(textDark).text(clrRemarks, leftX + 48, y + 4, { width: contentWidth - 54, lineGap: 1.0 });
            }
            y += actualClrRemH;
            // 9. Footer (Terms & Conditions + E. & O.E. + Authorised Signatory)
            doc.rect(leftX, y, contentWidth, termsFooterH).stroke(borderDark);
            doc.font('Helvetica-Bold').fontSize(6.2).fillColor(headerNavy).text('TERMS & CONDITIONS', leftX + 5, y + 4);
            let clrTY = y + 13;
            doc.font('Helvetica').fontSize(5.5).fillColor(textMuted);
            clrTermsLines.forEach((line) => {
                doc.text(line, leftX + 5, clrTY, { width: 348, lineGap: 0.8 });
                clrTY += doc.heightOfString(line, { width: 348, lineGap: 0.8 }) + 1.4;
            });
            doc.font('Helvetica-Bold').fontSize(6.5).fillColor(textDark).text('E. & O.E.', leftX + 5, y + termsFooterH - 11);
            const sigBoxX = rightX - 180;
            doc.font('Helvetica-Bold').fontSize(6.6).fillColor(headerNavy).text(`For ${companyName}`, sigBoxX, y + 5, { width: 174, align: 'center' });
            const clrSigAsset = resolveImageAsset(settings?.signatureUrl);
            if (clrSigAsset) {
                try {
                    doc.image(clrSigAsset, sigBoxX + 47, y + 16, { fit: [80, 22], align: 'center' });
                }
                catch { }
            }
            else {
                doc.moveTo(sigBoxX + 35, y + 42).lineTo(sigBoxX + 139, y + 42).stroke(borderLight);
            }
            doc.font('Helvetica-Bold').fontSize(6.5).fillColor(textDark).text('Authorised Signatory', sigBoxX, y + 45, { width: 174, align: 'center' });
            stampPageNumbers(doc, leftX, contentWidth);
            doc.end();
        });
    }
}

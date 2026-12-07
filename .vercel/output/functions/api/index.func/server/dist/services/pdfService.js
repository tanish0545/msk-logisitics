import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import crypto from 'crypto';
import prisma from '../prisma.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// In-memory cache for static assets to eliminate redundant disk reads across PDF generations
const assetPathCache = new Map();
const assetBufferCache = new Map();
function getAssetPath(filename) {
    if (assetPathCache.has(filename)) {
        return assetPathCache.get(filename);
    }
    const candidates = [
        path.resolve(__dirname, '../../assets', filename),
        path.resolve(__dirname, '../assets', filename),
        path.resolve(process.cwd(), 'assets', filename),
        path.resolve(process.cwd(), 'server/assets', filename),
        path.resolve(process.cwd(), 'server/public/images', filename),
        path.resolve(process.cwd(), 'public/images', filename),
        path.resolve(process.cwd(), 'client/public/images', filename),
        path.resolve(process.cwd(), filename),
    ];
    for (const c of candidates) {
        if (fs.existsSync(c)) {
            assetPathCache.set(filename, c);
            return c;
        }
    }
    assetPathCache.set(filename, null);
    return null;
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
        return '-';
    const date = new Date(d);
    if (isNaN(date.getTime()))
        return '-';
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    return `${day}/${month}/${year}`;
}
function formatCurrency(n, currency = 'INR') {
    if (n === null || n === undefined || isNaN(n))
        return '0.00';
    const locale = currency === 'USD' ? 'en-US' : 'en-IN';
    return n.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
/**
 * Draw official MSK Logistic Solution watermark in the exact center of every invoice page.
 * Keeps opacity at 0.14 (14% opacity - bold, prominent corporate watermark) and 82% width.
 */
function drawPageWatermark(doc) {
    try {
        const watermarkBuf = getAssetBuffer('msk-invoice-watermark.png') ||
            getAssetBuffer('msk-logo.png');
        if (!watermarkBuf)
            return;
        const pageWidth = doc.page.width || 595.28;
        const pageHeight = doc.page.height || 841.89;
        // Logo aspect ratio is 2:1 (1024 x 512).
        // Distinctly larger (approx. 78-84% width), centered horizontally and vertically
        const wmWidth = Math.min(480, pageWidth * 0.82);
        const wmHeight = wmWidth / 2;
        const x = (pageWidth - wmWidth) / 2;
        const y = (pageHeight - wmHeight) / 2;
        doc.save();
        doc.opacity(0.05); // 5% subtle watermark: professional corporate branding without obscuring text
        doc.image(watermarkBuf, x, y, {
            width: wmWidth,
            height: wmHeight,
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
const STATUTORY_DELIVERY_NOTE = 'Please note that this document does not guarantee the delivery of the container or cargo. Delivery is contingent upon completion of customs and other statutory formalities.';
function getBaseUrl() {
    const envUrl = process.env.APP_URL || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null) || process.env.CLIENT_URL;
    if (envUrl && !envUrl.includes('logistics-rouge-omega') && !envUrl.includes('localhost')) {
        return envUrl.replace(/\/+$/, '');
    }
    return 'https://msk-logisitics.vercel.app';
}
function getDirectPdfUrl(invoice) {
    const base = getBaseUrl();
    const token = invoice.verificationToken || invoice.id;
    return `${base}/bills/${token}`;
}
function drawThreeSectionHeader(doc, settings, invoice, qrBuffer, leftX, y, contentWidth, headerBoxHeight = 68) {
    const rightX = leftX + contentWidth;
    const borderDark = '#1f2937';
    const borderLight = '#94a3b8';
    const textDark = '#0f172a';
    const textMuted = '#334155';
    // Outer header frame
    doc.rect(leftX, y, contentWidth, headerBoxHeight).stroke(borderDark);
    // A. Left Corner: Both Logos Together (MSK Logo & ISO 9001:2015 Logo)
    const leftBoxWidth = 114;
    doc.rect(leftX, y, leftBoxWidth, headerBoxHeight).stroke(borderLight);
    const mskLogoPath = getAssetPath('msk-logo.png');
    const isoLogoPath = getAssetPath('iso-logo.png');
    if (mskLogoPath) {
        try {
            doc.image(mskLogoPath, leftX + 4, y + 6, {
                fit: [54, 44],
                align: 'center',
                valign: 'center',
            });
        }
        catch { }
    }
    if (isoLogoPath) {
        try {
            doc.image(isoLogoPath, leftX + 60, y + 6, {
                fit: [48, 44],
                align: 'center',
                valign: 'center',
            });
        }
        catch { }
    }
    doc.font('Helvetica-Bold').fontSize(4.8).fillColor(textDark)
        .text('ISO 9001:2015 CERTIFIED', leftX + 2, y + 54, { width: leftBoxWidth - 4, align: 'center' });
    // B. Center: Company Heading & Details
    const qrBoxWidth = 84;
    const centerX = leftX + leftBoxWidth;
    const centerWidth = contentWidth - leftBoxWidth - qrBoxWidth;
    doc.font('Helvetica-Bold').fontSize(13.5).fillColor(textDark)
        .text(settings?.companyName || 'MSK LOGISTIC SOLUTION', centerX, y + 6, {
        width: centerWidth,
        align: 'center',
    });
    doc.font('Helvetica').fontSize(7.2).fillColor(textMuted)
        .text('OFFICE NO-A-428, 4th FLOOR, BALAJI BHAWAN, PLOT NO-42A, SECTOR 11, CBD BELAPUR, NAVI MUMBAI 400 614.', centerX, y + 23, { width: centerWidth, align: 'center' });
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark)
        .text(`TAN NO: ${settings?.tan || 'PNES72845D'}   PAN NO: ${settings?.pan || 'AXWPK4562G'}   GST NO: ${settings?.gstin || '27AXWPK4562G1ZX'}`, centerX, y + 36, { width: centerWidth, align: 'center' });
    doc.font('Helvetica').fontSize(7.2).fillColor(textMuted)
        .text(`Email id : ${settings?.email || 'accounts@msklogisticsolution.com'}   Mob No. ${settings?.phone || '+91 8104592823'}`, centerX, y + 49, { width: centerWidth, align: 'center' });
    // C. Right Corner: Clearly defined QR Code Box (direct PDF endpoint)
    const qrX = rightX - qrBoxWidth;
    doc.rect(qrX, y, qrBoxWidth, headerBoxHeight).stroke(borderLight);
    doc.font('Helvetica-Bold').fontSize(5.2).fillColor(textDark)
        .text('Scan to Open Bill PDF', qrX + 2, y + 4, { width: qrBoxWidth - 4, align: 'center' });
    if (qrBuffer) {
        try {
            doc.image(qrBuffer, qrX + (qrBoxWidth - 46) / 2, y + 13, {
                fit: [46, 46],
                align: 'center',
                valign: 'center',
            });
        }
        catch { }
    }
    doc.font('Helvetica').fontSize(4.6).fillColor(textMuted)
        .text('Direct PDF Access', qrX + 2, y + 59, { width: qrBoxWidth - 4, align: 'center' });
    return y + headerBoxHeight;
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
                    containers: true,
                    items: true,
                },
            });
            if (!invoice) {
                throw new Error(`Invoice with ID ${invoiceOrId} not found`);
            }
        }
        else {
            invoice = invoiceOrId;
        }
        const settings = providedSettings || (await prisma.companySettings.findUnique({ where: { id: 'default' } }));
        if (invoice.billType === 'CREDIT_NOTE') {
            return PDFService.generateCreditNotePDF(invoice, settings);
        }
        if (invoice.billType === 'HT_BILL' || invoice.billType === 'PROFORMA') {
            return PDFService.generateHtBillPDF(invoice, settings);
        }
        if (invoice.billType === 'EMPTY_CONTAINER') {
            return PDFService.generateEmptyContainerPDF(invoice, settings);
        }
        if (invoice.billType === 'FORWARDING') {
            return PDFService.generateForwardingBillPDF(invoice, settings);
        }
        // Extract templateId from options, invoice, notes tag, or default
        let templateId = 'format-1';
        if (options.templateId && ['format-1', 'format-2', 'format-3', 'format-4', 'format-5'].includes(options.templateId)) {
            templateId = options.templateId;
        }
        else if (invoice.templateId && ['format-1', 'format-2', 'format-3', 'format-4', 'format-5'].includes(invoice.templateId)) {
            templateId = invoice.templateId;
        }
        else if (invoice.notes && invoice.notes.includes('[TEMPLATE:')) {
            const match = invoice.notes.match(/\[TEMPLATE:(format-[1-5])\]/);
            if (match)
                templateId = match[1];
        }
        if (!invoice.verificationToken && invoice.id) {
            try {
                const token = 'vfy_' + crypto.randomBytes(16).toString('hex');
                await prisma.invoice.update({
                    where: { id: invoice.id },
                    data: { verificationToken: token },
                });
                invoice.verificationToken = token;
            }
            catch (e) {
                // continue
            }
        }
        const verifyUrl = getDirectPdfUrl(invoice);
        let qrBuffer = null;
        try {
            qrBuffer = await QRCode.toBuffer(verifyUrl, {
                width: 140,
                margin: 1,
                color: { dark: '#0f172a', light: '#ffffff' },
                errorCorrectionLevel: 'M',
            });
        }
        catch (e) {
            console.error('Failed to generate QR buffer for Tax Invoice PDF:', e);
        }
        return new Promise((resolve, reject) => {
            const doc = new PDFDocument({
                size: 'A4',
                margin: 20,
                compress: false,
                info: {
                    Title: `Tax Invoice - ${invoice.invoiceNumber}`,
                    Author: settings?.companyName || 'MSK LOGISTIC SOLUTION',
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
            const leftX = 24;
            const contentWidth = 547;
            const rightX = leftX + contentWidth; // 571
            const borderDark = '#1f2937';
            const borderTable = '#475569';
            const borderLight = '#94a3b8';
            const fillHeader = '#e2e8f0';
            const fillSubHeader = '#f1f5f9';
            const textDark = '#0f172a';
            const textMuted = '#334155';
            const mskRed = '#dc2626';
            let y = 22;
            // Outer bounding box for A4 sheet styling (matching Image 3 frame)
            const pageTopY = y;
            // ==========================================
            // 1. TOP HEADER (THREE-SECTION: LOGOS, COMPANY DETAILS, QR CODE)
            // ==========================================
            const headerBoxHeight = 68;
            y = drawThreeSectionHeader(doc, settings, invoice, qrBuffer, leftX, y, contentWidth, headerBoxHeight);
            // ==========================================
            // 2. INVOICE TITLE BANNER (Solid Dark Bar)
            // ==========================================
            const bannerHeight = 17;
            doc.rect(leftX, y, contentWidth, bannerHeight).fill('#1f2937');
            doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#ffffff')
                .text(settings?.invoiceTitle || 'TAX INVOICE (EXPORT STUFFING CONTAINER)', leftX, y + 4.5, {
                width: contentWidth,
                align: 'center',
            });
            y += bannerHeight;
            // ==========================================
            // 3. INVOICE NO & INVOICE DATE ROW
            // ==========================================
            const invNoHeight = 16;
            doc.rect(leftX, y, contentWidth, invNoHeight).stroke(borderDark);
            doc.font('Helvetica-Bold').fontSize(8).fillColor(textDark)
                .text(`Invoice No: ${invoice.invoiceNumber}`, leftX + 6, y + 4);
            doc.font('Helvetica-Bold').fontSize(8).fillColor(textDark)
                .text(`Invoice Date: ${formatDate(invoice.invoiceDate)}`, rightX - 220, y + 4, {
                width: 214,
                align: 'right',
            });
            y += invNoHeight;
            // ==========================================
            // 4. DETAILS OF RECEIVER (BILLED TO) & CONSIGNEE (SHIPPED TO)
            // ==========================================
            const halfWidth = contentWidth / 2; // 273.5
            const midX = leftX + halfWidth;
            // Header row for Receiver & Consignee
            const partyHeaderH = 14;
            doc.rect(leftX, y, halfWidth, partyHeaderH).fillAndStroke(fillHeader, borderDark);
            doc.rect(midX, y, halfWidth, partyHeaderH).fillAndStroke(fillHeader, borderDark);
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark)
                .text('Details of Receiver / Billed to', leftX, y + 3.5, { width: halfWidth, align: 'center' });
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark)
                .text('Details of Consignee / Shipped to', midX, y + 3.5, { width: halfWidth, align: 'center' });
            y += partyHeaderH;
            // Content Box for Receiver & Consignee
            const partyContentH = 56;
            doc.rect(leftX, y, halfWidth, partyContentH).stroke(borderDark);
            doc.rect(midX, y, halfWidth, partyContentH).stroke(borderDark);
            // Receiver (Left)
            doc.font('Helvetica-Bold').fontSize(7).fillColor(textDark).text('Name:', leftX + 6, y + 4, { width: 45 });
            doc.font('Helvetica').fontSize(7).fillColor(textDark).text(invoice.billToName || '-', leftX + 54, y + 4, { width: halfWidth - 60, height: 10 });
            doc.font('Helvetica-Bold').fontSize(7).text('Address:', leftX + 6, y + 16, { width: 45 });
            doc.font('Helvetica').fontSize(6.5).text(invoice.billToAddress || '-', leftX + 54, y + 16, { width: halfWidth - 60, height: 16 });
            doc.font('Helvetica-Bold').fontSize(7).text('GSTIN:', leftX + 6, y + 32, { width: 45 });
            doc.font('Helvetica-Bold').fontSize(7).text(invoice.billToGstin || '-', leftX + 54, y + 32);
            doc.font('Helvetica-Bold').fontSize(7).text('State:', leftX + 6, y + 43, { width: 35 });
            doc.font('Helvetica').fontSize(7).text(invoice.billToState || '-', leftX + 44, y + 43, { width: 90 });
            doc.font('Helvetica-Bold').fontSize(7).text(`State Code:`, leftX + 140, y + 43);
            doc.font('Helvetica').fontSize(7).text(invoice.billToStateCode || '-', leftX + 195, y + 43);
            // Consignee (Right)
            doc.font('Helvetica-Bold').fontSize(7).fillColor(textDark).text('Name:', midX + 6, y + 4, { width: 45 });
            doc.font('Helvetica').fontSize(7).fillColor(textDark).text(invoice.consigneeName || invoice.exporter?.name || '-', midX + 54, y + 4, { width: halfWidth - 60, height: 10 });
            doc.font('Helvetica-Bold').fontSize(7).text('Address:', midX + 6, y + 16, { width: 45 });
            doc.font('Helvetica').fontSize(6.5).text(invoice.consigneeAddress || invoice.exporter?.address || '-', midX + 54, y + 16, { width: halfWidth - 60, height: 16 });
            doc.font('Helvetica-Bold').fontSize(7).text('GSTIN:', midX + 6, y + 32, { width: 45 });
            doc.font('Helvetica').fontSize(7).text(invoice.exporter?.gstin || '-', midX + 54, y + 32);
            doc.font('Helvetica-Bold').fontSize(7).text('State:', midX + 6, y + 43, { width: 35 });
            doc.font('Helvetica').fontSize(7).text(invoice.exporter?.state || '-', midX + 44, y + 43);
            y += partyContentH;
            // ==========================================
            // 5. EXPORTER NAME & S/BILL NO ROW
            // ==========================================
            const expRowH = 15;
            doc.rect(leftX, y, contentWidth, expRowH).stroke(borderDark);
            doc.moveTo(midX, y).lineTo(midX, y + expRowH).stroke(borderDark);
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark)
                .text('EXPORTER NAME : ', leftX + 6, y + 4);
            doc.font('Helvetica').fontSize(7.5)
                .text(invoice.exporter?.name || invoice.consigneeName || '-', leftX + 90, y + 4, { width: halfWidth - 95 });
            doc.font('Helvetica-Bold').fontSize(7.5)
                .text('S/BILL NO : ', midX + 6, y + 4);
            doc.font('Helvetica').fontSize(7.5)
                .text(invoice.sbNumbers || '-', midX + 62, y + 4, { width: halfWidth - 68 });
            y += expRowH;
            // ==========================================
            // 6. CONTAINER OPERATIONAL DETAILS TABLE (EXACT 9 COLUMNS FROM IMAGE 3)
            // ==========================================
            // Image 3 Columns:
            // SR NO (26) | CONTAINER NO (88) | SIZE (42) | TYPE (36) | EMPTY GROUND (DAYS) (65) | LOADED GROUND DAYS (65) | H & T CHARGES (72) | LOGISTICS CHARGES (75) | EMPTY TRANSPORTATION (78)
            // Sum = 26 + 88 + 42 + 36 + 65 + 65 + 72 + 75 + 78 = 547 pt
            const contColWidths = [26, 88, 42, 36, 65, 65, 72, 75, 78];
            const contColHeaders = [
                'SR NO',
                'CONTAINER NO',
                'SIZE',
                'TYPE',
                'EMPTY GROUND\n(DAYS)',
                'LOADED GROUND\nDAYS',
                'H & T\nCHARGES',
                'LOGISTICS\nCHARGES',
                'EMPTY\nTRANSPORTATION',
            ];
            const contHeaderH = 18;
            doc.rect(leftX, y, contentWidth, contHeaderH).fillAndStroke(fillHeader, borderDark);
            let cx = leftX;
            for (let i = 0; i < contColWidths.length; i++) {
                const w = contColWidths[i];
                if (i > 0)
                    doc.moveTo(cx, y).lineTo(cx, y + contHeaderH).stroke(borderTable);
                doc.font('Helvetica-Bold').fontSize(5.6).fillColor(textDark)
                    .text(contColHeaders[i], cx, y + 3, { width: w, align: 'center', lineGap: 1 });
                cx += w;
            }
            y += contHeaderH;
            // Container Rows
            const contRowH = 16;
            const containersToRender = (invoice.containers && invoice.containers.length > 0)
                ? invoice.containers
                : [
                    {
                        containerNumber: 'TGBU3802319',
                        size: '40 FT HC',
                        type: 'DRY',
                        emptyGroundDays: 3,
                        loadedGroundDays: 2,
                        htCharges: 0,
                        logisticsCharges: 0,
                        emptyTransportCharges: 0,
                    },
                ];
            containersToRender.forEach((c, idx) => {
                doc.rect(leftX, y, contentWidth, contRowH).stroke(borderDark);
                cx = leftX;
                const rowValues = [
                    String(idx + 1),
                    c.containerNumber || '-',
                    c.size || '40 FT HC',
                    c.type || 'DRY',
                    String(c.emptyGroundDays ?? '-'),
                    String(c.loadedGroundDays ?? '-'),
                    c.htCharges > 0 ? formatCurrency(c.htCharges, invoice.currency) : '-',
                    c.logisticsCharges > 0 ? formatCurrency(c.logisticsCharges, invoice.currency) : '-',
                    c.emptyTransportCharges > 0 ? formatCurrency(c.emptyTransportCharges, invoice.currency) : '-',
                ];
                for (let i = 0; i < contColWidths.length; i++) {
                    const w = contColWidths[i];
                    if (i > 0)
                        doc.moveTo(cx, y).lineTo(cx, y + contRowH).stroke(borderTable);
                    const val = rowValues[i];
                    const isNum = i >= 6;
                    doc.font(i === 1 ? 'Helvetica-Bold' : 'Helvetica').fontSize(6.5).fillColor(textDark)
                        .text(val, cx + (isNum ? 0 : 2), y + 4.5, {
                        width: isNum ? w - 4 : w - 4,
                        align: isNum ? 'right' : 'center',
                    });
                    cx += w;
                }
                y += contRowH;
            });
            // Distinct Section Divider Bar between Container Operational Details and Line Item Charges
            const tableSpacing = 4;
            doc.rect(leftX, y, contentWidth, tableSpacing).fillAndStroke('#f1f5f9', borderDark);
            y += tableSpacing;
            // ==========================================
            // 7. CHARGES / LINE ITEMS TABLE (EXACT 7 COLUMNS FROM IMAGE 3)
            // ==========================================
            // Image 3 Columns:
            // Sr (26) | Description (235) | HSN/SAC (55) | Qty (33) | Rate (₹) (66) | Amount (₹) (66) | Taxable (₹) (66)
            // Sum = 26 + 235 + 55 + 33 + 66 + 66 + 66 = 547 pt
            const sym = invoice.currency === 'USD' ? '($)' : '(₹)';
            const itemColWidths = [26, 235, 55, 33, 66, 66, 66];
            const itemColHeaders = [
                'Sr',
                'Description',
                'HSN/SAC',
                'Qty',
                `Rate ${sym}`,
                `Amount ${sym}`,
                `Taxable ${sym}`,
            ];
            const itemHeaderH = 16;
            doc.rect(leftX, y, contentWidth, itemHeaderH).fillAndStroke(fillHeader, borderDark);
            let ix = leftX;
            for (let i = 0; i < itemColWidths.length; i++) {
                const w = itemColWidths[i];
                if (i > 0)
                    doc.moveTo(ix, y).lineTo(ix, y + itemHeaderH).stroke(borderTable);
                const align = i === 1 ? 'left' : (i >= 4 ? 'right' : 'center');
                const textPad = i === 1 ? 5 : (i >= 4 ? 4 : 0);
                doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textDark)
                    .text(itemColHeaders[i], ix + (i === 1 ? textPad : 0), y + 4.5, {
                    width: i === 1 ? w - textPad : (i >= 4 ? w - textPad : w),
                    align,
                });
                ix += w;
            }
            y += itemHeaderH;
            // Line Item Rows
            const itemsToRender = (invoice.items && invoice.items.length > 0)
                ? invoice.items
                : [
                    {
                        srNo: 1,
                        description: 'Logistics and Handling Charges',
                        hsnSacCode: '996719',
                        quantity: 1,
                        rate: invoice.subtotal || 0,
                        amount: invoice.subtotal || 0,
                        taxableValue: invoice.taxableAmount || 0,
                    },
                ];
            itemsToRender.forEach((item, idx) => {
                const desc = item.description || '-';
                const itemRowH = desc.length > 45 ? 20 : 16;
                doc.rect(leftX, y, contentWidth, itemRowH).stroke(borderDark);
                ix = leftX;
                const lineQty = Number(item.quantity || 1);
                const lineRate = Number(item.rate || 0);
                const lineAmt = item.amount !== undefined ? Number(item.amount) : lineQty * lineRate;
                const lineTaxable = item.taxableValue !== undefined ? Number(item.taxableValue) : Math.max(0, lineAmt - Number(item.discount || 0));
                const itemValues = [
                    String(item.srNo || idx + 1),
                    desc,
                    item.hsnSacCode || '-',
                    String(lineQty),
                    formatCurrency(lineRate, invoice.currency),
                    formatCurrency(lineAmt, invoice.currency),
                    formatCurrency(lineTaxable, invoice.currency),
                ];
                for (let i = 0; i < itemColWidths.length; i++) {
                    const w = itemColWidths[i];
                    if (i > 0)
                        doc.moveTo(ix, y).lineTo(ix, y + itemRowH).stroke(borderTable);
                    const val = itemValues[i];
                    const align = i === 1 ? 'left' : (i >= 4 ? 'right' : 'center');
                    const isBold = i === 1 || i === 6;
                    const textY = (itemRowH > 16 && i !== 1) ? y + 6.5 : y + 4;
                    doc.font(isBold ? 'Helvetica-Bold' : 'Helvetica').fontSize(6.8).fillColor(textDark)
                        .text(val, ix + (i === 1 ? 5 : (align === 'right' ? 0 : 2)), textY, {
                        width: i === 1 ? w - 8 : (align === 'right' ? w - 4 : w - 4),
                        align,
                        lineGap: 1.2,
                    });
                    ix += w;
                }
                y += itemRowH;
            });
            // ==========================================
            // 8. BOTTOM SUMMARY SECTION (SPLIT LEFT & RIGHT - EXACT MATCH TO IMAGE 3)
            // ==========================================
            const bottomSplitX = leftX + 315; // Left width: 315, Right width: 232
            const bottomBoxHeight = 125;
            doc.rect(leftX, y, contentWidth, bottomBoxHeight).stroke(borderDark);
            doc.moveTo(bottomSplitX, y).lineTo(bottomSplitX, y + bottomBoxHeight).stroke(borderDark);
            // --- LEFT SIDE: Amount in Words & Banking Details ---
            const leftPadX = leftX + 8;
            const leftInnerWidth = 300;
            doc.font('Helvetica').fontSize(7).fillColor(textDark)
                .text('Total invoice amount in words:', leftPadX, y + 6);
            const defaultWords = invoice.currency === 'USD' ? 'US Dollars Zero Only' : 'INR Zero Only';
            let wordsText = (invoice.amountInWords || defaultWords).toUpperCase();
            if (!wordsText.endsWith('ONLY')) {
                wordsText = `${wordsText} ONLY ONLY`;
            }
            else if (!wordsText.endsWith('ONLY ONLY')) {
                wordsText = `${wordsText} ONLY`;
            }
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark)
                .text(wordsText, leftPadX, y + 17, { width: leftInnerWidth, lineGap: 1.5 });
            // Banking Details Box
            const bankTopY = y + 40;
            doc.moveTo(leftX, bankTopY - 4).lineTo(bottomSplitX, bankTopY - 4).stroke(borderLight);
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark)
                .text('OUR BANKING DETAILS:', leftPadX, bankTopY);
            const bankLabelW = 68;
            const bankValX = leftPadX + bankLabelW;
            const bankValW = 158;
            let by = bankTopY + 12;
            const bankLineGap = 12;
            // Line 1: Company name
            doc.font('Helvetica').fontSize(7).fillColor(textDark).text('Company name :', leftPadX, by);
            doc.font('Helvetica-Bold').fontSize(7).text(settings?.bankAccountName || settings?.companyName || 'MSK LOGISTIC SOLUTION', bankValX, by, { width: bankValW });
            by += bankLineGap;
            // Line 2: A/C Number
            doc.font('Helvetica').fontSize(7).text('A/C Number :', leftPadX, by);
            doc.font('Helvetica-Bold').fontSize(7).text(settings?.bankAccountNo || '574005000006', bankValX, by, { width: bankValW });
            by += bankLineGap;
            // Line 3: Bank Name
            doc.font('Helvetica').fontSize(7).text('Bank Name :', leftPadX, by);
            doc.font('Helvetica-Bold').fontSize(7).text(settings?.bankName || 'ICICI Bank', bankValX, by, { width: bankValW });
            by += bankLineGap;
            // Line 4: Branch Name
            doc.font('Helvetica').fontSize(7).text('Branch Name :', leftPadX, by);
            doc.font('Helvetica').fontSize(7).text(settings?.bankBranch || 'Dronagiri Node (Nhava Sheva)', bankValX, by, { width: bankValW });
            by += bankLineGap;
            // Line 5: IFSC Code
            doc.font('Helvetica').fontSize(7).text('IFSC Code :', leftPadX, by);
            doc.font('Helvetica-Bold').fontSize(7).text(settings?.bankIfsc || 'ICIC0005740', bankValX, by, { width: bankValW });
            // Scan to Verify QR Code inside Banking Section
            const qrBoxSize = 62;
            const qrBoxX = bottomSplitX - qrBoxSize - 8;
            const qrBoxY = bankTopY;
            if (qrBuffer) {
                try {
                    doc.rect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize).stroke(borderLight);
                    doc.image(qrBuffer, qrBoxX + 2, qrBoxY + 2, { width: qrBoxSize - 4, height: qrBoxSize - 4 });
                    doc.font('Helvetica-Bold').fontSize(4.8).fillColor(textDark)
                        .text('Scan to Open Bill PDF', qrBoxX, qrBoxY + qrBoxSize + 2, { width: qrBoxSize, align: 'center' });
                    if (invoice.verificationToken) {
                        doc.font('Helvetica').fontSize(4.2).fillColor(textMuted)
                            .text(`Ref: ${invoice.verificationToken.slice(0, 10).toUpperCase()}`, qrBoxX, qrBoxY + qrBoxSize + 8, { width: qrBoxSize, align: 'center' });
                    }
                }
                catch (e) {
                    // ignore
                }
            }
            // --- RIGHT SIDE: Tax Summary & Authorized Signatory ---
            const rightPadX = bottomSplitX + 8;
            const rightInnerWidth = rightX - bottomSplitX - 16;
            let ry = y + 6;
            const currencyPrefix = invoice.currency === 'USD' ? '$' : '₹';
            // Total Before Tax
            doc.font('Helvetica').fontSize(7.5).fillColor(textDark)
                .text('Total Before Tax:', rightPadX, ry);
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark)
                .text(`${currencyPrefix} ${formatCurrency(invoice.taxableAmount, invoice.currency)}`, rightPadX, ry, {
                width: rightInnerWidth,
                align: 'right',
            });
            ry += 16;
            // Taxes: IGST or CGST/SGST
            if (invoice.isInterState) {
                doc.font('Helvetica').fontSize(7.5).fillColor('#7c3aed') // Violet/Purple as seen in Image 3
                    .text(`Add: IGST (${invoice.igstRate || 18}%):`, rightPadX, ry);
                doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#7c3aed')
                    .text(`${currencyPrefix} ${formatCurrency(invoice.igstAmount, invoice.currency)}`, rightPadX, ry, {
                    width: rightInnerWidth,
                    align: 'right',
                });
                ry += 16;
            }
            else {
                doc.font('Helvetica').fontSize(7.5).fillColor('#7c3aed')
                    .text(`Add: CGST (${invoice.cgstRate || 9}%):`, rightPadX, ry);
                doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#7c3aed')
                    .text(`${currencyPrefix} ${formatCurrency(invoice.cgstAmount, invoice.currency)}`, rightPadX, ry, {
                    width: rightInnerWidth,
                    align: 'right',
                });
                ry += 13;
                doc.font('Helvetica').fontSize(7.5).fillColor('#7c3aed')
                    .text(`Add: SGST (${invoice.sgstRate || 9}%):`, rightPadX, ry);
                doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#7c3aed')
                    .text(`${currencyPrefix} ${formatCurrency(invoice.sgstAmount, invoice.currency)}`, rightPadX, ry, {
                    width: rightInnerWidth,
                    align: 'right',
                });
                ry += 15;
            }
            // TOTAL AFTER TAX (Bold Crimson Red in Image 3!)
            const grandTotalY = ry;
            doc.moveTo(bottomSplitX, grandTotalY - 3).lineTo(rightX, grandTotalY - 3).stroke(borderLight);
            doc.font('Helvetica-Bold').fontSize(8.5).fillColor(textDark)
                .text('TOTAL AFTER TAX:', rightPadX, grandTotalY + 3);
            doc.font('Helvetica-Bold').fontSize(8.5).fillColor(mskRed)
                .text(`${currencyPrefix} ${formatCurrency(invoice.grandTotal, invoice.currency)}`, rightPadX, grandTotalY + 3, {
                width: rightInnerWidth,
                align: 'right',
            });
            // Signatory Section
            const signatoryDividerY = grandTotalY + 18;
            doc.moveTo(bottomSplitX, signatoryDividerY).lineTo(rightX, signatoryDividerY).stroke(borderTable);
            const signY = signatoryDividerY + 4;
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark)
                .text(settings?.companyName || 'MSK LOGISTIC SOLUTION', bottomSplitX, signY, {
                width: rightX - bottomSplitX,
                align: 'center',
            });
            // Signature/Stamp space
            if (settings?.signatureUrl && fs.existsSync(settings.signatureUrl)) {
                try {
                    doc.image(settings.signatureUrl, bottomSplitX + (rightX - bottomSplitX - 80) / 2, signY + 12, {
                        fit: [80, 26],
                        align: 'center',
                    });
                }
                catch (e) {
                    // ignore
                }
            }
            doc.font('Helvetica').fontSize(7).fillColor(textMuted)
                .text('Authorized Signatory', bottomSplitX, signY + 38, {
                width: rightX - bottomSplitX,
                align: 'center',
            });
            // Statutory Terms & Conditions Notice
            const termsBoxY = y + bottomBoxHeight + 3;
            doc.rect(leftX, termsBoxY, contentWidth, 22).stroke(borderLight);
            doc.font('Helvetica-Bold').fontSize(5.8).fillColor(textDark)
                .text('Statutory Delivery Notice: ', leftX + 6, termsBoxY + 3, { continued: true })
                .font('Helvetica').fillColor(textMuted).text(STATUTORY_DELIVERY_NOTE, { continued: false });
            // Finalize PDF Document
            doc.end();
        });
    }
    /**
     * Generate A4 Credit Note PDF buffer with QR verification code
     * Exactly matching the Credit Note layout format
     */
    static async generateCreditNotePDF(invoice, settings) {
        const verifyUrl = getDirectPdfUrl(invoice);
        let qrBuffer = null;
        try {
            qrBuffer = await QRCode.toBuffer(verifyUrl, {
                width: 140,
                margin: 1,
                color: {
                    dark: '#0f172a',
                    light: '#ffffff',
                },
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
                compress: false,
                info: {
                    Title: `Credit Note - ${invoice.invoiceNumber}`,
                    Author: settings?.companyName || 'MSK LOGISTIC SOLUTION',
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
            const leftX = 24;
            const contentWidth = 547;
            const rightX = leftX + contentWidth; // 571
            const borderDark = '#1e293b';
            const borderTable = '#475569';
            const borderLight = '#94a3b8';
            const fillHeader = '#1e293b';
            const fillSubHeader = '#f8fafc';
            const textDark = '#0f172a';
            const textMuted = '#475569';
            const mskRed = '#dc2626';
            let y = 22;
            // ==========================================
            // 1. TOP HEADER (THREE-SECTION: LOGOS, COMPANY DETAILS, QR CODE)
            // ==========================================
            const headerBoxHeight = 68;
            y = drawThreeSectionHeader(doc, settings, invoice, qrBuffer, leftX, y, contentWidth, headerBoxHeight);
            // ==========================================
            // 2. DOCUMENT TITLE BANNER: CREDIT NOTE
            // ==========================================
            const titleBannerHeight = 22;
            doc.rect(leftX, y, contentWidth, titleBannerHeight).fill(fillHeader).stroke(borderDark);
            doc.font('Helvetica-Bold').fontSize(10).fillColor('#ffffff')
                .text('CREDIT NOTE (CREDIT ADJUSTMENT INVOICE)', leftX, y + 6, {
                width: contentWidth,
                align: 'center',
            });
            y += titleBannerHeight;
            // ==========================================
            // 3. CREDIT NOTE INFORMATION GRID (4 COLUMNS x 2 ROWS)
            // ==========================================
            const gridRowH = 17;
            const gridTotalH = gridRowH * 2;
            const colW1 = 136;
            const colW2 = 136;
            const colW3 = 137;
            const colW4 = 138;
            doc.rect(leftX, y, contentWidth, gridTotalH).stroke(borderDark);
            doc.moveTo(leftX, y + gridRowH).lineTo(rightX, y + gridRowH).stroke(borderLight);
            const v1 = leftX + colW1;
            const v2 = v1 + colW2;
            const v3 = v2 + colW3;
            doc.moveTo(v1, y).lineTo(v1, y + gridTotalH).stroke(borderLight);
            doc.moveTo(v2, y).lineTo(v2, y + gridTotalH).stroke(borderLight);
            doc.moveTo(v3, y).lineTo(v3, y + gridTotalH).stroke(borderLight);
            // Row 1
            doc.font('Helvetica').fontSize(6.8).fillColor(textMuted).text('Credit Note No:', leftX + 4, y + 2.5);
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(mskRed).text(invoice.invoiceNumber || '-', leftX + 4, y + 8.5);
            doc.font('Helvetica').fontSize(6.8).fillColor(textMuted).text('Date of Issue:', v1 + 4, y + 2.5);
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark).text(formatDate(invoice.issueDate), v1 + 4, y + 8.5);
            doc.font('Helvetica').fontSize(6.8).fillColor(textMuted).text('Original Invoice No:', v2 + 4, y + 2.5);
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark).text(invoice.originalInvoiceNumber || '-', v2 + 4, y + 8.5);
            doc.font('Helvetica').fontSize(6.8).fillColor(textMuted).text('Original Invoice Date:', v3 + 4, y + 2.5);
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark).text(formatDate(invoice.originalInvoiceDate), v3 + 4, y + 8.5);
            // Row 2
            const r2Y = y + gridRowH;
            doc.font('Helvetica').fontSize(6.8).fillColor(textMuted).text('Place of Supply:', leftX + 4, r2Y + 2.5);
            doc.font('Helvetica-Bold').fontSize(7.2).fillColor(textDark).text(invoice.placeOfSupply || 'Maharashtra (27)', leftX + 4, r2Y + 8.5);
            doc.font('Helvetica').fontSize(6.8).fillColor(textMuted).text('Currency:', v1 + 4, r2Y + 2.5);
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark).text(invoice.currency || 'INR', v1 + 4, r2Y + 8.5);
            doc.font('Helvetica').fontSize(6.8).fillColor(textMuted).text('Reason for Credit:', v2 + 4, r2Y + 2.5);
            doc.font('Helvetica-Bold').fontSize(7.2).fillColor(textDark).text(invoice.reasonForCredit || 'Service Charge Adjustment', v2 + 4, r2Y + 8.5, { width: colW3 - 8 });
            doc.font('Helvetica').fontSize(6.8).fillColor(textMuted).text('Status:', v3 + 4, r2Y + 2.5);
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#16a34a').text((invoice.status || 'FINAL').toUpperCase(), v3 + 4, r2Y + 8.5);
            y += gridTotalH;
            // ==========================================
            // 4. RECIPIENT DETAILS (FULL-WIDTH - NO SHIPMENT REFERENCE)
            // ==========================================
            const partyBoxH = 56;
            doc.rect(leftX, y, contentWidth, partyBoxH).stroke(borderDark);
            // Section Subheader
            const subHeaderH = 15;
            doc.rect(leftX, y, contentWidth, subHeaderH).fill(fillSubHeader).stroke(borderLight);
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark)
                .text('BILL TO (RECIPIENT CUSTOMER)', leftX + 8, y + 4);
            // Recipient details across full width
            const party = invoice.party;
            const billY = y + subHeaderH + 4;
            const col1W = 280;
            const col2X = leftX + 295;
            const col2W = rightX - col2X - 8;
            doc.font('Helvetica-Bold').fontSize(8.5).fillColor(textDark)
                .text(party?.name || invoice.billToName || 'RECIPIENT PARTY', leftX + 8, billY, { width: col1W });
            doc.font('Helvetica').fontSize(7).fillColor(textMuted)
                .text(party?.address || invoice.billToAddress || '-', leftX + 8, billY + 12, { width: col1W, lineGap: 1 });
            doc.font('Helvetica').fontSize(6.8).fillColor(textMuted)
                .text(`City: ${party?.city || '-'} | Pincode: ${party?.pincode || '-'}`, leftX + 8, billY + 25);
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark)
                .text(`GSTIN: ${party?.gstin || invoice.billToGstin || 'URP'}`, col2X, billY);
            if (party?.pan) {
                doc.font('Helvetica-Bold').fontSize(7).fillColor(textDark)
                    .text(`PAN: ${party.pan}`, col2X, billY + 12);
            }
            doc.font('Helvetica').fontSize(7).fillColor(textMuted)
                .text(`State: ${party?.state || invoice.billToState || 'Maharashtra'} (${party?.stateCode || invoice.billToStateCode || '27'})`, col2X, billY + 24);
            y += partyBoxH;
            // ==========================================
            // 5. CREDIT ADJUSTMENT TABLE (6 COLUMNS WITH CHARCOAL HEADER)
            // ==========================================
            const tableHeaderH = 18;
            const colWidths = [28, 110, 204, 65, 40, 100]; // sum = 547
            const colAligns = ['center', 'left', 'left', 'right', 'center', 'right'];
            const headers = [
                'SR.',
                'CONTAINER NO. & SIZE',
                'DESCRIPTION OF SERVICE ADJUSTMENT',
                'RATE (INR)',
                'QTY',
                'CREDIT VALUE (INR)',
            ];
            doc.rect(leftX, y, contentWidth, tableHeaderH).fill(fillHeader).stroke(borderDark);
            let hx = leftX;
            for (let i = 0; i < headers.length; i++) {
                const w = colWidths[i];
                if (i > 0) {
                    doc.moveTo(hx, y).lineTo(hx, y + tableHeaderH).stroke(borderTable);
                }
                doc.font('Helvetica-Bold').fontSize(6.5).fillColor('#ffffff')
                    .text(headers[i], hx + (colAligns[i] === 'center' ? 0 : 4), y + 5.5, {
                    width: colAligns[i] === 'center' ? w : w - 8,
                    align: colAligns[i],
                });
                hx += w;
            }
            y += tableHeaderH;
            // Line items
            const items = (invoice.items && invoice.items.length > 0) ? invoice.items : [
                {
                    containerNumber: invoice.containers?.[0]?.containerNumber || '-',
                    containerSize: invoice.containers?.[0]?.containerSize || '40ft',
                    description: invoice.notes || 'Service Adjustment on Original Invoice',
                    rate: invoice.taxableAmount || invoice.subtotal || 0,
                    quantity: 1,
                    amount: invoice.taxableAmount || invoice.subtotal || 0,
                }
            ];
            const itemRowH = 20;
            items.forEach((item, idx) => {
                const rowBg = idx % 2 === 0 ? '#ffffff' : '#fcfcfc';
                doc.rect(leftX, y, contentWidth, itemRowH).fill(rowBg).stroke(borderLight);
                let rx = leftX;
                for (let i = 0; i < colWidths.length; i++) {
                    const w = colWidths[i];
                    if (i > 0) {
                        doc.moveTo(rx, y).lineTo(rx, y + itemRowH).stroke(borderLight);
                    }
                    let val = '';
                    if (i === 0)
                        val = String(idx + 1);
                    else if (i === 1) {
                        const cNum = item.containerNumber || invoice.containers?.[idx]?.containerNumber || '-';
                        const cSize = item.containerSize || invoice.containers?.[idx]?.containerSize || '';
                        val = cSize ? `${cNum} (${cSize})` : cNum;
                    }
                    else if (i === 2)
                        val = item.description || '-';
                    else if (i === 3)
                        val = formatCurrency(item.rate, invoice.currency);
                    else if (i === 4)
                        val = String(item.quantity ?? 1);
                    else if (i === 5)
                        val = formatCurrency(item.amount, invoice.currency);
                    doc.font('Helvetica').fontSize(6.8).fillColor(textDark)
                        .text(val, rx + (colAligns[i] === 'center' ? 0 : 4), y + 5.5, {
                        width: colAligns[i] === 'center' ? w : w - 8,
                        align: colAligns[i],
                    });
                    rx += w;
                }
                y += itemRowH;
            });
            // Fill remaining space if few rows (keep table structured & proportional to A4)
            const minRows = 3;
            if (items.length < minRows) {
                for (let pad = items.length; pad < minRows; pad++) {
                    doc.rect(leftX, y, contentWidth, itemRowH).fill('#ffffff').stroke(borderLight);
                    let px = leftX;
                    for (let i = 0; i < colWidths.length; i++) {
                        const w = colWidths[i];
                        if (i > 0)
                            doc.moveTo(px, y).lineTo(px, y + itemRowH).stroke(borderLight);
                        px += w;
                    }
                    y += itemRowH;
                }
            }
            // ==========================================
            // 6. BOTTOM SUMMARY & SIGNATORY SECTION
            // ==========================================
            const bottomSplitX = leftX + 315; // Left: 315, Right: 232
            const bottomBoxH = 145;
            doc.rect(leftX, y, contentWidth, bottomBoxH).stroke(borderDark);
            doc.moveTo(bottomSplitX, y).lineTo(bottomSplitX, y + bottomBoxH).stroke(borderDark);
            // --- LEFT SIDE: Reason for Credit, Amount in Words & Legal Compliance Note ---
            const leftPadX = leftX + 8;
            const leftInnerW = 299;
            // 1. Dedicated & Prominently Highlighted REASON FOR CREDIT Section (Directly Above Words)
            const reasonBoxH = 32;
            doc.rect(leftPadX, y + 6, leftInnerW, reasonBoxH).fillAndStroke('#fef3c7', '#f59e0b');
            doc.font('Helvetica-Bold').fontSize(7).fillColor('#78350f')
                .text('REASON FOR CREDIT / REMARK:', leftPadX + 5, y + 10);
            const creditReasonText = invoice.reasonForCredit || invoice.notes || 'Commercial Service Rate & Tariff Adjustment approved by Management';
            doc.font('Helvetica-Bold').fontSize(8).fillColor('#0f172a')
                .text(creditReasonText, leftPadX + 5, y + 20, { width: leftInnerW - 10, height: 16 });
            // 2. Amount in Words directly below Reason for Credit
            const wordsTopY = y + 43;
            doc.font('Helvetica').fontSize(6.8).fillColor(textDark)
                .text('Total credit amount in words:', leftPadX, wordsTopY);
            const defaultWords = invoice.currency === 'USD' ? 'US Dollars Zero Only' : 'INR Zero Only';
            let wordsText = (invoice.amountInWords || defaultWords).toUpperCase();
            if (!wordsText.endsWith('ONLY')) {
                wordsText = `${wordsText} ONLY`;
            }
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark)
                .text(wordsText, leftPadX, wordsTopY + 10, { width: leftInnerW, lineGap: 1.5 });
            // 3. Legal & Compliance Note Box
            const noteTopY = y + 78;
            doc.moveTo(leftX, noteTopY - 4).lineTo(bottomSplitX, noteTopY - 4).stroke(borderLight);
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textDark)
                .text('NOTES & STATUTORY COMPLIANCE:', leftPadX, noteTopY);
            doc.font('Helvetica').fontSize(6.2).fillColor(textMuted)
                .text(`1. This Credit Note is issued in accordance with Section 34 of the CGST Act, 2017 against Original Tax Invoice ${invoice.originalInvoiceNumber || 'referenced above'}.\n2. Input Tax Credit (ITC) reversed shall be adjusted in GSTR-1/GSTR-3B filings.\n3. ${STATUTORY_DELIVERY_NOTE}`, leftPadX, noteTopY + 8, { width: leftInnerW, lineGap: 1.5 });
            // --- RIGHT SIDE: Tax Summary & Authorized Signatory ---
            const rightPadX = bottomSplitX + 8;
            const rightInnerW = rightX - bottomSplitX - 16;
            let ry = y + 6;
            const curr = invoice.currency === 'USD' ? '$' : '₹';
            // Subtotal Taxable Amount
            doc.font('Helvetica').fontSize(7.5).fillColor(textDark)
                .text('Subtotal Taxable Amount:', rightPadX, ry);
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark)
                .text(`${curr} ${formatCurrency(invoice.taxableAmount ?? invoice.subtotal, invoice.currency)}`, rightPadX, ry, {
                width: rightInnerW,
                align: 'right',
            });
            ry += 15;
            // Taxes (IGST or CGST + SGST)
            if (invoice.isInterState) {
                doc.font('Helvetica').fontSize(7.5).fillColor('#7c3aed')
                    .text(`Add: IGST (${invoice.igstRate || 18}%):`, rightPadX, ry);
                doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#7c3aed')
                    .text(`${curr} ${formatCurrency(invoice.igstAmount, invoice.currency)}`, rightPadX, ry, {
                    width: rightInnerW,
                    align: 'right',
                });
                ry += 15;
            }
            else {
                doc.font('Helvetica').fontSize(7.5).fillColor('#7c3aed')
                    .text(`Add: CGST (${invoice.cgstRate || 9}%):`, rightPadX, ry);
                doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#7c3aed')
                    .text(`${curr} ${formatCurrency(invoice.cgstAmount, invoice.currency)}`, rightPadX, ry, {
                    width: rightInnerW,
                    align: 'right',
                });
                ry += 14;
                doc.font('Helvetica').fontSize(7.5).fillColor('#7c3aed')
                    .text(`Add: SGST (${invoice.sgstRate || 9}%):`, rightPadX, ry);
                doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#7c3aed')
                    .text(`${curr} ${formatCurrency(invoice.sgstAmount, invoice.currency)}`, rightPadX, ry, {
                    width: rightInnerW,
                    align: 'right',
                });
                ry += 15;
            }
            // Round off
            if (invoice.roundOff && Math.abs(invoice.roundOff) > 0.001) {
                doc.font('Helvetica').fontSize(7.2).fillColor(textMuted)
                    .text('Round Off:', rightPadX, ry);
                doc.font('Helvetica').fontSize(7.2).fillColor(textMuted)
                    .text(`${curr} ${formatCurrency(invoice.roundOff, invoice.currency)}`, rightPadX, ry, {
                    width: rightInnerW,
                    align: 'right',
                });
                ry += 13;
            }
            // TOTAL CREDIT VALUE
            doc.moveTo(bottomSplitX, ry).lineTo(rightX, ry).stroke(borderLight);
            ry += 4;
            doc.font('Helvetica-Bold').fontSize(8.5).fillColor(textDark)
                .text('TOTAL CREDIT VALUE:', rightPadX, ry);
            doc.font('Helvetica-Bold').fontSize(9).fillColor(mskRed)
                .text(`${curr} ${formatCurrency(invoice.grandTotal, invoice.currency)}`, rightPadX, ry, {
                width: rightInnerW,
                align: 'right',
            });
            // Signatory Section
            const signDividerY = ry + 16;
            doc.moveTo(bottomSplitX, signDividerY).lineTo(rightX, signDividerY).stroke(borderTable);
            const signY = signDividerY + 4;
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark)
                .text(`For ${settings?.companyName || 'MSK LOGISTIC SOLUTION'}`, bottomSplitX, signY, {
                width: rightX - bottomSplitX,
                align: 'center',
            });
            if (settings?.signatureUrl && fs.existsSync(settings.signatureUrl)) {
                try {
                    doc.image(settings.signatureUrl, bottomSplitX + (rightX - bottomSplitX - 80) / 2, signY + 12, {
                        fit: [80, 24],
                        align: 'center',
                    });
                }
                catch (e) {
                    // ignore
                }
            }
            doc.font('Helvetica').fontSize(7).fillColor(textMuted)
                .text('Authorised Signatory', bottomSplitX, signY + 36, {
                width: rightX - bottomSplitX,
                align: 'center',
            });
            // Finalize document
            doc.end();
        });
    }
    /**
     * Generate A4 Empty Container Bill PDF buffer
     * Strictly fitted to ONE single A4 portrait page with QR verification code
     * Exactly matching the Empty Container Bill layout format
     */
    static async generateEmptyContainerPDF(invoice, settings) {
        const verifyUrl = getDirectPdfUrl(invoice);
        let qrBuffer = null;
        try {
            qrBuffer = await QRCode.toBuffer(verifyUrl, {
                width: 140,
                margin: 1,
                color: {
                    dark: '#0f172a',
                    light: '#ffffff',
                },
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
                compress: false,
                info: {
                    Title: `Empty Container Tax Invoice - ${invoice.invoiceNumber}`,
                    Author: settings?.companyName || 'MSK LOGISTIC SOLUTION',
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
            const leftX = 22;
            const contentWidth = 551;
            const rightX = leftX + contentWidth; // 573
            const borderDark = '#0f172a';
            const borderLight = '#94a3b8';
            const textDark = '#0f172a';
            const textMuted = '#475569';
            const mskRed = '#dc2626';
            let y = 18;
            // ==========================================
            // 1. TOP HEADER (THREE-SECTION: LOGOS, COMPANY DETAILS, QR CODE)
            // ==========================================
            const headerBoxHeight = 68;
            y = drawThreeSectionHeader(doc, settings, invoice, qrBuffer, leftX, y, contentWidth, headerBoxHeight);
            y += 3;
            // ==========================================
            // 2. META BAR (INVOICE NO, DATE, GATE PASS, EIR, TERMS)
            // ==========================================
            const metaBoxH = 26;
            doc.rect(leftX, y, contentWidth, metaBoxH).fillAndStroke('#f8fafc', borderDark);
            const invDateStr = invoice.invoiceDate
                ? new Date(invoice.invoiceDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
                : new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
            const stateDisplay = invoice.billToState ? `${invoice.billToState} (Code ${invoice.billToStateCode || '27'})` : 'Maharashtra (Code 27)';
            const eir = invoice.notes?.match(/EIR:\s*([^|]+)/)?.[1]?.trim() || invoice.sbNumbers || 'EIR-48190';
            const payTerms = 'Net 15 Days';
            // Row 1
            doc.font('Helvetica-Bold').fontSize(6.5).fillColor(textMuted).text('Invoice No: ', leftX + 6, y + 4, { continued: true })
                .font('Helvetica-Bold').fillColor(mskRed).text(invoice.invoiceNumber, { continued: false });
            doc.font('Helvetica-Bold').fontSize(6.5).fillColor(textMuted).text('Date of Issue: ', leftX + 185, y + 4, { continued: true })
                .font('Helvetica').fillColor(textDark).text(invDateStr, { continued: false });
            doc.font('Helvetica-Bold').fontSize(6.5).fillColor(textMuted).text('Place of Supply: ', leftX + 370, y + 4, { continued: true })
                .font('Helvetica').fillColor(textDark).text(stateDisplay, { continued: false });
            // Row 2
            doc.font('Helvetica-Bold').fontSize(6.5).fillColor(textMuted).text('EIR / LoLo Receipt: ', leftX + 6, y + 15, { continued: true })
                .font('Helvetica').fillColor(textDark).text(eir, { continued: false });
            doc.font('Helvetica-Bold').fontSize(6.5).fillColor(textMuted).text('Payment Terms: ', leftX + 370, y + 15, { continued: true })
                .font('Helvetica').fillColor(textDark).text(payTerms, { continued: false });
            y += metaBoxH + 4;
            // ==========================================
            // 3. SUPPLIER / ISSUING DEPOT & BILL TO (TWO COLUMNS)
            // ==========================================
            const supBoxH = 50;
            doc.rect(leftX, y, contentWidth, supBoxH).stroke(borderDark);
            const colSplitX = leftX + 275;
            doc.moveTo(colSplitX, y).lineTo(colSplitX, y + supBoxH).stroke(borderDark);
            // Left Column: Supplier / Issuing Depot
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark)
                .text('SUPPLIER / ISSUING DEPOT:', leftX + 6, y + 4);
            doc.font('Helvetica-Bold').fontSize(8).fillColor(textDark)
                .text('MSK Nhava Sheva CFS & Empty Depot', leftX + 6, y + 15, { width: 260 });
            doc.font('Helvetica').fontSize(6.8).fillColor(textDark)
                .text('OFFICE NO-A-428, 4th FLOOR, BALAJI BHAWAN, PLOT NO-42A, SECTOR 11, CBD BELAPUR, NAVI MUMBAI 400 614.', leftX + 6, y + 25, { width: 260 });
            doc.font('Helvetica-Bold').fontSize(7).fillColor(textMuted)
                .text('State: Maharashtra | State Code: 27', leftX + 6, y + 37);
            // Right Column: Bill To (Recipient)
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark)
                .text('BILL TO (RECIPIENT):', colSplitX + 6, y + 4);
            doc.font('Helvetica-Bold').fontSize(8).fillColor(textDark)
                .text(invoice.billToName || 'RECIPIENT PARTY', colSplitX + 6, y + 15, { width: 260 });
            doc.font('Helvetica').fontSize(6.8).fillColor(textDark)
                .text(invoice.billToAddress || 'Registered Billing Address', colSplitX + 6, y + 25, { width: 260 });
            doc.font('Helvetica-Bold').fontSize(7).fillColor(textDark)
                .text(`GSTIN: ${invoice.billToGstin || 'URP'}`, colSplitX + 6, y + 37);
            y += supBoxH + 4;
            // ==========================================
            // 4. CFS & TRANSPORT REFERENCE GROUNDING (FULL-WIDTH)
            // ==========================================
            const shipBoxH = 32;
            doc.rect(leftX, y, contentWidth, shipBoxH).fillAndStroke('#f8fafc', borderDark);
            doc.font('Helvetica-Bold').fontSize(7).fillColor(textDark)
                .text('CFS & TRANSPORT REFERENCE GROUNDING', leftX + 6, y + 4);
            const fromCfsVal = invoice.fromCfs || invoice.portOfLoading || 'MSK Nhava Sheva CFS';
            const toCfsVal = invoice.toCfs || invoice.portOfDischarge || 'Speedway CFS / Port Terminal';
            const transporterVal = invoice.sbNumbers || 'Shri Mahalakshmi Logistics';
            const vehicleVal = invoice.consigneeName || 'MH-46-AR-8812';
            // Row 1
            doc.font('Helvetica-Bold').fontSize(6.5).fillColor(textMuted).text('From CFS: ', leftX + 6, y + 14, { continued: true })
                .font('Helvetica').fillColor(textDark).text(fromCfsVal, { continued: false });
            doc.font('Helvetica-Bold').fontSize(6.5).fillColor(textMuted).text('To CFS: ', leftX + 185, y + 14, { continued: true })
                .font('Helvetica').fillColor(textDark).text(toCfsVal, { continued: false });
            doc.font('Helvetica-Bold').fontSize(6.5).fillColor(textMuted).text('Currency: ', leftX + 370, y + 14, { continued: true })
                .font('Helvetica-Bold').fillColor(textDark).text(invoice.currency || 'INR (₹)', { continued: false });
            // Row 2
            doc.font('Helvetica-Bold').fontSize(6.5).fillColor(textMuted).text('Transporter: ', leftX + 6, y + 22, { continued: true })
                .font('Helvetica').fillColor(textDark).text(transporterVal, { continued: false });
            doc.font('Helvetica-Bold').fontSize(6.5).fillColor(textMuted).text('Vehicle No.: ', leftX + 185, y + 22, { continued: true })
                .font('Helvetica').fillColor(textDark).text(vehicleVal, { continued: false });
            y += shipBoxH + 5;
            // First Container Table: Sr. No., Container Number, Size, Type, MT In CFS, MT Out CFS
            const eqColW = [28, 110, 54, 48, 150, 161];
            const eqColX = [leftX];
            for (let i = 0; i < eqColW.length; i++) {
                eqColX.push(eqColX[i] + eqColW[i]);
            }
            const eqHeaderH = 14;
            doc.rect(leftX, y, contentWidth, eqHeaderH).fillAndStroke('#1e293b', borderDark);
            const eqHeaders = [
                'SR NO',
                'CONTAINER NUMBER',
                'SIZE',
                'TYPE',
                'MT IN CFS',
                'MT OUT CFS',
            ];
            doc.font('Helvetica-Bold').fontSize(5.8).fillColor('#ffffff');
            eqHeaders.forEach((h, i) => {
                const align = i === 0 ? 'center' : (i === 1 ? 'left' : (i >= 4 ? 'left' : 'center'));
                const padX = i === 1 || i >= 4 ? eqColX[i] + 4 : eqColX[i];
                const padW = i === 1 || i >= 4 ? eqColW[i] - 6 : eqColW[i];
                doc.text(h, padX, y + 4, { width: padW, align });
            });
            y += eqHeaderH;
            const containers = (invoice.containers && invoice.containers.length > 0)
                ? invoice.containers
                : [
                    {
                        containerNumber: 'MSCU4810294',
                        size: '40 FT',
                        type: 'DRY',
                        mtInCfs: 'MSK Nhava Sheva CFS',
                        mtOutCfs: 'Speedway CFS / Port Terminal',
                    },
                    {
                        containerNumber: 'MSCU9182740',
                        size: '40 FT',
                        type: 'DRY',
                        mtInCfs: 'MSK Nhava Sheva CFS',
                        mtOutCfs: 'Speedway CFS / Port Terminal',
                    },
                ];
            const eqRowH = 15;
            const eqTableTop = y - eqHeaderH;
            containers.forEach((c, idx) => {
                const isAlt = idx % 2 === 1;
                doc.rect(leftX, y, contentWidth, eqRowH).fillAndStroke(isAlt ? '#f8fafc' : '#ffffff', borderLight);
                const mtIn = c.mtInCfs || invoice.fromCfs || 'MSK Nhava Sheva CFS';
                const mtOut = c.mtOutCfs || invoice.toCfs || 'Speedway CFS / Port Terminal';
                // 1. Sr. No.
                doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textDark)
                    .text(String(idx + 1), eqColX[0], y + 4, { width: eqColW[0], align: 'center' });
                // 2. Container Number
                doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textDark)
                    .text(c.containerNumber || 'CONTAINER', eqColX[1] + 4, y + 4, { width: eqColW[1] - 6, align: 'left' });
                // 3. Size
                doc.font('Helvetica').fontSize(6.5).fillColor(textDark)
                    .text(c.size || '40 FT', eqColX[2], y + 4, { width: eqColW[2], align: 'center' });
                // 4. Type
                doc.font('Helvetica').fontSize(6.5).fillColor(textDark)
                    .text(c.type || 'DRY', eqColX[3], y + 4, { width: eqColW[3], align: 'center' });
                // 5. MT In CFS
                doc.font('Helvetica').fontSize(6.2).fillColor(textDark)
                    .text(mtIn, eqColX[4] + 4, y + 4, { width: eqColW[4] - 6, align: 'left' });
                // 6. MT Out CFS
                doc.font('Helvetica').fontSize(6.2).fillColor(textDark)
                    .text(mtOut, eqColX[5] + 4, y + 4, { width: eqColW[5] - 6, align: 'left' });
                y += eqRowH;
            });
            doc.rect(leftX, eqTableTop, contentWidth, y - eqTableTop).stroke(borderDark);
            y += 6;
            // ==========================================
            // 6. ITEMISED TARIFF & FINANCIAL CHARGES TABLE
            // ==========================================
            // Charge Table Columns
            const chColW = [24, 260, 56, 68, 38, 105];
            const chColX = [leftX];
            for (let i = 0; i < chColW.length; i++) {
                chColX.push(chColX[i] + chColW[i]);
            }
            const chargeHeaderH = 14;
            doc.rect(leftX, y, contentWidth, chargeHeaderH).fillAndStroke('#1e293b', borderDark);
            const chHeaders = [
                'SR.',
                'DESCRIPTION OF SERVICE CHARGES',
                'SAC CODE',
                'RATE (INR)',
                'QTY',
                'TAXABLE VALUE (INR)',
            ];
            doc.font('Helvetica-Bold').fontSize(5.5).fillColor('#ffffff');
            chHeaders.forEach((h, i) => {
                const align = i === 1 ? 'left' : (i >= 3 ? 'right' : 'center');
                const padX = i === 1 ? chColX[i] + 4 : (i >= 3 ? chColX[i] : chColX[i]);
                const padW = i === 1 ? chColW[i] - 8 : (i >= 3 ? chColW[i] - 5 : chColW[i]);
                doc.text(h, padX, y + 4, { width: padW, align });
            });
            y += chargeHeaderH;
            const items = (invoice.items && invoice.items.length > 0)
                ? invoice.items
                : [
                    { srNo: 1, description: 'Empty Container Lift-On (LoLo) Fees', hsnSacCode: '996719', rate: 1500, quantity: 2, taxableValue: 3000 },
                    { srNo: 2, description: 'Empty Depot Ground Storage Charges (Total 18 Chargeable Days)', hsnSacCode: '996711', rate: 450, quantity: 18, taxableValue: 8100 },
                    { srNo: 3, description: 'Terminal Survey & Cleaning Charges', hsnSacCode: '996713', rate: 850, quantity: 2, taxableValue: 1700 },
                ];
            const chRowH = 14;
            const chargesTableTop = y - chargeHeaderH;
            const fmtCurrency = (n) => {
                return (n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            };
            items.forEach((item, idx) => {
                const isAlt = idx % 2 === 1;
                doc.rect(leftX, y, contentWidth, chRowH).fillAndStroke(isAlt ? '#f8fafc' : '#ffffff', borderLight);
                doc.font('Helvetica').fontSize(6.5).fillColor(textDark);
                doc.text(String(item.srNo || idx + 1), chColX[0], y + 4, { width: chColW[0], align: 'center' });
                doc.text(item.description || '-', chColX[1] + 4, y + 4, { width: chColW[1] - 8, align: 'left' });
                doc.text(item.hsnSacCode || '996719', chColX[2], y + 4, { width: chColW[2], align: 'center' });
                doc.text(fmtCurrency(item.rate), chColX[3], y + 4, { width: chColW[3] - 5, align: 'right' });
                doc.text(String(item.quantity || 1), chColX[4], y + 4, { width: chColW[4], align: 'center' });
                doc.font('Helvetica-Bold').fontSize(6.5);
                doc.text(fmtCurrency(item.taxableValue || item.amount || (item.rate * item.quantity)), chColX[5], y + 4, { width: chColW[5] - 5, align: 'right' });
                y += chRowH;
            });
            doc.rect(leftX, chargesTableTop, contentWidth, y - chargesTableTop).stroke(borderDark);
            // ==========================================
            // 7. TOTALS SUMMARY BOX (RIGHT-ALIGNED)
            // ==========================================
            const totalsW = 205;
            const totalsX = rightX - totalsW;
            const totalRowH = 12;
            const subtotalTaxable = invoice.taxableAmount || 12800;
            const cgstAmt = invoice.cgstAmount !== undefined ? invoice.cgstAmount : 1152;
            const sgstAmt = invoice.sgstAmount !== undefined ? invoice.sgstAmount : 1152;
            const igstAmt = invoice.igstAmount !== undefined ? invoice.igstAmount : 0;
            const grandTotal = invoice.grandTotal || 15104;
            const cgstRate = invoice.cgstRate || 9;
            const sgstRate = invoice.sgstRate || 9;
            const igstRate = invoice.igstRate || 18;
            // Subtotal Taxable
            doc.rect(totalsX, y, totalsW, totalRowH).fillAndStroke('#ffffff', borderLight);
            doc.font('Helvetica-Bold').fontSize(6.5).fillColor(textDark)
                .text('Subtotal Taxable Amount', totalsX + 6, y + 3, { width: 105 });
            doc.font('Helvetica-Bold').fontSize(6.5).fillColor(textDark)
                .text(fmtCurrency(subtotalTaxable), totalsX + 115, y + 3, { width: totalsW - 120, align: 'right' });
            y += totalRowH;
            if (igstAmt > 0) {
                doc.rect(totalsX, y, totalsW, totalRowH).fillAndStroke('#ffffff', borderLight);
                doc.font('Helvetica').fontSize(6.5).fillColor(textDark)
                    .text(`IGST @ ${igstRate}%`, totalsX + 6, y + 3, { width: 105 });
                doc.font('Helvetica').fontSize(6.5).fillColor(textDark)
                    .text(fmtCurrency(igstAmt), totalsX + 115, y + 3, { width: totalsW - 120, align: 'right' });
                y += totalRowH;
            }
            else {
                doc.rect(totalsX, y, totalsW, totalRowH).fillAndStroke('#ffffff', borderLight);
                doc.font('Helvetica').fontSize(6.5).fillColor(textDark)
                    .text(`CGST @ ${cgstRate}%`, totalsX + 6, y + 3, { width: 105 });
                doc.font('Helvetica').fontSize(6.5).fillColor(textDark)
                    .text(fmtCurrency(cgstAmt), totalsX + 115, y + 3, { width: totalsW - 120, align: 'right' });
                y += totalRowH;
                doc.rect(totalsX, y, totalsW, totalRowH).fillAndStroke('#ffffff', borderLight);
                doc.font('Helvetica').fontSize(6.5).fillColor(textDark)
                    .text(`SGST @ ${sgstRate}%`, totalsX + 6, y + 3, { width: 105 });
                doc.font('Helvetica').fontSize(6.5).fillColor(textDark)
                    .text(fmtCurrency(sgstAmt), totalsX + 115, y + 3, { width: totalsW - 120, align: 'right' });
                y += totalRowH;
            }
            // Grand Total Row
            const grandTotalH = 14;
            doc.rect(totalsX, y, totalsW, grandTotalH).fillAndStroke('#f1f5f9', borderDark);
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark)
                .text('Total Invoice Value (INR)', totalsX + 6, y + 3.5, { width: 110 });
            doc.font('Helvetica-Bold').fontSize(8.5).fillColor(mskRed)
                .text(`₹ ${fmtCurrency(grandTotal)}`, totalsX + 115, y + 3, { width: totalsW - 120, align: 'right' });
            y += grandTotalH + 5;
            // ==========================================
            // 8. AMOUNT IN WORDS
            // ==========================================
            const wordsBoxH = 13;
            doc.rect(leftX, y, contentWidth, wordsBoxH).fillAndStroke('#f8fafc', borderDark);
            let wordsText = invoice.amountInWords || 'INR Fifteen Thousand One Hundred Four Only';
            if (!wordsText.toLowerCase().startsWith('inr') && !wordsText.toLowerCase().startsWith('rs')) {
                wordsText = `INR ${wordsText}`;
            }
            if (!wordsText.toLowerCase().endsWith('only')) {
                wordsText = `${wordsText} Only`;
            }
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textDark)
                .text(`Amount in words: ${wordsText}`, leftX + 6, y + 3, { width: contentWidth - 12 });
            y += wordsBoxH + 4;
            // ==========================================
            // 9. TERMS & CONDITIONS AND BANK REMITTANCE (TWO COLUMNS)
            // ==========================================
            const bottomBoxH = 56;
            const termsW = 310;
            const bankW = contentWidth - termsW; // 241
            const bankX = leftX + termsW;
            // Terms box (Left)
            doc.rect(leftX, y, termsW, bottomBoxH).stroke(borderDark);
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textDark)
                .text('Terms & Conditions:', leftX + 6, y + 4);
            const termsList = [
                '1. EIR verification and physical inspection must be acknowledged before gate-out.',
                '2. Storage slab calculations accrue according to the standard empty depot tariff.',
                `3. ${STATUTORY_DELIVERY_NOTE}`,
            ];
            let termY = y + 13;
            doc.font('Helvetica').fontSize(5.3).fillColor(textDark);
            termsList.forEach((t) => {
                doc.text(t, leftX + 6, termY, { width: termsW - 12, lineGap: 0.8 });
                termY += t.length > 80 ? 15 : 9;
            });
            // Bank Remittance Box (Right)
            doc.rect(bankX, y, bankW, bottomBoxH).fillAndStroke('#f8fafc', borderDark);
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textDark)
                .text('Bank Remittance Details:', bankX + 6, y + 4);
            doc.font('Helvetica').fontSize(6.2).fillColor(textDark);
            doc.text(`Bank Name: ${settings?.bankName || 'ICICI Bank'}`, bankX + 6, y + 14);
            doc.text(`A/C Name: ${settings?.bankAccountName || 'MSK LOGISTIC SOLUTION'}`, bankX + 6, y + 22);
            doc.text(`A/C Number: ${settings?.bankAccountNo || '574005000006'}`, bankX + 6, y + 30);
            doc.text(`IFSC: ${settings?.bankIfsc || 'ICIC0005740'}  |  Branch: ${settings?.bankBranch || 'Dronagiri Node'}`, bankX + 6, y + 38);
            y += bottomBoxH + 4;
            // ==========================================
            // 10. SIGNATURE & SYSTEM STAMP FOOTER
            // ==========================================
            const signBoxH = 38;
            doc.rect(leftX, y, contentWidth, signBoxH).stroke(borderDark);
            const tokenRef = invoice.verificationToken ? invoice.verificationToken.slice(0, 12).toUpperCase() : 'VERIFIED';
            doc.font('Helvetica').fontSize(6.5).fillColor(textMuted)
                .text(`Generated System Stamp: MSK ERP Verified Authentic (Ref: ${tokenRef})`, leftX + 8, y + 13, { width: 280 });
            const sigX = rightX - 190;
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark)
                .text(`For ${settings?.companyName || 'MSK LOGISTIC SOLUTION'}`, sigX, y + 5, { width: 180, align: 'center' });
            if (settings?.signatureUrl && fs.existsSync(settings.signatureUrl)) {
                try {
                    doc.image(settings.signatureUrl, sigX + 50, y + 15, { fit: [80, 14], align: 'center' });
                }
                catch (e) {
                    // ignore
                }
            }
            doc.font('Helvetica').fontSize(6.5).fillColor(textMuted)
                .text('Authorised Signatory', sigX, y + 24, { width: 180, align: 'center' });
            // Page Indicator
            doc.font('Helvetica').fontSize(6).fillColor(textMuted)
                .text('Page 1 of 1', leftX, y + signBoxH + 2, { width: contentWidth, align: 'right' });
            doc.end();
        });
    }
    /**
     * Generate A4 H & T Bill (Handling & Transportation Tax Invoice) PDF buffer
     * Strictly fitted to ONE single A4 portrait page with QR verification code
     * Exactly matching the uploaded Reference Images 1 & 2 layout format
     */
    static async generateHtBillPDF(invoice, settings) {
        const verifyUrl = getDirectPdfUrl(invoice);
        let qrBuffer = null;
        try {
            qrBuffer = await QRCode.toBuffer(verifyUrl, {
                width: 140,
                margin: 1,
                color: {
                    dark: '#0f172a',
                    light: '#ffffff',
                },
                errorCorrectionLevel: 'M',
            });
        }
        catch (e) {
            console.error('Failed to generate QR code buffer for H&T Bill:', e);
        }
        const isProforma = invoice.billType === 'PROFORMA' || invoice.invoiceNumber?.startsWith('MSK/PI');
        const headingText = isProforma ? 'PROFORMA H&T BILL' : 'H&T BILL';
        const numberLabel = isProforma ? 'Proforma No: ' : 'Invoice No: ';
        const docTitle = isProforma ? `Proforma H&T Bill - ${invoice.invoiceNumber}` : `H & T Bill - ${invoice.invoiceNumber}`;
        return new Promise((resolve, reject) => {
            const doc = new PDFDocument({
                size: 'A4',
                margin: 18,
                compress: false,
                info: {
                    Title: docTitle,
                    Author: settings?.companyName || 'MSK LOGISTIC SOLUTION',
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
            const leftX = 22;
            const contentWidth = 551;
            const rightX = leftX + contentWidth; // 573
            const borderDark = '#0f172a';
            const borderTable = '#334155';
            const borderLight = '#94a3b8';
            const fillHeader = '#1e293b';
            const fillSubHeader = '#f8fafc';
            const textDark = '#0f172a';
            const textMuted = '#475569';
            const mskRed = '#dc2626';
            let y = 18;
            // Dynamic spacing calculation based on item count for optimal A4 utilization
            const rawContainers = (invoice.containers && invoice.containers.length > 0)
                ? invoice.containers
                : [
                    {
                        containerNumber: 'MSCU4810294',
                        size: '40 FT',
                        type: 'HC',
                        emptyGateInDate: '2026-10-12',
                        cartingDate: '2026-10-15',
                        stuffingDate: '2026-10-18',
                        lddOutDate: '2026-10-24',
                        emptyGroundDays: 7,
                        daysAfterCarting: 4,
                        loadedGroundDays: 7,
                    },
                ];
            const rawItems = (invoice.items && invoice.items.length > 0)
                ? invoice.items
                : [
                    { srNo: 1, description: 'Ocean Freight Charges (Base Carrier Contracted Rates)', hsnSacCode: '996521', rate: 140000, quantity: 2, taxableValue: 280000 },
                    { srNo: 2, description: 'Empty Container Depot Supervision & Detention Fees', hsnSacCode: '996719', rate: 1200, quantity: 7, taxableValue: 8400 },
                    { srNo: 3, description: 'Cargo Staging & Warehouse Handling', hsnSacCode: '996729', rate: 2500, quantity: 4, taxableValue: 10000 },
                    { srNo: 4, description: 'Loaded Ground Rent & Port Terminal Storage', hsnSacCode: '996711', rate: 1800, quantity: 7, taxableValue: 12600 },
                    { srNo: 5, description: 'Terminal Handling Charges (THC) & Origin Drayage Services', hsnSacCode: '996713', rate: 18500, quantity: 2, taxableValue: 37000 },
                ];
            const isShortInvoice = rawContainers.length <= 3 && rawItems.length <= 6;
            const cRowHeight = isShortInvoice ? 18.5 : 15;
            const chRowH = isShortInvoice ? 17.5 : 14.5;
            // ==========================================
            // 1. TOP HEADER (THREE-SECTION: LOGOS, COMPANY DETAILS, QR CODE)
            // ==========================================
            const headerBoxHeight = 68;
            y = drawThreeSectionHeader(doc, settings, invoice, qrBuffer, leftX, y, contentWidth, headerBoxHeight);
            y += 3;
            // ==========================================
            // 1B. INVOICE META BAR (TAX INVOICE, INVOICE NO, DATE, PLACE OF SUPPLY)
            // ==========================================
            const metaBoxH = 19;
            doc.rect(leftX, y, contentWidth, metaBoxH).fillAndStroke('#f8fafc', borderDark);
            const invDateStr = invoice.invoiceDate
                ? new Date(invoice.invoiceDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
                : new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
            const stateDisplay = invoice.billToState ? `${invoice.billToState} (${invoice.billToStateCode || '27'})` : 'Maharashtra (27)';
            doc.font('Helvetica-Bold').fontSize(8.5).fillColor(textDark)
                .text(headingText, leftX + 8, y + 5);
            const numX = isProforma ? leftX + 118 : leftX + 90;
            doc.font('Helvetica-Bold').fontSize(7.2).fillColor(textMuted).text(numberLabel, numX, y + 5, { continued: true })
                .font('Helvetica-Bold').fillColor(mskRed).text(invoice.invoiceNumber, { continued: false });
            doc.font('Helvetica-Bold').fontSize(7.2).fillColor(textMuted).text('Date: ', leftX + 270, y + 5, { continued: true })
                .font('Helvetica').fillColor(textDark).text(invDateStr, { continued: false });
            doc.font('Helvetica-Bold').fontSize(7.2).fillColor(textMuted).text('Place of Supply: ', leftX + 380, y + 5, { continued: true })
                .font('Helvetica').fillColor(textDark).text(stateDisplay, { continued: false });
            y += metaBoxH + 4;
            // ==========================================
            // 2. BILL TO & CONSIGNEE DETAILS (TWO COLUMNS)
            // ==========================================
            const refBoxHeight = isShortInvoice ? 62 : 56;
            doc.rect(leftX, y, contentWidth, refBoxHeight).stroke(borderDark);
            const colSplitX = leftX + 275;
            doc.moveTo(colSplitX, y).lineTo(colSplitX, y + refBoxHeight).stroke(borderDark);
            // Left Column: Bill To (Recipient)
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark)
                .text('BILL TO (RECIPIENT CUSTOMER):', leftX + 6, y + 5);
            doc.font('Helvetica-Bold').fontSize(8.5).fillColor(textDark)
                .text(invoice.billToName || 'RECIPIENT PARTY', leftX + 6, y + 17, { width: 260 });
            doc.font('Helvetica').fontSize(6.8).fillColor(textDark)
                .text(invoice.billToAddress || 'Registered Office Address', leftX + 6, y + 29, { width: 260, lineGap: 1 });
            doc.font('Helvetica-Bold').fontSize(7).fillColor(textDark)
                .text(`GSTIN: ${invoice.billToGstin || 'URP'}  |  State: ${invoice.billToState || 'Maharashtra'} (${invoice.billToStateCode || '27'})`, leftX + 6, y + 47);
            // Right Column: Consignee Details (Shipped To)
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark)
                .text('CONSIGNEE DETAILS (SHIPPED TO):', colSplitX + 6, y + 5);
            const consigneeNameDisplay = invoice.consigneeName || invoice.billToName || 'SAME AS RECIPIENT PARTY';
            const consigneeAddrDisplay = invoice.consigneeAddress || invoice.billToAddress || 'Same Destination as Recipient Party Address';
            doc.font('Helvetica-Bold').fontSize(8.5).fillColor(textDark)
                .text(consigneeNameDisplay, colSplitX + 6, y + 17, { width: 260 });
            doc.font('Helvetica').fontSize(6.8).fillColor(textDark)
                .text(consigneeAddrDisplay, colSplitX + 6, y + 29, { width: 260, lineGap: 1 });
            doc.font('Helvetica').fontSize(6.5).fillColor(textMuted)
                .text('Shipment Consignment & Final Destination', colSplitX + 6, y + 47);
            y += refBoxHeight + 3;
            // ==========================================
            // 2B. SHIPMENT REFERENCE BAR (FULL-WIDTH)
            // ==========================================
            const shipBarH = 24;
            doc.rect(leftX, y, contentWidth, shipBarH).fillAndStroke('#f8fafc', borderDark);
            const expName = invoice.exporter?.name || invoice.exporterName || 'N/A';
            const sbNo = invoice.sbNumbers || invoice.shippingBillNo || 'N/A';
            const vesselStr = invoice.vesselVoyage || 'Pacific Pioneer / V-042E';
            const mblStr = invoice.mblHbl || 'MEDU67201948 / AGLPNE0941';
            const polPodStr = `${invoice.portOfLoading || 'Nhava Sheva'} / ${invoice.portOfDischarge || 'Rotterdam'}`;
            // 5 items across 551 width: ~110 each
            const colStep = 110;
            doc.font('Helvetica').fontSize(6).fillColor(textMuted).text('Exporter:', leftX + 5, y + 3);
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textDark).text(expName, leftX + 5, y + 11, { width: 105, height: 11 });
            doc.font('Helvetica').fontSize(6).fillColor(textMuted).text('Shipping Bill No:', leftX + 5 + colStep, y + 3);
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textDark).text(sbNo, leftX + 5 + colStep, y + 11, { width: 105, height: 11 });
            doc.font('Helvetica').fontSize(6).fillColor(textMuted).text('Vessel / Voyage:', leftX + 5 + colStep * 2, y + 3);
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textDark).text(vesselStr, leftX + 5 + colStep * 2, y + 11, { width: 105, height: 11 });
            doc.font('Helvetica').fontSize(6).fillColor(textMuted).text('MBL / HBL Ref:', leftX + 5 + colStep * 3, y + 3);
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textDark).text(mblStr, leftX + 5 + colStep * 3, y + 11, { width: 105, height: 11 });
            doc.font('Helvetica').fontSize(6).fillColor(textMuted).text('Port Load / Discharge:', leftX + 5 + colStep * 4, y + 3);
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textDark).text(polPodStr, leftX + 5 + colStep * 4, y + 11, { width: 105, height: 11 });
            y += shipBarH + 5;
            // Container Table Header Heights
            const superHeaderHeight = 12;
            const subHeaderHeight = 16;
            const containerTableTop = y;
            // Columns Widths: Sr No (24), Container Details (115), 4 Dates (58x4), 3 Day Breakdown (60x3) = 551
            const cColW = [24, 115, 58, 58, 58, 58, 60, 60, 60];
            const cColX = [leftX];
            for (let i = 0; i < cColW.length; i++) {
                cColX.push(cColX[i] + cColW[i]);
            }
            // Container Col 0 Super Header Box (Sr No)
            doc.rect(cColX[0], y, cColW[0], superHeaderHeight).fillAndStroke('#1e293b', borderDark);
            doc.font('Helvetica-Bold').fontSize(5.8).fillColor('#ffffff')
                .text('SR', cColX[0], y + 3, { width: cColW[0], align: 'center' });
            // Container Col 1 Super Header Box (Container Details)
            doc.rect(cColX[1], y, cColW[1], superHeaderHeight).fillAndStroke('#1e293b', borderDark);
            doc.font('Helvetica-Bold').fontSize(5.8).fillColor('#ffffff')
                .text('CONTAINER DETAILS', cColX[1] + 4, y + 3, { width: cColW[1] - 8, align: 'left' });
            // Group 1 Header: Over Cols 2-5 (Timeline Dates in exact sequence 1 to 4)
            const datesGroupX = cColX[2];
            const datesGroupW = cColW[2] + cColW[3] + cColW[4] + cColW[5]; // 232
            doc.rect(datesGroupX, y, datesGroupW, superHeaderHeight).fillAndStroke('#334155', borderDark);
            doc.font('Helvetica-Bold').fontSize(5.8).fillColor('#ffffff')
                .text('OPERATIONAL MILESTONE TIMELINE DATES (1 TO 4)', datesGroupX, y + 3, { width: datesGroupW, align: 'center' });
            // Group 2 Header: Over Cols 6-8 (Days Breakdown)
            const daysGroupX = cColX[6];
            const daysGroupW = cColW[6] + cColW[7] + cColW[8]; // 180
            doc.rect(daysGroupX, y, daysGroupW, superHeaderHeight).fillAndStroke('#1e293b', borderDark);
            doc.font('Helvetica-Bold').fontSize(5.8).fillColor('#ffffff')
                .text('DAYS BREAKDOWN', daysGroupX, y + 3, { width: daysGroupW, align: 'center' });
            y += superHeaderHeight;
            // Sub-Headers Row (Exact requested sequence: 1. Empty In, 2. Carting, 3. Stuffing, 4. Loaded Out)
            doc.rect(leftX, y, contentWidth, subHeaderHeight).fillAndStroke('#1e293b', borderDark);
            const cHeaders = [
                'SR NO',
                'CONTAINER NO. & SIZE/TYPE',
                '1. EMPTY IN DATE',
                '2. CARTING DATE',
                '3. STUFFING DATE',
                '4. LOADED OUT DATE',
                'EMPTY GROUND\n(DAYS)',
                'CARTING DAYS',
                'LOADED GROUND\n(DAYS)',
            ];
            doc.font('Helvetica-Bold').fontSize(5.2).fillColor('#ffffff');
            cHeaders.forEach((h, i) => {
                const align = i === 0 ? 'center' : (i === 1 ? 'left' : 'center');
                const padX = i === 1 ? cColX[i] + 4 : cColX[i];
                const padW = i === 1 ? cColW[i] - 6 : cColW[i];
                doc.text(h, padX, y + 3, { width: padW, align });
            });
            y += subHeaderHeight;
            // Container Data Rows
            const calcInclusiveDays = (d1, d2, stored) => {
                if (stored !== undefined && stored !== null && Number(stored) > 0)
                    return `${stored} Days`;
                if (!d1 || !d2)
                    return '-';
                const dt1 = new Date(d1);
                const dt2 = new Date(d2);
                if (isNaN(dt1.getTime()) || isNaN(dt2.getTime()))
                    return '-';
                const utc1 = Date.UTC(dt1.getFullYear(), dt1.getMonth(), dt1.getDate());
                const utc2 = Date.UTC(dt2.getFullYear(), dt2.getMonth(), dt2.getDate());
                if (utc2 < utc1)
                    return '-';
                const diff = Math.floor((utc2 - utc1) / (1000 * 60 * 60 * 24)) + 1;
                return `${diff} Days`;
            };
            const fmtD = (dVal) => {
                if (!dVal)
                    return '-';
                const dt = new Date(dVal);
                return isNaN(dt.getTime()) ? '-' : dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
            };
            rawContainers.forEach((c, idx) => {
                const isAlt = idx % 2 === 1;
                doc.rect(leftX, y, contentWidth, cRowHeight).fillAndStroke(isAlt ? '#f8fafc' : '#ffffff', borderLight);
                // Date calculations based on client business rules:
                // A. Empty Ground Rent Days = Stuffing Date - Empty In Date + 1
                // B. Carting Days = Stuffing Date - Carting Date + 1
                // C. Loaded Ground Rent Days = Loaded Out Date - Stuffing Date + 1
                const emptyD = calcInclusiveDays(c.emptyGateInDate, c.stuffingDate, c.emptyGroundDays);
                const cartingD = calcInclusiveDays(c.cartingDate, c.stuffingDate, c.daysAfterCarting);
                const loadedD = calcInclusiveDays(c.stuffingDate, c.lddOutDate, c.loadedGroundDays);
                // Col 0: Sr No
                doc.font('Helvetica-Bold').fontSize(7).fillColor(textDark)
                    .text(String(idx + 1), cColX[0], y + 5, { width: cColW[0], align: 'center' });
                // Col 1: Container number & prominent size/type display
                doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark)
                    .text(`${c.containerNumber || 'CONTAINER'}`, cColX[1] + 4, y + 2.5, { width: cColW[1] - 8 });
                doc.font('Helvetica-Bold').fontSize(6.8).fillColor('#0284c7')
                    .text(`[ ${c.size || '40 FT'} ${c.type || 'HC'} ]`, cColX[1] + 4, y + 10, { width: cColW[1] - 8 });
                doc.font('Helvetica').fontSize(6.8).fillColor(textDark);
                doc.text(fmtD(c.emptyGateInDate), cColX[2], y + 5, { width: cColW[2], align: 'center' });
                doc.text(fmtD(c.cartingDate), cColX[3], y + 5, { width: cColW[3], align: 'center' });
                doc.text(fmtD(c.stuffingDate), cColX[4], y + 5, { width: cColW[4], align: 'center' });
                doc.text(fmtD(c.lddOutDate), cColX[5], y + 5, { width: cColW[5], align: 'center' });
                doc.font('Helvetica-Bold').fontSize(7).fillColor('#0f766e');
                doc.text(emptyD, cColX[6], y + 5, { width: cColW[6], align: 'center' });
                doc.text(cartingD, cColX[7], y + 5, { width: cColW[7], align: 'center' });
                doc.text(loadedD, cColX[8], y + 5, { width: cColW[8], align: 'center' });
                y += cRowHeight;
            });
            // Stroke outer boundary of container table
            doc.rect(leftX, containerTableTop, contentWidth, y - containerTableTop).stroke(borderDark);
            y += isShortInvoice ? 8 : 5;
            // ==========================================
            // 4. ITEMISED FINANCIAL CHARGE PARTICULARS TABLE
            // ==========================================
            // Charges Columns Widths (Total: 551)
            const chColW = [24, 257, 54, 68, 38, 110];
            const chColX = [leftX];
            for (let i = 0; i < chColW.length; i++) {
                chColX.push(chColX[i] + chColW[i]);
            }
            const chargeHeaderH = 15;
            doc.rect(leftX, y, contentWidth, chargeHeaderH).fillAndStroke('#1e293b', borderDark);
            const chHeaders = [
                'SR.',
                'DESCRIPTION OF SERVICE CHARGES / OPERATIONS',
                'SAC CODE',
                'RATE (INR)',
                'QTY',
                'TAXABLE VALUE (INR)',
            ];
            doc.font('Helvetica-Bold').fontSize(5.8).fillColor('#ffffff');
            chHeaders.forEach((h, i) => {
                const align = i === 1 ? 'left' : (i >= 3 ? 'right' : 'center');
                const padX = i === 1 ? chColX[i] + 4 : chColX[i];
                const padW = i === 1 ? chColW[i] - 8 : (i >= 3 ? chColW[i] - 5 : chColW[i]);
                doc.text(h, padX, y + 4.5, { width: padW, align });
            });
            y += chargeHeaderH;
            const fmtCurrency = (n) => {
                return (n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            };
            const chargesTableTop = y - chargeHeaderH;
            rawItems.forEach((item, idx) => {
                const isAlt = idx % 2 === 1;
                doc.rect(leftX, y, contentWidth, chRowH).fillAndStroke(isAlt ? '#f8fafc' : '#ffffff', borderLight);
                doc.font('Helvetica').fontSize(7).fillColor(textDark);
                doc.text(String(item.srNo || idx + 1), chColX[0], y + 4.5, { width: chColW[0], align: 'center' });
                doc.text(item.description || '-', chColX[1] + 4, y + 4.5, { width: chColW[1] - 8, align: 'left' });
                doc.text(item.hsnSacCode || '996719', chColX[2], y + 4.5, { width: chColW[2], align: 'center' });
                doc.text(fmtCurrency(item.rate), chColX[3], y + 4.5, { width: chColW[3] - 5, align: 'right' });
                doc.text(String(item.quantity || 1), chColX[4], y + 4.5, { width: chColW[4], align: 'center' });
                doc.font('Helvetica-Bold').fontSize(7.5);
                doc.text(fmtCurrency(item.taxableValue || item.amount || (item.rate * item.quantity)), chColX[5], y + 4.5, { width: chColW[5] - 5, align: 'right' });
                y += chRowH;
            });
            // Outer border of charges table
            doc.rect(leftX, chargesTableTop, contentWidth, y - chargesTableTop).stroke(borderDark);
            // ==========================================
            // 5. TOTALS BREAKDOWN (RIGHT-ALIGNED)
            // ==========================================
            const totalsW = 215;
            const totalsX = rightX - totalsW;
            const totalRowH = isShortInvoice ? 14 : 12.5;
            const subtotalTaxable = invoice.taxableAmount || 361600;
            const cgstAmt = invoice.cgstAmount !== undefined ? invoice.cgstAmount : 32544;
            const sgstAmt = invoice.sgstAmount !== undefined ? invoice.sgstAmount : 32544;
            const igstAmt = invoice.igstAmount !== undefined ? invoice.igstAmount : 0;
            const grandTotal = invoice.grandTotal || 426688;
            const cgstRate = invoice.cgstRate || 9;
            const sgstRate = invoice.sgstRate || 9;
            const igstRate = invoice.igstRate || 18;
            // Subtotal Taxable
            doc.rect(totalsX, y, totalsW, totalRowH).fillAndStroke('#ffffff', borderLight);
            doc.font('Helvetica-Bold').fontSize(7).fillColor(textDark)
                .text('Subtotal Taxable Amount', totalsX + 6, y + 3.5, { width: 110 });
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark)
                .text(`₹ ${fmtCurrency(subtotalTaxable)}`, totalsX + 115, y + 3.5, { width: totalsW - 120, align: 'right' });
            y += totalRowH;
            if (igstAmt > 0) {
                doc.rect(totalsX, y, totalsW, totalRowH).fillAndStroke('#ffffff', borderLight);
                doc.font('Helvetica').fontSize(7).fillColor(textDark)
                    .text(`IGST @ ${igstRate}%`, totalsX + 6, y + 3.5, { width: 110 });
                doc.font('Helvetica').fontSize(7).fillColor(textDark)
                    .text(`₹ ${fmtCurrency(igstAmt)}`, totalsX + 115, y + 3.5, { width: totalsW - 120, align: 'right' });
                y += totalRowH;
            }
            else {
                doc.rect(totalsX, y, totalsW, totalRowH).fillAndStroke('#ffffff', borderLight);
                doc.font('Helvetica').fontSize(7).fillColor(textDark)
                    .text(`CGST @ ${cgstRate}%`, totalsX + 6, y + 3.5, { width: 110 });
                doc.font('Helvetica').fontSize(7).fillColor(textDark)
                    .text(`₹ ${fmtCurrency(cgstAmt)}`, totalsX + 115, y + 3.5, { width: totalsW - 120, align: 'right' });
                y += totalRowH;
                doc.rect(totalsX, y, totalsW, totalRowH).fillAndStroke('#ffffff', borderLight);
                doc.font('Helvetica').fontSize(7).fillColor(textDark)
                    .text(`SGST @ ${sgstRate}%`, totalsX + 6, y + 3.5, { width: 110 });
                doc.font('Helvetica').fontSize(7).fillColor(textDark)
                    .text(`₹ ${fmtCurrency(sgstAmt)}`, totalsX + 115, y + 3.5, { width: totalsW - 120, align: 'right' });
                y += totalRowH;
            }
            // Total Invoice Value Row (Prominently Highlighted)
            const grandTotalH = isShortInvoice ? 17 : 15;
            doc.rect(totalsX, y, totalsW, grandTotalH).fillAndStroke('#f1f5f9', borderDark);
            doc.font('Helvetica-Bold').fontSize(8.5).fillColor(textDark)
                .text('Total Invoice Value (INR)', totalsX + 6, y + 4.5, { width: 110 });
            doc.font('Helvetica-Bold').fontSize(10).fillColor(mskRed)
                .text(`₹ ${fmtCurrency(grandTotal)}`, totalsX + 115, y + 4, { width: totalsW - 120, align: 'right' });
            y += grandTotalH + 5;
            // ==========================================
            // 6. AMOUNT IN WORDS
            // ==========================================
            const wordsBoxH = isShortInvoice ? 16 : 14;
            doc.rect(leftX, y, contentWidth, wordsBoxH).fillAndStroke('#f8fafc', borderDark);
            const defaultWords = 'INR Four Lakh Twenty-Six Thousand Six Hundred Eighty-Eight Only';
            let wordsText = invoice.amountInWords || defaultWords;
            if (!wordsText.toLowerCase().startsWith('inr') && !wordsText.toLowerCase().startsWith('rs')) {
                wordsText = `INR ${wordsText}`;
            }
            if (!wordsText.toLowerCase().endsWith('only')) {
                wordsText = `${wordsText} Only`;
            }
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark)
                .text(`Amount in words: ${wordsText}`, leftX + 6, y + 4, { width: contentWidth - 12 });
            y += wordsBoxH + 5;
            // ==========================================
            // 7. TERMS & CONDITIONS AND BANK REMITTANCE (TWO COLUMNS)
            // ==========================================
            const bottomBoxH = isShortInvoice ? 60 : 56;
            const termsW = 310;
            const bankW = contentWidth - termsW; // 241
            const bankX = leftX + termsW;
            // Terms box (Left)
            doc.rect(leftX, y, termsW, bottomBoxH).stroke(borderDark);
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark)
                .text('Terms & Conditions:', leftX + 6, y + 5);
            const termsList = [
                '1. Interest @ 18% p.a. will be levied if payment is not received within 14 credit days.',
                '2. All business is transacted subject to standard Freight Forwarders Association Conditions.',
                `3. ${STATUTORY_DELIVERY_NOTE}`,
            ];
            let termY = y + 15;
            doc.font('Helvetica').fontSize(5.3).fillColor(textDark);
            termsList.forEach((t) => {
                doc.text(t, leftX + 6, termY, { width: termsW - 12, lineGap: 0.8 });
                termY += t.length > 80 ? 15 : 9;
            });
            // Bank Remittance Box (Right)
            doc.rect(bankX, y, bankW, bottomBoxH).fillAndStroke('#f8fafc', borderDark);
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark)
                .text('Bank Remittance Details:', bankX + 6, y + 5);
            doc.font('Helvetica').fontSize(6.8).fillColor(textDark);
            doc.text(`Bank Name: ${settings?.bankName || 'ICICI Bank'}`, bankX + 6, y + 17);
            doc.text(`A/C Name: ${settings?.bankAccountName || 'MSK LOGISTIC SOLUTION'}`, bankX + 6, y + 27);
            doc.text(`A/C Number: ${settings?.bankAccountNo || '574005000006'}`, bankX + 6, y + 37);
            doc.text(`IFSC Code: ${settings?.bankIfsc || 'ICIC0005740'}  |  Branch: ${settings?.bankBranch || 'Dronagiri Node'}`, bankX + 6, y + 47);
            y += bottomBoxH + 5;
            // ==========================================
            // 8. SIGNATURE & SYSTEM STAMP FOOTER
            // ==========================================
            const signBoxH = isShortInvoice ? 45 : 42;
            doc.rect(leftX, y, contentWidth, signBoxH).stroke(borderDark);
            // Left Stamp
            const tokenRef = invoice.verificationToken ? invoice.verificationToken.slice(0, 12).toUpperCase() : 'VERIFIED';
            const stampText = isProforma
                ? `Generated System Stamp: MSK ERP Proforma Document (Ref: ${tokenRef})`
                : `Generated System Stamp: MSK ERP Verified Authentic (Ref: ${tokenRef})`;
            doc.font('Helvetica').fontSize(6.8).fillColor(textMuted)
                .text(stampText, leftX + 8, y + 16, { width: 280 });
            // Right Signatory
            const sigX = rightX - 190;
            doc.font('Helvetica-Bold').fontSize(8).fillColor(textDark)
                .text(`For ${settings?.companyName || 'MSK LOGISTIC SOLUTION'}`, sigX, y + 6, { width: 180, align: 'center' });
            if (settings?.signatureUrl && fs.existsSync(settings.signatureUrl)) {
                try {
                    doc.image(settings.signatureUrl, sigX + 50, y + 18, { fit: [80, 16], align: 'center' });
                }
                catch (e) {
                    // ignore
                }
            }
            doc.font('Helvetica').fontSize(7).fillColor(textMuted)
                .text('Authorised Signatory', sigX, y + 30, { width: 180, align: 'center' });
            // Bottom Page Indicator
            doc.font('Helvetica').fontSize(6).fillColor(textMuted)
                .text('Page 1 of 1', leftX, y + signBoxH + 3, { width: contentWidth, align: 'right' });
            // Finalize document
            doc.end();
        });
    }
    /**
     * Dedicated PDF Generator for Forwarding Bill matching the Excel Container Billing Format
     * (Professional_Container_Billing_Format-2.xlsx)
     */
    static async generateForwardingBillPDF(invoice, settings) {
        const verifyUrl = getDirectPdfUrl(invoice);
        let qrBuffer = null;
        try {
            qrBuffer = await QRCode.toBuffer(verifyUrl, {
                width: 110,
                margin: 1,
                color: { dark: '#0f172a', light: '#ffffff' },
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
                compress: false,
                info: {
                    Title: `Forwarding Tax Invoice - ${invoice.invoiceNumber}`,
                    Author: settings?.companyName || 'MSK LOGISTIC SOLUTION',
                },
            });
            const chunks = [];
            doc.on('data', (chunk) => chunks.push(chunk));
            doc.on('end', () => resolve(Buffer.concat(chunks)));
            doc.on('error', (err) => reject(err));
            // Draw official watermark
            doc.on('pageAdded', () => drawPageWatermark(doc));
            drawPageWatermark(doc);
            if (invoice.status === 'CANCELLED') {
                doc.on('pageAdded', () => drawCancelledWatermark(doc));
                drawCancelledWatermark(doc);
            }
            const leftX = 24;
            const contentWidth = 547;
            const rightX = leftX + contentWidth; // 571
            const borderDark = '#0f172a';
            const borderTable = '#475569';
            const borderLight = '#cbd5e1';
            const fillHeader = '#f1f5f9';
            const textDark = '#0f172a';
            const textMuted = '#475569';
            let y = 18;
            // Parse metadata from notes
            let meta = {};
            if (invoice.notes) {
                try {
                    meta = JSON.parse(invoice.notes);
                }
                catch {
                    meta = {};
                }
            }
            const containerNo = meta.containerNo || invoice.containers?.[0]?.containerNumber || '-';
            const containerSize = meta.containerSize || invoice.containers?.[0]?.size || '-';
            const jobBookingNo = meta.jobBookingNo || invoice.sbNumbers || invoice.job?.jobNumber || '-';
            const blAwbNo = meta.blAwbNo || invoice.mblHbl || '-';
            const shippingLine = meta.shippingLine || '-';
            const vesselVoyage = meta.vesselVoyage || invoice.vesselVoyage || '-';
            const cfsPort = meta.cfsPort || invoice.portOfLoading || '-';
            const vehicleNo = meta.vehicleNo || '-';
            const placeOfSupply = meta.placeOfSupply || (invoice.billToState ? `${invoice.billToState} (${invoice.billToStateCode || '27'})` : 'Maharashtra (27)');
            const supplyType = meta.supplyType || (invoice.isInterState ? 'Inter-state' : 'Intra-state');
            const reverseCharge = meta.reverseCharge || 'No';
            const isInterState = invoice.isInterState ?? false;
            const taxableAmount = invoice.taxableAmount ?? 0;
            const cgstAmount = invoice.cgstAmount ?? 0;
            const sgstAmount = invoice.sgstAmount ?? 0;
            const igstAmount = invoice.igstAmount ?? 0;
            const grandTotal = invoice.grandTotal ?? 0;
            const companyName = settings?.companyName || 'MSK LOGISTIC SOLUTION';
            const bankName = settings?.bankName || 'ICICI Bank';
            const bankAccountNo = settings?.bankAccountNo || '574005000006';
            const bankIfsc = settings?.bankIfsc || 'ICIC0005740';
            const bankBranch = settings?.bankBranch || 'Dronagiri Node (Nhava Sheva)';
            // ==========================================
            // 1. TOP HEADER (THREE-SECTION: LOGOS, COMPANY DETAILS, QR CODE)
            // ==========================================
            const headerBoxHeight = 68;
            y = drawThreeSectionHeader(doc, settings, invoice, qrBuffer, leftX, y, contentWidth, headerBoxHeight);
            y += 3;
            // ==========================================
            // 2. TITLE BAR: TAX INVOICE (Excel Row 5)
            // ==========================================
            const bannerH = 15;
            doc.rect(leftX, y, contentWidth, bannerH).fillAndStroke('#0f172a', borderDark);
            doc.font('Helvetica-Bold').fontSize(9).fillColor('#ffffff')
                .text('TAX INVOICE', leftX, y + 3, { width: contentWidth, align: 'center' });
            y += bannerH + 3;
            // ==========================================
            // 3. INVOICE METADATA GRID (Excel Rows 7 & 8)
            // ==========================================
            const metaRowH = 14;
            // Row 1
            doc.rect(leftX, y, contentWidth, metaRowH).fillAndStroke(fillHeader, borderDark);
            doc.font('Helvetica-Bold').fontSize(7).fillColor(textDark).text('Invoice No.', leftX + 6, y + 3.5);
            doc.font('Helvetica-Bold').fontSize(7).fillColor(textDark).text(invoice.invoiceNumber || '-', leftX + 65, y + 3.5, { width: 120 });
            doc.font('Helvetica-Bold').fontSize(7).text('Invoice Date', leftX + 195, y + 3.5);
            doc.font('Helvetica').fontSize(7).text(formatDate(invoice.invoiceDate), leftX + 255, y + 3.5, { width: 90 });
            doc.font('Helvetica-Bold').fontSize(7).text('Due Date', leftX + 370, y + 3.5);
            doc.font('Helvetica').fontSize(7).text(formatDate(invoice.dueDate), leftX + 425, y + 3.5, { width: 90 });
            y += metaRowH;
            // Row 2
            doc.rect(leftX, y, contentWidth, metaRowH).stroke(borderDark);
            doc.font('Helvetica-Bold').fontSize(7).fillColor(textDark).text('Place of Supply', leftX + 6, y + 3.5);
            doc.font('Helvetica').fontSize(7).fillColor(textDark).text(placeOfSupply, leftX + 75, y + 3.5, { width: 110 });
            doc.font('Helvetica-Bold').fontSize(7).text('Supply Type', leftX + 195, y + 3.5);
            doc.font('Helvetica').fontSize(7).text(supplyType, leftX + 255, y + 3.5, { width: 90 });
            doc.font('Helvetica-Bold').fontSize(7).text('Reverse Charge', leftX + 370, y + 3.5);
            doc.font('Helvetica').fontSize(7).text(reverseCharge, leftX + 445, y + 3.5, { width: 60 });
            y += metaRowH;
            // ==========================================
            // 4. TWO-COLUMN BOX: BILL TO & CONTAINER / SHIPMENT DETAILS (Excel Rows 10 - 18)
            // ==========================================
            const halfW = contentWidth / 2; // 273.5
            const midX = leftX + halfW;
            const colHeaderH = 14;
            const boxContentH = 88;
            // Headers for columns
            doc.rect(leftX, y, halfW, colHeaderH).fillAndStroke(fillHeader, borderDark);
            doc.rect(midX, y, halfW, colHeaderH).fillAndStroke(fillHeader, borderDark);
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark)
                .text('BILL TO', leftX + 8, y + 3.5, { width: halfW - 16 });
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark)
                .text('CONTAINER / SHIPMENT DETAILS', midX + 8, y + 3.5, { width: halfW - 16 });
            y += colHeaderH;
            // Left Box: BILL TO
            doc.rect(leftX, y, halfW, boxContentH).stroke(borderDark);
            doc.font('Helvetica-Bold').fontSize(7).fillColor(textDark).text('Customer Name:', leftX + 6, y + 5);
            doc.font('Helvetica-Bold').fontSize(7).text(invoice.billToName || '-', leftX + 80, y + 5, { width: halfW - 88 });
            doc.font('Helvetica-Bold').fontSize(7).text('Billing Address:', leftX + 6, y + 18);
            doc.font('Helvetica').fontSize(6.5).text(invoice.billToAddress || '-', leftX + 80, y + 18, { width: halfW - 88, height: 26 });
            doc.font('Helvetica-Bold').fontSize(7).text('Customer GSTIN:', leftX + 6, y + 52);
            doc.font('Helvetica-Bold').fontSize(7).text(invoice.billToGstin || '-', leftX + 80, y + 52, { width: halfW - 88 });
            doc.font('Helvetica-Bold').fontSize(7).text('State / State Code:', leftX + 6, y + 68);
            doc.font('Helvetica').fontSize(7).text(`${invoice.billToState || 'Maharashtra'} / ${invoice.billToStateCode || '27'}`, leftX + 80, y + 68, { width: halfW - 88 });
            // Right Box: CONTAINER / SHIPMENT DETAILS
            doc.rect(midX, y, halfW, boxContentH).stroke(borderDark);
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textDark).text('Container No.:', midX + 6, y + 4);
            doc.font('Helvetica-Bold').fontSize(7).text(containerNo, midX + 85, y + 4, { width: halfW - 92 });
            doc.font('Helvetica-Bold').fontSize(6.8).text('Size:', midX + 6, y + 14);
            doc.font('Helvetica').fontSize(6.8).text(containerSize, midX + 85, y + 14, { width: halfW - 92 });
            doc.font('Helvetica-Bold').fontSize(6.8).text('Job / Booking No.:', midX + 6, y + 24);
            doc.font('Helvetica').fontSize(6.8).text(jobBookingNo, midX + 85, y + 24, { width: halfW - 92 });
            doc.font('Helvetica-Bold').fontSize(6.8).text('BL / AWB No.:', midX + 6, y + 34);
            doc.font('Helvetica').fontSize(6.8).text(blAwbNo, midX + 85, y + 34, { width: halfW - 92 });
            doc.font('Helvetica-Bold').fontSize(6.8).text('Shipping Line:', midX + 6, y + 44);
            doc.font('Helvetica').fontSize(6.8).text(shippingLine, midX + 85, y + 44, { width: halfW - 92 });
            doc.font('Helvetica-Bold').fontSize(6.8).text('Vessel / Voyage:', midX + 6, y + 54);
            doc.font('Helvetica').fontSize(6.8).text(vesselVoyage, midX + 85, y + 54, { width: halfW - 92 });
            doc.font('Helvetica-Bold').fontSize(6.8).text('CFS / Port:', midX + 6, y + 64);
            doc.font('Helvetica').fontSize(6.8).text(cfsPort, midX + 85, y + 64, { width: halfW - 92 });
            doc.font('Helvetica-Bold').fontSize(6.8).text('Vehicle No.:', midX + 6, y + 74);
            doc.font('Helvetica').fontSize(6.8).text(vehicleNo, midX + 85, y + 74, { width: halfW - 92 });
            y += boxContentH + 3;
            // ==========================================
            // 5. 8-COLUMN CHARGES TABLE (Excel Rows 21 - 33)
            // ==========================================
            // Columns: Sr. No. (28) | Description (195) | SAC (44) | Qty (30) | Rate (54) | Taxable (66) | GST Rate (46) | GST Amount (84) = 547
            const colW = [28, 195, 44, 30, 54, 66, 46, 84];
            const tableHeaderH = 14;
            doc.rect(leftX, y, contentWidth, tableHeaderH).fillAndStroke(fillHeader, borderDark);
            let curX = leftX;
            doc.font('Helvetica-Bold').fontSize(6.5).fillColor(textDark);
            doc.text('Sr. No.', curX, y + 3.5, { width: colW[0], align: 'center' });
            curX += colW[0];
            doc.text('Description of Service', curX + 4, y + 3.5, { width: colW[1] - 4, align: 'left' });
            curX += colW[1];
            doc.text('SAC Code', curX, y + 3.5, { width: colW[2], align: 'center' });
            curX += colW[2];
            doc.text('Qty', curX, y + 3.5, { width: colW[3], align: 'right' });
            curX += colW[3];
            doc.text('Rate (INR)', curX, y + 3.5, { width: colW[4] - 4, align: 'right' });
            curX += colW[4];
            doc.text('Taxable (INR)', curX, y + 3.5, { width: colW[5] - 4, align: 'right' });
            curX += colW[5];
            doc.text('GST Rate', curX, y + 3.5, { width: colW[6], align: 'center' });
            curX += colW[6];
            doc.text('GST Amount (INR)', curX, y + 3.5, { width: colW[7] - 6, align: 'right' });
            y += tableHeaderH;
            // Items rows
            const items = invoice.items && invoice.items.length > 0 ? invoice.items : [];
            const rowHeight = 13.5;
            items.forEach((item, idx) => {
                const taxableVal = item.taxableValue ?? item.amount ?? (item.quantity * item.rate);
                const gstPct = item.igstRate || (item.cgstRate + item.sgstRate) || 18;
                const gstVal = item.igstAmount || ((item.cgstAmount || 0) + (item.sgstAmount || 0)) || Math.round(taxableVal * (gstPct / 100) * 100) / 100;
                doc.rect(leftX, y, contentWidth, rowHeight).stroke(borderLight);
                let rx = leftX;
                doc.font('Helvetica').fontSize(6.5).fillColor(textDark);
                // 1. Sr. No.
                doc.text(String(item.srNo || idx + 1), rx, y + 3, { width: colW[0], align: 'center' });
                rx += colW[0];
                // 2. Description
                doc.font('Helvetica-Bold').fontSize(6.5)
                    .text(item.description || '-', rx + 4, y + 3, { width: colW[1] - 6, height: 10 });
                rx += colW[1];
                // 3. SAC Code
                doc.font('Helvetica').fontSize(6.5)
                    .text(item.hsnSacCode || '996719', rx, y + 3, { width: colW[2], align: 'center' });
                rx += colW[2];
                // 4. Qty
                doc.text(String(item.quantity || 1), rx, y + 3, { width: colW[3], align: 'right' });
                rx += colW[3];
                // 5. Rate
                doc.text(formatCurrency(item.rate, 'INR'), rx, y + 3, { width: colW[4] - 4, align: 'right' });
                rx += colW[4];
                // 6. Taxable Amount
                doc.font('Helvetica-Bold')
                    .text(formatCurrency(taxableVal, 'INR'), rx, y + 3, { width: colW[5] - 4, align: 'right' });
                rx += colW[5];
                // 7. GST Rate
                doc.font('Helvetica')
                    .text(`${gstPct}%`, rx, y + 3, { width: colW[6], align: 'center' });
                rx += colW[6];
                // 8. GST Amount
                doc.font('Helvetica-Bold')
                    .text(formatCurrency(gstVal, 'INR'), rx, y + 3, { width: colW[7] - 6, align: 'right' });
                y += rowHeight;
            });
            // Bottom border for table
            doc.rect(leftX, y, contentWidth, 0.5).stroke(borderDark);
            y += 2;
            // ==========================================
            // 7. TOTALS BOX (Excel Rows 34 - 38)
            // ==========================================
            const totalsW = 210;
            const totalsX = rightX - totalsW;
            const totRowH = 13;
            // Taxable Value
            doc.rect(totalsX, y, totalsW, totRowH).fillAndStroke(fillHeader, borderDark);
            doc.font('Helvetica-Bold').fontSize(7).fillColor(textDark)
                .text('Total Taxable Value', totalsX + 8, y + 3);
            doc.font('Helvetica-Bold').fontSize(7.5)
                .text(`INR ${formatCurrency(taxableAmount, 'INR')}`, totalsX + 90, y + 3, { width: totalsW - 98, align: 'right' });
            y += totRowH;
            if (!isInterState) {
                // CGST
                doc.rect(totalsX, y, totalsW, totRowH).stroke(borderDark);
                doc.font('Helvetica').fontSize(7).fillColor(textDark)
                    .text('CGST', totalsX + 8, y + 3);
                doc.text(`INR ${formatCurrency(cgstAmount, 'INR')}`, totalsX + 90, y + 3, { width: totalsW - 98, align: 'right' });
                y += totRowH;
                // SGST
                doc.rect(totalsX, y, totalsW, totRowH).stroke(borderDark);
                doc.font('Helvetica').fontSize(7).fillColor(textDark)
                    .text('SGST', totalsX + 8, y + 3);
                doc.text(`INR ${formatCurrency(sgstAmount, 'INR')}`, totalsX + 90, y + 3, { width: totalsW - 98, align: 'right' });
                y += totRowH;
            }
            else {
                // IGST
                doc.rect(totalsX, y, totalsW, totRowH).stroke(borderDark);
                doc.font('Helvetica').fontSize(7).fillColor(textDark)
                    .text('IGST', totalsX + 8, y + 3);
                doc.text(`INR ${formatCurrency(igstAmount, 'INR')}`, totalsX + 90, y + 3, { width: totalsW - 98, align: 'right' });
                y += totRowH;
            }
            // Grand Total
            const gtH = 16;
            doc.rect(totalsX, y, totalsW, gtH).fillAndStroke('#0f172a', borderDark);
            doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#ffffff')
                .text('Grand Total', totalsX + 8, y + 3.5);
            doc.font('Helvetica-Bold').fontSize(9).fillColor('#ffffff')
                .text(`INR ${formatCurrency(grandTotal, 'INR')}`, totalsX + 90, y + 3.5, { width: totalsW - 98, align: 'right' });
            y += gtH + 4;
            // ==========================================
            // 8. AMOUNT IN WORDS (Excel Row 40)
            // ==========================================
            const wordsH = 14;
            const amountInWordsStr = (invoice.amountInWords || 'INR ZERO ONLY').toUpperCase();
            doc.rect(leftX, y, contentWidth, wordsH).fillAndStroke(fillHeader, borderDark);
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textDark)
                .text('Amount in Words:', leftX + 6, y + 3.5, { width: 75 });
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textDark)
                .text(amountInWordsStr, leftX + 82, y + 3.5, { width: contentWidth - 90 });
            y += wordsH + 4;
            // ==========================================
            // 9. TERMS & CONDITIONS AND BANK REMITTANCE (TWO COLUMNS)
            // ==========================================
            const bottomBoxH = 54;
            const termsW = 310;
            const bankW = contentWidth - termsW;
            const bankX = leftX + termsW;
            // Terms box (Left)
            doc.rect(leftX, y, termsW, bottomBoxH).stroke(borderDark);
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textDark)
                .text('Terms & Conditions:', leftX + 6, y + 4);
            const termsList = [
                '1. Interest @ 18% p.a. will be levied if payment is not received within 14 credit days.',
                '2. All business transacted subject to standard Freight Forwarders Association Conditions.',
                `3. ${STATUTORY_DELIVERY_NOTE}`,
            ];
            let termY = y + 13;
            doc.font('Helvetica').fontSize(5.3).fillColor(textDark);
            termsList.forEach((t) => {
                doc.text(t, leftX + 6, termY, { width: termsW - 12, lineGap: 0.8 });
                termY += t.length > 80 ? 15 : 9;
            });
            // Bank Remittance Box (Right)
            doc.rect(bankX, y, bankW, bottomBoxH).fillAndStroke('#f8fafc', borderDark);
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textDark)
                .text('Bank Remittance Details:', bankX + 6, y + 4);
            doc.font('Helvetica').fontSize(6.2).fillColor(textDark);
            doc.text(`Bank Name: ${bankName}`, bankX + 6, y + 14);
            doc.text(`A/C Name: ${companyName}`, bankX + 6, y + 22);
            doc.text(`A/C Number: ${bankAccountNo}`, bankX + 6, y + 30);
            doc.text(`IFSC: ${bankIfsc}  |  Branch: ${bankBranch}`, bankX + 6, y + 38);
            y += bottomBoxH + 4;
            // ==========================================
            // 10. SIGNATURES & STAMP
            // ==========================================
            const signH = 44;
            doc.rect(leftX, y, contentWidth, signH).stroke(borderDark);
            // Left: Customer Signature / Seal
            doc.moveTo(leftX + 20, y + 32).lineTo(leftX + 160, y + 32).stroke(borderLight);
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textDark)
                .text('Customer Signature / Seal', leftX + 20, y + 34, { width: 140, align: 'center' });
            // Right: For Company | Authorized Signatory
            const authX = rightX - 220;
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(textDark)
                .text(`For ${companyName}`, authX, y + 5, { width: 210, align: 'center' });
            if (settings?.signatureUrl && fs.existsSync(settings.signatureUrl)) {
                try {
                    doc.image(settings.signatureUrl, authX + 65, y + 15, { fit: [80, 14], align: 'center' });
                }
                catch (e) {
                    // ignore
                }
            }
            doc.moveTo(authX + 35, y + 32).lineTo(authX + 175, y + 32).stroke(borderLight);
            doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textDark)
                .text('Authorized Signatory', authX, y + 34, { width: 210, align: 'center' });
            y += signH + 4;
            // ==========================================
            // 11. DECLARATION (Excel Row 46)
            // ==========================================
            doc.font('Helvetica-Oblique').fontSize(6).fillColor(textMuted)
                .text('Declaration: We declare that this invoice shows the actual price of the services described and that all particulars are true and correct.', leftX, y, { width: contentWidth, align: 'center' });
            // Finalize document
            doc.end();
        });
    }
}

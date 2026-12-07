import ExcelJS from 'exceljs';
import { MSK_REGISTERED_OFFICE_ADDRESS, MSK_EMAIL, MSK_WEBSITE, MSK_PHONE } from '../constants/company.js';
function formatExcelDate(val) {
    if (!val)
        return '';
    if (val instanceof Date) {
        return isNaN(val.getTime()) ? '' : val.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' });
    }
    const str = String(val).trim();
    if (!str)
        return '';
    // Already DD/MM/YYYY or DD.MM.YYYY or DD-MM-YYYY
    if (/^\d{2}[./-]\d{2}[./-]\d{4}$/.test(str)) {
        return str;
    }
    const dt = new Date(str);
    if (!isNaN(dt.getTime())) {
        return dt.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' });
    }
    return str;
}
function safeParseJson(raw) {
    if (!raw)
        return {};
    if (typeof raw === 'object')
        return raw;
    try {
        return JSON.parse(String(raw));
    }
    catch {
        return {};
    }
}
export class ExcelExportService {
    /**
     * Build a clean single-worksheet A4 Landscape fit-to-1-page Excel workbook
     * containing Corporate Header -> Party/Job/Date -> Carting Details (10 cols) -> Stuffing Details (9 cols).
     */
    static async buildSingleSheetWorkbook(records, filters = {}, sessionPayload) {
        const workbook = new ExcelJS.Workbook();
        workbook.creator = 'MSK Logistics ERP';
        workbook.created = new Date();
        workbook.modified = new Date();
        const sheet = workbook.addWorksheet('MSK Operations Report', {
            views: [{ showGridLines: true }],
            pageSetup: {
                paperSize: 9, // A4
                orientation: 'landscape',
                fitToPage: true,
                fitToWidth: 1,
                fitToHeight: 1,
                horizontalCentered: true,
                margins: {
                    left: 0.25,
                    right: 0.25,
                    top: 0.3,
                    bottom: 0.3,
                    header: 0.15,
                    footer: 0.15,
                },
            },
        });
        // Fixed 10 columns matching Section 1 (10 cols); Section 2 uses cols 1..9 cleanly.
        sheet.columns = [
            { key: 'col1', width: 16 }, // Sr. No. / Container No.
            { key: 'col2', width: 17 }, // Job No. / Type
            { key: 'col3', width: 22 }, // Customer Operations / Cargo Type
            { key: 'col4', width: 14 }, // Carting Date / Gate In Date
            { key: 'col5', width: 22 }, // Exporter / Gate Out
            { key: 'col6', width: 16 }, // Pkg / Shipping Bill No.
            { key: 'col7', width: 19 }, // Booking / Shipping Line
            { key: 'col8', width: 15 }, // Empty In Date / Seal No.
            { key: 'col9', width: 20 }, // Container No. / Exporter
            { key: 'col10', width: 15 }, // Stuffing Date
        ];
        const cartingRows = [];
        const stuffingRows = [];
        let partyDisplay = sessionPayload?.partyName || filters.customerName || '';
        let jobDisplay = sessionPayload?.jobNumber || filters.jobNumber || '';
        let dateDisplay = sessionPayload?.reportDate || filters.reportDate || '';
        if (sessionPayload && (sessionPayload.cartingRows?.length || sessionPayload.stuffingRows?.length)) {
            for (const r of sessionPayload.cartingRows || []) {
                cartingRows.push(r);
            }
            for (const s of sessionPayload.stuffingRows || []) {
                stuffingRows.push(s);
            }
        }
        else {
            records.forEach((rec, idx) => {
                const meta = safeParseJson(rec.remarks);
                if (!partyDisplay) {
                    partyDisplay = meta.cartingDetails?.customerOperations || meta.customerName || rec.exporterName || '';
                }
                if (!jobDisplay && meta.jobNumber) {
                    jobDisplay = meta.jobNumber;
                }
                if (!dateDisplay && (rec.operationDate || meta.reportDate)) {
                    dateDisplay = formatExcelDate(rec.operationDate || meta.reportDate);
                }
                const explicitCarting = Array.isArray(meta.cartingRows) && meta.cartingRows.length > 0
                    ? meta.cartingRows
                    : (meta.cartingDetails ? [meta.cartingDetails] : []);
                const explicitStuffing = Array.isArray(meta.stuffingRows) && meta.stuffingRows.length > 0
                    ? meta.stuffingRows
                    : (meta.stuffingDetails ? [meta.stuffingDetails] : []);
                if (explicitCarting.length > 0) {
                    explicitCarting.forEach((c, cIdx) => {
                        cartingRows.push({
                            srNo: c.srNo || `${idx + 1}${explicitCarting.length > 1 ? `.${cIdx + 1}` : ''}`,
                            jobNumber: c.jobNumber || meta.jobNumber || '',
                            customerOperations: c.customerOperations || meta.customerName || rec.exporterName || '',
                            cartingDate: c.cartingDate || meta.cartingDate || '',
                            exporterName: c.exporterName || rec.exporterName || '',
                            pkg: c.pkg ?? meta.pkg ?? '',
                            bookingNumber: c.bookingNumber || meta.bookingNumber || '',
                            emptyInDate: c.emptyInDate || meta.emptyInDate || '',
                            containerNumber: c.containerNumber || rec.containerNumber || '',
                            stuffingDate: c.stuffingDate || meta.stuffingDate || '',
                        });
                    });
                }
                else {
                    const containers = Array.isArray(meta.containers) && meta.containers.length > 0
                        ? meta.containers
                        : [{
                                containerNumber: rec.containerNumber || '',
                                emptyInDate: meta.emptyInDate || '',
                                cartingDate: meta.cartingDate || '',
                                stuffingDate: meta.stuffingDate || '',
                                bookingNumber: meta.bookingNumber || '',
                            }];
                    containers.forEach((c, cIdx) => {
                        cartingRows.push({
                            srNo: meta.srNo || `${idx + 1}${containers.length > 1 ? `.${cIdx + 1}` : ''}`,
                            jobNumber: meta.jobNumber || '',
                            customerOperations: meta.customerName || rec.exporterName || '',
                            cartingDate: c.cartingDate || meta.cartingDate || '',
                            exporterName: rec.exporterName || meta.exporterName || '',
                            pkg: meta.pkg ?? '',
                            bookingNumber: c.bookingNumber || meta.bookingNumber || '',
                            emptyInDate: c.emptyInDate || meta.emptyInDate || '',
                            containerNumber: c.containerNumber || rec.containerNumber || '',
                            stuffingDate: c.stuffingDate || meta.stuffingDate || '',
                        });
                    });
                }
                if (explicitStuffing.length > 0) {
                    explicitStuffing.forEach((s) => {
                        stuffingRows.push({
                            containerNumber: s.containerNumber || rec.containerNumber || '',
                            type: s.type || rec.containerType || '',
                            cargoType: s.cargoType || '',
                            gateInDate: s.gateInDate || meta.gateInDate || '',
                            gateOutDate: s.gateOutDate || meta.gateOutDate || '',
                            shippingBillNo: s.shippingBillNo || '',
                            shippingLine: s.shippingLine || rec.shippingLine || '',
                            sealNumber: s.sealNumber || rec.sealNumber || '',
                            exporterName: s.exporterName || rec.exporterName || '',
                        });
                    });
                }
                else {
                    const containers = Array.isArray(meta.containers) && meta.containers.length > 0
                        ? meta.containers
                        : [{
                                containerNumber: rec.containerNumber || '',
                                type: rec.containerType || '',
                                gateInDate: meta.gateInDate || '',
                                gateOutDate: meta.gateOutDate || '',
                                sealNumber: rec.sealNumber || '',
                            }];
                    containers.forEach((c) => {
                        stuffingRows.push({
                            containerNumber: c.containerNumber || rec.containerNumber || '',
                            type: c.type || rec.containerType || '',
                            cargoType: c.cargoType || meta.cargoType || '',
                            gateInDate: c.gateInDate || meta.gateInDate || '',
                            gateOutDate: c.gateOutDate || meta.gateOutDate || '',
                            shippingBillNo: c.shippingBillNo || meta.shippingBillNo || '',
                            shippingLine: c.shippingLine || rec.shippingLine || '',
                            sealNumber: c.sealNumber || rec.sealNumber || '',
                            exporterName: rec.exporterName || meta.exporterName || '',
                        });
                    });
                }
            });
        }
        if (!dateDisplay) {
            dateDisplay = formatExcelDate(new Date());
        }
        const navyHex = 'FF0F294A';
        const redHex = 'FFDC2626';
        const subHeaderHex = 'FFEEF3F8';
        const zebraHex = 'FFF8FAFC';
        const borderHex = 'FF94A3B8';
        const darkBorderHex = 'FF0F294A';
        const thinBorder = {
            top: { style: 'thin', color: { argb: borderHex } },
            left: { style: 'thin', color: { argb: borderHex } },
            bottom: { style: 'thin', color: { argb: borderHex } },
            right: { style: 'thin', color: { argb: borderHex } },
        };
        const headerBorder = {
            top: { style: 'medium', color: { argb: darkBorderHex } },
            left: { style: 'thin', color: { argb: darkBorderHex } },
            bottom: { style: 'medium', color: { argb: darkBorderHex } },
            right: { style: 'thin', color: { argb: darkBorderHex } },
        };
        // 1. TOP CORPORATE HEADING
        sheet.mergeCells('A1:J1');
        const titleCell = sheet.getCell('A1');
        titleCell.value = 'MSK LOGISTIC SOLUTION — DAILY OPERATIONS REPORT (CARTING & STUFFING)';
        titleCell.font = { name: 'Calibri', size: 15, bold: true, color: { argb: redHex } };
        titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
        titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };
        sheet.getRow(1).height = 26;
        // Company Address & Official Contact Row
        sheet.mergeCells('A2:J2');
        const addrCell = sheet.getCell('A2');
        addrCell.value = `${MSK_REGISTERED_OFFICE_ADDRESS} | Phone: ${MSK_PHONE} | Web: ${MSK_WEBSITE} | Email: ${MSK_EMAIL}`;
        addrCell.font = { name: 'Calibri', size: 9, color: { argb: 'FF334155' } };
        addrCell.alignment = { horizontal: 'center', vertical: 'middle' };
        addrCell.border = { bottom: { style: 'medium', color: { argb: darkBorderHex } } };
        sheet.getRow(2).height = 17;
        // 2. CLIENT / PARTY NAME, JOB NUMBER & DATE BAR (Row 3)
        sheet.mergeCells('A3:D3');
        sheet.mergeCells('E3:G3');
        sheet.mergeCells('H3:J3');
        const metaRow = sheet.getRow(3);
        metaRow.height = 21;
        const cParty = sheet.getCell('A3');
        cParty.value = `Client / Party Name: ${partyDisplay || '-'}`;
        cParty.font = { name: 'Calibri', size: 10, bold: true, color: { argb: navyHex } };
        cParty.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: subHeaderHex } };
        cParty.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
        cParty.border = thinBorder;
        const cJob = sheet.getCell('E3');
        cJob.value = `Job Number: ${jobDisplay || '-'}`;
        cJob.font = { name: 'Calibri', size: 10, bold: true, color: { argb: navyHex } };
        cJob.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: subHeaderHex } };
        cJob.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
        cJob.border = thinBorder;
        const cDate = sheet.getCell('H3');
        cDate.value = `Date: ${dateDisplay}`;
        cDate.font = { name: 'Calibri', size: 10, bold: true, color: { argb: navyHex } };
        cDate.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: subHeaderHex } };
        cDate.alignment = { horizontal: 'right', vertical: 'middle', indent: 1 };
        cDate.border = thinBorder;
        // Spacer Row 4
        sheet.getRow(4).height = 8;
        // =========================================================================
        // 3. SECTION 1: CARTING DETAILS (EXACT 10 COLUMNS IN ORDER)
        // =========================================================================
        sheet.mergeCells('A5:J5');
        const sec1Banner = sheet.getCell('A5');
        sec1Banner.value = 'SECTION 1: CARTING DETAILS';
        sec1Banner.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
        sec1Banner.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: navyHex } };
        sec1Banner.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
        sheet.getRow(5).height = 20;
        const cartingHeaders = [
            'Sr No.',
            'Job No.',
            'Customer Operations',
            'Carting Date',
            'Exporter',
            'Pkg.',
            'Booking',
            'Empty In Date',
            'Container No.',
            'Stuffing Date',
        ];
        const cartingHeaderRow = sheet.getRow(6);
        cartingHeaderRow.height = 22;
        cartingHeaders.forEach((h, i) => {
            const cell = cartingHeaderRow.getCell(i + 1);
            cell.value = h;
            cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: navyHex } };
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: subHeaderHex } };
            cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
            cell.border = headerBorder;
        });
        const effectiveCartingRows = cartingRows.length > 0
            ? cartingRows
            : [{ srNo: '1', jobNumber: jobDisplay, customerOperations: partyDisplay }];
        let currentRow = 7;
        effectiveCartingRows.forEach((r, idx) => {
            const row = sheet.getRow(currentRow);
            row.height = 20;
            const vals = [
                r.srNo !== undefined && r.srNo !== '' ? String(r.srNo) : String(idx + 1),
                r.jobNumber || '',
                r.customerOperations || '',
                formatExcelDate(r.cartingDate),
                r.exporterName || '',
                r.pkg !== undefined && r.pkg !== null ? String(r.pkg) : '',
                r.bookingNumber || '',
                formatExcelDate(r.emptyInDate),
                String(r.containerNumber || '').toUpperCase(),
                formatExcelDate(r.stuffingDate),
            ];
            vals.forEach((v, cIdx) => {
                const cell = row.getCell(cIdx + 1);
                cell.value = v;
                cell.font = {
                    name: 'Calibri',
                    size: 9.5,
                    bold: cIdx === 8 || cIdx === 1,
                    color: { argb: 'FF0F172A' },
                };
                if (idx % 2 === 1) {
                    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: zebraHex } };
                }
                cell.alignment = {
                    horizontal: cIdx === 0 || cIdx === 3 || cIdx === 5 || cIdx === 7 || cIdx === 9 ? 'center' : 'left',
                    vertical: 'middle',
                    wrapText: true,
                };
                cell.border = thinBorder;
            });
            currentRow++;
        });
        // Blank separator row before Section 2
        sheet.getRow(currentRow).height = 10;
        currentRow++;
        // =========================================================================
        // 4. SECTION 2: STUFFING DETAILS (EXACT 9 COLUMNS IN ORDER)
        // =========================================================================
        sheet.mergeCells(`A${currentRow}:I${currentRow}`);
        const sec2Banner = sheet.getCell(`A${currentRow}`);
        sec2Banner.value = 'SECTION 2: STUFFING DETAILS';
        sec2Banner.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
        sec2Banner.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: navyHex } };
        sec2Banner.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
        sheet.getRow(currentRow).height = 20;
        currentRow++;
        const stuffingHeaders = [
            'Container No.',
            'Type',
            'Cargo Type',
            'Gate In Date',
            'Gate Out',
            'Shipping Bill No.',
            'Shipping Line',
            'Seal No.',
            'Exporter',
        ];
        const stuffingHeaderRow = sheet.getRow(currentRow);
        stuffingHeaderRow.height = 22;
        stuffingHeaders.forEach((h, i) => {
            const cell = stuffingHeaderRow.getCell(i + 1);
            cell.value = h;
            cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: navyHex } };
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: subHeaderHex } };
            cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
            cell.border = headerBorder;
        });
        currentRow++;
        const effectiveStuffingRows = stuffingRows.length > 0
            ? stuffingRows
            : [{}];
        effectiveStuffingRows.forEach((s, idx) => {
            const row = sheet.getRow(currentRow);
            row.height = 20;
            const vals = [
                String(s.containerNumber || '').toUpperCase(),
                s.type || '',
                s.cargoType || '',
                formatExcelDate(s.gateInDate),
                formatExcelDate(s.gateOutDate),
                s.shippingBillNo || '',
                s.shippingLine || '',
                s.sealNumber || '',
                s.exporterName || '',
            ];
            vals.forEach((v, cIdx) => {
                const cell = row.getCell(cIdx + 1);
                cell.value = v;
                cell.font = {
                    name: 'Calibri',
                    size: 9.5,
                    bold: cIdx === 0 || cIdx === 7,
                    color: { argb: 'FF0F172A' },
                };
                if (idx % 2 === 1) {
                    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: zebraHex } };
                }
                cell.alignment = {
                    horizontal: cIdx === 1 || cIdx === 3 || cIdx === 4 ? 'center' : 'left',
                    vertical: 'middle',
                    wrapText: true,
                };
                cell.border = thinBorder;
            });
            currentRow++;
        });
        // Configure readable A4 pagination: fit cleanly onto 1 A4 Landscape page for standard volumes (<= 22 data rows),
        // and switch to legible width-fit multi-page pagination when row volume is large.
        const totalDataRows = effectiveCartingRows.length + effectiveStuffingRows.length;
        const paginationMode = totalDataRows > 22 ? 'MULTI_PAGE_READABLE' : 'ONE_PAGE_FIT';
        if (paginationMode === 'MULTI_PAGE_READABLE') {
            sheet.pageSetup.fitToWidth = 1;
            sheet.pageSetup.fitToHeight = 0;
        }
        // Footer Note
        sheet.getRow(currentRow).height = 8;
        currentRow++;
        sheet.mergeCells(`A${currentRow}:J${currentRow}`);
        const footerCell = sheet.getCell(`A${currentRow}`);
        footerCell.value = `MSK LOGISTIC SOLUTION ERP  |  ${paginationMode === 'MULTI_PAGE_READABLE' ? 'Multi-Page Readable A4 Landscape' : 'One-Page A4 Landscape'} Operational Summary  |  Exported on ${new Date().toLocaleDateString('en-GB')}`;
        footerCell.font = { name: 'Calibri', size: 8.5, italic: true, color: { argb: 'FF64748B' } };
        footerCell.alignment = { horizontal: 'right', vertical: 'middle' };
        return { workbook, paginationMode, totalDataRows };
    }
    /**
     * Streams the unified single-sheet A4 Landscape Excel (.xlsx) report to the Express Response
     */
    static async generateOperationalExcel(records, filters, res, sessionPayload) {
        const { workbook, paginationMode, totalDataRows } = await this.buildSingleSheetWorkbook(records, filters, sessionPayload);
        const fileNameDate = new Date().toISOString().slice(0, 10);
        const filename = `MSK_Operations_Report_${fileNameDate}.xlsx`;
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.setHeader('X-Excel-Pagination', paginationMode);
        res.setHeader('X-Excel-Rows', String(totalDataRows));
        await workbook.xlsx.write(res);
        res.end();
    }
}

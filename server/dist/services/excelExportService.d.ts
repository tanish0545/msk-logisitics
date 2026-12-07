import ExcelJS from 'exceljs';
import { Response } from 'express';
export interface ExcelExportFilters {
    startDate?: string;
    endDate?: string;
    customerId?: string;
    customerName?: string;
    operatorId?: string;
    operatorName?: string;
    searchQuery?: string;
    jobNumber?: string;
    reportDate?: string;
}
export interface CartingExcelRow {
    srNo?: string | number;
    jobNumber?: string;
    customerOperations?: string;
    cartingDate?: string;
    exporterName?: string;
    pkg?: string | number;
    bookingNumber?: string;
    emptyInDate?: string;
    containerNumber?: string;
    stuffingDate?: string;
}
export interface StuffingExcelRow {
    containerNumber?: string;
    type?: string;
    cargoType?: string;
    gateInDate?: string;
    gateOutDate?: string;
    shippingBillNo?: string;
    shippingLine?: string;
    sealNumber?: string;
    exporterName?: string;
}
export interface UnifiedOperationalExcelPayload {
    partyName?: string;
    jobNumber?: string;
    reportDate?: string;
    cartingRows: CartingExcelRow[];
    stuffingRows: StuffingExcelRow[];
}
export declare class ExcelExportService {
    /**
     * Build a clean single-worksheet A4 Landscape fit-to-1-page Excel workbook
     * containing Corporate Header -> Party/Job/Date -> Carting Details (10 cols) -> Stuffing Details (9 cols).
     */
    static buildSingleSheetWorkbook(records: any[], filters?: ExcelExportFilters, sessionPayload?: UnifiedOperationalExcelPayload | null): Promise<{
        workbook: ExcelJS.Workbook;
        paginationMode: 'ONE_PAGE_FIT' | 'MULTI_PAGE_READABLE';
        totalDataRows: number;
    }>;
    /**
     * Streams the unified single-sheet A4 Landscape Excel (.xlsx) report to the Express Response
     */
    static generateOperationalExcel(records: any[], filters: ExcelExportFilters, res: Response, sessionPayload?: UnifiedOperationalExcelPayload | null): Promise<void>;
}

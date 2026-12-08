export interface WaraiVehicleInput {
    id?: string;
    srNo?: number;
    vehicleNumber?: string;
    capacity?: string;
    hsnSacCode?: string;
    quantity?: number;
    rate?: number;
    amount?: number;
}
export interface NormalizedWaraiVehicle {
    srNo: number;
    vehicleNumber: string;
    capacity: string;
    hsnSacCode: string;
    quantity: number;
    rate: number;
    amount: number;
}
export declare function normalizeWaraiVehicles(raw?: WaraiVehicleInput[] | null): NormalizedWaraiVehicle[];
export declare function formatWaraiVehicleLine(vehicleNumber: string, capacity: string | undefined | null, index: number): string;
export interface TaxInvoiceDisplayRow {
    kind: 'regular' | 'warai-header' | 'warai-vehicle';
    srNoDisplay: string;
    description: string;
    hsnSacCode: string;
    quantity: number | null;
    rate: number | null;
    amount: number | null;
}
export declare function buildTaxInvoiceDisplayRows(regularItems: Array<{
    srNo?: number;
    description?: string;
    hsnSacCode?: string;
    quantity?: number;
    rate?: number;
    amount?: number;
}>, waraiVehicles?: WaraiVehicleInput[] | null, waraiInsertAfter?: number | null): TaxInvoiceDisplayRow[];

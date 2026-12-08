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

export function normalizeWaraiVehicles(raw?: WaraiVehicleInput[] | null): NormalizedWaraiVehicle[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((v) => v && String(v.vehicleNumber || '').trim().length > 0)
    .map((v, idx) => {
      const qty = Math.max(0, Number(v.quantity ?? 1) || 0);
      const rate = Math.max(0, Number(v.rate ?? 0) || 0);
      const amount = Math.round(qty * rate * 100) / 100;
      return {
        srNo: idx + 1,
        vehicleNumber: String(v.vehicleNumber || '').trim().toUpperCase(),
        capacity: String(v.capacity || '').trim().toUpperCase(),
        hsnSacCode: String(v.hsnSacCode || '999799').trim() || '999799',
        quantity: qty,
        rate,
        amount,
      };
    });
}

export function formatWaraiVehicleLine(vehicleNumber: string, capacity: string | undefined | null, index: number): string {
  const num = String(vehicleNumber || '').trim().toUpperCase();
  const cap = String(capacity || '').trim().toUpperCase();
  return cap ? `Vehicle No. ${index + 1}: ${num} (${cap})` : `Vehicle No. ${index + 1}: ${num}`;
}

export interface TaxInvoiceDisplayRow {
  kind: 'regular' | 'warai-header' | 'warai-vehicle';
  srNoDisplay: string;
  description: string;
  hsnSacCode: string;
  quantity: number | null;
  rate: number | null;
  amount: number | null;
}

export function buildTaxInvoiceDisplayRows(
  regularItems: Array<{
    srNo?: number;
    description?: string;
    hsnSacCode?: string;
    quantity?: number;
    rate?: number;
    amount?: number;
  }>,
  waraiVehicles?: WaraiVehicleInput[] | null,
  waraiInsertAfter?: number | null
): TaxInvoiceDisplayRow[] {
  const items = Array.isArray(regularItems) ? regularItems : [];
  const vehicles = normalizeWaraiVehicles(waraiVehicles);
  const insertAfter =
    typeof waraiInsertAfter === 'number' && Number.isFinite(waraiInsertAfter)
      ? Math.max(0, Math.min(items.length, Math.floor(waraiInsertAfter)))
      : items.length;

  const rows: TaxInvoiceDisplayRow[] = [];
  let srCounter = 1;

  const pushWaraiBlock = () => {
    if (vehicles.length === 0) return;
    rows.push({
      kind: 'warai-header',
      srNoDisplay: String(srCounter++),
      description: 'WARAI CHARGES:',
      hsnSacCode: '',
      quantity: null,
      rate: null,
      amount: null,
    });
    vehicles.forEach((v, vIdx) => {
      rows.push({
        kind: 'warai-vehicle',
        srNoDisplay: '',
        description: formatWaraiVehicleLine(v.vehicleNumber, v.capacity, vIdx),
        hsnSacCode: v.hsnSacCode || '999799',
        quantity: v.quantity,
        rate: v.rate,
        amount: v.amount,
      });
    });
  };

  for (let i = 0; i <= items.length; i++) {
    if (i === insertAfter) {
      pushWaraiBlock();
    }
    if (i < items.length) {
      const it = items[i];
      const qty = Number(it.quantity ?? 1);
      const rate = Number(it.rate ?? 0);
      const amt = it.amount !== undefined && it.amount !== null ? Number(it.amount) : Math.round(qty * rate * 100) / 100;
      rows.push({
        kind: 'regular',
        srNoDisplay: String(srCounter++),
        description: String(it.description || '').toUpperCase(),
        hsnSacCode: String(it.hsnSacCode || '999799'),
        quantity: qty,
        rate,
        amount: amt,
      });
    }
  }

  return rows;
}

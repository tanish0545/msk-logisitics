export const HT_DEFAULT_SAC_CODE = '999799';

export const DEFAULT_HT_SERVICE_DESCRIPTIONS = [
  'EXPORT DOCKSTUFF H&T CHARGES',
  'LOGISTICS SERVICE CHARGES',
  'LASHING & CHOCKING',
  'HAZ STICKER CHARGES',
  'WOODEN PLYWOOD CHARGES',
  'AIR CHARGES',
  'FUMIGATION CHARGES',
  'FORM 13 VGM CHARGES',
  'ODC SURVEY REPORT CHARGES',
  'PLUG IN CHARGES',
  'HANDLING & LIFTING YARD CHARGES',
] as const;

export function normalizeHtServiceKey(value?: string | null): string {
  return String(value || '')
    .trim()
    .toUpperCase()
    .replace(/[-–—]/g, ' ')
    .replace(/\s+/g, ' ');
}

export function isStandardHtServiceDescription(value?: string | null): boolean {
  const key = normalizeHtServiceKey(value);
  return DEFAULT_HT_SERVICE_DESCRIPTIONS.some((opt) => normalizeHtServiceKey(opt) === key);
}

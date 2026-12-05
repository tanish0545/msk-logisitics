export const HT_DEFAULT_SAC_CODE = '999799';

export interface HtPresetSeedSpec {
  code: string;
  name: string;
  legacyRateSourceCode?: string;
}

export const DEFAULT_HT_SERVICE_SPECS: HtPresetSeedSpec[] = [
  { code: 'HT-01', name: 'EXPORT DOCKSTUFF H&T CHARGES', legacyRateSourceCode: 'CHG-HT-01' },
  { code: 'HT-02', name: 'LOGISTICS SERVICE CHARGES', legacyRateSourceCode: 'CHG-LOG-02' },
  { code: 'HT-03', name: 'LASHING & CHOCKING', legacyRateSourceCode: 'CHG-LASH-03' },
  { code: 'HT-04', name: 'HAZ STICKER CHARGES', legacyRateSourceCode: 'CHG-HAZ-04' },
  { code: 'HT-05', name: 'WOODEN PLYWOOD CHARGES', legacyRateSourceCode: 'CHG-PLY-05' },
  { code: 'HT-06', name: 'AIR CHARGES' },
  { code: 'HT-07', name: 'FUMIGATION CHARGES', legacyRateSourceCode: 'CHG-FUM-06' },
  { code: 'HT-08', name: 'FORM 13 VGM CHARGES' },
  { code: 'HT-09', name: 'ODC SURVEY REPORT CHARGES' },
  { code: 'HT-10', name: 'PLUG IN CHARGES' },
  { code: 'HT-11', name: 'HANDLING & LIFTING YARD CHARGES' },
];

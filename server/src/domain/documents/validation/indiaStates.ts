export interface IndiaStateInfo {
  code: string;
  name: string;
  abbreviation: string;
  isUnionTerritoryWithoutLegislature: boolean;
}

/**
 * Domestic Indian GST state/UT codes (CBIC / GSTN).
 * Code 97 ("Other Territory") is intentionally excluded from ordinary domestic initial scope.
 * UTs without legislature (CGST + UTGST intra-state): 04, 26, 31, 35, 38.
 */
export const INDIA_GST_STATES: ReadonlyArray<IndiaStateInfo> = [
  { code: '01', name: 'Jammu and Kashmir', abbreviation: 'JK', isUnionTerritoryWithoutLegislature: false },
  { code: '02', name: 'Himachal Pradesh', abbreviation: 'HP', isUnionTerritoryWithoutLegislature: false },
  { code: '03', name: 'Punjab', abbreviation: 'PB', isUnionTerritoryWithoutLegislature: false },
  { code: '04', name: 'Chandigarh', abbreviation: 'CH', isUnionTerritoryWithoutLegislature: true },
  { code: '05', name: 'Uttarakhand', abbreviation: 'UK', isUnionTerritoryWithoutLegislature: false },
  { code: '06', name: 'Haryana', abbreviation: 'HR', isUnionTerritoryWithoutLegislature: false },
  { code: '07', name: 'Delhi', abbreviation: 'DL', isUnionTerritoryWithoutLegislature: false },
  { code: '08', name: 'Rajasthan', abbreviation: 'RJ', isUnionTerritoryWithoutLegislature: false },
  { code: '09', name: 'Uttar Pradesh', abbreviation: 'UP', isUnionTerritoryWithoutLegislature: false },
  { code: '10', name: 'Bihar', abbreviation: 'BR', isUnionTerritoryWithoutLegislature: false },
  { code: '11', name: 'Sikkim', abbreviation: 'SK', isUnionTerritoryWithoutLegislature: false },
  { code: '12', name: 'Arunachal Pradesh', abbreviation: 'AR', isUnionTerritoryWithoutLegislature: false },
  { code: '13', name: 'Nagaland', abbreviation: 'NL', isUnionTerritoryWithoutLegislature: false },
  { code: '14', name: 'Manipur', abbreviation: 'MN', isUnionTerritoryWithoutLegislature: false },
  { code: '15', name: 'Mizoram', abbreviation: 'MZ', isUnionTerritoryWithoutLegislature: false },
  { code: '16', name: 'Tripura', abbreviation: 'TR', isUnionTerritoryWithoutLegislature: false },
  { code: '17', name: 'Meghalaya', abbreviation: 'ML', isUnionTerritoryWithoutLegislature: false },
  { code: '18', name: 'Assam', abbreviation: 'AS', isUnionTerritoryWithoutLegislature: false },
  { code: '19', name: 'West Bengal', abbreviation: 'WB', isUnionTerritoryWithoutLegislature: false },
  { code: '20', name: 'Jharkhand', abbreviation: 'JH', isUnionTerritoryWithoutLegislature: false },
  { code: '21', name: 'Odisha', abbreviation: 'OD', isUnionTerritoryWithoutLegislature: false },
  { code: '22', name: 'Chhattisgarh', abbreviation: 'CG', isUnionTerritoryWithoutLegislature: false },
  { code: '23', name: 'Madhya Pradesh', abbreviation: 'MP', isUnionTerritoryWithoutLegislature: false },
  { code: '24', name: 'Gujarat', abbreviation: 'GJ', isUnionTerritoryWithoutLegislature: false },
  { code: '26', name: 'Dadra and Nagar Haveli and Daman and Diu', abbreviation: 'DN', isUnionTerritoryWithoutLegislature: true },
  { code: '27', name: 'Maharashtra', abbreviation: 'MH', isUnionTerritoryWithoutLegislature: false },
  { code: '29', name: 'Karnataka', abbreviation: 'KA', isUnionTerritoryWithoutLegislature: false },
  { code: '30', name: 'Goa', abbreviation: 'GA', isUnionTerritoryWithoutLegislature: false },
  { code: '31', name: 'Lakshadweep', abbreviation: 'LD', isUnionTerritoryWithoutLegislature: true },
  { code: '32', name: 'Kerala', abbreviation: 'KL', isUnionTerritoryWithoutLegislature: false },
  { code: '33', name: 'Tamil Nadu', abbreviation: 'TN', isUnionTerritoryWithoutLegislature: false },
  { code: '34', name: 'Puducherry', abbreviation: 'PY', isUnionTerritoryWithoutLegislature: false },
  { code: '35', name: 'Andaman and Nicobar Islands', abbreviation: 'AN', isUnionTerritoryWithoutLegislature: true },
  { code: '36', name: 'Telangana', abbreviation: 'TS', isUnionTerritoryWithoutLegislature: false },
  { code: '37', name: 'Andhra Pradesh', abbreviation: 'AP', isUnionTerritoryWithoutLegislature: false },
  { code: '38', name: 'Ladakh', abbreviation: 'LA', isUnionTerritoryWithoutLegislature: true },
];

const STATE_BY_CODE = new Map<string, IndiaStateInfo>(
  INDIA_GST_STATES.map((s) => [s.code, s])
);

export type SupplyKind = 'intra_state_sgst' | 'intra_state_utgst' | 'inter_state_igst';

export function getIndiaStateInfo(code: string | undefined | null): IndiaStateInfo | undefined {
  if (!code || typeof code !== 'string') return undefined;
  return STATE_BY_CODE.get(code.trim());
}

export function isValidDomesticStateCode(code: string | undefined | null): boolean {
  return Boolean(getIndiaStateInfo(code));
}

export function resolveDomesticSupplyKind(
  supplierStateCode: string,
  placeOfSupplyCode: string
): SupplyKind {
  const supplier = getIndiaStateInfo(supplierStateCode);
  const place = getIndiaStateInfo(placeOfSupplyCode);
  if (!supplier) {
    throw new Error(`Unsupported or missing supplier state code: "${supplierStateCode}".`);
  }
  if (!place) {
    throw new Error(`Unsupported or missing place of supply state code: "${placeOfSupplyCode}".`);
  }
  if (supplier.code !== place.code) {
    return 'inter_state_igst';
  }
  return supplier.isUnionTerritoryWithoutLegislature ? 'intra_state_utgst' : 'intra_state_sgst';
}

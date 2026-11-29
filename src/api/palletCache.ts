import type { Pallet } from './types';

// `/api/warehouse/` intentionally reports only status per cell. This small
// client-side cache holds pallet details returned by load responses and by the
// auditor dashboard so the detail modal can show real data without inventing
// or mocking an API response.
const detailsByLocation = new Map<string, Pallet>();

export function rememberPallet(pallet: Pallet): void {
  if (pallet.location_code) detailsByLocation.set(pallet.location_code, pallet);
}

export function recallPallet(locationCode: string): Pallet | undefined {
  return detailsByLocation.get(locationCode);
}

export function forgetPallet(locationCode: string): void {
  detailsByLocation.delete(locationCode);
}

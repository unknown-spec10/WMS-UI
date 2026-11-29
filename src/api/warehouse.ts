import type { WarehouseLocation, WarehousePallet } from './types';

export const EXPECTED_WAREHOUSE_CODES = new Set(
  ['A', 'B', 'C', 'D', 'E'].flatMap((column) =>
    [1, 2, 3, 4, 5].map((row) => `${column}${row}`),
  ),
);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isWarehousePallet(value: unknown): value is WarehousePallet {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'number' &&
    Number.isFinite(value.id) &&
    typeof value.pallet_number === 'string' &&
    typeof value.barcode === 'string' &&
    typeof value.product_name === 'string' &&
    typeof value.quantity === 'number' &&
    Number.isInteger(value.quantity) &&
    value.quantity > 0 &&
    typeof value.loaded_at === 'string'
  );
}

function isWarehouseLocation(value: unknown): value is WarehouseLocation {
  if (!isRecord(value)) return false;
  const { code, col, row, location_type, status, pallet } = value;
  if (
    typeof code !== 'string' ||
    !EXPECTED_WAREHOUSE_CODES.has(code) ||
    typeof col !== 'string' ||
    typeof row !== 'number' ||
    !Number.isInteger(row) ||
    col !== code[0] ||
    row !== Number(code[1])
  ) {
    return false;
  }

  const transfer = code === 'A1';
  if (
    (transfer && (location_type !== 'TRANSFER' || status !== 'TRANSFER')) ||
    (!transfer &&
      (location_type !== 'STORAGE' ||
        (status !== 'FREE' && status !== 'OCCUPIED')))
  ) {
    return false;
  }

  return pallet === null || isWarehousePallet(pallet);
}

export interface SanitizedWarehouseLocations {
  locations: WarehouseLocation[];
  valid: boolean;
}

/** Keep valid unique cells for display; validity requires the exact full grid. */
export function sanitizeWarehouseLocations(
  value: unknown,
): SanitizedWarehouseLocations {
  if (!Array.isArray(value)) return { locations: [], valid: false };

  const locations: WarehouseLocation[] = [];
  const seen = new Set<string>();
  let valid = value.length === EXPECTED_WAREHOUSE_CODES.size;
  for (const candidate of value) {
    if (!isWarehouseLocation(candidate) || seen.has(candidate.code)) {
      valid = false;
      continue;
    }
    seen.add(candidate.code);
    locations.push(candidate);
  }
  if (locations.length !== EXPECTED_WAREHOUSE_CODES.size) valid = false;
  return { locations, valid };
}

export interface SanitizedStorageLocations {
  locations: WarehouseLocation[];
  complete: boolean;
}

/** A load dialog is usable only with exactly 24 valid unique storage cells. */
export function sanitizeStorageLocations(
  value: unknown,
): SanitizedStorageLocations {
  if (!Array.isArray(value)) return { locations: [], complete: false };

  const locations: WarehouseLocation[] = [];
  const seen = new Set<string>();
  let complete = value.length === 24;
  for (const candidate of value) {
    if (
      !isWarehouseLocation(candidate) ||
      candidate.location_type !== 'STORAGE' ||
      seen.has(candidate.code)
    ) {
      complete = false;
      continue;
    }
    seen.add(candidate.code);
    locations.push(candidate);
  }
  if (locations.length !== 24) complete = false;
  return { locations, complete };
}

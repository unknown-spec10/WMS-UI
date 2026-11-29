import { getWarehouse } from '../api/service';
import { usePolledResource } from './usePolledResource';

const POLL_INTERVAL_MS = 3_000;

/** Warehouse map polling: 3 s chained timeouts, sequence-guarded. */
export function useWarehousePolling() {
  return usePolledResource(getWarehouse, POLL_INTERVAL_MS);
}

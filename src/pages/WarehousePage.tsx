import { useState } from 'react';
import { LoadPalletModal } from '../components/LoadPalletModal';
import { PalletDetailModal } from '../components/PalletDetailModal';
import { useAuth } from '../context/AuthContext';
import { useWarehousePolling } from '../hooks/useWarehousePolling';
import { sanitizeWarehouseLocations } from '../api/warehouse';
import type { LocationStatus, WarehouseLocation } from '../api/types';

const COLUMNS = ['A', 'B', 'C', 'D', 'E'];
const ROWS = [1, 2, 3, 4, 5];

type CellStatus = LocationStatus | 'UNKNOWN';

const statusLabel: Record<CellStatus, string> = {
  FREE: 'Free',
  OCCUPIED: 'Occupied',
  TRANSFER: 'Transfer',
  UNKNOWN: 'Unknown',
};

function isLocationStatus(value: unknown): value is LocationStatus {
  return value === 'FREE' || value === 'OCCUPIED' || value === 'TRANSFER';
}

function cellClass(status: CellStatus): string {
  if (status === 'TRANSFER') {
    return 'border-sky-300 bg-sky-50 hover:bg-sky-100';
  }
  if (status === 'OCCUPIED') {
    return 'border-rose-300 bg-rose-50 hover:bg-rose-100';
  }
  if (status === 'UNKNOWN') {
    return 'border-slate-300 bg-slate-100';
  }
  return 'border-emerald-300 bg-emerald-50 hover:bg-emerald-100';
}

function statusTextClass(status: CellStatus): string {
  if (status === 'TRANSFER') return 'text-sky-700';
  if (status === 'OCCUPIED') return 'text-rose-700';
  if (status === 'UNKNOWN') return 'text-slate-600';
  return 'text-emerald-700';
}

interface Selection {
  code: string;
  mode: 'detail' | 'load';
}

export function WarehousePage() {
  const { data, error, loading, refresh } = useWarehousePolling();
  const { can } = useAuth();
  const canManage = can('TECHNICIAN', 'ADMIN');
  const [selection, setSelection] = useState<Selection | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const byCode = new Map<string, WarehouseLocation>();
  const { locations, valid: validLocationPayload } =
    sanitizeWarehouseLocations(data?.locations);
  for (const location of locations) byCode.set(location.code, location);
  const locationPayloadError = Boolean(data) && !validLocationPayload;
  const canLoad = canManage && validLocationPayload;

  const handleCellClick = (code: string, status: CellStatus) => {
    if (status === 'TRANSFER' || status === 'UNKNOWN') return;
    if (status === 'OCCUPIED') {
      setSelection({ code, mode: 'detail' });
    } else if (canLoad) {
      setSelection({ code, mode: 'load' });
    }
  };

  const handleLoaded = (code: string) => {
    setBanner(`Pallet loaded into ${code}.`);
  };

  const handleUnloaded = (code: string) => {
    setBanner(`Pallet unloaded from ${code}.`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Warehouse Map
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Live 5 × 5 storage grid · synced every 3 seconds across sessions.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              if (canLoad) setSelection({ code: '', mode: 'load' });
            }}
            disabled={!canLoad}
            data-testid="load-pallet-button"
          >
            + Load Pallet
          </button>
        )}
      </div>

      {banner && (
        <div
          role="status"
          data-testid="action-banner"
          className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          <span>{banner}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-emerald-700 hover:text-emerald-900"
            aria-label="Dismiss message"
          >
            ✕
          </button>
        </div>
      )}

      {error && (
        <div className="error-box" role="alert" data-testid="warehouse-error">
          {error}
        </div>
      )}
      {locationPayloadError && (
        <div className="error-box" role="alert" data-testid="warehouse-grid-error">
          Warehouse data is incomplete or invalid: expected exactly 25 unique cells (A1–E5).
        </div>
      )}

      <section className="card p-4 sm:p-6">
        <div className="mb-5 flex flex-wrap gap-2 sm:gap-3">
          <div className="min-w-[7rem] rounded-lg bg-slate-50 px-3 py-2">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Occupied
            </div>
            <div className="text-xl font-bold text-rose-600" data-testid="summary-occupied">
              {data?.summary?.occupied ?? '—'}
            </div>
          </div>
          <div className="min-w-[7rem] rounded-lg bg-slate-50 px-3 py-2">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Free
            </div>
            <div className="text-xl font-bold text-emerald-600" data-testid="summary-free">
              {data?.summary?.free ?? '—'}
            </div>
          </div>
          <div className="min-w-[7rem] rounded-lg bg-slate-50 px-3 py-2">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Total storage
            </div>
            <div className="text-xl font-bold text-slate-900" data-testid="summary-total">
              {data?.summary?.total_storage ?? 24}
            </div>
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600 sm:text-xs">
            <span className="flex items-center gap-1.5">
              <span className="h-3 w-3 rounded border border-emerald-300 bg-emerald-50" />
              Free
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-3 w-3 rounded border border-rose-300 bg-rose-50" />
              Occupied
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-3 w-3 rounded border border-sky-300 bg-sky-50" />
              Transfer · A1
            </span>
            {locationPayloadError && (
              <span className="flex items-center gap-1.5">
                <span className="h-3 w-3 rounded border border-slate-300 bg-slate-100" />
                Unknown
              </span>
            )}
          </div>
        </div>

        {!data ? (
          loading ? (
            <div className="py-16 text-center text-sm text-slate-500">
              Loading warehouse map…
            </div>
          ) : (
            <div className="py-12 text-center" data-testid="warehouse-unavailable">
              <p className="text-sm text-slate-600">Warehouse data is unavailable.</p>
              <button
                type="button"
                className="btn-secondary mt-4"
                onClick={refresh}
                data-testid="warehouse-retry"
              >
                Retry
              </button>
            </div>
          )
        ) : (
          <div className="overflow-x-auto" data-testid="warehouse-grid">
            <div className="min-w-[320px]">
              <div className="mb-1 grid grid-cols-5 gap-1 sm:gap-2">
                {COLUMNS.map((column) => (
                  <div
                    key={column}
                    className="text-center text-[11px] font-bold uppercase tracking-wide text-slate-400 sm:text-xs"
                  >
                    {column}
                  </div>
                ))}
              </div>
              <div className="space-y-1 sm:space-y-2">
                {ROWS.map((row) => (
                  <div key={row} className="grid grid-cols-5 gap-1 sm:gap-2">
                    {COLUMNS.map((column) => {
                      const code = `${column}${row}`;
                      const location = byCode.get(code);
                      const status: CellStatus = isLocationStatus(location?.status)
                        ? location.status
                        : 'UNKNOWN';
                      const preview = location?.pallet?.pallet_number;
                      const clickable =
                        validLocationPayload &&
                        (status === 'OCCUPIED' ||
                          (status === 'FREE' && canManage));
                      return (
                        <button
                          key={code}
                          type="button"
                          onClick={() => handleCellClick(code, status)}
                          disabled={!clickable}
                          title={`${code}: ${statusLabel[status]}`}
                          className={`flex min-h-[64px] flex-col items-start justify-center overflow-hidden rounded-lg border px-1.5 py-1 text-left transition-colors sm:min-h-[78px] sm:px-2.5 sm:py-2 ${cellClass(status)} ${clickable ? 'cursor-pointer' : 'cursor-default'}`}
                          data-testid={`location-cell-${code}`}
                          data-code={code}
                          data-status={status}
                        >
                          <span className="text-xs font-bold leading-tight text-slate-900 sm:text-sm">
                            {code}
                          </span>
                          <span
                            className={`text-[10px] font-semibold leading-tight sm:text-xs ${statusTextClass(status)}`}
                          >
                            {statusLabel[status]}
                          </span>
                          {preview && (
                            <span
                              className="mt-0.5 w-full truncate text-[9px] text-slate-600 sm:text-[11px]"
                              data-testid={`cell-pallet-${code}`}
                            >
                              {preview}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {selection?.mode === 'load' && (
        <LoadPalletModal
          locations={
            validLocationPayload
              ? locations.filter((location) => location.location_type === 'STORAGE')
              : []
          }
          initialDestination={selection.code || undefined}
          onClose={() => setSelection(null)}
          onLoaded={handleLoaded}
          onRefresh={refresh}
        />
      )}

      {selection?.mode === 'detail' && (
        <PalletDetailModal
          code={selection.code}
          location={byCode.get(selection.code)}
          canUnload={canManage}
          onClose={() => setSelection(null)}
          onUnloaded={handleUnloaded}
          onRefresh={refresh}
        />
      )}
    </div>
  );
}

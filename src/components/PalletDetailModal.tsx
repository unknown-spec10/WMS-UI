import { useEffect, useState } from 'react';
import { errorMessage, unloadPallet } from '../api/service';
import { useDialogA11y } from '../hooks/useDialogA11y';
import type { WarehouseLocation, WarehousePallet } from '../api/types';

interface Props {
  code: string;
  location?: WarehouseLocation;
  canUnload: boolean;
  onClose: () => void;
  onUnloaded: (code: string) => void;
  onRefresh: () => void;
}

function DetailRow({
  label,
  value,
  testId,
}: {
  label: string;
  value: string;
  testId: string;
}) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-slate-100 py-2 last:border-0">
      <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        {label}
      </span>
      <span className="text-right text-sm font-medium text-slate-900" data-testid={testId}>
        {value}
      </span>
    </div>
  );
}

export function PalletDetailModal({
  code,
  location,
  canUnload,
  onClose,
  onUnloaded,
  onRefresh,
}: Props) {
  // Details come straight from `location.pallet` (GET /api/warehouse/). The
  // local copy only keeps the last API value visible if a polling update reports
  // the cell as FREE while this modal is open; it never invents data.
  const [details, setDetails] = useState<WarehousePallet | null>(
    () => location?.pallet ?? null,
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dialogRef = useDialogA11y<HTMLDivElement>(
    onClose,
    '[data-testid="close-modal"]',
  );

  const incomingPallet = location?.pallet;
  useEffect(() => {
    if (incomingPallet) setDetails(incomingPallet);
  }, [incomingPallet]);

  // Changing the inspected cell is the only thing that resets local state;
  // background polls must not close or reset the open modal.
  useEffect(() => {
    setDetails(location?.pallet ?? null);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  const stale = location?.status === 'FREE';
  const unloadDisabled = stale || busy;

  const handleUnload = async () => {
    setBusy(true);
    setError(null);
    try {
      await unloadPallet(code);
      onUnloaded(code);
      onRefresh();
      onClose();
    } catch (caught) {
      setError(errorMessage(caught));
      onRefresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pallet-detail-title"
        className="card max-h-[92vh] w-full max-w-lg overflow-y-auto"
        data-testid="pallet-detail-modal"
      >
        <div className="flex items-start justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 id="pallet-detail-title" className="text-lg font-bold text-slate-900">
              Pallet details · {code}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">Current occupancy record</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100"
            aria-label="Close pallet details"
            data-testid="close-modal"
          >
            ✕
          </button>
        </div>

        <div className="px-5 py-4">
          {stale && (
            <div
              className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800"
              role="status"
              data-testid="stale-pallet-banner"
            >
              This pallet was unloaded in another session
            </div>
          )}

          <dl>
            <DetailRow
              label="Pallet number"
              value={details?.pallet_number ?? '—'}
              testId="detail-pallet-number"
            />
            <DetailRow
              label="Barcode"
              value={details?.barcode ?? '—'}
              testId="detail-barcode"
            />
            <DetailRow
              label="Product"
              value={details?.product_name ?? '—'}
              testId="detail-product-name"
            />
            <DetailRow
              label="Quantity"
              value={details ? String(details.quantity) : '—'}
              testId="detail-quantity"
            />
            <DetailRow label="Location" value={code} testId="detail-location" />
            <DetailRow
              label="Loaded at"
              value={details?.loaded_at ?? '—'}
              testId="detail-loaded-at"
            />
          </dl>

          {error && (
            <div className="error-box mt-4" role="alert" data-testid="detail-error">
              {error}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-4">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Close
          </button>
          {canUnload && (
            <button
              type="button"
              className="btn-danger"
              onClick={handleUnload}
              disabled={unloadDisabled}
              data-testid="unload-button"
            >
              {busy ? 'Unloading…' : 'Unload Pallet'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

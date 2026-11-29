import { useEffect, useState } from 'react';
import { forgetPallet, recallPallet, rememberPallet } from '../api/palletCache';
import { errorMessage, getDashboard, unloadPallet } from '../api/service';
import type { Pallet, WarehouseLocation } from '../api/types';

interface Props {
  code: string;
  location?: WarehouseLocation;
  canUnload: boolean;
  canViewDetails: boolean;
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
  canViewDetails,
  onClose,
  onUnloaded,
  onRefresh,
}: Props) {
  const [details, setDetails] = useState<Pallet | undefined>(() =>
    recallPallet(code),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Only the inspected location changing resets local state; background polls
  // leave the modal (and any in-progress action) untouched.
  useEffect(() => {
    setDetails(recallPallet(code));
    setError(null);
  }, [code]);

  useEffect(() => {
    if (details || !canViewDetails) return;
    let alive = true;
    getDashboard()
      .then((dashboard) => {
        dashboard.active_pallets.forEach(rememberPallet);
        if (alive) setDetails(recallPallet(code));
      })
      .catch(() => {
        // Read-only roles without dashboard access simply see the limited view.
      });
    return () => {
      alive = false;
    };
    // Intentionally runs once per inspected cell; polling must not re-fetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, canViewDetails]);

  const stale = location?.status === 'FREE';
  const unloadDisabled = stale || busy;

  const handleUnload = async () => {
    setBusy(true);
    setError(null);
    try {
      await unloadPallet(code);
      forgetPallet(code);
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
        role="dialog"
        aria-modal="true"
        aria-labelledby="pallet-detail-title"
        className="card w-full max-w-lg overflow-hidden"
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

          {!details && !stale && (
            <p className="mb-4 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
              Detailed fields are available after this pallet is loaded in your
              session, or from the auditor dashboard.
            </p>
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

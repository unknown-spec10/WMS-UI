import { useState, type FormEvent } from 'react';
import { errorMessage, loadPallet } from '../api/service';
import { sanitizeStorageLocations } from '../api/warehouse';
import { useDialogA11y } from '../hooks/useDialogA11y';
import type { WarehouseLocation } from '../api/types';

interface Props {
  locations: WarehouseLocation[];
  initialDestination?: string;
  onClose: () => void;
  onLoaded: (code: string) => void;
  onRefresh: () => void;
}

interface FormState {
  pallet_number: string;
  barcode: string;
  product_name: string;
  quantity: string;
  destination: string;
}

function sortedStorage(locations: WarehouseLocation[]): WarehouseLocation[] {
  return sanitizeStorageLocations(locations).locations
    .slice()
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'FREE' ? -1 : 1;
      return a.code.localeCompare(b.code);
    });
}

export function LoadPalletModal({
  locations,
  initialDestination,
  onClose,
  onLoaded,
  onRefresh,
}: Props) {
  const dialogRef = useDialogA11y<HTMLFormElement>(
    onClose,
    'input:not([type="hidden"]), select, textarea',
  );

  // Initialised once and never re-synced from polling data: typing stays intact
  // while the map refreshes in the background every three seconds.
  const [form, setForm] = useState<FormState>(() => {
    const storage = sortedStorage(locations);
    const firstFree = storage.find((item) => item.status === 'FREE');
    const preselected =
      initialDestination &&
      storage.find((item) => item.code === initialDestination)?.status === 'FREE'
        ? initialDestination
        : undefined;
    return {
      pallet_number: '',
      barcode: '',
      product_name: '',
      quantity: '1',
      destination: preselected || firstFree?.code || '',
    };
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const storagePayload = sanitizeStorageLocations(locations);
  const storage = sortedStorage(storagePayload.locations);
  const incomplete = !storagePayload.complete;
  const allOccupied =
    !incomplete && storage.length === 24 && storage.every((item) => item.status === 'OCCUPIED');
  const update = (key: keyof FormState, value: string) =>
    setForm((current) => ({ ...current, [key]: value }));

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    const quantity = Number(form.quantity);
    if (!Number.isInteger(quantity) || quantity < 1) {
      setError('Quantity must be a whole number of at least 1.');
      return;
    }
    if (incomplete) {
      setError('Warehouse locations are incomplete or invalid. Loading is unavailable.');
      return;
    }
    if (allOccupied || !form.destination) {
      setError('All 24 storage locations are currently occupied');
      return;
    }
    setBusy(true);
    try {
      await loadPallet({
        pallet_number: form.pallet_number.trim(),
        barcode: form.barcode.trim(),
        product_name: form.product_name.trim(),
        quantity,
        destination: form.destination,
      });
      onRefresh();
      onLoaded(form.destination);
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
      <form
        ref={dialogRef}
        onSubmit={handleSubmit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="load-pallet-title"
        className="card max-h-[92vh] w-full max-w-lg overflow-y-auto"
        data-testid="load-pallet-modal"
      >
        <div className="flex items-start justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 id="load-pallet-title" className="text-lg font-bold text-slate-900">
              Load a pallet
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Reserve a free storage cell for incoming stock.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100"
            aria-label="Close load pallet form"
            data-testid="close-modal"
          >
            ✕
          </button>
        </div>

        <div className="grid gap-4 px-5 py-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="label" htmlFor="pallet-number">
              Pallet number
            </label>
            <input
              id="pallet-number"
              className="input"
              value={form.pallet_number}
              onChange={(event) => update('pallet_number', event.target.value)}
              required
              data-testid="pallet-number"
            />
          </div>
          <div>
            <label className="label" htmlFor="barcode">
              Barcode
            </label>
            <input
              id="barcode"
              className="input"
              value={form.barcode}
              onChange={(event) => update('barcode', event.target.value)}
              required
              data-testid="barcode"
            />
          </div>
          <div>
            <label className="label" htmlFor="quantity">
              Quantity
            </label>
            <input
              id="quantity"
              type="number"
              min={1}
              className="input"
              value={form.quantity}
              onChange={(event) => update('quantity', event.target.value)}
              required
              data-testid="quantity"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="product-name">
              Product name
            </label>
            <input
              id="product-name"
              className="input"
              value={form.product_name}
              onChange={(event) => update('product_name', event.target.value)}
              required
              data-testid="product-name"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="destination">
              Destination
            </label>
            <select
              id="destination"
              className="input"
              value={form.destination}
              onChange={(event) => update('destination', event.target.value)}
              required
              data-testid="destination"
            >
              {storage.map((location) => (
                <option
                  key={location.code}
                  value={location.code}
                  disabled={location.status === 'OCCUPIED'}
                >
                  {location.code} — {location.status === 'FREE' ? 'Free' : 'Occupied'}
                </option>
              ))}
            </select>
            {incomplete && (
              <p
                className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800"
                role="status"
                data-testid="incomplete-locations-notice"
              >
                Warehouse locations are incomplete or invalid. Loading is unavailable.
              </p>
            )}
            {allOccupied && (
              <p
                className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800"
                role="status"
                data-testid="all-occupied-notice"
              >
                All 24 storage locations are currently occupied
              </p>
            )}
            <p className="mt-1 text-xs text-slate-400">
              Transfer point A1 is not a valid storage destination.
            </p>
          </div>

          {error && (
            <div className="error-box sm:col-span-2" role="alert" data-testid="load-error">
              {error}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-4">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            className="btn-primary"
            disabled={busy || incomplete || allOccupied || !form.destination}
            data-testid="submit-load"
          >
            {busy ? 'Loading…' : 'Load Pallet'}
          </button>
        </div>
      </form>
    </div>
  );
}

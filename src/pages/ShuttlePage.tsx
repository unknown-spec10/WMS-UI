import { useEffect, useState } from 'react';
import { errorMessage, getShuttle } from '../api/service';
import type { Shuttle } from '../api/types';

function formatTimestamp(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export function ShuttlePage() {
  const [shuttle, setShuttle] = useState<Shuttle | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    getShuttle()
      .then((result) => {
        if (alive) setShuttle(result);
      })
      .catch((caught) => {
        if (alive) setError(errorMessage(caught));
      });
    return () => {
      alive = false;
    };
  }, []);

  const battery = shuttle?.battery_level ?? 0;
  const batteryColor =
    battery > 50 ? 'bg-emerald-500' : battery > 20 ? 'bg-amber-500' : 'bg-rose-500';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Shuttle Status
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Live telemetry from the automated shuttle · read-only view.
        </p>
      </div>

      {error && (
        <div className="error-box" role="alert" data-testid="shuttle-error">
          {error}
        </div>
      )}

      <section className="card max-w-2xl p-5 sm:p-7">
        {!shuttle ? (
          <p className="py-10 text-center text-sm text-slate-500">
            {error ? 'Unable to load shuttle status.' : 'Loading shuttle status…'}
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 pb-5">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-900 text-xl text-white">
                ⇄
              </div>
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Identifier
                </div>
                <div
                  className="text-xl font-bold text-slate-900"
                  data-testid="shuttle-identifier"
                >
                  {shuttle.identifier ?? 'Unknown'}
                </div>
              </div>
              <span
                className="ml-auto rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-700"
                data-testid="shuttle-status"
              >
                {shuttle.status}
              </span>
            </div>

            <div className="py-6">
              <div className="mb-2 flex items-end justify-between gap-3">
                <span className="text-sm font-medium text-slate-700">Battery level</span>
                <span
                  className="text-2xl font-bold text-slate-900"
                  data-testid="shuttle-battery"
                >
                  {battery}%
                </span>
              </div>
              <div className="h-3 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className={`h-full rounded-full ${batteryColor}`}
                  style={{ width: `${Math.min(100, Math.max(0, battery))}%` }}
                  data-testid="shuttle-battery-bar"
                />
              </div>
              <div className="mt-1 flex justify-between text-[11px] text-slate-400">
                <span>0%</span>
                <span>100%</span>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-slate-100 pt-5 text-sm">
              <span className="text-slate-500">Last updated</span>
              <span className="font-medium text-slate-900" data-testid="shuttle-updated">
                {formatTimestamp(shuttle.updated_at)}
              </span>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

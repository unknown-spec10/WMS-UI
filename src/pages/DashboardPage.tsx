import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { getDashboard } from '../api/service';
import { usePolledResource } from '../hooks/usePolledResource';

function formatTimestamp(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function KpiCard({
  label,
  value,
  testId,
  accent,
}: {
  label: string;
  value: string;
  testId: string;
  accent: string;
}) {
  return (
    <div className="card p-4 sm:p-5">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
        {label}
      </div>
      <div className={`mt-2 text-2xl font-bold sm:text-3xl ${accent}`} data-testid={testId}>
        {value}
      </div>
    </div>
  );
}

const DASHBOARD_POLL_MS = 4_000;

/** `YYYY-MM-DD` -> `MM-DD` so all seven ticks fit a 375–390 px viewport. */
function shortDateTick(value: string): string {
  return value.length >= 10 ? value.slice(5) : value;
}

export function DashboardPage() {
  // Same chained, visibility-aware, sequence-guarded polling as the map so
  // KPIs, today's live bar, pallets and movements stay current without reload.
  const { data: dashboard, error, refresh } = usePolledResource(
    getDashboard,
    DASHBOARD_POLL_MS,
  );
  const [search, setSearch] = useState('');

  const filteredPallets = useMemo(() => {
    const query = search.trim().toLowerCase();
    const pallets = dashboard?.active_pallets ?? [];
    if (!query) return pallets;
    return pallets.filter((pallet) =>
      [pallet.pallet_number, pallet.product_name, pallet.barcode, pallet.location_code]
        .some((value) => value?.toLowerCase().includes(query)),
    );
  }, [dashboard, search]);

  const utilization = dashboard?.current.total_storage
    ? Math.round(
        (dashboard.current.occupied / dashboard.current.total_storage) * 100,
      )
    : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Auditor Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Current capacity, seven-day occupancy history and stock movement log.
          </p>
        </div>
        <button
          type="button"
          className="btn-secondary"
          onClick={refresh}
          data-testid="dashboard-refresh"
        >
          Refresh now
        </button>
      </div>

      {error && (
        <div className="error-box" role="alert" data-testid="dashboard-error">
          {error}
        </div>
      )}

      {dashboard && (
        <>
          <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <KpiCard
              label="Occupied"
              value={String(dashboard.current.occupied)}
              testId="kpi-occupied"
              accent="text-rose-600"
            />
            <KpiCard
              label="Free"
              value={String(dashboard.current.free)}
              testId="kpi-free"
              accent="text-emerald-600"
            />
            <KpiCard
              label="Total storage"
              value={String(dashboard.current.total_storage)}
              testId="kpi-total"
              accent="text-slate-900"
            />
            <KpiCard
              label="Utilization"
              value={`${utilization}%`}
              testId="kpi-utilization"
              accent="text-sky-600"
            />
          </section>

          <section className="card p-4 sm:p-6">
            <div className="mb-1 flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  7-Day Occupancy History
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  The first six bars are daily snapshots; today reflects the
                  live warehouse state.
                </p>
              </div>
            </div>
            <div
              className="h-64 w-full sm:h-80"
              role="img"
              aria-label="Seven-day occupancy history"
              aria-describedby="occupancy-a11y-caption"
              data-testid="occupancy-chart"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dashboard.history} margin={{ top: 16, right: 8, left: -16, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tickFormatter={shortDateTick}
                    tick={{ fontSize: 10 }}
                    interval={0}
                  />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip labelFormatter={(label) => `Date: ${String(label)}`} />
                  <Legend />
                  <Bar dataKey="occupied" stackId="capacity" fill="#e11d48" name="Occupied" />
                  <Bar dataKey="free" stackId="capacity" fill="#10b981" name="Free" />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <table className="sr-only" data-testid="occupancy-a11y-table">
              <caption id="occupancy-a11y-caption">Seven-day occupancy history</caption>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Occupied</th>
                  <th>Free</th>
                </tr>
              </thead>
              <tbody>
                {dashboard.history.map((point) => (
                  <tr key={point.date}>
                    <td>{point.date}</td>
                    <td>{point.occupied}</td>
                    <td>{point.free}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {dashboard.history.map((point) => (
                <span
                  key={point.date}
                  className={`rounded-full px-2 py-0.5 text-[11px] ${
                    point.is_live
                      ? 'bg-sky-100 font-semibold text-sky-700'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                  data-testid={`history-day-${point.date}`}
                >
                  {point.date}
                  {point.is_live ? ' · live' : ''}
                </span>
              ))}
            </div>
          </section>

          <section className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-4 sm:px-6">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Active Pallets</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {dashboard.active_pallets.length} currently occupying storage.
                </p>
              </div>
              <input
                className="input max-w-xs"
                placeholder="Search pallets…"
                aria-label="Search active pallets"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                data-testid="pallet-search"
              />
            </div>
            <div className="overflow-x-auto" data-testid="active-pallets-table">
              <table className="min-w-[720px] w-full border-collapse">
                <thead>
                  <tr>
                    <th className="table-th">Location</th>
                    <th className="table-th">Pallet #</th>
                    <th className="table-th">Product</th>
                    <th className="table-th">Barcode</th>
                    <th className="table-th">Qty</th>
                    <th className="table-th">Loaded At</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPallets.length === 0 ? (
                    <tr>
                      <td className="table-td text-slate-400" colSpan={6}>
                        No active pallets match this filter.
                      </td>
                    </tr>
                  ) : (
                    filteredPallets.map((pallet) => (
                      <tr key={pallet.id}>
                        <td className="table-td font-semibold text-slate-900">
                          {pallet.location_code ?? '—'}
                        </td>
                        <td className="table-td">{pallet.pallet_number}</td>
                        <td className="table-td">{pallet.product_name}</td>
                        <td className="table-td">{pallet.barcode}</td>
                        <td className="table-td">{pallet.quantity}</td>
                        <td className="table-td">{formatTimestamp(pallet.loaded_at)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="card overflow-hidden">
            <div className="border-b border-slate-200 px-4 py-4 sm:px-6">
              <h2 className="text-lg font-bold text-slate-900">Recent Stock Movements</h2>
              <p className="mt-0.5 text-xs text-slate-500">Most recent 20 actions.</p>
            </div>
            <div className="overflow-x-auto" data-testid="recent-movements-table">
              <table className="min-w-[640px] w-full border-collapse">
                <thead>
                  <tr>
                    <th className="table-th">Time</th>
                    <th className="table-th">Action</th>
                    <th className="table-th">Pallet #</th>
                    <th className="table-th">Location</th>
                    <th className="table-th">By</th>
                  </tr>
                </thead>
                <tbody>
                  {dashboard.recent_movements.length === 0 ? (
                    <tr>
                      <td className="table-td text-slate-400" colSpan={5}>
                        No movements recorded yet.
                      </td>
                    </tr>
                  ) : (
                    dashboard.recent_movements.map((movement) => (
                      <tr key={movement.id}>
                        <td className="table-td">{formatTimestamp(movement.timestamp)}</td>
                        <td className="table-td">
                          <span
                            className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                              movement.action === 'LOAD'
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {movement.action}
                          </span>
                        </td>
                        <td className="table-td">{movement.pallet_number}</td>
                        <td className="table-td">{movement.location_code}</td>
                        <td className="table-td">{movement.performed_by}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

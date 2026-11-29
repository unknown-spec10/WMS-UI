import { useSyncExternalStore } from 'react';
import { subscribeWaking, getWakingSnapshot } from '../api/client';

export function WakingIndicator() {
  const waking = useSyncExternalStore(subscribeWaking, getWakingSnapshot);
  if (!waking) return null;
  return (
    <div
      role="status"
      data-testid="waking-indicator"
      className="fixed bottom-4 right-4 z-[60] flex items-center gap-2 rounded-full border border-slate-200 bg-white/95 px-3 py-2 text-xs font-medium text-slate-600 shadow-lg backdrop-blur"
    >
      <span className="h-2 w-2 animate-pulse-soft rounded-full bg-amber-500" />
      Waking up server…
    </div>
  );
}

import type { LocationFreshness } from '@yatra/shared';

const STYLES: Record<LocationFreshness, { label: string; classes: string }> = {
  LIVE: {
    label: 'Live',
    classes: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  RECENT: {
    label: 'Recent',
    classes: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  STALE: {
    label: 'Stale',
    classes: 'bg-orange-50 text-orange-700 border-orange-200',
  },
  LOST: {
    label: 'Lost',
    classes: 'bg-slate-100 text-slate-600 border-slate-300',
  },
  NONE: {
    label: 'Not sharing',
    classes: 'bg-slate-100 text-slate-500 border-slate-200',
  },
};

export function FreshnessBadge({ freshness }: { freshness: LocationFreshness }) {
  const cfg = STYLES[freshness];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${cfg.classes}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          freshness === 'LIVE'
            ? 'bg-emerald-500'
            : freshness === 'RECENT'
              ? 'bg-amber-500'
              : freshness === 'STALE'
                ? 'bg-orange-500'
                : 'bg-slate-400'
        }`}
      />
      {cfg.label}
    </span>
  );
}

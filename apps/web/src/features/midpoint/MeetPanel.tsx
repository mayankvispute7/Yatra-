import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Clock,
  ExternalLink,
  Globe,
  MapPin,
  Navigation,
  Phone,
  Search,
  Star,
  Users,
} from 'lucide-react';
import {
  formatDistance,
  type MidpointExcludedReason,
  type MidpointState,
  type VenueCandidate,
  type VenueCategoryFilter,
} from '@yatra/shared';

interface MeetPanelProps {
  midpoint: MidpointState;
  candidates: VenueCandidate[];
  focusedVenueId: string | null;
  selectedVenue: VenueCandidate | null;
  providerAttribution: string;
  unavailableReason: string | null;
  searching: boolean;
  amIHost: boolean;
  onFindHangoutSpot: (category: VenueCategoryFilter, radiusMeters: number) => void;
  onFocusVenue: (venue: VenueCandidate) => void;
  onSelectVenue: (venueId: string) => void;
  onFocusMidpoint: () => void;
}

const CATEGORIES: Array<{ id: VenueCategoryFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'cafe', label: 'Cafes' },
  { id: 'restaurant', label: 'Food' },
  { id: 'park', label: 'Parks' },
  { id: 'transit', label: 'Transit' },
];

const RADII = [1000, 2000, 3000, 5000] as const;

function excludedReasonLabel(reason: MidpointExcludedReason): string {
  switch (reason) {
    case 'NOT_SHARING':
      return 'Not sharing location';
    case 'NO_FIX_YET':
      return 'Waiting for GPS fix';
    case 'STALE_OR_LOST':
      return 'Location stale or lost';
    case 'LOW_ACCURACY':
      return 'GPS accuracy too coarse';
    case 'OFFLINE':
      return 'Offline';
  }
}

export function MeetPanel({
  midpoint,
  candidates,
  focusedVenueId,
  selectedVenue,
  providerAttribution,
  unavailableReason,
  searching,
  amIHost,
  onFindHangoutSpot,
  onFocusVenue,
  onSelectVenue,
  onFocusMidpoint,
}: MeetPanelProps) {
  const [category, setCategory] = useState<VenueCategoryFilter>('all');
  const [radiusMeters, setRadiusMeters] = useState<number>(2000);
  const [confirmVenueId, setConfirmVenueId] = useState<string | null>(null);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (!focusedVenueId) return;
    const node = cardRefs.current[focusedVenueId];
    node?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [focusedVenueId]);

  const confirmVenue = confirmVenueId
    ? candidates.find((c) => c.id === confirmVenueId) ?? null
    : null;

  return (
    <div className="space-y-4">
      {/* Step 1: Readiness & Geographic Meeting Point */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="inline-block rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 uppercase">
              Step 1 · Geographic Meeting Point
            </span>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {midpoint.available
                ? `Computed across ${midpoint.contributingCount} eligible location${midpoint.contributingCount === 1 ? '' : 's'}`
                : 'Waiting for at least 2 sharing locations'}
            </p>
            {midpoint.available && midpoint.lat !== null && midpoint.lng !== null ? (
              <div className="mt-1 space-y-1 text-xs text-slate-600">
                <p>
                  Center: <span className="font-mono">{midpoint.lat.toFixed(4)}, {midpoint.lng.toFixed(4)}</span>
                </p>
                <p className="text-[11px] text-slate-500">{midpoint.assumptions}</p>
              </div>
            ) : (
              <p className="mt-0.5 text-xs text-slate-600">
                {midpoint.unavailableReason ??
                  'At least 2 participants must enable location sharing with recent fixes.'}
              </p>
            )}
          </div>
          {midpoint.available && (
            <button
              type="button"
              onClick={onFocusMidpoint}
              className="flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <Navigation className="h-3.5 w-3.5" />
              Focus
            </button>
          )}
        </div>

        {/* Participant readiness breakdown (without exposing excluded private coordinates) */}
        <div className="mt-3 border-t border-slate-200/70 pt-2.5">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
            <Users className="h-3.5 w-3.5" />
            Readiness: {midpoint.contributingCount} included · {midpoint.excludedCount} excluded
          </p>
          {midpoint.excludedParticipants && midpoint.excludedParticipants.length > 0 && (
            <ul className="mt-1.5 space-y-1">
              {midpoint.excludedParticipants.map((ex) => (
                <li
                  key={ex.participantId}
                  className="flex items-center justify-between text-[11px] text-slate-500"
                >
                  <span className="truncate font-medium text-slate-700">{ex.displayName}</span>
                  <span>{excludedReasonLabel(ex.reason)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Shared selected meeting place banner */}
      {selectedVenue && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold tracking-wide text-emerald-700 uppercase">
                Confirmed group hangout spot
              </p>
              <p className="mt-0.5 text-sm font-semibold text-emerald-950">{selectedVenue.name}</p>
              <p className="text-xs text-emerald-800">
                {selectedVenue.category} · {formatDistance(selectedVenue.distanceFromMidpointMeters)}{' '}
                geographic distance from midpoint
              </p>
              {selectedVenue.address && (
                <p className="mt-0.5 text-xs text-emerald-700">{selectedVenue.address}</p>
              )}
            </div>
            {selectedVenue.externalUrl && (
              <a
                href={selectedVenue.externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
              >
                Open
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
        </div>
      )}

      {/* Host confirmation dialog inline */}
      {amIHost && confirmVenue && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 p-3.5">
          <p className="text-xs font-semibold text-blue-950">
            Confirm “{confirmVenue.name}” for the group?
          </p>
          <p className="mt-0.5 text-[11px] text-blue-800">
            This shares the selected venue with every participant in real time.
          </p>
          <div className="mt-2.5 flex gap-2">
            <button
              type="button"
              onClick={() => setConfirmVenueId(null)}
              className="h-8 flex-1 rounded-lg border border-blue-200 bg-white text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onSelectVenue(confirmVenue.id);
                setConfirmVenueId(null);
              }}
              className="h-8 flex-1 rounded-lg bg-emerald-600 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Share with group
            </button>
          </div>
        </div>
      )}

      {/* Step 2: Find Hangout Spot controls */}
      <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5">
        <span className="inline-block rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 uppercase">
          Step 2 · Find Hangout Spot
        </span>

        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                category === c.id
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-slate-500">Search radius:</span>
          <div className="flex gap-1">
            {RADII.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRadiusMeters(r)}
                className={`rounded-lg px-2 py-1 text-[11px] font-semibold ${
                  radiusMeters === r
                    ? 'bg-slate-900 text-white'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {r / 1000} km
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          disabled={searching}
          onClick={() => onFindHangoutSpot(category, radiusMeters)}
          className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
        >
          <Search className="h-4 w-4" />
          {searching ? 'Calculating midpoint & searching…' : 'Find Hangout Spot'}
        </button>
      </div>

      {/* Results or honest unavailable state */}
      {unavailableReason && candidates.length === 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 text-center text-xs text-slate-600">
          {unavailableReason}
        </div>
      )}

      {candidates.length > 0 && (
        <div className="space-y-2.5">
          <p className="text-[11px] text-slate-500">
            Ranked by geographic distance from midpoint, category relevance, and available venue
            details (not road travel time). Tap a venue or map pin to inspect.
          </p>

          {candidates.map((v, idx) => {
            const isSelected = selectedVenue?.id === v.id;
            const isFocused = focusedVenueId === v.id;
            return (
              <div
                key={v.id}
                ref={(el) => {
                  cardRefs.current[v.id] = el;
                }}
                onClick={() => onFocusVenue(v)}
                className={`cursor-pointer rounded-xl border p-3.5 transition-colors ${
                  isSelected
                    ? 'border-emerald-400 bg-emerald-50/40'
                    : isFocused
                      ? 'border-blue-500 bg-blue-50/40 ring-1 ring-blue-500/20'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                {v.photoUrl && (
                  <div className="mb-2.5 overflow-hidden rounded-lg border border-slate-100">
                    <img
                      src={v.photoUrl}
                      alt={v.name}
                      className="h-32 w-full object-cover"
                    />
                    {v.photoAttribution && (
                      <p className="bg-slate-50 px-2 py-1 text-[10px] text-slate-500">
                        Photo: {v.photoAttribution}
                      </p>
                    )}
                  </div>
                )}

                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span
                      className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-bold ${
                        isSelected
                          ? 'bg-emerald-600 text-white'
                          : isFocused
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-900 text-white'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">{v.name}</p>
                      <p className="text-xs capitalize text-slate-500">
                        {v.category} · {formatDistance(v.distanceFromMidpointMeters)} from midpoint
                      </p>
                    </div>
                  </div>
                  {v.rating !== null ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">
                      <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
                      {v.rating.toFixed(1)}
                      {v.ratingCount !== null ? ` (${v.ratingCount})` : ''}
                    </span>
                  ) : (
                    <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                      No rating
                    </span>
                  )}
                </div>

                {v.address && (
                  <p className="mt-1.5 flex items-start gap-1.5 text-xs text-slate-600">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span>{v.address}</span>
                  </p>
                )}

                {(v.openingHours || v.website || v.phone) && (
                  <div className="mt-2 space-y-1 text-[11px] text-slate-600">
                    {v.openingHours && (
                      <p className="flex items-center gap-1.5">
                        <Clock className="h-3 w-3 shrink-0 text-slate-400" />
                        <span>{v.openingHours}</span>
                      </p>
                    )}
                    {v.phone && (
                      <p className="flex items-center gap-1.5">
                        <Phone className="h-3 w-3 shrink-0 text-slate-400" />
                        <span>{v.phone}</span>
                      </p>
                    )}
                    {v.website && (
                      <p className="flex items-center gap-1.5 truncate">
                        <Globe className="h-3 w-3 shrink-0 text-slate-400" />
                        <a
                          href={v.website}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="truncate text-blue-600 hover:underline"
                        >
                          {v.website}
                        </a>
                      </p>
                    )}
                  </div>
                )}

                <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                  {v.externalUrl ? (
                    <a
                      href={v.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
                    >
                      Open in OSM
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : (
                    <span className="text-[11px] text-slate-400">{v.attributionText}</span>
                  )}

                  {amIHost && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmVenueId(v.id);
                      }}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold ${
                        isSelected
                          ? 'bg-emerald-600 text-white'
                          : 'border border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
                      }`}
                    >
                      {isSelected && <Check className="h-3.5 w-3.5" />}
                      {isSelected ? 'Selected' : 'Select spot'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {providerAttribution && (
            <p className="text-center text-[11px] text-slate-400">
              Venue data: {providerAttribution} (ratings &amp; photos unavailable from OpenStreetMap)
            </p>
          )}
        </div>
      )}
    </div>
  );
}

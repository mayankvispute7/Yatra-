import { Crown, MapPin, ShieldAlert, UserMinus } from 'lucide-react';
import { formatDistance, haversineMeters, type PublicParticipant, type RadarAlert } from '@yatra/shared';
import { FreshnessBadge } from '../../components/FreshnessBadge';

interface ParticipantListProps {
  participants: PublicParticipant[];
  myId: string;
  amIHost: boolean;
  alerts: RadarAlert[];
  photoBlobUrls: Record<string, string>;
  onFocusParticipant: (p: PublicParticipant) => void;
  onRemoveParticipant: (participantId: string) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
}

export function ParticipantList({
  participants,
  myId,
  amIHost,
  alerts,
  photoBlobUrls,
  onFocusParticipant,
  onRemoveParticipant,
}: ParticipantListProps) {
  const me = participants.find((p) => p.id === myId);
  const activeAlertsByParticipant = new Map(
    alerts
      .filter((a) => a.status !== 'RESOLVED')
      .map((a) => [a.participantId, a]),
  );

  const sorted = [...participants].sort((a, b) => {
    if (a.id === myId) return -1;
    if (b.id === myId) return 1;
    if (a.isHost !== b.isHost) return a.isHost ? -1 : 1;
    return a.joinedAt - b.joinedAt;
  });

  return (
    <div className="space-y-2">
      {sorted.map((p) => {
        const isMe = p.id === myId;
        const photoUrl = photoBlobUrls[p.id];
        const alert = activeAlertsByParticipant.get(p.id);
        const distFromMe =
          !isMe &&
          me?.sharingConsent &&
          me.location &&
          p.sharingConsent &&
          p.location
            ? haversineMeters(
                me.location.lat,
                me.location.lng,
                p.location.lat,
                p.location.lng,
              )
            : null;

        return (
          <div
            key={p.id}
            className={`flex items-center justify-between gap-3 rounded-xl border p-3 transition-colors ${
              alert
                ? 'border-red-200 bg-red-50/50'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <button
              type="button"
              onClick={() => onFocusParticipant(p)}
              disabled={!p.sharingConsent || !p.location}
              className="flex min-w-0 flex-1 items-center gap-3 text-left disabled:cursor-default"
            >
              <div
                className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full text-xs font-bold text-white shadow-xs"
                style={{ backgroundColor: p.color }}
              >
                {photoUrl ? (
                  <img
                    src={photoUrl}
                    alt={p.displayName}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  getInitials(p.displayName)
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-sm font-semibold text-slate-900">
                    {p.displayName}
                  </span>
                  {isMe && (
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                      You
                    </span>
                  )}
                  {p.isHost && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700">
                      <Crown className="h-2.5 w-2.5" />
                      Host
                    </span>
                  )}
                </div>

                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <FreshnessBadge freshness={p.freshness} />
                  {p.connectionStatus !== 'CONNECTED' && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                      {p.connectionStatus === 'RECONNECTING' ? 'Reconnecting' : 'Offline'}
                    </span>
                  )}
                  {distFromMe !== null && (
                    <span className="inline-flex items-center gap-0.5 text-[11px] text-slate-500">
                      <MapPin className="h-3 w-3" />
                      {formatDistance(distFromMe)}
                    </span>
                  )}
                  {alert && (
                    <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-red-700">
                      <ShieldAlert className="h-3 w-3" />
                      {alert.status === 'UNAVAILABLE' ? 'Lost contact' : 'Separated'}
                    </span>
                  )}
                </div>
              </div>
            </button>

            {amIHost && !isMe && (
              <button
                type="button"
                onClick={() => onRemoveParticipant(p.id)}
                title={`Remove ${p.displayName}`}
                aria-label={`Remove ${p.displayName}`}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
              >
                <UserMinus className="h-4 w-4" />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

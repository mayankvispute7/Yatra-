import { useState } from 'react';
import { CheckCircle2, MessageSquare, Radio, ShieldAlert, Volume2, VolumeX } from 'lucide-react';
import { formatDistance, type RadarAlert } from '@yatra/shared';

interface RadarPanelProps {
  alerts: RadarAlert[];
  thresholdMeters: number;
  myId: string;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onAcknowledge: (alertId: string) => void;
  onSubmitReason: (alertId: string, reason: string) => void;
}

function statusMeta(alert: RadarAlert) {
  switch (alert.status) {
    case 'ACTIVE':
      return { label: 'Separated', pill: 'bg-red-100 text-red-800 border-red-200' };
    case 'ACKNOWLEDGED':
      return { label: 'Acknowledged', pill: 'bg-amber-100 text-amber-800 border-amber-200' };
    case 'RECOVERING':
      return { label: 'Returning…', pill: 'bg-blue-100 text-blue-800 border-blue-200' };
    case 'UNAVAILABLE':
      return { label: 'Lost contact', pill: 'bg-slate-200 text-slate-800 border-slate-300' };
    case 'RESOLVED':
      return {
        label:
          alert.resolutionReason === 'RETURNED'
            ? 'Returned'
            : alert.resolutionReason === 'STOPPED_SHARING'
              ? 'Stopped sharing'
              : 'Closed',
        pill: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      };
    default:
      return { label: 'Checking', pill: 'bg-slate-100 text-slate-700 border-slate-200' };
  }
}

export function RadarPanel({
  alerts,
  thresholdMeters,
  myId,
  soundEnabled,
  onToggleSound,
  onAcknowledge,
  onSubmitReason,
}: RadarPanelProps) {
  const [reasonDrafts, setReasonDrafts] = useState<Record<string, string>>({});

  const openAlerts = alerts.filter((a) => a.status !== 'RESOLVED');
  const recentResolved = alerts.filter((a) => a.status === 'RESOLVED').slice(0, 5);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
        <div className="flex items-center gap-2.5">
          <Radio className="h-4 w-4 text-blue-600" />
          <div>
            <p className="text-xs font-semibold text-slate-900">
              Radar separation threshold: {(thresholdMeters / 1000).toFixed(0)} km
            </p>
            <p className="text-[11px] text-slate-500">
              Accounts for GPS accuracy and dwell time before alerting.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onToggleSound}
          title={soundEnabled ? 'Mute Radar alert chime' : 'Enable Radar alert chime'}
          aria-label={soundEnabled ? 'Mute Radar alert chime' : 'Enable Radar alert chime'}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
        >
          {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
        </button>
      </div>

      {openAlerts.length === 0 ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-center">
          <CheckCircle2 className="mx-auto h-6 w-6 text-emerald-600" />
          <p className="mt-2 text-sm font-semibold text-emerald-950">Group is together</p>
          <p className="mt-0.5 text-xs text-emerald-800">
            No active separation alerts among sharing members.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {openAlerts.map((alert) => {
            const meta = statusMeta(alert);
            const isMine = alert.participantId === myId;
            const draft = reasonDrafts[alert.id] ?? '';

            return (
              <div
                key={alert.id}
                className="rounded-xl border border-red-200 bg-white p-3.5 shadow-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="h-4 w-4 shrink-0 text-red-600" />
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {alert.participantName}
                        {isMine ? ' (You)' : ''}
                      </p>
                      <p className="text-xs text-slate-500">
                        {alert.status === 'UNAVAILABLE'
                          ? 'Location signal lost while separated'
                          : `${formatDistance(alert.distanceFromMainGroupMeters)} from main group`}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${meta.pill}`}
                  >
                    {meta.label}
                  </span>
                </div>

                {alert.reason && (
                  <div className="mt-2.5 flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
                    <MessageSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
                    <span>“{alert.reason}”</span>
                  </div>
                )}

                {isMine && (
                  <div className="mt-3 space-y-2 border-t border-slate-100 pt-2.5">
                    {!alert.acknowledgedAt && (
                      <button
                        type="button"
                        onClick={() => onAcknowledge(alert.id)}
                        className="h-9 w-full rounded-lg bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        Acknowledge alert
                      </button>
                    )}

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const trimmed = draft.trim();
                        if (!trimmed) return;
                        onSubmitReason(alert.id, trimmed);
                        setReasonDrafts((prev) => ({ ...prev, [alert.id]: '' }));
                      }}
                      className="flex gap-1.5"
                    >
                      <input
                        type="text"
                        maxLength={200}
                        value={draft}
                        onChange={(e) =>
                          setReasonDrafts((prev) => ({ ...prev, [alert.id]: e.target.value }))
                        }
                        placeholder="Share a quick reason (e.g. fuel stop, traffic)…"
                        className="h-9 flex-1 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        Send
                      </button>
                    </form>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {recentResolved.length > 0 && (
        <div className="space-y-2 pt-2">
          <p className="text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
            Recent resolutions
          </p>
          {recentResolved.map((alert) => {
            const meta = statusMeta(alert);
            return (
              <div
                key={alert.id}
                className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
              >
                <span className="font-medium text-slate-700">{alert.participantName}</span>
                <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${meta.pill}`}>
                  {meta.label}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

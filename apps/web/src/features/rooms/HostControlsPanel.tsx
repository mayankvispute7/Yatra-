import { useState } from 'react';
import { Megaphone, Power, QrCode, Radio, RefreshCw } from 'lucide-react';
import type { Announcement, RoomMode } from '@yatra/shared';

interface HostControlsPanelProps {
  mode: RoomMode;
  thresholdMeters: number;
  announcements: Announcement[];
  onSetThreshold: (meters: 4000 | 5000) => void;
  onAnnounce: (message: string) => void;
  onOpenShare: () => void;
  onRotateInvite: () => void;
  onEndRoom: () => void;
}

export function HostControlsPanel({
  mode,
  thresholdMeters,
  announcements,
  onSetThreshold,
  onAnnounce,
  onOpenShare,
  onRotateInvite,
  onEndRoom,
}: HostControlsPanelProps) {
  const [msg, setMsg] = useState('');
  const [confirmEnd, setConfirmEnd] = useState(false);

  return (
    <div className="space-y-5">
      {/* Invite controls */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5">
        <p className="text-xs font-semibold text-slate-900">Invitations</p>
        <p className="mt-0.5 text-xs text-slate-500">
          Share the QR code or rotate the link if an old link was shared too widely.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onOpenShare}
            className="flex h-9 items-center justify-center gap-1.5 rounded-lg bg-blue-600 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <QrCode className="h-3.5 w-3.5" />
            Invite / QR
          </button>
          <button
            type="button"
            onClick={onRotateInvite}
            className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Rotate link
          </button>
        </div>
      </div>

      {/* Radar threshold (Everyone Together mode only) */}
      {mode === 'EVERYONE_TOGETHER' && (
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="flex items-center gap-2">
            <Radio className="h-4 w-4 text-blue-600" />
            <p className="text-xs font-semibold text-slate-900">Radar separation threshold</p>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Alert when members stay farther than this distance from the main group.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {([4000, 5000] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onSetThreshold(m)}
                className={`h-9 rounded-lg text-xs font-semibold transition-colors ${
                  thresholdMeters === m
                    ? 'bg-slate-900 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {m / 1000} km
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Announcements */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex items-center gap-2">
          <Megaphone className="h-4 w-4 text-slate-700" />
          <p className="text-xs font-semibold text-slate-900">Room announcement</p>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = msg.trim();
            if (!trimmed) return;
            onAnnounce(trimmed);
            setMsg('');
          }}
          className="mt-2.5 flex gap-2"
        >
          <input
            type="text"
            maxLength={280}
            value={msg}
            onChange={(e) => setMsg(e.target.value)}
            placeholder="e.g. Stopping for tea at 5 PM…"
            className="h-9 flex-1 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
          />
          <button
            type="submit"
            className="h-9 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Send
          </button>
        </form>

        {announcements.length > 0 && (
          <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-2.5">
            {announcements.slice(0, 4).map((a) => (
              <div key={a.id} className="rounded-lg bg-slate-50 px-2.5 py-2 text-xs text-slate-700">
                <span className="font-semibold text-slate-900">{a.authorName}: </span>
                {a.message}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* End room */}
      <div className="rounded-xl border border-red-200 bg-red-50/40 p-3.5">
        <p className="text-xs font-semibold text-red-900">End hangout</p>
        <p className="mt-0.5 text-xs text-red-700">
          Immediately closes the room for everyone and wipes all temporary locations and photos.
        </p>
        {!confirmEnd ? (
          <button
            type="button"
            onClick={() => setConfirmEnd(true)}
            className="mt-3 flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-red-300 bg-white text-xs font-semibold text-red-700 hover:bg-red-50"
          >
            <Power className="h-3.5 w-3.5" />
            End hangout for everyone
          </button>
        ) : (
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => setConfirmEnd(false)}
              className="h-9 flex-1 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onEndRoom}
              className="h-9 flex-1 rounded-lg bg-red-600 text-xs font-semibold text-white hover:bg-red-700"
            >
              Confirm end
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

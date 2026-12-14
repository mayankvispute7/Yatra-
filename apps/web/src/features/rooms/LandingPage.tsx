import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Compass, MapPin, Radio, ShieldCheck, Users } from 'lucide-react';
import type { RoomMode } from '@yatra/shared';
import { createRoomApi, ApiError } from '../../services/api';
import { saveRoomCredential } from '../../services/credentials';

export function LandingPage() {
  const navigate = useNavigate();

  const [mode, setMode] = useState<RoomMode>('EVERYONE_TOGETHER');
  const [roomName, setRoomName] = useState('');
  const [hostName, setHostName] = useState('');
  const [ttlHours, setTtlHours] = useState<4 | 12 | 24>(12);
  const [thresholdMeters, setThresholdMeters] = useState<4000 | 5000>(5000);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [inviteInput, setInviteInput] = useState('');

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const created = await createRoomApi({
        name: roomName.trim(),
        hostDisplayName: hostName.trim(),
        mode,
        ttlHours,
        radarThresholdMeters: thresholdMeters,
      });

      saveRoomCredential({
        roomId: created.roomId,
        roomName: created.name,
        participantId: created.participantId,
        participantSecret: created.participantSecret,
        hostSecret: created.hostSecret,
        inviteToken: created.inviteToken,
        expiresAt: created.expiresAt,
      });

      navigate(`/room/${created.roomId}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create hangout right now.');
    } finally {
      setSubmitting(false);
    }
  }

  function handleJoinSubmit(e: React.FormEvent) {
    e.preventDefault();
    const raw = inviteInput.trim();
    if (!raw) return;
    const match = /\/join\/([A-Za-z0-9_-]+)/.exec(raw);
    const token = match?.[1] ?? raw.replace(/[^A-Za-z0-9_-]/g, '');
    if (token.length >= 16) {
      navigate(`/join/${token}`);
    } else {
      setError('Paste a full YATRA invite URL or valid invite token.');
    }
  }

  return (
    <div className="min-h-full bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white shadow-xs">
              <Compass className="h-5 w-5" />
            </div>
            <div>
              <span className="font-display text-lg font-bold tracking-tight text-slate-900">
                YATRA
              </span>
              <span className="ml-1.5 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                Together
              </span>
            </div>
          </div>
          <span className="text-xs font-medium text-slate-500">Group Coordination</span>
        </div>
      </header>

      <main className="mx-auto grid max-w-5xl gap-8 px-4 py-8 sm:px-6 lg:grid-cols-12 lg:py-12">
        <section className="space-y-6 lg:col-span-6 lg:pt-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
            <Users className="h-3.5 w-3.5" />
            No app install required
          </div>

          <h1 className="font-display text-3xl leading-tight font-bold tracking-tight text-slate-900 sm:text-4xl">
            Coordinate every trip or meetup from one link.
          </h1>

          <p className="text-base leading-relaxed text-slate-600">
            Choose how your group wants to coordinate right now—stay together on the move with live
            Radar alerts, or bring everyone’s locations together to pick a convenient meeting spot.
          </p>

          {/* Two prominent mode choices */}
          <div className="grid gap-3 pt-1">
            <button
              type="button"
              onClick={() => setMode('EVERYONE_TOGETHER')}
              aria-pressed={mode === 'EVERYONE_TOGETHER'}
              className={`rounded-2xl border p-4 text-left transition-all ${
                mode === 'EVERYONE_TOGETHER'
                  ? 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-600/15'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div
                    className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                      mode === 'EVERYONE_TOGETHER'
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    <Radio className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="font-display text-base font-bold text-slate-900">
                      Everyone Together
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      Keep your group connected with live location sharing and separation alerts.
                    </p>
                  </div>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    mode === 'EVERYONE_TOGETHER'
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {mode === 'EVERYONE_TOGETHER' ? 'Selected' : 'Select'}
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setMode('FIND_BEST_SPOT')}
              aria-pressed={mode === 'FIND_BEST_SPOT'}
              className={`rounded-2xl border p-4 text-left transition-all ${
                mode === 'FIND_BEST_SPOT'
                  ? 'border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-600/15'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div
                    className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                      mode === 'FIND_BEST_SPOT'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    <MapPin className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="font-display text-base font-bold text-slate-900">
                      Find the Best Spot
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      Bring everyone’s locations together and discover a convenient place to meet.
                    </p>
                  </div>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    mode === 'FIND_BEST_SPOT'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {mode === 'FIND_BEST_SPOT' ? 'Selected' : 'Select'}
                </span>
              </div>
            </button>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 text-xs text-slate-600">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <p>
              Location sharing is always off by default, processed temporarily in active room memory
              only after opt-in, and cleared immediately when you stop sharing.
            </p>
          </div>
        </section>

        <section className="space-y-4 lg:col-span-6">
          <form
            onSubmit={(e) => void handleCreate(e)}
            className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-xl font-bold text-slate-900">
                {mode === 'EVERYONE_TOGETHER'
                  ? 'Start Everyone Together'
                  : 'Start Find the Best Spot'}
              </h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  mode === 'EVERYONE_TOGETHER'
                    ? 'bg-blue-50 text-blue-700'
                    : 'bg-emerald-50 text-emerald-700'
                }`}
              >
                {mode === 'EVERYONE_TOGETHER' ? 'Live Radar' : 'Midpoint & Venues'}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {mode === 'EVERYONE_TOGETHER'
                ? 'Live group map, freshness indicators, Radar separation alerts & host announcements.'
                : 'Collect participant locations, compute the geographic midpoint & choose a meeting place.'}
            </p>

            {error && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
              >
                {error}
              </div>
            )}

            <div className="mt-5 space-y-4">
              <div>
                <label htmlFor="room-name" className="block text-xs font-semibold text-slate-700">
                  {mode === 'EVERYONE_TOGETHER' ? 'Trip or group name' : 'Meetup session name'}
                </label>
                <input
                  id="room-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={60}
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  placeholder={
                    mode === 'EVERYONE_TOGETHER'
                      ? 'e.g. Nandi Hills Sunrise Ride'
                      : 'e.g. Saturday Coffee Catchup'
                  }
                  className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="host-name" className="block text-xs font-semibold text-slate-700">
                  Your display name
                </label>
                <input
                  id="host-name"
                  type="text"
                  required
                  minLength={1}
                  maxLength={32}
                  value={hostName}
                  onChange={(e) => setHostName(e.target.value)}
                  placeholder="e.g. Mayank"
                  className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div
                className={`grid gap-3 ${
                  mode === 'EVERYONE_TOGETHER' ? 'grid-cols-2' : 'grid-cols-1'
                }`}
              >
                <div>
                  <span className="block text-xs font-semibold text-slate-700">Session duration</span>
                  <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                    {([4, 12, 24] as const).map((h) => (
                      <button
                        key={h}
                        type="button"
                        onClick={() => setTtlHours(h)}
                        className={`h-10 rounded-xl text-xs font-semibold transition-colors ${
                          ttlHours === h
                            ? 'bg-slate-900 text-white'
                            : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {h}h
                      </button>
                    ))}
                  </div>
                </div>

                {mode === 'EVERYONE_TOGETHER' && (
                  <div>
                    <span className="block text-xs font-semibold text-slate-700">Radar alert</span>
                    <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                      {([4000, 5000] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setThresholdMeters(m)}
                          className={`h-10 rounded-xl text-xs font-semibold transition-colors ${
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
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className={`mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold text-white shadow-sm ${
                mode === 'EVERYONE_TOGETHER'
                  ? 'bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400'
                  : 'bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400'
              }`}
            >
              {submitting
                ? 'Creating session…'
                : mode === 'EVERYONE_TOGETHER'
                  ? 'Create Everyone Together room'
                  : 'Create Find the Best Spot session'}
              <ArrowRight className="h-4 w-4" />
            </button>

            <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
              Up to 50 participants per session. Credentials are saved in your browser’s local
              storage so you can refresh and stay host.
            </p>
          </form>

          <form
            onSubmit={handleJoinSubmit}
            className="rounded-2xl border border-slate-200 bg-white p-5"
          >
            <label htmlFor="invite-input" className="block text-xs font-semibold text-slate-700">
              Have an invite link?
            </label>
            <div className="mt-2 flex gap-2">
              <input
                id="invite-input"
                type="text"
                value={inviteInput}
                onChange={(e) => setInviteInput(e.target.value)}
                placeholder="Paste invite link or code…"
                className="h-10 flex-1 rounded-xl border border-slate-200 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
              />
              <button
                type="submit"
                className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                Preview
              </button>
            </div>
          </form>
        </section>
      </main>
    </div>
  );
}

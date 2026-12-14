import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowRight, Camera, Clock, Compass, ShieldCheck, Users } from 'lucide-react';
import type { RoomPreview } from '@yatra/shared';
import {
  ApiError,
  joinInviteApi,
  previewInviteApi,
  uploadProfilePhotoApi,
} from '../../services/api';
import { saveRoomCredential } from '../../services/credentials';

export function JoinInvitePage() {
  const { token = '' } = useParams();
  const navigate = useNavigate();

  const [preview, setPreview] = useState<RoomPreview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [displayName, setDisplayName] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    previewInviteApi(token)
      .then((data) => {
        if (!active) return;
        setPreview(data);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(
          err instanceof ApiError
            ? err.message
            : 'This invitation link is invalid, expired, or has been rotated.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (!photoFile) {
      setPhotoPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(photoFile);
    setPhotoPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photoFile]);

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    setJoinError(null);
    setJoining(true);
    try {
      const joined = await joinInviteApi(token, displayName.trim());
      const cred = {
        roomId: joined.roomId,
        roomName: joined.name,
        participantId: joined.participantId,
        participantSecret: joined.participantSecret,
        expiresAt: joined.expiresAt,
      };
      saveRoomCredential(cred);

      if (photoFile) {
        try {
          await uploadProfilePhotoApi(cred, photoFile);
        } catch {
          // Non-fatal: participant can upload again inside the room
        }
      }

      navigate(`/room/${joined.roomId}`);
    } catch (err) {
      setJoinError(err instanceof ApiError ? err.message : 'Unable to join this hangout.');
    } finally {
      setJoining(false);
    }
  }

  return (
    <div className="flex min-h-full flex-col bg-slate-50 px-4 py-8 sm:items-center sm:justify-center">
      <div className="mx-auto w-full max-w-md">
        <Link to="/" className="mb-6 inline-flex items-center gap-2 text-slate-900">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
            <Compass className="h-4 w-4" />
          </div>
          <span className="font-display text-base font-bold">YATRA Together</span>
        </Link>

        {loading && (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
            Checking invitation…
          </div>
        )}

        {!loading && loadError && (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xs">
            <AlertCircle className="mx-auto h-9 w-9 text-red-500" />
            <h1 className="mt-3 font-display text-lg font-bold text-slate-900">
              Invitation unavailable
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">{loadError}</p>
            <Link
              to="/"
              className="mt-5 inline-flex h-10 items-center justify-center rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Go to YATRA home
            </Link>
          </div>
        )}

        {!loading && preview && (
          <form
            onSubmit={(e) => void handleJoin(e)}
            className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  preview.mode === 'FIND_BEST_SPOT'
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-blue-50 text-blue-700'
                }`}
              >
                {preview.mode === 'FIND_BEST_SPOT'
                  ? 'Find the Best Spot · Midpoint & Venues'
                  : 'Everyone Together · Live Group & Radar'}
              </span>
            </div>

            <h1 className="mt-2 font-display text-2xl font-bold text-slate-900">
              {preview.name}
            </h1>

            <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1">
                <Users className="h-3.5 w-3.5" />
                {preview.participantCount} / {preview.maxParticipants} joined
              </span>
              {preview.mode === 'EVERYONE_TOGETHER' && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" />
                  Radar {(preview.radarThresholdMeters / 1000).toFixed(0)} km
                </span>
              )}
            </div>

            {joinError && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
              >
                {joinError}
              </div>
            )}

            <div className="mt-5 space-y-4">
              <div>
                <label htmlFor="join-name" className="block text-xs font-semibold text-slate-700">
                  Your display name
                </label>
                <input
                  id="join-name"
                  type="text"
                  required
                  minLength={1}
                  maxLength={32}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="How friends will see you"
                  className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700">
                  Profile photo (optional)
                </span>
                <label className="mt-1.5 flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3.5 py-2.5 hover:bg-slate-100">
                  {photoPreviewUrl ? (
                    <img
                      src={photoPreviewUrl}
                      alt="Selected preview"
                      className="h-10 w-10 rounded-full object-cover"
                    />
                  ) : (
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-slate-500 shadow-xs">
                      <Camera className="h-4 w-4" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 text-xs">
                    <p className="truncate font-medium text-slate-700">
                      {photoFile ? photoFile.name : 'Choose a photo (max 2 MB)'}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      EXIF metadata is stripped automatically on the server.
                    </p>
                  </div>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)}
                  />
                </label>
              </div>
            </div>

            <div className="mt-4 flex gap-2.5 rounded-xl bg-slate-50 p-3 text-[11px] text-slate-600">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <p>
                Location sharing is <strong>off by default</strong> when you join. Intended for
                adult invitees (18+). Your latest location is processed temporarily only while
                sharing is enabled.
              </p>
            </div>

            <button
              type="submit"
              disabled={joining || preview.status !== 'ACTIVE'}
              className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:bg-slate-300"
            >
              {joining ? 'Joining hangout…' : 'Join hangout'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

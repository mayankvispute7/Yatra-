import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Bell,
  Camera,
  ChevronDown,
  ChevronUp,
  Compass,
  LogOut,
  MapPin,
  MapPinOff,
  Megaphone,
  QrCode,
  Radio,
  ShieldAlert,
  Sliders,
  Trash2,
  Users,
} from 'lucide-react';
import {
  CONSENT_VERSION,
  type Announcement,
  type RoomSnapshot,
  type VenueCandidate,
  type VenueCategoryFilter,
} from '@yatra/shared';
import {
  sendBrowserNotification,
  triggerRadarAlertFeedback,
} from '../../hooks/alertFeedback';
import { useAuthorizedPhotos } from '../../hooks/useAuthorizedPhotos';
import { useLocationShare } from '../../hooks/useLocationShare';
import { LiveMap } from '../../map/LiveMap';
import {
  ApiError,
  deleteProfilePhotoApi,
  uploadProfilePhotoApi,
} from '../../services/api';
import {
  clearRoomCredential,
  loadRoomCredential,
  updateRoomInviteToken,
  type StoredRoomCredential,
} from '../../services/credentials';
import { buildInviteUrl } from '../../services/env';
import { connectRoomSocket, type YatraClientSocket } from '../../services/socket';
import { ConsentModal } from '../location/ConsentModal';
import { PermissionBanner } from '../location/PermissionBanner';
import { MeetPanel } from '../midpoint/MeetPanel';
import { ParticipantList } from '../participants/ParticipantList';
import { RadarPanel } from '../radar/RadarPanel';
import { HostControlsPanel } from './HostControlsPanel';
import { ShareSheet } from './ShareSheet';

type TabId = 'people' | 'radar' | 'meet' | 'host';

export function RoomPage() {
  const { roomId = '' } = useParams();
  const navigate = useNavigate();

  const [cred, setCred] = useState<StoredRoomCredential | null>(() => loadRoomCredential(roomId));
  const [roomState, setRoomState] = useState<RoomSnapshot | null>(null);
  const [socketConnected, setSocketConnected] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [endedMessage, setEndedMessage] = useState<string | null>(null);
  const [toastError, setToastError] = useState<string | null>(null);
  const [latestAnnouncement, setLatestAnnouncement] = useState<Announcement | null>(null);

  const [activeTab, setActiveTab] = useState<TabId | null>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [consentOpen, setConsentOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);

  const [venueCandidates, setVenueCandidates] = useState<VenueCandidate[]>([]);
  const [focusedVenueId, setFocusedVenueId] = useState<string | null>(null);
  const [venueProviderAttr, setVenueProviderAttr] = useState('');
  const [venueUnavailable, setVenueUnavailable] = useState<string | null>(null);
  const [searchingVenues, setSearchingVenues] = useState(false);
  const latestSearchSeqRef = useRef(0);
  const [focusTarget, setFocusTarget] = useState<{ lat: number; lng: number; seq: number } | null>(
    null,
  );
  const [photoBusy, setPhotoBusy] = useState(false);

  const socketRef = useRef<YatraClientSocket | null>(null);
  const soundEnabledRef = useRef(soundEnabled);
  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    setCred(loadRoomCredential(roomId));
  }, [roomId]);

  // Connect and wire Socket.IO handlers
  useEffect(() => {
    if (!cred) return;
    const socket = connectRoomSocket(cred);
    socketRef.current = socket;

    socket.on('connect', () => {
      setSocketConnected(true);
      setReconnecting(false);
      setToastError(null);
    });

    socket.on('disconnect', () => {
      setSocketConnected(false);
      setReconnecting(true);
    });

    socket.on('connect_error', (err) => {
      setSocketConnected(false);
      if (err.message === 'ROOM_NOT_FOUND' || err.message === 'ROOM_ENDED') {
        setEndedMessage('This hangout has ended or expired.');
        clearRoomCredential(roomId);
      } else if (err.message === 'UNAUTHORIZED') {
        setEndedMessage('Your session credential is no longer valid for this hangout.');
      } else {
        setReconnecting(true);
      }
    });

    socket.on('room:state', (snapshot) => {
      setRoomState(snapshot);
      setEndedMessage(null);
      setActiveTab((prev) =>
        prev ?? (snapshot.mode === 'FIND_BEST_SPOT' ? 'meet' : 'people'),
      );
    });

    socket.on('participant:joined', (p) => {
      setRoomState((prev) => {
        if (!prev) return prev;
        const exists = prev.participants.some((item) => item.id === p.id);
        return {
          ...prev,
          participants: exists
            ? prev.participants.map((item) => (item.id === p.id ? p : item))
            : [...prev.participants, p],
        };
      });
    });

    socket.on('participant:updated', (p) => {
      setRoomState((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          participants: prev.participants.map((item) => (item.id === p.id ? p : item)),
        };
      });
    });

    socket.on('participant:left', ({ participantId }) => {
      setRoomState((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          participants: prev.participants.filter((p) => p.id !== participantId),
        };
      });
    });

    socket.on('loc:snapshot', ({ updates, midpoint }) => {
      setRoomState((prev) => {
        if (!prev) return prev;
        const map = new Map(updates.map((u) => [u.participantId, u]));
        return {
          ...prev,
          midpoint,
          participants: prev.participants.map((p) => {
            const u = map.get(p.id);
            if (!u) return p;
            return {
              ...p,
              sharingConsent: u.sharingConsent,
              freshness: u.freshness,
              location: u.location,
            };
          }),
        };
      });
    });

    socket.on('radar:alert', (alert) => {
      triggerRadarAlertFeedback({ soundEnabled: soundEnabledRef.current, kind: 'raise' });
      sendBrowserNotification(
        'YATRA Radar Alert',
        `${alert.participantName} is separated from the main group.`,
      );
      setActiveTab('radar');
    });

    socket.on('radar:recovered', (alert) => {
      triggerRadarAlertFeedback({ soundEnabled: soundEnabledRef.current, kind: 'recover' });
      sendBrowserNotification(
        'YATRA Radar Update',
        `${alert.participantName} has returned to the main group.`,
      );
    });

    socket.on('radar:updated', ({ alerts, thresholdMeters }) => {
      setRoomState((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          alerts,
          radarThresholdMeters: thresholdMeters,
        };
      });
    });

    socket.on('meet:candidates', (payload) => {
      if (payload.requestSeq < latestSearchSeqRef.current) return;
      latestSearchSeqRef.current = payload.requestSeq;
      setSearchingVenues(false);
      setVenueCandidates(payload.candidates);
      setFocusedVenueId(payload.candidates[0]?.id ?? null);
      setVenueProviderAttr(payload.attribution);
      setVenueUnavailable(payload.unavailableReason);
      setRoomState((prev) => (prev ? { ...prev, midpoint: payload.midpoint } : prev));
    });

    socket.on('meet:selected', ({ venue }) => {
      setRoomState((prev) => (prev ? { ...prev, selectedVenue: venue } : prev));
    });

    socket.on('host:announcement', (ann) => {
      setLatestAnnouncement(ann);
      setRoomState((prev) =>
        prev ? { ...prev, announcements: [ann, ...prev.announcements].slice(0, 25) } : prev,
      );
    });

    socket.on('invite:rotated', ({ inviteToken }) => {
      updateRoomInviteToken(roomId, inviteToken);
      setCred((prev) => (prev ? { ...prev, inviteToken } : prev));
    });

    socket.on('room:ended', ({ reason }) => {
      clearRoomCredential(roomId);
      setEndedMessage(
        reason === 'expired'
          ? 'This hangout reached its scheduled expiry time.'
          : reason === 'idle'
            ? 'This hangout closed automatically after being idle.'
            : 'The host ended this hangout. All temporary locations and photos have been cleared.',
      );
    });

    socket.on('room:gone', ({ message }) => {
      clearRoomCredential(roomId);
      setEndedMessage(message);
    });

    socket.on('error', ({ message }) => {
      setToastError(message);
      setSearchingVenues(false);
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [cred, roomId]);

  const me = useMemo(
    () => roomState?.participants.find((p) => p.id === roomState.me.participantId) ?? null,
    [roomState],
  );

  const sharingEnabled = Boolean(me?.sharingConsent);
  const { geoStatus, lastAccuracy, errorMsg, wakeLockHeld } = useLocationShare({
    sharingEnabled,
    socket: socketRef.current,
    connected: socketConnected,
  });

  const photoBlobUrls = useAuthorizedPhotos(cred, roomState?.participants ?? []);

  const openAlerts = useMemo(
    () => (roomState?.alerts ?? []).filter((a) => a.status !== 'RESOLVED'),
    [roomState],
  );

  const myOpenAlert = useMemo(
    () => openAlerts.find((a) => a.participantId === roomState?.me.participantId) ?? null,
    [openAlerts, roomState],
  );

  const inviteUrl = cred?.inviteToken ? buildInviteUrl(cred.inviteToken) : null;

  if (!cred) {
    return (
      <div className="flex min-h-full items-center justify-center bg-slate-50 p-4">
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xs">
          <Compass className="mx-auto h-9 w-9 text-blue-600" />
          <h1 className="mt-3 font-display text-xl font-bold text-slate-900">
            Room credentials missing
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Your room credentials are stored in this browser’s local storage. Clearing site data or
            opening this link on another device will not carry over your participant or host
            session.
          </p>
          <Link
            to="/"
            className="mt-5 inline-flex h-11 items-center justify-center rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Back to YATRA home
          </Link>
        </div>
      </div>
    );
  }

  if (endedMessage) {
    return (
      <div className="flex min-h-full items-center justify-center bg-slate-50 p-4">
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xs">
          <Compass className="mx-auto h-9 w-9 text-slate-400" />
          <h1 className="mt-3 font-display text-xl font-bold text-slate-900">Hangout closed</h1>
          <p className="mt-2 text-sm text-slate-600">{endedMessage}</p>
          <Link
            to="/"
            className="mt-5 inline-flex h-11 items-center justify-center rounded-xl bg-slate-900 px-5 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Create a new hangout
          </Link>
        </div>
      </div>
    );
  }

  function handleAcceptConsent() {
    if ('Notification' in window && Notification.permission === 'default') {
      void Notification.requestPermission().catch(() => {});
    }
    socketRef.current?.emit('share:start', { consentVersion: CONSENT_VERSION });
    setConsentOpen(false);
  }

  function handleStopSharing() {
    socketRef.current?.emit('share:stop');
  }

  async function handlePhotoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !cred) return;
    setPhotoBusy(true);
    setToastError(null);
    try {
      await uploadProfilePhotoApi(cred, file);
    } catch (err) {
      setToastError(err instanceof ApiError ? err.message : 'Photo upload failed.');
    } finally {
      setPhotoBusy(false);
      e.target.value = '';
    }
  }

  async function handlePhotoRemove() {
    if (!cred) return;
    setPhotoBusy(true);
    try {
      await deleteProfilePhotoApi(cred);
    } catch (err) {
      setToastError(err instanceof ApiError ? err.message : 'Could not remove photo.');
    } finally {
      setPhotoBusy(false);
    }
  }

  const amIHost = Boolean(roomState?.me.isHost);
  const mode = roomState?.mode ?? 'EVERYONE_TOGETHER';
  const resolvedTab: TabId =
    activeTab ?? (mode === 'FIND_BEST_SPOT' ? 'meet' : 'people');
  const participants = roomState?.participants ?? [];
  const midpoint = roomState?.midpoint ?? {
    available: false,
    lat: null,
    lng: null,
    contributingCount: 0,
    contributingParticipantIds: [],
    excludedCount: 0,
    excludedParticipants: [],
    updatedAt: null,
    method: 'weiszfeld-cosine-projected-median',
    assumptions:
      'Straight-line geometric median in cosine-scaled local coordinates; minimizes sum of straight-line distances, not road travel time.',
    unavailableReason: 'Waiting for location shares…',
  };

  const tabItems: Array<{ id: TabId; label: string; badge?: number; icon: React.ReactNode }> =
    mode === 'FIND_BEST_SPOT'
      ? [
          {
            id: 'meet',
            label: 'Meet',
            icon: <MapPin className="h-4 w-4" />,
          },
          {
            id: 'people',
            label: 'People',
            badge: participants.length,
            icon: <Users className="h-4 w-4" />,
          },
          ...(amIHost
            ? [
                {
                  id: 'host' as const,
                  label: 'Host',
                  icon: <Sliders className="h-4 w-4" />,
                },
              ]
            : []),
        ]
      : [
          {
            id: 'people',
            label: 'People',
            badge: participants.length,
            icon: <Users className="h-4 w-4" />,
          },
          {
            id: 'radar',
            label: 'Radar',
            badge: openAlerts.length > 0 ? openAlerts.length : undefined,
            icon: <Radio className="h-4 w-4" />,
          },
          ...(amIHost
            ? [
                {
                  id: 'host' as const,
                  label: 'Host',
                  icon: <Sliders className="h-4 w-4" />,
                },
              ]
            : []),
        ];

  const panelBody = (
    <div className="flex h-full flex-col">
      {/* Sharing control card */}
      <div className="border-b border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-slate-900">
              {sharingEnabled ? 'Sharing live location' : 'Location sharing is off'}
            </p>
            <p className="text-[11px] text-slate-500">
              {sharingEnabled
                ? lastAccuracy !== null
                  ? `GPS accuracy ±${lastAccuracy} m${wakeLockHeld ? ' · Screen awake' : ''}`
                  : 'Acquiring GPS signal…'
                : 'Your position is private until you opt in.'}
            </p>
          </div>

          {sharingEnabled ? (
            <button
              type="button"
              onClick={handleStopSharing}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 text-xs font-semibold text-red-700 hover:bg-red-100"
            >
              <MapPinOff className="h-3.5 w-3.5" />
              Stop sharing
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setConsentOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <MapPin className="h-3.5 w-3.5" />
              Share location
            </button>
          )}
        </div>

        {/* Profile photo quick action */}
        <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs">
          <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-600 hover:text-slate-900">
            <Camera className="h-3.5 w-3.5" />
            {photoBusy ? 'Processing photo…' : me?.hasPhoto ? 'Change photo' : 'Add profile photo'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={photoBusy}
              className="sr-only"
              onChange={(e) => void handlePhotoChange(e)}
            />
          </label>
          {me?.hasPhoto && (
            <button
              type="button"
              disabled={photoBusy}
              onClick={() => void handlePhotoRemove()}
              className="inline-flex items-center gap-1 text-slate-500 hover:text-red-600"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remove
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="grid grid-flow-col border-b border-slate-200 bg-slate-50/70">
        {tabItems.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`flex h-11 items-center justify-center gap-1.5 border-b-2 text-xs font-semibold transition-colors ${
              resolvedTab === tab.id
                ? 'border-blue-600 bg-white text-blue-700'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
            {tab.badge !== undefined && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                  tab.id === 'radar'
                    ? 'bg-red-600 text-white'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {tab.badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Active tab content */}
      <div className="flex-1 overflow-y-auto p-4">
        {resolvedTab === 'people' && (
          <ParticipantList
            participants={participants}
            myId={roomState?.me.participantId ?? ''}
            amIHost={amIHost}
            alerts={roomState?.alerts ?? []}
            photoBlobUrls={photoBlobUrls}
            onFocusParticipant={(p) => {
              if (!p.location) return;
              setFocusTarget({ lat: p.location.lat, lng: p.location.lng, seq: Date.now() });
              setMobileSheetOpen(false);
            }}
            onRemoveParticipant={(participantId) => {
              socketRef.current?.emit('host:remove', { participantId });
            }}
          />
        )}

        {resolvedTab === 'radar' && mode === 'EVERYONE_TOGETHER' && (
          <RadarPanel
            alerts={roomState?.alerts ?? []}
            thresholdMeters={roomState?.radarThresholdMeters ?? 5000}
            myId={roomState?.me.participantId ?? ''}
            soundEnabled={soundEnabled}
            onToggleSound={() => setSoundEnabled((v) => !v)}
            onAcknowledge={(alertId) => socketRef.current?.emit('radar:ack', { alertId })}
            onSubmitReason={(alertId, reason) =>
              socketRef.current?.emit('radar:reason', { alertId, reason })
            }
          />
        )}

        {resolvedTab === 'meet' && (
          <MeetPanel
            midpoint={midpoint}
            candidates={venueCandidates}
            focusedVenueId={focusedVenueId}
            selectedVenue={roomState?.selectedVenue ?? null}
            providerAttribution={venueProviderAttr}
            unavailableReason={venueUnavailable}
            searching={searchingVenues}
            amIHost={amIHost}
            onFindHangoutSpot={(category: VenueCategoryFilter, radiusMeters: number) => {
              const nextSeq = latestSearchSeqRef.current + 1;
              latestSearchSeqRef.current = nextSeq;
              setSearchingVenues(true);
              socketRef.current?.emit('meet:search', {
                category,
                radiusMeters,
                requestSeq: nextSeq,
              });
            }}
            onFocusVenue={(v) => {
              setFocusedVenueId(v.id);
              setFocusTarget({ lat: v.lat, lng: v.lng, seq: Date.now() });
            }}
            onSelectVenue={(venueId) => socketRef.current?.emit('meet:select', { venueId })}
            onFocusMidpoint={() => {
              if (midpoint.lat !== null && midpoint.lng !== null) {
                setFocusTarget({ lat: midpoint.lat, lng: midpoint.lng, seq: Date.now() });
                setMobileSheetOpen(false);
              }
            }}
          />
        )}

        {resolvedTab === 'host' && amIHost && (
          <HostControlsPanel
            mode={mode}
            thresholdMeters={roomState?.radarThresholdMeters ?? 5000}
            announcements={roomState?.announcements ?? []}
            onSetThreshold={(thresholdMeters) =>
              socketRef.current?.emit('host:setThreshold', { thresholdMeters })
            }
            onAnnounce={(message) => socketRef.current?.emit('host:announce', { message })}
            onOpenShare={() => setShareOpen(true)}
            onRotateInvite={() => socketRef.current?.emit('host:rotateInvite')}
            onEndRoom={() => socketRef.current?.emit('host:end')}
          />
        )}
      </div>

      {/* Footer actions */}
      {!amIHost && (
        <div className="border-t border-slate-200 bg-slate-50 p-3">
          <button
            type="button"
            onClick={() => {
              socketRef.current?.emit('participant:leave');
              clearRoomCredential(roomId);
              navigate('/');
            }}
            className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-red-600"
          >
            <LogOut className="h-3.5 w-3.5" />
            Leave hangout
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex h-full flex-col overflow-hidden bg-white">
      {/* Top Bar */}
      <header className="z-20 flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
            <Compass className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate font-display text-sm font-bold text-slate-900 sm:text-base">
                {roomState?.name ?? cred.roomName}
              </h1>
              <span
                className={`hidden rounded-full px-2 py-0.5 text-[10px] font-semibold sm:inline-block ${
                  mode === 'FIND_BEST_SPOT'
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-blue-50 text-blue-700'
                }`}
              >
                {mode === 'FIND_BEST_SPOT' ? 'Best Spot' : 'Together'}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              {participants.length} member{participants.length === 1 ? '' : 's'} ·{' '}
              {participants.filter((p) => p.sharingConsent).length} sharing
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {openAlerts.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setActiveTab('radar');
                setMobileSheetOpen(true);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-red-600 px-3 text-xs font-semibold text-white shadow-xs hover:bg-red-700"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              {openAlerts.length} Alert{openAlerts.length === 1 ? '' : 's'}
            </button>
          )}

          <button
            type="button"
            onClick={() => setShareOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <QrCode className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Invite</span>
          </button>
        </div>
      </header>

      <PermissionBanner
        geoStatus={geoStatus}
        errorMsg={errorMsg}
        socketConnected={socketConnected}
        reconnecting={reconnecting}
      />

      {toastError && (
        <div
          role="alert"
          className="flex items-center justify-between border-b border-red-200 bg-red-50 px-4 py-2 text-xs font-medium text-red-800"
        >
          <span>{toastError}</span>
          <button
            type="button"
            onClick={() => setToastError(null)}
            className="font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {latestAnnouncement && (
        <div className="flex items-center justify-between border-b border-blue-200 bg-blue-50 px-4 py-2 text-xs text-blue-950">
          <div className="flex items-center gap-2">
            <Megaphone className="h-3.5 w-3.5 shrink-0 text-blue-700" />
            <span>
              <strong>{latestAnnouncement.authorName}:</strong> {latestAnnouncement.message}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setLatestAnnouncement(null)}
            className="ml-3 font-semibold text-blue-700"
          >
            Close
          </button>
        </div>
      )}

      {myOpenAlert && (
        <div className="flex items-center justify-between border-b border-red-200 bg-red-50 px-4 py-2 text-xs text-red-900">
          <div className="flex items-center gap-2">
            <Bell className="h-3.5 w-3.5 shrink-0 text-red-600" />
            <span>
              <strong>Radar alert:</strong> You are separated from the main group.
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setActiveTab('radar');
              setMobileSheetOpen(true);
            }}
            className="ml-3 rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white"
          >
            Respond
          </button>
        </div>
      )}

      {/* Main Content: Map + Desktop Side Panel */}
      <div className="relative flex min-h-0 flex-1">
        <div className="relative flex-1">
          <LiveMap
            participants={participants}
            myId={roomState?.me.participantId ?? cred.participantId}
            midpoint={midpoint}
            venueCandidates={venueCandidates}
            focusedVenueId={focusedVenueId}
            selectedVenue={roomState?.selectedVenue ?? null}
            alerts={roomState?.alerts ?? []}
            photoBlobUrls={photoBlobUrls}
            focusTarget={focusTarget}
            onSelectVenueMarker={(v) => {
              setFocusedVenueId(v.id);
              setActiveTab('meet');
              setMobileSheetOpen(true);
            }}
          />
        </div>

        <aside className="hidden w-[390px] shrink-0 border-l border-slate-200 bg-white lg:block">
          {panelBody}
        </aside>

        {/* Mobile Bottom Sheet */}
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[500] lg:hidden">
          {mobileSheetOpen ? (
            <div className="pointer-events-auto flex h-[72vh] flex-col rounded-t-2xl border-t border-slate-200 bg-white shadow-2xl">
              <button
                type="button"
                onClick={() => setMobileSheetOpen(false)}
                className="flex h-10 shrink-0 items-center justify-center gap-1.5 border-b border-slate-100 text-xs font-semibold text-slate-600"
              >
                <ChevronDown className="h-4 w-4" />
                Hide panel
              </button>
              <div className="min-h-0 flex-1">{panelBody}</div>
            </div>
          ) : (
            <div className="pointer-events-auto flex items-center justify-between gap-2 border-t border-slate-200 bg-white/95 px-3 py-2.5 shadow-lg backdrop-blur-sm">
              {sharingEnabled ? (
                <button
                  type="button"
                  onClick={handleStopSharing}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 text-xs font-semibold text-red-700"
                >
                  <MapPinOff className="h-3.5 w-3.5" />
                  Stop
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConsentOpen(true)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 text-xs font-semibold text-white"
                >
                  <MapPin className="h-3.5 w-3.5" />
                  Share
                </button>
              )}

              <button
                type="button"
                onClick={() => setMobileSheetOpen(true)}
                className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800"
              >
                <ChevronUp className="h-4 w-4" />
                {mode === 'FIND_BEST_SPOT'
                  ? `Midpoint & Venues (${participants.length})`
                  : `Group & Radar (${participants.length})`}
              </button>
            </div>
          )}
        </div>
      </div>

      <ConsentModal
        open={consentOpen}
        roomName={roomState?.name ?? cred.roomName}
        onAccept={handleAcceptConsent}
        onClose={() => setConsentOpen(false)}
      />

      <ShareSheet
        open={shareOpen}
        roomName={roomState?.name ?? cred.roomName}
        inviteUrl={inviteUrl}
        amIHost={amIHost}
        onRotateInvite={() => socketRef.current?.emit('host:rotateInvite')}
        onClose={() => setShareOpen(false)}
      />
    </div>
  );
}

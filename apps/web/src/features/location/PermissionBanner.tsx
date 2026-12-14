import { AlertTriangle, WifiOff } from 'lucide-react';
import type { GeolocationStatus } from '../../hooks/useLocationShare';

interface PermissionBannerProps {
  geoStatus: GeolocationStatus;
  errorMsg: string | null;
  socketConnected: boolean;
  reconnecting: boolean;
}

export function PermissionBanner({
  geoStatus,
  errorMsg,
  socketConnected,
  reconnecting,
}: PermissionBannerProps) {
  if (!socketConnected && reconnecting) {
    return (
      <div
        role="status"
        className="flex items-center gap-2.5 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900"
      >
        <WifiOff className="h-4 w-4 shrink-0 text-amber-700" />
        <span>Connection interrupted. Reconnecting to hangout…</span>
      </div>
    );
  }

  if (geoStatus === 'permission_denied' || geoStatus === 'unavailable') {
    return (
      <div
        role="alert"
        className="flex items-start gap-2.5 border-b border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-900"
      >
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
        <div>
          <p className="font-semibold">
            {geoStatus === 'permission_denied'
              ? 'Location permission blocked'
              : 'Location signal unavailable'}
          </p>
          {errorMsg && <p className="mt-0.5 text-red-800">{errorMsg}</p>}
        </div>
      </div>
    );
  }

  if (geoStatus === 'background_paused') {
    return (
      <div
        role="status"
        className="flex items-center gap-2 border-b border-slate-200 bg-slate-100 px-4 py-2 text-xs text-slate-700"
      >
        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
        <span>Keep this tab open so your phone keeps sending fresh location updates.</span>
      </div>
    );
  }

  return null;
}

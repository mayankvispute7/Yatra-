import { Eye, MapPin, ShieldCheck, Smartphone, X } from 'lucide-react';
import { useFocusTrap } from '../../hooks/useFocusTrap';

interface ConsentModalProps {
  open: boolean;
  roomName: string;
  onAccept: () => void;
  onClose: () => void;
}

export function ConsentModal({ open, roomName, onAccept, onClose }: ConsentModalProps) {
  const trapRef = useFocusTrap<HTMLDivElement>(open, onClose);
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[1000] flex items-end justify-center bg-slate-900/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div
        ref={trapRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="consent-modal-title"
        className="w-full max-w-md rounded-t-2xl border border-slate-200 bg-white p-6 shadow-xl sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <MapPin className="h-5 w-5" />
            </div>
            <div>
              <h2 id="consent-modal-title" className="text-lg font-semibold text-slate-900">
                Share your live location
              </h2>
              <p className="text-xs text-slate-500">{roomName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close consent dialog"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-3 text-sm text-slate-600">
          <div className="flex gap-3 rounded-xl bg-slate-50 p-3">
            <Eye className="mt-0.5 h-4 w-4 shrink-0 text-slate-700" />
            <p>
              <strong className="font-medium text-slate-900">What &amp; who sees it:</strong> Your
              latest GPS coordinates and accuracy are visible only to authenticated members of this
              hangout.
            </p>
          </div>

          <div className="flex gap-3 rounded-xl bg-slate-50 p-3">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-slate-700" />
            <p>
              <strong className="font-medium text-slate-900">Temporary processing:</strong> The
              server holds only your latest position in active room memory—never a movement history.
              Stopping clears your coordinate immediately.
            </p>
          </div>

          <div className="flex gap-3 rounded-xl bg-slate-50 p-3">
            <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-slate-700" />
            <p>
              <strong className="font-medium text-slate-900">Browser limits:</strong> Mobile
              browsers may pause GPS updates if you lock your screen or switch apps. Keep this tab
              open while traveling.
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="h-11 rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Not now
          </button>
          <button
            type="button"
            onClick={onAccept}
            className="h-11 rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 active:bg-blue-800"
          >
            Turn on location sharing
          </button>
        </div>
      </div>
    </div>
  );
}

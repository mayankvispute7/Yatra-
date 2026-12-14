/*
 * Portions adapted from Converge (https://github.com/Naman-Devnani/Converge),
 * commit 6cf85c4, MIT License, Copyright (c) 2026 Naman Devnani.
 * Source: client/src/components/ShareModal.tsx
 * See docs/THIRD_PARTY_NOTICES.md.
 */
import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Check, Copy, Link2, RefreshCw, Share2, X } from 'lucide-react';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { isLocalhostUrl } from '../../services/env';

interface ShareSheetProps {
  open: boolean;
  roomName: string;
  inviteUrl: string | null;
  amIHost: boolean;
  onRotateInvite: () => void;
  onClose: () => void;
}

export function ShareSheet({
  open,
  roomName,
  inviteUrl,
  amIHost,
  onRotateInvite,
  onClose,
}: ShareSheetProps) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const trapRef = useFocusTrap<HTMLDivElement>(open, onClose);

  if (!open) return null;

  async function copyLink() {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setCopyFailed(false);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopyFailed(true);
    }
  }

  async function shareLink() {
    if (!inviteUrl) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Join ${roomName} on YATRA`,
          text: `Join our group hangout "${roomName}" on YATRA Together`,
          url: inviteUrl,
        });
        return;
      } catch {
        // User cancelled or share failed; fall through to WhatsApp
      }
    }
    const text = encodeURIComponent(`Join our YATRA hangout "${roomName}": ${inviteUrl}`);
    window.open(`https://wa.me/?text=${text}`, '_blank', 'noopener,noreferrer');
  }

  return (
    <div className="fixed inset-0 z-[1000] flex items-end justify-center bg-slate-900/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div
        ref={trapRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-sheet-title"
        className="w-full max-w-md rounded-t-2xl border border-slate-200 bg-white p-6 shadow-xl sm:rounded-2xl"
      >
        <div className="flex items-start justify-between">
          <div>
            <h2 id="share-sheet-title" className="text-lg font-semibold text-slate-900">
              Invite participants
            </h2>
            <p className="text-xs text-slate-500">
              Share this link or QR code. Only people with this invite can join.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close invite dialog"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {inviteUrl ? (
          <>
            <div className="mt-5 flex justify-center rounded-2xl border border-slate-200 bg-slate-50 p-5">
              <div className="rounded-xl bg-white p-3 shadow-xs">
                <QRCodeSVG value={inviteUrl} size={168} level="M" includeMargin={false} />
              </div>
            </div>

            <div className="mt-4 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
              <Link2 className="h-4 w-4 shrink-0 text-slate-400" />
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-slate-700">
                {inviteUrl}
              </span>
            </div>

            {isLocalhostUrl(inviteUrl) && (
              <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                This link points to <strong>localhost</strong>, so it works only on this device.
                Deploy the app or set <code>VITE_PUBLIC_APP_URL</code> to invite friends on other
                phones.
              </p>
            )}

            {copyFailed && (
              <p role="alert" className="mt-2 text-center text-xs text-red-600">
                Clipboard blocked — copy the link above manually.
              </p>
            )}

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => void copyLink()}
                className="flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50"
              >
                {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                {copied ? 'Copied' : 'Copy link'}
              </button>
              <button
                type="button"
                onClick={() => void shareLink()}
                className="flex h-11 items-center justify-center gap-2 rounded-xl bg-blue-600 text-sm font-semibold text-white hover:bg-blue-700"
              >
                <Share2 className="h-4 w-4" />
                Share
              </button>
            </div>

            {amIHost && (
              <div className="mt-4 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={onRotateInvite}
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Rotate invite link (invalidates previous link)
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
            <p className="font-medium">Invite token not stored on this browser.</p>
            {amIHost ? (
              <>
                <p className="mt-1">
                  Because the server stores only cryptographic digests, generate a new link below to
                  invite more people.
                </p>
                <button
                  type="button"
                  onClick={onRotateInvite}
                  className="mt-3 flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Generate new invite link
                </button>
              </>
            ) : (
              <p className="mt-1">Ask the host to share the current invitation link.</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

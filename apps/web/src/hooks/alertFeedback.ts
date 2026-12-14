/*
 * Portions adapted from BoundaryIQ (https://github.com/aspirehub-app/boundary-iq),
 * commit e19dfce, MIT License, Copyright (c) 2026 aspirehub-app.
 * Source: app.js:559-597
 * See docs/THIRD_PARTY_NOTICES.md.
 */
let audioCtx: AudioContext | null = null;
let lastFeedbackAt = 0;

function playTone(freq: number, durationSec: number): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    audioCtx = audioCtx ?? new AudioCtx();
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.frequency.value = freq;
    osc.type = 'sine';
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + durationSec);
  } catch {
    // Ignore audio restriction errors
  }
}

export function triggerRadarAlertFeedback(options: {
  soundEnabled: boolean;
  kind: 'raise' | 'recover';
}): void {
  const now = Date.now();
  // Throttle repeat alerts to at most once every 10s for distinct transitions
  if (options.kind === 'raise' && now - lastFeedbackAt < 10_000) return;
  lastFeedbackAt = now;

  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    if (options.kind === 'raise') {
      navigator.vibrate([120, 70, 120]);
    } else {
      navigator.vibrate(90);
    }
  }

  if (options.soundEnabled) {
    if (options.kind === 'raise') {
      playTone(740, 0.16);
    } else {
      playTone(520, 0.14);
    }
  }
}

export function sendBrowserNotification(title: string, body: string): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    new Notification(title, { body, tag: 'yatra-radar' });
  } catch {
    // Ignore browser notification failures
  }
}

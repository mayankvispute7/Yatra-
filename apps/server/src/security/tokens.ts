import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Generate cryptographically secure random secrets with mandated minimum entropy:
 * - Invite token: >= 128 bits (16 bytes -> 22 base64url chars)
 * - Participant secret: >= 192 bits (24 bytes -> 32 base64url chars)
 * - Host secret: >= 256 bits (32 bytes -> 43 base64url chars)
 */
export function generateInviteToken(): string {
  return randomBytes(16).toString('base64url');
}

export function generateParticipantSecret(): string {
  return randomBytes(24).toString('base64url');
}

export function generateHostSecret(): string {
  return randomBytes(32).toString('base64url');
}

export function generateRandomId(bytes = 12): string {
  return randomBytes(bytes).toString('base64url');
}

export function hashSecret(secret: string): Buffer {
  return createHash('sha256').update(secret, 'utf8').digest();
}

export function hashSecretHex(secret: string): string {
  return createHash('sha256').update(secret, 'utf8').digest('hex');
}

export function verifySecretDigest(presentedSecret: string | undefined | null, expectedDigest: Buffer): boolean {
  if (!presentedSecret || typeof presentedSecret !== 'string') {
    return false;
  }
  const presentedDigest = hashSecret(presentedSecret);
  if (presentedDigest.length !== expectedDigest.length) {
    return false;
  }
  return timingSafeEqual(presentedDigest, expectedDigest);
}

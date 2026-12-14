const SENSITIVE_KEY_RE = /(secret|token|authorization|password|cookie|invite|lat|lng|latitude|longitude|photo)/i;

function sanitizeValue(key: string, val: unknown): unknown {
  if (SENSITIVE_KEY_RE.test(key)) {
    return '[REDACTED]';
  }
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    return redactObject(val as Record<string, unknown>);
  }
  if (Array.isArray(val)) {
    return `[Array(${val.length})]`;
  }
  return val;
}

export function redactObject(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k] = sanitizeValue(k, v);
  }
  return out;
}

export function logEvent(
  level: 'info' | 'warn' | 'error',
  event: string,
  meta: Record<string, unknown> = {},
): void {
  if (process.env.NODE_ENV === 'test' && level === 'info') {
    return;
  }
  const entry = {
    ts: new Date().toISOString(),
    level,
    event,
    ...redactObject(meta),
  };
  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.info(line);
  }
}

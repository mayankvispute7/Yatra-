import { describe, expect, it } from 'vitest';
import {
  buildInviteUrl,
  DEFAULT_OPENFREEMAP_ATTRIBUTION,
  isLocalhostUrl,
  OPENFREEMAP_LIBERTY_STYLE_URL,
  resolveCustomRasterTileUrl,
  webEnv,
} from './env';

describe('Web environment & map/invite helpers', () => {
  it('defaults to OpenFreeMap Liberty style with local worker and zero blocked OSM URLs', () => {
    expect(webEnv.mapStyleUrl).toBe(OPENFREEMAP_LIBERTY_STYLE_URL);
    expect(webEnv.mapAttribution).toBe(DEFAULT_OPENFREEMAP_ATTRIBUTION);
    expect(resolveCustomRasterTileUrl()).toBeNull();
  });

  it('builds absolute invite URLs and detects localhost links', () => {
    const url = buildInviteUrl('abc123tokenXYZ0001', 'https://yatra.pages.dev');
    expect(url).toBe('https://yatra.pages.dev/join/abc123tokenXYZ0001');
    expect(isLocalhostUrl(url)).toBe(false);
    expect(isLocalhostUrl('http://localhost:5173/join/abc123')).toBe(true);
    expect(isLocalhostUrl('http://127.0.0.1:5173/join/abc123')).toBe(true);
  });
});

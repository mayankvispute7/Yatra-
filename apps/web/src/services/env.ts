const rawApiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() ?? '';
const rawPublicAppUrl = (import.meta.env.VITE_PUBLIC_APP_URL as string | undefined)?.trim() ?? '';

export const OPENFREEMAP_LIBERTY_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
export const OPENFREEMAP_PLANET_URL = 'https://tiles.openfreemap.org/planet';
export const OPENFREEMAP_GLYPHS_URL = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
export const ESRI_IMAGERY_TILES =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';

export const DEFAULT_OPENFREEMAP_ATTRIBUTION =
  'OpenFreeMap © OpenMapTiles · Data from OpenStreetMap contributors';
export const ESRI_IMAGERY_ATTRIBUTION =
  'Imagery © Esri, Maxar, Earthstar Geographics, and the GIS User Community';

const rawTileUrl =
  (import.meta.env.VITE_MAP_TILE_URL as string | undefined)?.trim() ||
  (import.meta.env.VITE_TILE_URL as string | undefined)?.trim() ||
  '';

const rawStyleUrl =
  (import.meta.env.VITE_MAP_STYLE_URL as string | undefined)?.trim() ||
  OPENFREEMAP_LIBERTY_STYLE_URL;

const rawAttribution =
  (import.meta.env.VITE_MAP_ATTRIBUTION as string | undefined)?.trim() ||
  (import.meta.env.VITE_TILE_ATTRIBUTION as string | undefined)?.trim() ||
  DEFAULT_OPENFREEMAP_ATTRIBUTION;

const rawApiKey =
  (import.meta.env.VITE_MAP_API_KEY as string | undefined)?.trim() ||
  (import.meta.env.VITE_TILE_PROVIDER_KEY as string | undefined)?.trim() ||
  '';

const parsedTileSize = Number(import.meta.env.VITE_MAP_TILE_SIZE ?? 256);

export const webEnv = {
  apiBaseUrl: rawApiBase.replace(/\/+$/, ''),
  publicAppUrl: rawPublicAppUrl.replace(/\/+$/, ''),
  socketPath:
    (import.meta.env.VITE_SOCKET_PATH as string | undefined)?.trim() || '/socket.io',
  mapStyleUrl: rawStyleUrl,
  mapTileUrl: rawTileUrl,
  mapAttribution: rawAttribution,
  mapTileSize: Number.isFinite(parsedTileSize) && parsedTileSize > 0 ? parsedTileSize : 256,
  mapApiKey: rawApiKey,
};

export function resolveCustomRasterTileUrl(): string | null {
  if (!webEnv.mapTileUrl) return null;
  if (webEnv.mapTileUrl.includes('tile.openstreetmap.org')) {
    return null;
  }
  if (webEnv.mapApiKey && webEnv.mapTileUrl.includes('{key}')) {
    return webEnv.mapTileUrl.replace('{key}', encodeURIComponent(webEnv.mapApiKey));
  }
  if (webEnv.mapApiKey && !webEnv.mapTileUrl.includes('key=')) {
    const sep = webEnv.mapTileUrl.includes('?') ? '&' : '?';
    return `${webEnv.mapTileUrl}${sep}key=${encodeURIComponent(webEnv.mapApiKey)}`;
  }
  return webEnv.mapTileUrl;
}

export function buildInviteUrl(token: string, originFallback?: string): string {
  const base =
    webEnv.publicAppUrl ||
    originFallback ||
    (typeof window !== 'undefined' ? window.location.origin : '');
  return `${base.replace(/\/+$/, '')}/join/${token}`;
}

export function isLocalhostUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '::1';
  } catch {
    return false;
  }
}

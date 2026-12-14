import type { StyleSpecification } from 'maplibre-gl';
import {
  DEFAULT_OPENFREEMAP_ATTRIBUTION,
  ESRI_IMAGERY_ATTRIBUTION,
  ESRI_IMAGERY_TILES,
  OPENFREEMAP_GLYPHS_URL,
  OPENFREEMAP_PLANET_URL,
  resolveCustomRasterTileUrl,
  webEnv,
} from '../services/env';

export type MapStyleMode = 'streets' | 'hybrid' | 'satellite';

export function buildMapStyle(mode: MapStyleMode): string | StyleSpecification {
  if (mode === 'streets') {
    const customRaster = resolveCustomRasterTileUrl();
    if (customRaster) {
      return {
        version: 8,
        name: 'YATRA Custom Raster',
        sources: {
          'yatra-raster': {
            type: 'raster',
            tiles: [customRaster],
            tileSize: webEnv.mapTileSize,
            maxzoom: 20,
            attribution: webEnv.mapAttribution,
          },
        },
        layers: [
          {
            id: 'yatra-raster-layer',
            type: 'raster',
            source: 'yatra-raster',
          },
        ],
      };
    }
    return webEnv.mapStyleUrl;
  }

  const sources: StyleSpecification['sources'] = {
    'esri-satellite': {
      type: 'raster',
      tiles: [ESRI_IMAGERY_TILES],
      tileSize: 256,
      maxzoom: 19,
      attribution:
        mode === 'hybrid'
          ? `${ESRI_IMAGERY_ATTRIBUTION} | ${DEFAULT_OPENFREEMAP_ATTRIBUTION}`
          : ESRI_IMAGERY_ATTRIBUTION,
    },
  };

  const layers: StyleSpecification['layers'] = [
    {
      id: 'background',
      type: 'background',
      paint: { 'background-color': '#0f172a' },
    },
    {
      id: 'satellite-imagery',
      type: 'raster',
      source: 'esri-satellite',
      paint: {
        'raster-opacity': 1,
        'raster-saturation': mode === 'hybrid' ? -0.1 : 0,
      },
    },
  ];

  if (mode === 'hybrid') {
    sources['openmaptiles'] = {
      type: 'vector',
      url: OPENFREEMAP_PLANET_URL,
      attribution: DEFAULT_OPENFREEMAP_ATTRIBUTION,
    };

    layers.push(
      {
        id: 'yatra-hybrid-roads-major',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 10,
        filter: [
          'match',
          ['get', 'class'],
          ['motorway', 'trunk', 'primary', 'secondary'],
          true,
          false,
        ],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': 'rgba(248, 250, 252, 0.72)',
          'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 10, 1.4, 15, 4.2, 18, 10],
        },
      },
      {
        id: 'yatra-hybrid-roads-minor',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        minzoom: 13.5,
        filter: ['match', ['get', 'class'], ['tertiary', 'minor', 'service'], true, false],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': 'rgba(226, 232, 240, 0.4)',
          'line-width': ['interpolate', ['exponential', 1.4], ['zoom'], 13.5, 0.8, 17, 2.8],
        },
      },
      {
        id: 'yatra-hybrid-road-labels',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'transportation_name',
        minzoom: 12,
        layout: {
          'symbol-placement': 'line',
          'symbol-spacing': 260,
          'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']],
          'text-font': ['Noto Sans Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 12, 10.5, 16, 13],
        },
        paint: {
          'text-color': '#ffffff',
          'text-halo-color': 'rgba(15, 23, 42, 0.9)',
          'text-halo-width': 1.5,
        },
      },
      {
        id: 'yatra-hybrid-place-labels',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        minzoom: 5,
        layout: {
          'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']],
          'text-font': ['Noto Sans Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 5, 11, 12, 14, 15, 16],
        },
        paint: {
          'text-color': '#ffffff',
          'text-halo-color': 'rgba(15, 23, 42, 0.92)',
          'text-halo-width': 1.7,
        },
      },
    );
  }

  return {
    version: 8,
    name: mode === 'hybrid' ? 'YATRA Hybrid' : 'YATRA Satellite',
    glyphs: OPENFREEMAP_GLYPHS_URL,
    sources,
    layers,
  };
}

import type { StyleSpecification } from 'maplibre-gl';

export type MapVariant = 'dark' | 'light';

/**
 * A hand-built "Queue Marshal" map style (black + lime) on top of the free
 * VersaTiles vector tiles, which send permissive CORS headers and need no key.
 */
const TILES = 'https://tiles.versatiles.org/tiles/osm-vector/{z}/{x}/{y}';

const PALETTE = {
  dark: {
    background: '#070A08',
    land: '#0C110E',
    water: '#04120B',
    building: '#141C17',
    buildingLine: '#1B2620',
    roadCasing: '#0A1510',
    roadMinor: '#1B2E24',
    roadPrimary: '#00A855',
    roadMotorway: '#00D26A',
    label: '#C7E8D6',
    labelHalo: '#070A08',
  },
  light: {
    background: '#F3F5F7',
    land: '#EDF1F4',
    water: '#BFDBFE',
    building: '#E2E8F0',
    buildingLine: '#CBD5E1',
    roadCasing: '#FFFFFF',
    roadMinor: '#FFFFFF',
    roadPrimary: '#00A855',
    roadMotorway: '#00C853',
    label: '#374151',
    labelHalo: '#FFFFFF',
  },
} as const;

const nameField = ['coalesce', ['get', 'name:en'], ['get', 'name']] as any;

const highwayFilter = (kinds: string[]) => ['in', ['get', 'kind'], ['literal', kinds]] as any;

export const buildMapStyle = (variant: MapVariant): StyleSpecification => {
  const p = PALETTE[variant];

  return {
    version: 8,
    name: `queue-marshal-${variant}`,
    glyphs: 'https://tiles.versatiles.org/assets/glyphs/{fontstack}/{range}.pbf',
    sources: {
      osm: {
        type: 'vector',
        tiles: [TILES],
        minzoom: 0,
        maxzoom: 14,
        attribution: '© OpenStreetMap contributors',
      },
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': p.background } },
      {
        id: 'land',
        type: 'fill',
        source: 'osm',
        'source-layer': 'land',
        paint: { 'fill-color': p.land, 'fill-opacity': 0.6 },
      },
      {
        id: 'water',
        type: 'fill',
        source: 'osm',
        'source-layer': 'water_polygons',
        paint: { 'fill-color': p.water },
      },
      {
        id: 'buildings',
        type: 'fill',
        source: 'osm',
        'source-layer': 'buildings',
        minzoom: 13,
        paint: {
          'fill-color': p.building,
          'fill-outline-color': p.buildingLine,
          'fill-opacity': 0.9,
        },
      },
      {
        id: 'road-casing',
        type: 'line',
        source: 'osm',
        'source-layer': 'streets',
        filter: highwayFilter(['motorway', 'trunk', 'primary', 'secondary']),
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': p.roadCasing, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 2, 16, 12] },
      },
      {
        id: 'road-motorway',
        type: 'line',
        source: 'osm',
        'source-layer': 'streets',
        filter: highwayFilter(['motorway', 'trunk']),
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': p.roadMotorway,
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.8, 16, 5],
          'line-opacity': 0.95,
        },
      },
      {
        id: 'road-primary',
        type: 'line',
        source: 'osm',
        'source-layer': 'streets',
        filter: highwayFilter(['primary', 'secondary', 'tertiary']),
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': p.roadPrimary,
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.5, 16, 3],
          'line-opacity': 0.85,
        },
      },
      {
        id: 'road-minor',
        type: 'line',
        source: 'osm',
        'source-layer': 'streets',
        filter: highwayFilter(['minor', 'residential', 'service', 'unclassified', 'living_street', 'pedestrian']),
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': p.roadMinor,
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.3, 18, 1.8],
          'line-opacity': 0.9,
        },
      },
      {
        id: 'road-paths',
        type: 'line',
        source: 'osm',
        'source-layer': 'streets',
        filter: highwayFilter(['path', 'track', 'footway', 'cycleway', 'steps']),
        paint: {
          'line-color': p.roadMinor,
          'line-width': 0.6,
          'line-opacity': 0.5,
          'line-dasharray': [2, 2],
        },
      },
      {
        id: 'street-labels',
        type: 'symbol',
        source: 'osm',
        'source-layer': 'street_labels',
        minzoom: 13,
        layout: {
          'text-field': nameField,
          'text-size': ['interpolate', ['linear'], ['zoom'], 13, 10, 18, 13],
          'symbol-placement': 'line',
          'text-font': ['noto_sans_regular'],
        },
        paint: {
          'text-color': p.label,
          'text-halo-color': p.labelHalo,
          'text-halo-width': 1.4,
        },
      },
      {
        id: 'place-labels',
        type: 'symbol',
        source: 'osm',
        'source-layer': 'place_labels',
        layout: {
          'text-field': nameField,
          'text-size': ['interpolate', ['linear'], ['zoom'], 6, 10, 12, 15, 16, 18],
          'text-font': ['noto_sans_regular'],
          'text-allow-overlap': false,
        },
        paint: {
          'text-color': p.label,
          'text-halo-color': p.labelHalo,
          'text-halo-width': 1.6,
        },
      },
    ],
  } as StyleSpecification;
};

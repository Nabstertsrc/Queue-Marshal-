import type { StyleSpecification } from 'maplibre-gl';

export type MapVariant = 'dark' | 'light';

const STYLE_URLS: Record<MapVariant, string> = {
  dark: 'https://tiles.openfreemap.org/styles/dark',
  light: 'https://tiles.openfreemap.org/styles/liberty',
};

/**
 * Black + lime ("Queue Marshal") palette, applied on top of the free
 * OpenFreeMap vector style. Google Maps needs a billing account; these vector
 * tiles are free and let us colour every feature to match the app theme.
 */
const PALETTES = {
  dark: {
    background: '#070A08',
    water: '#04120B',
    residential: '#0F1512',
    park: '#0E1A12',
    wood: '#0B1710',
    building: '#141C17',
    roadMotorway: '#00D26A',
    roadMotorwayCasing: '#044B2B',
    roadPrimary: '#00A855',
    roadMinor: '#263A30',
    roadPath: '#1E2C25',
    rail: '#1B2620',
    label: '#8FA79A',
    labelHalo: '#070A08',
    boundary: '#2A3B31',
  },
  light: {
    background: '#F0F2F5',
    water: '#BFDBFE',
    residential: '#E8EDF2',
    park: '#DCFCE7',
    wood: '#D1FAE5',
    building: '#E2E8F0',
    roadMotorway: '#00A855',
    roadMotorwayCasing: '#FFFFFF',
    roadPrimary: '#059669',
    roadMinor: '#CBD5E1',
    roadPath: '#E2E8F0',
    rail: '#CBD5E1',
    label: '#374151',
    labelHalo: '#FFFFFF',
    boundary: '#CBD5E1',
  },
} as const;

const cache: Partial<Record<MapVariant, Promise<StyleSpecification>>> = {};

const recolor = (style: StyleSpecification, variant: MapVariant): StyleSpecification => {
  const p = PALETTES[variant];

  const layers = (style.layers || []).map((layer: any) => {
    const id = String(layer.id || '').toLowerCase();
    const paint: Record<string, unknown> = { ...(layer.paint || {}) };

    if (layer.type === 'background') {
      paint['background-color'] = p.background;
    } else if (layer.type === 'fill') {
      if (id.includes('water')) paint['fill-color'] = p.water;
      else if (id.includes('building')) paint['fill-color'] = p.building;
      else if (id.includes('park')) paint['fill-color'] = p.park;
      else if (id.includes('wood') || id.includes('grass')) paint['fill-color'] = p.wood;
      else if (id.includes('residential') || id.includes('landuse')) paint['fill-color'] = p.residential;
      if (layer.paint?.['fill-outline-color'] !== undefined) paint['fill-outline-color'] = p.boundary;
    } else if (layer.type === 'line') {
      if (id.includes('motorway') || id.includes('trunk')) {
        if (id.includes('casing')) paint['line-color'] = p.roadMotorwayCasing;
        else paint['line-color'] = p.roadMotorway;
      } else if (id.includes('highway_major') || id.includes('primary')) {
        paint['line-color'] = p.roadPrimary;
      } else if (id.includes('rail')) {
        paint['line-color'] = p.rail;
      } else if (id.includes('path') || id.includes('track') || id.includes('waterway')) {
        paint['line-color'] = id.includes('waterway') ? p.water : p.roadPath;
      } else if (id.includes('boundary') || id.includes('admin')) {
        paint['line-color'] = p.boundary;
      } else {
        paint['line-color'] = p.roadMinor;
      }
    } else if (layer.type === 'symbol') {
      paint['text-color'] = p.label;
      paint['text-halo-color'] = p.labelHalo;
      if (paint['text-halo-width'] === undefined) paint['text-halo-width'] = 1.2;
    }

    return { ...layer, paint };
  });

  // Hide the noisy POI/transit icon layers so the map stays clean.
  const filtered = layers.filter((l: any) => {
    const id = String(l.id || '').toLowerCase();
    return !id.includes('poi') && !id.includes('transit') && !id.includes('airport');
  });

  return { ...style, layers: filtered } as StyleSpecification;
};

export const loadMapStyle = (variant: MapVariant): Promise<StyleSpecification> => {
  if (!cache[variant]) {
    cache[variant] = fetch(STYLE_URLS[variant])
      .then((res) => res.json())
      .then((style) => recolor(style, variant))
      .catch((error) => {
        // Fall back to the raw style so the map still renders.
        console.warn('Map style could not be recoloured:', error);
        return fetch(STYLE_URLS[variant]).then((res) => res.json());
      });
  }
  return cache[variant] as Promise<StyleSpecification>;
};

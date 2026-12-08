import { useEffect, useState } from 'react';

export type MapVariant = 'dark' | 'light';

export const TILE_URLS: Record<MapVariant, string> = {
  // OpenStreetMap tiles are free and keyless. Dark mode is applied with a CSS
  // filter on the tile pane (CARTO now requires an API key for its basemaps).
  dark: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  light: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
};

export const MAP_BACKGROUND: Record<MapVariant, string> = {
  dark: '#0D0D0D',
  light: '#F0F2F5',
};

const LIGHT_THEMES = ['light', 'minimal'];

const readVariant = (): MapVariant => {
  if (typeof document === 'undefined') return 'dark';
  const attr = document.documentElement.getAttribute('data-theme') || '';
  const stored = (typeof localStorage !== 'undefined' && localStorage.getItem('qm-theme')) || '';
  const value = (attr || stored || 'default').toLowerCase();
  return LIGHT_THEMES.includes(value) ? 'light' : 'dark';
};

/**
 * Tracks the app theme (set by ThemeProvider on <html data-theme>) so the map
 * palette changes with it instead of always looking light.
 */
export const useMapVariant = (): MapVariant => {
  const [variant, setVariant] = useState<MapVariant>(readVariant);

  useEffect(() => {
    const update = () => setVariant(readVariant());

    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    const onStorage = (event: StorageEvent) => {
      if (event.key === 'qm-theme') update();
    };
    window.addEventListener('storage', onStorage);

    return () => {
      observer.disconnect();
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  return variant;
};

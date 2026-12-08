import React, { useEffect, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Task } from '../types';
import { buildMapStyle } from '../lib/mapStyle';
import { useMapVariant } from '../lib/mapTheme';

interface MapProps {
  tasks: Task[];
  onMarkerClick: (taskId: string) => void;
  selectedTaskId?: string | null;
}

const START: [number, number] = [28.0473, -26.2041]; // lng, lat (Johannesburg)

const pricePin = (fee: number, selected: boolean): HTMLButtonElement => {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'qm-price-pin';
  el.textContent = `R${fee > 999 ? '999+' : Math.round(fee)}`;
  el.style.cssText = `
    transform: translate(-50%, -100%);
    background:${selected ? '#00D26A' : '#0B120E'};
    color:${selected ? '#06120B' : '#D9F2E4'};
    border:1.5px solid ${selected ? '#00D26A' : 'rgba(0,210,106,.45)'};
    padding:4px 9px; border-radius:11px;
    font:700 12px Inter, system-ui, sans-serif; white-space:nowrap; cursor:pointer;
    box-shadow:0 3px 10px rgba(0,0,0,.55);
  `;
  return el;
};

const Map: React.FC<MapProps> = ({ tasks, onMarkerClick, selectedTaskId }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const variant = useMapVariant();
  const variantRef = useRef(variant);
  variantRef.current = variant;

  // Create the map once.
  useEffect(() => {
    if (!containerRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: buildMapStyle(variantRef.current),
      center: START,
      zoom: 11,
      attributionControl: false,
      fadeDuration: 0,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-left');
    mapRef.current = map;

    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Re-theme.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setStyle(buildMapStyle(variant), { diff: false });
    // Keep the attribution/UI controls after a style swap.
    map.once('styledata', () => {});
  }, [variant]);

  // Pins.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const draw = () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];

      const bounds = new maplibregl.LngLatBounds();
      let count = 0;

      tasks.forEach((task) => {
        if (!task.location || !Number.isFinite(task.location.lat) || !Number.isFinite(task.location.lng)) return;

        const el = pricePin(task.fee, selectedTaskId === task.id);
        el.addEventListener('click', (event) => {
          event.stopPropagation();
          onMarkerClick(task.id);
        });

        const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
          .setLngLat([task.location.lng, task.location.lat])
          .addTo(map);

        markersRef.current.push(marker);
        bounds.extend([task.location.lng, task.location.lat]);
        count += 1;
      });

      if (count === 1) {
        const c = bounds.getCenter();
        map.easeTo({ center: c, zoom: 13 });
      } else if (count > 1) {
        map.fitBounds(bounds, { padding: 60, maxZoom: 13, duration: 600 });
      }
    };

    if (map.isStyleLoaded()) draw();
    else map.once('load', draw);
  }, [tasks, selectedTaskId, onMarkerClick]);

  return (
    <div className="h-full w-full relative" style={{ minHeight: 240, isolation: 'isolate', zIndex: 0 }}>
      <div ref={containerRef} className="h-full w-full" />
      <div className="pointer-events-none absolute bottom-2 right-2 text-[10px] text-primary/70 bg-black/40 px-1.5 py-0.5 rounded z-[500]">
        © OpenStreetMap · VersaTiles
      </div>
    </div>
  );
};

export default Map;

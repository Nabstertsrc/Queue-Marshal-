import React, { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Task } from '../types';
import { loadMapStyle } from '../lib/mapStyle';
import { useMapVariant } from '../lib/mapTheme';

interface MapProps {
  tasks: Task[];
  onMarkerClick: (taskId: string) => void;
  selectedTaskId?: string | null;
}

const DEFAULT_CENTER: [number, number] = [28.0473, -26.2041]; // lng, lat (Johannesburg)

const markerElement = (fee: number, selected: boolean): HTMLButtonElement => {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'qm-price-marker';
  el.textContent = `R${fee > 999 ? '999+' : Math.round(fee)}`;
  el.style.cssText = `
    transform: translate(-50%, -100%);
    background:${selected ? '#00D26A' : '#101512'};
    color:${selected ? '#0B0F0C' : '#E6F4EC'};
    border:1.5px solid ${selected ? '#00D26A' : 'rgba(0,210,106,0.45)'};
    padding:3px 8px;
    border-radius:10px;
    font:700 11px Inter, system-ui, sans-serif;
    white-space:nowrap;
    cursor:pointer;
    box-shadow:0 2px 8px rgba(0,0,0,.5);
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

  const [ready, setReady] = useState(false);

  // Create the map once.
  useEffect(() => {
    let cancelled = false;

    loadMapStyle(variantRef.current).then((style) => {
      if (cancelled || !containerRef.current) return;

      const map = new maplibregl.Map({
        container: containerRef.current,
        style,
        center: DEFAULT_CENTER,
        zoom: 11,
        attributionControl: false,
      });

      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-left');
      map.on('load', () => {
        if (!cancelled) setReady(true);
      });

      mapRef.current = map;
      if (typeof window !== 'undefined') (window as any).__qmMap = map;
    });

    return () => {
      cancelled = true;
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  // Recolour when the app theme changes.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    loadMapStyle(variant).then((style) => {
      map.setStyle(style);
      setReady(false);
      map.once('styledata', () => setReady(true));
    });
  }, [variant]);

  // Draw task pins.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const points: [number, number][] = [];

    tasks.forEach((task) => {
      if (!task.location || !Number.isFinite(task.location.lat) || !Number.isFinite(task.location.lng)) return;

      const el = markerElement(task.fee, selectedTaskId === task.id);
      el.addEventListener('click', (event) => {
        event.stopPropagation();
        onMarkerClick(task.id);
      });

      const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat([task.location.lng, task.location.lat])
        .addTo(map);

      markersRef.current.push(marker);
      points.push([task.location.lng, task.location.lat]);
    });

    if (points.length === 1) {
      map.easeTo({ center: points[0], zoom: 13 });
    } else if (points.length > 1) {
      const bounds = new maplibregl.LngLatBounds(points[0], points[0]);
      points.forEach((point) => bounds.extend(point));
      map.fitBounds(bounds, { padding: 60, maxZoom: 13, duration: 600 });
    }
  }, [tasks, selectedTaskId, ready, onMarkerClick]);

  return (
    <div className="h-full w-full relative" style={{ minHeight: 240 }}>
      <div ref={containerRef} className="h-full w-full" />
      <div className="pointer-events-none absolute bottom-2 right-2 text-[10px] text-dark-400 bg-black/30 px-1.5 py-0.5 rounded">
        © OpenStreetMap · OpenFreeMap
      </div>
    </div>
  );
};

export default Map;

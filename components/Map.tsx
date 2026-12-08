import React, { useEffect, useMemo } from 'react';
import { MapContainer, TileLayer, Marker, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Task } from '../types';
import { MAP_BACKGROUND, TILE_URLS, useMapVariant } from '../lib/mapTheme';

interface MapProps {
  tasks: Task[];
  onMarkerClick: (taskId: string) => void;
  selectedTaskId?: string | null;
}

const DEFAULT_CENTER: [number, number] = [-26.2041, 28.0473]; // Johannesburg

/** Price bubble marker, dark themed like the rest of the app. */
const feeIcon = (fee: number, selected: boolean) =>
  L.divIcon({
    className: 'qm-marker',
    html: `<div style="
        transform: translate(-50%, -100%);
        background:${selected ? '#00D26A' : '#141414'};
        color:${selected ? '#0D0D0D' : '#FFFFFF'};
        border:1.5px solid ${selected ? '#00D26A' : 'rgba(255,255,255,0.35)'};
        padding:3px 8px;
        border-radius:10px;
        font:700 11px Inter, system-ui, sans-serif;
        white-space:nowrap;
        box-shadow:0 2px 6px rgba(0,0,0,.45);
      ">R${fee > 999 ? '999+' : Math.round(fee)}</div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });

const meIcon = () =>
  L.divIcon({
    className: 'qm-me',
    html: `<div style="width:16px;height:16px;border-radius:50%;background:#3B82F6;border:3px solid #fff;box-shadow:0 0 0 6px rgba(59,130,246,.25)"></div>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  });

function FitToTasks({ tasks }: { tasks: Task[] }) {
  const map = useMap();

  useEffect(() => {
    const points = tasks
      .filter((t) => t.location && Number.isFinite(t.location.lat) && Number.isFinite(t.location.lng))
      .map((t) => [t.location.lat, t.location.lng] as [number, number]);

    if (points.length === 0) return;
    if (points.length === 1) {
      map.setView(points[0], 13);
      return;
    }
    map.fitBounds(L.latLngBounds(points), { padding: [50, 50] });
  }, [map, tasks]);

  return null;
}

const Map: React.FC<MapProps> = ({ tasks, onMarkerClick, selectedTaskId }) => {
  const variant = useMapVariant();
  const center = useMemo<[number, number]>(() => {
    const first = tasks.find((t) => t.location && Number.isFinite(t.location.lat));
    return first ? [first.location.lat, first.location.lng] : DEFAULT_CENTER;
  }, [tasks]);

  return (
    <div className="h-full w-full relative" style={{ minHeight: 240, isolation: 'isolate', zIndex: 0 }}>
      <MapContainer
        center={center}
        zoom={12}
        style={{ height: '100%', width: '100%', background: MAP_BACKGROUND[variant] }}
        scrollWheelZoom
        zoomControl
        attributionControl={false}
      >
        <TileLayer
          key={variant}
          url={TILE_URLS[variant]}
          subdomains={['a', 'b', 'c', 'd']}
          maxZoom={19}
          eventHandlers={{
            // OpenStreetMap occasionally rate-limits a burst of tiles; retry once.
            tileerror: (event: any) => {
              const tile: HTMLImageElement | undefined = event?.tile;
              if (!tile || tile.dataset.retried === '1') return;
              tile.dataset.retried = '1';
              setTimeout(() => {
                const src = tile.src;
                tile.src = '';
                tile.src = src;
              }, 1200);
            },
          }}
        />
        <FitToTasks tasks={tasks} />

        {tasks.map((task) => {
          if (!task.location || !Number.isFinite(task.location.lat) || !Number.isFinite(task.location.lng)) {
            return null;
          }
          return (
            <Marker
              key={task.id}
              position={[task.location.lat, task.location.lng]}
              icon={feeIcon(task.fee, selectedTaskId === task.id)}
              eventHandlers={{ click: () => onMarkerClick(task.id) }}
            />
          );
        })}
      </MapContainer>

      <div className="pointer-events-none absolute bottom-2 right-2 text-[10px] text-dark-400 bg-black/30 px-1.5 py-0.5 rounded">
        OpenStreetMap contributors
      </div>
    </div>
  );
};

export default Map;

import React, { useEffect, useMemo } from 'react';
import { MapContainer, TileLayer, Marker, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Task } from '../types';
import { MAP_BACKGROUND, useMapVariant } from '../lib/mapTheme';

interface MapProps {
  tasks: Task[];
  onMarkerClick: (taskId: string) => void;
  selectedTaskId?: string | null;
}

const DEFAULT_CENTER: [number, number] = [-26.2041, 28.0473]; // Johannesburg

/** Price bubble marker styled to match the app (black card, lime accent). */
const feeIcon = (fee: number, selected: boolean) =>
  L.divIcon({
    className: 'qm-marker',
    html: `<div style="
        transform: translate(-50%, -100%);
        background:${selected ? '#00D26A' : '#101512'};
        color:${selected ? '#0B0F0C' : '#E6F4EC'};
        border:1.5px solid ${selected ? '#00D26A' : 'rgba(0,210,106,0.45)'};
        padding:3px 8px;
        border-radius:10px;
        font:700 11px Inter, system-ui, sans-serif;
        white-space:nowrap;
        box-shadow:0 2px 8px rgba(0,0,0,.55);
      ">R${fee > 999 ? '999+' : Math.round(fee)}</div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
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

const OsmMap: React.FC<MapProps> = ({ tasks, onMarkerClick, selectedTaskId }) => {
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
        {/* Raster OSM tiles. Dark mode is produced with a CSS filter on the tile pane. */}
        <TileLayer
          key={variant}
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          subdomains={['a', 'b', 'c']}
          maxZoom={19}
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

      <div className="pointer-events-none absolute bottom-2 right-2 text-[10px] text-dark-400 bg-black/30 px-1.5 py-0.5 rounded z-[500]">
        © OpenStreetMap contributors
      </div>
    </div>
  );
};

export default OsmMap;

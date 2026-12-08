import React, { useEffect, useState } from 'react';
import { MapContainer, TileLayer, Marker, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { db } from '../firebase';
import { useAuth } from '../contexts/AuthContext';
import type { Task, User } from '../types';
import { MAP_BACKGROUND, TILE_URLS, useMapVariant } from '../lib/mapTheme';

interface LiveTrackModalProps {
  task: Task;
  onClose: () => void;
}

const marshalIcon = () =>
  L.divIcon({
    className: 'qm-marshal-live',
    html: `<div style="width:18px;height:18px;border-radius:50%;background:#00D26A;border:3px solid #0D0D0D;box-shadow:0 0 0 8px rgba(0,214,106,.25)"></div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });

const youIcon = () =>
  L.divIcon({
    className: 'qm-you',
    html: `<div style="width:14px;height:14px;border-radius:50%;background:#3B82F6;border:3px solid #fff"></div>`,
    iconSize: [14, 14],
    iconAnchor: [7, 7],
  });

/** Keeps both people in view as the marshal moves. */
function FollowBoth({ points }: { points: Array<[number, number]> }) {
  const map = useMap();
  useEffect(() => {
    if (points.length === 0) return;
    if (points.length === 1) {
      map.setView(points[0], 15);
      return;
    }
    map.fitBounds(L.latLngBounds(points), { padding: [60, 60], maxZoom: 16 });
  }, [map, JSON.stringify(points)]);
  return null;
}

const LiveTrackModal: React.FC<LiveTrackModalProps> = ({ task, onClose }) => {
  const { user } = useAuth();
  const variant = useMapVariant();
  const [marshalLocation, setMarshalLocation] = useState<{ lat: number; lng: number } | null>(null);

  useEffect(() => {
    if (!task.marshalId) return;
    const unsubscribe = db.collection('users').doc(task.marshalId).onSnapshot((doc: any) => {
      const data = doc.data() as User | undefined;
      if (data?.location) {
        setMarshalLocation({ lat: data.location.lat, lng: data.location.lng });
      }
    });
    return () => unsubscribe();
  }, [task.marshalId]);

  const youPoint = user?.location ? ([user.location.lat, user.location.lng] as [number, number]) : null;
  const marshalPoint = marshalLocation ? ([marshalLocation.lat, marshalLocation.lng] as [number, number]) : null;
  const taskPoint = task.location ? ([task.location.lat, task.location.lng] as [number, number]) : null;
  const center = marshalPoint || taskPoint || youPoint || [-26.2041, 28.0473];

  const points: Array<[number, number]> = [];
  if (youPoint) points.push(youPoint);
  if (marshalPoint) points.push(marshalPoint);

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-[60] animate-fade-in" onClick={onClose}>
      <div className="bg-dark-800 rounded-2xl shadow-2xl border border-dark-600/50 w-full h-full max-w-4xl max-h-[90vh] relative flex flex-col overflow-hidden animate-scale-in" onClick={(e) => e.stopPropagation()}>
        <div className="p-4 border-b border-dark-600/50 flex justify-between items-center bg-dark-800">
          <div>
            <h2 className="text-sm font-bold text-white">Live Tracking</h2>
            <p className="text-xs text-dark-400">{task.title}</p>
          </div>
          <div className="flex items-center space-x-3">
            <div className="flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-primary/10">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-primary"></span>
              </span>
              <span className="text-xs text-primary font-medium">Live</span>
            </div>
            <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-full bg-dark-600 hover:bg-dark-500 text-dark-300 hover:text-white transition-all">
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
            </button>
          </div>
        </div>

        <div className="flex-grow w-full h-full">
          <MapContainer center={center} zoom={15} style={{ height: '100%', width: '100%', background: MAP_BACKGROUND[variant] }} attributionControl={false}>
            <TileLayer
              key={variant}
              url={TILE_URLS[variant]}
              subdomains={['a', 'b', 'c', 'd']}
              maxZoom={20}
            />
            <FollowBoth points={points} />
            {taskPoint && <Marker position={taskPoint} />}
            {youPoint && <Marker position={youPoint} icon={youIcon()} />}
            {marshalPoint && <Marker position={marshalPoint} icon={marshalIcon()} />}
          </MapContainer>
        </div>

        <div className="px-4 py-2 text-[11px] text-dark-400 border-t border-dark-600/50">
          {marshalLocation ? 'Marshal location is updating live.' : 'Waiting for the marshal to share their location…'}
          <span className="ml-2">© OpenStreetMap © CARTO</span>
        </div>
      </div>
    </div>
  );
};

export default LiveTrackModal;

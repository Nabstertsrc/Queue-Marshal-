import React, { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { db } from '../firebase';
import { useAuth } from '../contexts/AuthContext';
import type { Task, User } from '../types';
import { loadMapStyle } from '../lib/mapStyle';
import { useMapVariant } from '../lib/mapTheme';

interface LiveTrackModalProps {
  task: Task;
  onClose: () => void;
}

const dot = (color: string, ring: string) => {
  const el = document.createElement('div');
  el.style.cssText = `width:16px;height:16px;border-radius:50%;background:${color};border:3px solid ${ring};box-shadow:0 0 0 6px ${color}33;`;
  return el;
};

const LiveTrackModal: React.FC<LiveTrackModalProps> = ({ task, onClose }) => {
  const { user } = useAuth();
  const variant = useMapVariant();
  const variantRef = useRef(variant);
  variantRef.current = variant;

  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<{ [key: string]: maplibregl.Marker | null }>({});

  const [ready, setReady] = useState(false);
  const [marshalLocation, setMarshalLocation] = useState<{ lat: number; lng: number } | null>(null);

  useEffect(() => {
    if (!task.marshalId) return;
    const unsubscribe = db.collection('users').doc(task.marshalId).onSnapshot((doc: any) => {
      const data = doc.data() as User | undefined;
      if (data?.location) setMarshalLocation({ lat: data.location.lat, lng: data.location.lng });
    });
    return () => unsubscribe();
  }, [task.marshalId]);

  useEffect(() => {
    let cancelled = false;

    loadMapStyle(variantRef.current).then((style) => {
      if (cancelled || !containerRef.current) return;
      const map = new maplibregl.Map({
        container: containerRef.current,
        style,
        center: task.location ? [task.location.lng, task.location.lat] : [28.0473, -26.2041],
        zoom: 15,
        attributionControl: false,
      });
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-left');
      map.on('load', () => !cancelled && setReady(true));
      mapRef.current = map;
    });

    return () => {
      cancelled = true;
      Object.values(markersRef.current).forEach((m) => m?.remove());
      markersRef.current = {};
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    loadMapStyle(variant).then((style) => {
      map.setStyle(style);
      setReady(false);
      map.once('styledata', () => setReady(true));
    });
  }, [variant]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;

    const you = user?.location ? ([user.location.lng, user.location.lat] as [number, number]) : null;
    const marshal = marshalLocation ? ([marshalLocation.lng, marshalLocation.lat] as [number, number]) : null;
    const taskPoint = task.location ? ([task.location.lng, task.location.lat] as [number, number]) : null;

    const upsert = (key: string, position: [number, number] | null, color?: string) => {
      if (!position) {
        markersRef.current[key]?.remove();
        markersRef.current[key] = null;
        return;
      }
      if (!markersRef.current[key]) {
        markersRef.current[key] = new maplibregl.Marker({ element: dot(color || '#00D26A', '#0B0F0C'), anchor: 'center' })
          .setLngLat(position)
          .addTo(map);
      } else {
        markersRef.current[key]!.setLngLat(position);
      }
    };

    upsert('task', taskPoint, '#00D26A');
    upsert('you', you, '#3B82F6');
    upsert('marshal', marshal, '#00D26A');

    const points = [you, marshal].filter(Boolean) as [number, number][];
    if (points.length === 1) {
      map.easeTo({ center: points[0], zoom: 15 });
    } else if (points.length > 1) {
      const bounds = new maplibregl.LngLatBounds(points[0], points[0]);
      points.forEach((point) => bounds.extend(point));
      map.fitBounds(bounds, { padding: 60, maxZoom: 16 });
    }
  }, [ready, user?.location?.lat, user?.location?.lng, marshalLocation, task.location, task.location?.lat, task.location?.lng]);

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
          <div ref={containerRef} className="h-full w-full" />
        </div>

        <div className="px-4 py-2 text-[11px] text-dark-400 border-t border-dark-600/50">
          {marshalLocation ? 'Marshal location is updating live.' : 'Waiting for the marshal to share their location…'}
          <span className="ml-2">© OpenStreetMap · OpenFreeMap</span>
        </div>
      </div>
    </div>
  );
};

export default LiveTrackModal;

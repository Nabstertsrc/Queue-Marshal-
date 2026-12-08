import React, { useEffect, useRef } from 'react';
import type { Task } from '../types';

interface GoogleMapViewProps {
  apiKey: string;
  tasks: Task[];
  onMarkerClick: (taskId: string) => void;
  selectedTaskId?: string | null;
  variant: 'dark' | 'light';
  onUnavailable: () => void;
}

declare global {
  interface Window {
    google?: any;
    gm_authFailure?: () => void;
    __qmMapsPromise?: Promise<void>;
  }
}

const DARK_STYLE = [
  { elementType: 'geometry', stylers: [{ color: '#070A08' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#8FA79A' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#070A08' }] },
  { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'administrative', elementType: 'geometry', stylers: [{ color: '#243a2e' }] },
  { featureType: 'poi', elementType: 'geometry', stylers: [{ color: '#101a14' }] },
  { featureType: 'poi', elementType: 'labels.text.fill', stylers: [{ color: '#4f6b5c' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#0E1A12' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#1b2a22' }] },
  { featureType: 'road', elementType: 'labels.text.fill', stylers: [{ color: '#6f8b7d' }] },
  { featureType: 'road.arterial', elementType: 'geometry', stylers: [{ color: '#26402f' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#00D26A' }] },
  { featureType: 'road.highway', elementType: 'geometry.stroke', stylers: [{ color: '#044B2B' }] },
  { featureType: 'transit', elementType: 'geometry', stylers: [{ color: '#0f1a14' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#04120B' }] },
  { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#2f4a3c' }] },
];

const LIGHT_STYLE = [
  { elementType: 'geometry', stylers: [{ color: '#F0F2F5' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#374151' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#FFFFFF' }] },
  { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi', elementType: 'geometry', stylers: [{ color: '#E2E8F0' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#DCFCE7' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#FFFFFF' }] },
  { featureType: 'road.arterial', elementType: 'geometry', stylers: [{ color: '#E2E8F0' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#00A855' }] },
  { featureType: 'road.highway', elementType: 'geometry.stroke', stylers: [{ color: '#FFFFFF' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#BFDBFE' }] },
  { featureType: 'transit', elementType: 'geometry', stylers: [{ color: '#E5E7EB' }] },
];

const loadGoogleMaps = (apiKey: string): Promise<void> => {
  if (window.google?.maps) return Promise.resolve();
  if (window.__qmMapsPromise) return window.__qmMapsPromise;

  window.__qmMapsPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=places&v=weekly`;
    script.async = true;

    const timeout = setTimeout(() => reject(new Error('Google Maps timed out')), 9000);

    window.gm_authFailure = () => {
      clearTimeout(timeout);
      reject(new Error('Google Maps authentication failed'));
    };

    script.onload = () => {
      clearTimeout(timeout);
      if (window.google?.maps) resolve();
      else reject(new Error('Google Maps did not initialise'));
    };
    script.onerror = () => {
      clearTimeout(timeout);
      reject(new Error('Google Maps script failed to load'));
    };

    document.head.appendChild(script);
  });

  return window.__qmMapsPromise;
};

const pinSvg = (fee: number, selected: boolean) => {
  const bg = selected ? '#00D26A' : '#101512';
  const fg = selected ? '#0B0F0C' : '#E6F4EC';
  const stroke = selected ? '#00D26A' : '#00D26A66';
  const label = fee > 999 ? '999+' : Math.round(fee);
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(`
    <svg xmlns="http://www.w3.org/2000/svg" width="56" height="40">
      <rect x="2" y="2" rx="12" ry="12" width="52" height="30" fill="${bg}" stroke="${stroke}" stroke-width="1.5"/>
      <text x="28" y="23" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="13" font-weight="700" fill="${fg}">R${label}</text>
      <path d="M28 32 L24 38 L32 38 Z" fill="${bg}"/>
    </svg>`)}`;
};

const GoogleMapView: React.FC<GoogleMapViewProps> = ({ apiKey, tasks, onMarkerClick, selectedTaskId, variant, onUnavailable }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const markersRef = useRef<any[]>([]);

  useEffect(() => {
    let cancelled = false;
    let map: any = null;

    loadGoogleMaps(apiKey)
      .then(() => {
        if (cancelled || !containerRef.current) return;

        map = new window.google.maps.Map(containerRef.current, {
          center: { lat: -26.2041, lng: 28.0473 },
          zoom: 11,
          styles: variant === 'dark' ? DARK_STYLE : LIGHT_STYLE,
          disableDefaultUI: true,
          zoomControl: true,
          clickableIcons: false,
        });

        mapRef.current = map;
        drawMarkers();

        // Google renders a "For development purposes only" watermark when the
        // key's project has no billing. Detect it and fall back to OSM.
        window.setTimeout(() => {
          const text = containerRef.current?.innerText || '';
          if (/development purposes only|can.t load Google Maps correctly/i.test(text)) {
            onUnavailable();
          }
        }, 2500);
      })
      .catch(() => {
        if (!cancelled) onUnavailable();
      });

    return () => {
      cancelled = true;
      markersRef.current.forEach((m) => m.setMap(null));
      markersRef.current = [];
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiKey]);

  const drawMarkers = () => {
    const map = mapRef.current;
    if (!map || !window.google?.maps) return;

    markersRef.current.forEach((m) => m.setMap(null));
    markersRef.current = [];

    const bounds = new window.google.maps.LatLngBounds();
    let count = 0;

    tasks.forEach((task) => {
      if (!task.location || !Number.isFinite(task.location.lat) || !Number.isFinite(task.location.lng)) return;

      const marker = new window.google.maps.Marker({
        position: { lat: task.location.lat, lng: task.location.lng },
        map,
        icon: {
          url: pinSvg(task.fee, selectedTaskId === task.id),
          scaledSize: new window.google.maps.Size(56, 40),
          anchor: new window.google.maps.Point(28, 38),
        },
        zIndex: selectedTaskId === task.id ? 999 : 1,
      });

      marker.addListener('click', () => onMarkerClick(task.id));
      markersRef.current.push(marker);
      bounds.extend(marker.getPosition());
      count += 1;
    });

    if (count === 1) {
      map.setZoom(13);
      map.setCenter(bounds.getCenter());
    } else if (count > 1) {
      map.fitBounds(bounds, 60);
    }
  };

  // Redraw pins when data or selection changes.
  useEffect(() => {
    drawMarkers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, selectedTaskId]);

  // Restyle when the app theme changes.
  useEffect(() => {
    if (mapRef.current) {
      mapRef.current.setOptions({ styles: variant === 'dark' ? DARK_STYLE : LIGHT_STYLE });
    }
  }, [variant]);

  return (
    <div className="h-full w-full relative" style={{ minHeight: 240 }}>
      <div ref={containerRef} className="h-full w-full" />
      <div className="pointer-events-none absolute bottom-2 right-2 text-[10px] text-dark-400 bg-black/30 px-1.5 py-0.5 rounded z-[500]">
        © Google
      </div>
    </div>
  );
};

export default GoogleMapView;

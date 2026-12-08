import React, { useState } from 'react';
import type { Task } from '../types';
import { useMapVariant } from '../lib/mapTheme';
import GoogleMapView from './GoogleMapView';
import OsmMap from './OsmMap';

interface MapProps {
  tasks: Task[];
  onMarkerClick: (taskId: string) => void;
  selectedTaskId?: string | null;
}

const GOOGLE_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '') as string;

/**
 * Uses Google Maps (black + lime style) when a working key is configured.
 * If the key is missing, rejected (billing) or the script fails, it silently
 * falls back to the free OpenStreetMap tiles so the map is never blank.
 */
const Map: React.FC<MapProps> = ({ tasks, onMarkerClick, selectedTaskId }) => {
  const variant = useMapVariant();
  const [googleFailed, setGoogleFailed] = useState(false);

  const useGoogle = Boolean(GOOGLE_KEY) && !googleFailed;

  if (!useGoogle) {
    return <OsmMap tasks={tasks} onMarkerClick={onMarkerClick} selectedTaskId={selectedTaskId} />;
  }

  return (
    <GoogleMapView
      apiKey={GOOGLE_KEY}
      tasks={tasks}
      onMarkerClick={onMarkerClick}
      selectedTaskId={selectedTaskId}
      variant={variant}
      onUnavailable={() => setGoogleFailed(true)}
    />
  );
};

export default Map;

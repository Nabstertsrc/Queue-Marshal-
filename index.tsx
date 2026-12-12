
import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';

// Maps use OpenStreetMap tiles via Leaflet, so no Google Maps SDK or API key is needed.


const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Register the service worker so the site can be installed as an app (PWA).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then((registration) => {
      // Pick up a new deploy on the next visit instead of waiting up to 24h.
      registration.update().catch(() => {});
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') registration.update().catch(() => {});
      });
    }).catch((error) => {
      console.warn('Service worker registration failed:', error);
    });
  });
}

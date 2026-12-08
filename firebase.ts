// Firebase SDK is bundled from npm (no CDN scripts), so the app works even when
// a network or extension blocks gstatic.com. Version 8 keeps the same API the
// rest of the codebase already uses.
import firebase from 'firebase/app';
import 'firebase/auth';
import 'firebase/firestore';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyDNadriwLBKFkXLBrORyFfog5g5SE0VC1w',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'queue-93413.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'queue-93413',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'queue-93413.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '1077480569715',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:1077480569715:web:fb000a0bc2fcb7009b2306',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-JM53CQQ17M',
};

if (!firebase.apps.length) {
  firebase.initializeApp(firebaseConfig);
}

// A few older files reference the global `firebase`, so keep the bridge.
declare global {
  interface Window {
    firebase: any;
  }
}
if (typeof window !== 'undefined') {
  window.firebase = firebase;
}

export const auth = firebase.auth();
export const db = firebase.firestore();

// Keep sessions across reloads (default, stated explicitly for clarity).
auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(() => {
  /* private mode may refuse persistence; the session still works in memory */
});

export default firebase;

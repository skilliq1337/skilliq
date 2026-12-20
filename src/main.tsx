import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Register app-shell Service Worker for offline web & packaged desktop usage
if (
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  (import.meta.env.PROD || window.location.hostname === '127.0.0.1')
) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
      // Service worker registration is progressive enhancement; ignore unsupported contexts
    });
  });
}

createRoot(document.getElementById('root')!).render(<App />);

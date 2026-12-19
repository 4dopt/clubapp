import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { reportClientErrorToAdmin } from './emailService';
import './index.css';

if (typeof window !== 'undefined' && import.meta.env.PROD) {
  window.addEventListener('error', (event) => {
    reportClientErrorToAdmin({
      message: event.message || 'Unhandled window error',
      stack: event.error?.stack || `${event.filename || ''}:${event.lineno || 0}:${event.colno || 0}`,
      fingerprint: `win:${(event.message || '').slice(0, 80)}`,
    });
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const msg = reason instanceof Error ? reason.message : String(reason || 'Unhandled promise rejection');
    reportClientErrorToAdmin({
      message: msg,
      stack: reason instanceof Error ? reason.stack : undefined,
      fingerprint: `rej:${msg.slice(0, 80)}`,
    });
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);

// Register PWA Service Worker & auto-reload once when a new deployment takes control
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  let refreshing = false;
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || refreshing) return;
    refreshing = true;
    window.location.reload();
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => {
        reg.update().catch(() => {});
      })
      .catch((err) => {
        console.log('SW registration failed: ', err);
      });
  });
}

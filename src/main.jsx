import React from 'react';
import ReactDOM from 'react-dom/client';
import { MotionConfig } from 'motion/react';
// Schriften lokal gebündelt (kein CDN): Questrial liegt in src/assets/fonts,
// Geist Mono kommt über @fontsource.
import '@fontsource/geist-mono/400.css';
import '@fontsource/geist-mono/500.css';
import './styles/base.css';
import App, { ErrorBoundary } from './app/App.jsx';
import { ToastProvider } from './app/toast.jsx';
import { ArchiveProvider } from './app/archive.jsx';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      {/* Bewegung reduziert, wenn das System es wünscht: Motion lässt dann
          Verschieben und Skalieren weg, Überblendungen bleiben. */}
      <MotionConfig reducedMotion="user">
        <ToastProvider>
          <ArchiveProvider>
            <App />
          </ArchiveProvider>
        </ToastProvider>
      </MotionConfig>
    </ErrorBoundary>
  </React.StrictMode>,
);

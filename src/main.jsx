import React from 'react';
import ReactDOM from 'react-dom/client';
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
      <ToastProvider>
        <ArchiveProvider>
          <App />
        </ArchiveProvider>
      </ToastProvider>
    </ErrorBoundary>
  </React.StrictMode>,
);

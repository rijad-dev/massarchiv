// App-Rahmen: Routing per Hash, Hülle, Overlays. Screenshots lassen sich
// überall einfügen (Strg+V) oder hineinziehen, „n“ öffnet „Neues Teil“.

import React, { Component, useCallback, useEffect, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { useArchive } from './archive.jsx';
import { useSmoothScroll, scrollToTop } from './scroll.js';
import { Header, BottomBar, ProgressLine } from '../features/shell/Shell.jsx';
import MenuOverlay from '../features/shell/MenuOverlay.jsx';
import WardrobeView from '../features/wardrobe/WardrobeView.jsx';
import HistoryView from '../features/history/HistoryView.jsx';
import AddModal from '../features/add/AddModal.jsx';
import ProfileView from '../features/pages/ProfileView.jsx';
import TrashView from '../features/pages/TrashView.jsx';
import SettingsView from '../features/pages/SettingsView.jsx';
import ChatPanel from '../features/pages/ChatPanel.jsx';

const ROUTES = ['garderobe', 'verlauf', 'steckbrief', 'papierkorb', 'einstellungen'];
const readRoute = () => {
  const r = window.location.hash.replace(/^#\/?/, '');
  return ROUTES.includes(r) ? r : 'garderobe';
};

function useHashRoute() {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    const on = () => setRoute(readRoute());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const navigate = useCallback((r) => {
    if (r !== readRoute()) window.location.hash = `/${r}`;
    scrollToTop();
  }, []);
  return [route, navigate];
}

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="mx-auto grid min-h-[100dvh] max-w-[900px] content-center gap-4 px-6">
        <span className="t-label text-ink-3">[!] Fehler</span>
        <h1 className="t-h1">Da ist etwas schiefgelaufen.</h1>
        <p className="text-ink-2">{String(this.state.error?.message ?? this.state.error)}</p>
        <button type="button" className="btn btn-dark self-start" onClick={() => window.location.reload()}>Neu laden</button>
      </main>
    );
  }
}

const typing = () => ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
const dialogOpen = () => Boolean(document.querySelector('[role="dialog"]'));
const imageFiles = (list) => [...(list ?? [])].filter((f) => /^image\/(jpeg|png|webp)$/.test(f.type));

function Loading() {
  return (
    <main className="mx-auto max-w-[1680px] px-4 pt-[calc(var(--header-h)+24px)]" aria-busy="true">
      <div className="skeleton mb-6 h-4 w-48" />
      <div className="skeleton mb-10 h-[12vw] w-3/4" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <div key={i} className="skeleton aspect-[4/5]" />)}</div>
    </main>
  );
}

function ServerDown({ error, onRetry }) {
  return (
    <main className="mx-auto grid min-h-[100dvh] max-w-[900px] content-center gap-4 px-6">
      <span className="t-label text-ink-3">[!] Keine Verbindung</span>
      <h1 className="t-h1">Der lokale Server antwortet nicht.</h1>
      <p className="max-w-[56ch] text-ink-2">Maßarchiv speichert alles auf deinem Rechner und braucht dafür den Server. Starte die App über den Launcher oder mit „npm start“. Meldung: {error?.message}</p>
      <button type="button" className="btn btn-dark self-start" onClick={onRetry}>Erneut versuchen</button>
    </main>
  );
}

export default function App() {
  useSmoothScroll();
  const { status, error, reload, wardrobe, history, trash, highlight } = useArchive();
  const [route, navigate] = useHashRoute();
  const [menuOpen, setMenuOpen] = useState(false);
  const [addFiles, setAddFiles] = useState(null);
  const [chatOpen, setChatOpen] = useState(false);

  const openAdd = useCallback((files = []) => setAddFiles(files), []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key.toLowerCase() === 'n' && !e.ctrlKey && !e.metaKey && !e.altKey && !typing() && !dialogOpen()) {
        e.preventDefault();
        openAdd([]);
      }
    };
    const onPaste = (e) => {
      if (typing() || dialogOpen()) return;
      const files = imageFiles(e.clipboardData?.files);
      if (files.length) { e.preventDefault(); openAdd(files); }
    };
    const onDragOver = (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); };
    const onDrop = (e) => {
      if (dialogOpen()) return;
      const files = imageFiles(e.dataTransfer?.files);
      if (files.length) { e.preventDefault(); openAdd(files); }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('paste', onPaste);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('drop', onDrop);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('paste', onPaste);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('drop', onDrop);
    };
  }, [openAdd]);

  if (status === 'error') return <ServerDown error={error} onRetry={reload} />;

  const counts = { wardrobe: wardrobe.length, history: history.length };
  const menuItems = [
    { route: 'garderobe', label: 'Garderobe', count: wardrobe.length },
    { route: 'verlauf', label: 'Verlauf', count: history.length },
    { route: 'steckbrief', label: 'Steckbrief' },
    { route: 'papierkorb', label: 'Papierkorb', count: trash.length },
    { route: 'einstellungen', label: 'Einstellungen' },
  ];
  const onAdded = (id) => { navigate('garderobe'); highlight(id); };

  return (
    <>
      <Header route={route} onNavigate={navigate} counts={counts} onMenu={() => setMenuOpen(true)} onAdd={() => openAdd([])} />
      {status === 'loading' ? <Loading /> : (
        <>
          {route === 'garderobe' && <WardrobeView onAdd={() => openAdd([])} />}
          {route === 'verlauf' && <HistoryView onAdd={() => openAdd([])} onAdded={onAdded} />}
          {route === 'steckbrief' && <ProfileView />}
          {route === 'papierkorb' && <TrashView />}
          {route === 'einstellungen' && <SettingsView />}
        </>
      )}
      <BottomBar onMenu={() => setMenuOpen(true)} onAdd={() => openAdd([])} onChat={() => setChatOpen(true)} />
      <ProgressLine />
      <AnimatePresence>
        {menuOpen && <MenuOverlay key="menu" items={menuItems} onNavigate={navigate} onClose={() => setMenuOpen(false)} />}
        {addFiles && (
          <AddModal
            key="add"
            initialFiles={addFiles}
            onClose={() => setAddFiles(null)}
            onOpenSettings={() => { setAddFiles(null); navigate('einstellungen'); }}
            onAdded={onAdded}
          />
        )}
        {chatOpen && <ChatPanel key="chat" onClose={() => setChatOpen(false)} />}
      </AnimatePresence>
    </>
  );
}

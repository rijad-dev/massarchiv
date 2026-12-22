// App-Rahmen: Routing per Hash, Hülle, Overlays. Screenshots lassen sich
// überall einfügen (Strg+V) oder hineinziehen, „n“ öffnet „Neues Teil“.

import React, { Component, useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { useArchive } from './archive.jsx';
import { wishStatus } from '../../shared/wishlist.js';
import { inHaul } from '../../shared/haul.js';
import { useSmoothScroll, scrollToTop } from './scroll.js';
import { openExternal } from '../lib/external.js';
import { Header, BottomBar, ProgressLine } from '../features/shell/Shell.jsx';
import WardrobeView from '../features/wardrobe/WardrobeView.jsx';
import WishlistView from '../features/wishlist/WishlistView.jsx';
import SellerView from '../features/sellers/SellerView.jsx';
import HaulView from '../features/haul/HaulView.jsx';
import BrowserCanvas from '../features/sellers/BrowserCanvas.jsx';
import { CanvasStar } from '../features/sellers/BrowserBar.jsx';
import AddModal from '../features/add/AddModal.jsx';
import ProfileView from '../features/pages/ProfileView.jsx';
import TrashView from '../features/pages/TrashView.jsx';
import SettingsView from '../features/pages/SettingsView.jsx';
import CalcView from '../features/calc/CalcView.jsx';
import FloatingCalc from '../features/calc/FloatingCalc.jsx';
import { useFloatingCalc } from '../features/calc/floating.js';
import ChatPanel from '../features/pages/ChatPanel.jsx';

// Eigene Zusatzseiten aus private/<name>/page.jsx (gitignored, fehlt sonst):
// default = { route, label, View, ownsImages? }.
const EXTRAS = Object.values(import.meta.glob('../../private/*/page.jsx', { eager: true })).map((m) => m.default);
const ROUTES = ['garderobe', 'wunschliste', 'seller', 'haul', 'rechner', ...EXTRAS.map((x) => x.route), 'steckbrief', 'papierkorb', 'einstellungen'];
// Alte Lesezeichen auf den Verlauf führen zur Wunschliste.
const ALIASES = { verlauf: 'wunschliste' };
const readRoute = () => {
  const raw = window.location.hash.replace(/^#\/?/, '');
  if (ALIASES[raw]) window.history.replaceState(null, '', `#/${ALIASES[raw]}`);
  const r = ALIASES[raw] ?? raw;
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
        <span className="t-label text-ink-3">Fehler</span>
        <h1 className="t-h1">Da ist etwas schiefgelaufen.</h1>
        <p className="text-ink-2">{String(this.state.error?.message ?? this.state.error)}</p>
        <button type="button" className="btn btn-dark self-start" onClick={() => window.location.reload()}>Neu laden</button>
      </main>
    );
  }
}

const typing = () => ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
// Der schwebende Rechner (data-floating) ist kein Dialog, der die App sperrt.
const dialogOpen = () => Boolean(document.querySelector('[role="dialog"]:not([data-floating])'));
const imageFiles = (list) => [...(list ?? [])].filter((f) => /^image\/(jpeg|png|webp)$/.test(f.type));

function Loading() {
  return (
    <main className="mx-auto max-w-[1680px] px-4 pt-[var(--page-top)]" aria-busy="true">
      <div className="skeleton mb-6 h-4 w-48" />
      <div className="skeleton mb-10 h-[12vw] w-3/4" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <div key={i} className="skeleton aspect-[4/5]" />)}</div>
    </main>
  );
}

function ServerDown({ error, onRetry }) {
  return (
    <main className="mx-auto grid min-h-[100dvh] max-w-[900px] content-center gap-4 px-6">
      <span className="t-label text-ink-3">Keine Verbindung</span>
      <h1 className="t-h1">Der lokale Server antwortet nicht.</h1>
      <p className="max-w-[56ch] text-ink-2">Maßarchiv speichert alles auf deinem Rechner und braucht dafür den Server. Starte die App über den Launcher oder mit „npm start“. Meldung: {error?.message}</p>
      <button type="button" className="btn btn-dark self-start" onClick={onRetry}>Erneut versuchen</button>
    </main>
  );
}

export default function App() {
  useSmoothScroll();
  const { status, error, reload, wardrobe, history, trash, sellers, drops, highlight, saveSeller, starAlbum, unstarWish } = useArchive();
  const [route, navigate] = useHashRoute();
  // Manche Zusatzseite nimmt eingefügte und abgelegte Bilder selbst entgegen.
  const extra = EXTRAS.find((x) => x.route === route) ?? null;
  const ownsImages = useRef(false);
  useEffect(() => { ownsImages.current = Boolean(extra?.ownsImages); }, [extra]);
  const [addFiles, setAddFiles] = useState(null);
  const [chatOpen, setChatOpen] = useState(false);
  // Offene Leinwand: { url, rect, key }. rect ist die Zeile, aus der sie wächst.
  const [canvas, setCanvas] = useState(null);
  const floating = useFloatingCalc();

  const openAdd = useCallback((files = []) => setAddFiles(files), []);
  const openCanvas = useCallback((url, rect = null) => {
    const r = rect ? { top: rect.top, left: rect.left, width: rect.width, height: rect.height } : null;
    setCanvas({ url, rect: r, key: Date.now() });
  }, []);
  const openSeller = useCallback((seller, rect) => {
    if (seller.kind === 'yupoo') openCanvas(seller.url, rect);
    else openExternal(seller.url);
  }, [openCanvas]);
  const closeCanvas = useCallback(() => setCanvas(null), []);
  const [starBusy, setStarBusy] = useState(false);
  // Stern oben rechts in der Leinwand: nur auf Albumseiten aktiv.
  const renderStar = (meta) => {
    const entry = meta?.albumId ? history.find((h) => h.source?.seller === meta.seller && h.source?.albumId === meta.albumId) : null;
    const toggle = async () => {
      setStarBusy(true);
      try {
        if (entry) await unstarWish(entry);
        else await starAlbum(meta.url);
      } catch { /* Meldung kommt aus der Aktion */ }
      setStarBusy(false);
    };
    return <CanvasStar enabled={meta?.kind === 'album'} on={Boolean(entry)} busy={starBusy} onToggle={toggle} />;
  };
  // Beim ersten Öffnen den echten Shop-Namen übernehmen, solange der Name
  // noch der aus der Adresse ist.
  const rememberName = useCallback((meta) => {
    if (!meta?.seller || !meta.sellerName) return;
    const s = sellers.find((x) => x.kind === 'yupoo' && x.host === `${meta.seller}.x.yupoo.com`);
    if (s && s.name === meta.seller && meta.sellerName !== s.name) saveSeller({ ...s, name: String(meta.sellerName).slice(0, 120) }).catch(() => {});
  }, [sellers, saveSeller]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key.toLowerCase() === 'n' && !e.ctrlKey && !e.metaKey && !e.altKey && !typing() && !dialogOpen()) {
        e.preventDefault();
        openAdd([]);
      }
    };
    const onPaste = (e) => {
      if (typing() || dialogOpen() || ownsImages.current) return;
      const files = imageFiles(e.clipboardData?.files);
      if (files.length) { e.preventDefault(); openAdd(files); }
    };
    const onDragOver = (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); };
    const onDrop = (e) => {
      if (dialogOpen() || ownsImages.current) return;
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

  const wishCount = history.filter((h) => wishStatus(h) === 'wunsch').length;
  const haulCount = history.filter((h) => inHaul(h) && wishStatus(h) === 'wunsch').length;
  const counts = { wardrobe: wardrobe.length, wishlist: wishCount, sellers: sellers.length, haul: haulCount, newDrops: drops.filter((d) => !d.seenAt).length };
  // Nebenseiten im kleinen Menü; die Hauptbereiche stehen in der Leiste.
  const menuItems = [
    { route: 'rechner', label: 'Rechner', action: { label: floating.open ? 'Rechner-Fenster schließen' : 'Rechner als Fenster öffnen', pressed: floating.open, onClick: floating.toggle } },
    ...EXTRAS.map((x) => ({ route: x.route, label: x.label })),
    { route: 'steckbrief', label: 'Steckbrief' },
    { route: 'papierkorb', label: 'Papierkorb', count: trash.length },
    { route: 'einstellungen', label: 'Einstellungen' },
  ];
  const onAdded = (id) => { navigate('garderobe'); highlight(id); };

  return (
    <>
      <Header route={route} onNavigate={navigate} counts={counts} menuItems={menuItems} onAdd={() => openAdd([])} />
      {status === 'loading' ? <Loading /> : (
        <>
          {route === 'garderobe' && <WardrobeView onAdd={() => openAdd([])} />}
          {route === 'wunschliste' && <WishlistView onAdd={() => openAdd([])} onAdded={onAdded} onNavigate={navigate} onOpenAlbum={openCanvas} />}
          {route === 'seller' && <SellerView onOpen={openSeller} onOpenAlbum={openCanvas} />}
          {route === 'haul' && <HaulView onNavigate={navigate} onAdded={onAdded} onOpenAlbum={openCanvas} />}
          {route === 'rechner' && <CalcView />}
          {extra && <extra.View />}
          {route === 'steckbrief' && <ProfileView />}
          {route === 'papierkorb' && <TrashView />}
          {route === 'einstellungen' && <SettingsView />}
        </>
      )}
      <BottomBar route={route} menuItems={menuItems} onNavigate={navigate} onAdd={() => openAdd([])} onChat={() => setChatOpen(true)} />
      <ProgressLine />
      <AnimatePresence>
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
        {canvas && <BrowserCanvas key={canvas.key} target={canvas} onClose={closeCanvas} onPage={rememberName} renderStar={renderStar} />}
      </AnimatePresence>
      <FloatingCalc onOpenPage={() => navigate('rechner')} />
    </>
  );
}

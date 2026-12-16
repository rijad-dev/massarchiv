// Maßarchiv auf doppel.fit: liest die Anzahl der QC-Bilder ab („994 QC-Bilder“,
// „1,024 QC photos“). Nur in zwei Fällen, beim normalen Surfen auf doppel.fit
// tut das Skript nichts:
//   1. in einem Frame, den Maßarchiv eingebettet hat (Name
//      „massarchiv-doppel:<Bezug>“): Die Zahl geht per postMessage an Maßarchiv.
//   2. in einem Tab, den Maßarchiv im Browser geöffnet hat. Sein Link lautet
//      /item/<taobao|weidian|1688>/<Nummer>; doppel.fit leitet von dort weiter.
//      Das Skript läuft vor der Weiterleitung, merkt sich den Artikel für
//      einige Minuten im Speicher des Tabs und schickt die Zahl einmal über den
//      Hintergrund der Erweiterung an den lokalen Maßarchiv-Server.
// Gezählt wird nur die erste Produktseite; klickt man weiter, geht keine Zahl
// mehr hinaus. Sonst verlässt nichts die Seite.

(() => {
  const PREFIX = 'massarchiv-doppel:';
  const ORIGIN_KEY = 'massarchiv-doppel-artikel';
  const ORIGIN = /^\/item\/(taobao|weidian|1688)\/(\d{5,20})\/?$/;
  const FRESH_MS = 10 * 60_000;
  const COUNT = /^\s*(\d{1,3}(?:[.,\u00a0\u202f ]\d{3})+|\d+)\s*QC\b/i;
  const MAX = 1000000;

  function readQcCount(text) {
    const m = COUNT.exec(String(text ?? ''));
    if (!m) return null;
    const n = Number(m[1].replace(/[.,\u00a0\u202f ]/g, ''));
    return Number.isInteger(n) && n >= 0 && n <= MAX ? n : null;
  }

  // „/item/taobao/700012345678“ → { platform, id }
  function readOrigin(pathname) {
    const m = ORIGIN.exec(String(pathname ?? ''));
    return m ? { platform: m[1], id: m[2] } : null;
  }

  globalThis.massarchivDoppel = { readQcCount, readOrigin };

  // Wohin die Zahl geht; ohne Ziel bleibt das Skript still.
  function deliveryFor() {
    const name = String(globalThis.window?.name ?? '');
    if (name.startsWith(PREFIX)) {
      const ref = name.slice(PREFIX.length);
      return (n) => window.parent.postMessage({ source: 'massarchiv-doppel', ref, count: n }, '*');
    }
    if (window.top !== window) return null;
    let origin = null;
    try {
      const now = Date.now();
      const here = readOrigin(location.pathname);
      if (here) sessionStorage.setItem(ORIGIN_KEY, JSON.stringify({ ...here, at: now }));
      const saved = JSON.parse(sessionStorage.getItem(ORIGIN_KEY) ?? 'null');
      if (saved && now - saved.at < FRESH_MS && readOrigin(`/item/${saved.platform}/${saved.id}`)) origin = saved;
    } catch {
      return null;
    }
    if (!origin) return null;
    return (n) => {
      try {
        sessionStorage.removeItem(ORIGIN_KEY);
        chrome.runtime.sendMessage({ type: 'massarchiv-doppel-count', platform: origin.platform, id: origin.id, count: n });
      } catch { /* Erweiterung neu geladen: dann eben nicht */ }
    };
  }

  const deliver = deliveryFor();
  if (!deliver) return;

  // Erstes Blatt-Element, dessen Text mit „<Zahl> QC“ beginnt.
  function scan() {
    for (const el of document.body?.querySelectorAll('*') ?? []) {
      if (el.childElementCount) continue;
      const n = readQcCount(el.textContent);
      if (n !== null) return n;
    }
    return null;
  }

  let itemPath = null;
  let sent = null;
  let timer = null;

  function check() {
    const path = location.pathname;
    if (!path.startsWith('/item/')) return;
    if (itemPath !== null && path !== itemPath) return;
    const n = scan();
    if (n === null) return;
    itemPath = path;
    if (n === sent) return;
    sent = n;
    deliver(n);
  }

  // Das Skript läuft schon vor dem Aufbau der Seite: deshalb das Dokument
  // selbst beobachten, nicht ein Element.
  new MutationObserver(() => {
    if (itemPath !== null && sent !== null && location.pathname === itemPath) return;
    clearTimeout(timer);
    timer = setTimeout(check, 300);
  }).observe(document, { childList: true, subtree: true, characterData: true });
  check();
})();

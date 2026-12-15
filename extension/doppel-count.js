// Maßarchiv auf doppel.fit: liest die Anzahl der QC-Bilder ab („994 QC-Bilder“,
// „1,024 QC photos“), aber nur in einem Frame, den Maßarchiv eingebettet hat
// (Name „massarchiv-doppel:<Bezug>“). Beim normalen Surfen auf doppel.fit tut
// das Skript nichts. Gezählt wird nur die erste Produktseite im Frame; klickt
// man darin zu einem anderen Produkt, geht keine Zahl mehr hinaus. Die Zahl
// geht per postMessage an Maßarchiv, sonst verlässt nichts die Seite.

(() => {
  const PREFIX = 'massarchiv-doppel:';
  const COUNT = /^\s*(\d{1,3}(?:[.,\u00a0\u202f ]\d{3})+|\d+)\s*QC\b/i;
  const MAX = 1000000;

  function readQcCount(text) {
    const m = COUNT.exec(String(text ?? ''));
    if (!m) return null;
    const n = Number(m[1].replace(/[.,\u00a0\u202f ]/g, ''));
    return Number.isInteger(n) && n >= 0 && n <= MAX ? n : null;
  }

  globalThis.massarchivDoppel = { readQcCount };

  const name = String(globalThis.window?.name ?? '');
  if (!name.startsWith(PREFIX)) return;
  const ref = name.slice(PREFIX.length);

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
    window.parent.postMessage({ source: 'massarchiv-doppel', ref, count: n }, '*');
  }

  new MutationObserver(() => {
    if (itemPath !== null && sent !== null && location.pathname === itemPath) return;
    clearTimeout(timer);
    timer = setTimeout(check, 300);
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  check();
})();

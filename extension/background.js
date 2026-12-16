// Hintergrund der Maßarchiv-Erweiterung. Er tut genau eine Sache: Die
// Bildanzahl, die doppel-count.js in einem doppel.fit-Tab abgelesen hat, geht
// an den lokalen Maßarchiv-Server (Port wie im Popup eingestellt). Er nimmt
// dafür nur Nachrichten aus doppel.fit-Seiten an und schickt nur Plattform,
// Artikelnummer und Anzahl.

const KINDS = ['taobao', 'weidian', '1688'];

function validReport(msg) {
  return msg?.type === 'massarchiv-doppel-count'
    && KINDS.includes(msg.platform)
    && typeof msg.id === 'string' && /^\d{5,20}$/.test(msg.id)
    && Number.isInteger(msg.count) && msg.count >= 0 && msg.count <= 1000000;
}

async function report({ platform, id, count }) {
  const stored = await chrome.storage.local.get({ port: 4215 });
  const port = Number.isInteger(stored.port) && stored.port > 0 && stored.port < 65536 ? stored.port : 4215;
  await fetch(`http://localhost:${port}/api/ext/doppel`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ platform, id, count }),
  });
}

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (sender?.id !== chrome.runtime.id || !String(sender?.url ?? '').startsWith('https://doppel.fit/')) return;
  if (!validReport(msg)) return;
  report(msg).catch(() => { /* Maßarchiv läuft nicht: dann eben nicht */ });
});

globalThis.massarchivBackground = { validReport, report };

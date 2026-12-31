// Platzhalter auf dem Port der App, solange der Server für eine Aktualisierung
// beendet ist: beantwortet den Fortschritt und zeigt sonst eine kleine Seite,
// die von selbst weitergeht. Nur Loopback, nur lesend.

import http from 'node:http';

const PAGE = `<!doctype html><html lang="de"><meta charset="utf-8"><meta http-equiv="refresh" content="3">
<title>Maßarchiv</title><body style="font:17px system-ui,sans-serif;display:grid;place-items:center;height:100vh;margin:0">
<p>Maßarchiv wird aktualisiert und startet gleich neu …</p></body></html>`;

export function createProgressServer({ port, getJob }) {
  let server = null;
  let current = port;

  function handle(req, res) {
    const send = (status, type, body) => {
      res.writeHead(status, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store', Connection: 'close' });
      res.end(body);
    };
    const hosts = ['localhost', '127.0.0.1', '[::1]'].map((h) => `${h}:${current}`);
    if (!hosts.includes(String(req.headers.host ?? '').toLowerCase())) return send(403, 'application/json', '{"error":"Zugriff nur über localhost erlaubt."}');
    if (req.method === 'GET' && req.url === '/api/update/job') return send(200, 'application/json', JSON.stringify(getJob()));
    if (req.url.startsWith('/api/')) return send(503, 'application/json', '{"error":"Maßarchiv wird gerade aktualisiert."}');
    return send(503, 'text/html', PAGE);
  }

  async function open() {
    if (server) return current;
    const s = http.createServer(handle);
    await new Promise((resolve, reject) => {
      s.once('error', reject);
      s.listen(port, '127.0.0.1', resolve);
    });
    current = s.address().port;
    server = s;
    return current;
  }

  async function close() {
    if (!server) return;
    const s = server;
    server = null;
    await new Promise((resolve) => {
      s.close(resolve);
      s.closeAllConnections();
    });
  }

  return { open, close };
}

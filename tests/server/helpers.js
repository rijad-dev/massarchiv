// Testserver gegen eine temporäre Datenbank, dazu eine kleine Anfrage-Hilfe,
// die Host und Herkunft frei setzen kann (für die Schutzschicht).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { loadConfig } from '../../server/config.js';
import { openStore } from '../../server/db.js';
import { createApp } from '../../server/app.js';

export function rawRequest(port, { method = 'GET', url, host, origin, body }) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : JSON.stringify(body);
    const req = http.request({
      host: '127.0.0.1',
      port,
      path: url,
      method,
      headers: {
        host: host ?? `localhost:${port}`,
        ...(origin ? { origin } : {}),
        ...(data ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } : {}),
      },
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buffer = Buffer.concat(chunks);
        const text = buffer.toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* kein JSON */ }
        resolve({ status: res.statusCode, headers: res.headers, json, text, buffer });
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

// extraRouters bekommt { store, config } und liefert weitere Router.
export async function startTestApp({ extraRouters = () => [] } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'massarchiv-test-'));
  const config = loadConfig({ MASSARCHIV_DATA_DIR: tmp, MASSARCHIV_PORT: '0' });
  const store = await openStore(config.dbPath);
  let port = 0;
  const app = createApp({ config, store, getPort: () => port, extraRouters: extraRouters({ store, config }) });
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  port = server.address().port;
  return {
    config,
    store,
    app,
    port,
    request: (opts) => rawRequest(port, opts),
    async close() {
      await new Promise((resolve) => server.close(resolve));
      await store.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    },
  };
}

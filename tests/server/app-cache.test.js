import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../../server/config.js';
import { openStore } from '../../server/db.js';
import { createApp } from '../../server/app.js';
import { rawRequest } from './helpers.js';

let tmp;
let store;
let server;
let port;

beforeEach(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'massarchiv-cache-'));
  const dist = path.join(tmp, 'dist');
  fs.mkdirSync(path.join(dist, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(dist, 'index.html'), '<!DOCTYPE html><title>Test</title><script src="./assets/index-Abc123.js"></script>');
  fs.writeFileSync(path.join(dist, 'assets', 'index-Abc123.js'), 'console.log(1)');
  const config = loadConfig({ MASSARCHIV_DATA_DIR: tmp, MASSARCHIV_PORT: '0', MASSARCHIV_DIST_DIR: dist });
  store = await openStore(config.dbPath);
  const app = createApp({ config, store, getPort: () => port });
  server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  port = server.address().port;
});

afterEach(async () => {
  await new Promise((resolve) => server.close(resolve));
  await store.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('Zwischenspeicher im Browser', () => {
  it('lässt die Startseite immer frisch prüfen, damit nach einem Update das neue Bundle lädt', async () => {
    for (const url of ['/', '/index.html', '/irgendeine/route']) {
      const r = await rawRequest(port, { url });
      expect(r.status, url).toBe(200);
      expect(r.headers['cache-control'], url).toBe('no-cache');
    }
  });

  it('erlaubt Dateien mit Hash im Namen, lange im Speicher zu bleiben', async () => {
    const r = await rawRequest(port, { url: '/assets/index-Abc123.js' });
    expect(r.headers['cache-control']).toBe('public, max-age=31536000, immutable');
  });
});

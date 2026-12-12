import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import sqlite3 from 'sqlite3';
import { loadConfig } from '../../server/config.js';
import { openStore } from '../../server/db.js';
import { createApp } from '../../server/app.js';
import { migrateIfNeeded } from '../../server/migrate.js';
import { migrateGarment } from '../../shared/migrate.js';
import { llmRouter } from '../../server/routes/llm.js';

// Kein echter KI-Aufruf in Tests: Jede Anfrage bekommt eine feste Antwort.
const fakeFetch = async () => ({ ok: true, status: 200, json: async () => ({ content: [{ type: 'text', text: 'OK' }] }), text: async () => 'OK' });

const v1 = (id, over = {}) => ({
  id,
  brand: 'Marke',
  name: 'Jeans',
  category: 'Hose / Jeans',
  ownedSize: 'M',
  fit: 'Perfekte Passform',
  fitNote: '',
  links: [],
  images: [],
  createdAt: '2026-07-01T10:00:00.000Z',
  chart: { measurements: ['Waist'], sizes: ['S', 'M', 'L'], values: [['82'], ['86'], ['90']], measureKinds: [null] },
  ...over,
});

let tmp;
let store;
let server;
let port;
let config;

function request({ method = 'GET', url, host, origin, body }) {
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
      let text = '';
      res.on('data', (c) => { text += c; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(text); } catch { /* kein JSON */ }
        resolve({ status: res.statusCode, json });
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

beforeEach(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'massarchiv-test-'));
  config = loadConfig({ MASSARCHIV_DATA_DIR: tmp, MASSARCHIV_PORT: '0' });
  store = await openStore(config.dbPath);
  const app = createApp({ config, store, getPort: () => port, extraRouters: [llmRouter({ store, fetchImpl: fakeFetch })] });
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  port = server.address().port;
});

afterEach(async () => {
  await new Promise((resolve) => server.close(resolve));
  await store.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('API-Grundlagen', () => {
  it('antwortet auf den Healthcheck', async () => {
    expect((await request({ url: '/api/health' })).status).toBe(200);
  });

  it('blockt fremde Hosts und fremde Herkunft', async () => {
    expect((await request({ url: '/api/wardrobe', host: `evil.example:${port}` })).status).toBe(403);
    const g = migrateGarment(v1('a1'));
    expect((await request({ method: 'POST', url: '/api/wardrobe', origin: 'http://evil.example', body: g })).status).toBe(403);
  });

  it('lehnt ungültige Teile mit Gründen ab', async () => {
    const r = await request({ method: 'POST', url: '/api/wardrobe', body: { id: '', category: 'Raumschiff' } });
    expect(r.status).toBe(400);
    expect(r.json.errors.length).toBeGreaterThan(0);
  });

  it('speichert gültige Teile und setzt updatedAt', async () => {
    const g = migrateGarment(v1('a1'));
    expect((await request({ method: 'POST', url: '/api/wardrobe', body: { ...g, updatedAt: undefined } })).status).toBe(200);
    const list = (await request({ url: '/api/wardrobe' })).json;
    expect(list).toHaveLength(1);
    expect(list[0].updatedAt).toMatch(/^\d{4}-/);
  });

  it('übersteht eine defekte Zeile', async () => {
    await store.saveGarment(migrateGarment(v1('ok1')));
    await new Promise((resolve, reject) => {
      const raw = new sqlite3.Database(config.dbPath);
      raw.run('INSERT INTO wardrobe (id, data) VALUES (?, ?)', 'kaputt', '{nicht json', (e) => (e ? reject(e) : raw.close(resolve)));
    });
    const r = await request({ url: '/api/wardrobe' });
    expect(r.status).toBe(200);
    expect(r.json.map((g) => g.id)).toEqual(['ok1']);
  });

  it('überschreibt beim Wiederherstellen kein bestehendes Teil', async () => {
    const g = migrateGarment(v1('t1'));
    await request({ method: 'POST', url: '/api/wardrobe', body: g });
    await request({ method: 'POST', url: '/api/wardrobe/t1/trash' });
    await request({ method: 'POST', url: '/api/wardrobe', body: { ...g, name: 'Neu' } });
    expect((await request({ method: 'POST', url: '/api/trash/t1/restore' })).status).toBe(409);
  });

  it('verrät den API-Key nicht', async () => {
    await request({ method: 'POST', url: '/api/app-settings', body: { llm: { provider: 'anthropic', apiKey: 'test-key-123' } } });
    const s = (await request({ url: '/api/app-settings' })).json;
    expect(s.llm.apiKeySet).toBe(true);
    expect(JSON.stringify(s)).not.toContain('test-key-123');
  });

  it('weist einen Browser-Pfad auf ein beliebiges Programm ab', async () => {
    const r = await request({ method: 'POST', url: '/api/app-settings', body: { browser: { mode: 'custom', path: 'C:\\Windows\\System32\\mshta.exe' } } });
    expect(r.status).toBe(400);
  });

  it('importiert atomar: Ungültiges ändert nichts', async () => {
    await store.saveGarment(migrateGarment(v1('keep')));
    const r = await request({ method: 'POST', url: '/api/import', body: { wardrobe: [{ id: '' }], history: [] } });
    expect(r.status).toBe(400);
    expect((await store.getWardrobe()).map((g) => g.id)).toEqual(['keep']);
  });
});

describe('KI-Routen', () => {
  it('verlangt Bilder zum Auslesen', async () => {
    expect((await request({ method: 'POST', url: '/api/llm/extract', body: {} })).status).toBe(400);
  });

  it('meldet einen fehlenden Anbieter verständlich', async () => {
    const r = await request({ method: 'POST', url: '/api/llm/test', body: {} });
    expect(r.status).toBe(400);
    expect(r.json.error).toMatch(/Kein KI-Anbieter/);
  });

  it('übernimmt alte Browser-Einstellungen einmal und zeigt den Key nie', async () => {
    const first = await request({ method: 'POST', url: '/api/llm/import-local', body: { provider: 'anthropic', apiKey: 'test-key-xyz', apiModel: '' } });
    expect(first.json.imported).toBe(true);
    expect(JSON.stringify(first.json)).not.toContain('test-key-xyz');
    const again = await request({ method: 'POST', url: '/api/llm/import-local', body: { provider: 'openai', apiKey: 'anderer' } });
    expect(again.json.imported).toBe(false);
    expect((await request({ method: 'POST', url: '/api/llm/test', body: {} })).json).toEqual({ ok: true, text: 'OK' });
  });

  it('lehnt einen Verlauf ab, der nicht mit einer Frage beginnt', async () => {
    const r = await request({ method: 'POST', url: '/api/llm/chat', body: { messages: [{ role: 'assistant', content: 'x' }] } });
    expect(r.status).toBe(400);
  });
});

describe('Datenbank-Integrität', () => {
  it('sichert per VACUUM INTO vollständig', async () => {
    await store.saveGarment(migrateGarment(v1('b1')));
    const file = path.join(tmp, 'sicherung.db');
    await store.backupTo(file);
    const copy = await openStore(file);
    expect((await copy.getWardrobe()).map((g) => g.id)).toEqual(['b1']);
    await copy.close();
  });

  it('migriert v1-Daten einmalig mit Sicherung', async () => {
    await store.saveGarment(v1('m1'));
    await store.saveHistoryEntry({ id: 'h1', date: '2026-08-01T10:00:00.000Z', brand: 'X', category: 'Hose / Jeans', chart: v1('x').chart, result: { empfohleneGroesse: 'M' }, images: [], links: [] });
    const first = await migrateIfNeeded({ store, config, log: () => {} });
    expect(first.migrated).toBe(true);
    expect(fs.existsSync(first.backupFile)).toBe(true);
    const [g] = await store.getWardrobe();
    expect(g.schemaVersion).toBe(2);
    expect((await store.getHistory())[0].legacyResult).toEqual({ empfohleneGroesse: 'M' });
    expect((await migrateIfNeeded({ store, config, log: () => {} })).migrated).toBe(false);
  });
});

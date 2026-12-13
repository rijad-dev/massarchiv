import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { startTestApp } from './helpers.js';
import { cutoutRouter } from '../../server/routes/cutout.js';

let app;
afterEach(async () => { await app?.close(); app = null; });

const WEBP = Buffer.from('RIFF\x10\x00\x00\x00WEBPVP8 ', 'latin1');

async function start({ available = true, fail = false, during = null } = {}) {
  const runs = [];
  const engine = {
    status: () => ({ available, provider: available ? 'cuda' : null, reason: available ? null : 'Die Python-Umgebung fürs Freistellen fehlt.', model: 'birefnet-general.onnx' }),
    run: async (input, output) => {
      runs.push({ input, output });
      // Was die Nutzerin in den Sekunden des Freistellens tut.
      if (during) await during();
      if (fail) throw Object.assign(new Error('Kein Motiv erkannt.'), { status: 422 });
      fs.writeFileSync(output, WEBP);
      return { provider: 'cuda', ms: 900 };
    },
  };
  app = await startTestApp({ extraRouters: ({ store, config }) => [cutoutRouter({ store, engine, uploadsDir: config.uploadsDir })] });
  fs.mkdirSync(app.config.uploadsDir, { recursive: true });
  fs.writeFileSync(path.join(app.config.uploadsDir, 'aaaaaaaaaaaaaaaa.jpg'), Buffer.from([0xff, 0xd8, 0xff]));
  return runs;
}

const garment = (over = {}) => ({ id: 'g1', category: 'Hoodie / Pullover', images: [{ url: '/uploads/aaaaaaaaaaaaaaaa.jpg', kind: 'produkt' }], thumbnail: '/uploads/aaaaaaaaaaaaaaaa.jpg', ...over });

describe('Freistellen auf Knopfdruck', () => {
  it('meldet, ob die GPU bereitsteht', async () => {
    await start();
    const r = await app.request({ url: '/api/cutout/status' });
    expect(r.json).toMatchObject({ available: true, provider: 'cuda', model: 'birefnet-general.onnx' });
  });

  it('stellt ein Bild eines Teils frei und macht es zum Titelbild', async () => {
    const runs = await start();
    await app.store.saveGarment(garment());
    const r = await app.request({ method: 'POST', url: '/api/cutout', body: { kind: 'wardrobe', id: 'g1', url: '/uploads/aaaaaaaaaaaaaaaa.jpg' } });
    expect(r.status).toBe(200);
    expect(r.json.images[0]).toMatchObject({ kind: 'freigestellt', from: '/uploads/aaaaaaaaaaaaaaaa.jpg' });
    expect(r.json.thumbnail).toBe(r.json.images[0].url);
    expect(r.json.images).toHaveLength(2);
    expect(path.basename(runs[0].input)).toBe('aaaaaaaaaaaaaaaa.jpg');
    expect((await app.store.getGarment('g1')).thumbnail).toBe(r.json.thumbnail);
  });

  it('nimmt nur Bilder, die zum Teil gehören', async () => {
    const runs = await start();
    await app.store.saveGarment(garment());
    for (const body of [
      { kind: 'wardrobe', id: 'g1', url: '/uploads/bbbbbbbbbbbbbbbb.jpg' },
      { kind: 'wardrobe', id: 'g1', url: '/uploads/../server.js' },
      { kind: 'wardrobe', id: 'g1', url: 'C:/Windows/win.ini' },
      { kind: 'etwas', id: 'g1', url: '/uploads/aaaaaaaaaaaaaaaa.jpg' },
    ]) {
      expect((await app.request({ method: 'POST', url: '/api/cutout', body })).status).toBe(400);
    }
    expect((await app.request({ method: 'POST', url: '/api/cutout', body: { kind: 'wardrobe', id: 'fehlt', url: '/uploads/aaaaaaaaaaaaaaaa.jpg' } })).status).toBe(404);
    expect(runs).toHaveLength(0);
  });

  it('wartet nicht auf einen laufenden Import und meldet fehlende Einrichtung', async () => {
    await start({ available: false });
    await app.store.saveHistoryEntry({ ...garment({ id: 'h1' }), date: '2026-12-13T10:00:00.000Z' });
    const r = await app.request({ method: 'POST', url: '/api/cutout', body: { kind: 'history', id: 'h1', url: '/uploads/aaaaaaaaaaaaaaaa.jpg' } });
    expect(r.status).toBe(503);
    expect(r.json.error).toMatch(/Python-Umgebung/);
  });

  it('lässt ein Teil im Import in Ruhe und reicht Fehler weiter', async () => {
    await start({ fail: true });
    await app.store.saveHistoryEntry({ ...garment({ id: 'h2' }), date: '2026-12-13T10:00:00.000Z', import: { state: 'ki' } });
    await app.store.saveHistoryEntry({ ...garment({ id: 'h3' }), date: '2026-12-13T10:00:00.000Z' });
    expect((await app.request({ method: 'POST', url: '/api/cutout', body: { kind: 'history', id: 'h2', url: '/uploads/aaaaaaaaaaaaaaaa.jpg' } })).status).toBe(409);
    const r = await app.request({ method: 'POST', url: '/api/cutout', body: { kind: 'history', id: 'h3', url: '/uploads/aaaaaaaaaaaaaaaa.jpg' } });
    expect(r.status).toBe(422);
    expect(r.json.error).toMatch(/Motiv/);
  });
});

describe('Freistellen, während das Teil sich ändert', () => {
  const post = (body) => app.request({ method: 'POST', url: '/api/cutout', body });
  const BODY = { kind: 'wardrobe', id: 'g1', url: '/uploads/aaaaaaaaaaaaaaaa.jpg' };

  it('behält Änderungen, die während des Freistellens gespeichert wurden', async () => {
    await start({ during: async () => app.store.saveGarment({ ...(await app.store.getGarment('g1')), name: 'Neu benannt' }) });
    await app.store.saveGarment(garment());
    const r = await post(BODY);
    expect(r.status).toBe(200);
    const stored = await app.store.getGarment('g1');
    expect(stored.name).toBe('Neu benannt');
    expect(stored.thumbnail).toBe(r.json.thumbnail);
    expect(stored.images[0].kind).toBe('freigestellt');
  });

  it('holt ein inzwischen gelöschtes Teil nicht zurück', async () => {
    const runs = await start({ during: () => app.store.deleteGarment('g1') });
    await app.store.saveGarment(garment());
    const r = await post(BODY);
    expect(r.status).toBe(404);
    expect(await app.store.getGarment('g1')).toBeNull();
    expect(fs.existsSync(runs[0].output)).toBe(false);
  });

  it('verwirft den Freisteller, wenn das Original inzwischen entfernt wurde', async () => {
    const runs = await start({ during: async () => app.store.saveGarment(garment({ images: [], thumbnail: null })) });
    await app.store.saveGarment(garment());
    const r = await post(BODY);
    expect(r.status).toBe(409);
    expect((await app.store.getGarment('g1')).images).toEqual([]);
    expect(fs.existsSync(runs[0].output)).toBe(false);
  });

  it('verwirft den Freisteller, wenn inzwischen ein Import läuft', async () => {
    const runs = await start({ during: async () => app.store.saveHistoryEntry({ ...(await app.store.getHistoryEntry('h1')), import: { state: 'laedt' } }) });
    await app.store.saveHistoryEntry({ ...garment({ id: 'h1' }), date: '2026-12-13T10:00:00.000Z' });
    const r = await post({ kind: 'history', id: 'h1', url: '/uploads/aaaaaaaaaaaaaaaa.jpg' });
    expect(r.status).toBe(409);
    expect((await app.store.getHistoryEntry('h1')).thumbnail).toBe('/uploads/aaaaaaaaaaaaaaaa.jpg');
    expect(fs.existsSync(runs[0].output)).toBe(false);
  });
});

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openStore } from '../../server/db.js';
import { loadPrivate } from '../../server/private.js';

let tmp;
beforeEach(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'massarchiv-privat-')); });
afterEach(() => { vi.restoreAllMocks(); fs.rmSync(tmp, { recursive: true, force: true }); });

function page(name, code) {
  fs.mkdirSync(path.join(tmp, name));
  fs.writeFileSync(path.join(tmp, name, 'package.json'), '{"type":"module"}');
  fs.writeFileSync(path.join(tmp, name, 'server.js'), code);
}

describe('Eigene Zusatzseiten', () => {
  it('lädt ohne Ordner nichts', async () => {
    expect(await loadPrivate(path.join(tmp, 'fehlt'), {})).toEqual([]);
  });

  it('gibt den Routen die Abhängigkeiten und überspringt kaputte Seiten', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    page('gut', 'export default (deps) => ({ router: { wert: deps.wert } });');
    page('kaputt', 'export default () => { throw new Error("nein"); };');
    const list = await loadPrivate(tmp, { wert: 7 });
    expect(list).toEqual([{ name: 'gut', router: { wert: 7 } }]);
    expect(log).toHaveBeenCalledOnce();
  });
});

describe('Eigene Tabellen einer Zusatzseite', () => {
  it('speichert, liest und löscht, mehrere zusammen in einer Transaktion', async () => {
    const store = await openStore(path.join(tmp, 'test.db'));
    try {
      const docs = store.docs(['probe_a', 'probe_b']);
      await docs.saveMany([{ table: 'probe_a', item: { id: '1', n: 1 } }, { table: 'probe_b', item: { id: '2', n: 2 } }]);
      expect(await docs.get('probe_a', '1')).toEqual({ id: '1', n: 1 });
      expect(await docs.all('probe_b')).toHaveLength(1);
      await docs.remove('probe_a', '1');
      expect(await docs.get('probe_a', '1')).toBeNull();
      await expect(docs.all('wardrobe')).rejects.toThrow(/Tabelle/);
      expect(() => store.docs(['x; DROP TABLE wardrobe'])).toThrow(/Tabelle/);
    } finally {
      await store.close();
    }
  });
});

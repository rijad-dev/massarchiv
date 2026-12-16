import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const source = fs.readFileSync(path.join(__dirname, '..', '..', 'extension', 'background.js'), 'utf8');
const OWN = 'gdfpfeildpenkbkjholcfjfeahlagcjl';

// Hintergrund mit falschem chrome und fetch; listen() ruft den Empfänger so
// auf, wie Chrome es täte.
function background({ port } = {}) {
  const calls = [];
  let listener = null;
  const context = {
    chrome: {
      runtime: { id: OWN, onMessage: { addListener: (fn) => { listener = fn; } } },
      storage: { local: { get: async (defaults) => ({ ...defaults, ...(port !== undefined ? { port } : {}) }) } },
    },
    fetch: async (url, init) => { calls.push({ url, init }); return { ok: true }; },
    JSON,
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  return {
    calls,
    async send(msg, sender = { id: OWN, url: 'https://doppel.fit/item/tok1' }) {
      listener(msg, sender);
      await new Promise((r) => setTimeout(r, 0));
    },
  };
}

const msg = (over = {}) => ({ type: 'massarchiv-doppel-count', platform: 'taobao', id: '700012345678', count: 994, ...over });

describe('Hintergrund der Erweiterung', () => {
  it('schickt die Bildanzahl an den lokalen Server, nur mit Plattform, Nummer und Anzahl', async () => {
    const bg = background();
    await bg.send({ ...msg(), extra: 'weg' });
    expect(bg.calls).toHaveLength(1);
    expect(bg.calls[0].url).toBe('http://localhost:4215/api/ext/doppel');
    expect(JSON.parse(bg.calls[0].init.body)).toEqual({ platform: 'taobao', id: '700012345678', count: 994 });
  });

  it('nimmt den eingestellten Port und fällt bei Unsinn auf 4215 zurück', async () => {
    const custom = background({ port: 4321 });
    await custom.send(msg());
    expect(custom.calls[0].url).toBe('http://localhost:4321/api/ext/doppel');
    const broken = background({ port: 'abc' });
    await broken.send(msg());
    expect(broken.calls[0].url).toBe('http://localhost:4215/api/ext/doppel');
  });

  it('ignoriert fremde Absender und ungültige Meldungen', async () => {
    const bg = background();
    await bg.send(msg(), { id: 'fremd', url: 'https://doppel.fit/item/tok1' });
    await bg.send(msg(), { id: OWN, url: 'https://example.com/' });
    for (const bad of [msg({ type: 'anders' }), msg({ platform: 'amazon' }), msg({ id: '12' }), msg({ count: -1 }), msg({ count: 2.5 }), null]) await bg.send(bad);
    expect(bg.calls).toEqual([]);
  });
});

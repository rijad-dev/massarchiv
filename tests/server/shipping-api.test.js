import { describe, it, expect, afterEach } from 'vitest';
import { startTestApp } from './helpers.js';
import { shippingRouter } from '../../server/routes/shipping.js';
import { AGENTS } from '../../shared/agents.js';

let app;
afterEach(async () => { await app?.close(); app = null; });

function fakeFetch(byHost) {
  const calls = [];
  const impl = async (url) => {
    calls.push(url);
    const rule = byHost[new URL(url).hostname] ?? {};
    if (rule.fail) throw new TypeError('fetch failed');
    return new Response('<html></html>', { status: rule.status ?? 200, headers: rule.headers ?? {} });
  };
  return { impl, calls };
}

describe('Versand: Auswahl der Agenten', () => {
  it('prüft beim ersten Aufruf jede Rechner-Seite und merkt sich das Ergebnis', async () => {
    let t = 1_000_000;
    const f = fakeFetch({
      'www.acbuy.com': { headers: { 'x-frame-options': 'SAMEORIGIN' } },
      'oopbuy.com': { fail: true },
      'www.sugargoo.com': { status: 503 },
    });
    app = await startTestApp({ extraRouters: () => [shippingRouter({ fetchImpl: f.impl, now: () => t })] });
    const { json } = await app.request({ url: '/api/shipping/agents' });
    const by = Object.fromEntries(json.agents.map((a) => [a.id, a]));
    expect(by.kakobuy).toMatchObject({ name: 'KakoBuy', url: 'https://www.kakobuy.com/tools/estimate', frameable: true, reachable: true });
    expect(by.acbuy).toMatchObject({ frameable: false, reachable: true });
    expect(by.oopbuy).toMatchObject({ frameable: false, reachable: false });
    expect(by.sugargoo).toMatchObject({ frameable: false, reachable: false });
    expect(f.calls.sort()).toEqual(AGENTS.map((a) => a.url).sort());

    await app.request({ url: '/api/shipping/agents' });
    expect(f.calls).toHaveLength(AGENTS.length);
    t += 25 * 60 * 60_000;
    await app.request({ url: '/api/shipping/agents' });
    expect(f.calls).toHaveLength(AGENTS.length * 2);
  });
});

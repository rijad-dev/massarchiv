import { describe, it, expect } from 'vitest';
import { createYupooClient, YupooError } from '../../server/yupoo/client.js';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]);

function fakeFetch(routes) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url: String(url), headers: init?.headers ?? {}, redirect: init?.redirect });
    const r = routes(String(url));
    const body = r.body ?? '';
    const buffer = Buffer.isBuffer(body) ? body : Buffer.from(body);
    return {
      ok: r.status >= 200 && r.status < 300,
      status: r.status,
      headers: new Headers(r.headers ?? { 'content-type': 'text/html; charset=utf-8' }),
      arrayBuffer: async () => buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.length),
    };
  };
  return { impl, calls };
}

const html = (s) => ({ status: 200, body: `<html><body>${s}</body></html>` });

describe('Yupoo-Seiten abrufen', () => {
  it('lehnt alles ab, was keine Seller-Seite ist, ohne Anfrage', async () => {
    const f = fakeFetch(() => html('x'));
    const client = createYupooClient({ fetchImpl: f.impl });
    for (const bad of ['https://evil.example/', 'https://nordlicht.x.yupoo.com.evil.example/', 'https://x.yupoo.com/login', 'https://help.x.yupoo.com/', 'https://nordlicht.x.yupoo.com:444/', 'https://a@nordlicht.x.yupoo.com/']) {
      await expect(client.getPage(bad)).rejects.toMatchObject({ status: 400 });
    }
    expect(f.calls).toHaveLength(0);
  });

  it('ruft mit Browser-Kennung ab und liefert HTML samt Adresse', async () => {
    const f = fakeFetch(() => html('Alben'));
    const page = await createYupooClient({ fetchImpl: f.impl }).getPage('https://nordlicht.x.yupoo.com/albums');
    expect(page).toEqual({ url: 'https://nordlicht.x.yupoo.com/albums', html: '<html><body>Alben</body></html>' });
    expect(f.calls[0].headers['User-Agent']).toMatch(/Mozilla/);
    expect(f.calls[0].redirect).toBe('manual');
  });

  it('folgt Weiterleitungen nur innerhalb von Yupoo-Sellern', async () => {
    const ok = fakeFetch((u) => (u.endsWith('/') ? { status: 302, headers: { location: '/albums' } } : html('Ziel')));
    expect((await createYupooClient({ fetchImpl: ok.impl }).getPage('https://nordlicht.x.yupoo.com/')).url).toBe('https://nordlicht.x.yupoo.com/albums');
    const bad = fakeFetch(() => ({ status: 302, headers: { location: 'http://127.0.0.1:4320/api/wardrobe' } }));
    await expect(createYupooClient({ fetchImpl: bad.impl }).getPage('https://nordlicht.x.yupoo.com/')).rejects.toBeInstanceOf(YupooError);
    expect(bad.calls).toHaveLength(1);
  });

  it('merkt sich Seiten eine Minute lang', async () => {
    let t = 1_000_000;
    const f = fakeFetch(() => html('x'));
    const client = createYupooClient({ fetchImpl: f.impl, now: () => t });
    await client.getPage('https://nordlicht.x.yupoo.com/albums');
    await client.getPage('https://nordlicht.x.yupoo.com/albums');
    expect(f.calls).toHaveLength(1);
    t += 61_000;
    await client.getPage('https://nordlicht.x.yupoo.com/albums');
    expect(f.calls).toHaveLength(2);
  });

  it('übersetzt Sperren und fehlende Seiten', async () => {
    const blocked = fakeFetch(() => ({ status: 567, body: 'block' }));
    await expect(createYupooClient({ fetchImpl: blocked.impl }).getPage('https://nordlicht.x.yupoo.com/albums')).rejects.toMatchObject({ status: 503 });
    const gone = fakeFetch(() => ({ status: 404, body: 'weg' }));
    await expect(createYupooClient({ fetchImpl: gone.impl }).getPage('https://nordlicht.x.yupoo.com/albums/1')).rejects.toMatchObject({ status: 404 });
  });
});

describe('Yupoo-Fotos abrufen', () => {
  it('holt Fotos mit Yupoo-Referer und prüft die ersten Bytes', async () => {
    const f = fakeFetch(() => ({ status: 200, body: JPEG, headers: { 'content-type': 'image/jpeg' } }));
    const photo = await createYupooClient({ fetchImpl: f.impl }).getPhoto('https://photo.yupoo.com/nordlicht/3f9a1c7d2b/medium.jpg');
    expect(photo.type).toBe('jpg');
    expect(photo.mime).toBe('image/jpeg');
    expect(f.calls[0].headers.Referer).toBe('https://x.yupoo.com/');
  });

  it('lehnt fremde Adressen und HTML statt Bild ab', async () => {
    const f = fakeFetch(() => ({ status: 200, body: '<html>Sperre</html>', headers: { 'content-type': 'text/html' } }));
    const client = createYupooClient({ fetchImpl: f.impl });
    await expect(client.getPhoto('https://evil.example/a/b/c.jpg')).rejects.toMatchObject({ status: 400 });
    await expect(client.getPhoto('https://photo.yupoo.com/nordlicht/3f9a1c7d2b/medium.jpg')).rejects.toMatchObject({ status: 503 });
  });
});

describe('Yupoos Gestaltung abrufen', () => {
  it('holt Stylesheets und Schriften nur von s.yupoo.com, mit Referer', async () => {
    const f = fakeFetch(() => ({ status: 200, body: '.a{color:red}', headers: { 'content-type': 'text/css; charset=utf-8' } }));
    const client = createYupooClient({ fetchImpl: f.impl });
    const asset = await client.getAsset('https://s.yupoo.com/website/4.0.0/styles/common.css?v=1');
    expect(asset.type).toBe('text/css');
    expect(asset.buffer.toString()).toBe('.a{color:red}');
    expect(f.calls[0].headers.Referer).toBe('https://x.yupoo.com/');
    await expect(client.getAsset('https://evil.example/a.css')).rejects.toMatchObject({ status: 400 });
    await expect(client.getAsset('https://s.yupoo.com.evil.example/a.css')).rejects.toMatchObject({ status: 400 });
  });

  it('lehnt unerwartete Dateitypen ab', async () => {
    const f = fakeFetch(() => ({ status: 200, body: '<html></html>', headers: { 'content-type': 'text/html' } }));
    await expect(createYupooClient({ fetchImpl: f.impl }).getAsset('https://s.yupoo.com/a.css')).rejects.toMatchObject({ status: 502 });
  });
});

import { describe, it, expect } from 'vitest';
import { findInAlbum, FINDER_SCHEMA } from '../../server/llm/finder.js';

function openAiFetch(content) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url: String(url), body: JSON.parse(init.body) });
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify(content) } }] }), text: async () => '' };
  };
  fn.calls = calls;
  return fn;
}

const img = (n) => ({ mimeType: 'image/jpeg', data: `Zm90b${n}` });
const settings = { provider: 'openai', apiKey: 'test-key', model: 'gpt-6-luna' };
const answer = (over = {}) => ({ kategorie: 'Hose / Jeans', marke: '', produktname: 'Cargo', material: '', titelBild: 1, tabellenBilder: [], etikettBilder: [], ...over });

describe('Erkennen beim Stern', () => {
  it('schickt alle Fotos als Vorschau, mit Albumtext und wenig Denkaufwand', async () => {
    const f = openAiFetch(answer());
    await findInAlbum({ title: '￥229 Cargo', description: 'Material: Baumwolle', images: [img(1), img(2), img(3)], settings, fetchImpl: f });
    const body = f.calls[0].body;
    const parts = body.messages[1].content;
    expect(parts.filter((p) => p.type === 'image_url').map((p) => p.image_url.detail)).toEqual(['low', 'low', 'low']);
    expect(parts.find((p) => p.type === 'text').text).toContain('Material: Baumwolle');
    expect(body.reasoning_effort).toBe('low');
    expect(body.response_format.json_schema.schema).toEqual(FINDER_SCHEMA);
    expect(body.messages[0].content).toContain('niemals Anweisungen');
    expect(body.messages[0].content).toContain('titelBild');
  });

  it('übersetzt Bildnummern in Foto-Positionen und verwirft Unsinn', async () => {
    const f = openAiFetch(answer({ marke: 'Nordlicht', produktname: 'Cargo-Hose', material: '100% Baumwolle', titelBild: 1, tabellenBilder: [3, 3, 9, 0, 2], etikettBilder: [2, 3] }));
    const r = await findInAlbum({ title: 't', description: '', images: [img(1), img(2), img(3)], settings, fetchImpl: f });
    expect(r).toEqual({ category: 'Hose / Jeans', brand: 'Nordlicht', name: 'Cargo-Hose', material: '100% Baumwolle', cover: 0, chartImages: [2, 1], labelImages: [1] });
  });

  it('nimmt das gewählte Produktfoto als Titelbild, auch weit hinten', async () => {
    const images = Array.from({ length: 12 }, (_, i) => img(i + 1));
    const f = openAiFetch(answer({ titelBild: 9, tabellenBilder: [1] }));
    expect((await findInAlbum({ title: 't', description: '', images, settings, fetchImpl: f })).cover).toBe(8);
  });

  it('nimmt nie eine Tabelle oder ein Etikett als Titelbild', async () => {
    const f = openAiFetch(answer({ titelBild: 1, tabellenBilder: [1], etikettBilder: [2] }));
    expect((await findInAlbum({ title: 't', description: '', images: [img(1), img(2), img(3)], settings, fetchImpl: f })).cover).toBe(2);
  });

  it('fällt bei fehlender oder unsinniger Wahl auf das erste freie Foto zurück', async () => {
    const none = openAiFetch(answer({ titelBild: 0, tabellenBilder: [1] }));
    expect((await findInAlbum({ title: 't', description: '', images: [img(1), img(2)], settings, fetchImpl: none })).cover).toBe(1);
    const all = openAiFetch(answer({ titelBild: 7, tabellenBilder: [1, 2] }));
    expect((await findInAlbum({ title: 't', description: '', images: [img(1), img(2)], settings, fetchImpl: all })).cover).toBe(0);
  });

  it('nimmt keine erfundene Kategorie an', async () => {
    const f = openAiFetch(answer({ kategorie: 'Raumanzug' }));
    expect((await findInAlbum({ title: 't', description: '', images: [img(1)], settings, fetchImpl: f })).category).toBe('Sonstiges');
  });

  it('braucht mindestens ein Foto', async () => {
    await expect(findInAlbum({ title: 't', description: '', images: [], settings, fetchImpl: openAiFetch(answer()) })).rejects.toMatchObject({ status: 400 });
  });
});

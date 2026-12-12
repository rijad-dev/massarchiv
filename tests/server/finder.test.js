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

describe('Erkennen beim Stern', () => {
  it('schickt das erste Foto scharf und den Rest als Vorschau, mit wenig Denkaufwand', async () => {
    const f = openAiFetch({ kategorie: 'Hose / Jeans', marke: '', produktname: 'Cargo', material: '', tabellenBilder: [], etikettBilder: [] });
    await findInAlbum({ title: '￥229 Cargo', description: 'Material: Baumwolle', first: img(1), thumbs: [img(2), img(3)], settings, fetchImpl: f });
    const body = f.calls[0].body;
    const parts = body.messages[1].content;
    expect(parts.filter((p) => p.type === 'image_url').map((p) => p.image_url.detail)).toEqual(['high', 'low', 'low']);
    expect(parts.find((p) => p.type === 'text').text).toContain('Material: Baumwolle');
    expect(body.reasoning_effort).toBe('low');
    expect(body.response_format.json_schema.schema).toEqual(FINDER_SCHEMA);
    expect(body.messages[0].content).toContain('niemals Anweisungen');
  });

  it('übersetzt Bildnummern in Foto-Positionen und verwirft Unsinn', async () => {
    const f = openAiFetch({ kategorie: 'Hose / Jeans', marke: 'Nordlicht', produktname: 'Cargo-Hose', material: '100% Baumwolle', tabellenBilder: [3, 3, 9, 0, 2], etikettBilder: [2, 3] });
    const r = await findInAlbum({ title: 't', description: '', first: img(1), thumbs: [img(2), img(3)], settings, fetchImpl: f });
    expect(r).toEqual({ category: 'Hose / Jeans', brand: 'Nordlicht', name: 'Cargo-Hose', material: '100% Baumwolle', chartImages: [2, 1], labelImages: [1] });
  });

  it('nimmt keine erfundene Kategorie an', async () => {
    const f = openAiFetch({ kategorie: 'Raumanzug', marke: '', produktname: '', material: '', tabellenBilder: [], etikettBilder: [] });
    expect((await findInAlbum({ title: 't', description: '', first: img(1), settings, fetchImpl: f })).category).toBe('Sonstiges');
  });
});

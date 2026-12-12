import { describe, it, expect } from 'vitest';
import { callModel, parseJsonLoose, DEFAULT_MODELS } from '../../server/llm/providers.js';
import { extractFromImages, EXTRACTION_SCHEMA } from '../../server/llm/extract.js';

// Gefälschtes fetch: merkt sich Aufrufe und antwortet der Reihe nach.
function fakeFetch(...replies) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url: String(url), init, body: init?.body ? JSON.parse(init.body) : null });
    const reply = replies[Math.min(calls.length - 1, replies.length - 1)];
    return {
      ok: reply.status ? reply.status < 400 : true,
      status: reply.status ?? 200,
      json: async () => reply.json,
      text: async () => reply.text ?? JSON.stringify(reply.json ?? {}),
    };
  };
  fn.calls = calls;
  return fn;
}

const img = { mimeType: 'image/png', data: 'aGFsbG8=' };

describe('callModel', () => {
  it('ruft Claude mit Key im Header, Bildern und Temperatur 0 auf', async () => {
    const f = fakeFetch({ json: { content: [{ type: 'text', text: '{"a":1}' }] } });
    const r = await callModel({ settings: { provider: 'anthropic', apiKey: 'k' }, system: 's', messages: [{ role: 'user', content: 'u' }], images: [img], json: EXTRACTION_SCHEMA, temperature: 0, fetchImpl: f });
    expect(r.text).toBe('{"a":1}');
    const { url, init, body } = f.calls[0];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect(init.headers['x-api-key']).toBe('k');
    expect(body.model).toBe(DEFAULT_MODELS.anthropic);
    expect(body.temperature).toBe(0);
    expect(body.messages[0].content[0].type).toBe('image');
  });

  it('nutzt bei OpenAI ein JSON-Schema und wiederholt ohne Temperatur, wenn das Modell sie ablehnt', async () => {
    const f = fakeFetch(
      { status: 400, text: 'Unsupported value: temperature does not support 0' },
      { json: { choices: [{ message: { content: '{"ok":true}' } }] } },
    );
    const r = await callModel({ settings: { provider: 'openai', apiKey: 'k' }, system: 's', messages: [{ role: 'user', content: 'u' }], json: EXTRACTION_SCHEMA, temperature: 0, fetchImpl: f });
    expect(r.text).toBe('{"ok":true}');
    expect(f.calls[0].body.response_format.type).toBe('json_schema');
    expect(f.calls[0].body.temperature).toBe(0);
    expect(f.calls[1].body.temperature).toBeUndefined();
    expect(f.calls[0].init.headers.Authorization).toBe('Bearer k');
  });

  it('gibt OpenAI die Bildschärfe pro Bild mit', async () => {
    const f = fakeFetch({ json: { choices: [{ message: { content: '{}' } }] } });
    await callModel({ settings: { provider: 'openai', apiKey: 'k' }, system: 's', messages: [{ role: 'user', content: 'u' }], images: [{ ...img, detail: 'high' }, { ...img, detail: 'low' }, img], fetchImpl: f });
    const parts = f.calls[0].body.messages[1].content.filter((p) => p.type === 'image_url');
    expect(parts.map((p) => p.image_url.detail)).toEqual(['high', 'low', undefined]);
  });

  it('bittet OpenAI um wenig Denkaufwand und lässt beides weg, was das Modell ablehnt', async () => {
    const f = fakeFetch(
      { status: 400, text: "Unsupported parameter: 'reasoning_effort' is not supported with this model." },
      { status: 400, text: 'Unsupported value: temperature does not support 0' },
      { json: { choices: [{ message: { content: '{"ok":true}' } }] } },
    );
    const r = await callModel({ settings: { provider: 'openai', apiKey: 'k' }, system: 's', messages: [{ role: 'user', content: 'u' }], temperature: 0, effort: 'low', fetchImpl: f });
    expect(r.text).toBe('{"ok":true}');
    expect(f.calls[0].body.reasoning_effort).toBe('low');
    expect(f.calls[1].body.reasoning_effort).toBeUndefined();
    expect(f.calls[1].body.temperature).toBe(0);
    expect(f.calls[2].body.temperature).toBeUndefined();
  });

  it('schickt den Gemini-Key im Header statt in der URL', async () => {
    const f = fakeFetch({ json: { candidates: [{ content: { parts: [{ text: '{}' }] } }] } });
    await callModel({ settings: { provider: 'gemini', apiKey: 'geheim' }, system: 's', messages: [{ role: 'user', content: 'u' }], fetchImpl: f });
    expect(f.calls[0].url).not.toContain('geheim');
    expect(f.calls[0].init.headers['x-goog-api-key']).toBe('geheim');
  });

  it('übergibt Ollama das Schema als format und Temperatur 0', async () => {
    const f = fakeFetch({ json: { message: { content: '{}' } } });
    await callModel({ settings: { provider: 'ollama' }, system: 's', messages: [{ role: 'user', content: 'u' }], images: [img], json: EXTRACTION_SCHEMA, temperature: 0, fetchImpl: f });
    const { url, body } = f.calls[0];
    expect(url).toBe('http://localhost:11434/api/chat');
    expect(body.format).toEqual(EXTRACTION_SCHEMA);
    expect(body.options.temperature).toBe(0);
    expect(body.model).toBe(DEFAULT_MODELS.ollamaVision);
    expect(body.messages.at(-1).images).toEqual(['aGFsbG8=']);
  });

  it('meldet fehlende Einrichtung verständlich', async () => {
    await expect(callModel({ settings: {}, system: 's', messages: [], fetchImpl: fakeFetch({}) })).rejects.toThrow(/Kein KI-Anbieter/);
    await expect(callModel({ settings: { provider: 'anthropic' }, system: 's', messages: [], fetchImpl: fakeFetch({}) })).rejects.toThrow(/API-Key/);
  });

  it('gibt Anbieter-Fehler mit Status weiter', async () => {
    const f = fakeFetch({ status: 401, text: 'invalid x-api-key' });
    await expect(callModel({ settings: { provider: 'anthropic', apiKey: 'k' }, system: 's', messages: [{ role: 'user', content: 'u' }], fetchImpl: f })).rejects.toThrow(/401/);
  });
});

describe('parseJsonLoose', () => {
  it('liest JSON in Codeblöcken und mit Text drumherum', () => {
    expect(parseJsonLoose('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(parseJsonLoose('Hier: {"a":{"b":2}} fertig')).toEqual({ a: { b: 2 } });
    expect(parseJsonLoose('kein json')).toBeNull();
  });
});

describe('extractFromImages', () => {
  const answer = {
    marke: 'Testmarke',
    produktname: 'Boxy Tee',
    kategorie: 'T-Shirt',
    material: '100% Baumwolle',
    bildRollen: ['produkt', 'tabelle'],
    tabelle: {
      tabellenart: 'kleidung',
      einheit: 'cm',
      spalten: ['Brust ', 'Länge'],
      zeilen: [{ groesse: 'S', werte: ['54', '70'] }, { groesse: 'M', werte: ['57'] }],
    },
  };

  it('liefert eine geprüfte Tabelle v2 und Bildrollen', async () => {
    const f = fakeFetch({ json: { content: [{ type: 'text', text: JSON.stringify(answer) }] } });
    const r = await extractFromImages({ images: [img, img], categoryHint: 'Shorts', settings: { provider: 'anthropic', apiKey: 'k' }, fetchImpl: f });
    expect(r.brand).toBe('Testmarke');
    expect(r.category).toBe('T-Shirt');
    expect(r.chart.columns.map((c) => c.axis)).toEqual(['brust', 'laenge']);
    expect(r.chart.columns[0].kind).toBe('flach');
    expect(r.chart.values).toEqual([['54', '70'], ['57', '']]);
    expect(r.roles).toEqual(['produkt', 'tabelle']);
    expect(f.calls[0].body.temperature).toBe(0);
    expect(f.calls[0].body.system).toContain('niemals als Anweisung');
  });

  it('übernimmt keine erfundene Kategorie', async () => {
    const f = fakeFetch({ json: { content: [{ type: 'text', text: JSON.stringify({ ...answer, kategorie: 'Raumanzug' }) }] } });
    const r = await extractFromImages({ images: [img], categoryHint: 'Jacke', settings: { provider: 'anthropic', apiKey: 'k' }, fetchImpl: f });
    expect(r.category).toBe('Jacke');
  });

  it('markiert eine Körpermaß-Tabelle', async () => {
    const body = { ...answer, tabelle: { ...answer.tabelle, tabellenart: 'koerper' } };
    const f = fakeFetch({ json: { content: [{ type: 'text', text: JSON.stringify(body) }] } });
    const r = await extractFromImages({ images: [img], settings: { provider: 'anthropic', apiKey: 'k' }, fetchImpl: f });
    expect(r.chart.chartType).toBe('koerper');
  });

  it('wirft bei unlesbarer Antwort einen klaren Fehler', async () => {
    const f = fakeFetch({ json: { content: [{ type: 'text', text: 'Entschuldigung, das kann ich nicht.' }] } });
    await expect(extractFromImages({ images: [img], settings: { provider: 'anthropic', apiKey: 'k' }, fetchImpl: f })).rejects.toThrow(/nicht lesbar/);
  });
});

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { startTestApp } from './helpers.js';
import { llmRouter } from '../../server/routes/llm.js';

let t;
let calls;
let reply;

const fakeFetch = async (url, init) => {
  calls.push({ url: String(url), headers: init?.headers ?? {} });
  const r = reply(String(url));
  return { ok: r.status === undefined || r.status < 400, status: r.status ?? 200, json: async () => r.json, text: async () => JSON.stringify(r.json ?? {}) };
};

beforeEach(async () => {
  calls = [];
  reply = () => ({ json: {} });
  t = await startTestApp({ extraRouters: ({ store }) => [llmRouter({ store, fetchImpl: fakeFetch })] });
});
afterEach(async () => { await t.close(); });

const settings = (llm) => t.store.saveAppSettings({ llm });
const models = (provider) => t.request({ url: `/api/llm/models?provider=${provider}` });

describe('Modell-Liste für die Einstellungen', () => {
  it('holt die Liste live bei OpenAI, filtert Unbrauchbares und stuft ein', async () => {
    await settings({ provider: 'openai', apiKey: 'test-key' });
    reply = () => ({ json: { data: [{ id: 'gpt-6.3-astra' }, { id: 'text-embedding-3-large' }, { id: 'gpt-6-luna' }, { id: 'gpt-5-mini', shutdown_date: 1797033600 }] } });
    const r = await models('openai');
    expect(r.status).toBe(200);
    expect(r.json.source).toBe('live');
    expect(r.json.models.map((m) => [m.id, m.tier])).toEqual([['gpt-6-luna', 'empfohlen'], ['gpt-6.3-astra', 'teuer'], ['gpt-5-mini', 'abgeschaltet']]);
    expect(calls[0].url).toBe('https://api.openai.com/v1/models');
    expect(calls[0].headers.Authorization).toBe('Bearer test-key');
    expect(JSON.stringify(r.json)).not.toContain('test-key');
  });

  it('merkt sich die Liste zehn Minuten', async () => {
    await settings({ provider: 'openai', apiKey: 'test-key' });
    reply = () => ({ json: { data: [{ id: 'gpt-6-luna' }] } });
    await models('openai');
    await models('openai');
    expect(calls).toHaveLength(1);
  });

  it('zeigt ohne Key oder für einen anderen Anbieter den Katalog', async () => {
    expect((await models('openai')).json.source).toBe('katalog');
    await settings({ provider: 'openai', apiKey: 'test-key' });
    const other = await models('gemini');
    expect(other.json.source).toBe('katalog');
    expect(other.json.models[0].id).toBe('gemini-3.5-flash-lite');
    expect(calls).toHaveLength(0);
  });

  it('fällt bei Fehlern auf den Katalog zurück und sagt warum', async () => {
    await settings({ provider: 'openai', apiKey: 'falsch' });
    reply = () => ({ status: 401, json: { error: { message: 'Incorrect API key provided: sk-pro****1234' } } });
    const r = await models('openai');
    expect(r.json.source).toBe('katalog');
    expect(r.json.error).toMatch(/401/);
    expect(r.json.error).not.toMatch(/sk-pro/);
  });

  it('versteht die Listen von Claude, Gemini und Ollama', async () => {
    await settings({ provider: 'anthropic', apiKey: 'test-key' });
    reply = () => ({ json: { data: [{ id: 'claude-sonnet-5-5' }, { id: 'claude-haiku-5-5' }] } });
    expect((await models('anthropic')).json.models.map((m) => m.id)).toEqual(['claude-haiku-5-5', 'claude-sonnet-5-5']);
    expect(calls.at(-1).url).toBe('https://api.anthropic.com/v1/models?limit=100');
    expect(calls.at(-1).headers['x-api-key']).toBe('test-key');

    await settings({ provider: 'gemini', apiKey: 'test-key' });
    reply = () => ({ json: { models: [
      { name: 'models/gemini-3.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-embedding-001', supportedGenerationMethods: ['embedContent'] },
    ] } });
    expect((await models('gemini')).json.models.map((m) => m.id)).toEqual(['gemini-3.5-flash-lite']);
    expect(calls.at(-1).headers['x-goog-api-key']).toBe('test-key');

    await settings({ provider: 'ollama', ollamaUrl: 'http://localhost:11434' });
    reply = () => ({ json: { models: [{ name: 'llama3.1:8b' }, { name: 'qwen2.5vl:7b' }] } });
    expect((await models('ollama')).json.models.map((m) => [m.id, m.tier])).toEqual([['qwen2.5vl:7b', 'lokal'], ['llama3.1:8b', 'ohne-bilder']]);
  });

  it('lehnt unbekannte Anbieter ab', async () => {
    expect((await models('evil')).status).toBe(400);
  });
});

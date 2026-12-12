// Modell-Liste für die Einstellungen: live vom Anbieter mit dem gespeicherten
// Key, eingestuft nach shared/llm-catalog.js. Ohne Key, für einen anderen als
// den gespeicherten Anbieter oder bei Fehlern kommt der Katalog. Der Key steht
// nur im Header und nie in der Antwort; Fehlertexte werden davon befreit.

import crypto from 'node:crypto';
import { rankModels, catalogModels, CATALOG_DATE } from '../../shared/llm-catalog.js';

const TTL_MS = 10 * 60_000;
const TIMEOUT_MS = 8000;

const scrub = (s) => String(s ?? '')
  .replace(/sk-[A-Za-z0-9_*.-]{4,}/g, 'sk-…')
  .replace(/AIza[0-9A-Za-z_-]{8,}/g, 'AIza…')
  .slice(0, 200);
const hash = (s) => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 16);

export function createModelLister({ fetchImpl = fetch, now = Date.now } = {}) {
  const cache = new Map();

  async function getJson(url, headers) {
    const response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(`Anbieter antwortete mit ${response.status}: ${scrub(text)}`);
    }
    return response.json();
  }

  async function live(llm) {
    if (llm.provider === 'openai') {
      const data = await getJson(`${llm.baseUrl || 'https://api.openai.com/v1'}/models`, { Authorization: `Bearer ${llm.apiKey}` });
      const items = Array.isArray(data?.data) ? data.data : [];
      return { ids: items.map((m) => m.id), shutdownDates: Object.fromEntries(items.filter((m) => m.shutdown_date).map((m) => [m.id, m.shutdown_date])) };
    }
    if (llm.provider === 'anthropic') {
      const data = await getJson(`${llm.baseUrl || 'https://api.anthropic.com/v1'}/models?limit=100`, { 'x-api-key': llm.apiKey, 'anthropic-version': '2023-06-01' });
      return { ids: (Array.isArray(data?.data) ? data.data : []).map((m) => m.id) };
    }
    if (llm.provider === 'gemini') {
      const data = await getJson(`${llm.baseUrl || 'https://generativelanguage.googleapis.com/v1beta'}/models?pageSize=200`, { 'x-goog-api-key': llm.apiKey });
      const items = Array.isArray(data?.models) ? data.models : [];
      return { ids: items.filter((m) => (m.supportedGenerationMethods ?? []).includes('generateContent')).map((m) => String(m.name).replace(/^models\//, '')) };
    }
    const data = await getJson(`${llm.ollamaUrl || 'http://localhost:11434'}/api/tags`, {});
    return { ids: (Array.isArray(data?.models) ? data.models : []).map((m) => m.name) };
  }

  const catalog = (provider, extra = {}) => ({ provider, source: 'katalog', date: CATALOG_DATE, models: catalogModels(provider, { now: now() }), ...extra });

  return async function listModels(provider, llm = {}) {
    const canLive = llm.provider === provider && (provider === 'ollama' || Boolean(llm.apiKey));
    if (!canLive) return catalog(provider);
    const key = `${provider}|${llm.baseUrl ?? ''}|${llm.ollamaUrl ?? ''}|${hash(llm.apiKey ?? '')}`;
    const hit = cache.get(key);
    if (hit && now() - hit.at < TTL_MS) return hit.value;
    try {
      const { ids, shutdownDates } = await live(llm);
      const value = { provider, source: 'live', date: CATALOG_DATE, models: rankModels(provider, ids, { now: now(), shutdownDates }) };
      cache.set(key, { at: now(), value });
      return value;
    } catch (error) {
      return catalog(provider, { error: scrub(error.message) });
    }
  };
}

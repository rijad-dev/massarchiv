// Einheitlicher Aufruf der KI-Anbieter (Ollama, Claude, OpenAI, Gemini).
// Liefert immer { text }. Keys kommen aus den Server-Einstellungen und werden
// nur im Header gesendet, nie in einer URL. Fehler tragen den HTTP-Status des
// Anbieters, damit die Oberfläche sie verständlich zeigen kann.

import { fetch as undiciFetch, Agent } from 'undici';
import { DEFAULT_MODELS } from '../../shared/llm-models.js';

export { DEFAULT_MODELS };

const CLOUD_TIMEOUT_MS = Number(process.env.LLM_CLOUD_TIMEOUT_MS) || 120_000;
const OLLAMA_TIMEOUT_MS = 600_000;
// Lokale Vision-Modelle brauchen teils Minuten bis zum ersten Byte.
const ollamaAgent = new Agent({ headersTimeout: OLLAMA_TIMEOUT_MS, bodyTimeout: OLLAMA_TIMEOUT_MS });

export class LlmError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}

function timeoutSignal(signal, ms) {
  const t = AbortSignal.timeout(ms);
  return signal ? AbortSignal.any([signal, t]) : t;
}

async function postJson(fetchImpl, url, headers, body, { signal, ms, dispatcher, label }) {
  const init = { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: timeoutSignal(signal, ms) };
  if (dispatcher) init.dispatcher = dispatcher;
  let response;
  try {
    response = await fetchImpl(url, init);
  } catch (error) {
    if (error?.name === 'TimeoutError') throw new LlmError(`${label} hat nicht rechtzeitig geantwortet.`, 504);
    if (error?.name === 'AbortError') throw new LlmError('Abgebrochen.', 499);
    throw new LlmError(`${label} ist nicht erreichbar (${error.message}).`, 502);
  }
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new LlmError(`${label} antwortete mit ${response.status}: ${text.slice(0, 300)}`, response.status >= 500 ? 502 : response.status);
  }
  return response.json();
}

// JSON aus Modellantworten holen: Codeblöcke und Text drumherum tolerieren.
export function parseJsonLoose(text) {
  const s = String(text ?? '').replace(/```(?:json)?/gi, '').trim();
  try {
    return JSON.parse(s);
  } catch { /* weiter unten suchen */ }
  const start = s.indexOf('{');
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) {
      try {
        return JSON.parse(s.slice(start, i + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}

function modelFor(settings, vision) {
  if (settings.provider === 'ollama') {
    return (vision ? settings.visionModel : settings.model) || (vision ? DEFAULT_MODELS.ollamaVision : DEFAULT_MODELS.ollama);
  }
  return settings.model || DEFAULT_MODELS[settings.provider];
}

const PROVIDER_LABEL = { anthropic: 'Claude', openai: 'OpenAI', gemini: 'Gemini', ollama: 'Ollama' };

// effort: 'low' bittet Modelle mit Denkschritten (OpenAI) um wenig Aufwand;
// das spart beim Auslesen Zeit und Kosten. images[i].detail ('low'/'high')
// steuert bei OpenAI die Bildschärfe und damit die Token-Kosten.
export async function callModel({ settings = {}, system, messages = [], images = [], json = null, temperature, effort, vision = false, fetchImpl, signal }) {
  const provider = settings.provider;
  if (!provider || !PROVIDER_LABEL[provider]) throw new LlmError('Kein KI-Anbieter eingerichtet. Bitte in den Einstellungen wählen.', 400);
  if (provider !== 'ollama' && !settings.apiKey) throw new LlmError(`Für ${PROVIDER_LABEL[provider]} fehlt der API-Key in den Einstellungen.`, 400);
  const label = PROVIDER_LABEL[provider];
  const model = modelFor(settings, vision || images.length > 0);
  const msgs = messages.map((m) => ({ role: m.role, content: m.content }));
  const last = msgs.length - 1;

  if (provider === 'anthropic') {
    const base = settings.baseUrl || 'https://api.anthropic.com/v1';
    if (images.length && last >= 0) {
      msgs[last] = { role: 'user', content: [
        ...images.map((i) => ({ type: 'image', source: { type: 'base64', media_type: i.mimeType, data: i.data } })),
        { type: 'text', text: msgs[last].content },
      ] };
    }
    const body = { model, max_tokens: 4096, system, messages: msgs };
    if (temperature !== undefined) body.temperature = temperature;
    const data = await postJson(fetchImpl ?? fetch, `${base}/messages`, { 'x-api-key': settings.apiKey, 'anthropic-version': '2023-06-01' }, body, { signal, ms: CLOUD_TIMEOUT_MS, label });
    return { text: (data.content ?? []).filter((c) => c.type === 'text').map((c) => c.text).join('') };
  }

  if (provider === 'openai') {
    const base = settings.baseUrl || 'https://api.openai.com/v1';
    if (images.length && last >= 0) {
      msgs[last] = { role: 'user', content: [
        { type: 'text', text: msgs[last].content },
        ...images.map((i) => ({ type: 'image_url', image_url: { url: `data:${i.mimeType};base64,${i.data}`, ...(i.detail ? { detail: i.detail } : {}) } })),
      ] };
    }
    const body = { model, messages: [{ role: 'system', content: system }, ...msgs] };
    if (json) body.response_format = { type: 'json_schema', json_schema: { name: 'antwort', schema: json, strict: false } };
    if (temperature !== undefined) body.temperature = temperature;
    if (effort) body.reasoning_effort = effort;
    const headers = { Authorization: `Bearer ${settings.apiKey}` };
    const send = (b) => postJson(fetchImpl ?? fetch, `${base}/chat/completions`, headers, b, { signal, ms: CLOUD_TIMEOUT_MS, label });
    // Manche Modelle erlauben nur ihre Standard-Temperatur, andere kennen
    // keinen Denkaufwand: Was abgelehnt wird, fällt weg, dann neuer Versuch.
    const optional = { temperature: /temperature/i, reasoning_effort: /reasoning/i };
    let current = body;
    for (;;) {
      try {
        const data = await send(current);
        return { text: data.choices?.[0]?.message?.content ?? '' };
      } catch (error) {
        const drop = error.status === 400 && Object.keys(optional).find((k) => current[k] !== undefined && optional[k].test(error.message));
        if (!drop) throw error;
        current = { ...current };
        delete current[drop];
      }
    }
  }

  if (provider === 'gemini') {
    const base = settings.baseUrl || 'https://generativelanguage.googleapis.com/v1beta';
    const contents = msgs.map((m, i) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }, ...(i === last ? images.map((img) => ({ inline_data: { mime_type: img.mimeType, data: img.data } })) : [])],
    }));
    const generationConfig = {};
    if (temperature !== undefined) generationConfig.temperature = temperature;
    if (json) generationConfig.responseMimeType = 'application/json';
    const body = { systemInstruction: { parts: [{ text: system }] }, contents, generationConfig };
    const data = await postJson(fetchImpl ?? fetch, `${base}/models/${encodeURIComponent(model)}:generateContent`, { 'x-goog-api-key': settings.apiKey }, body, { signal, ms: CLOUD_TIMEOUT_MS, label });
    return { text: (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('') };
  }

  // Ollama
  const base = settings.ollamaUrl || 'http://localhost:11434';
  const ollamaMsgs = [{ role: 'system', content: system }, ...msgs];
  if (images.length) ollamaMsgs[ollamaMsgs.length - 1] = { ...ollamaMsgs[ollamaMsgs.length - 1], images: images.map((i) => i.data) };
  const body = { model, messages: ollamaMsgs, stream: false, options: { num_ctx: 16384 }, think: false };
  if (json) body.format = json;
  if (temperature !== undefined) body.options.temperature = temperature;
  const data = await postJson(fetchImpl ?? undiciFetch, `${base}/api/chat`, {}, body, { signal, ms: OLLAMA_TIMEOUT_MS, label, dispatcher: fetchImpl ? undefined : ollamaAgent });
  return { text: data.message?.content ?? '' };
}

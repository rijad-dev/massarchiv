// Zentraler LLM-Client für Analyse (Text), Extraktion (Vision) und Chat.
// Routet je nach Speicher-Modus über den Express-Proxy (/api/analyze, /api/extract,
// /api/chat) oder direkt aus dem Browser (localStorage-/Dateimodus).
//
// Zwei Betriebsarten, gesteuert über `responseFormat`:
//   'json' (Default) — Analyse/Extraktion: erzwingt JSON und gibt das geparste Objekt zurück.
//   'text'           — Chat: liefert Fließtext als String zurück.
// Zusätzlich nimmt der Client mit `history` einen Gesprächsverlauf entgegen.
// Beide Parameter haben Defaults, die das bisherige Verhalten exakt reproduzieren.

import { api } from './api';
import { DEFAULT_OLLAMA_TEXT_MODEL, DEFAULT_OLLAMA_VISION_MODEL } from './helpers';

// Cloud-APIs antworten in Sekunden bis wenigen Minuten — hängende Verbindungen
// nach 120 s hart abbrechen. Lokales Ollama braucht mehr Luft (große
// Vision-Modelle laden minutenlang), analog zum 600-s-Agent im Server-Proxy.
const CLOUD_TIMEOUT_MS = 120_000;
const OLLAMA_TIMEOUT_MS = 600_000;

export function parseRawJSON(text) {
  const cleaned = text.replace(/```json/gi, '').replace(/```/g, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch { /* Reparaturversuch unten */ }

  // Lokale Modelle liefern gelegentlich Text vor/nach dem JSON oder ein
  // überzähliges Schlusszeichen — das erste balancierte Objekt extrahieren.
  const start = cleaned.indexOf('{');
  if (start === -1) throw new Error('Keine JSON-Antwort erkennbar');
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (escaped) { escaped = false; continue; }
    if (ch === '\\') { escaped = inString; continue; }
    if (ch === '"') { inString = !inString; continue; }
    if (inString) continue;
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return JSON.parse(cleaned.slice(start, i + 1));
    }
  }
  throw new Error('Unvollständige JSON-Antwort');
}

// `fallback` greift, wenn der Anbieter gar keinen Text geliefert hat. Für den
// JSON-Modus ist '{}' richtig (parseRawJSON macht daraus ein leeres Objekt); im
// Chat würde dieser String jedoch als vermeintliche Antwort erscheinen — dort
// wird deshalb '' übergeben und der leere Fall vom Aufrufer als Fehler behandelt.
export function extractProviderText(provider, data, fallback = '{}') {
  if (provider === 'ollama') return data.message?.content || fallback;
  if (provider === 'gemini') return data.candidates?.[0]?.content?.parts?.[0]?.text || fallback;
  if (provider === 'openai') return data.choices?.[0]?.message?.content || fallback;
  if (provider === 'anthropic') return data.content?.find(b => b.type === 'text')?.text || fallback;
  return typeof data === 'string' ? data : JSON.stringify(data);
}

// Wandelt die Roh-Antwort je nach Modus in das Ergebnis von callLLM um.
function finalizeResponse(provider, data, responseFormat) {
  if (responseFormat !== 'text') return parseRawJSON(extractProviderText(provider, data));
  const text = extractProviderText(provider, data, '').trim();
  if (!text) throw new Error('Die KI hat keine Antwort geliefert.');
  return text;
}

// Verknüpft das feste Timeout mit einem optionalen Abbruch-Signal des Nutzers.
// AbortSignal.any gibt es erst in neueren Browsern — ohne Fallback würde der
// Abbrechen-Knopf sonst die ganze Anfrage sprengen statt sie nur zu beenden.
function requestSignal(timeoutMs, userSignal) {
  const timeout = AbortSignal.timeout(timeoutMs);
  if (!userSignal) return timeout;
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([timeout, userSignal]);
  return userSignal.aborted ? userSignal : timeout;
}

// Baut die Nachrichtenliste für Anbieter im OpenAI-/Ollama-Stil.
// `history`: [{ role: 'user'|'assistant', content }] — ohne den laufenden Turn.
function buildMessages(systemPrompt, history, userContent) {
  return [
    { role: 'system', content: systemPrompt },
    ...history.map(m => ({ role: m.role, content: m.content })),
    { role: 'user', content: userContent }
  ];
}

// Gemini kennt keine System-Rolle in `contents` — der System-Prompt wird wie
// bisher dem ERSTEN Turn vorangestellt. Rollen heißen dort 'user'/'model'.
// Bilder hängen nur am letzten Turn (dem laufenden). Ohne `history` ist das
// Ergebnis identisch zur früheren Ein-Turn-Fassung.
function buildGeminiContents(systemPrompt, history, userPrompt, images) {
  const turns = [...history.map(m => ({ role: m.role, content: m.content })), { role: 'user', content: userPrompt }];
  turns[0] = { ...turns[0], content: `${systemPrompt}\n\nNutzer-Anfrage:\n${turns[0].content}` };
  return turns.map((t, i) => {
    const parts = [{ text: t.content }];
    if (i === turns.length - 1) {
      images.forEach(img => parts.push({ inline_data: { mime_type: img.mimeType, data: img.data } }));
    }
    return { role: t.role === 'assistant' ? 'model' : 'user', parts };
  });
}

// images: [{ mimeType, data }] — data = Base64 ohne "data:"-Prefix
async function fetchClientSideLLM(settings, systemPrompt, userPrompt, images, history, responseFormat, signal) {
  const {
    provider,
    ollamaUrl = 'http://localhost:11434',
    ollamaModel = DEFAULT_OLLAMA_TEXT_MODEL,
    ollamaVisionModel = DEFAULT_OLLAMA_VISION_MODEL,
    apiKey,
    apiModel,
    customBaseUrl
  } = settings;
  const hasImages = images.length > 0;

  if (provider === 'ollama') {
    const messages = buildMessages(systemPrompt, history, userPrompt);
    const userMessage = messages[messages.length - 1];
    if (hasImages) userMessage.images = images.map(i => i.data);
    const payload = {
      model: hasImages ? ollamaVisionModel : ollamaModel,
      messages,
      stream: false
    };
    // Im Chat KEIN format:'json' setzen — der Schlüssel muss ganz fehlen, sonst
    // presst Ollama die Prosa-Antwort in ein JSON-Objekt.
    if (responseFormat !== 'text') payload.format = 'json';
    // Kontext begrenzen (sonst 262k-KV-Cache → CPU statt GPU) — gilt auch für
    // Text-Anfragen mit großem Garderoben-JSON (Größenanalyse, Steckbrief-Ermittlung)
    // und für den Chat (Garderoben-Kontext + Verlauf + Screenshot ≈ 7-9k Token).
    payload.options = { num_ctx: 16384 };
    if (hasImages || responseFormat === 'text') {
      // Thinking-Phase überspringen — Modelle ohne Thinking lehnen das ab,
      // dann einmal ohne "think" erneut versuchen. Im Chat zusätzlich nötig,
      // damit keine <think>-Blöcke im Fließtext landen.
      payload.think = false;
    }
    const doRequest = () => fetch(`${ollamaUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: requestSignal(OLLAMA_TIMEOUT_MS, signal)
    });
    let response = await doRequest();
    if (!response.ok) {
      const errText = await response.text();
      if (payload.think === false && /think/i.test(errText)) {
        delete payload.think;
        response = await doRequest();
      }
      if (!response.ok) throw new Error(`Ollama Server returned status ${response.status}`);
    }
    return finalizeResponse('ollama', await response.json(), responseFormat);
  }

  if (provider === 'gemini') {
    const model = apiModel || 'gemini-1.5-flash';
    const baseUrl = customBaseUrl || 'https://generativelanguage.googleapis.com/v1beta';
    const response = await fetch(`${baseUrl}/models/${model}:generateContent?key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: buildGeminiContents(systemPrompt, history, userPrompt, images),
        generationConfig: responseFormat === 'text' ? {} : { responseMimeType: 'application/json' }
      }),
      signal: requestSignal(CLOUD_TIMEOUT_MS, signal)
    });
    if (!response.ok) throw new Error(`Gemini Server returned status ${response.status}`);
    return finalizeResponse('gemini', await response.json(), responseFormat);
  }

  if (provider === 'openai') {
    const model = apiModel || 'gpt-4o-mini';
    const baseUrl = customBaseUrl || 'https://api.openai.com/v1';
    const userContent = hasImages
      ? [
          { type: 'text', text: userPrompt },
          ...images.map(i => ({ type: 'image_url', image_url: { url: `data:${i.mimeType};base64,${i.data}` } }))
        ]
      : userPrompt;
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        messages: buildMessages(systemPrompt, history, userContent),
        // Im Chat weglassen statt {type:'text'} zu senden — manche
        // OpenAI-kompatiblen Endpunkte lehnen den expliziten Text-Modus ab.
        ...(responseFormat === 'text' ? {} : { response_format: { type: 'json_object' } })
      }),
      signal: requestSignal(CLOUD_TIMEOUT_MS, signal)
    });
    if (!response.ok) throw new Error(`OpenAI Server returned status ${response.status}`);
    return finalizeResponse('openai', await response.json(), responseFormat);
  }

  if (provider === 'anthropic') {
    const model = apiModel || 'claude-3-5-sonnet-20241022';
    const baseUrl = customBaseUrl || 'https://api.anthropic.com/v1';
    const userContent = hasImages
      ? [
          ...images.map(i => ({ type: 'image', source: { type: 'base64', media_type: i.mimeType, data: i.data } })),
          { type: 'text', text: userPrompt }
        ]
      : userPrompt;
    const response = await fetch(`${baseUrl}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model,
        max_tokens: 2048,
        system: systemPrompt,
        // Anthropic verlangt strikte Abwechslung beginnend mit 'user' — dafür
        // sorgt buildChatHistory() in utils/chatSession.js.
        messages: [
          ...history.map(m => ({ role: m.role, content: m.content })),
          { role: 'user', content: userContent }
        ]
      }),
      signal: requestSignal(CLOUD_TIMEOUT_MS, signal)
    });
    if (!response.ok) throw new Error(`Anthropic Server returned status ${response.status}`);
    return finalizeResponse('anthropic', await response.json(), responseFormat);
  }

  throw new Error(`Anbieter '${provider}' wird im Dateimodus nicht direkt unterstützt.`);
}

// Zentrale Einstiegsfunktion. endpoint: 'analyze' (Text), 'extract' (Vision) oder 'chat'.
// responseFormat 'json' → geparstes Objekt (Default), 'text' → Fließtext-String.
// history: bisheriger Gesprächsverlauf [{ role, content }] ohne den laufenden Turn.
// forceVisionModel: hält bei Ollama das Vision-Modell fest, auch wenn dieser Turn
//   kein Bild mitschickt — sonst lädt Ollama mitten im Chat ein anderes Modell nach.
export async function callLLM({
  settings, storageMode, systemPrompt, userPrompt,
  images = [], endpoint = 'analyze',
  history = [], responseFormat = 'json', forceVisionModel = false, signal
}) {
  if (storageMode === 'sqlite') {
    const useVision = images.length > 0 || forceVisionModel;
    const model = settings.provider === 'ollama'
      ? (useVision ? (settings.ollamaVisionModel || DEFAULT_OLLAMA_VISION_MODEL) : settings.ollamaModel)
      : settings.apiModel;

    const data = await api.post(`/api/${endpoint}`, {
      provider: settings.provider,
      model,
      systemPrompt,
      userPrompt,
      images,
      history,
      responseFormat,
      ollamaUrl: settings.ollamaUrl,
      apiKey: settings.apiKey,
      customBaseUrl: settings.customBaseUrl
    }, { signal });

    return finalizeResponse(settings.provider, data, responseFormat);
  }

  const effectiveSettings = forceVisionModel && settings.provider === 'ollama'
    ? { ...settings, ollamaModel: settings.ollamaVisionModel || DEFAULT_OLLAMA_VISION_MODEL }
    : settings;

  return fetchClientSideLLM(effectiveSettings, systemPrompt, userPrompt, images, history, responseFormat, signal);
}

// Listet lokal installierte Ollama-Modelle für das Modell-Dropdown in den Einstellungen.
export async function fetchOllamaModels(storageMode, ollamaUrl) {
  const url = ollamaUrl || 'http://localhost:11434';
  if (storageMode === 'sqlite') {
    const { models } = await api.get(`/api/ollama-models?url=${encodeURIComponent(url)}`);
    return models;
  }
  const response = await fetch(`${url}/api/tags`);
  if (!response.ok) throw new Error(`Ollama-Server antwortete mit Status ${response.status}`);
  const data = await response.json();
  return (data.models || []).map(m => m.name);
}

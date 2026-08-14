// LLM-Proxy für Ollama und Cloud-APIs (Text-Analyse, Vision-Extraktion, Chat).
// Ausgelagert aus server.js. Antwortet immer mit der rohen Provider-Response —
// das Parsing übernimmt der Frontend-Client (src/utils/llm.js).
//
// Spiegelt bewusst die Payload-Logik aus src/utils/llm.js: im Dateimodus ruft der
// Browser die Anbieter direkt auf, im Servermodus läuft es hier durch. Änderungen
// an Payloads müssen IMMER in beiden Dateien passieren.

import { fetch as undiciFetch, Agent } from 'undici';

// Lokale Vision-Modelle können mehrere Minuten bis zum ersten Byte brauchen —
// der undici-Default (300 s Header-Timeout) reißt sonst mitten in der Auswertung ab.
const ollamaAgent = new Agent({ headersTimeout: 600_000, bodyTimeout: 600_000 });

// Cloud-APIs antworten in Sekunden bis wenigen Minuten — hängende Verbindungen
// nach 120 s hart abbrechen (per Umgebungsvariable LLM_CLOUD_TIMEOUT_MS übersteuerbar).
const CLOUD_TIMEOUT_MS = Number(process.env.LLM_CLOUD_TIMEOUT_MS) || 120_000;

const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGES = 8;
// Base64 wächst um Faktor ~1,37 — 14 MB Base64 entsprechen ~10 MB Bilddaten.
const MAX_IMAGE_BASE64_LENGTH = 14 * 1024 * 1024;

// Validiert das images-Array aus dem Request-Body: [{ mimeType, data }]
function validateImages(images) {
  if (images === undefined || images === null) return [];
  if (!Array.isArray(images)) throw new Error('images muss ein Array sein');
  if (images.length > MAX_IMAGES) throw new Error(`Maximal ${MAX_IMAGES} Bilder pro Anfrage`);
  return images.map(img => {
    if (!img || typeof img.data !== 'string' || !img.data) {
      throw new Error('Jedes Bild braucht Base64-Daten (data)');
    }
    if (img.data.length > MAX_IMAGE_BASE64_LENGTH) {
      throw new Error('Bild zu groß (max. ~10 MB)');
    }
    const mimeType = ALLOWED_MIME.includes(img.mimeType) ? img.mimeType : 'image/jpeg';
    return { mimeType, data: img.data };
  });
}

// Baut die Nachrichtenliste für Anbieter im OpenAI-/Ollama-Stil.
function buildMessages(systemPrompt, history, userContent) {
  return [
    { role: 'system', content: systemPrompt },
    ...history.map(m => ({ role: m.role, content: m.content })),
    { role: 'user', content: userContent }
  ];
}

// Gemini kennt keine System-Rolle in `contents` — der System-Prompt wird dem
// ERSTEN Turn vorangestellt, Rollen heißen 'user'/'model', Bilder hängen nur am
// letzten Turn. Ohne `history` identisch zur früheren Ein-Turn-Fassung.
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

const MAX_HISTORY_MESSAGES = 20;
const MAX_HISTORY_MESSAGE_LENGTH = 8000;
const MAX_HISTORY_TOTAL_LENGTH = 60000;

// Validiert den Gesprächsverlauf aus dem Request-Body: [{ role, content }].
// Anthropic verlangt strikte Abwechslung beginnend mit 'user' — wird hier
// durchgesetzt, damit ein fehlerhafter Client einen klaren 400er bekommt statt
// eines undurchsichtigen Provider-Fehlers.
function validateHistory(history) {
  if (history === undefined || history === null) return [];
  if (!Array.isArray(history)) throw new Error('history muss ein Array sein');
  if (history.length > MAX_HISTORY_MESSAGES) {
    throw new Error(`Maximal ${MAX_HISTORY_MESSAGES} Nachrichten im Verlauf`);
  }
  let total = 0;
  return history.map((msg, i) => {
    if (!msg || (msg.role !== 'user' && msg.role !== 'assistant')) {
      throw new Error("Jede Verlaufsnachricht braucht role 'user' oder 'assistant'");
    }
    if (typeof msg.content !== 'string' || !msg.content) {
      throw new Error('Jede Verlaufsnachricht braucht einen nicht-leeren content');
    }
    if (msg.content.length > MAX_HISTORY_MESSAGE_LENGTH) {
      throw new Error(`Verlaufsnachricht zu lang (max. ${MAX_HISTORY_MESSAGE_LENGTH} Zeichen)`);
    }
    const expected = i % 2 === 0 ? 'user' : 'assistant';
    if (msg.role !== expected) {
      throw new Error("Der Verlauf muss mit 'user' beginnen und sich strikt abwechseln");
    }
    total += msg.content.length;
    if (total > MAX_HISTORY_TOTAL_LENGTH) {
      throw new Error(`Verlauf insgesamt zu lang (max. ${MAX_HISTORY_TOTAL_LENGTH} Zeichen)`);
    }
    return { role: msg.role, content: msg.content };
  });
}

async function callProvider({ provider, model, systemPrompt, userPrompt, images, history = [], responseFormat = 'json', ollamaUrl, apiKey, customBaseUrl }) {
  if (provider === 'ollama') {
    const url = ollamaUrl || 'http://localhost:11434';
    const messages = buildMessages(systemPrompt, history, userPrompt);
    const userMessage = messages[messages.length - 1];
    if (images.length > 0) userMessage.images = images.map(i => i.data);

    const payload = {
      model: model || (images.length > 0 ? 'qwen2.5vl:7b' : 'llama3'),
      messages,
      stream: false
    };
    // Im Chat KEIN format:'json' setzen — der Schlüssel muss ganz fehlen, sonst
    // presst Ollama die Prosa-Antwort in ein JSON-Objekt.
    if (responseFormat !== 'text') payload.format = 'json';
    // Begrenzter Kontext: sonst lädt Ollama mit vollem 262k-Kontext (riesiger
    // KV-Cache → läuft auf CPU statt GPU) — gilt auch für große Text-Prompts
    // (Garderoben-JSON bei Größenanalyse/Steckbrief-Ermittlung) und den Chat.
    payload.options = { num_ctx: 16384 };
    if (images.length > 0 || responseFormat === 'text') {
      // Thinking-Modelle (qwen3.5, gemma4) ohne Denkphase antworten lassen. Im
      // Chat zusätzlich nötig, damit keine <think>-Blöcke im Fließtext landen.
      payload.think = false;
    }

    const doRequest = () => undiciFetch(`${url}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      dispatcher: ollamaAgent
    });

    let response = await doRequest();
    if (!response.ok) {
      const errText = await response.text();
      // Modelle ohne Thinking-Support lehnen "think" ab → einmal ohne erneut versuchen.
      if (payload.think === false && /think/i.test(errText)) {
        delete payload.think;
        response = await doRequest();
        if (!response.ok) {
          throw new Error(`Ollama Server returned ${response.status}: ${await response.text()}`);
        }
      } else {
        throw new Error(`Ollama Server returned ${response.status}: ${errText}`);
      }
    }
    return response.json();
  }

  if (provider === 'gemini') {
    const geminiModel = model || 'gemini-1.5-flash';
    const baseUrl = customBaseUrl || 'https://generativelanguage.googleapis.com/v1beta';

    const response = await fetch(`${baseUrl}/models/${geminiModel}:generateContent?key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: buildGeminiContents(systemPrompt, history, userPrompt, images),
        generationConfig: responseFormat === 'text' ? {} : { responseMimeType: 'application/json' }
      }),
      signal: AbortSignal.timeout(CLOUD_TIMEOUT_MS)
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Gemini API returned ${response.status}: ${errText}`);
    }
    return response.json();
  }

  if (provider === 'openai') {
    const openAiModel = model || 'gpt-4o-mini';
    const baseUrl = customBaseUrl || 'https://api.openai.com/v1';
    const userContent = images.length > 0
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
        model: openAiModel,
        messages: buildMessages(systemPrompt, history, userContent),
        // Im Chat weglassen statt {type:'text'} zu senden — manche
        // OpenAI-kompatiblen Endpunkte lehnen den expliziten Text-Modus ab.
        ...(responseFormat === 'text' ? {} : { response_format: { type: 'json_object' } })
      }),
      signal: AbortSignal.timeout(CLOUD_TIMEOUT_MS)
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`OpenAI API returned ${response.status}: ${errText}`);
    }
    return response.json();
  }

  if (provider === 'anthropic') {
    const claudeModel = model || 'claude-3-5-sonnet-20241022';
    const baseUrl = customBaseUrl || 'https://api.anthropic.com/v1';
    const userContent = images.length > 0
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
        model: claudeModel,
        max_tokens: 2048,
        system: systemPrompt,
        // Anthropic verlangt strikte Abwechslung beginnend mit 'user' — dafür
        // sorgt buildChatHistory() in src/utils/chatSession.js.
        messages: [
          ...history.map(m => ({ role: m.role, content: m.content })),
          { role: 'user', content: userContent }
        ]
      }),
      signal: AbortSignal.timeout(CLOUD_TIMEOUT_MS)
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Anthropic API returned ${response.status}: ${errText}`);
    }
    return response.json();
  }

  throw new Error(`Unbekannter Anbieter: ${provider}`);
}

// Express-Handler für POST /api/analyze, /api/extract und /api/chat
export async function handleLLMRequest(req, res) {
  let images;
  let history;
  let responseFormat;
  try {
    const { provider, systemPrompt, userPrompt } = req.body || {};
    if (!provider) return res.status(400).json({ error: 'provider fehlt' });
    if (typeof systemPrompt !== 'string' || typeof userPrompt !== 'string') {
      return res.status(400).json({ error: 'systemPrompt und userPrompt müssen Strings sein' });
    }

    // Ungültige Eingaben sind Client-Fehler (400), nicht Serverfehler (500) —
    // deshalb getrennt vom eigentlichen Provider-Aufruf validieren.
    images = validateImages(req.body.images);
    history = validateHistory(req.body.history);
    responseFormat = req.body.responseFormat === 'text' ? 'text' : 'json';
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }

  try {
    const kind = responseFormat === 'text' ? 'chat' : (images.length > 0 ? 'vision' : 'text');
    console.log(`Forwarding ${kind} request to ${req.body.provider} proxy...`);

    const data = await callProvider({ ...req.body, images, history, responseFormat });
    res.json(data);
  } catch (error) {
    console.error('API-Proxy-Fehler:', error);
    res.status(500).json({ error: error.message });
  }
}

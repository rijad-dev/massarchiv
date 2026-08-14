import { describe, it, expect, vi, afterEach } from 'vitest';
import { parseRawJSON, extractProviderText, callLLM } from '../src/utils/llm.js';

describe('parseRawJSON', () => {
  it('parst sauberes JSON', () => {
    expect(parseRawJSON('{"a": 1}')).toEqual({ a: 1 });
  });

  it('entfernt Markdown-Codeblöcke', () => {
    expect(parseRawJSON('```json\n{"a": 1}\n```')).toEqual({ a: 1 });
  });

  it('extrahiert das erste balancierte Objekt aus umgebendem Text', () => {
    expect(parseRawJSON('Hier das Ergebnis: {"groesse": "L"} — viel Erfolg!')).toEqual({ groesse: 'L' });
  });

  it('übersteht überzählige Schlusszeichen nach dem Objekt', () => {
    expect(parseRawJSON('{"a": {"b": 2}}}')).toEqual({ a: { b: 2 } });
  });

  it('ignoriert geschweifte Klammern innerhalb von Strings', () => {
    expect(parseRawJSON('{"text": "ein } zeichen"} nachlauf')).toEqual({ text: 'ein } zeichen' });
  });

  it('wirft bei Text ohne JSON', () => {
    expect(() => parseRawJSON('kein json hier')).toThrow('Keine JSON-Antwort erkennbar');
  });

  it('wirft bei unvollständigem JSON', () => {
    expect(() => parseRawJSON('{"a": 1')).toThrow('Unvollständige JSON-Antwort');
  });
});

describe('extractProviderText', () => {
  it('liest die Antwortformate aller vier Provider', () => {
    expect(extractProviderText('ollama', { message: { content: 'x' } })).toBe('x');
    expect(
      extractProviderText('gemini', { candidates: [{ content: { parts: [{ text: 'x' }] } }] })
    ).toBe('x');
    expect(extractProviderText('openai', { choices: [{ message: { content: 'x' } }] })).toBe('x');
    expect(
      extractProviderText('anthropic', { content: [{ type: 'text', text: 'x' }] })
    ).toBe('x');
  });

  it('fällt bei leeren Antworten auf "{}" zurück', () => {
    expect(extractProviderText('ollama', {})).toBe('{}');
    expect(extractProviderText('openai', { choices: [] })).toBe('{}');
  });

  it('erlaubt einen eigenen Fallback (Chat nutzt "" statt "{}")', () => {
    expect(extractProviderText('ollama', {}, '')).toBe('');
    expect(extractProviderText('anthropic', { content: [] }, '')).toBe('');
  });

  it('stringifiziert unbekannte Provider-Antworten', () => {
    expect(extractProviderText('sonstwas', { a: 1 })).toBe('{"a":1}');
    expect(extractProviderText('sonstwas', 'roh')).toBe('roh');
  });
});

describe('Cloud-Timeout', () => {
  afterEach(() => vi.unstubAllGlobals());

  // Antwortformen der drei Cloud-Provider, jeweils mit gültigem JSON-Payload
  const shaped = {
    gemini: { candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] },
    openai: { choices: [{ message: { content: '{"ok":true}' } }] },
    anthropic: { content: [{ type: 'text', text: '{"ok":true}' }] }
  };

  for (const provider of ['gemini', 'openai', 'anthropic']) {
    it(`bricht hängende ${provider}-Requests per AbortSignal ab`, async () => {
      const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => shaped[provider] });
      vi.stubGlobal('fetch', fetchMock);

      const result = await callLLM({
        settings: { provider, apiKey: 'test-key' },
        storageMode: 'local',
        systemPrompt: 's',
        userPrompt: 'u'
      });

      expect(result).toEqual({ ok: true });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
    });
  }
});

// Der Chat hat callLLM um `history` und `responseFormat` erweitert. Diese Tests
// halten fest, dass die Defaults die Payloads der Analyse/Extraktion UNVERÄNDERT
// lassen — sonst bräche der Chat still die Größenempfehlung.
describe('Payload-Aufbau (Rückwärtskompatibilität + Chat)', () => {
  afterEach(() => vi.unstubAllGlobals());

  const jsonReply = {
    ollama: { message: { content: '{"ok":true}' } },
    gemini: { candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] },
    openai: { choices: [{ message: { content: '{"ok":true}' } }] },
    anthropic: { content: [{ type: 'text', text: '{"ok":true}' }] }
  };

  // Führt callLLM im Dateimodus aus und gibt den gesendeten Request-Body zurück.
  async function capture(provider, overrides = {}, reply = jsonReply[provider]) {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => reply });
    vi.stubGlobal('fetch', fetchMock);
    const result = await callLLM({
      settings: { provider, apiKey: 'k', ollamaModel: 'text-model', ollamaVisionModel: 'vision-model' },
      storageMode: 'local',
      systemPrompt: 's',
      userPrompt: 'u',
      ...overrides
    });
    return { body: JSON.parse(fetchMock.mock.calls[0][1].body), result, fetchMock };
  }

  const IMAGES = [{ mimeType: 'image/jpeg', data: 'AAAA' }];
  const HISTORY = [
    { role: 'user', content: 'frage 1' },
    { role: 'assistant', content: 'antwort 1' }
  ];

  describe('ollama', () => {
    it('behält im JSON-Modus die bisherige Payload bei', async () => {
      const { body } = await capture('ollama');
      expect(body).toEqual({
        model: 'text-model',
        messages: [
          { role: 'system', content: 's' },
          { role: 'user', content: 'u' }
        ],
        stream: false,
        format: 'json',
        options: { num_ctx: 16384 }
      });
      // Ohne Bilder darf "think" gar nicht erst gesetzt sein
      expect('think' in body).toBe(false);
    });

    it('setzt mit Bildern Vision-Modell und think:false', async () => {
      const { body } = await capture('ollama', { images: IMAGES, endpoint: 'extract' });
      expect(body.model).toBe('vision-model');
      expect(body.think).toBe(false);
      expect(body.messages[1].images).toEqual(['AAAA']);
    });

    it('lässt "format" im Textmodus vollständig weg', async () => {
      const { body } = await capture('ollama', { responseFormat: 'text' }, { message: { content: 'Hallo!' } });
      expect('format' in body).toBe(false);
      expect(body.think).toBe(false);
      expect(body.options).toEqual({ num_ctx: 16384 });
    });

    it('reiht den Verlauf zwischen System- und aktueller Nachricht ein', async () => {
      const { body } = await capture(
        'ollama',
        { history: HISTORY, responseFormat: 'text' },
        { message: { content: 'Hallo!' } }
      );
      expect(body.messages).toEqual([
        { role: 'system', content: 's' },
        { role: 'user', content: 'frage 1' },
        { role: 'assistant', content: 'antwort 1' },
        { role: 'user', content: 'u' }
      ]);
    });

    it('hält per forceVisionModel das Vision-Modell auch ohne Bild', async () => {
      const { body } = await capture(
        'ollama',
        { forceVisionModel: true, responseFormat: 'text' },
        { message: { content: 'Hallo!' } }
      );
      expect(body.model).toBe('vision-model');
    });
  });

  describe('openai', () => {
    it('sendet response_format nur im JSON-Modus', async () => {
      const { body } = await capture('openai');
      expect(body.response_format).toEqual({ type: 'json_object' });
    });

    it('lässt response_format im Textmodus weg', async () => {
      const { body } = await capture('openai', { responseFormat: 'text' }, { choices: [{ message: { content: 'Hallo!' } }] });
      expect('response_format' in body).toBe(false);
      expect(body.messages).toEqual([
        { role: 'system', content: 's' },
        { role: 'user', content: 'u' }
      ]);
    });
  });

  describe('gemini', () => {
    it('bleibt ohne Verlauf identisch zur bisherigen Ein-Turn-Fassung', async () => {
      const { body } = await capture('gemini');
      expect(body.contents).toEqual([
        { role: 'user', parts: [{ text: 's\n\nNutzer-Anfrage:\nu' }] }
      ]);
      expect(body.generationConfig).toEqual({ responseMimeType: 'application/json' });
    });

    it('mappt assistant→model und klebt den System-Prompt an den ersten Turn', async () => {
      const { body } = await capture(
        'gemini',
        { history: HISTORY, responseFormat: 'text', images: IMAGES },
        { candidates: [{ content: { parts: [{ text: 'Hallo!' }] } }] }
      );
      expect(body.contents).toEqual([
        { role: 'user', parts: [{ text: 's\n\nNutzer-Anfrage:\nfrage 1' }] },
        { role: 'model', parts: [{ text: 'antwort 1' }] },
        {
          role: 'user',
          parts: [{ text: 'u' }, { inline_data: { mime_type: 'image/jpeg', data: 'AAAA' } }]
        }
      ]);
      expect(body.generationConfig).toEqual({});
    });
  });

  describe('anthropic', () => {
    it('lässt system und max_tokens unangetastet und stellt den Verlauf voran', async () => {
      const { body } = await capture(
        'anthropic',
        { history: HISTORY, responseFormat: 'text' },
        { content: [{ type: 'text', text: 'Hallo!' }] }
      );
      expect(body.system).toBe('s');
      expect(body.max_tokens).toBe(2048);
      expect(body.messages).toEqual([
        { role: 'user', content: 'frage 1' },
        { role: 'assistant', content: 'antwort 1' },
        { role: 'user', content: 'u' }
      ]);
    });
  });

  describe('Textmodus-Rückgabe', () => {
    it('liefert den Rohtext statt eines geparsten Objekts', async () => {
      const { result } = await capture('ollama', { responseFormat: 'text' }, { message: { content: '  Passt dir gut.  ' } });
      expect(result).toBe('Passt dir gut.');
    });

    it('wirft bei leerer Antwort statt "{}" zurückzugeben', async () => {
      await expect(capture('ollama', { responseFormat: 'text' }, {})).rejects.toThrow(
        'Die KI hat keine Antwort geliefert.'
      );
    });
  });
});

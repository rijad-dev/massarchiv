import { describe, it, expect } from 'vitest';
import { describeModel, catalogModels, rankModels, centsPerItem, isUsefulModel, CATALOG_DATE } from '../../shared/llm-catalog.js';
import { DEFAULT_MODELS } from '../../shared/llm-models.js';

const NOW = Date.parse('2026-12-12T12:00:00.000Z');

describe('Einstufung der Modelle fürs Auslesen', () => {
  it('empfiehlt die kleinen aktuellen Modelle und nennt Kosten pro Teil', () => {
    const luna = describeModel('openai', 'gpt-6-luna', { now: NOW });
    expect(luna).toMatchObject({ tier: 'empfohlen', vision: true, price: { input: 0.1, output: 0.5 } });
    expect(luna.cents).toBeLessThan(0.5);
    expect(describeModel('anthropic', 'claude-haiku-5-5', { now: NOW }).tier).toBe('empfohlen');
    expect(describeModel('gemini', 'gemini-3.5-flash-lite', { now: NOW }).tier).toBe('empfohlen');
  });

  it('nennt stärkere Modelle Reserve und Spitzenmodelle unnötig teuer', () => {
    expect(describeModel('openai', 'gpt-6.1-terra', { now: NOW }).tier).toBe('reserve');
    expect(describeModel('anthropic', 'claude-sonnet-5-5', { now: NOW }).tier).toBe('reserve');
    expect(describeModel('openai', 'gpt-6.3-astra', { now: NOW }).tier).toBe('teuer');
    expect(describeModel('openai', 'gpt-5.5-pro', { now: NOW }).tier).toBe('teuer');
    expect(describeModel('anthropic', 'claude-opus-5-5', { now: NOW }).tier).toBe('teuer');
    expect(describeModel('anthropic', 'claude-fable-5-2', { now: NOW }).tier).toBe('teuer');
    expect(describeModel('gemini', 'gemini-4-carbon', { now: NOW }).tier).toBe('teuer');
  });

  it('warnt vor Modellen, die bald oder schon abgeschaltet sind', () => {
    expect(describeModel('openai', 'gpt-4o-mini', { now: NOW })).toMatchObject({ shutdown: '2027-01-14' });
    expect(describeModel('openai', 'gpt-5-mini', { now: NOW })).toMatchObject({ tier: 'abgeschaltet' });
    expect(describeModel('openai', 'gpt-5-mini', { now: NOW, shutdownDate: null }).tier).toBe('abgeschaltet');
  });

  it('kennt Ollama-Modelle mit und ohne Bildverständnis', () => {
    expect(describeModel('ollama', 'qwen2.5vl:7b', { now: NOW })).toMatchObject({ tier: 'lokal', vision: true, cents: 0 });
    expect(describeModel('ollama', 'llama3.1:8b', { now: NOW })).toMatchObject({ tier: 'ohne-bilder', vision: false });
  });

  it('lässt Unbekanntes ohne Einstufung, aber auswählbar', () => {
    expect(describeModel('openai', 'gpt-7-nova', { now: NOW })).toMatchObject({ tier: 'weitere', price: null, cents: null });
  });

  it('filtert Modelle, die fürs Auslesen nichts taugen', () => {
    for (const id of ['text-embedding-3-large', 'gpt-realtime', 'gpt-image-2', 'tts-1', 'whisper-1', 'gpt-4o-transcribe', 'omni-moderation-latest', 'gemini-3.1-flash-image', 'gemini-embedding-001', 'gemini-3.8-live']) {
      expect(isUsefulModel(id), id).toBe(false);
    }
    expect(isUsefulModel('gpt-6-luna')).toBe(true);
  });

  it('sortiert Empfohlenes nach oben, Abgeschaltetes nach unten', () => {
    const ranked = rankModels('openai', ['gpt-6.3-astra', 'gpt-5-mini', 'gpt-6-luna', 'gpt-6.1-terra', 'gpt-7-nova'], { now: NOW });
    expect(ranked.map((m) => m.id)).toEqual(['gpt-6-luna', 'gpt-6.1-terra', 'gpt-6.3-astra', 'gpt-7-nova', 'gpt-5-mini']);
  });

  it('rechnet Kosten aus Token-Preisen', () => {
    expect(centsPerItem({ input: 1, output: 5 })).toBeCloseTo(1.2, 5);
    expect(centsPerItem(null)).toBeNull();
  });

  it('bringt einen Katalog je Anbieter mit, mit Stand-Datum', () => {
    expect(catalogModels('openai', { now: NOW }).some((m) => m.id === 'gpt-6-luna')).toBe(true);
    expect(CATALOG_DATE).toBe('2026-12-12');
  });

  it('nutzt als Standard die empfohlenen, noch laufenden Modelle', () => {
    expect(DEFAULT_MODELS.openai).toBe('gpt-6-luna');
    expect(DEFAULT_MODELS.gemini).toBe('gemini-3.5-flash-lite');
  });
});

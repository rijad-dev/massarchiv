import { describe, it, expect } from 'vitest';
import { AGENTS, DEFAULT_AGENT, agentById, allowsFraming } from '../../shared/agents.js';
import { validateAppSettings } from '../../shared/schema.js';

const headers = (map) => (name) => map[name.toLowerCase()] ?? null;

describe('Versandrechner der Agenten', () => {
  it('führt nur feste https-Adressen, KakoBuy ist Standard', () => {
    expect(DEFAULT_AGENT).toBe('kakobuy');
    expect(agentById('kakobuy').url).toBe('https://www.kakobuy.com/tools/estimate');
    expect(new Set(AGENTS.map((a) => a.id)).size).toBe(AGENTS.length);
    for (const a of AGENTS) expect(new URL(a.url).protocol).toBe('https:');
    expect(agentById('gibtsnicht')).toBeNull();
  });

  it('erkennt, ob eine Seite das Einbetten erlaubt', () => {
    expect(allowsFraming(headers({}))).toBe(true);
    expect(allowsFraming(headers({ 'x-frame-options': 'DENY' }))).toBe(false);
    expect(allowsFraming(headers({ 'x-frame-options': 'sameorigin' }))).toBe(false);
    expect(allowsFraming(headers({ 'content-security-policy': "default-src 'self'; frame-ancestors 'self' https://x.example" }))).toBe(false);
    expect(allowsFraming(headers({ 'content-security-policy': "frame-ancestors 'none'" }))).toBe(false);
    expect(allowsFraming(headers({ 'content-security-policy': 'frame-ancestors *' }))).toBe(true);
    expect(allowsFraming(headers({ 'content-security-policy': "default-src 'self'; img-src *" }))).toBe(true);
  });

  it('prüft Standard-Agent und Paketmaße in den Einstellungen', () => {
    expect(validateAppSettings({ haul: { agent: 'kakobuy', box: { length: 35, width: 25, height: 10 } } }).ok).toBe(true);
    expect(validateAppSettings({ haul: { agent: 'acbuy', box: null } }).ok).toBe(true);
    for (const haul of [
      { agent: 'jadeship' },
      { agent: 5 },
      { box: { length: 0, width: 25, height: 10 } },
      { box: { length: 35, width: 201, height: 10 } },
      { box: { length: 35, width: 25, height: 1.5 } },
      { box: { length: '35', width: 25, height: 10 } },
      { box: 'gross' },
    ]) expect(validateAppSettings({ haul }).ok, JSON.stringify(haul)).toBe(false);
  });
});

import { describe, it, expect } from 'vitest';
import { wishStatus, dismissEntry, restoreEntry, isImporting, DISMISS_REASONS } from '../../shared/wishlist.js';
import { validateHistoryEntry } from '../../shared/schema.js';

const base = { id: 'w1', date: '2026-12-12T10:00:00.000Z', category: 'Hose / Jeans', brand: '', name: 'Cargo' };

describe('Status der Wunschliste', () => {
  it('behandelt Einträge ohne Status als Wunsch', () => {
    expect(wishStatus(base)).toBe('wunsch');
  });

  it('sortiert mit gültigen Gründen aus und holt zurück', () => {
    const d = dismissEntry(base, ['zu-lang', 'unbekannt'], ' zu lang ', '2026-12-12T11:00:00.000Z');
    expect(d.status).toBe('aussortiert');
    expect(d.dismissed).toEqual({ at: '2026-12-12T11:00:00.000Z', reasons: ['zu-lang'], note: 'zu lang' });
    const r = restoreEntry(d);
    expect(wishStatus(r)).toBe('wunsch');
    expect(r.dismissed).toBeNull();
  });

  it('hat für jeden Grund eine Beschriftung', () => {
    expect(Object.keys(DISMISS_REASONS)).toEqual(['zu-eng', 'zu-weit', 'zu-kurz', 'zu-lang', 'gefaellt-nicht']);
  });

  it('erkennt ein laufendes Auslesen', () => {
    expect(isImporting({ ...base, import: { state: 'ki' } })).toBe(true);
    expect(isImporting({ ...base, import: { state: 'fertig' } })).toBe(false);
    expect(isImporting(base)).toBe(false);
  });
});

describe('Prüfung der Wunschliste-Felder', () => {
  const full = {
    ...base,
    status: 'aussortiert',
    dismissed: { at: base.date, reasons: ['zu-eng'], note: '' },
    source: {
      kind: 'yupoo',
      url: 'https://nordlicht.x.yupoo.com/albums/123?uid=1',
      seller: 'nordlicht',
      albumId: '123',
      title: '¥229 Cargo',
      description: 'Text',
      photoUrls: ['https://photo.yupoo.com/nordlicht/abc/medium.jpg'],
    },
    import: { state: 'fertig', aiAt: base.date, provider: 'openai', model: 'gpt-6-luna' },
  };

  it('nimmt Status, Gründe, Quelle und Auslese-Stand an', () => {
    expect(validateHistoryEntry(full)).toEqual({ ok: true, errors: [] });
  });

  it('lehnt unbekannten Status, Grund und Stand ab', () => {
    expect(validateHistoryEntry({ ...base, status: 'weg' }).ok).toBe(false);
    expect(validateHistoryEntry({ ...base, dismissed: { at: base.date, reasons: ['hässlich'] } }).ok).toBe(false);
    expect(validateHistoryEntry({ ...base, import: { state: 'irgendwas' } }).ok).toBe(false);
  });

  it('lehnt Quell-Fotos außerhalb von Yupoo ab', () => {
    const e = { ...full, source: { ...full.source, photoUrls: ['https://evil.example/x.jpg'] } };
    expect(validateHistoryEntry(e).ok).toBe(false);
  });

  it('lehnt eine Album-Nummer ab, die keine Zahl ist', () => {
    const e = { ...full, source: { ...full.source, albumId: '12a' } };
    expect(validateHistoryEntry(e).ok).toBe(false);
  });

  it('nimmt Seiten der Browser-Erweiterung mit eigenen Uploads und Vorschauen', () => {
    const source = { kind: 'seite', url: 'https://www.kakobuy.com/item/details?url=x', title: 'Jeans', description: 'Text', photoUrls: [] };
    const images = [{ url: '/uploads/a1.jpg', thumb: '/uploads/a2.jpg', kind: 'sonstiges', group: 'galerie' }];
    expect(validateHistoryEntry({ ...full, source, images }).ok).toBe(true);
    expect(validateHistoryEntry({ ...full, source: { ...source, photoUrls: ['https://photo.yupoo.com/x/a/big.jpg'] } }).ok).toBe(false);
    expect(validateHistoryEntry({ ...full, source, images: [{ ...images[0], thumb: 'https://evil.example/x.jpg' }] }).ok).toBe(false);
  });

  it('nimmt Weidian als Quelle, aber nur mit Fotos vom Weidian-Bildserver', () => {
    const source = { kind: 'weidian', url: 'https://weidian.com/item.html?itemID=1234567890', itemId: '1234567890', title: 'Jeans', description: '', photoUrls: ['https://si.geilicdn.com/pcitem1-a_3333_3333.jpg'] };
    expect(validateHistoryEntry({ ...full, source }).ok).toBe(true);
    expect(validateHistoryEntry({ ...full, source: { ...source, photoUrls: ['https://photo.yupoo.com/x/a/big.jpg'] } }).ok).toBe(false);
    expect(validateHistoryEntry({ ...full, source: { ...source, itemId: '12a' } }).ok).toBe(false);
    expect(validateHistoryEntry({ ...full, source: { ...source, kind: 'irgendwo' } }).ok).toBe(false);
  });
});

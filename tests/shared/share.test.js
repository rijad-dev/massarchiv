import { describe, it, expect } from 'vitest';
import { sellerItem, productItem, setMany, selectionState, shareFileName } from '../../shared/share.js';
import { validateSeller, validateHistoryEntry, validateAppSettings } from '../../shared/schema.js';

const seller = { id: 's1', kind: 'yupoo', url: 'https://nordlicht.x.yupoo.com/', host: 'nordlicht.x.yupoo.com', name: 'Nordlicht', tags: ['Jacken'], note: 'privat', favorite: true, lastOpenedAt: '2026-12-01T10:00:00.000Z' };
const wish = { id: 'w1', date: '2026-12-01T10:00:00.000Z', category: 'Hoodie / Pullover', brand: 'Marke', name: 'Hoodie', productNote: 'privat', links: ['https://weidian.com/item.html?itemID=1234567890'] };

describe('Was geteilt wird', () => {
  it('gibt beim Seller nur Name, Link, Schlagworte und Info heraus, nie die Notiz', () => {
    const item = sellerItem(seller, { info: ' Fällt klein aus ', tags: true });
    expect(item).toEqual({ name: 'Nordlicht', url: seller.url, meta: 'Jacken', info: 'Fällt klein aus' });
    expect(sellerItem(seller, { info: '', tags: false })).toEqual({ name: 'Nordlicht', url: seller.url, meta: '', info: '' });
    expect(JSON.stringify(sellerItem(seller, {}))).not.toContain('privat');
  });

  it('gibt Produkte nur mit eigenem Affiliate-Link heraus', () => {
    const item = productItem(wish, { code: 'ab12c', info: 'Größe M', price: '¥229', image: 'data:image/webp;base64,AA' });
    expect(item).toMatchObject({ name: 'Hoodie', meta: 'Marke · ¥229', info: 'Größe M', image: 'data:image/webp;base64,AA' });
    expect(item.url).toContain('affcode=ab12c');
    expect(JSON.stringify(item)).not.toContain('privat');
    expect(productItem(wish, { code: '' })).toBeNull();
    expect(productItem({ ...wish, links: [] }, { code: 'ab12c' })).toBeNull();
  });
});

describe('Auswahl', () => {
  it('wählt nur die sichtbaren an oder ab, der Rest bleibt', () => {
    const start = new Set(['a', 'x']);
    expect([...setMany(start, ['a', 'b'], true)].sort()).toEqual(['a', 'b', 'x']);
    expect([...setMany(start, ['a', 'b'], false)]).toEqual(['x']);
    expect([...start]).toEqual(['a', 'x']);
  });

  it('kennt alle, manche und keine', () => {
    expect(selectionState(new Set(['a', 'b']), ['a', 'b'])).toBe('alle');
    expect(selectionState(new Set(['a']), ['a', 'b'])).toBe('manche');
    expect(selectionState(new Set(['x']), ['a', 'b'])).toBe('keine');
    expect(selectionState(new Set(), [])).toBe('keine');
  });
});

describe('Dateiname', () => {
  it('macht aus dem Titel einen sicheren Namen', () => {
    expect(shareFileName('Meine Größten Seller!')).toBe('meine-groessten-seller.html');
    expect(shareFileName('../../etc')).toBe('etc.html');
    expect(shareFileName('  ')).toBe('massarchiv.html');
  });
});

describe('Schema', () => {
  it('prüft die Info zum Teilen', () => {
    expect(validateSeller({ ...seller, shareNote: 'x'.repeat(500) }).ok).toBe(true);
    expect(validateSeller({ ...seller, shareNote: 'x'.repeat(501) }).ok).toBe(false);
    expect(validateHistoryEntry({ ...wish, shareNote: 'ok' }).ok).toBe(true);
    expect(validateHistoryEntry({ ...wish, shareNote: 5 }).ok).toBe(false);
  });

  it('prüft Affiliate-Code und Einladungslink', () => {
    const ok = (share) => validateAppSettings({ share }).ok;
    expect(ok({ affCode: 'ab12c', inviteUrl: 'https://www.kakobuy.com/register?affcode=ab12c' })).toBe(true);
    expect(ok({ affCode: '', inviteUrl: '' })).toBe(true);
    expect(ok({ affCode: 'a&b=c' })).toBe(false);
    expect(ok({ inviteUrl: 'javascript:alert(1)' })).toBe(false);
    expect(ok('x')).toBe(false);
  });
});

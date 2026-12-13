import { describe, it, expect } from 'vitest';
import { canvasPhotos, readPhotoClick } from '../../src/features/sellers/canvasPhoto.js';

const P = (k) => `https://photo.yupoo.com/nordlicht/${k.repeat(10)}/big.jpg`;
const frame = { x: 16, y: 80, w: 1000, h: 700 };

describe('Fotos aus der Leinwand', () => {
  it('nimmt nur echte Yupoo-Fotoadressen und höchstens 80', () => {
    const meta = { photos: [P('a'), 'https://evil.example/x.jpg', 42, P('b'), ...Array.from({ length: 100 }, (_, i) => P(String(i % 10)))] };
    const list = canvasPhotos(meta);
    expect(list[0]).toBe(P('a'));
    expect(list[1]).toBe(P('b'));
    expect(list).toHaveLength(80);
    expect(canvasPhotos({})).toEqual([]);
    expect(canvasPhotos({ photos: 'nein' })).toEqual([]);
  });

  it('übersetzt einen gültigen Klick in Bildnummer und Bildschirm-Rechteck', () => {
    const click = readPhotoClick({ type: 'photo', index: 1, rect: { x: 100, y: 50, w: 200, h: 250 } }, [P('a'), P('b')], frame);
    expect(click).toEqual({ index: 1, rect: { x: 116, y: 130, w: 200, h: 250 } });
  });

  it('verwirft falsche Nummern, kaputte Rechtecke und fremde Nachrichten', () => {
    const photos = [P('a')];
    const ok = { x: 1, y: 1, w: 10, h: 10 };
    expect(readPhotoClick({ type: 'photo', index: 1, rect: ok }, photos, frame)).toBeNull();
    expect(readPhotoClick({ type: 'photo', index: -1, rect: ok }, photos, frame)).toBeNull();
    expect(readPhotoClick({ type: 'photo', index: 0.5, rect: ok }, photos, frame)).toBeNull();
    expect(readPhotoClick({ type: 'photo', index: '0', rect: ok }, photos, frame)).toBeNull();
    expect(readPhotoClick({ type: 'photo', index: 0, rect: { x: 1, y: 1, w: 0, h: 10 } }, photos, frame)).toBeNull();
    expect(readPhotoClick({ type: 'photo', index: 0, rect: { x: NaN, y: 1, w: 10, h: 10 } }, photos, frame)).toBeNull();
    expect(readPhotoClick({ type: 'photo', index: 0, rect: null }, photos, frame)).toBeNull();
    expect(readPhotoClick({ type: 'page', index: 0, rect: ok }, photos, frame)).toBeNull();
  });

  it('hält das Startrechteck im sichtbaren Fenster', () => {
    const click = readPhotoClick({ type: 'photo', index: 0, rect: { x: -500, y: 600, w: 300, h: 400 } }, [P('a')], frame);
    expect(click.rect.x).toBeGreaterThanOrEqual(frame.x);
    expect(click.rect.y + click.rect.h).toBeLessThanOrEqual(frame.y + frame.h);
    expect(click.rect.w).toBeGreaterThan(0);
  });
});

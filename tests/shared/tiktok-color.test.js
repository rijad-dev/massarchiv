import { describe, it, expect } from 'vitest';
import { hexToOklab, oklchToHex, deltaE, contrastWithWhite, colorCandidates, colorName, pickColor } from '../../shared/tiktok/color.js';

// Fester Zufall, damit die Folgen reproduzierbar sind.
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const chroma = (hex) => {
  const { a, b } = hexToOklab(hex);
  return Math.hypot(a, b);
};
const hue = (hex) => {
  const { a, b } = hexToOklab(hex);
  return ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
};

describe('Farbräume', () => {
  it('rechnet Weiß und Rot richtig nach OKLab', () => {
    const white = hexToOklab('#ffffff');
    expect(white.L).toBeCloseTo(1, 3);
    expect(Math.abs(white.a) + Math.abs(white.b)).toBeLessThan(0.001);
    const red = hexToOklab('#ff0000');
    expect(red.L).toBeCloseTo(0.628, 2);
    expect(chroma('#ff0000')).toBeCloseTo(0.2577, 2);
  });

  it('kommt aus OKLCH auf dieselbe Farbe zurück', () => {
    expect(oklchToHex(0.627955, 0.257683, 29.2339)).toBe('#ff0000');
  });

  it('misst den Abstand zweier Farben', () => {
    expect(deltaE('#123456', '#123456')).toBe(0);
    expect(deltaE('#ff0000', '#0000ff')).toBeGreaterThan(0.3);
  });

  it('rechnet den Kontrast zu Weiß wie WCAG', () => {
    expect(contrastWithWhite('#000000')).toBeCloseTo(21, 0);
    expect(contrastWithWhite('#ffffff')).toBeCloseTo(1, 3);
  });
});

describe('Kandidaten fürs Cover', () => {
  const list = colorCandidates();

  it('sind viele, satt und heben den weißen Kasten ab', () => {
    expect(list.length).toBeGreaterThan(500);
    for (const c of list) {
      expect(c.hex).toMatch(/^#[0-9a-f]{6}$/);
      expect(chroma(c.hex)).toBeGreaterThanOrEqual(0.12);
      expect(contrastWithWhite(c.hex)).toBeGreaterThanOrEqual(1.45);
    }
  });

  it('lassen Braun und Oliv weg', () => {
    for (const c of list) {
      const h = hue(c.hex);
      if (h >= 50 && h <= 110) expect(hexToOklab(c.hex).L).toBeGreaterThanOrEqual(0.7);
    }
  });

  it('enthalten ein kräftiges Kobaltblau wie im Beispiel', () => {
    const cobalt = list.filter((c) => hue(c.hex) > 255 && hue(c.hex) < 275 && hexToOklab(c.hex).L < 0.5);
    expect(cobalt.length).toBeGreaterThan(0);
    expect(colorName(cobalt[0].h)).toBe('Kobalt');
  });

  it('sind alle verschieden', () => {
    expect(new Set(list.map((c) => c.hex)).size).toBe(list.length);
  });
});

describe('Farbe für den nächsten Post', () => {
  it('nimmt ohne Vorgeschichte einen Kandidaten und benennt ihn', () => {
    const c = pickColor({ used: [], random: seeded(1) });
    expect(colorCandidates().some((k) => k.hex === c.hex)).toBe(true);
    expect(typeof c.name).toBe('string');
    expect(c.name.length).toBeGreaterThan(2);
    expect(c.tier).toBe(0);
  });

  it('hält die strengen Abstände rund 200 Posts lang', () => {
    const random = seeded(42);
    const used = [];
    for (let i = 0; i < 200; i++) {
      const c = pickColor({ used, random });
      expect(c.tier).toBe(0);
      for (const prev of used.slice(-20)) expect(deltaE(c.hex, prev)).toBeGreaterThanOrEqual(0.08);
      for (const prev of used) expect(deltaE(c.hex, prev)).toBeGreaterThanOrEqual(0.025);
      used.push(c.hex);
    }
  });

  it('wiederholt über 600 Posts keine Farbe und bleibt auch gelockert klar anders als die letzten 20', () => {
    const random = seeded(5);
    const used = [];
    const minRecent = [0.08, 0.05, 0.03];
    for (let i = 0; i < 600; i++) {
      const c = pickColor({ used, random });
      expect(used).not.toContain(c.hex);
      expect(c.tier).toBeLessThan(3);
      for (const prev of used.slice(-20)) expect(deltaE(c.hex, prev)).toBeGreaterThanOrEqual(minRecent[c.tier]);
      used.push(c.hex);
    }
  }, 60_000);

  it('zeigt beim Würfeln nie eine schon gezeigte Farbe und bleibt deutlich anders', () => {
    const random = seeded(7);
    const shown = [];
    for (let i = 0; i < 5; i++) {
      const c = pickColor({ used: ['#10079f'], shown, random });
      expect(shown).not.toContain(c.hex);
      for (const s of shown) expect(deltaE(c.hex, s)).toBeGreaterThanOrEqual(0.08);
      shown.push(c.hex);
    }
  });

  it('findet auch dann eine neue Farbe, wenn alle Kandidaten verbraucht sind', () => {
    const used = colorCandidates().map((c) => c.hex);
    const c = pickColor({ used, random: seeded(3) });
    expect(used).not.toContain(c.hex);
    expect(c.hex).toMatch(/^#[0-9a-f]{6}$/);
    expect(c.tier).toBeGreaterThan(0);
  });

  it('nimmt Großbuchstaben in der Vorgeschichte ernst', () => {
    const first = pickColor({ used: [], random: seeded(9) });
    const again = pickColor({ used: [first.hex.toUpperCase()], random: seeded(9) });
    expect(again.hex).not.toBe(first.hex);
  });
});

import { describe, it, expect } from 'vitest';
import { BRIDGE_SCRIPT } from '../../server/web/bridge.js';

// Führt das Brückenskript mit einer kleinen Attrappe von document und parent aus.
function runBridge() {
  const posted = [];
  const docListeners = {};
  const document = {
    getElementById: () => ({ textContent: '{"url":"https://feldweg.x.yupoo.com/albums/5"}' }),
    addEventListener: (type, fn) => { docListeners[type] = fn; },
  };
  const parent = { postMessage: (msg) => posted.push(msg) };
  new Function('document', 'parent', 'addEventListener', BRIDGE_SCRIPT)(document, parent, () => {});
  return { posted, click: (event) => docListeners.click?.(event) };
}

const photo = (index, rect = { left: 10, top: 20, width: 300, height: 400 }) => ({
  getAttribute: (name) => (name === 'data-ma-photo' ? String(index) : null),
  getBoundingClientRect: () => rect,
});

function clickOn(target, extra = {}) {
  const event = { target, button: 0, prevented: false, preventDefault() { this.prevented = true; }, ...extra };
  return event;
}

describe('Brücke: Fotos in der Leinwand', () => {
  it('meldet einen Klick auf ein Albumfoto mit Nummer und Rechteck', () => {
    const { posted, click } = runBridge();
    const img = photo(3);
    const event = clickOn({ closest: (sel) => (sel === '[data-ma-photo]' ? img : null) });
    click(event);
    expect(posted.at(-1)).toEqual({ type: 'photo', index: 3, rect: { x: 10, y: 20, w: 300, h: 400 }, source: 'massarchiv-web' });
    expect(event.prevented).toBe(true);
  });

  it('findet das Foto auch, wenn der Klick den Rahmen darum trifft', () => {
    const { posted, click } = runBridge();
    const img = photo(1);
    const wrap = { querySelector: (sel) => (sel === '[data-ma-photo]' ? img : null) };
    click(clickOn({ closest: (sel) => (sel === '.image__imagewrap' ? wrap : null) }));
    expect(posted.at(-1)).toMatchObject({ type: 'photo', index: 1 });
  });

  it('lässt andere Klicks, Mittelklicks und kaputte Nummern in Ruhe', () => {
    const { posted, click } = runBridge();
    const before = posted.length;
    const other = clickOn({ closest: () => null });
    click(other);
    click(clickOn({ closest: (sel) => (sel === '[data-ma-photo]' ? photo(2) : null) }, { button: 1 }));
    click(clickOn({ closest: (sel) => (sel === '[data-ma-photo]' ? photo('x') : null) }));
    click(clickOn(null));
    expect(posted.length).toBe(before);
    expect(other.prevented).toBe(false);
  });
});

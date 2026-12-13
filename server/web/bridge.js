// Das einzige Skript, das in der Leinwand laufen darf (per CSP-Hash erlaubt).
// Es meldet der App, welche Seite offen ist, dass gleich eine neue lädt und
// welches Albumfoto angeklickt wurde (Nummer und Lage, die Adresse kennt die
// App aus der Foto-Liste der Seite), und reicht Esc sowie Alt+Pfeil weiter.
// Befehle nimmt es keine an: Zurück und Vor steuert die App selbst, damit nie
// Maßarchivs eigener Verlauf springt.

import crypto from 'node:crypto';

export const BRIDGE_SCRIPT = [
  '(function () {',
  "  var meta = {};",
  "  try { meta = JSON.parse(document.getElementById('massarchiv-meta').textContent); } catch (e) {}",
  "  function post(msg) { msg.source = 'massarchiv-web'; parent.postMessage(msg, '*'); }",
  "  post({ type: 'page', meta: meta });",
  "  addEventListener('keydown', function (e) {",
  "    if (e.key === 'Escape' || (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight'))) {",
  "      e.preventDefault();",
  "      post({ type: 'key', key: e.key, alt: e.altKey });",
  '    }',
  '  });',
  "  document.addEventListener('click', function (e) {",
  "    var t = e.target;",
  "    if (!t || !t.closest || e.button) return;",
  "    var el = t.closest('[data-ma-photo]');",
  "    if (!el) { var wrap = t.closest('.image__imagewrap'); el = wrap && wrap.querySelector('[data-ma-photo]'); }",
  "    if (!el) return;",
  "    var index = Number(el.getAttribute('data-ma-photo'));",
  "    if (!(index >= 0) || index % 1 !== 0) return;",
  "    e.preventDefault();",
  "    var r = el.getBoundingClientRect();",
  "    post({ type: 'photo', index: index, rect: { x: r.left, y: r.top, w: r.width, h: r.height } });",
  '  }, true);',
  "  addEventListener('beforeunload', function () { post({ type: 'leaving' }); });",
  '})();',
].join('\n');

export const BRIDGE_HASH = `sha256-${crypto.createHash('sha256').update(BRIDGE_SCRIPT).digest('base64')}`;

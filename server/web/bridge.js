// Das einzige Skript, das in der Leinwand laufen darf (per CSP-Hash erlaubt).
// Es meldet der App, welche Seite offen ist, dass gleich eine neue lädt, und
// reicht Esc sowie Alt+Pfeil weiter. Befehle nimmt es keine an: Zurück und Vor
// steuert die App selbst, damit nie Maßarchivs eigener Verlauf springt.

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
  "  addEventListener('beforeunload', function () { post({ type: 'leaving' }); });",
  '})();',
].join('\n');

export const BRIDGE_HASH = `sha256-${crypto.createHash('sha256').update(BRIDGE_SCRIPT).digest('base64')}`;

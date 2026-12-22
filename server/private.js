// Eigene Zusatzseiten: Liegt unter private/<name>/ eine server.js, hängt der
// Server ihre Routen ein. Der Ordner ist gitignored und fehlt normalerweise;
// dann passiert hier nichts. Eine kaputte Zusatzseite wird gemeldet und
// übersprungen, der Rest der App startet trotzdem.

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// Liefert [{ name, router, start? }]. deps: { store, config, cutout }.
export async function loadPrivate(dir, deps) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const name of fs.readdirSync(dir).sort()) {
    const file = path.join(dir, name, 'server.js');
    if (!fs.existsSync(file)) continue;
    try {
      const { default: create } = await import(pathToFileURL(file).href);
      out.push({ name, ...(await create(deps)) });
    } catch (error) {
      console.error(`Zusatzseite ${name} nicht geladen:`, error.message);
    }
  }
  return out.filter((p) => p.router);
}

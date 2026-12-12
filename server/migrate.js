// Einmalige Migration der gespeicherten Daten auf Schema v2 beim Serverstart.
// Vorher wird immer gesichert. Bestätigte Regionen-Werte können aus einer
// lokalen, nie eingecheckten Datei kommen (feedback-confirmed.local.json).

import fs from 'node:fs';
import { migrateAll, SCHEMA_VERSION } from '../shared/migrate.js';
import { createBackups } from './backup.js';

function readLabels(file) {
  try {
    if (!file || !fs.existsSync(file)) return undefined;
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return parsed?.labels && typeof parsed.labels === 'object' ? parsed.labels : undefined;
  } catch {
    return undefined;
  }
}

export async function migrateIfNeeded({ store, config, log = console.log }) {
  const current = Number((await store.getMeta('schemaVersion')) || 1);
  if (current >= SCHEMA_VERSION) return { migrated: false };

  const [wardrobe, history, trash] = await Promise.all([store.getWardrobe(), store.getHistory(), store.getTrash()]);
  if (!wardrobe.length && !history.length && !trash.length) {
    await store.setMeta('schemaVersion', SCHEMA_VERSION);
    return { migrated: false, fresh: true };
  }

  const { backup } = createBackups({ store, dir: config.backupsDir });
  const backupFile = await backup('vor-migration-v2');
  const out = migrateAll({ wardrobe, history, trash }, { labels: readLabels(config.labelsPath) });
  await store.replaceAll(out);
  await store.setMeta('schemaVersion', SCHEMA_VERSION);
  const counts = { wardrobe: out.wardrobe.length, history: out.history.length, trash: out.trash.length };
  log(` Daten auf v2 umgestellt (${counts.wardrobe} Teile, ${counts.history} Analysen). Sicherung: ${backupFile}`);
  return { migrated: true, backupFile, counts };
}

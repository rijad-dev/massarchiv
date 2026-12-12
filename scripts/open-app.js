// Öffnet das Maßarchiv-Fenster im in den Einstellungen gewählten Browser.
// Wird vom Launcher (start_massarchiv.bat) aufgerufen — dieser kann die
// Einstellung nicht selbst lesen, sie liegt in der SQLite-DB (Tabelle
// app_settings). Ohne Konfiguration bleibt es beim bisherigen Verhalten:
// Edge-App-Fenster mit eigenem Profil, sonst Standardbrowser.
import { loadConfig } from '../server/config.js';
import { openStore } from '../server/db.js';
import { openUrl } from '../browser-launcher.js';

const config = loadConfig();
const url = `http://localhost:${config.port}`;

let browser;
let store;
try {
  store = await openStore(config.dbPath);
  browser = (await store.getAppSettings()).browser;
} catch (error) {
  console.error('App-Einstellungen konnten nicht gelesen werden:', error.message);
} finally {
  await store?.close().catch(() => {});
}

const result = openUrl({ url, browser, appWindow: true });
if (!result.ok) {
  console.error(`Maßarchiv konnte nicht geöffnet werden: ${result.error}`);
  console.error(`Bitte manuell aufrufen: ${url}`);
  process.exitCode = 1;
} else if (result.usedFallback) {
  console.warn(`${result.error} — im Standardbrowser geöffnet.`);
}

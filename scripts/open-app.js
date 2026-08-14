// Öffnet das Maßarchiv-Fenster im in den Einstellungen gewählten Browser.
// Wird vom Launcher (start_massarchiv.bat) aufgerufen — dieser kann die
// Einstellung nicht selbst lesen, sie liegt in der SQLite-DB (Tabelle
// app_settings). Ohne Konfiguration bleibt es beim bisherigen Verhalten:
// Edge-App-Fenster mit eigenem Profil, sonst Standardbrowser.
import { getAppSettings, closeDb } from '../db.js';
import { openUrl } from '../browser-launcher.js';

const port = process.env.PORT || 4215;
const url = `http://localhost:${port}`;

let browser;
try {
  browser = (await getAppSettings()).browser;
} catch (error) {
  console.error('App-Einstellungen konnten nicht gelesen werden:', error.message);
} finally {
  await closeDb().catch(() => {});
}

const result = openUrl({ url, browser, appWindow: true });
if (!result.ok) {
  console.error(`Maßarchiv konnte nicht geöffnet werden: ${result.error}`);
  console.error(`Bitte manuell aufrufen: ${url}`);
  process.exitCode = 1;
} else if (result.usedFallback) {
  console.warn(`${result.error} — im Standardbrowser geöffnet.`);
}

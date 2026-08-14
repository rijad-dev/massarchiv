import express from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import {
  getWardrobe,
  saveGarment,
  deleteGarment,
  getHistory,
  saveHistoryEntry,
  deleteHistoryEntry,
  clearHistory,
  pruneHistory,
  getProfile,
  saveProfile,
  getTrash,
  moveGarmentToTrash,
  restoreFromTrash,
  deleteTrashItem,
  clearTrash,
  pruneTrash,
  getAppSettings,
  saveAppSettings,
  getChats,
  saveChat,
  deleteChat,
  clearChats,
  pruneChats,
  pruneChatCount,
  closeDb
} from './db.js';
import { handleLLMRequest } from './llm-proxy.js';
import { detectBrowsers, validateBrowserPath, openUrl, isSafeExternalUrl } from './browser-launcher.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 4215;

const UPLOADS_DIR = path.join(__dirname, 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

// JSON parsing (Limit erhöht für Base64-Bilder). Kein CORS nötig: dist/ und
// /api teilen denselben Origin, der Vite-Dev-Server proxyt /api (vite.config.js).
app.use(express.json({ limit: '25mb' }));

// ---------------------------------------------------------------------------
// Upload-Verwaltung
// ---------------------------------------------------------------------------

const MIME_EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

// Sammelt alle in Garderobe, Verlauf UND Papierkorb referenzierten Upload-
// Dateinamen und räumt alles andere aus uploads/ weg — deckt Entity-Löschung,
// entfernte Bilder beim Überschreiben und geteilte Referenzen sauber ab.
// Der Papierkorb zählt bewusst mit: so bleiben die Fotos gelöschter Teile bis
// zur endgültigen Entfernung erhalten und sind nach dem Wiederherstellen wieder da.
//
// Schutzfrist: Dateien, die jünger als CLEANUP_GRACE_MS sind, werden nie
// angefasst — auch wenn sie aktuell in keiner DB-Zeile referenziert sind.
// Grund: Ein Client kann ein Bild hochladen (Datei existiert bereits) und
// speichert die referenzierende Zeile erst kurz danach in einem zweiten
// Request. Ohne Schutzfrist reißt ein dazwischen laufender Cleanup (durch
// einen beliebigen anderen gleichzeitigen Save/Delete) frisch hochgeladene,
// noch nicht referenzierte Bilder weg — genau das hat bei einem Mehr-Teile-
// Import echte Nutzerfotos gelöscht (siehe App.jsx handleImportBackup).
//
// Verwaiste Dateien werden NICHT gelöscht, sondern nach uploads-trash/
// verschoben (mit Zeitstempel-Präfix). Grund: Läuft der Server versehentlich
// gegen eine leere/fremde wardrobe.db (DB verschoben, Backup noch nicht
// importiert), wären sonst alle echten Fotos unwiederbringlich weg. Der
// Papierkorb liegt außerhalb der /uploads-Route und kann manuell geleert werden.
const CLEANUP_GRACE_MS = 5 * 60 * 1000;
const TRASH_DIR = path.join(__dirname, 'uploads-trash');

async function cleanupOrphanedUploads() {
  try {
    const [wardrobe, history, trash] = await Promise.all([getWardrobe(), getHistory(), getTrash()]);
    const referenced = new Set();
    for (const entity of [...wardrobe, ...history, ...trash]) {
      const urls = [...(entity.images || []).map(i => i && i.url), entity.thumbnail];
      for (const url of urls) {
        if (typeof url === 'string' && url.startsWith('/uploads/')) {
          referenced.add(path.basename(url));
        }
      }
    }
    const now = Date.now();
    for (const file of fs.readdirSync(UPLOADS_DIR)) {
      if (referenced.has(file)) continue;
      try {
        const filePath = path.join(UPLOADS_DIR, file);
        const stat = fs.statSync(filePath);
        if (!stat.isFile()) continue;
        if (now - stat.mtimeMs < CLEANUP_GRACE_MS) continue; // zu frisch — überspringen
        fs.mkdirSync(TRASH_DIR, { recursive: true });
        fs.renameSync(filePath, path.join(TRASH_DIR, `${Date.now()}-${file}`));
      } catch { /* best effort */ }
    }
  } catch (error) {
    console.error('Upload-Cleanup fehlgeschlagen:', error.message);
  }
}

app.use('/uploads', express.static(UPLOADS_DIR));

app.post('/api/images', (req, res) => {
  try {
    let { data, mimeType } = req.body || {};
    if (typeof data !== 'string' || !data) {
      return res.status(400).json({ error: 'Bilddaten (data) fehlen' });
    }

    // dataURL-Prefix tolerieren
    const dataUrlMatch = data.match(/^data:(image\/[a-z+.-]+);base64,(.+)$/s);
    if (dataUrlMatch) {
      mimeType = dataUrlMatch[1];
      data = dataUrlMatch[2];
    }

    const ext = MIME_EXT[mimeType];
    if (!ext) {
      return res.status(400).json({ error: 'Nur JPEG, PNG oder WebP erlaubt' });
    }

    const buffer = Buffer.from(data, 'base64');
    if (buffer.length === 0) {
      return res.status(400).json({ error: 'Ungültige Base64-Daten' });
    }
    if (buffer.length > MAX_UPLOAD_BYTES) {
      return res.status(400).json({ error: 'Bild zu groß (max. 10 MB)' });
    }

    const name = `${crypto.randomBytes(8).toString('hex')}.${ext}`;
    fs.writeFileSync(path.join(UPLOADS_DIR, name), buffer);
    res.json({ url: `/uploads/${name}` });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ---------------------------------------------------------------------------
// SQLite Storage Endpoints
// ---------------------------------------------------------------------------

app.get('/api/wardrobe', async (req, res) => {
  try {
    const items = await getWardrobe();
    res.json(items);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/wardrobe', async (req, res) => {
  try {
    if (!req.body || typeof req.body.id !== 'string' || !req.body.id) {
      return res.status(400).json({ error: 'Kleidungsstück braucht eine id' });
    }
    const item = await saveGarment(req.body);
    await cleanupOrphanedUploads();
    res.json(item);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/wardrobe/:id', async (req, res) => {
  try {
    const result = await deleteGarment(req.params.id);
    await cleanupOrphanedUploads();
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Löschen aus der Garderobe = ab in den Papierkorb (umkehrbar). Der echte
// Hard-Delete oben (DELETE /api/wardrobe/:id) bleibt für den Backup-Import
// erhalten, damit dort ersetzte Teile NICHT im Papierkorb landen.
app.post('/api/wardrobe/:id/trash', async (req, res) => {
  try {
    const result = await moveGarmentToTrash(req.params.id);
    if (!result) return res.status(404).json({ error: 'Kleidungsstück nicht gefunden' });
    await cleanupOrphanedUploads();
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ---------------------------------------------------------------------------
// Papierkorb (30-Tage-Aufbewahrung, danach automatische Löschung)
// ---------------------------------------------------------------------------

app.get('/api/trash', async (req, res) => {
  try {
    // Lazy-Prune: bei jedem Öffnen abgelaufene Einträge (>30 Tage) entfernen.
    await pruneTrash(30);
    await cleanupOrphanedUploads();
    res.json(await getTrash());
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/trash/:id/restore', async (req, res) => {
  try {
    const result = await restoreFromTrash(req.params.id);
    if (!result) return res.status(404).json({ error: 'Eintrag nicht im Papierkorb' });
    await cleanupOrphanedUploads();
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/trash/:id', async (req, res) => {
  try {
    const result = await deleteTrashItem(req.params.id);
    await cleanupOrphanedUploads();
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/trash', async (req, res) => {
  try {
    const result = await clearTrash();
    await cleanupOrphanedUploads();
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/history', async (req, res) => {
  try {
    const history = await getHistory();
    res.json(history);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/history', async (req, res) => {
  try {
    if (!req.body || typeof req.body.id !== 'string' || !req.body.id) {
      return res.status(400).json({ error: 'Verlaufseintrag braucht eine id' });
    }
    const entry = await saveHistoryEntry(req.body);
    await pruneHistory(50);
    await cleanupOrphanedUploads();
    res.json(entry);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/history/:id', async (req, res) => {
  try {
    const result = await deleteHistoryEntry(req.params.id);
    await cleanupOrphanedUploads();
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/history', async (req, res) => {
  try {
    const result = await clearHistory();
    await cleanupOrphanedUploads();
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Steckbrief (ein Datensatz, id='me')
app.get('/api/profile', async (req, res) => {
  try {
    res.json(await getProfile() || {});
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/profile', async (req, res) => {
  try {
    if (!req.body || typeof req.body !== 'object') {
      return res.status(400).json({ error: 'Ungültige Profildaten' });
    }
    res.json(await saveProfile(req.body));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ---------------------------------------------------------------------------
// App-Einstellungen: Browser-Wahl + Onboarding-Flags (ein Datensatz, id='app')
// ---------------------------------------------------------------------------

app.get('/api/app-settings', async (req, res) => {
  try {
    res.json(await getAppSettings());
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/app-settings', async (req, res) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({ error: 'Ungültige Einstellungen' });
    }
    res.json(await saveAppSettings(req.body));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ---------------------------------------------------------------------------
// Browser: Erkennung, Prüfung und Öffnen externer Links (siehe browser-launcher.js)
// ---------------------------------------------------------------------------

// Vorschläge fürs Dropdown — nie ein Fehler, im Zweifel eine leere Liste
// (das freie Pfad-/Befehlsfeld in den Einstellungen funktioniert immer).
app.get('/api/browsers', (req, res) => {
  try {
    res.json({ browsers: detectBrowsers() });
  } catch {
    res.json({ browsers: [] });
  }
});

// Prüft eine Eingabe aus den Einstellungen. Startet bewusst NICHTS — es wird
// ausschließlich geprüft, ob die Datei existiert bzw. im PATH auffindbar ist.
app.post('/api/browser/validate', (req, res) => {
  try {
    res.json(validateBrowserPath(req.body?.path));
  } catch (error) {
    res.json({ ok: false, error: error.message });
  }
});

// Öffnet einen externen Link im eingestellten Browser. Aus dem Request kommt
// NUR die URL — welches Programm gestartet wird, steht ausschließlich in den
// gespeicherten App-Einstellungen. Scheitert der gewählte Browser, übernimmt
// der Systemstandard und die Antwort trägt die Fehlermeldung für den Toast.
app.post('/api/open-external', async (req, res) => {
  try {
    const url = req.body?.url;
    if (!isSafeExternalUrl(url)) {
      return res.status(400).json({ error: 'Nur http(s)-Adressen können geöffnet werden.' });
    }
    const settings = await getAppSettings();
    const result = openUrl({ url, browser: settings.browser, appWindow: false });
    if (!result.ok) return res.status(500).json({ error: result.error });
    res.json({ ok: true, usedFallback: result.usedFallback, error: result.error });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ---------------------------------------------------------------------------
// KI-Chat: gespeicherte Gesprächsverläufe (30-Tage-Aufbewahrung).
// Achtung Namensähnlichkeit: /api/chats = Speicher, /api/chat (weiter unten) =
// LLM-Aufruf. Express matcht exakt, es gibt keine Überschneidung.
// ---------------------------------------------------------------------------

const CHAT_RETENTION_DAYS = 30;
const MAX_STORED_CHATS = 30;

app.get('/api/chats', async (req, res) => {
  try {
    // Lazy-Prune: bei jedem Öffnen abgelaufene Chats (>30 Tage) entfernen.
    await pruneChats(CHAT_RETENTION_DAYS);
    res.json(await getChats());
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/chats', async (req, res) => {
  try {
    if (!req.body || typeof req.body.id !== 'string' || !req.body.id) {
      return res.status(400).json({ error: 'Chat braucht eine id' });
    }
    if (typeof req.body.updatedAt !== 'string' || !req.body.updatedAt) {
      return res.status(400).json({ error: 'Chat braucht ein updatedAt' });
    }
    const chat = await saveChat(req.body);
    await pruneChatCount(MAX_STORED_CHATS);
    res.json(chat);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/chats/:id', async (req, res) => {
  try {
    res.json(await deleteChat(req.params.id));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/chats', async (req, res) => {
  try {
    res.json(await clearChats());
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ---------------------------------------------------------------------------
// LLM-Proxy: Text-Analyse, Vision-Extraktion und Chat (siehe llm-proxy.js)
// ---------------------------------------------------------------------------

app.post('/api/analyze', handleLLMRequest);
app.post('/api/extract', handleLLMRequest);
app.post('/api/chat', handleLLMRequest);

// Healthcheck — genutzt vom Launcher (start_massarchiv.bat), um zu warten,
// bis der Server wirklich Anfragen beantwortet (nicht nur den Port belegt).
app.get('/api/health', (req, res) => {
  res.json({ ok: true });
});

// Listet lokal installierte Ollama-Modelle (für das Modell-Dropdown in den Einstellungen)
app.get('/api/ollama-models', async (req, res) => {
  try {
    const ollamaUrl = req.query.url || 'http://localhost:11434';
    const response = await fetch(`${ollamaUrl}/api/tags`);
    if (!response.ok) {
      return res.status(502).json({ error: `Ollama antwortete mit Status ${response.status}` });
    }
    const data = await response.json();
    res.json({ models: (data.models || []).map(m => m.name) });
  } catch {
    res.status(502).json({ error: 'Ollama-Server nicht erreichbar. Läuft Ollama?' });
  }
});

// Unbekannte /api-Routen als JSON-404 beantworten — sonst fiele ein Tippfehler
// in einer Client-Route auf den SPA-Fallback und lieferte HTML statt JSON.
app.use('/api', (req, res) => {
  res.status(404).json({ error: `Unbekannte API-Route: ${req.method} ${req.originalUrl}` });
});

// Serve frontend build in production
const DIST_INDEX = path.join(__dirname, 'dist', 'index.html');
app.use(express.static(path.join(__dirname, 'dist')));

// Fallback to index.html for SPA routing
app.get('*', (req, res) => {
  if (!fs.existsSync(DIST_INDEX)) {
    return res.status(503).send(
      '<h1>Maßarchiv</h1><p>Frontend-Build fehlt. Bitte einmal <code>npm run build</code> ' +
      'im Projektordner ausführen und diese Seite neu laden.</p>'
    );
  }
  res.sendFile(DIST_INDEX);
});

// Nur an Loopback binden: Die App verwaltet private Körperdaten und ist eine
// reine Lokal-App — ohne Host-Argument würde Express auf 0.0.0.0 lauschen und
// jedes Gerät im selben Netz könnte die API lesen und schreiben.
const server = app.listen(PORT, '127.0.0.1', () => {
  console.log(`==================================================`);
  console.log(` Maßarchiv Server running on http://localhost:${PORT}`);
  console.log(` Storage Mode: SQLite Database`);
  console.log(`==================================================`);
  if (!fs.existsSync(DIST_INDEX)) {
    console.warn(' Hinweis: dist/index.html fehlt — bitte zuerst "npm run build" ausführen.');
  }
  // Beim Start abgelaufene Papierkorb-Einträge (>30 Tage) entfernen und die
  // dadurch verwaisten Uploads aufräumen.
  pruneTrash(30)
    .then(({ deleted }) => { if (deleted) console.log(` Papierkorb: ${deleted} abgelaufene(n) Eintrag/Einträge entfernt.`); })
    .then(() => cleanupOrphanedUploads())
    // Ebenso abgelaufene Chat-Verläufe (>30 Tage seit der letzten Nachricht).
    .then(() => pruneChats(CHAT_RETENTION_DAYS))
    .then(({ deleted }) => { if (deleted) console.log(` Chat-Verlauf: ${deleted} abgelaufene(r) Chat(s) entfernt.`); })
    .catch(err => console.error('Prune beim Start fehlgeschlagen:', err.message));
});

// Sauber herunterfahren: offene Verbindungen beenden und die SQLite-DB
// schließen, damit ein Stop nie mitten in einem Schreibvorgang abreißt.
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => {
      closeDb().catch(() => {}).finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(0), 3000).unref();
  });
}

// Daten-Routen: Garderobe, Wunschliste, Papierkorb, Steckbrief, Einstellungen,
// Chats, Export und Import. Jede schreibende Route validiert an der Grenze.

import express from 'express';
import { validateGarment, validateHistoryEntry, validateProfile, validateAppSettings, validateSeller } from '../../shared/schema.js';
import { migrateAll, SCHEMA_VERSION } from '../../shared/migrate.js';
import { deriveOverallFit } from '../../shared/fit/feedback.js';
import { validateBrowserPath } from '../../browser-launcher.js';
import { isImporting } from '../../shared/wishlist.js';
import { MAX_QC_COUNT } from '../../shared/doppel.js';
import { wrap } from './respond.js';

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const CHAT_LIMIT = 30;

// API-Key verlässt den Server nie: Der Client erfährt nur, ob einer gesetzt ist.
export function maskSettings(settings) {
  if (!settings?.llm) return settings;
  const { apiKey, ...llm } = settings.llm;
  return { ...settings, llm: { ...llm, apiKeySet: Boolean(apiKey) } };
}

function prepareGarment(g, now) {
  const out = { ...g, schemaVersion: SCHEMA_VERSION, updatedAt: now, createdAt: g.createdAt ?? now };
  if (g.feedback) out.fit = deriveOverallFit(g.feedback, g.category);
  return out;
}

export function dataRouter({ store, backup }) {
  const r = express.Router();

  r.get('/wardrobe', wrap(async (req, res) => res.json(await store.getWardrobe())));

  r.post('/wardrobe', wrap(async (req, res) => {
    const check = validateGarment(req.body);
    if (!check.ok) return res.status(400).json({ error: 'Ungültiges Kleidungsstück.', errors: check.errors });
    return res.json(await store.saveGarment(prepareGarment(req.body, new Date().toISOString())));
  }));

  r.post('/wardrobe/:id/trash', wrap(async (req, res) => {
    const result = await store.moveGarmentToTrash(req.params.id);
    if (!result) return res.status(404).json({ error: 'Kleidungsstück nicht gefunden.' });
    return res.json(result);
  }));

  r.get('/trash', wrap(async (req, res) => res.json(await store.getTrash())));

  r.post('/trash/:id/restore', wrap(async (req, res) => {
    const result = await store.restoreFromTrash(req.params.id);
    if (!result) return res.status(404).json({ error: 'Eintrag nicht im Papierkorb.' });
    if (result.conflict) return res.status(409).json({ error: 'Ein Teil mit dieser id existiert bereits.' });
    return res.json(result);
  }));

  r.delete('/trash/:id', wrap(async (req, res) => res.json(await store.deleteTrashItem(req.params.id))));
  r.delete('/trash', wrap(async (req, res) => res.json(await store.clearTrash())));

  r.get('/history', wrap(async (req, res) => res.json(await store.getHistory())));

  // Wunschliste: wird nie automatisch gekürzt, auch Aussortiertes bleibt.
  r.post('/history', wrap(async (req, res) => {
    const check = validateHistoryEntry(req.body);
    if (!check.ok) return res.status(400).json({ error: 'Ungültiger Eintrag der Wunschliste.', errors: check.errors });
    // Während des Auslesens schreibt nur der Server, sonst gingen Fotos verloren.
    const stored = await store.getHistoryEntry(req.body.id);
    if (stored && isImporting(stored)) return res.status(409).json({ error: 'Wird gerade ausgelesen. Gleich noch einmal versuchen.' });
    // Die Bildanzahl von doppel.fit führt nur der Server (Route darunter).
    const body = { ...req.body };
    delete body.doppel;
    if (stored?.doppel) body.doppel = stored.doppel;
    return res.json(await store.saveHistoryEntry({ ...body, schemaVersion: SCHEMA_VERSION, updatedAt: new Date().toISOString() }));
  }));

  // Anzahl der QC-Bilder auf doppel.fit, im eingebetteten Tab von der
  // Erweiterung abgelesen.
  r.post('/history/:id/doppel', wrap(async (req, res) => {
    if (!ID.test(req.params.id)) return res.status(400).json({ error: 'Ungültige id.' });
    const count = req.body?.count;
    if (!Number.isInteger(count) || count < 0 || count > MAX_QC_COUNT) return res.status(400).json({ error: 'Ungültige Anzahl.' });
    const stored = await store.getHistoryEntry(req.params.id);
    if (!stored) return res.status(404).json({ error: 'Diesen Eintrag gibt es nicht.' });
    return res.json(await store.saveHistoryEntry({ ...stored, doppel: { count, at: new Date().toISOString() } }));
  }));

  r.delete('/history/:id', wrap(async (req, res) => res.json(await store.deleteHistoryEntry(req.params.id))));
  r.delete('/history', wrap(async (req, res) => res.json(await store.clearHistory())));

  r.get('/profile', wrap(async (req, res) => res.json((await store.getProfile()) || {})));

  r.post('/profile', wrap(async (req, res) => {
    const check = validateProfile(req.body);
    if (!check.ok) return res.status(400).json({ error: 'Ungültiger Steckbrief.', errors: check.errors });
    return res.json(await store.saveProfile(req.body));
  }));

  r.get('/app-settings', wrap(async (req, res) => res.json(maskSettings(await store.getAppSettings()))));

  r.post('/app-settings', wrap(async (req, res) => {
    const check = validateAppSettings(req.body);
    if (!check.ok) return res.status(400).json({ error: 'Ungültige Einstellungen.', errors: check.errors });
    const browser = req.body.browser;
    if (browser?.mode === 'custom' && String(browser.path ?? '').trim()) {
      const v = validateBrowserPath(browser.path);
      if (!v.ok) return res.status(400).json({ error: v.error, errors: [v.error] });
    }
    return res.json(maskSettings(await store.saveAppSettings(req.body)));
  }));

  r.get('/chats', wrap(async (req, res) => res.json(await store.getChats())));

  r.post('/chats', wrap(async (req, res) => {
    const c = req.body;
    const ok = c && ID.test(String(c.id ?? '')) && typeof c.updatedAt === 'string' && Array.isArray(c.messages) && c.messages.length <= 200;
    if (!ok) return res.status(400).json({ error: 'Ungültiger Chat.' });
    const saved = await store.saveChat(c);
    await store.pruneChatCount(CHAT_LIMIT);
    return res.json(saved);
  }));

  r.delete('/chats/:id', wrap(async (req, res) => res.json(await store.deleteChat(req.params.id))));
  r.delete('/chats', wrap(async (req, res) => res.json(await store.clearChats())));

  // Sicherung als JSON: alles außer dem API-Key.
  r.get('/export', wrap(async (req, res) => {
    const [wardrobe, history, trash, profile, settings, sellers] = await Promise.all([
      store.getWardrobe(), store.getHistory(), store.getTrash(), store.getProfile(), store.getAppSettings(), store.getSellers(),
    ]);
    res.setHeader('Content-Disposition', 'attachment; filename="massarchiv-sicherung.json"');
    return res.json({ format: 'massarchiv', version: SCHEMA_VERSION, exportedAt: new Date().toISOString(), wardrobe, history, trash, sellers, profile, settings: maskSettings(settings) });
  }));

  // Import: alles prüfen, dann sichern, dann in einer Transaktion ersetzen.
  r.post('/import', wrap(async (req, res) => {
    const body = req.body ?? {};
    if (!Array.isArray(body.wardrobe) || !Array.isArray(body.history ?? [])) {
      return res.status(400).json({ error: 'Die Datei ist keine Maßarchiv-Sicherung.' });
    }
    const errors = [];
    const bad = body.wardrobe.find((g) => !g || !ID.test(String(g.id ?? '')));
    if (bad !== undefined) errors.push('Ein Kleidungsstück hat keine gültige id.');
    let migrated = null;
    if (!errors.length) {
      migrated = migrateAll({ wardrobe: body.wardrobe, history: body.history ?? [], trash: body.trash ?? [] });
      migrated.wardrobe.forEach((g) => { const c = validateGarment(g); if (!c.ok) errors.push(`${g.id}: ${c.errors.join(' ')}`); });
      migrated.history.forEach((h) => { const c = validateHistoryEntry(h); if (!c.ok) errors.push(`${h.id}: ${c.errors.join(' ')}`); });
    }
    if (body.profile !== undefined && body.profile !== null && !validateProfile(body.profile).ok) errors.push('Steckbrief ungültig.');
    // Ältere Sicherungen haben keine Seller: dann bleibt die Seller-Liste, wie sie ist.
    const sellers = Array.isArray(body.sellers) ? body.sellers : null;
    if (body.sellers !== undefined && !sellers) errors.push('Die Seller-Liste ist ungültig.');
    (sellers ?? []).forEach((s) => { const c = validateSeller(s); if (!c.ok) errors.push(`Seller ${s?.name ?? '?'}: ${c.errors.join(' ')}`); });
    if (errors.length) return res.status(400).json({ error: 'Import abgebrochen, nichts wurde geändert.', errors: errors.slice(0, 20) });
    await backup('vor-import');
    await store.replaceAll({ ...migrated, ...(sellers ? { sellers } : {}) });
    if (body.profile) await store.saveProfile(body.profile);
    return res.json({ ok: true, counts: { wardrobe: migrated.wardrobe.length, history: migrated.history.length, trash: migrated.trash.length, sellers: sellers?.length ?? 0 } });
  }));

  return r;
}

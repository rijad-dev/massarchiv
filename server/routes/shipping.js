// Versand: Liste der Agenten-Rechner für die Auswahl im Versand-Fenster. Erst
// wenn die Auswahl geöffnet wird, prüft der Server je Agent, ob die Seite
// antwortet und das Einbetten erlaubt; das Ergebnis gilt 24 Stunden. Abgerufen
// werden nur die festen Adressen aus shared/agents.js, ohne Daten von dir.

import express from 'express';
import { AGENTS, allowsFraming } from '../../shared/agents.js';

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

export function shippingRouter({ fetchImpl = fetch, now = Date.now, ttlMs = 24 * 60 * 60_000, timeoutMs = 8000 } = {}) {
  const r = express.Router();
  let cache = null;
  let running = null;

  async function check(agent) {
    const base = { id: agent.id, name: agent.name, url: agent.url };
    try {
      const res = await fetchImpl(agent.url, { headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' }, signal: AbortSignal.timeout(timeoutMs) });
      res.body?.cancel?.().catch(() => {});
      if (!res.ok) return { ...base, reachable: false, frameable: false };
      return { ...base, reachable: true, frameable: allowsFraming((name) => res.headers.get(name)) };
    } catch {
      return { ...base, reachable: false, frameable: false };
    }
  }

  async function agents() {
    if (cache && now() - cache.at < ttlMs) return cache;
    running ??= Promise.all(AGENTS.map(check))
      .then((list) => { cache = { at: now(), list }; return cache; })
      .finally(() => { running = null; });
    return running;
  }

  r.get('/shipping/agents', async (req, res) => {
    const { at, list } = await agents();
    res.json({ agents: list, checkedAt: new Date(at).toISOString() });
  });

  return r;
}

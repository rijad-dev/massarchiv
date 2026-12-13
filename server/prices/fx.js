// Wechselkurs ¥ je € aus dem täglichen Referenzkurs der Europäischen
// Zentralbank (frei, ohne Key). Feste Adresse, Plausibilität 1 bis 20, zwölf
// Stunden im Speicher. Schlägt ein Abruf fehl, bleibt der letzte Kurs (als
// „stale“ markiert); ohne jeden Kurs kommt null.

const ECB = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml';
const TTL_MS = 12 * 3_600_000;
const MAX_BYTES = 256 * 1024;

export function readEcb(xml) {
  const text = String(xml ?? '');
  const date = text.match(/time=['"](\d{4}-\d{2}-\d{2})['"]/)?.[1];
  const rate = Number(text.match(/currency=['"]CNY['"]\s+rate=['"]([\d.]+)['"]/)?.[1]);
  if (!date || !Number.isFinite(rate) || rate <= 1 || rate >= 20) return null;
  return { cnyPerEur: rate, date };
}

export function createFx({ fetchImpl = fetch, now = Date.now, ttlMs = TTL_MS } = {}) {
  let last = null;
  let at = 0;
  let inflight = null;

  async function fetchRate() {
    const response = await fetchImpl(ECB, { headers: { Accept: 'application/xml,text/xml' }, redirect: 'manual', signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw new Error(`EZB antwortete mit ${response.status}.`);
    const text = await response.text();
    if (text.length > MAX_BYTES) throw new Error('Antwort der EZB ist zu groß.');
    const parsed = readEcb(text);
    if (!parsed) throw new Error('Kurs der EZB nicht lesbar.');
    return parsed;
  }

  async function get() {
    if (last && now() - at < ttlMs) return last;
    if (!inflight) {
      inflight = fetchRate()
        .then((r) => {
          last = { ...r, source: 'ezb' };
          at = now();
          return last;
        })
        .catch(() => (last ? { ...last, stale: true } : null))
        .finally(() => { inflight = null; });
    }
    return inflight;
  }

  return { get };
}

// Große Datei laden (das Freistell-Modell): erst in eine .part-Datei, dabei
// Fortschritt melden, am Ende Größe und SHA-256 prüfen und erst dann an den
// Zielort umbenennen. Stimmt etwas nicht, bleibt nichts liegen.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { once } from 'node:events';

export async function downloadFile({ url, dest, size, sha256, fetchImpl = fetch, onProgress = () => {}, timeoutMs = 60 * 60_000 }) {
  const res = await fetchImpl(url, { redirect: 'follow', signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok || !res.body) throw new Error(`Download fehlgeschlagen (HTTP ${res.status}).`);
  const announced = Number(res.headers.get('content-length')) || 0;
  if (size && announced && announced !== size) throw new Error('Die Größe der Datei stimmt nicht; der Download wurde verworfen.');
  const total = size || announced;

  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const part = `${dest}.part`;
  const out = fs.createWriteStream(part);
  const hash = crypto.createHash('sha256');
  let done = 0;
  try {
    for await (const chunk of res.body) {
      hash.update(chunk);
      done += chunk.length;
      if (!out.write(chunk)) await once(out, 'drain');
      onProgress(done, total);
    }
    await new Promise((resolve, reject) => out.end((error) => (error ? reject(error) : resolve())));
    if (size && done !== size) throw new Error('Der Download ist unvollständig.');
    if (sha256 && hash.digest('hex') !== sha256) throw new Error('Die Prüfsumme stimmt nicht; der Download wurde verworfen.');
    fs.renameSync(part, dest);
  } catch (error) {
    out.destroy();
    await once(out, 'close').catch(() => {});
    fs.rmSync(part, { force: true });
    throw error;
  }
}

// Stand der Installation gegen den Hauptzweig auf GitHub. Geprüft wird mit Git
// über eine feste Adresse in eine eigene Referenz; Dateien, Zweige und
// „origin“ des Ordners bleiben dabei unberührt.

import fs from 'node:fs';
import path from 'node:path';

export const REPO_URL = 'https://github.com/rijad-dev/massarchiv.git';
export const ZIP_URL = 'https://github.com/rijad-dev/massarchiv/archive/refs/heads/main.zip';
export const LATEST_REF = 'refs/massarchiv/neueste';
// npm schreibt sie beim Installieren selbst um, das ist keine eigene Änderung.
export const LOCK_FILE = 'package-lock.json';

const BRANCH = 'main';
const MAX_CHANGES = 20;
const SEP = '\x1f';

export const tail = (text) => String(text ?? '').trim().split(/\r?\n/).slice(-3).join(' ').slice(0, 240);

export function createUpdateSource({ root, run, url = REPO_URL }) {
  // Nie nach einem Passwort fragen: Das Repo ist öffentlich, ein Dialog
  // bliebe beim unsichtbar gestarteten Server hängen.
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' };

  async function raw(args, { timeoutMs = 30_000 } = {}) {
    try {
      return await run('git', ['-c', 'core.quotepath=false', ...args], { cwd: root, env, timeoutMs });
    } catch (error) {
      if (error?.code === 'ENOENT') throw new Error('Git wurde nicht gefunden. Bitte Git installieren (git-scm.com) und Maßarchiv neu starten.', { cause: error });
      throw error;
    }
  }

  async function git(args, opts) {
    const r = await raw(args, opts);
    if (r.code !== 0) throw new Error(`Git (${args[0]}): ${tail(r.stderr) || tail(r.stdout) || `Code ${r.code}`}`);
    return r.stdout.trim();
  }

  const isGit = () => fs.existsSync(path.join(root, '.git'));
  const succeeds = async (args) => (await raw(args)).code === 0;

  async function describe(ref) {
    const [commit, date] = (await git(['log', '-1', `--format=%H${SEP}%cI`, ref])).split(SEP);
    return { commit, date };
  }

  async function dirtyFiles() {
    return (await git(['diff', '--name-only', 'HEAD'])).split(/\r?\n/).filter(Boolean);
  }

  async function status() {
    const base = { kind: 'git', state: 'aktuell', installed: null, latest: null, changes: [], count: 0, blocker: null, zipUrl: ZIP_URL };
    if (!isGit()) return { ...base, kind: 'zip', state: 'zip' };
    base.installed = await describe('HEAD');
    if (!(await succeeds(['rev-parse', '--verify', '--quiet', LATEST_REF]))) return base;
    base.latest = await describe(LATEST_REF);
    // Alles von GitHub ist schon da (auch, wenn der Ordner voraus ist).
    if (await succeeds(['merge-base', '--is-ancestor', LATEST_REF, 'HEAD'])) return base;

    const range = `HEAD..${LATEST_REF}`;
    const log = await git(['log', '--no-merges', `--max-count=${MAX_CHANGES}`, `--format=%cI${SEP}%s`, range]);
    base.changes = log.split(/\r?\n/).filter(Boolean).map((line) => {
      const [date, title] = line.split(SEP);
      return { date, title };
    });
    base.count = Number(await git(['rev-list', '--count', '--no-merges', range]));

    const own = (await dirtyFiles()).filter((f) => f !== LOCK_FILE);
    if (!(await succeeds(['merge-base', '--is-ancestor', 'HEAD', LATEST_REF]))) {
      base.blocker = 'Dieser Ordner hat eigene Commits, die nicht im Hauptzweig auf GitHub sind. Damit sie nicht verloren gehen, bitte von Hand zusammenführen.';
    } else if (own.length) {
      const names = own.slice(0, 3).join(', ') + (own.length > 3 ? ` und ${own.length - 3} weitere` : '');
      base.blocker = `Am Code gibt es eigene Änderungen (${names}). Damit sie nicht verloren gehen, bitte erst sichern oder verwerfen.`;
    }
    return { ...base, state: base.blocker ? 'blockiert' : 'neu' };
  }

  // Neuesten Stand holen; danach liegt er schon lokal bereit zum Einspielen.
  async function check() {
    if (isGit()) {
      const r = await raw(['fetch', '--quiet', '--no-tags', '--no-write-fetch-head', url, `+refs/heads/${BRANCH}:${LATEST_REF}`], { timeoutMs: 120_000 });
      if (r.code !== 0) throw new Error(`GitHub ist nicht erreichbar: ${tail(r.stderr) || 'keine Antwort'}`);
    }
    return status();
  }

  return { status, check, git, dirtyFiles };
}

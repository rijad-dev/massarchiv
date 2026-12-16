// Browser-Auswahl: Erkennung, Auflösung und Start eines beliebigen installierten
// Browsers. Einzige Quelle für beides — die Server-Route /api/open-external und
// den Launcher (scripts/open-app.js), damit App-Fenster und externe Links
// garantiert denselben Browser benutzen.
//
// Bewusst KEINE feste Browser-Liste: detectBrowsers() liefert nur Vorschläge
// fürs Dropdown, maßgeblich ist immer der frei eingetragene Pfad bzw. Befehl.
//
// Sicherheit: gestartet wird ausschließlich über spawn() mit getrennten
// Argumenten — nie über eine Shell und nie mit einer aus dem Request
// stammenden Programmangabe (das Executable kommt aus den gespeicherten
// App-Einstellungen, aus dem Request kommt nur die URL).

import fs from 'fs';
import path from 'path';
import os from 'os';
import { spawn, execFileSync } from 'child_process';

// Chromium-Abkömmlinge verstehen --app/--user-data-dir; Firefox nicht.
const CHROMIUM_MARKERS = ['chrome', 'msedge', 'edge', 'brave', 'vivaldi', 'opera', 'chromium', 'thorium', 'ungoogled'];
const FIREFOX_MARKERS = ['firefox', 'librewolf', 'waterfox', 'floorp', 'zen'];

function exeKey(exe) {
  // Beide Trenner, damit Windows-Pfade auch auf anderen Systemen richtig zerfallen.
  return String(exe || '').split(/[\\/]/).pop().trim().toLowerCase().replace(/\.(exe|app)$/, '');
}

export function browserFamily(exe) {
  const key = exeKey(exe);
  if (FIREFOX_MARKERS.some(m => key.includes(m))) return 'firefox';
  if (CHROMIUM_MARKERS.some(m => key.includes(m))) return 'chromium';
  return 'unknown';
}

// Nur bekannte Browser dürfen gestartet werden. Ohne diese Liste könnte eine
// manipulierte Einstellung ein beliebiges Programm (z. B. mshta.exe) starten.
const KNOWN_BROWSERS = new Set([
  'chrome', 'google chrome', 'google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser',
  'msedge', 'microsoft edge', 'microsoft-edge', 'microsoft-edge-stable',
  'brave', 'brave browser', 'brave-browser', 'vivaldi', 'opera', 'thorium',
  'firefox', 'librewolf', 'waterfox', 'floorp', 'zen',
]);

export function isKnownBrowserExecutable(exe) {
  return KNOWN_BROWSERS.has(exeKey(exe));
}

// Nur echte Web-URLs zulassen. Verhindert, dass über /api/open-external
// javascript:, file: oder data: an einen Browserprozess durchgereicht werden.
export function isSafeExternalUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

// Name eines Profilordners im Browser („Default“, „Profile 1“). Beginnt mit
// einem Buchstaben, damit daraus nie ein weiteres Argument („--…“) wird.
export function isSafeProfileName(name) {
  return typeof name === 'string' && /^[A-Za-z][A-Za-z0-9 _-]{0,39}$/.test(name);
}

// Baut die Kommandozeile für einen Browser. Rein (keine I/O) und deshalb
// vollständig unit-getestet.
//   appWindow=true  → rahmenloses App-Fenster (nur Chromium-Familie), eigenes Profil
//   appWindow=false → normaler Tab im laufenden Browser (externe Links)
//   browserProfile  → statt des eigenen Profils ein Profil des Browsers selbst
//                     (Chromium-Familie), für App-Fenster und Links gleich:
//                     mit dessen Anmeldungen und Erweiterungen
export function buildLaunchArgv({ exe, url, appWindow = false, profileDir = '', browserProfile = '' } = {}) {
  const target = String(url || '');
  const family = browserFamily(exe);
  const shared = family === 'chromium' && isSafeProfileName(browserProfile) ? `--profile-directory=${browserProfile}` : null;
  if (!appWindow) return shared ? [shared, target] : [target];

  if (family === 'chromium') {
    const argv = [`--app=${target}`];
    if (shared) argv.push(shared);
    else if (profileDir) argv.push(`--user-data-dir=${profileDir}`);
    argv.push('--no-first-run', '--no-default-browser-check');
    return argv;
  }
  if (family === 'firefox') {
    // Firefox kennt kein --app; ein eigenes Fenster ist das Nächstbeste.
    return ['-new-window', target];
  }
  return [target];
}

// Sucht einen bloßen Befehlsnamen (z. B. "firefox") in PATH. Gibt den Namen
// unverändert zurück, wenn nichts gefunden wurde — spawn() entscheidet dann.
function lookupInPath(command, { platform = process.platform, existsSync = fs.existsSync, env = process.env } = {}) {
  const dirs = String(env.PATH || '').split(platform === 'win32' ? ';' : ':').filter(Boolean);
  const exts = platform === 'win32'
    ? String(env.PATHEXT || '.EXE;.CMD;.BAT').split(';').filter(Boolean)
    : [''];
  for (const dir of dirs) {
    for (const ext of exts) {
      const candidate = path.join(dir, command + ext);
      if (existsSync(candidate)) return candidate;
    }
  }
  return null;
}

// Ermittelt das zu startende Programm aus der gespeicherten Einstellung.
// deps ist injizierbar, damit die Logik ohne echtes Dateisystem testbar ist.
//   → { ok: true, exe }             eigener Browser, gefunden
//   → { ok: true, system: true }    Systemstandard verwenden
//   → { ok: false, reason }         konfiguriert, aber nicht auffindbar
export function resolveBrowserExecutable(browser, deps = {}) {
  const { existsSync = fs.existsSync, platform = process.platform, env = process.env } = deps;
  const setting = browser && typeof browser === 'object' ? browser : {};
  const raw = String(setting.path || '').trim().replace(/^"(.*)"$/, '$1');

  if (setting.mode !== 'custom' || !raw) return { ok: true, system: true };

  const notABrowser = { ok: false, reason: 'Nur bekannte Browser sind erlaubt (Chrome, Edge, Firefox, Brave, Vivaldi, Opera, Chromium).' };
  const looksLikePath = raw.includes('/') || raw.includes('\\');
  if (looksLikePath) {
    if (!existsSync(raw)) return { ok: false, reason: `Browser nicht gefunden: ${raw}` };
    if (!isKnownBrowserExecutable(raw)) return notABrowser;
    return { ok: true, exe: raw };
  }

  const found = lookupInPath(raw, { platform, existsSync, env });
  if (found && !isKnownBrowserExecutable(found)) return notABrowser;
  if (found) return { ok: true, exe: found };
  return { ok: false, reason: `Browser „${raw}" wurde nicht im Suchpfad (PATH) gefunden` };
}

// Prüft eine Nutzereingabe aus den Einstellungen, ohne etwas zu starten.
export function validateBrowserPath(rawPath) {
  const result = resolveBrowserExecutable({ mode: 'custom', path: rawPath });
  if (!String(rawPath || '').trim()) return { ok: false, error: 'Bitte einen Pfad oder Befehl eingeben.' };
  if (!result.ok) return { ok: false, error: result.reason };
  return { ok: true, resolved: result.exe };
}

// --- Erkennung installierter Browser (nur Vorschläge fürs Dropdown) --------

const WINDOWS_CANDIDATES = [
  ['Google Chrome', 'Google\\Chrome\\Application\\chrome.exe'],
  ['Microsoft Edge', 'Microsoft\\Edge\\Application\\msedge.exe'],
  ['Mozilla Firefox', 'Mozilla Firefox\\firefox.exe'],
  ['Brave', 'BraveSoftware\\Brave-Browser\\Application\\brave.exe'],
  ['Vivaldi', 'Vivaldi\\Application\\vivaldi.exe'],
  ['Opera', 'Opera\\opera.exe'],
  ['Chromium', 'Chromium\\Application\\chrome.exe'],
];

const MAC_CANDIDATES = [
  ['Google Chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'],
  ['Microsoft Edge', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'],
  ['Firefox', '/Applications/Firefox.app/Contents/MacOS/firefox'],
  ['Brave', '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser'],
  ['Vivaldi', '/Applications/Vivaldi.app/Contents/MacOS/Vivaldi'],
  ['Chromium', '/Applications/Chromium.app/Contents/MacOS/Chromium'],
];

const LINUX_CANDIDATES = [
  ['Google Chrome', 'google-chrome'],
  ['Chromium', 'chromium'],
  ['Firefox', 'firefox'],
  ['Brave', 'brave-browser'],
  ['Vivaldi', 'vivaldi'],
  ['Microsoft Edge', 'microsoft-edge'],
];

// Anzeigename eines Registry-Schlüssels (Standardwert). Der Schlüsselname selbst
// ist oft technisch („Comet.QPW4Y…"), der Standardwert dagegen lesbar.
function readRegistryDisplayName(key) {
  try {
    const out = execFileSync('reg', ['query', key, '/ve'], { encoding: 'utf8', timeout: 4000, windowsHide: true });
    const match = out.match(/REG_(?:SZ|EXPAND_SZ)\s+(.+)/);
    const name = match ? match[1].trim() : '';
    return name && name !== '(Wert nicht festgelegt)' && !name.startsWith('@') ? name : '';
  } catch {
    return '';
  }
}

// Liest die von Windows registrierten Browser aus der Registry — findet auch
// exotische Installationen, die in keiner Kandidatenliste stehen.
function detectWindowsRegistryBrowsers() {
  const found = [];
  for (const root of ['HKLM', 'HKCU']) {
    let listing;
    try {
      listing = execFileSync('reg', ['query', `${root}\\SOFTWARE\\Clients\\StartMenuInternet`], {
        encoding: 'utf8', timeout: 4000, windowsHide: true,
      });
    } catch { continue; }

    for (const line of listing.split(/\r?\n/)) {
      const key = line.trim();
      if (!key.includes('StartMenuInternet\\')) continue;
      try {
        const cmd = execFileSync('reg', ['query', `${key}\\shell\\open\\command`, '/ve'], {
          encoding: 'utf8', timeout: 4000, windowsHide: true,
        });
        const match = cmd.match(/REG_(?:SZ|EXPAND_SZ)\s+(.+)/);
        if (!match) continue;
        const exe = match[1].trim().replace(/^"(.*)"$/, '$1');
        if (!fs.existsSync(exe)) continue;
        found.push({ id: exe.toLowerCase(), name: readRegistryDisplayName(key) || path.basename(exe), path: exe });
      } catch { /* einzelner Eintrag unlesbar — überspringen */ }
    }
  }
  return found;
}

// Best-Effort: wirft nie, liefert im Zweifel eine leere Liste.
export function detectBrowsers() {
  const found = [];
  const push = (name, exe) => {
    if (!exe) return;
    const id = exe.toLowerCase();
    if (found.some(b => b.id === id)) return;
    found.push({ id, name, path: exe });
  };

  try {
    if (process.platform === 'win32') {
      const roots = [
        process.env['ProgramFiles'],
        process.env['ProgramFiles(x86)'],
        process.env['LOCALAPPDATA'],
      ].filter(Boolean);
      for (const [name, rel] of WINDOWS_CANDIDATES) {
        for (const root of roots) {
          const exe = path.join(root, rel);
          if (fs.existsSync(exe)) { push(name, exe); break; }
        }
      }
      for (const entry of detectWindowsRegistryBrowsers()) push(entry.name, entry.path);
    } else if (process.platform === 'darwin') {
      for (const [name, exe] of MAC_CANDIDATES) {
        if (fs.existsSync(exe)) push(name, exe);
      }
    } else {
      for (const [name, cmd] of LINUX_CANDIDATES) {
        const exe = lookupInPath(cmd);
        if (exe) push(name, exe);
      }
    }
  } catch {
    // Erkennung ist reiner Komfort — bei Problemen bleibt das freie Textfeld.
  }
  return found;
}

// --- Profile eines Browsers (nur Vorschläge fürs Dropdown) -----------------

// Wo ein Chromium-Browser unter Windows seine Profile ablegt.
const WINDOWS_USER_DATA = {
  chrome: ['Google', 'Chrome', 'User Data'],
  msedge: ['Microsoft', 'Edge', 'User Data'],
  brave: ['BraveSoftware', 'Brave-Browser', 'User Data'],
  vivaldi: ['Vivaldi', 'User Data'],
};

function userDataDir(exe, { platform, env }) {
  if (platform !== 'win32' || !env.LOCALAPPDATA) return null;
  const key = exeKey(exe);
  const parts = key === 'chrome' && /chromium/i.test(String(exe)) ? ['Chromium', 'User Data'] : WINDOWS_USER_DATA[key];
  return parts ? path.win32.join(env.LOCALAPPDATA, ...parts) : null;
}

// Liest die Profile aus „Local State“: Ordner, angezeigter Name und das zuletzt
// benutzte. Best-Effort, wirft nie. Erkannt wird unter Windows.
//   → { profiles: [{ dir, name }], lastUsed }
export function detectBrowserProfiles(exe, deps = {}) {
  const { platform = process.platform, env = process.env, readFileSync = fs.readFileSync } = deps;
  const none = { profiles: [], lastUsed: null };
  const dir = userDataDir(exe, { platform, env });
  if (!dir) return none;
  try {
    const state = JSON.parse(readFileSync(path.win32.join(dir, 'Local State'), 'utf8'));
    const cache = state?.profile?.info_cache;
    if (!cache || typeof cache !== 'object') return none;
    const number = (d) => (d === 'Default' ? 0 : Number(/^Profile (\d+)$/.exec(d)?.[1] ?? 1e6));
    const profiles = Object.entries(cache)
      .filter(([d]) => isSafeProfileName(d))
      .map(([d, info]) => ({ dir: d, name: String(info?.name || d).slice(0, 80) }))
      .sort((a, b) => number(a.dir) - number(b.dir) || a.dir.localeCompare(b.dir));
    const last = state.profile.last_used;
    return { profiles, lastUsed: profiles.some((p) => p.dir === last) ? last : null };
  } catch {
    return none;
  }
}

// --- Starten ---------------------------------------------------------------

function spawnDetached(command, argv) {
  const child = spawn(command, argv, { detached: true, stdio: 'ignore', windowsHide: false });
  child.unref();
  return child;
}

// Öffnet eine URL im Standard-Handler des Betriebssystems.
export function openWithSystemDefault(url) {
  if (process.platform === 'win32') {
    // rundll32 statt `cmd /c start` — kein Shell-Parsing der URL.
    spawnDetached('rundll32', ['url.dll,FileProtocolHandler', url]);
  } else if (process.platform === 'darwin') {
    spawnDetached('open', [url]);
  } else {
    spawnDetached('xdg-open', [url]);
  }
}

// Standard-Profilordner für App-Fenster (Chromium-Familie). Getrennt je Browser,
// damit ein Wechsel nicht auf ein fremdes Profil trifft.
// Edge behält bewusst den historischen Ordnernamen „EdgeProfile" — dort liegen
// bei bestehenden Installationen die App-Einstellungen (localStorage).
export function defaultProfileDir(exe) {
  const base = process.platform === 'win32'
    ? (process.env.LOCALAPPDATA || os.homedir())
    : path.join(os.homedir(), '.config');
  const key = exeKey(exe);
  const folder = key === 'msedge' ? 'EdgeProfile' : `${key || 'browser'}-profile`;
  return path.join(base, 'Massarchiv', folder);
}

// Öffnet `url` im konfigurierten Browser. Jeder Fehler — kein Pfad, Programm
// weg, Start scheitert — fällt auf den Systemstandard zurück, damit ein Link
// nie einfach ins Leere klickt.
//   → { ok, usedFallback, error, exe }
export function openUrl({ url, browser, appWindow = false, profileDir } = {}) {
  if (!isSafeExternalUrl(url)) {
    return { ok: false, usedFallback: false, error: 'Nur http(s)-Adressen können geöffnet werden.' };
  }

  const resolved = resolveBrowserExecutable(browser);
  if (resolved.ok && resolved.exe) {
    try {
      const dir = appWindow ? (profileDir || defaultProfileDir(resolved.exe)) : '';
      const browserProfile = isSafeProfileName(browser?.profile) ? browser.profile : '';
      spawnDetached(resolved.exe, buildLaunchArgv({ exe: resolved.exe, url, appWindow, profileDir: dir, browserProfile }));
      return { ok: true, usedFallback: false, error: null, exe: resolved.exe };
    } catch (e) {
      return fallback(url, `Browser konnte nicht gestartet werden: ${e.message}`);
    }
  }

  if (!resolved.ok) return fallback(url, resolved.reason);

  // Systemstandard war ausdrücklich gewünscht — App-Fenster versuchen wir dabei
  // weiterhin über einen erkannten Chromium-Browser, Edge zuerst (das ist das
  // bisherige Launcher-Verhalten inkl. vorhandenem Profilordner), sonst ganz
  // normal über den Standard-Handler.
  if (appWindow) {
    const chromiumBrowsers = detectBrowsers().filter(b => browserFamily(b.path) === 'chromium');
    const chromium = chromiumBrowsers.find(b => exeKey(b.path) === 'msedge') || chromiumBrowsers[0];
    if (chromium) {
      try {
        const dir = profileDir || defaultProfileDir(chromium.path);
        spawnDetached(chromium.path, buildLaunchArgv({ exe: chromium.path, url, appWindow: true, profileDir: dir }));
        return { ok: true, usedFallback: false, error: null, exe: chromium.path };
      } catch { /* unten im Standard-Handler weiter */ }
    }
  }

  try {
    openWithSystemDefault(url);
    return { ok: true, usedFallback: false, error: null, exe: null };
  } catch (e) {
    return { ok: false, usedFallback: false, error: `Kein Browser konnte geöffnet werden: ${e.message}` };
  }
}

function fallback(url, reason) {
  try {
    openWithSystemDefault(url);
    return { ok: true, usedFallback: true, error: reason };
  } catch (e) {
    return { ok: false, usedFallback: true, error: `${reason} — auch der Standardbrowser ließ sich nicht öffnen (${e.message}).` };
  }
}

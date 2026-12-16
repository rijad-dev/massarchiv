import { describe, it, expect } from 'vitest';
import {
  isSafeExternalUrl,
  buildLaunchArgv,
  browserFamily,
  resolveBrowserExecutable,
  validateBrowserPath,
  defaultProfileDir,
  isSafeProfileName,
  detectBrowserProfiles,
} from '../browser-launcher.js';

const URL_APP = 'http://localhost:4215';

describe('isSafeExternalUrl', () => {
  it('erlaubt http und https', () => {
    expect(isSafeExternalUrl('http://localhost:4215')).toBe(true);
    expect(isSafeExternalUrl('https://www.zalando.de/artikel')).toBe(true);
  });

  it('lehnt alles andere ab', () => {
    expect(isSafeExternalUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeExternalUrl('file:///C:/Windows/system32')).toBe(false);
    expect(isSafeExternalUrl('data:text/html,<h1>x</h1>')).toBe(false);
    expect(isSafeExternalUrl('ftp://example.com')).toBe(false);
  });

  it('lehnt Leeres und Nicht-Strings ab', () => {
    expect(isSafeExternalUrl('')).toBe(false);
    expect(isSafeExternalUrl('   ')).toBe(false);
    expect(isSafeExternalUrl(null)).toBe(false);
    expect(isSafeExternalUrl(undefined)).toBe(false);
    expect(isSafeExternalUrl(42)).toBe(false);
    expect(isSafeExternalUrl('kein-link')).toBe(false);
  });
});

describe('browserFamily', () => {
  it('erkennt die Chromium-Familie', () => {
    expect(browserFamily('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe')).toBe('chromium');
    expect(browserFamily('msedge.exe')).toBe('chromium');
    expect(browserFamily('/usr/bin/brave-browser')).toBe('chromium');
    expect(browserFamily('vivaldi')).toBe('chromium');
    expect(browserFamily('chromium')).toBe('chromium');
  });

  it('erkennt Firefox und Abkömmlinge', () => {
    expect(browserFamily('C:\\Program Files\\Mozilla Firefox\\firefox.exe')).toBe('firefox');
    expect(browserFamily('librewolf')).toBe('firefox');
  });

  it('behandelt Unbekanntes neutral', () => {
    expect(browserFamily('mein-eigener-browser')).toBe('unknown');
    expect(browserFamily('')).toBe('unknown');
  });
});

describe('buildLaunchArgv', () => {
  it('Chromium-Familie: rahmenloses App-Fenster mit eigenem Profil', () => {
    const argv = buildLaunchArgv({ exe: 'msedge.exe', url: URL_APP, appWindow: true, profileDir: 'C:\\p' });
    expect(argv).toEqual([
      `--app=${URL_APP}`,
      '--user-data-dir=C:\\p',
      '--no-first-run',
      '--no-default-browser-check',
    ]);
  });

  it('Chromium ohne Profilordner: kein leeres --user-data-dir', () => {
    const argv = buildLaunchArgv({ exe: 'chrome.exe', url: URL_APP, appWindow: true });
    expect(argv).toContain(`--app=${URL_APP}`);
    expect(argv.some(a => a.startsWith('--user-data-dir'))).toBe(false);
  });

  it('Brave und Vivaldi verhalten sich wie Chrome', () => {
    for (const exe of ['brave.exe', 'vivaldi.exe', 'chromium']) {
      expect(buildLaunchArgv({ exe, url: URL_APP, appWindow: true })).toContain(`--app=${URL_APP}`);
    }
  });

  it('Firefox: eigenes Fenster, kein --app und kein --user-data-dir', () => {
    const argv = buildLaunchArgv({ exe: 'firefox.exe', url: URL_APP, appWindow: true, profileDir: 'C:\\p' });
    expect(argv).toEqual(['-new-window', URL_APP]);
  });

  it('unbekannter Browser: nur die URL', () => {
    expect(buildLaunchArgv({ exe: 'exotic-browser', url: URL_APP, appWindow: true })).toEqual([URL_APP]);
  });

  it('externe Links (ohne App-Fenster): immer nur die URL', () => {
    expect(buildLaunchArgv({ exe: 'msedge.exe', url: 'https://example.com' })).toEqual(['https://example.com']);
    expect(buildLaunchArgv({ exe: 'firefox.exe', url: 'https://example.com', appWindow: false })).toEqual(['https://example.com']);
  });

  it('mit Browser-Profil: App-Fenster und Links im selben Profil, ohne eigenes Profil', () => {
    const app = buildLaunchArgv({ exe: 'chrome.exe', url: URL_APP, appWindow: true, profileDir: 'C:\\p', browserProfile: 'Profile 2' });
    expect(app).toEqual([`--app=${URL_APP}`, '--profile-directory=Profile 2', '--no-first-run', '--no-default-browser-check']);
    expect(buildLaunchArgv({ exe: 'chrome.exe', url: 'https://example.com', browserProfile: 'Profile 2' })).toEqual(['--profile-directory=Profile 2', 'https://example.com']);
  });

  it('Browser-Profil gilt nur für die Chromium-Familie und nur mit sicherem Namen', () => {
    expect(buildLaunchArgv({ exe: 'firefox.exe', url: 'https://example.com', browserProfile: 'Profile 2' })).toEqual(['https://example.com']);
    for (const bad of ['--disable-web-security', '../x', 'Profil"1', '', 7]) {
      const argv = buildLaunchArgv({ exe: 'chrome.exe', url: URL_APP, appWindow: true, profileDir: 'C:\\p', browserProfile: bad });
      expect(argv).toContain('--user-data-dir=C:\\p');
      expect(argv.some((a) => a.startsWith('--profile-directory'))).toBe(false);
    }
  });
});

describe('isSafeProfileName', () => {
  it('erlaubt die Ordnernamen der Browser', () => {
    for (const ok of ['Default', 'Profile 1', 'Profile 12', 'Guest Profile']) expect(isSafeProfileName(ok)).toBe(true);
  });

  it('lehnt Argumente, Pfade und Sonderzeichen ab', () => {
    for (const bad of ['--app=x', '-x', '../Default', 'Profile\\1', 'a"b', ' Default', '', null, 'x'.repeat(41)]) expect(isSafeProfileName(bad)).toBe(false);
  });
});

describe('detectBrowserProfiles', () => {
  const env = { LOCALAPPDATA: 'C:\\Users\\nutzer\\AppData\\Local' };
  const state = {
    profile: {
      last_used: 'Profile 3',
      info_cache: { 'Profile 3': { name: 'Arbeit' }, Default: { name: 'Privat' }, 'Profile 10': { name: 'Test' }, '--böse': { name: 'x' } },
    },
  };
  const reader = (expected, content) => (file) => {
    if (file !== expected) throw new Error(`unerwartet: ${file}`);
    return JSON.stringify(content);
  };

  it('liest Chrome-Profile aus Local State, sortiert und mit zuletzt benutztem', () => {
    const file = 'C:\\Users\\nutzer\\AppData\\Local\\Google\\Chrome\\User Data\\Local State';
    const r = detectBrowserProfiles('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', { platform: 'win32', env, readFileSync: reader(file, state) });
    expect(r).toEqual({
      profiles: [{ dir: 'Default', name: 'Privat' }, { dir: 'Profile 3', name: 'Arbeit' }, { dir: 'Profile 10', name: 'Test' }],
      lastUsed: 'Profile 3',
    });
  });

  it('kennt Edge und Brave', () => {
    const edge = 'C:\\Users\\nutzer\\AppData\\Local\\Microsoft\\Edge\\User Data\\Local State';
    expect(detectBrowserProfiles('msedge.exe', { platform: 'win32', env, readFileSync: reader(edge, state) }).profiles).toHaveLength(3);
    const brave = 'C:\\Users\\nutzer\\AppData\\Local\\BraveSoftware\\Brave-Browser\\User Data\\Local State';
    expect(detectBrowserProfiles('brave.exe', { platform: 'win32', env, readFileSync: reader(brave, state) }).profiles).toHaveLength(3);
  });

  it('liefert ohne Datei, bei kaputtem Inhalt oder anderem Browser nichts, statt zu werfen', () => {
    const none = { profiles: [], lastUsed: null };
    const missing = () => { throw new Error('ENOENT'); };
    expect(detectBrowserProfiles('chrome.exe', { platform: 'win32', env, readFileSync: missing })).toEqual(none);
    expect(detectBrowserProfiles('chrome.exe', { platform: 'win32', env, readFileSync: () => '{kaputt' })).toEqual(none);
    expect(detectBrowserProfiles('firefox.exe', { platform: 'win32', env, readFileSync: missing })).toEqual(none);
    expect(detectBrowserProfiles('chrome.exe', { platform: 'linux', env, readFileSync: missing })).toEqual(none);
  });
});

describe('resolveBrowserExecutable', () => {
  const deps = (existing = []) => ({
    existsSync: (p) => existing.includes(p),
    platform: 'win32',
    env: { PATH: 'C:\\bin;C:\\tools', PATHEXT: '.EXE' },
  });

  it('ohne eigene Wahl → Systemstandard', () => {
    expect(resolveBrowserExecutable({ mode: 'default', path: '' }, deps())).toEqual({ ok: true, system: true });
    expect(resolveBrowserExecutable(undefined, deps())).toEqual({ ok: true, system: true });
    expect(resolveBrowserExecutable({}, deps())).toEqual({ ok: true, system: true });
  });

  it('leerer Pfad trotz mode=custom → Systemstandard statt Fehler', () => {
    expect(resolveBrowserExecutable({ mode: 'custom', path: '  ' }, deps())).toEqual({ ok: true, system: true });
  });

  it('vorhandener Pfad wird übernommen', () => {
    const exe = 'C:\\Program Files\\Mozilla Firefox\\firefox.exe';
    expect(resolveBrowserExecutable({ mode: 'custom', path: exe }, deps([exe]))).toEqual({ ok: true, exe });
  });

  it('Anführungszeichen um den Pfad stören nicht', () => {
    const exe = 'C:\\Program Files\\Mozilla Firefox\\firefox.exe';
    expect(resolveBrowserExecutable({ mode: 'custom', path: `"${exe}"` }, deps([exe]))).toEqual({ ok: true, exe });
  });

  it('fehlender Pfad → nicht ok (löst den Rückfall auf den Standardbrowser aus)', () => {
    const result = resolveBrowserExecutable({ mode: 'custom', path: 'C:\\gibtsnicht\\foo.exe' }, deps());
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/nicht gefunden/i);
  });

  it('bloßer Befehl wird im Suchpfad aufgelöst', () => {
    const result = resolveBrowserExecutable({ mode: 'custom', path: 'firefox' }, deps(['C:\\tools\\firefox.EXE']));
    expect(result).toEqual({ ok: true, exe: 'C:\\tools\\firefox.EXE' });
  });

  it('unbekannter Befehl → nicht ok mit Hinweis auf den PATH', () => {
    const result = resolveBrowserExecutable({ mode: 'custom', path: 'gibtsnicht' }, deps());
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/PATH/);
  });
});

describe('validateBrowserPath', () => {
  it('leere Eingabe wird mit Hinweis abgelehnt', () => {
    expect(validateBrowserPath('').ok).toBe(false);
    expect(validateBrowserPath('   ').error).toMatch(/Pfad oder Befehl/i);
  });

  it('nicht vorhandene Datei wird abgelehnt', () => {
    // Enthält einen Pfadtrenner → wird als Pfad geprüft, unabhängig vom Betriebssystem.
    const result = validateBrowserPath('/definitiv/nicht/vorhanden/browser-x9');
    expect(result.ok).toBe(false);
    expect(result.error).toBeTruthy();
  });
});

describe('defaultProfileDir', () => {
  it('behält für Edge den historischen Ordner (bestehende Einstellungen bleiben erhalten)', () => {
    expect(defaultProfileDir('C:\\...\\msedge.exe').endsWith('EdgeProfile')).toBe(true);
  });

  it('gibt jedem anderen Browser ein eigenes Profil', () => {
    expect(defaultProfileDir('chrome.exe')).not.toEqual(defaultProfileDir('brave.exe'));
  });
});

import { describe, it, expect } from 'vitest';
import { hostGuard } from '../../server/security.js';
import { EXTENSION_ID } from '../../shared/extension.js';
import { isKnownBrowserExecutable, resolveBrowserExecutable, validateBrowserPath } from '../../browser-launcher.js';

function run(guard, { host, method = 'GET', origin, url = '/api/history' }) {
  let status = 200;
  let nexted = false;
  const req = { headers: { host, origin }, method, originalUrl: url };
  const res = {
    status(s) { status = s; return this; },
    json() { return this; },
  };
  guard(req, res, () => { nexted = true; });
  return { status, nexted };
}

describe('hostGuard', () => {
  const guard = hostGuard({ getPort: () => 4215 });

  it('lässt die Maßarchiv-Erweiterung nur auf /api/ext/ schreiben', () => {
    const ext = `chrome-extension://${EXTENSION_ID}`;
    expect(run(guard, { host: '127.0.0.1:4215', method: 'POST', origin: ext, url: '/api/ext/page' }).nexted).toBe(true);
    expect(run(guard, { host: '127.0.0.1:4215', method: 'POST', origin: ext, url: '/api/history' }).status).toBe(403);
    expect(run(guard, { host: '127.0.0.1:4215', method: 'POST', origin: ext, url: '/api/ext/../history' }).status).toBe(403);
    expect(run(guard, { host: '127.0.0.1:4215', method: 'POST', origin: 'chrome-extension://abcdefghijklmnopabcdefghijklmnop', url: '/api/ext/page' }).status).toBe(403);
    expect(run(guard, { host: '127.0.0.1:4215', method: 'POST', origin: 'https://evil.example', url: '/api/ext/page' }).status).toBe(403);
  });

  it('lässt localhost und 127.0.0.1 mit dem richtigen Port durch', () => {
    expect(run(guard, { host: 'localhost:4215' }).nexted).toBe(true);
    expect(run(guard, { host: '127.0.0.1:4215' }).nexted).toBe(true);
    expect(run(guard, { host: '[::1]:4215' }).nexted).toBe(true);
  });

  it('blockt fremde Hosts (DNS-Rebinding)', () => {
    expect(run(guard, { host: 'evil.example:4215' })).toEqual({ status: 403, nexted: false });
    expect(run(guard, { host: 'localhost:9999' }).status).toBe(403);
    expect(run(guard, { host: undefined }).status).toBe(403);
  });

  it('blockt schreibende Anfragen fremder Herkunft', () => {
    expect(run(guard, { host: 'localhost:4215', method: 'POST', origin: 'http://evil.example' }).status).toBe(403);
    expect(run(guard, { host: 'localhost:4215', method: 'POST', origin: 'null' }).status).toBe(403);
  });

  it('erlaubt die eigene Herkunft, den Dev-Server und Anfragen ohne Origin', () => {
    expect(run(guard, { host: 'localhost:4215', method: 'POST', origin: 'http://localhost:4215' }).nexted).toBe(true);
    expect(run(guard, { host: 'localhost:4215', method: 'POST', origin: 'http://localhost:5173' }).nexted).toBe(true);
    expect(run(guard, { host: 'localhost:4215', method: 'POST' }).nexted).toBe(true);
  });
});

describe('Browser-Allowlist', () => {
  it('kennt die üblichen Browser', () => {
    for (const exe of ['msedge.exe', 'C:\\x\\chrome.exe', 'firefox', 'brave.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'google-chrome-stable']) {
      expect(isKnownBrowserExecutable(exe)).toBe(true);
    }
  });

  it('lehnt beliebige Programme ab', () => {
    for (const exe of ['C:\\Windows\\System32\\mshta.exe', 'cmd.exe', 'powershell.exe', 'knowledge.exe', 'C:\\tools\\chrome-hack.exe', '']) {
      expect(isKnownBrowserExecutable(exe)).toBe(false);
    }
  });

  it('startet kein unbekanntes Programm, auch wenn es existiert', () => {
    const exe = 'C:\\Windows\\System32\\mshta.exe';
    const deps = { existsSync: (p) => p === exe, platform: 'win32', env: { PATH: '', PATHEXT: '.EXE' } };
    const r = resolveBrowserExecutable({ mode: 'custom', path: exe }, deps);
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/bekannte Browser/);
  });

  it('weist ein unbekanntes Programm schon beim Prüfen ab', () => {
    expect(validateBrowserPath('C:\\Windows\\System32\\mshta.exe').ok).toBe(false);
  });
});

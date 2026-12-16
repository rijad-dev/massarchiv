import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { EXTENSION_ID } from '../../shared/extension.js';

const dir = path.join(__dirname, '..', '..', 'extension');
const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));

describe('Manifest der Erweiterung', () => {
  it('ergibt über den öffentlichen Schlüssel genau die ID, die der Server erlaubt', () => {
    const hex = crypto.createHash('sha256').update(Buffer.from(manifest.key, 'base64')).digest('hex').slice(0, 32);
    const id = [...hex].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
    expect(id).toBe(EXTENSION_ID);
  });

  it('fragt nur nach den nötigen Rechten', () => {
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.permissions.sort()).toEqual(['activeTab', 'downloads', 'pageCapture', 'scripting', 'storage']);
    expect(manifest.host_permissions).toEqual(expect.arrayContaining(['http://127.0.0.1/*', 'http://localhost/*']));
    expect(manifest.host_permissions).not.toContain('<all_urls>');
    expect(manifest.optional_host_permissions).toEqual(['https://*/*', 'http://*/*']);
  });

  it('hat alle Dateien, auf die es zeigt', () => {
    const files = [manifest.action.default_popup, ...Object.values(manifest.icons), ...Object.values(manifest.action.default_icon)];
    for (const f of files) expect(fs.existsSync(path.join(dir, f)), f).toBe(true);
  });

  it('liest doppel.fit nur mit einem eigenen Skript, das es mitbringt, schon vor der Weiterleitung', () => {
    expect(manifest.content_scripts).toEqual([{ matches: ['https://doppel.fit/*'], js: ['doppel-count.js'], all_frames: true, run_at: 'document_start' }]);
    for (const f of manifest.content_scripts.flatMap((c) => c.js)) expect(fs.existsSync(path.join(dir, f)), f).toBe(true);
    expect(manifest.host_permissions).toContain('https://doppel.fit/*');
  });

  it('hat einen Hintergrund, der als Datei mitkommt', () => {
    expect(manifest.background).toEqual({ service_worker: 'background.js' });
    expect(fs.existsSync(path.join(dir, manifest.background.service_worker))).toBe(true);
  });

  it('enthält keinen privaten Schlüssel', () => {
    for (const f of fs.readdirSync(dir, { recursive: true })) {
      if (!/\.(js|json|html|css)$/.test(f)) continue;
      expect(fs.readFileSync(path.join(dir, f), 'utf8')).not.toMatch(/PRIVATE KEY/);
    }
  });
});

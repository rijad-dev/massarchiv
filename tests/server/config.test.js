import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { loadConfig } from '../../server/config.js';

describe('Konfiguration', () => {
  it('nutzt standardmäßig dist im Projekt und Port + 1 für die Seller-Ansicht', () => {
    const c = loadConfig({ MASSARCHIV_DATA_DIR: 'daten', MASSARCHIV_PORT: '4320' });
    expect(c.distDir).toBe(path.join(c.root, 'dist'));
    expect(c.webPort).toBe(4321);
    expect(c.cacheDir).toBe(path.join(path.resolve('daten'), 'cache'));
  });

  it('erlaubt eigenen Build-Ordner und eigenen Port für die Seller-Ansicht', () => {
    const c = loadConfig({ MASSARCHIV_PORT: '4320', MASSARCHIV_DIST_DIR: 'anderer-build', MASSARCHIV_WEB_PORT: '5999' });
    expect(c.distDir).toBe(path.resolve('anderer-build'));
    expect(c.webPort).toBe(5999);
  });

  it('wählt bei Port 0 (Tests) auch für die Seller-Ansicht einen freien Port', () => {
    expect(loadConfig({ MASSARCHIV_PORT: '0' }).webPort).toBe(0);
  });

  it('begrenzt den Yupoo-Cache auf 400 MB, einstellbar in vernünftigen Grenzen', () => {
    const MB = 1024 * 1024;
    expect(loadConfig({}).cacheMaxBytes).toBe(400 * MB);
    expect(loadConfig({ MASSARCHIV_CACHE_MB: '1000' }).cacheMaxBytes).toBe(1000 * MB);
    expect(loadConfig({ MASSARCHIV_CACHE_MB: '5' }).cacheMaxBytes).toBe(20 * MB);
    expect(loadConfig({ MASSARCHIV_CACHE_MB: '999999' }).cacheMaxBytes).toBe(20000 * MB);
    expect(loadConfig({ MASSARCHIV_CACHE_MB: 'viel' }).cacheMaxBytes).toBe(400 * MB);
    expect(loadConfig({ MASSARCHIV_CACHE_MB: '' }).cacheMaxBytes).toBe(400 * MB);
    expect(loadConfig({ MASSARCHIV_CACHE_MB: ' ' }).cacheMaxBytes).toBe(400 * MB);
    expect(loadConfig({ MASSARCHIV_CACHE_MB: '0' }).cacheMaxBytes).toBe(20 * MB);
    expect(loadConfig({ MASSARCHIV_CACHE_MB: '-5' }).cacheMaxBytes).toBe(20 * MB);
  });
});

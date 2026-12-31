// Alles, was in die geteilte Datei eingebettet wird, als Data-URLs. Die
// Dateien lädt die App erst beim Teilen, damit sie schlank startet.

import css from './page.css?raw';
import js from './page.js?raw';
import sans from '../../../assets/fonts/questrial/Questrial-latin.woff2?url';
import mono from '@fontsource/geist-mono/files/geist-mono-latin-400-normal.woff2?url';

const files = import.meta.glob('../../../assets/share/*.webp', { query: '?url', import: 'default', eager: true });

// Reihenfolge der Ordnerfarben: Nachbarn sollen sich deutlich unterscheiden.
const ORDER = [['rot-blau'], ['violett'], ['glut', true], ['gruen'], ['rose'], ['blau', true], ['gelb'], ['tuerkis'], ['nacht', true], ['sand']];

async function dataUrl(url, type) {
  if (url.startsWith('data:')) return url;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Die Seite ließ sich nicht bauen. Lade Maßarchiv neu.');
  const bytes = new Uint8Array(await res.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return `data:${type};base64,${btoa(binary)}`;
}
const art = (name) => dataUrl(files[`../../../assets/share/${name}.webp`], 'image/webp');

let loading = null;

export function loadPageAssets() {
  loading ??= Promise.all([
    dataUrl(sans, 'font/woff2'),
    dataUrl(mono, 'font/woff2'),
    Promise.all(ORDER.map(async ([name, dark = false]) => ({ image: await art(name), glow: await art(`${name}-glow`), dark }))),
  ]).then(([sansUrl, monoUrl, list]) => ({ css, js, fonts: { sans: sansUrl, mono: monoUrl }, art: list }))
    .catch((error) => { loading = null; throw error; });
  return loading;
}

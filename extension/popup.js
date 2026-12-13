// Popup der Maßarchiv-Erweiterung. Liest die offene Seite (nur auf Klick),
// zeigt die gefundenen Produktfotos und legt die Seite auf die Wunschliste.
// Yupoo-Alben und Weidian liest Maßarchiv selbst; bei allen anderen Seiten
// lädt die Erweiterung die gewählten Fotos im Browser und schickt sie mit.
// Außerdem: jede Seite als Website (.mhtml) oder als Text (.md) speichern.

import { collectPage } from './lib/collect.js';
import { pickImages } from './lib/images.js';
import { siteOf } from './lib/site.js';
import { toMarkdown, plainText, fileName } from './lib/markdown.js';
import { encodeImage } from './lib/encode.js';

const MAX_SEND = 30;
const DEFAULT_PICK = 24;
const PARALLEL = 4;

const $ = (id) => document.getElementById(id);
const state = { tab: null, page: null, site: null, images: [], selected: new Set(), port: 4215, connected: false, missing: [] };
const api = (p) => `http://127.0.0.1:${state.port}/api${p}`;

function say(el, text, tone) {
  el.textContent = text;
  if (tone) el.dataset.tone = tone;
  else delete el.dataset.tone;
}

// Zum Testen lässt sich ein Tab vorgeben (popup.html?tab=<id>); im Alltag ist
// es der aktive Tab, für den der Klick auf das Symbol den Zugriff freigibt.
async function targetTab() {
  const forced = Number(new URLSearchParams(location.search).get('tab'));
  if (Number.isInteger(forced) && forced > 0) return chrome.tabs.get(forced);
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function ping() {
  const conn = $('conn');
  try {
    const res = await fetch(api('/ext/ping'), { cache: 'no-store', signal: AbortSignal.timeout(3000) });
    const data = await res.json();
    state.connected = res.ok && data?.app === 'massarchiv';
  } catch {
    state.connected = false;
  }
  conn.dataset.state = state.connected ? 'ok' : 'aus';
  $('connText').textContent = state.connected ? 'verbunden' : 'nicht erreichbar';
  renderSend();
}

const originOf = (url) => {
  const u = new URL(url);
  return `${u.protocol}//${u.hostname}/*`;
};

// Bild-Hosts, für die noch kein Zugriff besteht (erst auf Klick erfragt).
async function updateMissing() {
  const origins = [...new Set([...state.selected].map(originOf))];
  const missing = [];
  for (const o of origins) if (!(await chrome.permissions.contains({ origins: [o] }))) missing.push(o);
  state.missing = missing;
  renderSend();
}

function renderSend() {
  const send = $('send');
  const count = state.selected.size;
  const reads = state.site?.serverReads;
  send.disabled = !state.connected || !state.page || (!reads && count === 0);
  if (!state.page) return;
  if (reads) say($('pick'), 'Maßarchiv liest diese Seite selbst, mit allen Fotos.');
  else if (!state.images.length) say($('pick'), 'Auf dieser Seite sind keine Produktfotos zu finden.');
  else {
    const extra = state.missing.length ? ` Für ${state.missing.length === 1 ? 'einen Bild-Host' : `${state.missing.length} Bild-Hosts`} fragt der Browser einmal nach.` : '';
    say($('pick'), `${count} von ${state.images.length} Fotos gewählt.${extra}`);
  }
  if (!state.connected) say($('msg'), 'Maßarchiv läuft nicht. Starte die App und öffne dieses Fenster neu.', 'error');
}

function renderGrid() {
  const grid = $('grid');
  grid.replaceChildren();
  if (state.site?.serverReads) return;
  state.images.forEach((url, i) => {
    const label = document.createElement('label');
    label.className = 'tile';
    const img = document.createElement('img');
    img.src = url;
    img.alt = `Foto ${i + 1}`;
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = state.selected.has(url);
    box.setAttribute('aria-label', `Foto ${i + 1} mitschicken`);
    box.addEventListener('change', () => {
      if (box.checked && state.selected.size >= MAX_SEND) {
        box.checked = false;
        say($('msg'), `Höchstens ${MAX_SEND} Fotos.`, 'error');
        return;
      }
      if (box.checked) state.selected.add(url);
      else state.selected.delete(url);
      updateMissing();
    });
    const tick = document.createElement('span');
    tick.className = 'tick';
    tick.textContent = '✓';
    tick.setAttribute('aria-hidden', 'true');
    label.append(img, box, tick);
    grid.append(label);
  });
}

async function encodeAll(urls) {
  const out = new Array(urls.length).fill(null);
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < urls.length) {
      const i = next++;
      try { out[i] = await encodeImage(urls[i]); } catch { /* Foto übersprungen */ }
      done += 1;
      say($('msg'), `Lädt Fotos … ${done}/${urls.length}`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, urls.length) }, worker));
  return out.filter(Boolean);
}

async function sendToWishlist() {
  // Zugriff zuerst erfragen, solange der Klick noch als Klick zählt.
  if (state.missing.length) {
    const ok = await chrome.permissions.request({ origins: state.missing });
    if (!ok) {
      say($('msg'), 'Ohne Zugriff auf die Bild-Hosts lassen sich die Fotos nicht übernehmen.', 'error');
      return;
    }
    state.missing = [];
  }
  const send = $('send');
  send.disabled = true;
  $('open').hidden = true;
  try {
    const { page } = state;
    let body = { url: page.url, title: page.title.slice(0, 300), images: [] };
    if (!state.site.serverReads) {
      const urls = state.images.filter((u) => state.selected.has(u)).slice(0, MAX_SEND);
      const images = await encodeAll(urls);
      if (!images.length) throw new Error('Die Fotos ließen sich nicht laden.');
      body = { ...body, text: plainText(page.blocks).slice(0, 20_000), images };
    }
    say($('msg'), 'Übergibt an Maßarchiv …');
    const res = await fetch(api('/ext/page'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? `Maßarchiv antwortete mit ${res.status}.`);
    say($('msg'), data.existing ? 'Steht schon auf der Wunschliste.' : 'Auf der Wunschliste. Maßarchiv liest den Artikel aus und stellt das Titelbild frei.');
    $('open').hidden = false;
  } catch (error) {
    say($('msg'), error.message, 'error');
  } finally {
    renderSend();
  }
}

async function download(blob, name) {
  const url = URL.createObjectURL(blob);
  try {
    await chrome.downloads.download({ url, filename: name, conflictAction: 'uniquify', saveAs: false });
    say($('saveMsg'), `Gespeichert in Downloads: ${name}`);
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}

async function saveWebsite() {
  try {
    const blob = await chrome.pageCapture.saveAsMHTML({ tabId: state.tab.id });
    await download(blob, fileName(state.page?.title || state.tab.title, 'mhtml'));
  } catch (error) {
    say($('saveMsg'), `Ging nicht: ${error.message}`, 'error');
  }
}

async function saveText() {
  try {
    const { page } = state;
    const md = toMarkdown({ title: page.title, url: page.url, date: new Date().toLocaleString('de-DE'), blocks: page.blocks });
    await download(new Blob([md], { type: 'text/markdown;charset=utf-8' }), fileName(page.title, 'md'));
  } catch (error) {
    say($('saveMsg'), `Ging nicht: ${error.message}`, 'error');
  }
}

async function init() {
  const stored = await chrome.storage.local.get({ port: 4215 });
  state.port = stored.port;
  $('port').value = state.port;
  $('portLabel').textContent = state.port;
  ping();

  state.tab = await targetTab();
  state.site = siteOf(state.tab?.url);
  $('site').textContent = state.site.label ? state.site.label : '';
  if (state.site.key === 'none') {
    $('title').textContent = 'Diese Seite lässt sich nicht lesen.';
    say($('pick'), 'Öffne eine Produktseite, etwa bei Taobao, KakoBuy, Weidian oder Yupoo.');
    return;
  }
  try {
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: state.tab.id }, func: collectPage });
    state.page = result;
  } catch (error) {
    $('title').textContent = 'Diese Seite lässt sich nicht lesen.';
    say($('msg'), error.message, 'error');
    return;
  }
  $('title').textContent = state.page.title || state.tab.title || state.page.url;
  state.images = pickImages(state.page.candidates, { base: state.page.url });
  state.selected = new Set(state.images.slice(0, DEFAULT_PICK));
  $('mhtml').disabled = false;
  $('md').disabled = false;
  renderGrid();
  await updateMissing();
}

$('send').addEventListener('click', sendToWishlist);
$('mhtml').addEventListener('click', saveWebsite);
$('md').addEventListener('click', saveText);
$('open').addEventListener('click', () => chrome.tabs.create({ url: `http://127.0.0.1:${state.port}/#/wunschliste` }));
$('portForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const port = Number($('port').value);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) return;
  state.port = port;
  $('portLabel').textContent = port;
  await chrome.storage.local.set({ port });
  say($('msg'), '');
  ping();
});

init();

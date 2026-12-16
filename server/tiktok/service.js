// TikTok-Slides: Entwurf, Cover, Funde, Promi-Pool, Personen und fertige Posts.
//
// Ein Post entsteht als Entwurf: Farbe und Neigung sofort, der Promi im
// Hintergrund (Pool zuerst, sonst Wikimedia). Würfeln verbraucht nichts; erst
// „Fertig“ macht Farbe und Promi-Foto zu benutzten. Die Folien schreibt nur der
// Browser (PUT), das Cover nur der Server; so überschreibt keiner den anderen.
// Schreibende Schritte laufen nacheinander. Lange Arbeit (Freistellen,
// Wikimedia) läuft außerhalb der Sperre und trägt ihr Ergebnis danach frisch
// gelesen ein.

import crypto from 'node:crypto';
import { pickColor, normalizeHex, hexToOklab, colorName } from '../../shared/tiktok/color.js';
import { pickPromi, nameKey, findDuplicateHash, poolStats } from '../../shared/tiktok/promi.js';
import { randomCoverAngle, randomCardAngle, DEFAULT_CARD } from '../../shared/tiktok/layout.js';
import { cleanSlides } from '../../shared/tiktok/schema.js';
import { createTiktokFiles, decodeImage, hasAlpha } from './files.js';
import { createWikimedia } from './wikimedia.js';
import { createCards } from './cards.js';
import { httpError } from '../routes/respond.js';

const newId = () => crypto.randomBytes(8).toString('hex');
const HASH = /^[0-9a-f]{16}$/;
const CANDIDATES_TTL_MS = 7 * 24 * 3600 * 1000;
const WIKIMEDIA_PERSONS = 3;
const WIKIMEDIA_TRIES = 3;
const REROLL = ['farbe', 'promi', 'winkel'];

const round1 = (n) => Math.round(n * 10) / 10;
const short = (e) => String(e?.message ?? e).slice(0, 300);
const time = (iso) => {
  const t = Date.parse(iso ?? '');
  return Number.isFinite(t) ? t : 0;
};

const packColor = (c) => ({ hex: c.hex, name: c.name, l: c.l, c: c.c, h: c.h });
function colorOf(hex) {
  const lab = hexToOklab(hex);
  const h = ((Math.atan2(lab.b, lab.a) * 180) / Math.PI + 360) % 360;
  return { hex, name: colorName(h), l: lab.L, c: Math.hypot(lab.a, lab.b), h };
}

const finishedPosts = (posts) => posts
  .filter((p) => p.status === 'fertig')
  .sort((a, b) => time(a.finishedAt) - time(b.finishedAt) || (a.number ?? 0) - (b.number ?? 0));
const usedColors = (posts) => finishedPosts(posts).map((p) => p.cover?.color?.hex).filter(Boolean);
const nextNumber = (posts) => posts.filter((p) => p.status === 'fertig').reduce((m, p) => Math.max(m, p.number ?? 0), 0) + 1;

// Die Kandidatenliste von Wikimedia bleibt auf dem Server; der Browser sieht nur ihre Länge.
function publicPerson(person) {
  const { candidates, ...wikimedia } = person.wikimedia ?? {};
  return { ...person, wikimedia: { ...wikimedia, candidates: Array.isArray(candidates) ? candidates.length : 0 } };
}

export function createTiktokService({
  store, uploadsDir, trashDir, engine, wikimedia = createWikimedia(), resolve, weidian,
  now = () => new Date().toISOString(), random = Math.random, log = (m) => console.warn('TikTok:', m),
}) {
  const files = createTiktokFiles({ uploadsDir, trashDir });
  const cards = createCards({ store, files, ...(resolve ? { resolve } : {}), ...(weidian ? { weidian } : {}) });
  const jobs = new Set();
  let lock = Promise.resolve();

  function locked(fn) {
    const run = lock.then(fn);
    lock = run.catch(() => {});
    return run;
  }
  function background(fn) {
    const job = Promise.resolve().then(fn).catch((error) => log(short(error)));
    jobs.add(job);
    job.finally(() => jobs.delete(job));
    return job;
  }

  const all = (kind) => store.getTiktok(kind);
  const get = (kind, id) => store.getTiktokItem(kind, id);
  const put = (kind, item) => store.saveTiktok(kind, item);
  const draftOf = async () => (await all('posts')).find((p) => p.status === 'entwurf') ?? null;
  async function requireDraft() {
    const draft = await draftOf();
    if (!draft) throw httpError(409, 'Es gibt gerade keinen Entwurf.');
    return draft;
  }

  async function overview() {
    const [posts, persons, promis] = await Promise.all([all('posts'), all('persons'), all('promis')]);
    return {
      draft: posts.find((p) => p.status === 'entwurf') ?? null,
      posts: finishedPosts(posts).reverse(),
      persons: persons.filter((p) => !p.removedAt).sort((a, b) => a.name.localeCompare(b.name, 'de')).map(publicPerson),
      promis,
      stats: poolStats(promis),
      cutout: engine?.status?.() ?? { available: false },
    };
  }

  // ---- Pool-Fotos ----

  function updatePromi(id, changes) {
    return locked(async () => {
      const fresh = await get('promis', id);
      if (!fresh) return null;
      const next = { ...fresh, ...changes };
      await put('promis', next);
      return next;
    });
  }

  async function cutPromi(promi) {
    const target = files.cutoutTarget(promi.id);
    try {
      const r = await engine.run(files.pathOf(promi.original), target.file);
      return updatePromi(promi.id, { state: 'fertig', cutout: target.url, size: { w: r?.width ?? null, h: r?.height ?? null }, error: null });
    } catch (error) {
      return updatePromi(promi.id, { state: 'fehler', error: short(error) });
    }
  }

  async function addPromi({ personId, data, hash } = {}) {
    const person = typeof personId === 'string' ? await get('persons', personId) : null;
    if (!person || person.removedAt) throw httpError(404, 'Diese Person gibt es nicht.');
    const { buffer, type } = decodeImage(data);
    const fingerprint = HASH.test(String(hash ?? '')) ? hash : null;
    const known = (await all('promis')).filter((p) => !(p.removedAt && !p.usedAt));
    const twin = findDuplicateHash(fingerprint, known);
    if (twin) throw httpError(409, twin.usedAt ? 'Dieses Foto war schon auf einem Cover.' : 'Dieses Foto ist schon im Pool.');
    const id = newId();
    const original = files.savePromi(id, buffer, type);
    const alpha = hasAlpha(buffer, type);
    const promi = {
      id, personId: person.id, source: 'eigen', original, cutout: alpha ? original : null, hash: fingerprint,
      state: alpha ? 'fertig' : 'freistellen', error: null, addedAt: now(), usedAt: null, usedInPost: null, rejectedAt: null, removedAt: null, credit: null,
    };
    await locked(() => put('promis', promi));
    if (!alpha) background(() => cutPromi(promi));
    return promi;
  }

  async function retryPromi(id) {
    const promi = await get('promis', id);
    if (!promi || promi.removedAt) throw httpError(404, 'Dieses Foto gibt es nicht.');
    if (promi.state !== 'fehler') return promi;
    const next = await updatePromi(id, { state: 'freistellen', error: null });
    background(() => cutPromi(next));
    return next;
  }

  async function removePromi(id) {
    const promi = await get('promis', id);
    if (!promi) throw httpError(404, 'Dieses Foto gibt es nicht.');
    if (promi.removedAt) return { ok: true };
    // Benutzte Fotos bleiben auf der Platte, ihr Post braucht sie zum erneuten Laden.
    if (!promi.usedAt) {
      files.trashFile(promi.original);
      if (promi.cutout && promi.cutout !== promi.original) files.trashFile(promi.cutout);
    }
    await updatePromi(id, { removedAt: now() });
    const draft = await draftOf();
    if (draft?.cover?.promi?.promiId === id) await reroll('promi');
    return { ok: true };
  }

  // ---- Personen ----

  function cleanName(name) {
    const clean = String(name ?? '').replace(/\s+/g, ' ').trim();
    if (!clean || clean.length > 80) throw httpError(400, 'Bitte einen Namen mit höchstens 80 Zeichen.');
    return clean;
  }

  async function lookup(name) {
    try {
      return { ...(await wikimedia.lookupPerson(name)), checkedAt: now() };
    } catch (error) {
      return { state: 'fehler', error: short(error), checkedAt: now() };
    }
  }

  const twinOf = (persons, wm) => (wm.qid ? persons.find((p) => p.wikimedia?.qid === wm.qid) : null);

  async function addPerson(name) {
    const clean = cleanName(name);
    const key = nameKey(clean);
    const active = (await all('persons')).filter((p) => !p.removedAt);
    const same = active.find((p) => p.key === key);
    if (same) throw httpError(409, `Ist schon da: ${same.name}.`);
    const wm = await lookup(clean);
    const twin = twinOf(active, wm);
    if (twin) throw httpError(409, `Ist schon da als ${twin.name}.`);
    const person = { id: newId(), name: clean, key, createdAt: now(), removedAt: null, wikimedia: wm };
    return locked(async () => publicPerson(await put('persons', person)));
  }

  async function updatePerson(id, { name, category, recheck } = {}) {
    const person = await get('persons', id);
    if (!person || person.removedAt) throw httpError(404, 'Diese Person gibt es nicht.');
    const others = (await all('persons')).filter((p) => !p.removedAt && p.id !== id);
    const changes = {};
    if (name !== undefined) {
      changes.name = cleanName(name);
      changes.key = nameKey(changes.name);
      const same = others.find((p) => p.key === changes.key);
      if (same) throw httpError(409, `Ist schon da: ${same.name}.`);
    }
    let wm = null;
    if (recheck) {
      wm = await lookup(changes.name ?? person.name);
      const twin = twinOf(others, wm);
      if (twin) throw httpError(409, `Ist schon da als ${twin.name}.`);
    }
    if (category !== undefined) {
      const cat = String(category ?? '').trim().replace(/^category:/i, '').slice(0, 200);
      wm = { ...(wm ?? person.wikimedia), state: cat ? 'gefunden' : 'ohne-kategorie', category: cat || null, manual: true };
    }
    return locked(async () => {
      const fresh = await get('persons', id);
      if (!fresh) throw httpError(404, 'Diese Person gibt es nicht.');
      const next = { ...fresh, ...changes, ...(wm ? { wikimedia: { ...wm, candidates: null, candidatesAt: null } } : {}) };
      return publicPerson(await put('persons', next));
    });
  }

  async function removePerson(id) {
    return locked(async () => {
      const person = await get('persons', id);
      if (!person) throw httpError(404, 'Diese Person gibt es nicht.');
      if (!person.removedAt) await put('persons', { ...person, removedAt: now() });
      return { ok: true };
    });
  }

  // ---- Promi fürs Cover ----

  async function fromWikimedia(person, known) {
    const status = engine?.status?.();
    if (!status?.available) throw new Error(status?.reason ?? 'Freistellen ist nicht eingerichtet.');
    const fresh = (await get('persons', person.id)) ?? person;
    let candidates = fresh.wikimedia?.candidates;
    // Eine leere Liste gilt nicht als gemerkt: Commons kann inzwischen Fotos haben.
    if (!Array.isArray(candidates) || !candidates.length || Date.now() - time(fresh.wikimedia?.candidatesAt) > CANDIDATES_TTL_MS) {
      candidates = await wikimedia.listCandidates(fresh.wikimedia.category);
      await locked(async () => {
        const p = await get('persons', person.id);
        if (p) await put('persons', { ...p, wikimedia: { ...p.wikimedia, candidates, candidatesAt: now() } });
      });
    }
    for (const cand of wikimedia.pickOrder(candidates, known).slice(0, WIKIMEDIA_TRIES)) {
      known.add(cand.pageid);
      const img = await wikimedia.download(cand);
      const id = newId();
      const promi = {
        id, personId: person.id, source: 'wikimedia', original: files.savePromi(id, img.buffer, img.type), cutout: null, hash: null,
        state: 'freistellen', error: null, addedAt: now(), usedAt: null, usedInPost: null, rejectedAt: null, removedAt: null,
        wikimedia: { pageid: cand.pageid, title: cand.title },
        credit: { artist: cand.artist, license: cand.license, licenseUrl: cand.licenseUrl, pageUrl: cand.pageUrl },
      };
      await locked(() => put('promis', promi));
      const done = await cutPromi(promi);
      if (done?.state === 'fertig' && done.size?.w && done.size?.h && done.size.h < done.size.w) {
        await updatePromi(id, { rejectedAt: now(), error: 'Freisteller breiter als hoch, automatisch verworfen.' });
        continue;
      }
      if (done?.state === 'fertig') return done;
    }
    return null;
  }

  function applyCover(postId, job, promi) {
    return locked(async () => {
      const fresh = await get('posts', postId);
      if (!fresh || fresh.status !== 'entwurf' || fresh.cover?.promi?.job !== job) return null;
      const prev = fresh.cover.promi;
      const next = {
        ...fresh,
        cover: {
          ...fresh.cover,
          promi: {
            job,
            shown: promi.promiId ? [...(prev.shown ?? []), promi.promiId] : prev.shown ?? [],
            shownPersons: promi.personId ? [...(prev.shownPersons ?? []), promi.personId] : prev.shownPersons ?? [],
            promiId: null, personId: null, source: null, error: null,
            ...promi,
          },
        },
      };
      await put('posts', next);
      return next;
    });
  }

  async function runPromiJob(postId, job) {
    const post = await get('posts', postId);
    if (!post || post.cover?.promi?.job !== job) return null;
    const [persons, promis, posts] = await Promise.all([all('persons'), all('promis'), all('posts')]);
    const r = pickPromi({ persons, promis, posts, excludePromis: post.cover.promi.shown ?? [], excludePersons: post.cover.promi.shownPersons ?? [], random });
    if (r.kind === 'pool') return applyCover(postId, job, { state: 'fertig', promiId: r.promi.id, personId: r.person.id, source: r.promi.source ?? 'eigen' });
    if (r.kind === 'fehler') return applyCover(postId, job, { state: 'fehler', error: r.message });
    const known = new Set(promis.map((p) => p.wikimedia?.pageid).filter(Boolean));
    const searchable = r.persons.filter((p) => p.wikimedia?.category).slice(0, WIKIMEDIA_PERSONS);
    let lastError = null;
    for (const person of searchable) {
      try {
        const promi = await fromWikimedia(person, known);
        if (promi) return applyCover(postId, job, { state: 'fertig', promiId: promi.id, personId: person.id, source: 'wikimedia' });
      } catch (error) {
        lastError = error;
      }
    }
    const why = searchable.length
      ? `und Wikimedia hatte nichts Brauchbares${lastError ? ` (${short(lastError)})` : ''}`
      : 'und für keine passende Person kennt Wikimedia eine Commons-Kategorie';
    return applyCover(postId, job, { state: 'fehler', error: `Im Pool ist kein freies Foto für die passenden Personen, ${why}. Lege neue Fotos in den Pool.` });
  }

  const startPromiJob = (postId, job) => background(() => runPromiJob(postId, job));

  // ---- Entwurf ----

  function createDraft() {
    return locked(async () => {
      const existing = await draftOf();
      if (existing) return existing;
      const color = pickColor({ used: usedColors(await all('posts')), random });
      const job = newId();
      const draft = {
        id: newId(), number: null, status: 'entwurf', createdAt: now(), finishedAt: null,
        cover: { color: packColor(color), angle: round1(randomCoverAngle(random)), shownColors: [color.hex], promi: { state: 'suche', job, shown: [], shownPersons: [] } },
        slides: [],
      };
      await put('posts', draft);
      startPromiJob(draft.id, job);
      return draft;
    });
  }

  async function reroll(what) {
    if (!REROLL.includes(what)) throw httpError(400, 'Neu würfeln geht für farbe, promi oder winkel.');
    return locked(async () => {
      const draft = await requireDraft();
      const cover = { ...draft.cover };
      let job = null;
      if (what === 'farbe') {
        const color = pickColor({ used: usedColors(await all('posts')), shown: cover.shownColors ?? [], random });
        cover.color = packColor(color);
        cover.shownColors = [...(cover.shownColors ?? []), color.hex].slice(-60);
      } else if (what === 'winkel') {
        cover.angle = round1(randomCoverAngle(random));
      } else {
        const cur = cover.promi ?? {};
        if (cur.state === 'suche') return draft;
        if (cur.promiId && cur.source === 'wikimedia') {
          const p = await get('promis', cur.promiId);
          if (p && !p.usedAt) await put('promis', { ...p, rejectedAt: now() });
        }
        job = newId();
        cover.promi = { state: 'suche', job, shown: cur.shown ?? [], shownPersons: cur.shownPersons ?? [] };
      }
      const next = { ...draft, cover };
      await put('posts', next);
      if (job) startPromiJob(next.id, job);
      return next;
    });
  }

  function saveSlides(slides) {
    return locked(async () => {
      const draft = await requireDraft();
      const r = cleanSlides(slides, draft.id);
      if (!r.ok) throw httpError(400, r.errors.slice(0, 4).join(' '));
      const next = { ...draft, slides: r.slides, updatedAt: now() };
      await put('posts', next);
      return next;
    });
  }

  async function saveImage(data) {
    const draft = await requireDraft();
    const { buffer, type } = decodeImage(data);
    return { url: files.savePostImage(draft.id, buffer, type) };
  }

  async function linkCard(text) {
    const draft = await requireDraft();
    if (typeof text !== 'string' || !text.trim() || text.length > 4000) throw httpError(400, 'Bitte einen Link einfügen.');
    const r = await cards.fromLink({ postId: draft.id, text });
    return { ...r, card: { ...r.card, x: DEFAULT_CARD.x, y: DEFAULT_CARD.y, angle: round1(randomCardAngle(random)) } };
  }

  function finish() {
    return locked(async () => {
      const draft = await draftOf();
      if (!draft) throw httpError(409, 'Es gibt keinen Entwurf zum Fertigstellen.');
      const p = draft.cover?.promi ?? {};
      if (p.state !== 'fertig' || !p.promiId) throw httpError(409, 'Das Cover hat noch keinen Promi.');
      if (!draft.slides.length) throw httpError(409, 'Mindestens ein Fund gehört in den Post.');
      const noImage = draft.slides.findIndex((s) => !s.image);
      if (noImage >= 0) throw httpError(409, `Fund ${noImage + 1} hat noch kein Bild.`);
      const noPhoto = draft.slides.findIndex((s) => s.link && !s.card?.photo);
      if (noPhoto >= 0) throw httpError(409, `Fund ${noPhoto + 1}: Die Karte braucht noch ein Produktfoto.`);
      const promi = await get('promis', p.promiId);
      if (!promi || promi.removedAt || promi.usedAt || promi.rejectedAt || promi.state !== 'fertig') {
        throw httpError(409, 'Das Promi-Foto ist nicht mehr verfügbar. Bitte „Anderer Promi“.');
      }
      const at = now();
      const done = {
        ...draft, status: 'fertig', number: nextNumber(await all('posts')), finishedAt: at,
        cover: { color: draft.cover.color, angle: draft.cover.angle, promi: { state: 'fertig', promiId: p.promiId, personId: p.personId, source: p.source ?? 'eigen' } },
      };
      await store.saveTiktokMany([{ kind: 'promis', item: { ...promi, usedAt: at, usedInPost: draft.id } }, { kind: 'posts', item: done }]);
      return done;
    });
  }

  function discardDraft() {
    return locked(async () => {
      const draft = await requireDraft();
      await store.deleteTiktok('posts', draft.id);
      files.trashPost(draft.id);
      return { ok: true };
    });
  }

  // ---- Fertige Posts ----

  function deletePost(id) {
    return locked(async () => {
      const post = await get('posts', id);
      if (!post || post.status !== 'fertig') throw httpError(404, 'Diesen Post gibt es nicht.');
      if (post.deletedAt) return post;
      files.trashPost(id);
      const next = { ...post, slides: [], deletedAt: now() };
      await put('posts', next);
      return next;
    });
  }

  // Ein Post von vor Maßarchiv: Farbe und Person zählen ab jetzt mit.
  async function importPost({ hex, personId, date } = {}) {
    const color = normalizeHex(hex);
    if (!color) throw httpError(400, 'Bitte die Farbe als Hex-Wert angeben, etwa #1a0aa0.');
    const person = typeof personId === 'string' ? await get('persons', personId) : null;
    if (!person) throw httpError(404, 'Diese Person gibt es nicht.');
    let at = now();
    if (date !== undefined && date !== null && date !== '') {
      const t = Date.parse(date);
      if (!Number.isFinite(t) || t > Date.now() + 60_000) throw httpError(400, 'Ungültiges Datum.');
      at = new Date(t).toISOString();
    }
    return locked(async () => {
      const post = {
        id: newId(), number: nextNumber(await all('posts')), status: 'fertig', imported: true, createdAt: now(), finishedAt: at,
        cover: { color: colorOf(color), angle: null, promi: { state: 'fertig', promiId: null, personId: person.id, source: null } },
        slides: [],
      };
      await put('posts', post);
      return post;
    });
  }

  // Nach einem Neustart: Freistellen und Promi-Suche dort fortsetzen, wo sie standen.
  async function resume() {
    for (const p of await all('promis')) if (p.state === 'freistellen' && !p.removedAt) background(() => cutPromi(p));
    const draft = await draftOf();
    if (draft?.cover?.promi?.state !== 'suche') return;
    const job = newId();
    await locked(async () => {
      const fresh = await get('posts', draft.id);
      if (fresh) await put('posts', { ...fresh, cover: { ...fresh.cover, promi: { ...fresh.cover.promi, job } } });
    });
    startPromiJob(draft.id, job);
  }

  async function idle() {
    while (jobs.size) await Promise.allSettled([...jobs]);
  }

  return {
    overview, createDraft, reroll, saveSlides, saveImage, linkCard, finish, discardDraft, deletePost, importPost,
    addPerson, updatePerson, removePerson, addPromi, retryPromi, removePromi, resume, idle,
  };
}

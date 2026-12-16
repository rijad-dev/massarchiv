// TikTok: Slideshows für Funde. Oben der aktuelle Post als Leiste (Cover,
// Funde, „+“), darunter die Promis und die bisherigen Posts. „Fertig“ rendert
// alle Folien in 1080 × 1920, verbraucht Farbe und Promi-Foto und lädt ein ZIP.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { PageHead } from '../../ui/parts.jsx';
import Lightbox from '../../ui/Lightbox.jsx';
import { useToast } from '../../app/toast.jsx';
import { api } from '../../lib/api.js';
import { dhashOf } from '../../lib/dhash.js';
import { MAX_FINDS } from '../../../shared/tiktok/schema.js';
import { useTiktok, useDraftSlides } from './useTiktok.js';
import { pasteTarget, withLinkResult } from './logic.js';
import { readForUpload, isImageFile, isHeic, HEIC_HINT, newSlide, renderFiles, packZip, download } from './files.js';
import { renderUrl } from './render.js';
import CoverTile from './CoverTile.jsx';
import FindTile from './FindTile.jsx';
import AddTile from './AddTile.jsx';
import Promis from './Promis.jsx';
import PostList from './PostList.jsx';

const openExternal = (url) => api.post('/api/open-external', { url }).catch(() => window.open(url, '_blank', 'noopener'));

function problemOf(draft, slides) {
  if (draft.cover?.promi?.state !== 'fertig') return 'Das Cover braucht noch einen Promi.';
  if (!slides.length) return 'Noch kein Fund im Post.';
  const noImage = slides.findIndex((s) => !s.image);
  if (noImage >= 0) return `Fund ${noImage + 1} braucht noch ein Foto.`;
  const noPhoto = slides.findIndex((s) => s.link && !s.card?.photo);
  if (noPhoto >= 0) return `Fund ${noPhoto + 1}: Die Karte braucht noch ein Produktfoto.`;
  return null;
}

function DraftEditor({ draft, promis, persons, onReload, onOpen, onShowPromis }) {
  const toast = useToast();
  const onError = useCallback((e) => toast.show(e.message, { key: 'tiktok-speichern' }), [toast]);
  const { slides, update, flush } = useDraftSlides(draft.slides, onError);
  const [target, setTarget] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const promi = promis.get(draft.cover.promi?.promiId) ?? null;
  const person = persons.get(draft.cover.promi?.personId) ?? null;
  const problem = problemOf(draft, slides);

  const place = useCallback(async (file, where) => {
    try {
      const data = await readForUpload(file);
      const { url } = await api.post('/api/tiktok/images', { data });
      update((list) => {
        if (where.zone === 'neu' || !where.slideId) return list.length >= MAX_FINDS ? list : [...list, newSlide({ image: url })];
        return list.map((s) => {
          if (s.id !== where.slideId) return s;
          if (where.zone === 'card' && s.card) return { ...s, card: { ...s.card, photo: url } };
          return { ...s, image: url, focus: { x: 0.5, y: 0.5 } };
        });
      });
      setTarget(null);
    } catch (e) {
      toast.show(e.message, { key: 'tiktok-bild' });
    }
  }, [update, toast]);

  // Strg+V mit einem Bild: ans gewählte Ziel, sonst in den nächsten offenen Platz.
  useEffect(() => {
    const onPaste = (e) => {
      const file = [...(e.clipboardData?.files ?? [])].find(isImageFile);
      if (!file) return;
      e.preventDefault();
      place(file, pasteTarget({ active: target, slides }));
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [place, target, slides]);

  useEffect(() => {
    if (!confirmDiscard) return undefined;
    const t = setTimeout(() => setConfirmDiscard(false), 4000);
    return () => clearTimeout(t);
  }, [confirmDiscard]);

  const reroll = async (what) => {
    try {
      await api.post('/api/tiktok/draft/reroll', { what });
      await onReload();
    } catch (e) {
      toast.show(e.message, { key: 'tiktok-wuerfeln' });
    }
  };

  const link = async (id, text) => {
    try {
      const r = await api.post('/api/tiktok/link', { text });
      update((list) => list.map((s) => (s.id === id ? withLinkResult(s, r) : s)));
      if (!r.card.photo) setTarget({ slideId: id, zone: 'card' });
      if (r.notice) toast.show(r.notice, { key: 'tiktok-link' });
    } catch (e) {
      toast.show(e.message, { key: 'tiktok-link' });
    }
  };

  const change = (next) => update((list) => list.map((s) => (s.id === next.id ? next : s)));
  const remove = (id) => {
    const before = slides;
    update((list) => list.filter((s) => s.id !== id));
    toast.show('Fund entfernt', { key: `tiktok-weg-${id}`, action: { label: 'Rückgängig', onClick: () => update(before) } });
  };
  const move = (id, dir) => update((list) => {
    const i = list.findIndex((s) => s.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return list;
    const next = [...list];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  });

  const discard = async () => {
    if (!confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    try {
      await api.del('/api/tiktok/draft');
      toast.show('Entwurf verworfen. Farbe und Promi bleiben frei.', { key: 'tiktok-verwerfen' });
      await onReload();
    } catch (e) {
      toast.show(e.message, { key: 'tiktok-verwerfen' });
    }
  };

  const finish = async () => {
    if (problem || exporting) return;
    setExporting(true);
    try {
      await flush();
      const files = await renderFiles({ cover: draft.cover, promi, slides });
      const done = await api.post('/api/tiktok/draft/finish');
      download(packZip({ number: done.number, date: new Date(done.finishedAt), files, slides, promi }));
      toast.show(`Post ${done.number} ist fertig und liegt in deinen Downloads.`, { key: 'tiktok-fertig' });
      await onReload();
    } catch (e) {
      toast.show(e.message, { key: 'tiktok-fertig' });
      setExporting(false);
    }
  };

  return (
    <section aria-label="Aktueller Post">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <p className="text-[14px] text-ink-2">
          Entwurf mit <span className="t-mono">{slides.length + 1}</span> {slides.length === 0 ? 'Folie' : 'Folien'}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {problem && <span className="text-[13px] text-ink-3" role="status">{problem}</span>}
          <button type="button" className={`btn btn-ghost ${confirmDiscard ? 'text-tight' : ''}`} onClick={discard}>
            {confirmDiscard ? 'Wirklich verwerfen?' : 'Verwerfen'}
          </button>
          <button type="button" className="btn btn-accent" onClick={finish} disabled={Boolean(problem) || exporting}>
            {exporting ? 'Rendert …' : 'Fertig und herunterladen'}
          </button>
        </div>
      </div>
      <div className="-mx-4 overflow-x-auto px-4 pb-4">
        <div className="flex w-max items-start gap-6">
          <CoverTile cover={draft.cover} promi={promi} person={person} onReroll={reroll} onOpen={onOpen} onShowPromis={onShowPromis} />
          {slides.map((s, i) => (
            <FindTile
              key={s.id}
              slide={s}
              index={i}
              count={slides.length}
              target={target}
              onTarget={setTarget}
              onChange={change}
              onRemove={remove}
              onMove={move}
              onLink={link}
              onFile={place}
              onOpen={onOpen}
              onOpenUrl={openExternal}
            />
          ))}
          {slides.length < MAX_FINDS && <AddTile onAdd={() => update((list) => [...list, newSlide()])} onDropFile={(file) => place(file, { slideId: null, zone: 'neu' })} />}
        </div>
      </div>
      <p className="max-w-[80ch] text-[12px] leading-relaxed text-ink-3">
        Strg+V legt ein Bild in den nächsten offenen Platz. Ziehen verschiebt die Karte oder den Bildausschnitt; gestrichelt sind die Stellen, die TikTok mit Knöpfen und Beschreibung verdeckt.
      </p>
    </section>
  );
}

function EmptyDraft({ personCount, onCreate }) {
  const ready = personCount >= 2;
  return (
    <section className="grid gap-6 border-t border-line pt-6 md:grid-cols-[1fr_auto] md:items-end" aria-label="Neuer Post">
      <div>
        <p className="t-h2 max-w-[26ch]">Jeder Post beginnt mit einem neuen Cover.</p>
        <ol className="mt-4 grid max-w-[64ch] gap-1.5 text-[15px] text-ink-2">
          <li><span className="t-mono mr-2 text-ink-3">1</span>Maßarchiv wählt eine Farbe, die es noch nie gab, und einen Promi.</li>
          <li><span className="t-mono mr-2 text-ink-3">2</span>Pro Fund ein Foto und der Shop-Link; die Karte füllt sich, wo der Shop es zulässt.</li>
          <li><span className="t-mono mr-2 text-ink-3">3</span>„Fertig“ lädt alle Folien als ZIP, mit der Linkliste für die Beschreibung.</li>
        </ol>
      </div>
      <div className="grid justify-items-start gap-2 md:justify-items-end">
        <button type="button" className="btn btn-accent" onClick={onCreate} disabled={!ready}>Neuer Post</button>
        {!ready && <span className="text-[13px] text-ink-3">Erst zwei Promis anlegen, weiter unten.</span>}
      </div>
    </section>
  );
}

export default function TikTokView() {
  const toast = useToast();
  const { data, error, load } = useTiktok();
  const [viewer, setViewer] = useState(null);
  const [busyPost, setBusyPost] = useState(null);
  const promisRef = useRef(null);
  const promis = useMemo(() => new Map((data?.promis ?? []).map((p) => [p.id, p])), [data]);
  const persons = useMemo(() => new Map((data?.persons ?? []).map((p) => [p.id, p])), [data]);

  const run = async (fn, key) => {
    try {
      return await fn();
    } catch (e) {
      toast.show(e.message, { key });
      return null;
    }
  };

  const openSlide = async (spec, el) => {
    const src = await run(() => renderUrl(spec), 'tiktok-ansicht');
    if (src) setViewer({ images: [{ src }], start: 0, origin: el ? { el } : null, revoke: true });
  };
  // Promi-Fotos groß: blättern durch die Fotos einer Person, oben ihr Zustand.
  const openPhotos = (list, start, el, who, statusOf) => {
    const actions = (index) => {
      const p = list[index];
      if (!p) return null;
      const s = statusOf(p);
      const credit = p.source === 'wikimedia' && p.credit ? `Foto: ${p.credit.artist || 'unbekannt'}, ${p.credit.license}` : null;
      return (
        <span className="flex items-center gap-2 rounded-full bg-surface px-3 py-1.5 text-[13px] text-ink">
          {s.kind === 'benutzt' && <Check size={14} strokeWidth={2} aria-hidden />}
          <span>{s.label}</span>
          {credit && <span className="hidden text-ink-3 sm:inline">· {credit}</span>}
        </span>
      );
    };
    setViewer({
      images: list.map((p, i) => ({ src: p.cutout ?? p.original, alt: `${who}, Foto ${i + 1}` })),
      start,
      origin: el ? { el } : null,
      revoke: false,
      actions,
    });
  };
  const closeViewer = () => {
    if (viewer?.revoke) viewer.images.forEach((i) => URL.revokeObjectURL(i.src));
    setViewer(null);
  };

  const create = () => run(async () => { await api.post('/api/tiktok/draft'); await load(); }, 'tiktok-neu');
  const addPerson = async (name) => Boolean(await run(async () => { await api.post('/api/tiktok/persons', { name }); await load(); return true; }, 'tiktok-person'));
  const updatePerson = (id, patch) => run(async () => { await api.patch(`/api/tiktok/persons/${id}`, patch); await load(); }, 'tiktok-person');
  const removePerson = (id) => run(async () => {
    await api.del(`/api/tiktok/persons/${id}`);
    await load();
    toast.show('Person entfernt. Ihre benutzten Fotos zählen weiter.', { key: 'tiktok-person' });
  }, 'tiktok-person');
  const retry = (id) => run(async () => { await api.post(`/api/tiktok/promis/${id}/retry`); await load(); }, 'tiktok-fotos');
  const removePhoto = (id) => run(async () => { await api.del(`/api/tiktok/promis/${id}`); await load(); }, 'tiktok-fotos');

  const addPhotos = async (personId, files) => {
    let added = 0;
    const problems = [];
    for (const file of files) {
      try {
        if (isHeic(file)) throw new Error(HEIC_HINT);
        const [data, hash] = await Promise.all([readForUpload(file), dhashOf(file).catch(() => null)]);
        await api.post('/api/tiktok/promis', { personId, data, hash });
        added += 1;
      } catch (e) {
        problems.push(e.message);
      }
    }
    await load();
    const n = (k) => `${k} ${k === 1 ? 'Foto' : 'Fotos'}`;
    if (!problems.length) toast.show(`${n(added)} aufgenommen.`, { key: 'tiktok-fotos' });
    else toast.show(added ? `${n(added)} aufgenommen, ${problems.length} nicht: ${problems[0]}` : problems[0], { key: 'tiktok-fotos' });
  };

  const downloadPost = async (post) => {
    setBusyPost(post.id);
    await run(async () => {
      const promi = promis.get(post.cover?.promi?.promiId) ?? null;
      const files = await renderFiles({ cover: post.cover, promi, slides: post.slides });
      download(packZip({ number: post.number, date: new Date(post.finishedAt), files, slides: post.slides, promi }));
    }, 'tiktok-laden');
    setBusyPost(null);
  };
  const deletePost = (post) => run(async () => {
    await api.del(`/api/tiktok/posts/${post.id}`);
    await load();
    toast.show(`Post ${post.number} gelöscht. Farbe und Promi-Foto bleiben verbraucht.`, { key: 'tiktok-loeschen' });
  }, 'tiktok-loeschen');
  const importPost = async (body) => Boolean(await run(async () => {
    await api.post('/api/tiktok/posts/import', body);
    await load();
    toast.show('Nachgetragen. Farbe und Person zählen jetzt mit.', { key: 'tiktok-nachtragen' });
    return true;
  }, 'tiktok-nachtragen'));

  return (
    <main className="mx-auto max-w-[1680px] px-4 pb-28 pt-[var(--page-top)]">
      <PageHead title="TikTok" text="Slideshows für deine Funde: ein Cover mit Farbe und Promi, dann je Fund ein Foto mit der Produktkarte. Jede Folie in 1080 × 1920." />
      {!data && error && <p className="text-tight">{error.message}</p>}
      {!data && !error && <div className="flex gap-6">{[0, 1, 2].map((i) => <div key={i} className="skeleton aspect-[9/16] w-[216px] rounded-[10px]" />)}</div>}
      {data && (data.draft ? (
        <DraftEditor key={data.draft.id} draft={data.draft} promis={promis} persons={persons} onReload={load} onOpen={openSlide} onShowPromis={() => promisRef.current?.scrollIntoView({ block: 'start' })} />
      ) : (
        <EmptyDraft personCount={data.persons.length} onCreate={create} />
      ))}
      {data && (
        <Promis
          sectionRef={promisRef}
          persons={data.persons}
          promis={data.promis}
          posts={data.posts}
          stats={data.stats}
          cutout={data.cutout}
          coverPromiId={data.draft?.cover?.promi?.promiId ?? null}
          onOpenPhotos={openPhotos}
          onAddPerson={addPerson}
          onUpdatePerson={updatePerson}
          onRemovePerson={removePerson}
          onAddPhotos={addPhotos}
          onRetry={retry}
          onRemovePhoto={removePhoto}
        />
      )}
      {data && <PostList posts={data.posts} persons={data.persons} onDownload={downloadPost} onDelete={deletePost} onImport={importPost} busyId={busyPost} />}
      {viewer && <Lightbox images={viewer.images} startIndex={viewer.start} origin={viewer.origin} onClose={closeViewer} renderActions={viewer.actions} />}
    </main>
  );
}

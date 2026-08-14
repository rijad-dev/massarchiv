import React, { useRef, useState, useEffect } from 'react';
import { ImagePlus, Sparkles, Loader2, X, AlertCircle, Check, Trash2, TriangleAlert, Clock, Lightbulb, Ruler, ArrowLeftRight } from 'lucide-react';
import SizeChartEditor from './SizeChartEditor';
import Lightbox from './Lightbox';
import { CATEGORIES, DEFAULT_OLLAMA_VISION_MODEL } from '../utils/helpers';
import { prepareImage, imageToBase64 } from '../utils/image';
import { callLLM } from '../utils/llm';
import { canonicalAxis, axisClassOf, columnValues, detectMeasureKind, AXIS_CLASS } from '../utils/measurements';

// --- Stufe 1: Bild-Klassifikation + Produkt-Metadaten (ohne Tabelle) ---------
// Bewusst von der Tabellen-Extraktion getrennt: Vision-Modelle liefern deutlich
// bessere Tabellen, wenn sie sich auf GENAU EINE Aufgabe konzentrieren.
function buildMetaPrompts(category, analyseCount, galleryCount) {
  const knownCategories = Object.keys(CATEGORIES).join(', ');
  const total = analyseCount + galleryCount;
  const systemPrompt =
    'Du bist ein präzises Bildanalyse-System für Kleidung. Du erhältst Bilder mit Größentabelle/' +
    'Produktbeschreibung und/oder Produktfotos des Kleidungsstücks. Antworte AUSSCHLIESSLICH mit ' +
    'validem JSON ohne Markdown-Codeblock, exakt in diesem Format: {"tabellenBildIndex": Zahl oder ' +
    'null, "marke": string, "produktname": string, "kategorie": string, "material": string}. Regeln: ' +
    '(1) Nutze für Marke und Kategorie vor allem die Produktfotos (Logos, Art des Kleidungsstücks), ' +
    'für Material und Größentabelle die Beschreibungs-/Tabellenbilder. (2) tabellenBildIndex = ' +
    '0-basierter Index NUR unter den ersten ' + analyseCount + ' Bildern (Größentabelle/Beschreibung), ' +
    'das eine Größentabelle zeigt, sonst null. (3) kategorie ist exakt eine aus dieser Liste: [' +
    knownCategories + ']. (4) Nicht erkennbare Textfelder als leeren String. Nichts erfinden.';

  const userPrompt =
    `Es folgen ${total} Bild${total === 1 ? '' : 'er'} (Index 0 bis ${total - 1}). ` +
    (analyseCount > 0
      ? `Die ersten ${analyseCount} zeigen Größentabelle/Beschreibung, `
      : 'Es gibt keine Größentabellen-/Beschreibungsbilder, ') +
    (galleryCount > 0
      ? `die folgenden ${galleryCount} sind Produktfotos. `
      : 'es folgen keine Produktfotos. ') +
    (category ? `Aktuell gewählte Kategorie (nur als Hinweis): ${category}. ` : '') +
    'Bestimme Marke, Produktname, Kategorie, Material und — falls vorhanden — das Größentabellen-Bild.';

  return { systemPrompt, userPrompt };
}

// --- Stufe 2: Nur die Größentabelle, zeilenbasiert -----------------------------
// Zeilen-Objekte mit benannten Werten statt values[i][j]-Matrix: die Zuordnung
// Größe → Maß → Wert passiert über Schlüssel, nicht über Indizes — das verhindert
// vertauschte Zeilen/Spalten.
function buildTablePrompts(singleImage, category) {
  const typical = (CATEGORIES[category] || []).join(', ');
  const systemPrompt =
    'Du bist ein präzises OCR-System für Größentabellen von Kleidung. ' +
    (singleImage
      ? 'Du erhältst genau ein Bild einer Größentabelle. '
      : 'Eines der Bilder zeigt eine Größentabelle — nutze genau dieses. ') +
    'Lies die Tabelle sorgfältig Zeile für Zeile. Antworte AUSSCHLIESSLICH mit validem JSON ohne ' +
    'Markdown-Codeblock, exakt in diesem Format: {"masse": string[], "zeilen": [{"groesse": string, ' +
    '"werte": {"<Maßname>": "<Zahl>"}}]}. Regeln: (1) "masse" sind die Maß-Spaltenüberschriften der ' +
    'Tabelle (z. B. Brustumfang, Bund, Länge) — exakt so viele, wie die Tabelle wirklich hat. ' +
    '(2) Jede Tabellenzeile wird ein Objekt in "zeilen": "groesse" ist die Größenbezeichnung der Zeile ' +
    '(z. B. S, M, L, 38, 42, One Size), "werte" ordnet jedem Maßnamen den Wert GENAU AUS DIESER ZEILE zu. ' +
    '(3) Alle Maße in Zentimetern — Zoll/Inch umrechnen (1 inch = 2,54 cm). Werte als Zahlen-Strings ' +
    'ohne Einheit (Dezimalpunkt statt Komma). Übernimm die Zahlen EXAKT wie in der Tabelle abgedruckt — ' +
    'niemals eigenmächtig verdoppeln, halbieren oder runden. (4) Prüfe jede Zuordnung doppelt: Wert und ' +
    'Größe müssen in derselben Zeile stehen. (5) Nicht lesbare Werte im "werte"-Objekt weglassen. Nichts ' +
    'erfinden. (6) Ist keine Größentabelle erkennbar, antworte mit {"masse": [], "zeilen": []}. ' +
    '(7) Sind die Maß-Spalten nur mit Buchstaben oder Symbolen beschriftet (A, B, C, …), bestimme anhand ' +
    'einer Legende/Maßskizze im Bild und der Kleidungs-Kategorie, welches Körpermaß jeder Buchstabe ' +
    'bedeutet, und gib als "<Maßname>" den passenden deutschen Maßnamen aus STATT des Buchstabens ' +
    '(z. B. A → Brustumfang). ' +
    (typical ? `Übliche Maße für diese Kategorie (${category}): ${typical}. ` : '') +
    'Bist du dir bei einem Buchstaben nicht sicher, behalte ihn als Maßnamen bei.';

  const userPrompt = 'Extrahiere die vollständige Größentabelle aus dem Bild.';
  return { systemPrompt, userPrompt };
}

// Zeilenbasierte Tabellen-Antwort → Chart-Modell {measurements, sizes, values}
function normalizeTable(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const zeilen = Array.isArray(raw.zeilen) ? raw.zeilen : [];
  const keySet = new Set(
    (Array.isArray(raw.masse) ? raw.masse : []).map(m => String(m ?? '').trim()).filter(Boolean)
  );
  zeilen.forEach(z => {
    if (z && typeof z.werte === 'object' && z.werte !== null) {
      Object.keys(z.werte).forEach(k => {
        const key = String(k).trim();
        if (key) keySet.add(key);
      });
    }
  });

  const measurements = [...keySet];
  const rows = zeilen
    .map(z => ({
      groesse: String(z?.groesse ?? '').trim(),
      werte: (z && typeof z.werte === 'object' && z.werte !== null) ? z.werte : {}
    }))
    .filter(r => r.groesse);

  if (measurements.length === 0 || rows.length === 0) return null;

  const sizes = rows.map(r => r.groesse);
  const values = rows.map(r =>
    measurements.map(m => {
      const v = r.werte[m];
      return v === null || v === undefined ? '' : String(v).replace(',', '.').trim();
    })
  );
  // measureKinds bleibt zunächst offen — die Halb/Ganz-Frage beantwortet der
  // Nutzer gleich im Vorschlagsfenster (×2 umrechnen / Ignorieren).
  return { measurements, sizes, values, measureKinds: measurements.map(() => null) };
}

// Findet Umfangs-Spalten, die vermutlich „flach" (halber Umfang) angegeben sind:
// z. B. Chest 56 statt 112. Rein heuristisch — der Nutzer entscheidet per Button,
// nichts wird automatisch geändert. Bereits entschiedene Spalten (measureKinds)
// werden übersprungen.
// Die eigentliche Erkennung liegt in utils/measurements.js, weil auch die
// Größen-Engine und der Tabellen-Editor sie brauchen.
function flagHalfMeasurements(chart) {
  if (!chart) return [];
  const flags = [];
  chart.measurements.forEach((m, mi) => {
    if (chart.measureKinds?.[mi]) return; // schon festgelegt
    if (axisClassOf(canonicalAxis(m)) !== AXIS_CLASS.UMFANG) return;
    if (detectMeasureKind(m, columnValues(chart, mi)) === 'flach') flags.push(mi);
  });
  return flags;
}

// "12s" unter einer Minute, sonst "1m 05s" — kurz, konsistent mit den
// abgekürzten Einheiten der App (cm, kg, %), kein Doppelpunkt-Format.
function formatDuration(ms) {
  if (ms == null || Number.isNaN(ms)) return '–';
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return `${minutes}m ${seconds}s`;
}

// Ein Element, zwei Einsatzorte (Toolbar während des Laufs, Vorschlags-Panel
// danach) — beide teilen sich denselben Klick-Zustand (showTimer).
function TimerBadge({ busy, elapsedMs, finalMs, expanded, onToggle }) {
  if (!busy && finalMs === null) return null;
  const ms = busy ? elapsedMs : finalMs;
  return (
    <button
      onClick={onToggle}
      className="flex items-center gap-1 text-[11px] sm-text-ink-60 hover:text-black sm-font-label uppercase tracking-wide font-semibold"
      title={busy ? 'Laufzeit anzeigen' : 'Dauer der letzten Auswertung anzeigen'}
      type="button"
    >
      <Clock size={12} className={busy ? 'animate-pulse' : ''} />
      {expanded && <span className="sm-font-mono normal-case tracking-normal">{formatDuration(ms)}</span>}
    </button>
  );
}

function normalizeMeta(raw, imageCount) {
  const knownCategories = Object.keys(CATEGORIES);
  const meta = raw && typeof raw === 'object' ? raw : {};
  const validIndex = (v) => (Number.isInteger(v) && v >= 0 && v < imageCount ? v : null);
  // Platzhalter-Antworten ("nicht erkennbar", "unbekannt", …) nicht ins Formular übernehmen
  const cleanText = (v) => {
    if (typeof v !== 'string') return '';
    const t = v.trim();
    return /^(nicht erkennbar|nicht lesbar|unbekannt|keine angabe|n\/?a|null|none|[-–—]*)$/i.test(t) ? '' : t;
  };
  return {
    marke: cleanText(meta.marke),
    produktname: cleanText(meta.produktname),
    kategorie: knownCategories.includes(meta.kategorie) ? meta.kategorie : null,
    material: cleanText(meta.material),
    tabellenBildIndex: validIndex(meta.tabellenBildIndex)
  };
}

export default function ImageImport({ images, onChange, settings, storageMode, category, onApplyProposal }) {
  const analyseInputRef = useRef(null);
  const galerieInputRef = useRef(null);
  const [busyText, setBusyText] = useState('');
  const [error, setError] = useState('');
  const [proposal, setProposal] = useState(null);
  const [dismissedFlags, setDismissedFlags] = useState([]);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [finalMs, setFinalMs] = useState(null);
  const [showTimer, setShowTimer] = useState(false);
  const [lightboxSrc, setLightboxSrc] = useState(null);
  const startTimeRef = useRef(null);

  const busy = busyText !== '';
  const isLocalMode = storageMode !== 'sqlite';

  // Zwei Gruppen: „Maße & Beschreibung" (nur diese wertet die KI aus) und
  // „Produktbilder" (Galerie, wird nie gescannt). Altbestand ohne group → Galerie.
  const analyseImages = images.filter(i => i.group === 'analyse');
  const galerieImages = images.filter(i => i.group !== 'analyse');

  // Tickt nur während eines laufenden KI-Durchlaufs; React räumt das Interval
  // automatisch auf, sobald `busy` false wird oder die Komponente unmountet.
  useEffect(() => {
    if (!busy) return undefined;
    // Startzeit hier setzen (im Effect, nicht im Klick-Handler) — hält den
    // Handler frei von Date.now() während des Renders (react-hooks/purity).
    startTimeRef.current = Date.now();
    const tick = () => setElapsedMs(Date.now() - startTimeRef.current);
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [busy]);
  const visionModel = settings.provider === 'ollama'
    ? (settings.ollamaVisionModel || DEFAULT_OLLAMA_VISION_MODEL)
    : (settings.apiModel || settings.provider);

  const addFiles = async (fileList, group) => {
    setError('');
    try {
      const files = Array.from(fileList).filter(f => f.type.startsWith('image/'));
      if (files.length === 0) return;
      const added = [];
      for (const file of files) {
        // Speicher-Variante verkleinert, Extraktions-Variante in Originalqualität
        const img = await prepareImage(file, storageMode);
        added.push({ ...img, group });
      }
      onChange([...images, ...added]);
    } catch (e) {
      console.error(e);
      setError('Bild konnte nicht gelesen werden. Bitte JPEG/PNG/WebP verwenden.');
    }
  };

  const removeImage = (id) => {
    onChange(images.filter(img => img.id !== id));
    setProposal(null);
  };

  // Verschiebt ein Bild zwischen „Maße & Beschreibung" (analyse) und Galerie (galerie).
  const setGroup = (id, group) => {
    onChange(images.map(img => (img.id === id ? { ...img, group } : img)));
    setProposal(null);
  };

  // Eine Bildkachel mit Entfernen- und Verschieben-Button (zwischen den Gruppen).
  const renderTile = (img, i, moveTo, moveTitle) => (
    <div key={img.id} className="relative w-20 h-20 border sm-border-graph rounded-sm overflow-hidden group bg-black/5">
      <img
        src={img.dataUrl || img.url}
        alt={`Bild ${i + 1}`}
        onClick={() => setLightboxSrc(img.dataUrl || img.url)}
        className="w-full h-full object-cover cursor-zoom-in"
        title="Zum Vergrößern klicken"
      />
      <div className="absolute top-0.5 right-0.5 flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
        <button
          onClick={() => setGroup(img.id, moveTo)}
          className="bg-black/60 hover:bg-[#C9971F] text-white rounded p-0.5"
          title={moveTitle}
          type="button"
        >
          <ArrowLeftRight size={11} />
        </button>
        <button
          onClick={() => removeImage(img.id)}
          className="bg-black/60 hover:bg-[#A8412F] text-white rounded p-0.5"
          title="Bild entfernen"
          type="button"
        >
          <X size={11} />
        </button>
      </div>
    </div>
  );

  // Aktualisiert die Tabelle im Vorschlag (Nutzer kann jede Zelle korrigieren)
  const updateProposalChart = (chart) => setProposal(p => (p ? { ...p, chart } : p));
  const updateProposalField = (field, value) => setProposal(p => (p ? { ...p, [field]: value } : p));

  // Setzt das Halb/Ganz-Kennzeichen einer Spalte. Entscheidend: Es wird auch bei
  // „Ignorieren" gesetzt — der Nutzer hat damit bestätigt, dass die Zahlen schon
  // Umfänge sind. Ohne diesen Vermerk müsste die Analyse später wieder raten,
  // und genau daraus entstand die Verwechslung von 86 cm Umfang mit 43 cm flach.
  const setProposalMeasureKind = (mi, kind) => {
    setProposal(p => {
      if (!p?.chart) return p;
      const measureKinds = Array.from(
        { length: p.chart.measurements.length },
        (_, i) => (i === mi ? kind : (p.chart.measureKinds?.[i] ?? null))
      );
      return { ...p, chart: { ...p.chart, measureKinds } };
    });
  };

  // Verdoppelt alle Werte einer flach gemessenen Umfangs-Spalte und hält fest,
  // dass die Spalte danach Vollumfänge enthält.
  const doubleColumn = (mi) => {
    setProposal(p => {
      if (!p?.chart) return p;
      const values = p.chart.values.map(row => row.map((v, i) => {
        if (i !== mi) return v;
        const num = parseFloat(String(v).replace(',', '.'));
        return Number.isNaN(num) ? v : String(Math.round(num * 2 * 10) / 10);
      }));
      const measureKinds = Array.from(
        { length: p.chart.measurements.length },
        (_, i) => (i === mi ? 'umfang' : (p.chart.measureKinds?.[i] ?? null))
      );
      return { ...p, chart: { ...p.chart, values, measureKinds } };
    });
  };

  const runExtraction = async () => {
    setError('');
    setProposal(null);
    setDismissedFlags([]);
    setElapsedMs(0);
    setFinalMs(null);
    try {
      setBusyText('Bereite Bilder vor…');
      // Stufe 1 (Metadaten) sieht die Analyse-Bilder UND die ersten drei
      // Produktfotos — die Fotos helfen bei Marke & Kategorie. Die Tabellen-
      // Extraktion (Stufe 2) bleibt ausschließlich bei den Analyse-Bildern.
      const analysePayload = [];
      for (const img of analyseImages) {
        analysePayload.push(await imageToBase64(img));
      }
      const galleryPayload = [];
      for (const img of galerieImages.slice(0, 3)) {
        galleryPayload.push(await imageToBase64(img));
      }
      const metaPayload = [...analysePayload, ...galleryPayload];

      // Stufe 1: Metadaten + welches Analyse-Bild ist die Tabelle (best effort)
      setBusyText('Lese Produktdaten…');
      let meta = normalizeMeta(null, analysePayload.length);
      try {
        const metaPrompts = buildMetaPrompts(category, analysePayload.length, galleryPayload.length);
        const rawMeta = await callLLM({
          settings,
          storageMode,
          systemPrompt: metaPrompts.systemPrompt,
          userPrompt: metaPrompts.userPrompt,
          images: metaPayload,
          endpoint: 'extract'
        });
        meta = normalizeMeta(rawMeta, analysePayload.length);
      } catch (e) {
        console.warn('Metadaten-Extraktion fehlgeschlagen, fahre mit Tabelle fort:', e);
      }

      // Stufe 2: Größentabelle isoliert — nur unter den Analyse-Bildern
      let chart = null;
      if (analysePayload.length > 0) {
        setBusyText('Lese Größentabelle…');
        const tableImages = meta.tabellenBildIndex !== null
          ? [analysePayload[meta.tabellenBildIndex]]
          : analysePayload;
        try {
          const tablePrompts = buildTablePrompts(tableImages.length === 1, category);
          const rawTable = await callLLM({
            settings,
            storageMode,
            systemPrompt: tablePrompts.systemPrompt,
            userPrompt: tablePrompts.userPrompt,
            images: tableImages,
            endpoint: 'extract'
          });
          chart = normalizeTable(rawTable);
        } catch (e) {
          console.warn('Tabellen-Extraktion fehlgeschlagen:', e);
        }
      }

      if (!chart && !meta.marke && !meta.kategorie && !meta.produktname) {
        throw new Error('Keine verwertbaren Daten erkannt. Sind die Bilder scharf genug?');
      }

      setProposal({
        marke: meta.marke,
        produktname: meta.produktname,
        kategorie: meta.kategorie,
        material: meta.material,
        chart,
        hinweise: chart ? '' : 'Keine Größentabelle erkannt — Werte bitte manuell eintragen.'
      });
    } catch (e) {
      console.error(e);
      let message = e.message || 'Unbekannter Fehler';
      if (/does not support images|image input|multimodal|vision/i.test(message)) {
        message = `Das Modell „${visionModel}“ kann keine Bilder verarbeiten. Wähle in den Einstellungen ein Vision-Modell (z. B. ${DEFAULT_OLLAMA_VISION_MODEL}).`;
      } else if (message.includes('JSON')) {
        message = 'Die KI hat kein sauberes Ergebnis geliefert — bitte erneut versuchen.';
      }
      setError(`Extraktion fehlgeschlagen: ${message}`);
    } finally {
      setFinalMs(Date.now() - startTimeRef.current);
      setBusyText('');
    }
  };

  const applyProposal = () => {
    if (!proposal) return;
    onApplyProposal(proposal);
    setProposal(null);
  };

  return (
    <div className="border sm-border-graph rounded-sm sm-bg-card p-3.5 space-y-3">
      {/* Bereich 1: Maße & Beschreibung — nur diese Bilder wertet die KI aus */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="sm-font-label uppercase tracking-wide text-xs sm-text-ink-60 font-semibold flex items-center gap-1.5">
            <Ruler size={13} className="sm-text-tape" /> Maße & Beschreibung
          </div>
          <span className="text-[11px] sm-text-ink-40">
            Nur diese Bilder wertet die KI aus (Größentabelle, Material …).
          </span>
        </div>
        <div
          className="flex flex-wrap gap-2"
          onDragOver={e => e.preventDefault()}
          onDrop={e => { e.preventDefault(); addFiles(e.dataTransfer.files, 'analyse'); }}
        >
          {analyseImages.map((img, i) => renderTile(img, i, 'galerie', 'Zu Produktbildern verschieben'))}
          <button
            onClick={() => analyseInputRef.current?.click()}
            className="w-20 h-20 border border-dashed sm-border-graph rounded-sm flex flex-col items-center justify-center gap-1 text-[10px] sm-text-ink-40 hover:border-[#C9971F] hover:text-[#C9971F] transition-colors"
            type="button"
          >
            <ImagePlus size={18} />
            Hinzufügen
          </button>
          <input
            ref={analyseInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={e => { addFiles(e.target.files, 'analyse'); e.target.value = ''; }}
          />
        </div>

        {/* KI-Auswertung — nur über die Analyse-Bilder */}
        <div className="flex items-center gap-3 flex-wrap">
          <button
            onClick={runExtraction}
            disabled={busy || (analyseImages.length === 0 && galerieImages.length === 0)}
            title={(analyseImages.length === 0 && galerieImages.length === 0) ? 'Lade zuerst ein Bild hoch.' : ''}
            className="sm-btn-primary flex items-center gap-2 text-xs"
            type="button"
          >
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
            {busy ? busyText : 'Mit KI auswerten'}
          </button>
          <TimerBadge busy={busy} elapsedMs={elapsedMs} finalMs={finalMs} expanded={showTimer} onToggle={() => setShowTimer(s => !s)} />
          <span className="text-[11px] sm-text-ink-60">
            Modell: <span className="font-semibold text-black uppercase">{visionModel}</span>
          </span>
        </div>
      </div>

      {/* Bereich 2: Produktbilder — Galerie fürs Archiv, wird nicht gescannt */}
      <div className="space-y-2 pt-3 border-t border-dashed sm-border-graph">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="sm-font-label uppercase tracking-wide text-xs sm-text-ink-60 font-semibold flex items-center gap-1.5">
            <ImagePlus size={13} className="sm-text-tape" /> Produktbilder
          </div>
          <span className="text-[11px] sm-text-ink-40">
            Fürs Archiv — beliebig viele. Nur die ersten drei helfen der KI bei Marke & Kategorie.
          </span>
        </div>
        <div
          className="flex flex-wrap gap-2"
          onDragOver={e => e.preventDefault()}
          onDrop={e => { e.preventDefault(); addFiles(e.dataTransfer.files, 'galerie'); }}
        >
          {galerieImages.map((img, i) => renderTile(img, i, 'analyse', 'Zu Maße & Beschreibung verschieben'))}
          <button
            onClick={() => galerieInputRef.current?.click()}
            className="w-20 h-20 border border-dashed sm-border-graph rounded-sm flex flex-col items-center justify-center gap-1 text-[10px] sm-text-ink-40 hover:border-[#C9971F] hover:text-[#C9971F] transition-colors"
            type="button"
          >
            <ImagePlus size={18} />
            Hinzufügen
          </button>
          <input
            ref={galerieInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={e => { addFiles(e.target.files, 'galerie'); e.target.value = ''; }}
          />
        </div>
      </div>

      {isLocalMode && images.length >= 2 && (
        <div className="text-[11px] sm-warn-box border rounded p-2">
          Browser-Speicher-Modus: Bilder werden komprimiert im localStorage abgelegt (~5 MB Limit).
          Für viele Fotos den lokalen Server starten (SQLite-Modus).
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 text-xs text-[#A8412F] bg-[#A8412F]/10 border border-[#A8412F]/20 p-2.5 rounded">
          <AlertCircle size={15} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Vorschlags-Panel: editierbar, nichts wird ohne Bestätigung übernommen */}
      {proposal && (() => {
        const halfFlags = proposal.chart
          ? flagHalfMeasurements(proposal.chart).filter(mi => !dismissedFlags.includes(proposal.chart.measurements[mi]))
          : [];
        return (
          <div className="border border-[#C9971F]/50 bg-[#C9971F]/5 rounded-sm p-3 space-y-3 animate-scale-up">
            <div className="sm-font-label uppercase tracking-wide text-xs font-semibold sm-text-warn flex items-center gap-1.5">
              <Sparkles size={13} /> KI-Vorschlag — prüfen & bei Bedarf korrigieren
            </div>

            {/* Editierbare Metadaten */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="block">
                <span className="block text-[10px] sm-font-label uppercase tracking-wide sm-text-ink-60 mb-0.5">Marke</span>
                <input value={proposal.marke} onChange={e => updateProposalField('marke', e.target.value)} className="sm-input text-xs py-1.5" />
              </label>
              <label className="block">
                <span className="block text-[10px] sm-font-label uppercase tracking-wide sm-text-ink-60 mb-0.5">Produktname</span>
                <input value={proposal.produktname} onChange={e => updateProposalField('produktname', e.target.value)} className="sm-input text-xs py-1.5" />
              </label>
              <label className="block">
                <span className="block text-[10px] sm-font-label uppercase tracking-wide sm-text-ink-60 mb-0.5">Kategorie</span>
                <select value={proposal.kategorie || ''} onChange={e => updateProposalField('kategorie', e.target.value || null)} className="sm-input text-xs py-1.5">
                  <option value="">— wählen —</option>
                  {Object.keys(CATEGORIES).map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="block text-[10px] sm-font-label uppercase tracking-wide sm-text-ink-60 mb-0.5">Material</span>
                <input value={proposal.material} onChange={e => updateProposalField('material', e.target.value)} className="sm-input text-xs py-1.5" />
              </label>
            </div>

            {/* Halbe-Umfänge-Warnung */}
            {halfFlags.map(mi => (
              <div key={mi} className="flex items-start gap-2 text-[11px] sm-warn-box border rounded p-2">
                <TriangleAlert size={14} className="mt-0.5 shrink-0 sm-text-warn" />
                <div className="flex-1">
                  <span className="font-semibold">»{proposal.chart.measurements[mi]}«</span> sieht flach gemessen aus
                  (halber Umfang). Viele Tabellen geben z. B. 56 statt 112 an.
                  <div className="flex items-center gap-2 mt-1.5">
                    <button onClick={() => doubleColumn(mi)} className="sm-btn-primary text-[11px] py-1 px-2" type="button">
                      ×2 umrechnen
                    </button>
                    <button
                      onClick={() => {
                        // „Ignorieren" heißt: Die Zahlen sind bereits Umfänge.
                        // Das wird festgehalten, damit die Analyse später nicht
                        // erneut raten muss.
                        setProposalMeasureKind(mi, 'umfang');
                        setDismissedFlags(d => [...d, proposal.chart.measurements[mi]]);
                      }}
                      className="sm-btn-ghost text-[11px] py-1 px-2"
                      type="button"
                    >
                      Sind schon Umfänge
                    </button>
                  </div>
                </div>
              </div>
            ))}

            {/* Editierbare Größentabelle */}
            {proposal.chart ? (
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="block text-[10px] sm-font-label uppercase tracking-wide sm-text-ink-60">Größentabelle (jede Zelle editierbar)</span>
                  <TimerBadge busy={busy} elapsedMs={elapsedMs} finalMs={finalMs} expanded={showTimer} onToggle={() => setShowTimer(s => !s)} />
                </div>
                <SizeChartEditor chart={proposal.chart} onChange={updateProposalChart} />
              </div>
            ) : (
              <div className="text-[11px] sm-text-ink-60 italic">Keine Größentabelle erkannt — Werte unten manuell eintragen.</div>
            )}

            {proposal.hinweise && (
              <div className="text-[11px] sm-text-ink-60 italic flex items-start gap-1">
                <Lightbulb size={12} className="sm-text-tape mt-0.5 shrink-0" />
                <span>{proposal.hinweise}</span>
              </div>
            )}

            <div className="flex items-center gap-2 pt-1 flex-wrap">
              <button onClick={applyProposal} className="sm-btn-primary flex items-center gap-1.5 text-xs" type="button">
                <Check size={13} /> Werte übernehmen
              </button>
              <button onClick={() => setProposal(null)} className="sm-btn-ghost flex items-center gap-1.5 text-xs" type="button">
                <Trash2 size={13} /> Verwerfen
              </button>
              <span className="text-[10px] sm-text-ink-40">Gespeichert wird erst nach deiner Bestätigung unten.</span>
            </div>
          </div>
        );
      })()}
      <Lightbox src={lightboxSrc} onClose={() => setLightboxSrc(null)} />
    </div>
  );
}

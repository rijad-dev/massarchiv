import React, { useState } from 'react';
import { Clock, Trash2, Shirt, RefreshCw, ChevronDown, ChevronUp, Search, X, Link as LinkIcon, StickyNote, Lightbulb, Layers } from 'lucide-react';
import { matchesQuery, linkLabel, normalizeUrl, groupHistory } from '../utils/helpers';
import Lightbox from './Lightbox';

function ChartTable({ chart }) {
  if (!chart || !chart.sizes?.some(s => s && s.trim())) return null;
  return (
    <div className="overflow-x-auto border sm-border-graph rounded-sm bg-white/50 mt-2">
      <table className="w-full text-[11px] border-collapse">
        <thead>
          <tr className="bg-black/5">
            <th className="p-1.5 text-left sm-font-label uppercase tracking-wide sm-text-ink-60 border-b border-r sm-border-graph">Größe</th>
            {chart.measurements.map((m, i) => (
              <th key={i} className="p-1.5 text-right sm-font-label uppercase tracking-wide sm-text-ink-60 border-b border-r sm-border-graph">{m}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {chart.sizes.map((s, si) => (
            s && s.trim() ? (
              <tr key={si}>
                <td className="p-1.5 sm-font-mono font-semibold border-b border-r sm-border-graph">{s}</td>
                {chart.measurements.map((_, mi) => (
                  <td key={mi} className="p-1.5 sm-font-mono text-right border-b border-r sm-border-graph">
                    {(chart.values[si] && chart.values[si][mi]) || '—'}
                  </td>
                ))}
              </tr>
            ) : null
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Eine Verlaufs-Karte (ein Analyse-Versuch). Wird sowohl einzeln als auch als
// Teil eines Stapels (mehrere Versuche desselben Artikels) verwendet.
function HistoryEntryCard({ h, expanded, onToggleChart, onTransfer, onRecheck, onDelete, onZoom, onOpenLink }) {
  const hasChart = h.chart && h.chart.sizes?.some(s => s && s.trim());
  const validLinks = (h.links || []).filter(Boolean);
  return (
    <div className="sm-card p-4 sm:p-5 sm-bg-card relative overflow-hidden group">
      <div className="absolute left-0 top-0 bottom-0 w-1 bg-[#C9971F] opacity-70 group-hover:opacity-100 transition-opacity" />

      <div className="flex flex-col sm:flex-row items-start gap-4 pl-1">
        {/* Foto */}
        {(h.thumbnail || h.images?.[0]?.url) && (
          <img
            src={h.thumbnail || h.images[0].url}
            alt=""
            onClick={() => onZoom(h.thumbnail || h.images[0].url)}
            className="w-20 h-20 object-cover rounded-sm border sm-border-graph shrink-0 cursor-zoom-in"
            title="Zum Vergrößern klicken"
          />
        )}

        <div className="flex-1 min-w-0 w-full">
          <div className="flex items-start justify-between flex-wrap gap-2 mb-2">
            <div className="min-w-0">
              <div className="sm-font-label uppercase tracking-wide text-[10px] sm-text-tape font-semibold">
                {h.category}
              </div>
              <div className="font-semibold text-lg sm-text-ink mt-0.5 truncate">
                {h.brand} <span className="sm-text-ink-60 font-normal">— {h.name || 'ohne Namen'}</span>
              </div>
            </div>
            <div className="flex flex-col items-end gap-1 shrink-0">
              <div className="sm-font-mono text-2xl font-bold sm-text-ink tracking-tight bg-black/5 px-2.5 py-0.5 rounded">
                {h.result?.empfohleneGroesse || 'Unbekannt'}
              </div>
              {h.result?.confidence && (
                <span className="text-[10px] sm-font-label uppercase tracking-wide px-1.5 py-0.2 border rounded opacity-80">
                  Konfidenz: {h.result.confidence}
                </span>
              )}
            </div>
          </div>

          <div className="text-[11px] sm-text-ink-40 mb-2 font-medium">
            Geprüft am: {new Date(h.date).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}
          </div>
        </div>
      </div>

      {/* Weitere Bilder */}
      {h.images?.length > 1 && (
        <div className="flex gap-1.5 flex-wrap pl-1 mb-2">
          {h.images.map(img => (
            <img key={img.id} src={img.url} alt="" onClick={() => onZoom(img.url)} className="w-12 h-12 object-cover rounded-sm border sm-border-graph cursor-zoom-in" />
          ))}
        </div>
      )}

      <div className="text-sm sm-text-ink-60 pl-1 leading-relaxed border-t sm-border-graph pt-3">
        <span className="font-semibold text-black block mb-1 text-xs sm-font-label uppercase tracking-wide">Begründung:</span>
        {h.result?.begruendung || 'Keine Begründung vorhanden.'}
      </div>

      {h.result?.tipp && (
        <div className="mt-3 ml-1 text-xs bg-[#C9971F]/5 p-2 border sm-border-graph rounded sm-text-warn italic flex items-start gap-1.5">
          <Lightbulb size={13} className="sm-text-tape mt-0.5 shrink-0" />
          <span>{h.result.tipp}</span>
        </div>
      )}

      {/* Notiz + Links */}
      {h.productNote && (
        <div className="mt-3 ml-1 text-xs sm-text-ink-60 flex items-start gap-1.5">
          <StickyNote size={13} className="sm-text-tape mt-0.5 shrink-0" />
          <span className="italic">{h.productNote}</span>
        </div>
      )}
      {validLinks.length > 0 && (
        <div className="mt-2 ml-1 flex flex-wrap gap-x-3 gap-y-1">
          {validLinks.map((l, i) => (
            <a
              key={i}
              href={normalizeUrl(l)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => { if (onOpenLink) { e.preventDefault(); onOpenLink(normalizeUrl(l)); } }}
              className="text-xs sm-link flex items-center gap-1"
            >
              <LinkIcon size={11} /> {linkLabel(normalizeUrl(l))}
            </a>
          ))}
        </div>
      )}

      {/* Größentabelle (aufklappbar) */}
      {hasChart && (
        <div className="pl-1 mt-3">
          <button
            onClick={onToggleChart}
            className="flex items-center gap-1 text-[11px] sm-text-ink-60 hover:text-black sm-font-label uppercase tracking-wide font-semibold"
            type="button"
          >
            {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            Größentabelle {expanded ? 'ausblenden' : 'anzeigen'}
          </button>
          {expanded && <ChartTable chart={h.chart} />}
        </div>
      )}

      {/* Aktionen */}
      <div className="flex items-center gap-2 pl-1 mt-4 pt-3 border-t border-dashed sm-border-graph flex-wrap">
        <button
          onClick={() => onTransfer(h)}
          className="sm-btn-primary flex items-center gap-1.5 text-xs"
          type="button"
        >
          <Shirt size={13} /> In Garderobe übernehmen
        </button>
        <button
          onClick={() => onRecheck(h)}
          className="flex items-center gap-1.5 text-xs px-3 py-1.5 border sm-border-graph rounded hover:border-[#C9971F] transition-all sm-font-label uppercase tracking-wider font-semibold sm-text-ink-60 hover:text-black"
          type="button"
        >
          <RefreshCw size={13} /> Erneut prüfen
        </button>
        <button
          onClick={() => { if (window.confirm('Diesen Verlaufseintrag wirklich löschen?')) onDelete(h.id); }}
          className="flex items-center gap-1.5 text-xs px-3 py-1.5 border border-[#A8412F]/30 text-[#A8412F] rounded hover:bg-[#A8412F]/10 transition-all sm-font-label uppercase tracking-wider font-semibold ml-auto"
          type="button"
        >
          <Trash2 size={13} /> Löschen
        </button>
      </div>
    </div>
  );
}

const SORT_OPTIONS = [
  { value: 'neueste', label: 'Neueste zuerst' },
  { value: 'kategorie', label: 'Kategorie' },
  { value: 'marke', label: 'Marke A–Z' },
];

export default function HistoryTab({ history, onDelete, onClearAll, onTransfer, onRecheck, onOpenLink }) {
  const [expandedChartId, setExpandedChartId] = useState(null);
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('alle');
  const [sortMode, setSortMode] = useState('neueste');
  const [openStacks, setOpenStacks] = useState(() => new Set());
  const [lightboxSrc, setLightboxSrc] = useState(null);

  if (history.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center text-center py-20 gap-4 border border-dashed sm-border-graph rounded bg-[#FBF9F3]/60 max-w-4xl mx-auto shadow-inner">
        <Clock size={44} className="sm-text-ink-40" />
        <div>
          <div className="sm-font-label uppercase tracking-wide text-sm sm-text-ink font-semibold">Noch keine Analysen</div>
          <p className="text-sm sm-text-ink-60 max-w-xs mt-2 px-4 leading-relaxed">
            Deine geprüften Produkte und empfohlenen Größen erscheinen hier — inklusive Fotos.
          </p>
        </div>
      </div>
    );
  }

  // Kategorien für den Filter aus dem gesamten Verlauf (stabil, unabhängig von der Suche).
  const categories = [...new Set(history.map(h => h.category).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'de'));

  const filtered = history.filter(h =>
    matchesQuery(query, h.brand, h.name, h.category, h.material, h.productNote, h.links, h.result?.empfohleneGroesse)
  );

  // Gleiche Artikel bündeln, dann Kategorie-Filter und Sortierung auf die Stapel.
  let groups = groupHistory(filtered);
  if (categoryFilter !== 'alle') groups = groups.filter(g => g.category === categoryFilter);
  if (sortMode === 'kategorie') {
    groups = [...groups].sort((a, b) => (a.category || '').localeCompare(b.category || '', 'de'));
  } else if (sortMode === 'marke') {
    groups = [...groups].sort((a, b) =>
      (a.brand || '').localeCompare(b.brand || '', 'de') || (a.name || '').localeCompare(b.name || '', 'de')
    );
  }
  // 'neueste' = Reihenfolge aus groupHistory (nach letzter Aktivität) — nichts zu tun.

  const toggleStack = (key) => {
    setOpenStacks(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  const renderEntry = (h) => (
    <HistoryEntryCard
      key={h.id}
      h={h}
      expanded={expandedChartId === h.id}
      onToggleChart={() => setExpandedChartId(id => (id === h.id ? null : h.id))}
      onTransfer={onTransfer}
      onRecheck={onRecheck}
      onDelete={onDelete}
      onZoom={setLightboxSrc}
      onOpenLink={onOpenLink}
    />
  );

  return (
    <div className="space-y-4 max-w-4xl mx-auto">
      <div className="flex items-center justify-between gap-3 flex-wrap mb-2">
        <div className="text-sm sm-text-ink-60 font-medium">
          {history.length} Analyse{history.length === 1 ? '' : 'n'} im Verlauf
        </div>
        <button
          onClick={() => { if (window.confirm('Wirklich den gesamten Verlauf löschen?')) onClearAll(); }}
          className="flex items-center gap-1.5 text-xs px-3 py-1.5 border border-[#A8412F]/30 text-[#A8412F] rounded hover:bg-[#A8412F]/10 transition-all sm-font-label uppercase tracking-wider font-semibold"
          data-tour="history-clear"
          type="button"
        >
          <Trash2 size={13} /> Verlauf leeren
        </button>
      </div>

      {/* Suche + Kategorie-Filter + Sortierung */}
      <div className="flex flex-col sm:flex-row gap-2" data-tour="history-filter">
        <div className="relative flex-1" data-tour="history-search">
          {!query && (
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 sm-text-ink-40 pointer-events-none" />
          )}
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Verlauf durchsuchen (Marke, Modell, Notizen …)"
            className={`sm-input sm-input-search ${query ? 'is-filled' : ''}`}
          />
          {query && (
            <button onClick={() => setQuery('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 sm-icon-btn p-1 hover:bg-black/5 rounded" type="button">
              <X size={14} />
            </button>
          )}
        </div>
        <select
          value={categoryFilter}
          onChange={e => setCategoryFilter(e.target.value)}
          className="sm-input sm:w-48"
          title="Nach Kategorie filtern"
        >
          <option value="alle">Alle Kategorien</option>
          {categories.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        <select
          value={sortMode}
          onChange={e => setSortMode(e.target.value)}
          className="sm-input sm:w-44"
          title="Sortierung"
        >
          {SORT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>

      {groups.length === 0 ? (
        <div className="flex flex-col items-center justify-center text-center py-14 gap-3 border border-dashed sm-border-graph rounded bg-[#FBF9F3]/60">
          <Search size={30} className="sm-text-ink-40" />
          <div className="text-sm sm-text-ink-60">
            Keine Treffer{query ? ` für „${query}"` : ''}{categoryFilter !== 'alle' ? ` in „${categoryFilter}"` : ''}.
          </div>
        </div>
      ) : (
        <div className="space-y-4" data-tour="history-list">
          {groups.map(group => {
            // Einzelner Versuch → normale Karte.
            if (group.entries.length === 1) return renderEntry(group.entries[0]);

            // Mehrere Versuche desselben Artikels → aufklappbarer Stapel („Ordner").
            const open = openStacks.has(group.key);
            const head = group.entries[0];
            const thumb = head.thumbnail || head.images?.[0]?.url || null;
            return (
              <div key={group.key}>
                <div className="relative">
                  {/* versetzte Kanten hinter der Karte → „Stapel"-Optik */}
                  <div className="absolute inset-x-2 -bottom-1.5 h-3 rounded-sm sm-bg-card border sm-border-graph opacity-50" aria-hidden="true" />
                  <div className="absolute inset-x-1 -bottom-0.5 h-3 rounded-sm sm-bg-card border sm-border-graph opacity-80" aria-hidden="true" />
                  <div className="sm-card sm-bg-card relative overflow-hidden">
                    <div className="absolute left-0 top-0 bottom-0 w-1 bg-[#C9971F] opacity-80" />
                    <button
                      onClick={() => toggleStack(group.key)}
                      className="w-full flex items-center gap-4 p-4 sm:p-5 text-left hover:bg-black/[0.02] transition-colors"
                      type="button"
                      aria-expanded={open}
                    >
                      {thumb && (
                        <img
                          src={thumb}
                          alt=""
                          onClick={(e) => { e.stopPropagation(); setLightboxSrc(thumb); }}
                          className="w-16 h-16 object-cover rounded-sm border sm-border-graph shrink-0 cursor-zoom-in"
                          title="Zum Vergrößern klicken"
                        />
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="sm-font-label uppercase tracking-wide text-[10px] sm-text-tape font-semibold">{group.category}</div>
                        <div className="font-semibold text-lg sm-text-ink truncate">
                          {group.brand} <span className="sm-text-ink-60 font-normal">— {group.name || 'ohne Namen'}</span>
                        </div>
                        <div className="text-[11px] sm-text-ink-40 mt-0.5 flex items-center gap-1.5">
                          <Layers size={12} className="sm-text-tape" /> {group.entries.length} Versuche · zuletzt {new Date(head.date).toLocaleDateString('de-DE', { dateStyle: 'medium' })}
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <div className="flex flex-col items-end">
                          <span className="text-[9px] sm-font-label uppercase tracking-wide sm-text-ink-40">zuletzt</span>
                          <span className="sm-font-mono text-xl font-bold sm-text-ink bg-black/5 px-2 py-0.5 rounded">{head.result?.empfohleneGroesse || '—'}</span>
                        </div>
                        <span className="sm-badge sm-badge-neutral font-semibold whitespace-nowrap">×{group.entries.length}</span>
                        {open ? <ChevronUp size={18} className="sm-text-ink-60" /> : <ChevronDown size={18} className="sm-text-ink-60" />}
                      </div>
                    </button>
                  </div>
                </div>
                {open && (
                  <div className="mt-2 ml-3 sm:ml-4 pl-3 sm:pl-4 border-l-2 border-dashed sm-border-graph space-y-3">
                    {group.entries.map(renderEntry)}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      <Lightbox src={lightboxSrc} onClose={() => setLightboxSrc(null)} />
    </div>
  );
}

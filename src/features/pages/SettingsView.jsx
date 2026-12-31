// Einstellungen: KI-Anbieter zum Auslesen (umschaltbar), Abhängigkeiten,
// Browser, Sicherung, Aktualisierung.
// Der API-Key wird nur gesendet, nie wieder angezeigt.

import React, { useEffect, useState } from 'react';
import { useArchive } from '../../app/archive.jsx';
import { useToast } from '../../app/toast.jsx';
import { PageHead } from '../../ui/parts.jsx';
import ModelPicker from '../../ui/ModelPicker.jsx';
import SetupSection from './SetupSection.jsx';
import ExtensionSection from './ExtensionSection.jsx';
import AffiliateSection from './AffiliateSection.jsx';
import UpdateSection from './UpdateSection.jsx';
import { api } from '../../lib/api.js';
import { DEFAULT_MODELS, PROVIDER_NAMES } from '../../../shared/llm-models.js';

const PROVIDERS = [
  ['anthropic', 'Liest Tabellen zuverlässig, Ergebnis in Sekunden. Braucht einen API-Key.'],
  ['openai', 'Gleiches Prinzip mit einem OpenAI-Modell.'],
  ['gemini', 'Gleiches Prinzip mit Google Gemini.'],
  ['ollama', 'Kostenlos und offline. Kleine Modelle lesen Tabellen öfter falsch.'],
];

function Section({ title, text, children }) {
  return (
    <section className="grid gap-6 py-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <div>
        <h2 className="t-h2">{title}</h2>
        {text && <p className="mt-2 max-w-[48ch] text-[15px] text-ink-2">{text}</p>}
      </div>
      <div>{children}</div>
    </section>
  );
}

export default function SettingsView() {
  const { settings, saveSettings, reload } = useArchive();
  const toast = useToast();
  const llm = settings?.llm ?? {};
  const [form, setForm] = useState({ provider: llm.provider ?? '', model: llm.model ?? '', visionModel: llm.visionModel ?? '', ollamaUrl: llm.ollamaUrl ?? '', apiKey: '' });
  const [test, setTest] = useState(null);
  // null = nicht angefasst: dann zeigt das Feld den gespeicherten Pfad.
  const [browserDraft, setBrowserPath] = useState(null);
  const browserPath = browserDraft ?? settings?.browser?.path ?? '';
  const [importMsg, setImportMsg] = useState('');

  // Beim Anbieterwechsel passt das alte Modell nicht mehr: zurück auf den
  // Standard, außer es ist der gespeicherte Anbieter mit seinem Modell.
  const modelsFor = (provider) => (provider === llm.provider
    ? { provider, model: llm.model ?? '', visionModel: llm.visionModel ?? '' }
    : { provider, model: '', visionModel: '' });

  const saveLlm = async (extra = {}) => {
    const patch = { provider: form.provider, model: form.model.trim(), visionModel: form.visionModel.trim(), ollamaUrl: form.ollamaUrl.trim(), ...extra };
    if (form.apiKey.trim()) patch.apiKey = form.apiKey.trim();
    try {
      await saveSettings({ llm: patch });
      setForm((f) => ({ ...f, apiKey: '' }));
      toast.show('KI-Einstellung gespeichert');
    } catch (e) {
      toast.show(e.message, { tone: 'error' });
    }
  };

  const runTest = async () => {
    setTest({ state: 'läuft' });
    try {
      const r = await api.post('/api/llm/test', {}, { timeout: 120_000 });
      setTest({ state: 'ok', text: `Verbindung steht (${r.text}).` });
    } catch (e) {
      setTest({ state: 'fehler', text: e.message });
    }
  };

  const saveBrowser = async (mode) => {
    try {
      await saveSettings({ browser: { mode, path: mode === 'custom' ? browserPath.trim() : '' } });
      setBrowserPath(null);
      toast.show('Browser gespeichert');
    } catch (e) {
      toast.show(e.message, { tone: 'error' });
    }
  };

  // Profile des eigenen Browsers (nur Chromium-Familie), neu nach jedem Wechsel.
  const [profiles, setProfiles] = useState({ list: [], lastUsed: null });
  const customPath = settings?.browser?.mode === 'custom' ? settings.browser.path : '';
  useEffect(() => {
    if (!customPath) return undefined;
    let alive = true;
    const done = (r) => { if (alive) setProfiles({ list: r?.profiles ?? [], lastUsed: r?.lastUsed ?? null }); };
    api.get('/api/browser/profiles').then(done).catch(() => done(null));
    return () => { alive = false; };
  }, [customPath]);

  const saveProfile = async (profile) => {
    try {
      await saveSettings({ browser: { profile } });
      toast.show(profile ? 'Profil gespeichert' : 'Eigenes Profil gespeichert');
    } catch (e) {
      toast.show(e.message, { tone: 'error' });
    }
  };

  const importFile = async (file) => {
    try {
      const data = JSON.parse(await file.text());
      const r = await api.post('/api/import', data, { timeout: 120_000 });
      setImportMsg(`Importiert: ${r.counts.wardrobe} Teile, ${r.counts.history} auf der Wunschliste. Vorher wurde gesichert.`);
      reload();
    } catch (e) {
      setImportMsg(e.errors?.length ? `${e.message} ${e.errors.slice(0, 3).join(' ')}` : e.message);
    }
  };

  return (
    <main className="mx-auto max-w-[1680px] px-4 pb-28 pt-[var(--page-top)]">
      <PageHead title="Einstellungen" />
      <div>
        <Section title="Screenshots auslesen" text="Die Größenrechnung läuft immer lokal. An den gewählten Anbieter gehen nur eingefügte Screenshots oder, beim Stern, Albumfotos und Albumtext. Garderobe und Körperdaten nie. Tabellen zu lesen ist keine schwere Aufgabe: Das empfohlene, kleine Modell reicht.">
          <div className="grid gap-2 sm:grid-cols-2">
            {PROVIDERS.map(([id, text]) => (
              <button key={id} type="button" aria-pressed={form.provider === id} onClick={() => setForm((f) => ({ ...f, ...modelsFor(id) }))} className={`rounded-card border p-4 text-left transition-colors ${form.provider === id ? 'border-ink bg-ink text-white' : 'border-line bg-surface hover:border-line-strong'}`}>
                <div className="text-[16px]">{PROVIDER_NAMES[id]}</div>
                <div className={`mt-1 text-[13px] ${form.provider === id ? 'text-white/70' : 'text-ink-2'}`}>{text}</div>
              </button>
            ))}
          </div>
          {form.provider && (
            <div className="mt-5 grid max-w-[560px] gap-4">
              <ModelPicker
                provider={form.provider}
                value={form.model}
                placeholder={DEFAULT_MODELS[form.provider]}
                onChange={(model) => setForm((f) => ({ ...f, model }))}
                refreshKey={`${llm.provider}|${llm.apiKeySet}|${llm.ollamaUrl ?? ''}`}
                needsVision={form.provider !== 'ollama'}
                label={form.provider === 'ollama' ? 'Modell (Chat)' : 'Modell'}
              />
              {form.provider === 'ollama' ? (
                <>
                  <ModelPicker
                    provider="ollama"
                    value={form.visionModel}
                    placeholder={DEFAULT_MODELS.ollamaVision}
                    onChange={(visionModel) => setForm((f) => ({ ...f, visionModel }))}
                    refreshKey={`${llm.provider}|${llm.ollamaUrl ?? ''}`}
                    label="Vision-Modell (Auslesen)"
                  />
                  <label className="field">
                    <span className="t-label text-ink-2">Ollama-Adresse</span>
                    <input className="input t-mono" value={form.ollamaUrl} onChange={(e) => setForm({ ...form, ollamaUrl: e.target.value })} placeholder="http://localhost:11434" />
                  </label>
                </>
              ) : (
                <label className="field">
                  <span className="t-label text-ink-2">API-Key {llm.apiKeySet && llm.provider === form.provider ? <span className="text-accent">gespeichert</span> : null}</span>
                  <input className="input t-mono" type="password" autoComplete="off" value={form.apiKey} onChange={(e) => setForm({ ...form, apiKey: e.target.value })} placeholder={llm.apiKeySet ? 'Neuen Key eingeben zum Ersetzen' : 'Key einfügen'} />
                </label>
              )}
            </div>
          )}
          {form.provider === 'anthropic' && (
            <p className="mt-3 max-w-[60ch] text-[13px] text-loose">Bekannter Fehler: Das Auslesen mit Claude scheitert derzeit an einer Einstellung der neuen Claude-Modelle. Die Behebung folgt in einer späteren Runde; bis dahin OpenAI oder Gemini wählen.</p>
          )}
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <button type="button" className="btn btn-accent" disabled={!form.provider} onClick={() => saveLlm()}>Speichern</button>
            <button type="button" className="btn" disabled={!llm.provider} onClick={runTest}>Verbindung testen</button>
            {llm.apiKeySet && <button type="button" className="btn btn-ghost text-tight" onClick={() => saveLlm({ apiKey: '' })}>Key entfernen</button>}
            {test && <span className={`text-[14px] ${test.state === 'fehler' ? 'text-tight' : 'text-ink-2'}`}>{test.state === 'läuft' ? 'Teste …' : test.text}</span>}
          </div>
        </Section>

        <Section title="Abhängigkeiten" text="Was Freistellen und lokale KI brauchen, mit einem Klick installiert; nur Fehlendes wird geladen. Freistellen nimmt beim Stern und bei „Neues Teil“ den Hintergrund vom Hauptbild und rechnet lokal auf deinem Rechner.">
          <SetupSection />
        </Section>

        <Section title="Browser-Erweiterung" text="Für Taobao, KakoBuy und jeden anderen Shop: Ein Klick legt die offene Produktseite mit ihren Fotos auf die Wunschliste. Außerdem speichert sie jede Seite als Website oder als Text.">
          <ExtensionSection />
        </Section>

        <Section title="KakoBuy-Affiliate" text="Teilst du ein Teil der Wunschliste, baut Maßarchiv den KakoBuy-Link mit deinem Code. Ein fremder Code im eingefügten Link fällt dabei weg.">
          <AffiliateSection />
        </Section>

        <Section title="Browser" text="Für externe Links und das App-Fenster. Erlaubt sind nur bekannte Browser. Mit einem Profil deines Browsers nutzt Maßarchiv dessen Anmeldungen und Erweiterungen, auch für doppel.fit.">
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`btn ${settings?.browser?.mode !== 'custom' ? 'btn-dark' : ''}`} onClick={() => saveBrowser('default')}>Systemstandard</button>
            <button type="button" className={`btn ${settings?.browser?.mode === 'custom' ? 'btn-dark' : ''}`} onClick={() => saveBrowser('custom')} disabled={!browserPath.trim()}>Eigener Browser</button>
          </div>
          <label className="field mt-4">
            <span className="t-label text-ink-2">Pfad oder Befehl</span>
            <input className="input t-mono" value={browserPath} onChange={(e) => setBrowserPath(e.target.value)} placeholder="z. B. firefox oder C:\Programme\…\msedge.exe" />
          </label>
          {settings?.browser?.mode === 'custom' && profiles.list.length > 0 && (
            <label className="field mt-4">
              <span className="t-label text-ink-2">Profil für App-Fenster und Links</span>
              <select className="input" value={settings?.browser?.profile ?? ''} onChange={(e) => saveProfile(e.target.value)}>
                <option value="">Eigenes Maßarchiv-Profil (ohne Anmeldungen)</option>
                {profiles.list.map((p) => (
                  <option key={p.dir} value={p.dir}>{p.name}{p.dir === profiles.lastUsed ? ' (zuletzt benutzt)' : ''}</option>
                ))}
              </select>
              <span className="text-[13px] text-ink-3">Das App-Fenster wechselt beim nächsten Start über den Launcher, Links sofort.</span>
            </label>
          )}
        </Section>

        <Section title="Sicherung" text="Export als JSON (ohne API-Key). Beim Import wird vorher automatisch gesichert; bei einem Fehler ändert sich nichts.">
          <div className="flex flex-wrap gap-2">
            <a className="btn" href="/api/export" download>Sicherung herunterladen</a>
            <label className="btn cursor-pointer">
              Sicherung einspielen
              <input type="file" accept="application/json" className="sr-only" onChange={(e) => { if (e.target.files[0]) importFile(e.target.files[0]); e.target.value = ''; }} />
            </label>
          </div>
          {importMsg && <p className="mt-3 text-[14px] text-ink-2">{importMsg}</p>}
        </Section>

        <Section title="Aktualisierung" text="Holt die neueste Version von GitHub, baut die Oberfläche neu und startet Maßarchiv neu. Garderobe, Fotos und Einstellungen bleiben; die Datenbank wird vorher gesichert. Klappt etwas nicht, kommt die vorherige Version zurück.">
          <UpdateSection />
        </Section>
      </div>
    </main>
  );
}

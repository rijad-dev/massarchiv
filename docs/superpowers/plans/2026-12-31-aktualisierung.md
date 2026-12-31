# Aktualisierung Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** In den Einstellungen mit einem Klick den Stand von `main` auf GitHub einspielen, mit Rückweg bei Fehlern.

**Architecture:** Der Server prüft per `git fetch` und startet einen losgelösten Helfer. Der Helfer wartet, bis der Server beendet ist, beantwortet auf demselben Port die Fortschrittsabfrage, spielt ein, baut und startet den Server neu. Der Stand liegt in `update.local.json` im Datenordner, damit ihn beide lesen.

**Tech Stack:** Node ≥ 22.19, Express, Git, Vite, React, Vitest. Keine neuen Abhängigkeiten.

**Spec:** `docs/superpowers/specs/2026-12-31-aktualisierung-design.md`

## Global Constraints

- Feste Quelle `https://github.com/rijad-dev/massarchiv.git`, Zweig `main`; nichts davon kommt aus einer Anfrage.
- Programme ohne Shell mit festen Argumenten. Einzige Ausnahme: `cmd.exe /d /s /c npm …` unter Windows, weil npm dort eine `.cmd` ist.
- Zurücksetzen mit `git reset --keep`, nie `--hard`.
- Zustände wie beim Installer: `wartet`, `läuft`, `fertig`, `fehler`. Texte deutsch.

## Review Focus

1. `package-lock.json` von `npm install` umgeschrieben: Update läuft trotzdem. (Task 1, 2)
2. Neue Version startet nicht: alter Code, alte Oberfläche, alte Datenbank zurück. (Task 2)
3. Helfer stirbt mittendrin: Knopf bleibt nicht ewig gesperrt. (Task 3)
4. Offline: installierter Stand bleibt sichtbar, Meldung statt Absturz. (Task 1, 3)
5. Doppelklick: nur eine Aktualisierung gleichzeitig. (Task 3)

### Task 1: Stand prüfen
**Files:** Create `server/update/source.js`; Modify `server/setup/system.js` (`run` bekommt `cwd`, `env`); Test `tests/server/update-source.test.js`
**Produces:** `createUpdateSource({ root, run, url })` → `{ status(), check(), git(args, opts), dirtyFiles() }`; Status `{ kind: 'git'|'zip', state: 'aktuell'|'neu'|'blockiert'|'zip', installed, latest, changes, count, blocker, zipUrl }`
- [x] Tests gegen echte Git-Ordner: neu, aktuell, voraus, geändert, nur Lock geändert, eigene Commits, ZIP, offline
- [x] Umsetzen, Tests grün, Commit

### Task 2: Einspielen mit Rückweg
**Files:** Create `server/update/apply.js`, `server/update/progress.js`, `scripts/update.js`; Test `tests/server/update-apply.test.js`
**Produces:** `applyUpdate({ job, source, deps, report })`; `deps = { npmInstall, build, swapDist, restoreDist, dropOldDist, snapshotDb, restoreDb, dropSnapshot, startServer, waitHealthy }`; `createProgressServer({ port, getJob })` → `{ open(), close() }`
- [x] Tests: Erfolg, Pakete nur bei Bedarf, Fehler beim Bauen, Fehler beim Start, Datenbank-Rückweg
- [x] Umsetzen, Tests grün, Commit

### Task 3: Server und Routen
**Files:** Create `server/update/job.js`, `server/update/updater.js`, `server/routes/update.js`; Modify `server/index.js`, `.gitignore`, `eslint.config.js`; Test `tests/server/update-api.test.js`
**Produces:** `GET /api/update/status`, `POST /api/update/check`, `POST /api/update/start` (202/409), `GET /api/update/job`
- [x] Tests: Ablauf, 409 bei Doppelstart und bei blockiert, toter Helfer, Helfer startet nicht
- [x] Umsetzen, Tests grün, Commit

### Task 4: Einstellungen, Doku, echter Durchlauf
**Files:** Create `src/features/pages/UpdateSection.jsx`; Modify `src/features/pages/SettingsView.jsx`, `README.md`
- [x] Abschnitt bauen, README ergänzen
- [x] Echter Durchlauf mit geklontem Ordner in Chromium: Erfolg und Rückweg
- [x] Lint, alle Tests, Build, Commit, Push, Pull Request #2 ergänzen

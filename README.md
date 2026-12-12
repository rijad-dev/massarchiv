# Maßarchiv

**Dein persönliches Passform-Archiv: Es lernt aus deiner Garderobe, welche Größe dir passt. Lokal und privat.**

Jede Marke misst anders, und Größentabellen widersprechen sich. Maßarchiv dreht die Frage um: Du erfasst Kleidung, die du schon besitzt, mit ihrer Größentabelle und damit, wie sie an Brust, Schultern, Bund oder Länge sitzt. Daraus rechnet die App für jede Kategorie dein **Komfortfenster**. Bei einem neuen Produkt prüft sie jede Größe gegen dieses Fenster und sagt, welche passt, an welcher Stelle es knapp wird und wie sicher sie sich ist.

Die Rechnung ist ein kleines, erklärbares Modell und läuft komplett **lokal**. KI ist optional und liest nur Screenshots von Produktseiten und Größentabellen aus.

> **Einordnung:** Maßarchiv ist eine Single-User-App für den lokalen Eigengebrauch. Der Server bindet bewusst nur an `127.0.0.1`, es gibt kein Login und keine Mandantenfähigkeit. Die App ist nicht für den Betrieb im Netzwerk oder Internet gedacht.

![Garderobe mit Detail-Panel](docs/screenshots/garderobe.png)

*Die Garderobe: Filter, Tabs mit Zählern und das Detail-Panel mit Rückmeldung pro Körperstelle (Demo-Daten).*

![Neues Teil mit Urteil](docs/screenshots/analyse.png)

*Neues Teil: Tabelle einfügen, das Urteil erscheint sofort, für jede Größe mit Regionen und Abstand zum Ideal (Demo-Daten).*

## So rechnet Maßarchiv

- **Ein Ideal pro Kategorie und Körperstelle.** Jede Rückmeldung von „zu eng“ bis „zu weit“ ist ein Hinweis darauf, wo dein Ideal liegt. Die App schätzt es auf einem 0,25-cm-Raster (Bayes mit weichen Grenzen) und kennt damit auch die eigene Unsicherheit.
- **Verwandte Kategorien helfen mit Versatz.** Ein Hoodie sitzt weiter als ein T-Shirt. Solange eine Kategorie wenig eigene Daten hat, leiht sie sich das Fenster der Nachbarkategorie mit Versatz und größerer Unsicherheit. Haben beide Seiten genug Daten, wird der Versatz gelernt.
- **Tabellen werden geprüft.** Halber oder ganzer Umfang, Zoll, Innensohlen in mm und Körpermaß-Tabellen werden erkannt. Spalten, bei denen das unklar bleibt, fließen nicht ein und landen zur Prüfung im Tab „Offen“.
- **Ehrliches Urteil.** Pro Größe gibt es Regionen-Chips („Brust passt, Länge etwas kurz“). Die Empfehlung wiegt „zu eng“ schwerer als „zu weit“. Die Sicherheit kommt nur aus deinen Daten; fehlt die Basis, sagt die App, was fehlt, statt eine Größe zu erfinden.
- **Messbar.** `npm run backtest` prüft die Engine per Leave-one-out gegen eine Kopie deiner eigenen Datenbank und vergleicht sie mit der Engine aus Version 1.

## Funktionen

- **Garderobe:** Kartenraster mit Filtern für Kategorie, Passform, Marke und Größe, Suche über alle Felder (Umlaute und Groß- und Kleinschreibung egal), Tabs Passt, Eng, Weit und Offen. Das Detail-Panel speichert selbst, mit „Rückgängig“.
- **Neues Teil in einem Ablauf:** Screenshots ablegen oder irgendwo mit Strg+V einfügen, die Felder füllen sich, das Urteil steht unter der Tabelle. Danach „Merken“ für den Verlauf oder „Gekauft“ direkt in die Garderobe.
- **Tabelle als Text:** Größentabellen aus Shops als Text (Tab, Semikolon oder Komma getrennt) einfügen, ganz ohne KI.
- **Offen:** Teile ohne bestätigte Rückmeldung, mit unklarer Tabelle oder mit einer Größe, die nicht in der Tabelle steht. Notizen wie „Brust etwas weit“ werden regelbasiert in Vorschläge übersetzt, du bestätigst nur noch.
- **Verlauf:** alle geprüften Produkte. Das Urteil rechnet sich mit jeder neuen Rückmeldung neu.
- **Steckbrief:** optionale Maßband-Werte für Shops mit Körpermaß-Tabellen, Längen-Vorliebe und die gelernten Fenster.
- **Papierkorb** (30 Tage), **Backup** als JSON-Datei (Fotos eingebettet, API-Keys nie), **Browser** frei wählbar.

## Schnellstart

Voraussetzung: [Node.js](https://nodejs.org) ab 22.19.

```bash
git clone https://github.com/rijad-dev/massarchiv.git
cd massarchiv
npm install
npm start
```

`npm start` baut das Frontend beim ersten Mal und startet den Server. Dann **http://localhost:4215** öffnen. Datenbank (`wardrobe.db`) und Foto-Ordner (`uploads/`) legt der erste Start an. Daten aus Version 1 übernimmt die App beim ersten Start automatisch; vorher sichert sie die Datenbank nach `backups/`.

### KI einrichten (optional)

Ohne KI funktioniert alles: Tabellen tippst du ein oder fügst sie als Text ein. Mit KI liest die App Screenshots aus (Marke, Name, Kategorie, Material, Größentabelle). In den Einstellungen wählst du den Anbieter: Ollama (lokal), Anthropic, OpenAI oder Google Gemini. API-Keys speichert nur der lokale Server, der Browser bekommt sie maskiert zurück. „Verbindung testen“ prüft die Einstellung.

Für Ollama: `ollama pull qwen2.5vl:7b`. Cloud-Anbieter lesen Tabellen deutlich zuverlässiger.

## Entwicklung

```bash
npm run server   # API auf Port 4215
npm run dev      # Vite auf Port 5173, leitet /api und /uploads an den Server weiter
```

Mit getrennten Testdaten auf eigenem Port (Git Bash):

```bash
MASSARCHIV_DATA_DIR=dev-data MASSARCHIV_PORT=4316 npm run server
MASSARCHIV_PORT=4316 npm run dev
```

```bash
npm run lint
npm test                                  # Engine, Daten, Filter, Server
npm run build
npm run backtest -- --db dev-data/wardrobe.db --details
```

**Windows-Launcher (optional):** `Massarchiv.vbs` startet den Server unsichtbar, wartet auf den Healthcheck und öffnet die App als App-Fenster im gewählten Browser.

## Architektur

```
Browser (React 18, Vite, Tailwind, Motion, Lenis)
   │  /api/*
   ▼
Express (server/, nur 127.0.0.1:4215)
   ├── SQLite: WAL mit Checkpoints, tägliche Backups per VACUUM INTO
   ├── uploads/: Fotos, verwaiste wandern nach uploads-trash/
   └── llm/: Auslesen und Chat über Ollama, Anthropic, OpenAI, Gemini
shared/: Passform-Engine, Schema, Migration, Filter (läuft in Browser und Node)
```

- **Local-first:** Der Server bindet nur an `127.0.0.1`, prüft Host- und Origin-Header (Schutz vor DNS-Rebinding und CSRF) und startet nur bekannte Browser-Programme.
- **Daten:** JSON-Blobs in SQLite, an der Grenze validiert (`shared/schema.js`), mit Schemaversion für Migrationen. Defekte Zeilen werden übersprungen und gemeldet.
- **Offline-fähig:** Schriften liegen im Projekt (Questrial und Geist Mono, beide SIL Open Font License); mit Ollama läuft auch die KI offline.

## Datenschutz

Körpermaße und Fotos sind sensible Daten. Deshalb: keine Cloud-Speicherung, keine Telemetrie, Server nur auf localhost. Datenbank, Fotos und Backups bleiben im Projektordner und sind gitignored. Die Passform-Rechnung läuft vollständig lokal.

Nur wenn du einen Cloud-Anbieter einrichtest, verlassen Daten den Rechner:

- **Auslesen:** nur die Screenshots, die du einfügst.
- **Chat:** deine Fragen, die gelernten Komfortfenster und, falls ein Teil ausgewählt ist, dessen Name, Größe und Rückmeldung.

Mit Ollama bleibt auch das lokal.

## Lizenz

[MIT](LICENSE). Die Schrift Questrial steht unter der SIL Open Font License 1.1 (`src/assets/fonts/questrial/OFL.txt`).

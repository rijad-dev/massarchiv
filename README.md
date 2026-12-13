# Maßarchiv

**Dein persönliches Passform-Archiv: Es lernt aus deiner Garderobe, welche Größe dir passt. Lokal und privat.**

Jede Marke misst anders, und Größentabellen widersprechen sich. Maßarchiv dreht die Frage um: Du erfasst Kleidung, die du schon besitzt, mit ihrer Größentabelle und damit, wie sie an Brust, Schultern, Bund oder Länge sitzt. Daraus rechnet die App für jede Kategorie dein **Komfortfenster**. Bei einem neuen Produkt prüft sie jede Größe gegen dieses Fenster und sagt, welche passt, an welcher Stelle es knapp wird und wie sicher sie sich ist.

Dazu sammelt Maßarchiv deine Yupoo-Seller, öffnet sie direkt in der App und zeigt neue Drops deiner Favoriten. Ein Stern im Album legt ein Teil auf die Wunschliste; Fotos, Links und Größentabelle übernimmt die App dabei einmal selbst.

Die Rechnung ist ein kleines, erklärbares Modell und läuft komplett **lokal**. KI ist optional und liest nur Screenshots oder gemerkte Alben aus.

> **Einordnung:** Maßarchiv ist eine Single-User-App für den lokalen Eigengebrauch. Der Server bindet bewusst nur an `127.0.0.1`, es gibt kein Login und keine Mandantenfähigkeit. Die App ist nicht für den Betrieb im Netzwerk oder Internet gedacht.

![Garderobe mit Detail-Panel](docs/screenshots/garderobe.png)

*Die Garderobe: Filter, Tabs mit Zählern und das Detail-Panel mit Rückmeldung pro Körperstelle (Demo-Daten).*

![Neues Teil mit Urteil](docs/screenshots/analyse.png)

*Neues Teil: Tabelle einfügen, das Urteil erscheint sofort, für jede Größe mit Regionen und Abstand zum Ideal (Demo-Daten).*

![Wunschliste mit Urteil](docs/screenshots/wunschliste.png)

*Die Wunschliste: Urteil auf jeder Karte, daneben die Liste „Aussortiert“ (Demo-Daten).*

![Seller-Liste](docs/screenshots/seller.png)

*Seller: alle Links an einem Ort, mit Schlagworten, Notizen und bis zu fünf Favoriten (erfundene Namen).*

## So rechnet Maßarchiv

- **Ein Ideal pro Kategorie und Körperstelle.** Jede Rückmeldung von „zu eng“ bis „zu weit“ ist ein Hinweis darauf, wo dein Ideal liegt. Die App schätzt es auf einem 0,25-cm-Raster (Bayes mit weichen Grenzen) und kennt damit auch die eigene Unsicherheit.
- **Verwandte Kategorien helfen mit Versatz.** Ein Hoodie sitzt weiter als ein T-Shirt. Solange eine Kategorie wenig eigene Daten hat, leiht sie sich das Fenster der Nachbarkategorie mit Versatz und größerer Unsicherheit. Haben beide Seiten genug Daten, wird der Versatz gelernt.
- **Tabellen werden geprüft.** Halber oder ganzer Umfang, Zoll, Innensohlen in mm und Körpermaß-Tabellen werden erkannt. Spalten, bei denen das unklar bleibt, fließen nicht ein und landen zur Prüfung im Tab „Offen“.
- **Ehrliches Urteil.** Pro Größe gibt es Regionen-Chips („Brust passt, Länge etwas kurz“). Die Empfehlung wiegt „zu eng“ schwerer als „zu weit“. Die Sicherheit kommt nur aus deinen Daten; fehlt die Basis, sagt die App, was fehlt, statt eine Größe zu erfinden.
- **Messbar.** `npm run backtest` prüft die Engine per Leave-one-out gegen eine Kopie deiner eigenen Datenbank und vergleicht sie mit der Engine aus Version 1.

## Funktionen

- **Garderobe:** Kartenraster mit Filtern für Kategorie, Passform, Marke und Größe, Suche über alle Felder (Umlaute und Groß- und Kleinschreibung egal), Tabs Passt, Eng, Weit und Offen. Das Detail-Panel speichert selbst, mit „Rückgängig“.
- **Neues Teil in einem Ablauf:** Screenshots ablegen oder irgendwo mit Strg+V einfügen, die Felder füllen sich, das Urteil steht unter der Tabelle. Danach „Auf die Wunschliste“ oder „Gekauft“ direkt in die Garderobe.
- **Tabelle als Text:** Größentabellen aus Shops als Text (Tab, Semikolon oder Komma getrennt) einfügen, ganz ohne KI.
- **Offen:** Teile ohne bestätigte Rückmeldung, mit unklarer Tabelle oder mit einer Größe, die nicht in der Tabelle steht. Notizen wie „Brust etwas weit“ werden regelbasiert in Vorschläge übersetzt, du bestätigst nur noch.
- **Wunschliste:** alles, was du dir merkst, mit Urteil auf jeder Karte, das sich mit jeder neuen Rückmeldung neu rechnet. Was nicht passt oder nicht gefällt, wandert mit Grund nach „Aussortiert“ und bleibt dort, bis du es selbst löschst. „Gekauft“ übernimmt das Teil samt Fotos, Links und Tabelle in die Garderobe.
- **Seller:** alle Yupoo-Seller an einem Ort. Links einzeln oder viele auf einmal einfügen, suchen, nach Schlagworten filtern, Notizen. Bis zu fünf Favoriten: Ihre neuen Alben zeigt eine Leiste oben, Maßarchiv schaut alle 20 Minuten nach, solange es läuft.
- **Leinwand:** Ein Klick öffnet den Seller in Maßarchiv. Die App lädt die Seite selbst und zeigt sie ohne Yupoos Skripte: Alben, Kategorien, Seitenwechsel und die Suche im Seller funktionieren, Links zu Taobao, Weidian oder Agenten öffnen im normalen Browser.
- **Stern:** Im Album legt der Stern das Teil auf die Wunschliste. Einmalig übernimmt Maßarchiv Titel, Text, Album- und Shop-Links (auch aus Yupoos Weiterleitungen), speichert bis zu 40 Fotos lokal und lässt die KI Kategorie, Marke, Name, Material und die Größentabelle lesen. Steht die Tabelle im Albumtext, liest die App sie ohne KI.
- **Bildansicht:** Ein Klick aufs Hauptbild im Panel oder auf ein Albumfoto in der Leinwand öffnet das Bild groß. Es fliegt aus seinem Platz, biegt sich dabei leicht und federt flach aus, ebenso beim Blättern mit Pfeiltasten oder Wischen. Esc schließt zurück ins Bild; bei „Bewegung reduzieren“ wird nur überblendet.
- **Freistellen:** Beim Stern und bei „Neues Teil“ verliert das Titelbild seinen Hintergrund: Boden, Wand und Bügel fallen weg, bei Fotos mit Model bleibt das Model. Das Original bleibt in den Bildern, im Panel geht es auch per Knopf. Rechnet lokal, auf einer Nvidia-GPU in rund zwei Sekunden pro Bild.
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

Ohne KI funktioniert alles: Tabellen tippst du ein oder fügst sie als Text ein. Mit KI liest die App Screenshots und gemerkte Alben aus (Marke, Name, Kategorie, Material, Größentabelle). In den Einstellungen wählst du den Anbieter (Ollama lokal, Anthropic, OpenAI oder Google Gemini) und das Modell aus einer Liste: live von deinem Konto, eingestuft von „Empfohlen“ bis „Unnötig teuer“, mit geschätzten Kosten pro Teil. Tabellen zu lesen ist keine schwere Aufgabe; ein kleines Modell reicht (Stand Dezember 2026: OpenAI `gpt-6-luna`, Gemini `gemini-3.5-flash-lite`). API-Keys speichert nur der lokale Server, der Browser bekommt sie maskiert zurück. „Verbindung testen“ prüft die Einstellung.

Bekannter Fehler: Das Auslesen mit den aktuellen Claude-Modellen scheitert noch an einer Einstellung; die Behebung folgt.

Für Ollama: `ollama pull qwen2.5vl:7b`. Cloud-Anbieter lesen Tabellen deutlich zuverlässiger.

### Freistellen einrichten (optional)

Maßarchiv nutzt BiRefNet über ONNX Runtime in einer eigenen Python-Umgebung (Python ab 3.12). Für die GPU braucht es eine Nvidia-Karte mit CUDA 13 und cuDNN 9; ohne sie rechnet die CPU, deutlich langsamer.

```powershell
py -3.14 -m venv "$env:LOCALAPPDATA\Massarchiv\cutout-venv"
& "$env:LOCALAPPDATA\Massarchiv\cutout-venv\Scripts\python.exe" -m pip install -r scripts/cutout-requirements.txt
```

Das Modell `birefnet-general.onnx` (rund 1 GB) sucht Maßarchiv unter `~/.rembg/models/birefnet-general/`, `~/.rembg/models/` und `~/.u2net/`. Andere Orte: `MASSARCHIV_CUTOUT_PYTHON` (Python der Umgebung), `MASSARCHIV_CUTOUT_MODEL` (Modelldatei), `MASSARCHIV_CUDA_BIN` (Ordner mit den CUDA- und cuDNN-DLLs, sonst sucht der Arbeiter das CUDA-Toolkit selbst). Die Einstellungen zeigen, ob GPU, CPU oder was noch fehlt. Der Arbeiter startet beim ersten Bild und beendet sich nach fünf Minuten Leerlauf.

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

Die Leinwand läuft auf einem eigenen Port, standardmäßig App-Port + 1 (`MASSARCHIV_WEB_PORT` ändert ihn; ist er belegt, nimmt der Server einen freien). `MASSARCHIV_DIST_DIR` zeigt auf einen anderen Frontend-Build, ohne eine laufende Instanz zu stören.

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
   ├── llm/: Auslesen, Chat und Modell-Liste über Ollama, Anthropic, OpenAI, Gemini
   ├── wishlist/: einmaliges Auslesen nach dem Stern (setzt nach Neustart fort)
   ├── cutout/: Freistellen über einen Python-Arbeiter (ONNX Runtime, CUDA oder CPU)
   └── drops/: neue Alben der Favoriten
Leinwand-Server (server/web/, nur 127.0.0.1:4216, eigene Herkunft, nur lesend)
   └── yupoo/: Seller-Seiten, Fotos und Gestaltung abrufen und umschreiben
shared/: Passform-Engine, Schema, Migration, Filter, Yupoo-Adressen, Modell-Katalog
```

- **Local-first:** Der Server bindet nur an `127.0.0.1`, prüft Host- und Origin-Header (Schutz vor DNS-Rebinding und CSRF) und startet nur bekannte Browser-Programme.
- **Leinwand:** Yupoo verbietet das Einbetten seiner Seiten. Ein zweiter, nur lesender Server lädt sie deshalb selbst, entfernt Skripte, Handler und Einbettungen, schreibt Links und Fotos um und erlaubt per CSP genau ein kleines Brückenskript. Das iframe läuft in einer Sandbox ohne Zugriff auf die Daten der App. Abgerufen wird nur bei Yupoo-Sellern, `photo.yupoo.com` und `s.yupoo.com`; jede Weiterleitung wird neu geprüft. Klickt man ein Albumfoto an, meldet die Brücke nur Nummer und Lage; die Adresse nimmt die App aus der Foto-Liste, die der Server beim Umschreiben erstellt hat. Für die Bildansicht gibt `/img` Fotos per CORS heraus, aber nur an die App selbst.
- **Daten:** JSON-Blobs in SQLite, an der Grenze validiert (`shared/schema.js`), mit Schemaversion für Migrationen. Defekte Zeilen werden übersprungen und gemeldet.
- **Offline-fähig:** Schriften liegen im Projekt (Questrial und Geist Mono, beide SIL Open Font License); mit Ollama läuft auch die KI offline.

## Datenschutz

Körpermaße und Fotos sind sensible Daten. Deshalb: keine Cloud-Speicherung, keine Telemetrie, Server nur auf localhost. Datenbank, Fotos und Backups bleiben im Projektordner und sind gitignored. Die Passform-Rechnung und das Freistellen laufen vollständig lokal.

Nur wenn du einen Cloud-Anbieter einrichtest, verlassen Daten den Rechner:

- **Auslesen:** nur die Screenshots, die du einfügst.
- **Stern:** einmal pro Teil das erste Albumfoto, kleine Vorschauen der übrigen Albumfotos, danach Tabellen- und Etikettfoto sowie Titel und Text des Albums.
- **Chat:** deine Fragen, die gelernten Komfortfenster und, falls ein Teil ausgewählt ist, dessen Name, Größe und Rückmeldung.

Mit Ollama bleibt auch das lokal. Öffnest du einen Seller oder prüft Maßarchiv die Drops deiner Favoriten, ruft dein Rechner Yupoo ab wie beim normalen Surfen; Yupoo sieht dabei deine IP-Adresse. Seller-Liste, Wunschliste und gespeicherte Fotos bleiben lokal.

## Lizenz

[MIT](LICENSE). Die Schrift Questrial steht unter der SIL Open Font License 1.1 (`src/assets/fonts/questrial/OFL.txt`).

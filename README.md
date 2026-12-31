# Maßarchiv

**Dein persönliches Passform-Archiv: Es lernt aus deiner Garderobe, welche Größe dir passt. Lokal und privat.**

Jede Marke misst anders, und Größentabellen widersprechen sich. Maßarchiv dreht die Frage um: Du erfasst Kleidung, die du schon besitzt, mit ihrer Größentabelle und damit, wie sie an Brust, Schultern, Bund oder Länge sitzt. Daraus rechnet die App für jede Kategorie dein **Komfortfenster**. Bei einem neuen Produkt prüft sie jede Größe gegen dieses Fenster und sagt, welche passt, an welcher Stelle es knapp wird und wie sicher sie sich ist.

Dazu sammelt Maßarchiv deine Yupoo-Seller, öffnet sie direkt in der App und zeigt neue Drops deiner Favoriten. Ein Stern im Album legt ein Teil auf die Wunschliste; Fotos, Links und Größentabelle übernimmt die App dabei einmal selbst, das Titelbild stellt sie frei. Links von Weidian, Taobao oder Agenten wie KakoBuy lassen sich direkt einfügen, und eine Browser-Erweiterung übernimmt jede offene Produktseite.

Die Rechnung ist ein kleines, erklärbares Modell und läuft komplett **lokal**. KI ist optional und liest nur Screenshots oder gemerkte Alben aus.

> **Einordnung:** Maßarchiv ist eine Single-User-App für den lokalen Eigengebrauch. Der Server bindet bewusst nur an `127.0.0.1`, es gibt kein Login und keine Mandantenfähigkeit. Die App ist nicht für den Betrieb im Netzwerk oder Internet gedacht.

Die Bilder zeigen eine echte Garderobe mit echten Maßen; nur die Namen der Teile sind vereinheitlicht.

![Garderobe mit Detail-Panel](docs/screenshots/garderobe.png)

*Die Garderobe: Filter, Tabs mit Zählern und das Detail-Panel mit freigestelltem Titelbild und allen Fotos.*

![Wunschliste mit Urteil](docs/screenshots/wunschliste.png)

*Die Wunschliste: Urteil auf jeder Karte, oben die Zeile „Link einfügen“, daneben die Liste „Aussortiert“.*

![Urteil im Panel](docs/screenshots/urteil.png)

*Das Urteil: empfohlene Größe, jede Körperstelle gegen dein Ideal aus der Garderobe, darunter jede weitere Größe.*

![Seller mit Favoriten-Ordner](docs/screenshots/seller.png)

*Seller: alle Yupoo-Seiten an einem Ort, Favoriten oben als Ordner mit den Covern ihrer neuesten Alben.*

![Haul](docs/screenshots/haul.png)

*Haul: Gewicht samt Verpackung, Preise von Weidian in Yuan und Euro, „Versand schätzen“ beim Agenten.*

![Steckbrief mit Komfortfenstern](docs/screenshots/steckbrief.png)

*Steckbrief: Körpermaße sind freiwillig; daneben die Komfortfenster, die Maßarchiv aus der Garderobe gelernt hat.*

## So rechnet Maßarchiv

- **Ein Ideal pro Kategorie und Körperstelle.** Jede Rückmeldung von „zu eng“ bis „zu weit“ ist ein Hinweis darauf, wo dein Ideal liegt. Die App schätzt es auf einem 0,25-cm-Raster (Bayes mit weichen Grenzen) und kennt damit auch die eigene Unsicherheit.
- **Verwandte Kategorien helfen mit Versatz.** Ein Hoodie sitzt weiter als ein T-Shirt. Solange eine Kategorie wenig eigene Daten hat, leiht sie sich das Fenster der Nachbarkategorie mit Versatz und größerer Unsicherheit. Haben beide Seiten genug Daten, wird der Versatz gelernt.
- **Tabellen werden geprüft.** Halber oder ganzer Umfang, Zoll, Innensohlen in mm und Körpermaß-Tabellen werden erkannt. Spalten, bei denen das unklar bleibt, fließen nicht ein und landen zur Prüfung im Tab „Offen“.
- **Ehrliches Urteil.** Pro Größe gibt es Regionen-Chips („Brust passt, Länge etwas kurz“). Die Empfehlung wiegt „zu eng“ schwerer als „zu weit“. Die Sicherheit kommt nur aus deinen Daten; fehlt die Basis, sagt die App, was fehlt, statt eine Größe zu erfinden.
- **Messbar.** `npm run backtest` prüft die Engine per Leave-one-out gegen eine Kopie deiner eigenen Datenbank.

## Funktionen

- **Garderobe:** Kartenraster mit Suche über alle Felder (Umlaute und Groß- und Kleinschreibung egal), Sortierung und Kategorien als Tabs mit Zählern. Jede Karte zeigt, ob das Teil passt, eng oder weit sitzt oder noch offen ist. Das Detail-Panel speichert selbst, mit „Rückgängig“.
- **Neues Teil in einem Ablauf:** Screenshots ablegen oder irgendwo mit Strg+V einfügen, die Felder füllen sich, das Urteil steht unter der Tabelle. Danach „Auf die Wunschliste“ oder „Gekauft“ direkt in die Garderobe.
- **Tabelle als Text:** Größentabellen aus Shops als Text (Tab, Semikolon oder Komma getrennt) einfügen, ganz ohne KI.
- **Offen:** Teile ohne bestätigte Rückmeldung, mit unklarer Tabelle oder mit einer Größe, die nicht in der Tabelle steht, tragen „Offen“ auf der Karte. Notizen wie „Brust etwas weit“ werden regelbasiert in Vorschläge übersetzt, du bestätigst im Panel nur noch.
- **Vergleichen:** ein neues Teil gegen eines aus deiner Garderobe, Stelle für Stelle in cm, etwa „In M ist es an der Brust 2 cm schmaler und insgesamt 5 cm kürzer“. Gerechnet wird nach festen Regeln aus den Tabellen, mit Hinweis, wo das alte Teil laut deiner Rückmeldung eng oder weit sitzt.
- **Wunschliste:** alles, was du dir merkst, mit Urteil auf jeder Karte, das sich mit jeder neuen Rückmeldung neu rechnet, und dem Preis in Yuan und Euro. Was nicht passt oder nicht gefällt, wandert mit Grund nach „Aussortiert“ und bleibt dort, bis du es selbst löschst. Schneller geht es mit dem Müll-Icon in der Kartenecke: Auf der Wunschliste sortiert es aus, in „Aussortiert“ löscht es endgültig, beides mit „Rückgängig“. „Gekauft“ übernimmt das Teil samt Fotos, Links und Tabelle in die Garderobe.
- **Seller:** alle Yupoo-Seller an einem Ort. Links einzeln oder viele auf einmal einfügen, suchen, nach Schlagworten filtern, Notizen. Bis zu sechs Favoriten stehen oben als Ordner, gefüllt mit den Covern ihrer neuesten Alben; neue tragen einen blauen Punkt. Ein Klick öffnet den Ordner, eine Datei das Album; gleich nach dem Merken zeigt der Ordner die vier neuesten Alben. Maßarchiv schaut alle 20 Minuten nach, solange es läuft; „Jetzt prüfen“ prüft sofort und meldet das Ergebnis.
- **Leinwand:** Ein Klick öffnet den Seller in Maßarchiv. Die App lädt die Seite selbst und zeigt sie ohne Yupoos Skripte: Alben, Kategorien, Seitenwechsel und die Suche im Seller funktionieren, Links zu Taobao, Weidian oder Agenten öffnen im eingestellten Browser. Oben rechts holt ein Rechner-Symbol den schwebenden Rechner dazu. Fotos und Gestaltung legt Maßarchiv in einen lokalen Cache (`cache/`, höchstens 400 MB, änderbar über `MASSARCHIV_CACHE_MB`); beim zweiten Besuch kommen sie von der Platte.
- **Stern:** Im Album legt der Stern das Teil auf die Wunschliste. Einmalig übernimmt Maßarchiv Titel, Text, Album- und Shop-Links (auch aus Yupoos Weiterleitungen), speichert bis zu 40 Fotos lokal und lässt die KI alle Fotos ansehen: Sie bestimmt Kategorie, Marke, Name und Material, findet Größentabelle und Etikett und wählt das Produktfoto als Titelbild, nie die Tabelle. Steht die Tabelle im Albumtext, liest die App sie ohne KI.
- **Link einfügen:** Die Wunschliste nimmt Links, gern mit Text drumherum, etwa ein Fund von Reddit: Yupoo-Alben, Weidian, Taobao, Tmall und 1688, auch verpackt in Agenten-Links (KakoBuy, Superbuy, CNFans, Sugargoo und weitere). Kurzlinks löst Maßarchiv auf. Yupoo und Weidian liest die App selbst und behandelt sie wie den Stern; Weidian bringt Fotos, Text und Preis mit. Taobao, Tmall und 1688 lassen nur einen echten Browser hinein: Dann öffnet die Zeile den Link im Browser, wo die Erweiterung übernimmt. Steht der Artikel schon auf der Liste, öffnet sich sein Eintrag.
- **Browser-Erweiterung** (Edge und Chrome, Ordner `extension/`): Ein Klick auf das Symbol zeigt die Produktfotos der offenen Seite; einzelne lassen sich abwählen. „Auf die Wunschliste“ schickt Fotos, Titel und Seitentext an Maßarchiv, danach läuft alles wie beim Stern. Taobao-Vorschauen werden zum Original, Icons und Logos fallen weg. Außerdem speichert sie jede Seite als Website (`.mhtml`) oder als Text (`.md` mit Überschriften, Listen und Tabellen) in Downloads. Auf doppel.fit liest sie die Anzahl der QC-Bilder ab, im eingebetteten Fenster wie im Tab, den Maßarchiv im Browser öffnet.
- **doppel.fit:** Zu jedem Teil mit Taobao-, Weidian- oder 1688-Link baut Maßarchiv den Link auf doppel.fit selbst, für bestehende wie für neue Teile; abgerufen wird dabei nichts. Das „d“ in der Kartenecke der Wunschliste öffnet doppel.fit im eingestellten Browser, mit deiner Anmeldung dort; „In der App“ im Panel und der Tab „doppel.fit“ in der Leinwand zeigen dasselbe Produkt eingebettet. Eingebettet prüft doppel.fit zuerst, ob ein Mensch davorsitzt, und eine Anmeldung klappt dort nicht, weil der Browser die Cookies eingebetteter Seiten trennt; dafür gibt es „In Chrome öffnen“. Die Anzahl der QC-Bilder liest die Erweiterung in beiden Fällen ab; sie steht danach am „d“ („d 994“) und im Panel.
- **Haul:** Teile von der Wunschliste mit dem Taschen-Symbol zusammenstellen; ein Klick auf den Namen zeigt das Produkt im Panel der Wunschliste. Gewicht pro Teil (oder geschätzt nach Kategorie) plus Verpackung, Warenwert in Yuan und Euro. Den Preis holt Maßarchiv bei Weidian, auch aus Agenten-Links, sonst gilt der Albumtitel oder ein Preis von Hand. Taobao, Tmall und 1688 blocken automatische Abrufe. Den Kurs liefert die EZB, von Hand überschreibbar; Versand und Gebühren sind nicht eingerechnet. „Versand schätzen“ öffnet den Versandrechner des Agenten (Standard KakoBuy, im Dropdown weitere) in einem Maßarchiv-Fenster; Gesamtgewicht und Paketmaße stehen oben zum Kopieren. Ausgelesen oder ausgefüllt wird beim Agenten nichts: Die Rechner übernehmen keine Werte von außen, und ihre Schnittstellen sind geschützt.
- **Teilen:** „Liste teilen“ im Seller-Tab und „Teilen“ auf der Wunschliste bauen eine einzelne HTML-Datei im Stil der App: jeder Eintrag ein Ordner in eigener Farbe, ein Klick öffnet den Link, der Knopf rechts unten kopiert ihn. Sie läuft auf Handy, iPad und PC und lädt nichts nach. Einträge lassen sich einzeln oder alle auf einmal an- und abwählen, suchen und nach Schlagwort filtern; je Eintrag gibt es einen Info-Text, der gespeichert bleibt. Er steht unter dem Namen und ganz im Popup beim Überfahren (am Handy über „Mehr“). Private Notizen gehen nur mit, wenn du sie übernimmst. Produkte bekommen dabei immer deinen KakoBuy-Affiliate-Link; den Code trägst du in den Einstellungen ein, die Kette auf der Karte kopiert den Link direkt. Yupoo-Seiten können keinen Code tragen, dafür passt dein Einladungslink unter die Liste.
- **Bildansicht:** Ein Klick aufs Hauptbild im Panel oder auf ein Albumfoto in der Leinwand öffnet das Bild groß. Es fliegt aus seinem Platz, biegt sich dabei leicht und federt flach aus, ebenso beim Blättern mit Pfeiltasten oder Wischen. Esc schließt zurück ins Bild; bei „Bewegung reduzieren“ wird nur überblendet.
- **Freistellen:** Beim Stern, bei eingefügten Links und bei „Neues Teil“ verliert das Titelbild seinen Hintergrund: Boden, Wand und Bügel fallen weg, bei Fotos mit Model bleibt das Model. Das Original bleibt in den Bildern; im Panel lässt sich jedes Bild freistellen, oben über der Bildleiste oder unter „Bilder“. Rechnet lokal, auf einer Nvidia-GPU in rund zwei Sekunden pro Bild.
- **Rechner** (im Menü): Taschenrechner mit Klammern, Vorzeichen und Prozent, auch per Tastatur, dazu Umrechner Yuan in Euro und Euro in Yuan zum selben Kurs wie im Haul. Daneben steht der Verlauf: Er klappt sich zu einer schmalen Leiste ein, ein Stern macht eine Rechnung zum Favoriten, ein Klick übernimmt das Ergebnis. „Verlauf leeren“ behält die Favoriten. Das Symbol neben „Rechner“ im Menü oder in der Leinwand öffnet den Rechner als schwebendes Fenster über jeder Seite: an der Kopfzeile verschieben, an den unteren Ecken größer oder kleiner ziehen, oben Rechner, ¥ → € und € → ¥. Was dort gerechnet wird, landet im selben Verlauf; Esc löscht die Rechnung und schließt danach das Fenster.
- **Steckbrief:** optionale Maßband-Werte für Shops mit Körpermaß-Tabellen, Längen-Vorliebe und die gelernten Fenster.
- **Papierkorb** (30 Tage), **Backup** als JSON-Datei (Fotos eingebettet, API-Keys nie), **Browser** frei wählbar, auf Wunsch mit einem Profil des Browsers: Dann laufen App-Fenster und alle Links dort, mit deinen Anmeldungen und Erweiterungen.

## Schnellstart

Voraussetzung: [Node.js](https://nodejs.org) ab 22.19.

```bash
git clone https://github.com/rijad-dev/massarchiv.git
cd massarchiv
npm install
npm start
```

`npm start` baut das Frontend beim ersten Mal und startet den Server. Dann **http://localhost:4215** öffnen. Datenbank (`wardrobe.db`) und Foto-Ordner (`uploads/`) legt der erste Start an. Daten aus Version 1 übernimmt die App beim ersten Start automatisch; vorher sichert sie die Datenbank nach `backups/`.

### Aktualisieren

In den Einstellungen zeigt „Aktualisierung“, was es auf GitHub Neues gibt. „Jetzt aktualisieren“ sichert die Datenbank, holt den Stand des Hauptzweigs, installiert geänderte Pakete, baut die Oberfläche und startet Maßarchiv neu; die Seite lädt danach von selbst. Startet die neue Version nicht, kommt die alte samt Datenbank zurück. Eigene Änderungen am Code überschreibt Maßarchiv nie, sondern bricht vorher ab. Nötig ist Git und ein Ordner aus `git clone`; bei einem entpackten ZIP steht dort der Download-Link. Einzelheiten zum letzten Lauf stehen in `update.log`.

Von Hand, etwa von einer Version ohne diesen Abschnitt: Maßarchiv beenden, dann

```bash
git pull
npm install
npm run build
npm start
```

### KI einrichten (optional)

Ohne KI funktioniert alles: Tabellen tippst du ein oder fügst sie als Text ein. Mit KI liest die App Screenshots und gemerkte Alben aus (Marke, Name, Kategorie, Material, Größentabelle). In den Einstellungen wählst du den Anbieter (Ollama lokal, Anthropic, OpenAI oder Google Gemini) und das Modell aus einer Liste: live von deinem Konto, eingestuft von „Empfohlen“ bis „Unnötig teuer“, mit geschätzten Kosten pro Teil. Tabellen zu lesen ist keine schwere Aufgabe; ein kleines Modell reicht (Stand Dezember 2026: OpenAI `gpt-6-luna`, Gemini `gemini-3.5-flash-lite`). API-Keys speichert nur der lokale Server, der Browser bekommt sie maskiert zurück. „Verbindung testen“ prüft die Einstellung.

Bekannter Fehler: Das Auslesen mit den aktuellen Claude-Modellen scheitert noch an einer Einstellung; die Behebung folgt.

Für Ollama installiert „Abhängigkeiten“ in den Einstellungen Ollama und das Lesemodell `qwen2.5vl:7b` (rund 6 GB). Ein API-Key lohnt sich aber mehr: Mit dem empfohlenen Modell kostet ein Teil rund 0,1 bis 0,5 Cent, 5 € Guthaben reichen für über 1.000 Teile, und Cloud-Modelle lesen Tabellen deutlich zuverlässiger.

### Browser-Erweiterung einrichten (optional)

1. In Edge `edge://extensions` öffnen (Chrome: `chrome://extensions`).
2. Den Entwicklermodus einschalten.
3. „Entpackte Erweiterung laden“ und den Ordner `extension/` dieses Projekts wählen.
4. Das Maßarchiv-Symbol anheften. Läuft Maßarchiv auf einem anderen Port als 4215, lässt er sich im Popup unter „Verbindung“ ändern.

Die Einstellungen zeigen dieselben Schritte samt Ordnerpfad zum Kopieren und den letzten Kontakt der Erweiterung. Nach einem Update von Maßarchiv die Erweiterung in der Liste einmal neu laden.

### Freistellen einrichten (optional)

Am einfachsten in den Einstellungen unter „Abhängigkeiten“: Ein Klick installiert, was fehlt, nämlich Python (über winget), eine eigene Umgebung mit ONNX Runtime, die GPU-Laufzeit (CUDA und cuDNN über pip, ohne CUDA-Toolkit) und das Modell BiRefNet (973 MB, mit Prüfsumme). Gebraucht wird nur ein NVIDIA-Treiber; ohne ihn rechnet die CPU, deutlich langsamer. Was schon da ist, steht dort als installiert.

Von Hand geht es so (Python ab 3.12):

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

**Windows-Launcher (optional):** `Massarchiv.vbs` startet den Server unsichtbar, wartet auf den Healthcheck und öffnet die App als App-Fenster im gewählten Browser, mit dem eingestellten Profil oder einem eigenen.

## Architektur

```
Browser (React 18, Vite, Tailwind, Motion, Lenis)
   │  /api/*
   ▼
Express (server/, nur 127.0.0.1:4215)
   ├── SQLite: WAL mit Checkpoints, tägliche Backups per VACUUM INTO
   ├── uploads/: Fotos, verwaiste wandern nach uploads-trash/
   ├── llm/: Auslesen, Chat und Modell-Liste über Ollama, Anthropic, OpenAI, Gemini
   ├── wishlist/: einmaliges Auslesen nach Stern, Link oder Erweiterung (setzt nach Neustart fort)
   ├── cutout/: Freistellen über einen Python-Arbeiter (ONNX Runtime, CUDA oder CPU)
   ├── prices/: Weidian-Preise und EZB-Kurs (feste Ziele, keine Weiterleitungen)
   ├── setup/: Abhängigkeiten prüfen und installieren (winget, pip, Modell mit Prüfsumme, Ollama)
   ├── update/: neueste Version von GitHub prüfen und einspielen (Helfer: scripts/update.js)
   └── drops/: neue Alben der Favoriten
Leinwand-Server (server/web/, nur 127.0.0.1:4216, eigene Herkunft, nur lesend)
   └── yupoo/: Seller-Seiten, Fotos und Gestaltung abrufen, umschreiben und auf der Platte zwischenspeichern
shared/: Passform-Engine, Schema, Migration, Filter, Yupoo-Adressen, Modell-Katalog
Browser-Erweiterung (extension/, Manifest V3, feste ID)
   └── /api/ext/*: offene Seite samt Fotos übergeben, nur auf Klick
```

- **Local-first:** Der Server bindet nur an `127.0.0.1`, prüft Host- und Origin-Header (Schutz vor DNS-Rebinding und CSRF) und startet nur bekannte Browser-Programme.
- **Erweiterung:** Über einen öffentlichen Schlüssel im Manifest hat sie eine feste ID. Der Server nimmt schreibende Anfragen dieser Herkunft nur auf `/api/ext/` an und prüft jedes Bild auf JPEG, PNG oder WebP (höchstens 30, je 4 MB). Die Seite liest sie nur nach einem Klick; Bild-Hosts außerhalb der Shops fragt sie einzeln an. Auf doppel.fit läuft ein eigenes Skript, das nur in einem Frame arbeitet, den Maßarchiv eingebettet hat (Name `massarchiv-doppel:…`): Es meldet die Anzahl der QC-Bilder der ersten Produktseite per `postMessage`, und Maßarchiv nimmt sie nur von `https://doppel.fit` aus genau diesem Frame an. Kam ein Tab über Maßarchivs Link `/item/<shop>/<Nummer>`, merkt sich das Skript den Artikel vor der Weiterleitung und schickt die Anzahl einmal über den Hintergrund der Erweiterung an `/api/ext/doppel`; beim normalen Surfen auf doppel.fit schweigt es.
- **Leinwand:** Yupoo verbietet das Einbetten seiner Seiten. Ein zweiter, nur lesender Server lädt sie deshalb selbst, entfernt Skripte, Handler und Einbettungen, schreibt Links und Fotos um und erlaubt per CSP genau ein kleines Brückenskript. Das iframe läuft in einer Sandbox ohne Zugriff auf die Daten der App. Abgerufen wird nur bei Yupoo-Sellern, `photo.yupoo.com` und `s.yupoo.com`; jede Weiterleitung wird neu geprüft. Klickt man ein Albumfoto an, meldet die Brücke nur Nummer und Lage; die Adresse nimmt die App aus der Foto-Liste, die der Server beim Umschreiben erstellt hat. Für die Bildansicht gibt `/img` Fotos per CORS heraus, aber nur an die App selbst. Der Leinwand-Server antwortet nur mit einem Schlüssel, den die App bei jedem Start neu bekommt; so kann keine fremde Webseite über Ladezeiten ablesen, welche Alben im Cache liegen.
- **Daten:** JSON-Blobs in SQLite, an der Grenze validiert (`shared/schema.js`), mit Schemaversion für Migrationen. Defekte Zeilen werden übersprungen und gemeldet.
- **Offline-fähig:** Schriften liegen im Projekt (Questrial und Geist Mono, beide SIL Open Font License); mit Ollama läuft auch die KI offline.

## Datenschutz

Körpermaße und Fotos sind sensible Daten. Deshalb: keine Cloud-Speicherung, keine Telemetrie, Server nur auf localhost. Datenbank, Fotos und Backups bleiben im Projektordner und sind gitignored. Die Passform-Rechnung und das Freistellen laufen vollständig lokal.

Nur wenn du einen Cloud-Anbieter einrichtest, verlassen Daten den Rechner:

- **Auslesen:** nur die Screenshots, die du einfügst.
- **Stern, Link und Erweiterung:** einmal pro Teil kleine Vorschauen aller Fotos mit Titel und Text, danach Tabellen- und Etikettfoto und, falls Marke oder Name fehlen, das Titelbild.
- **Chat:** deine Fragen, die gelernten Komfortfenster und, falls ein Teil ausgewählt ist, dessen Name, Größe und Rückmeldung.

Mit Ollama bleibt auch das lokal. Beim Teilen lädt Maßarchiv nichts hoch: Die HTML-Datei entsteht auf deinem Rechner, und du verschickst sie selbst. Öffnest du einen Seller oder prüft Maßarchiv die Drops deiner Favoriten, ruft dein Rechner Yupoo ab wie beim normalen Surfen; Yupoo sieht dabei deine IP-Adresse. Seller-Liste, Wunschliste, gespeicherte Fotos und der Yupoo-Cache bleiben lokal. „Preis holen“ und eingefügte Weidian-Links schicken nur die Artikelnummer an Weidian; die Fotos kommen vom Weidian-Bildserver. Kurzlinks verfolgt der Server nur über https und nie zu lokalen oder privaten Adressen. Die Erweiterung schickt nur auf Klick etwas, und nur an Maßarchiv auf deinem Rechner; die Fotos lädt dabei dein Browser. Ob es eine neue Version gibt, fragt Maßarchiv beim Öffnen der Einstellungen bei GitHub ab, ohne Daten von dir mitzuschicken. Den Wechselkurs lädt Maßarchiv bei der EZB, ohne Daten von dir mitzuschicken. doppel.fit lädt dein Browser wie bei einem normalen Besuch, eingebettet ohne Referrer; Maßarchiv selbst schickt doppel.fit nichts. Die Bildanzahl liest die Erweiterung aus der angezeigten Seite und schickt nur Shop, Artikelnummer und Anzahl an Maßarchiv auf deinem Rechner. Das Versand-Fenster zeigt die Seite des Agenten direkt in deinem Browser, wie ein normaler Besuch; Maßarchiv schickt dem Agenten nichts, Gewicht und Maße überträgst du selbst. Der Server prüft vorher nur, ob sich die festen Rechner-Adressen einbetten lassen. Der Installer lädt nur aus festen Quellen: winget, PyPI, das Modell von GitHub (mit Prüfsumme) und Ollama.

## Lizenz

[MIT](LICENSE). Die Schriften Questrial und Geist Mono stehen unter der SIL Open Font License 1.1 (`src/assets/fonts/questrial/OFL.txt`, `extension/fonts/`).

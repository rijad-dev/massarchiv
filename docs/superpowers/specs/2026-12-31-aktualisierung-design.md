# Aktualisierung: neueste Version von GitHub einspielen

**Warum:** Maßarchiv ohne Terminal aktuell halten, mit einem Klick in den Einstellungen.

**Was „neueste Version“ heißt:** der Stand von `main` auf GitHub. Es gibt keine Releases, die Versionsnummer steht fest auf 2.0.0.

## In den Einstellungen
- Abschnitt „Aktualisierung“: installierter Stand mit Datum, neue Änderungen mit Titel, „Jetzt aktualisieren“, „Erneut prüfen“.
- Geprüft wird beim Öffnen der Einstellungen und per Knopf. An GitHub gehen keine Daten des Nutzers.
- Der Fortschritt ist die ganze Zeit sichtbar, auch während Maßarchiv neu startet. Danach lädt die Seite selbst neu.

## Ablauf
1. Datenbank sichern und den neuen Stand holen.
2. Neuen Stand einspielen, Pakete nur bei Bedarf installieren, Oberfläche neu bauen.
3. Neu starten und prüfen, ob die neue Version antwortet.

Geht etwas schief, kommt die alte Version zurück und startet wieder, mit einer Meldung, woran es lag.

## Grenzen
- Garderobe, Fotos, Sicherungen und `private/` bleiben unberührt.
- Eigene Änderungen am Code oder eigene Commits: Abbruch, bevor etwas passiert. Ausnahme ist `package-lock.json`, die `npm install` selbst umschreibt.
- Setzt einen Ordner aus `git clone` voraus. Beim entpackten ZIP steht dort der Download-Link.
- Den Knopf selbst gibt es erst nach einer letzten Aktualisierung von Hand.
- „Teilen“ (Pull Request #2) kommt im selben Pull Request mit.

## Ansätze
- **Einspielen per Git (gewählt):** ein Klick, lädt nur Unterschiede, sicher zurückzunehmen. Braucht Git, das nach der Anleitung ohnehin da ist.
- **Nur ZIP herunterladen:** einfacher, aber Entpacken, Neubau und Neustart blieben beim Nutzer.
- **ZIP selbst einspielen:** ginge ohne Git, macht aber einen geklonten Ordner unsauber und erkennt eigene Änderungen nicht.

## Offen für die Umsetzung
Der laufende Server kann sich unter Windows nicht selbst ersetzen (gesperrte SQLite-Datei). Ein eigener Prozess übernimmt nach dem Beenden und beantwortet solange die Fortschrittsabfragen auf demselben Port.

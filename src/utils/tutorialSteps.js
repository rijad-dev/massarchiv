// Inhalte der Einführungs-Tour. Reine Daten — dadurch ohne DOM testbar und
// unabhängig von der Darstellung (siehe components/Tutorial.jsx).
//
// Ein Schritt:
//   id      eindeutig, wird auch für den Fortschritt verwendet
//   section Überschrift der Gruppe (im Panel angezeigt)
//   tab     Tab, der vor dem Schritt aktiviert wird (optional)
//   target  Wert eines data-tour-Attributs im UI. Fehlt das Element (z. B. keine
//           Karten in einer noch leeren Garderobe), wird der Schritt zentriert
//           ohne Spotlight gezeigt — nie ein Fehler.
//   title   kurze Überschrift
//   body    Erklärung in einem bis zwei Sätzen

export const TUTORIAL_TABS = ['wardrobe', 'analyze', 'history', 'trash'];

export const TUTORIAL_SECTIONS = [
  'Willkommen',
  'Kopfzeile',
  'Bereiche',
  'Garderobe',
  'Neues Produkt prüfen',
  'Verlauf',
  'Papierkorb',
  'Einstellungen',
  'Fertig',
];

export const TUTORIAL_STEPS = [
  // --- Willkommen ----------------------------------------------------------
  {
    id: 'welcome',
    section: 'Willkommen',
    tab: 'wardrobe',
    target: null,
    title: 'Willkommen im Maßarchiv',
    body: 'Diese kurze Tour erklärt jeden Bereich und jeden Button. Weiter geht es mit „Weiter" oder der Pfeiltaste →, zurück mit ←. Mit Esc kannst du jederzeit abbrechen und die Tour später in den Einstellungen erneut starten.',
  },
  {
    id: 'idea',
    section: 'Willkommen',
    tab: 'wardrobe',
    target: 'header-title',
    title: 'Die Grundidee',
    body: 'Du erfasst einmal die Kleidung, die du besitzt — mit Maßtabelle und ehrlicher Passform-Rückmeldung. Bei einem neuen Produkt vergleicht die KI dessen Größentabelle mit diesem Archiv und empfiehlt dir die passende Größe.',
  },

  // --- Kopfzeile -----------------------------------------------------------
  {
    id: 'header-profile',
    section: 'Kopfzeile',
    tab: 'wardrobe',
    target: 'profile-button',
    title: 'Steckbrief',
    body: 'Hier pflegst du deine Körpermaße: Größe, Gewicht, Brust-, Taillen- und Hüftumfang und mehr. Alles ist optional, macht die Empfehlungen aber deutlich genauer. Die KI kann die Maße auf Wunsch auch aus deiner Garderobe schätzen.',
  },
  {
    id: 'header-settings',
    section: 'Kopfzeile',
    tab: 'wardrobe',
    target: 'settings-button',
    title: 'Einstellungen',
    body: 'Hinter dem Zahnrad liegen KI-Anbieter und Modell, die Browser-Wahl, die Datensicherung und der Neustart dieser Tour. Wir schauen am Ende gemeinsam hinein.',
  },

  // --- Tabs ----------------------------------------------------------------
  {
    id: 'tab-wardrobe',
    section: 'Bereiche',
    tab: 'wardrobe',
    target: 'tab-wardrobe',
    title: 'Garderobe',
    body: 'Dein Archiv: alle Kleidungsstücke, die du besitzt. Die Zahl in Klammern zeigt, wie viele Teile erfasst sind. Das ist die Vergleichsbasis für jede Empfehlung.',
  },
  {
    id: 'tab-analyze',
    section: 'Bereiche',
    tab: 'wardrobe',
    target: 'tab-analyze',
    title: 'Neues Produkt prüfen',
    body: 'Hier gibst du die Größentabelle eines Produkts ein, das du kaufen möchtest — die KI empfiehlt dir daraufhin eine Größe.',
  },
  {
    id: 'tab-history',
    section: 'Bereiche',
    tab: 'wardrobe',
    target: 'tab-history',
    title: 'Verlauf',
    body: 'Jede Analyse wird gespeichert. Im Verlauf kannst du sie nachlesen, erneut prüfen oder das Teil in die Garderobe übernehmen, wenn du es gekauft hast.',
  },
  {
    id: 'tab-trash',
    section: 'Bereiche',
    tab: 'wardrobe',
    target: 'tab-trash',
    title: 'Papierkorb',
    body: 'Gelöschte Kleidungsstücke landen zuerst hier und bleiben 30 Tage wiederherstellbar — ein versehentliches Löschen ist also nie endgültig.',
  },

  // --- Garderobe -----------------------------------------------------------
  {
    id: 'wardrobe-add',
    section: 'Garderobe',
    tab: 'wardrobe',
    target: 'wardrobe-add',
    title: 'Neues Teil hinzufügen',
    body: 'Öffnet das Formular für ein Kleidungsstück: Marke, Produktname, Kategorie, Material, deine Größe, wie es dir passt — und die Größentabelle des Herstellers in Zentimetern.',
  },
  {
    id: 'wardrobe-form',
    section: 'Garderobe',
    tab: 'wardrobe',
    target: 'wardrobe-add',
    title: 'Passform ist das Wichtigste',
    body: 'Im Formular wählst du bei „Passform" ehrlich aus: perfekt, etwas eng, zu weit … Genau diese Rückmeldung braucht die KI später — eine reine Maßtabelle ohne Passform sagt wenig aus.',
  },
  {
    id: 'wardrobe-search',
    section: 'Garderobe',
    tab: 'wardrobe',
    target: 'wardrobe-search',
    title: 'Garderobe durchsuchen',
    body: 'Sucht gleichzeitig in Marke, Modell, Kategorie, Material, Größe und deinen Notizen. Das X rechts leert die Suche wieder.',
  },
  {
    id: 'wardrobe-filter',
    section: 'Garderobe',
    tab: 'wardrobe',
    target: 'wardrobe-filter',
    title: 'Nach Kategorie filtern',
    body: 'Die Chips schränken die Anzeige auf eine Kategorie ein — die Zahl dahinter zeigt, wie viele Teile darin liegen. „Alle" hebt den Filter wieder auf.',
  },
  {
    id: 'wardrobe-sort',
    section: 'Garderobe',
    tab: 'wardrobe',
    target: 'wardrobe-sort',
    title: 'Sortierung',
    body: 'Neueste zuerst, älteste zuerst oder alphabetisch nach Marke und Modell.',
  },
  {
    id: 'wardrobe-cards',
    section: 'Garderobe',
    tab: 'wardrobe',
    target: 'wardrobe-grid',
    title: 'Die Karten',
    body: 'Jede Karte zeigt Foto, Marke, Größe und Passform. Ein Klick öffnet die Detailansicht mit Bildergalerie und kompletter Größentabelle; über die Symbole auf der Karte bearbeitest oder löschst du das Teil.',
  },
  {
    id: 'wardrobe-detail',
    section: 'Garderobe',
    tab: 'wardrobe',
    target: 'wardrobe-grid',
    title: 'Detailansicht',
    body: 'In der Detailansicht blätterst du durch die Fotos, setzt ein Titelbild, fügst weitere Bilder hinzu und öffnest hinterlegte Produkt-Links — die gehen im Browser aus deinen Einstellungen auf.',
  },

  // --- Neues Produkt prüfen ------------------------------------------------
  {
    id: 'analyze-images',
    section: 'Neues Produkt prüfen',
    tab: 'analyze',
    target: 'analyze-images',
    title: 'Foto-Import mit KI',
    body: 'Lade ein Produktfoto und ein Bild der Größentabelle hoch. Die Vision-KI erkennt Marke und Kategorie und liest die Tabelle zellgenau aus — jede Zelle kannst du vor der Übernahme noch korrigieren.',
  },
  {
    id: 'analyze-fields',
    section: 'Neues Produkt prüfen',
    tab: 'analyze',
    target: 'analyze-fields',
    title: 'Produktdaten',
    body: 'Marke, Produktname, Kategorie und Material. Die Kategorie bestimmt, welche Maße abgefragt werden; das Material ist wichtig, weil ein Stretch-Anteil die Passform stark verändert.',
  },
  {
    id: 'analyze-notes',
    section: 'Neues Produkt prüfen',
    tab: 'analyze',
    target: 'analyze-notes',
    title: 'Notizen & Links',
    body: 'Platz für Hinweise wie „fällt klein aus" und für den Shop-Link. Links werden mitgespeichert und lassen sich später aus der Garderobe oder dem Verlauf heraus öffnen.',
  },
  {
    id: 'analyze-chart',
    section: 'Neues Produkt prüfen',
    tab: 'analyze',
    target: 'analyze-chart',
    title: 'Größentabelle des Produkts',
    body: 'Trage die Herstellermaße in Zentimetern ein. Bereiche wie „96-101" sind erlaubt. Über die Plus-Symbole ergänzt du weitere Größen oder Maße, der Zurücksetzen-Knopf stellt die Kategorie-Vorlage wieder her.',
  },
  {
    id: 'analyze-run',
    section: 'Neues Produkt prüfen',
    tab: 'analyze',
    target: 'analyze-run',
    title: 'Größe analysieren',
    body: 'Startet die Analyse. Die KI vergleicht die Tabelle mit deiner Garderobe und deinem Steckbrief. Daneben steht, welches Modell gerade verwendet wird.',
  },
  {
    id: 'analyze-result',
    section: 'Neues Produkt prüfen',
    tab: 'analyze',
    target: 'analyze-result',
    title: 'Das Ergebnis',
    body: 'Rechts erscheinen die empfohlene Größe, eine Konfidenz-Angabe, die Referenzstücke aus deiner Garderobe (anklickbar) und die Begründung. Mit „In Garderobe übernehmen" wandert das Teil direkt in dein Archiv.',
  },

  // --- Verlauf -------------------------------------------------------------
  {
    id: 'history-list',
    section: 'Verlauf',
    tab: 'history',
    target: 'history-list',
    title: 'Alle Analysen',
    body: 'Mehrfach geprüfte Artikel werden zu einem Stapel gebündelt. Pro Eintrag kannst du die Größentabelle aufklappen, ihn in die Garderobe übernehmen, erneut prüfen oder löschen.',
  },
  {
    id: 'history-search',
    section: 'Verlauf',
    tab: 'history',
    target: 'history-search',
    title: 'Verlauf durchsuchen',
    body: 'Sucht in Marke, Modell, Kategorie, Material, Notizen und der empfohlenen Größe.',
  },
  {
    id: 'history-filter',
    section: 'Verlauf',
    tab: 'history',
    target: 'history-filter',
    title: 'Filter und Sortierung',
    body: 'Rechts neben der Suche schränkst du auf eine Kategorie ein und sortierst nach letzter Aktivität, Kategorie oder Marke.',
  },
  {
    id: 'history-clear',
    section: 'Verlauf',
    tab: 'history',
    target: 'history-clear',
    title: 'Verlauf leeren',
    body: 'Löscht alle Analysen auf einmal — mit Sicherheitsabfrage. Deine Garderobe bleibt davon unberührt.',
  },

  // --- Papierkorb ----------------------------------------------------------
  {
    id: 'trash-retention',
    section: 'Papierkorb',
    tab: 'trash',
    target: 'trash-info',
    title: '30 Tage Schonfrist',
    body: 'Jedes gelöschte Teil bleibt hier 30 Tage liegen; die Restlaufzeit steht auf der Karte. Danach wird es automatisch endgültig entfernt.',
  },
  {
    id: 'trash-restore',
    section: 'Papierkorb',
    tab: 'trash',
    target: 'trash-list',
    title: 'Wiederherstellen oder endgültig löschen',
    body: '„Wiederherstellen" legt das Teil samt Fotos zurück in die Garderobe. „Endgültig löschen" entfernt es unwiderruflich — mit Rückfrage.',
  },
  {
    id: 'trash-empty',
    section: 'Papierkorb',
    tab: 'trash',
    target: 'trash-empty-all',
    title: 'Papierkorb leeren',
    body: 'Entfernt alle Objekte im Papierkorb auf einmal. Direkt nach dem Löschen eines Teils bietet dir außerdem eine Meldung unten rechts ein sofortiges „Rückgängig" an.',
  },

  // --- Einstellungen -------------------------------------------------------
  {
    id: 'settings-ai',
    section: 'Einstellungen',
    tab: 'wardrobe',
    target: 'settings-button',
    title: 'KI-Anbieter',
    body: 'In den Einstellungen wählst du zwischen Ollama (lokal, empfohlen — deine Daten bleiben auf dem Rechner) und den Cloud-Anbietern Gemini, Claude und OpenAI. Für Ollama kannst du Text- und Vision-Modell getrennt setzen.',
  },
  {
    id: 'settings-browser',
    section: 'Einstellungen',
    tab: 'wardrobe',
    target: 'settings-button',
    title: 'Browser wählen',
    body: 'Dort legst du fest, welcher Browser das Maßarchiv-Fenster und externe Links öffnet — erkannte Browser stehen im Auswahlfeld, jeder andere lässt sich über Pfad oder Befehl eintragen. Klappt das nicht, springt automatisch der Standardbrowser ein.',
  },
  {
    id: 'settings-backup',
    section: 'Einstellungen',
    tab: 'wardrobe',
    target: 'settings-button',
    title: 'Datensicherung',
    body: 'Export schreibt Garderobe, Verlauf und Steckbrief inklusive Fotos in eine einzelne Datei; Import spielt sie zurück. Der API-Key wird aus Sicherheitsgründen nie mit exportiert.',
  },
  {
    id: 'settings-tutorial',
    section: 'Einstellungen',
    tab: 'wardrobe',
    target: 'settings-button',
    title: 'Tour erneut starten',
    body: 'Ganz unten in den Einstellungen findest du „Tutorial erneut starten" — damit kannst du diese Tour jederzeit wiederholen.',
  },

  // --- Abschluss -----------------------------------------------------------
  {
    id: 'finish',
    section: 'Fertig',
    tab: 'wardrobe',
    target: 'wardrobe-add',
    title: 'Los geht’s',
    body: 'Der beste erste Schritt: ein Kleidungsstück erfassen, das dir perfekt passt. Schon damit kann die KI die erste Empfehlung berechnen.',
  },
];

export default TUTORIAL_STEPS;

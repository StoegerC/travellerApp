# Changelog

Alle wesentlichen Änderungen an diesem Projekt werden hier dokumentiert.
Format basiert auf [Keep a Changelog](https://keepachangelog.com/de/1.0.0/).

---

## [Unreleased]

---

## [3.77.2] – 2027-01-02

### Behoben
- **Abgleich zwischen zwei Geräten** – Werte ohne eigenen Zeitstempel (Attribute, Alter, Strahlung,
  Helden XP, Hintergrund, Kampfzustand, …) kamen am anderen Gerät nie an, und beide überschrieben
  den Server abwechselnd bei jedem Abgleich. Jedes Gerät merkt sich jetzt den zuletzt abgeglichenen
  Stand und übernimmt fremde Änderungen an allem, was es selbst nicht geändert hat. Ändern zwei
  Geräte gleichzeitig denselben Wert, einigen sie sich auf einen davon.
- **Rückgängig bei Cloud-Charakteren** – geänderte oder neu angelegte Einträge kamen nach wenigen
  Sekunden vom Server zurück. Rückgängig und das Wiederherstellen einer Version gelten jetzt als
  neue Änderung und setzen sich auf allen Geräten durch.
- Änderungen ohne Verbindung werden auch dann hochgeladen, wenn die App dazwischen geschlossen war.

---

## [3.77.1] – 2027-01-02

### Behoben
- **Safari lädt die Seite wegen zu viel Speicher neu** – gemessen wuchs ein Tab mit einem 5,6 MB
  großen Charakter in 90 Sekunden auf 2,4 GB. Zwei Ursachen behoben:
  - Beim Ablegen einer Version wurden alle 30 gespeicherten Versionen komplett eingelesen, nur um
    die ältesten zu löschen. Jetzt werden nur noch die Schlüssel gelesen, und die Verlaufsliste
    liest Eintrag für Eintrag.
  - Alte, direkt im Charakter eingebettete Bilder (Porträts, Ausrüstung, Personen, Schiffe) werden
    bei Cloud-Charakteren einmalig als Dateien auf den Server ausgelagert. Ein eingebettetes Bild
    wird erst ersetzt, wenn der Server die Datei vollständig zurückliefert; bei Fehlern bleibt es
    stehen und wird später erneut versucht. Der Testcharakter schrumpft von 5,6 MB auf 0,09 MB.

---

## [3.77.0] – 2027-01-02

### Neu
- **Kauf und Verkauf mit Buchung** (Traveller) – Gegenstände haben ein Feld „Preis“. Beim Anlegen
  zieht „Kaufen für …“ den Betrag vom Guthaben ab, „Nur eintragen“ lässt es unberührt. In den
  Details gibt es „Verkaufen“ (ganz oder Teilmenge), „Nachkaufen“ für Sonstiges und „Magazine
  kaufen“ für Fernkampfwaffen. Die Dialoge zeigen das Guthaben vorher und nachher, jeder Kauf und
  Verkauf ist ein eigener Undo-Schritt.

### Behoben
- **Guthaben nach dem Abgleich** – Buchungen von zwei Geräten wurden zusammengeführt, das
  persönliche Guthaben übernahm aber nur die eigenen. Jetzt zählen alle Buchungen.
- **Negatives Guthaben** – der Kontostand in den Finanzen von Charakter und Schiff zeigt jetzt ein
  Minuszeichen, bisher war er nur rot.

---

## [3.76.0] – 2027-01-02

### Neu
- **Traglast** (Traveller) – der Ausrüstungs-Reiter zählt das Gewicht am Körper zusammen und
  vergleicht es mit STR + END + Athletics (Strength, Endurance). Darüber gibt es DM −2 auf Angriffe
  und auf Proben mit STR, DEX oder END. Sonstiges zählt Gewicht je Stück mal Menge.
- **Lagerort je Gegenstand** (Traveller) – am Körper, Schiff oder Lager, direkt in der Liste
  umstellbar und filterbar. Nur was am Körper ist, zählt zur Traglast. Anlegen holt einen
  Gegenstand an den Körper, Weglegen macht ihn inaktiv.
- **Ladesymbol für Bilder** – solange ein Bild vom Server kommt, steht an seiner Stelle ein drehender
  Ring. Lässt es sich nicht laden (z.B. ohne Verbindung), erscheint ein durchgestrichenes Bildsymbol.

### Behoben
- Munition und Menge waren in den Ausrüstungs-Listen im Dark Mode kaum zu lesen, ihre Knöpfe grellweiß.

---

## [3.75.0] – 2027-01-01

### Neu
- **Modifikatoren zum Antippen** (Traveller) – im Kampf-Reiter Entfernung, Zielen, Laservisier,
  Deckung, liegendes und bewegtes Ziel wählen, der Angriffs-DM rechnet mit. Zielen gilt für den
  nächsten Angriff und entfällt bei Automatikfeuer.
- **Vollautomatik** (Traveller) – Waffen mit Auto würfeln so viele Angriffe wie ihr Auto-Wert und
  verbrauchen das Dreifache an Munition. Jeder Angriff hat seinen eigenen Schadenswurf.
- **Erste Hilfe mit Probe und Heilung** (Traveller) – Medic + EDU + Medikit würfeln oder den Effekt
  eines Mitspielers eintragen. Die geheilten Punkte lassen sich auf STR, DEX und END verteilen.

### Geändert
- Der Hinweis auf bereits geleistete Erste Hilfe gilt bis zum nächsten Treffer statt 10 Minuten (Traveller).

---

## [3.74.0] – 2027-01-01

### Geändert
Regelwerte nach der Explorer's Edition (Apr 2024) abgeglichen, nur Traveller:
- **Schaden enthält jetzt den Effekt des Angriffs** – nach einem Angriffswurf steht der Effekt
  (Ergebnis − 8) dabei und geht in den nächsten Schadenswurf derselben Waffe ein, im Kampf und im
  Gefechtsstand. Im Nahkampf kommt der STR-DM dazu. Raketen bleiben unverändert.
- **Initiative** ist der Effekt einer DEX- oder INT-Probe, der bessere Wert zählt.
- **Treffer einstecken** – was über END hinausgeht, trifft ganz STR oder DEX nach Wahl statt beide
  anteilig. Bewusstlos ist man, sobald STR oder DEX auf 0 fällt.
- **Strahlung** – neue Stufen (ab 151, 301, 501, 801 Rad) mit dauerhaftem END-Verlust. Der Dialog
  zieht den Strahlenschutz der Rüstung ab und nennt die sofortige Wirkung.
- **Sensor Lock** gibt Angriffen DM +2 statt eines Bonuswürfels.
- **Schiffsreparatur** – Engineer + INT oder EDU, minus Schwere des Schadens, +1 je weiterer Runde
  Arbeit am selben System.
- **Reaktionen** (Ausweichen, Parieren) geben je DM −1 auf die Angriffe im nächsten eigenen Zug, bis
  „Zug beendet“ getippt wird. Der Abzug von 2 auf die Initiative entfällt.
- **Bulky** – unter STR 9 zählt die Differenz zwischen STR-DM und +1 als Malus auf jeden Angriff mit
  der Waffe, im Kampf und in der Ausrüstung. Die Rückstoß-Warnung über „Heft“ entfällt.

### Behoben
- **Spezialisierungen** – wer z.B. „Gun Cbt: Slug“ gelernt hat, beherrscht die übrigen der Gruppe
  auf Level 0 statt mit −3 zu würfeln (Ausnahme Profession). Gilt für Proben, Kampf, Gefechtsstand
  und Ausrüstung. Jack-of-All-Trades mildert Ungelernt jetzt auch im Kampf und im Gefechtsstand.

---

## [3.73.0] – 2027-01-01

### Neu
- **Proben direkt aus dem Attribute-Reiter würfeln** (Traveller) – ein Tipp auf einen Skill oder ein
  Attribut öffnet die Probe: Attribut wählen, Modifikator einstellen, 2W6 mit fertiger Summe.
  Ungelernte Skills zählen −3, Jack-of-All-Trades mildert das ab.
- **Eigene Skills umbenennen und löschen** (Traveller) – im Bearbeitungsmodus über das ✎ am Skill.

### Geändert
- **Attribute-Reiter neu aufgeteilt** (Traveller) – Attribute als Kacheln mit großem DM, geschwächte
  Werte sind farbig. Gelernte Skills stehen oben, ungelernte sind eingeklappt und über die Suche
  erreichbar. Die Weiterbildung steht am Tablet daneben.
- Skill-Level werden mit Plus und Minus geändert, „–“ heißt ungelernt (Traveller).
- „+ Training“ ist ohne Bearbeitungsmodus erreichbar, Training lässt sich rückgängig machen (Traveller).
- Wird ein Attributwert geändert, zieht „Aktuell“ mit, solange das Attribut nicht geschwächt ist (Traveller).

### Behoben
- **Skill-Level konnten auf den falschen Skill rutschen**, wenn während des Bearbeitens ein Skill
  vom zweiten Gerät dazukam.
- **Skill-Änderungen von einem anderen Gerät gingen beim Sync verloren** – der Zeitstempel der Skills
  wurde bei jedem Laden verworfen, dadurch gewann immer der lokale Stand.
- „+ Skill“ verwarf gerade getippte Eingaben.
- Ein geleertes Skill-Feld machte den Skill zu Level 0, ein geleertes Attribut sprang auf 6.
- Training abschließen: ein neuer Skill wird jetzt angelegt, ein höheres Level nicht mehr gesenkt,
  und ein leeres Ziel-Level ergibt kein „NaN“ mehr.
- „+ Wochen“ schaltete die ganze App in den Bearbeitungsmodus; „−“ nahm den ganzen letzten Eintrag
  statt einer Woche weg.
- Skill-Maximum rechnet mit 3 × (INT + EDU) statt mit den DMs.
- Am Handy lief die Skill-Liste rechts aus dem Bild; alle Tasten sind mindestens 44 px groß.

---

## [3.72.0] – 2027-01-01

### Neu
- **Ausrüstung per Formular bearbeiten** (Traveller) – ein Tipp auf den Namen öffnet alle Werte
  mit großen Feldern, samt Bild und Beschreibung. „+ Hinzufügen“ ist jederzeit erreichbar, der
  Bearbeitungsmodus wird dafür nicht mehr gebraucht. „Details“ zeigt alle Werte auf einen Blick.
- **Suche über die ganze Ausrüstung** (Traveller) – findet Namen, Traits und Beschreibungen.
- **Menge direkt in der Liste ändern** (Traveller) – Plus und Minus bei „Sonstiges“.
- „Rückgängig“ nimmt An- und Ablegen, Munition und Mengen einzeln zurück.

### Behoben
- Beim Löschen einer Zeile im Bearbeitungsmodus wandern Bild und Beschreibung nicht mehr zum
  nächsten Gegenstand.
- Neue Zeilen bei Fernkampfwaffen und Rüstungen haben wieder die richtigen Spalten.
- „Details“ funktioniert auch bei gerade angelegten Zeilen.
- Beim Anlegen einer neuen Rüstung bleiben nicht mehr zwei nicht stapelbare gleichzeitig aktiv.
- Die Menge 0 bleibt erhalten und springt nicht mehr auf 1.
- Auf dem Handy verrutscht die Ausrüstungsseite nicht mehr seitlich.

---

## [3.71.0] – 2027-01-01

### Neu
- **Treffer einstecken im Kampf-Reiter** – Schaden und AP eingeben, die App zieht den Schutz ab
  und verbucht den Rest auf END, dann auf STR und DEX. Die Verteilung lässt sich ändern, das
  Ergebnis steht vor dem Verbuchen da.
- **Angriff und Schaden direkt an der Waffe würfeln**, mit aufgeschlüsseltem DM. Ein Angriff
  zieht die Munition ab, Waffen mit Auto können auf Feuerstoß umgestellt werden.
- **Waffe im Kampf-Reiter wechseln**, ohne in die Ausrüstung zu gehen.

### Geändert
- Kampf-Reiter neu aufgeteilt: Initiative und Zustand als Leiste oben, links Attribute, Schutz,
  Strahlung und Helden XP, rechts die Waffen. Auf dem Handy sind die Plus-/Minus-Tasten größer.
- „Rückgängig“ nimmt im Kampf-Reiter jede Aktion einzeln zurück.

### Behoben
- Gelöschte Rüstungen und Waffen zählen im Kampf-Reiter nicht mehr mit.
- Gelöschte Ausrüstung kommt nicht mehr von anderen Geräten zurück, nachdem etwas an- oder
  abgelegt wurde.
- Die Initiative wird je Charakter gespeichert und übersteht das Neuladen.
- Munitionsänderungen im Kampf-Reiter gehen beim Abgleich zwischen Geräten nicht mehr verloren.
- Enter in den Dialogen des Gefechtsstands öffnet den Dialog nicht mehr erneut.

---

## [3.70.0] – 2027-01-01

### Neu
- **Raketen mit Flugzeit** im Gefechtsstand – Raketen- und Torpedowerfer starten eine Salve mit
  Anzahl und Flugzeit. Alle sehen den Countdown, beim Einschlag erscheinen die Würfeltasten.
  Die Flugzeit ist ein Vorschlag je Entfernung und lässt sich bei jeder Salve ändern.
- **Gefechtsprotokoll** – Treffer, Würfe, Salven, Entfernung und Schadensstufen der ganzen Crew
  werden mit Runde und Namen mitgeschrieben. Beim Beenden lässt sich das Protokoll ins Journal
  übernehmen: ans Ende der aktiven Session oder als neuer Eintrag.

### Geändert
- **Geteiltes Schiff komplett gemeinsam** – Fracht, Kassenstand, Stammdaten, Notizen, Bilder,
  Anhänge und Mannschaftsliste kommen jetzt bei allen Mitspielern an. Der Kassenstand ergibt
  sich aus den Buchungen, gleichzeitige Buchungen zählen beide.

### Behoben
- Wer das Schiff im Bearbeitungsmodus offen hat, überschreibt keine Änderungen mehr, die
  Mitspieler in der Zwischenzeit gemacht haben.
- Gelöschte oder verkaufte Fracht taucht nicht mehr wieder auf, und beim Bearbeiten wechseln
  keine Angaben mehr zwischen den Zeilen.
- „Rückgängig“ wirkt bei geteilten Schiffen auch für neue Fracht und Buchungen.

---

## [3.69.0] – 2027-01-01

### Neu
- **Gefechtsstand für die ganze Crew** – „Auf Gefechtsstation!“ startet ein Gefecht mit
  Runden und Phasen, das alle Mitspieler am geteilten Schiff gemeinsam sehen:
  - Stationen Pilot, Schütze, Ingenieur, Sensoren und Kapitän mit passenden Würfeltasten.
    Die App springt zur eigenen Station, wenn sie an der Reihe ist.
  - Hilfe des Piloten, Führung und Sensor Lock fließen direkt in den Angriff des Schützen ein.
  - Der Ingenieur sieht nur beschädigte Systeme. Der Schub wird je Runde mitgezählt.
- **Rotes Farbschema** in der ganzen App, solange das Schiff auf Gefechtsstation ist
  (dunkelrot im Dark Mode, hellrot sonst).

### Geändert
- Der Schiffsblock im Kampf-Reiter zeigt nur noch den Kurzstand und führt zum Gefechtsstand.
  Entfernung, Waffen, kritische Treffer, Sensor Lock und DMs werden dort bedient.

### Behoben
- Rumpf, Struktur, Panzerung, Treibstoff und kritische Treffer eines geteilten Schiffs
  kommen jetzt bei allen Mitspielern an. Gleichzeitige Änderungen an verschiedenen Werten
  überschreiben sich nicht mehr.
- „Rückgängig“ nimmt am geteilten Schiff nur eigene Änderungen zurück, nicht die der
  Mitspieler.

---

## [3.68.0] – 2027-01-01

### Neu
- **Gefechtsstand** – neuer Sub-Tab im Schiff-Reiter für den Raumkampf:
  - Schiffszeichnung mit allen Systemen. Beschädigte Systeme färben sich ein, Antippen
    setzt die Schadensstufe.
  - „Treffer einstecken“ zieht die Panzerung ab und verbucht den Rest auf Rumpf und
    Struktur. Fällige kritische Treffer lassen sich direkt auswürfeln.
  - Schütze: fertiger Angriffs-DM je Waffe mit Aufschlüsselung, Würfeltasten für Angriff
    und Schaden, Munition wird beim Angriff abgezogen.
  - Entfernungs-DM sind je Schiff anpassbar.
- Schiffswaffen haben ein Feld „DM“ für den Angriffsbonus der Waffe.

---

## [3.67.1] – 2027-01-01

### Behoben
- **Gelöschte Schiffswaffen** erscheinen nicht mehr im Kampf-Reiter, ebenso wenig ein
  gelöschtes Schiff.
- Beim Löschen einer Schiffswaffe behalten die übrigen Waffen ihre eigenen Merkmale.
  Bisher rutschten diese um eine Zeile weiter.
- Gelöschte Schiffswaffen bleiben auch nach weiterem Speichern als gelöscht vermerkt und
  können beim Abgleich mit anderen Geräten nicht mehr zurückkommen.

---

## [3.67.0] – 2027-01-01

### Geändert
- **Schiffsauswahl in der Überschrift** – das aktive Schiff wird direkt neben „Schiff“
  ausgewählt und lässt sich von jedem Sub-Tab aus wechseln, der gewählte Sub-Tab bleibt
  dabei offen. Auch „＋“ für ein neues Schiff sitzt dort. Freigabe (Geteilt/Privat) und
  Löschen stehen am Ende der Übersicht.

### Behoben
- Offene Eingaben im Bearbeitungsmodus gehen beim Anlegen eines neuen Schiffs und beim
  Umschalten der Freigabe nicht mehr verloren.
- Ein geteiltes Kampagnen-Schiff lässt sich auch dann auswählen, wenn es das einzige ist.

---

## [3.66.1] – 2027-01-01

### Behoben
- **Abgeschnittene Header-Buttons auf dem Smartphone** – unter 768 px zeigen die Buttons
  nur noch Symbole (44 px groß) und passen ab 320 px Breite vollständig in eine Zeile. Der
  Schriftzug entfällt dort, die Versionsnummer steht unter dem Logo. Der Sync-Status
  erscheint als farbiger Punkt am Cloud-Knopf, kurze Meldungen werden unter dem Header
  eingeblendet, statt die Buttons zu verschieben.

---

## [3.66.0] – 2027-01-01

### Geändert
- **Listentabellen auf dem Smartphone als Karten** – bis 640 px Breite erscheint jeder
  Eintrag als Karte (oben Name und Status, darunter die Details) statt als seitlich
  scrollende Tabelle; leere Felder entfallen, UWP und Erstellt sind bei Orten wieder
  sichtbar. Ein Knopf „Filtern & Sortieren“ mit der Zahl aktiver Filter öffnet ein Fenster
  von unten mit allen Spalten. Gilt für Journal, Orte, Quests, Ausrüstung, Schiffswaffen,
  Fracht und Cloud-Charaktere, jeweils im Lesemodus. Tablet und Laptop unverändert.

---

## [3.65.0] – 2027-01-01

### Geändert
- **Orte-Liste übersichtlicher** – neue Spaltenreihenfolge: Kartenverknüpfung, Name, Sektor,
  Status, In-Game-Datum, danach UWP, Kampagne und Erstellt. Mit der Karte verknüpfte Orte
  zeigen in der ersten Spalte ein Ketten-Symbol (statt 🗺) – Antippen springt wie bisher
  auf die Karte. Sektor und Status sind jetzt sortierbar (Status-Sortierung war zuvor
  wirkungslos). Auf dem Smartphone werden UWP und Erstellt ausgeblendet.

### Hinzugefügt
- **Einheitliche Spaltenfilter in allen Listentabellen** – Journal, Orte, Quests, Ausrüstung
  (Nahkampf, Fernkampf, Rüstung, Sonstiges), Schiffswaffen, Fracht und die Liste der
  Cloud-Charaktere haben je Spalte einen Trichter-Knopf: Auswahl (z.B. Sektor, Status, TL)
  oder Textsuche („enthält …“, bei teils leeren Spalten auch „nur ausgefüllt / nur leer“).
  Aktive Filter stehen als entfernbare Chips über der Tabelle und bleiben beim Sortieren
  und Seitenwechsel erhalten. Ausrüstung, Schiffswaffen und Fracht sind dadurch auch
  sortierbar; dort gibt es Filter und Sortierung nur im Lesemodus.
  - Journal: Der Titel-Filter durchsucht auch den Text. Personen, Orte, Quests und Events
    stecken in der Detail-Spalte und lassen sich kombinieren.
  - Quests: Status ist eine eigene Spalte (anfangs auf „Aktiv“ gefiltert); die immer leeren
    Spalten In-Game und Real entfallen.
  - Ersetzt die Suchfelder und Auswahlfelder über Journal, Orte und Quests.
  - Technisch ein gemeinsames Modul (`js/table-filter.js`), über `data-f`-Attribute
    am Spaltenkopf konfiguriert.

---

## [3.64.0] – 2027-01-01

### Hinzugefügt
- **Tastenkürzel für den Bearbeitungsmodus** – `E` wechselt in den Bearbeitungsmodus
  (nur außerhalb von Eingabefeldern und ohne offenen Dialog), `Strg+E` – auf Mac/iPad
  mit Tastatur `⌘E` – beendet ihn samt Speichern und Version, auch direkt aus einem
  Textfeld heraus. Auf Apple-Geräten bleibt `Ctrl+E` frei (dort „ans Zeilenende“).
  Der Bearbeiten-Knopf zeigt das Kürzel als Tooltip.

---

## [3.63.0] – 2026-12-31

### Hinzugefügt
- **Journal: Seitenleiste „In diesem Eintrag“** – auf breiten Bildschirmen (ab 1100 px)
  steht neben dem gelesenen Journal-Eintrag eine Leiste mit allen Personen, Orten und
  Quests, die im Eintrag erwähnt oder getaggt sind (in der Reihenfolge ihres ersten
  Auftretens, Personen mit Porträt, darunter Rolle bzw. Status). Antippen öffnet das
  gewohnte Popover. Die Leiste bleibt beim Scrollen sichtbar und ersetzt dort die
  Zusammenfassung unter dem Text; auf schmaleren Geräten bleibt alles wie bisher.
  Gilt für alle Regelsysteme, Daten bleiben unverändert.

---

## [3.62.0] – 2026-12-31

### Geändert
- **Journal: Logbuch-Ansicht für alle Regelsysteme.** Die mit 3.61.0 eingeführte Leseansicht (Hierarchie, Datums-Stempel, Tagestrenner, Tag-Icons, Linien-Icons in den Tabs, Schalter „Aktive Session") gilt jetzt auch für Delta Green und Universal.
- **Personen: Porträts kleiner, mit Zoom.** Standard sind 4 Porträts pro Zeile (Smartphone: 3), statt bisher 3. Mit „−" und „+" neben der Sortierung lässt sich die Größe zwischen 2 und 8 pro Zeile einstellen (Smartphone bis 5); die Wahl wird pro Gerät gespeichert. Kleine Karten zeigen nur noch den Namen, Rolle und Badges werden ausgeblendet.

---

## [3.61.0] – 2026-12-31

### Geändert
- **Journal: Logbuch-Ansicht (Traveller).** Überarbeitete Leseansicht der Journal-Einträge:
  - Klare Hierarchie: Titel am größten und hellsten (1.9rem), H2 1.3rem, H3 1.05rem gedämpft; keine Trennlinien mehr unter Überschriften, Gliederung über Abstände. Textbreite max. 70 Zeichen, Zeilenhöhe 1.65, unten Platz für den Würfel-Button.
  - Imperiales Datum als Logbuch-Stempel über dem Titel, daneben „Aktiv"-Badge und Spieltermin. Titel und Datum in der technischen Schrift Chakra Petch (lokal eingebunden, offline verfügbar, SIL OFL); Fließtext unverändert.
  - Überschriften, die mit einem imperialen Datum beginnen („## 1106-227 auf Oghma"), werden als Tagestrenner dargestellt. Gespeicherter Text bleibt unverändert.
  - Namens-Tags in Fließtextgröße mit Typ-Icon (Person, Ort, Quest, Journal) zusätzlich zur Farbe.
  - Unter-Tabs mit einfarbigen Linien-Icons (Lucide, lokal, ISC) statt Emojis; bei schmalen Screens horizontal scrollbar statt die Seite zu verbreitern.
  - „Aktiv schalten" ist jetzt ein erkennbarer Schalter „Aktive Session"; der Status erscheint separat als Badge.
  - Kontraste aller Texte und Tags erreichen WCAG AA (hell und dunkel). Delta Green und Universal behalten die bisherige Ansicht.

---

## [3.60.0] – 2026-12-31

### Hinzugefügt
- **Journal: Einfügen-Buttons „+ Person“, „+ Ort“, „+ Quest“** unter allen @-fähigen Textfeldern (Bericht, Personen-/Orts-Beschreibung, Orts-Notizen, Quest-Ziel und -Beschreibung) im Bearbeiten-Modus. Ein Tipp legt den Eintrag an, setzt die Erwähnung an die Cursor-Position (ohne vorherigen Fokus ans Textende) und öffnet das Popover zum Befüllen – wie die Neuanlage per @. Markierter Text wird zum Namen; ohne Markierung steht „Neue Person“ o. ä. markiert im Namensfeld, und der beim Übernehmen eingegebene Name wird in die Erwähnung übernommen. Abbrechen nimmt einen solchen Platzhalter-Eintrag samt Erwähnung wieder zurück.

---

## [3.59.0] – 2026-12-31

### Hinzugefügt
- **Personen: Filter „⭐ Favoriten“ und „● Aktive Session“.** Zwei Schalter über der Personenliste, kombinierbar mit Suche, Beziehung und Ort. „Aktive Session“ zeigt alle Personen, die im aktiven Journal-Eintrag getaggt oder per @ erwähnt sind, und erscheint nur, wenn ein Eintrag aktiv ist. Die Zahlen in Klammern zeigen die Treffer; der Filterzustand bleibt beim Neu-Rendern erhalten.

### Geändert
- **Karte: exakte Hexfelder.** Die Karte läuft jetzt über eine eigene, abgeschottete Kartenseite mit Travellermaps Kartenbibliothek statt über die eingebettete Travellermap-Seite. Markierte Systeme sind echte, gefüllte Hexfelder mit glattem orangem Quest-Rahmen – ohne Treppenkanten und ohne Begrenzung der Anzahl. Overlay ein-/ausschalten und Daten-Änderungen laden die Karte nicht mehr neu, sie bleibt an der aktuellen Stelle. Die Kartenseite läuft mit eigenem Ursprung und hat keinen Zugriff auf Charakter- oder Anmeldedaten.
- **Rückfall mit Update-Hinweis:** Ändert Travellermap seine Kartenbibliothek so, dass die App sie nicht mehr nutzen kann, schaltet die Karte automatisch auf die bisherige eingebettete Seite mit vereinfachten Markierungen um und zeigt „Karte im Ersatzmodus – App-Update nötig“.

---

## [3.58.0] – 2026-12-31

### Geändert
- **Karte: Overlay mit Hexfeldern statt Kreisen.** Eingetragene Systeme werden als halbtransparent gefülltes Hex markiert (grün = besucht, blau = bekannt/Gerücht), Systeme mit offenen Quests bekommen zusätzlich einen orangen Hex-Rahmen. Legende und System-Chips zeigen dieselben Hex-Symbole. Weil Travellermap Overlay-URLs nur bis etwa 2 KB annimmt und Hexe aus Streifen zusammengesetzt werden, kommen bei vielen Systemen die nächstgelegenen zuerst dran (bei Bedarf mit gröberer Stufung); die Leiste weist auf nicht markierte, weiter entfernte Systeme hin.

---

## [3.57.0] – 2026-12-31

### Geändert
- **Bild-Uploads vereinheitlicht:** Schiffsbild, Charakter-Portrait und Personenbild nutzen jetzt denselben Upload-Ablauf wie die Ausrüstungs-Details – sichtbarer Fortschritt über dem Bild, gesperrte Knöpfe während des Uploads, Fehlermeldung direkt am Bild. Statt fester Maße (Schiff 600×450, Portrait 400×533, Person 320 px) gilt die Pixelregel: unverändert bis 1 MB, darüber verkleinert auf höchstens 6 MP (Schiff), 2 MP (Portrait) bzw. 1 MP (Person); PNG bleibt PNG. Beschriftete Aufrisse und Deckpläne bleiben so lesbar.

---

## [3.56.0] – 2026-12-31

### Neu
- **Karte: Overlay für eingetragene Orte und offene Quests** — eingetragene Orte mit Kartenverknüpfung werden auf der Sternenkarte farbig markiert (grün = besucht, blau = bekannt/Gerücht), Systeme mit offenen Quests (aktiv oder Backlog, über die Ortsverknüpfung der Quest) bekommen zusätzlich einen orangen Punkt. Eine Leiste über der Karte zeigt Legende und alle markierten Systeme mit Anzahl offener Quests; Antippen springt zum System und zeigt darunter dessen Orte (mit Status) und offenen Quests — die sich wie im Journal per Antippen im Popover öffnen. Dasselbe Infofeld erscheint auch, wenn man ein eingetragenes System über die Suche findet. Overlay per Schalter ein-/ausschaltbar (pro Gerät gemerkt). Berücksichtigt auch in der Kampagne geteilte Orte und Quests. Technisch: Travellermap ist eine fremde Seite, die App kann nicht hineinzeichnen — die Markierungen sind Kreis-Overlays über die Travellermap-Adresse (`oc=`), Positionen aus Sektor-Koordinaten + Hex berechnet bzw. für über die Sternenkarte angelegte Orte bei Travellermap nachgeschlagen. Einschränkungen: Travellermap kann keine Beschriftungen zeichnen (daher die Leiste), und ein Umschalten bzw. geänderte Orte/Quests laden die Karte an der zuletzt angesteuerten Position neu.

---

## [3.55.0] – 2026-12-31

### Geändert
- **Bild-Upload in Detail-Dialogen ist jetzt sichtbar und schneller** — beim Bild zu einem Ausrüstungsgegenstand (und den Delta-Green-Details) passierte nach der Dateiauswahl bisher scheinbar nichts („Keine Datei ausgewählt"), während im Hintergrund das Originalfoto (iPad: 3–8 MB) über den Tunnel hochlud. Jetzt: die gewählte Datei erscheint sofort abgedunkelt in der Vorschau, darüber „Wird hochgeladen … NN %" mit Fortschrittsbalken und Dateigröße, danach kurz „✓ Bild gespeichert". Verkleinert wird vorher nur, wenn es sich lohnt: Bilder bis 1 MB und bis 6 Megapixel gehen unverändert hoch (Text in Bildern bleibt scharf). Größere werden auf höchstens 6 Megapixel gebracht — gemessen an der Pixelanzahl, nicht an der längsten Kante, damit lange, schmale Bilder nicht unnötig schrumpfen; 6 MP liegt knapp über dem iPad-Pro-Bildschirm und hält den Speicherbedarf beim Anzeigen klein. PNG bleibt dabei PNG, Fotos werden JPEG mit 90 % Qualität (ein 12-MP-Foto mit 3,4 MB wird so zu ~1,7 MB). „Speichern" und die Dateiauswahl sind während des Uploads gesperrt. Das Bild wird nach dem Upload sofort gesichert — ein „Schließen" (auch mitten im Upload) verwirft es nicht mehr. Schlägt der Upload fehl, steht der Grund direkt im Dialog (z.B. lokaler Charakter ohne Cloud-Sync, abgelaufene Anmeldung). Gemeinsamer Baustein `FileSync.attachImageUpload()`.

---

## [3.54.1] – 2026-12-10

### Behoben
- **Hoher Speicherverbrauch durch den Rückgängig-Verlauf** — jedes Speichern (auch jeder reine Tabwechsel ohne Änderung) legte eine vollständige Kopie des Charakters im Arbeitsspeicher ab, bis zu 50 Stück. Bei einem Charakter mit alten, eingebetteten Bildern (5,4 MB) waren das gemessen rund 270 MB — genug, dass Safari auf dem iPad die Seite mit „Diese Webseite wurde neu geladen, weil sie sehr viel Speicher benötigt" neu lädt. Jetzt wird nur noch bei tatsächlicher Änderung eine Kopie angelegt, und der Verlauf ist zusätzlich auf rund 20 MB begrenzt (kleine Charaktere behalten weiterhin 50 Schritte, sehr große nur die letzten paar). Gleicher Testcharakter: 17 MB statt 272 MB. Nebeneffekt: „Rückgängig" muss nach Tabwechseln nicht mehr mehrfach gedrückt werden, bis sich sichtbar etwas tut.

---

## [3.54.0] – 2026-12-02

### Neu
- **Popups und Dialoge lassen sich verschieben** — oben in jedem Popup sitzt jetzt ein Ziehgriff (kleiner Balken), über den es sich mit Finger oder Maus zur Seite schieben lässt, etwa um den Journal-Text unter einem Erwähnungs-Popover weiterzulesen. Gilt für: Erwähnungs-Popover im Journal (Personen/Orte/Quests, auch als Bottom-Sheet am Smartphone), Detail-Dialoge (Ausrüstungs-Merkmale, Schiffs-Notizen wie Krit-Treffer und Waffen-Merkmale, Delta-Green-Details), Finanz-Dialoge (Buchung, Wiederkehrend, Schulden, Abrechnung, Fracht), Training anlegen/abschließen, Werdegang-Term und das Würfel-Widget. Das Popup bleibt dabei immer greifbar im Bildschirm, ein Ziehen über den abgedunkelten Hintergrund schließt es nicht. Dialoge, die ihren Inhalt neu aufbauen (z.B. Notiz Lesen → Bearbeiten, neuer Wurf), bleiben an der verschobenen Stelle. Umgesetzt zentral in `draggable.js` — neue Dialoge mit einer der Panel-Klassen sind automatisch verschiebbar. Nicht verschiebbar sind bewusst die App-Dialoge (Laden, Cloud, Kampagne, Versionen) und die Vollbild-Bildansicht.

### Geändert
- **Orte: neuer Ort startet als „Bekannt" statt „Besucht"** — gilt für „+ Ort" auf der Orte-Seite und das Anlegen aus der Sternenkarte heraus (Tag-Picker, @-Erwähnung und Popover legten schon bisher „Bekannt" an). Das Besuchsdatum ist dabei ausgeblendet und leer; stellt man auf „Besucht" um, wird es wie gewohnt mit dem In-Game-Datum des aktiven Journal-Eintrags vorbelegt.

---

## [3.53.3] – 2026-12-02

### Behoben
- **Journal: per @-Erwähnung angelegte Personen/Orte/Quests gingen bei Cloud-Charakteren verloren** — die Erwähnung stand farbig im Text, Antippen öffnete aber nichts, und auf der Quest-Seite fehlte der Eintrag. Ursache: Über den langsamen Tunnel startete ein zweiter Sync-Push, während der erste noch lief, und bekam vom Server einen Konflikt gegen den eigenen vorherigen Push. Die Konfliktbehandlung ersetzte dabei den Charakter durch ein neues Objekt, ohne im Bearbeitungsmodus neu zu rendern — die @-Autovervollständigung schrieb den neuen Eintrag danach in die veraltete Kopie, der nächste Autosave verwarf ihn. Behoben dreifach: Pushes laufen jetzt streng nacheinander (keine Selbst-Konflikte mehr), ein echter Konflikt (z.B. zweites Gerät) wird in das bestehende Charakter-Objekt gemergt statt es auszutauschen, und die @-Neuanlage schreibt immer in den aktuellen Charakter.
- **Verwaiste Erwähnungen wiederherstellen** — tippt man auf eine @-Erwähnung, deren Eintrag nicht mehr existiert (z.B. durch den obigen Fehler verloren), fragt die App, ob er unter demselben Namen neu angelegt werden soll; Erwähnung und Session-Tags zeigen danach wieder darauf. Bewusst gelöschte Einträge werden dabei nicht wiederbelebt.

---

## [3.53.2] – 2026-12-02

### Behoben
- **Schiff: Schiffsbilder werden nicht mehr abgeschnitten** — der Bildrahmen (fest 4:3) schnitt Bilder mit abweichendem Format zu (`object-fit: cover`), z.B. bei einem langen, schmalen Ship's Boat Bug und Heck oder bei hochformatigen Deckplänen oben und unten. Jetzt wird immer das ganze Bild gezeigt (`object-fit: contain`), die Restfläche in Hintergrundfarbe. Der Rahmen bleibt 4:3, damit die ‹ ›-Navigation beim Blättern nicht springt. Gespeichert war schon immer das ganze Bild — betrifft also auch bereits hochgeladene Bilder.

### Neu
- **Schiff: Bild antippen zum Vergrößern** — öffnet das Schiffsbild in derselben Vollbild-Lightbox wie die Personen-Bilder im Journal. Schließt per Tipp oder Escape.

---

## [3.53.1] – 2026-12-02

### Geändert
- **Log: Überschriften-Linien folgen der Gliederung** — Hauptabschnitte (`#`) haben jetzt die blaue Akzentlinie, Unterabschnitte (`##`) eine dezente graue. Bisher war es umgekehrt, weil `##`-Überschriften versehentlich die blaue Linie der Seitenüberschriften erbten. Gilt im hellen und dunklen Theme und überall, wo Markdown gerendert wird (Journal, Beschreibungen von Personen/Orten/Quests).

---

## [3.53.0] – 2026-12-02

### Neu
- **Journal: Personen-Bild in der Schnellansicht** — das Popover, das beim Tippen auf eine @-Erwähnung oder einen Personen-Tag aufgeht, zeigt jetzt das hinterlegte Bild links neben Name und Rolle (ohne Beschnitt, wie in der Detailansicht). Tipp aufs Bild vergrößert es in der Lightbox; Escape schließt dabei nur die Lightbox, das Popover bleibt offen. Personen ohne Bild sehen aus wie bisher.

---

## [3.52.0] – 2026-08-11

### Neu
- **Schiff: neuer Fracht-Tab** — Frachtraum-Kapazität mit Auslastungsbalken (warnt visuell bei Überladung, blockiert aber nicht), Tabelle mit Bezeichnung/Gewicht/Einkaufspreis/Wert/Gewinn-Verlust sowie den Kennzeichnungen „Heiße Ware" und „Versteckt". Fracht wird entweder über „+ Gekauft" (öffnet ein Formular, bucht automatisch eine Ausgabe in den Schiffsfinanzen) oder „+ Gefunden" (leere Zeile ohne Buchung) angelegt. „Verkaufen" öffnet ein mit dem aktuellen Wert vorausgefülltes Formular und bucht bei Bestätigung eine Einnahme; „Löschen" entfernt einen Eintrag sofort ohne Buchung. Fracht ist wie Waffen Teil des Schiffs-Sync und damit kampagnenweit sichtbar.

---

## [3.51.0] – 2026-08-02

### Neu
- **Delta Green: neuer Kampf-Tab** — Ressourcen (Trefferpunkte/Willenskraft/Sanity/Luck/Breaking Point) inkl. ±-Zähler, aktive Rüstung mit Gesamtschutz, aktive Nahkampf-/Fernkampfwaffe inkl. Werten und ±-Munitionszähler, sowie eine Kurzreferenz der drei kampfrelevanten Fertigkeiten (Ausweichen/Schusswaffen/Nahkampfwaffen). Ressourcen-Zähler teilen sich dieselbe Verdrahtung wie der Werte-Tab (eine Änderung wirkt sofort auf beiden Tabs).

---

## [3.50.2] – 2026-08-01

### Geändert
- **Journal: Bild-Lightbox deutlich größer** — die Vergrößerung füllte bisher höchstens die Originalgröße des hochgeladenen Bildes (max. 320px durch die Upload-Kompression), jetzt füllt sie fast den ganzen Bildschirm.

---

## [3.50.1] – 2026-07-31

### Behoben
- **Ausrüstung: Waffen-Attribut-Auswahl zeigte immer Traveller-Attribute** — unabhängig vom aktiven Regelsystem stand in der Attribut/Skill-Spalte einer Waffe hart MGT2s Liste (STR/DEX/END/INT/EDU/SOZ/PSI), sichtbar z.B. bei Delta-Green-Charakteren. Die Liste kommt jetzt vom aktiven System (neuer Manifest-Schlüssel `characteristicLabels`): MGT2 zeigt weiterhin seine sieben Attribute, Delta Green seine sechs (STR/CON/DEX/INT/POW/CHA), das Universal-Template (keine feste Attributliste) zeigt konsequent nur die „–"-Option.

---

## [3.50.0] – 2026-07-31

### Neu
- **Journal: Personen-Bild anklicken zum Vergrößern** — Klick auf das Bild in der Detailansicht oder der Bearbeitungs-Vorschau zeigt es groß über einer abgedunkelten Fläche, im Original-Seitenverhältnis. Schließt per Klick irgendwo im Bild oder Escape.

---

## [3.49.1] – 2026-07-31

### Behoben
- **Journal: Seitenverhältnis von Personen-Bildern bleibt erhalten** — hochgeladene Bilder wurden bisher auf eine feste Box zugeschnitten (`object-fit: cover`), egal ob Hoch- oder Querformat. Jetzt wird das ganze Bild ohne Beschnitt gezeigt (`object-fit: contain`), bei abweichendem Format mit dezentem Leerraum in der Box-Hintergrundfarbe. Betrifft Detailansicht und Bearbeitungs-Vorschau; der kleine runde Listen-Avatar bleibt bewusst wie gewohnt zugeschnitten.

---

## [3.49.0] – 2026-07-31

### Neu
- **Delta Green: PDF-Export für Agent, Werte und Ausrüstung** — neuer Knopf im Header (🖨 PDF) druckt diese drei Seiten über den nativen Browser-Druckdialog ("Als PDF sichern"), jede auf einer eigenen Seite. Ausrüstung zeigt dabei alle vier Kategorien (Nahkampf/Fernkampf/Rüstung/Sonstiges) statt nur des gerade offenen Sub-Tabs. Nur bei Delta Green sichtbar.

---

## [3.48.1] – 2026-07-31

### Neu
- **Delta Green: Summe der Attributspunkte im Bearbeitungsmodus** — unter der Attribute-Tabelle steht jetzt die Summe aller sechs Attributwerte, live aktualisiert bei jeder Eingabe. Nur im Bearbeitungsmodus sichtbar.

---

## [3.48.0] – 2026-07-28

### Geändert
- **Delta Green: „Störungen" in den Hintergrund-Tab verschoben** — der Block steht jetzt direkt unter „Motivationen und Syndrome" statt im Werte-Tab, da Störungen inhaltlich eher zum psychologischen Profil des Charakters gehören als zu den Spielwerten. Reine Positionsänderung, Datenpfad/-struktur unverändert.

### Neu
- **Delta Green: Hinweistext zum Syndrom-Regelmechanismus** — bei „Motivationen und Syndrome" steht jetzt dezent, dass ein Syndrom entsteht, wenn der Agent seinen Breaking Point überschreitet.

---

## [3.47.0] – 2026-07-27

### Geändert
- **Delta Green: Ressourcen-Maximalwerte wieder frei editierbar** — Trefferpunkte, Willenskraft, Sanity und Breaking Point lassen sich im Bearbeitungsmodus wieder manuell eintragen (z.B. für Verletzungen oder Hausregeln), direkt daneben steht weiterhin der live berechnete Richtwert in Klammern zum Vergleich. Der eingetragene Wert wird dabei nicht mehr automatisch überschrieben.

---

## [3.46.0] – 2026-07-27

### Neu
- **Delta Green: „Motivationen und Syndrome" im Hintergrund-Tab** — neuer Block nach „Favoriten-Kontakte": frei erweiterbare Tabelle mit Spalten SM (Schalter, startet bei „M", im Bearbeitungsmodus zwischen „M"/„S" umschaltbar, im Lesemodus gesperrt), Bezeichnung (Textfeld) und Details. Details öffnet denselben Dialog wie bei der Ausrüstung: Markdown-Text im Bearbeitungsmodus, gerenderte Vorschau im Lesemodus, Bild-Upload über FileSync — bewusst dieselben CSS-Klassen wiederverwendet für exakt gleiches Verhalten/Aussehen. Konzept vorab per Artifact abgestimmt.

---

## [3.45.1] – 2026-07-27

### Behoben
- **Delta Green: Ressourcen-Zähler sprang bei langen Ableitungsregeln (Trefferpunkte, Luck) in die nächste Zeile** — seit die Ressourcen-Spalte neben statt unter den Attributen steht, ist sie schmaler; die Beschriftung schrumpft jetzt und bricht bei Bedarf selbst um, während der ±-Zähler immer auf einer Zeile bleibt. Dabei zusätzlich einen zweiten Fund derselben CSS-Spezifitätsfalle wie zuvor bei den Fertigkeiten behoben: das Luck-Maximalfeld blies sich durch eine globale `input[type="number"]`-Regel auf über 200px statt 60px auf.

---

## [3.45.0] – 2026-07-26

### Geändert
- **Delta Green: Attribute-Layout neu geordnet** — „Charakteristiken" heißt jetzt „Attribute" (Datenpfad unverändert, Bestandsschutz). Die Tabelle ist gedreht: eine Zeile je Attribut statt einer Spalte je Attribut, mit Wert/x5/Beschreibung als Spalten. Ressourcen stehen jetzt rechts neben den Attributen statt darunter (bricht unter ~640px Breite wieder auf Untereinander um). Konzept vorab per Artifact abgestimmt.

---

## [3.44.0] – 2026-07-26

### Neu
- **Delta Green: Fertigkeiten-Suchfeld** — analog zum Traveller-System, immer verfügbar (auch im Lesemodus), blendet nicht passende Fertigkeiten sofort aus statt die Liste neu zu rendern.

---

## [3.43.0] – 2026-07-26

### Neu
- **Delta Green: „Alle Fertigkeiten löschen"-Knopf** — mit Sicherheitsabfrage, entfernt alle aktiven Fertigkeiten auf einmal (nur sichtbar, wenn welche vorhanden sind). Löscht per Tombstone wie das einzelne Löschen, kein harter Datenverlust im Sync.

---

## [3.42.1] – 2026-07-26

### Geändert
- **Delta Green: Basis-Prozentwerte in den Standard-Fertigkeitsnamen** — die 42 vorbefüllten Fertigkeiten tragen jetzt den auf dem offiziellen Charakterbogen abgedruckten Basiswert direkt im Namen (z.B. „Anthropologie (0%)", „Athletik (30%)"), als Gedächtnisstütze. Der eigentliche, editierbare Fertigkeitswert startet weiterhin bei 0.

---

## [3.42.0] – 2026-07-25

### Neu
- **Delta Green: „Standard-Fertigkeiten ergänzen"-Knopf** — für Bestandscharaktere, die vor der Standard-Fertigkeiten-Vorbefüllung angelegt wurden (z.B. bereits vorhandene Charaktere): fügt auf der Werte-Seite nur die noch fehlenden der 42 Standardnamen hinzu (Groß-/Kleinschreibung wird ignoriert), lässt vorhandene Einträge samt Werten unangetastet und legt keine Duplikate an. Zeigt die Anzahl der fehlenden Fertigkeiten im Knopf an und verschwindet, sobald alle vorhanden sind.

---

## [3.41.0] – 2026-07-25

### Neu
- **Delta Green: Standard-Fertigkeiten bei Neuanlage** — neue Charaktere starten jetzt mit 42 Fertigkeiten (Namen vom offiziellen Charakterbogen, bewusst ohne die dort abgedruckten Prozentwerte — jeder Eintrag startet bei 0, wie ein manuell hinzugefügter). Bleibt die freie, erweiterbare Name+Wert-Liste — Fertigkeiten können weiterhin umbenannt, gelöscht oder ergänzt werden. Neuer genereller Kern-Manifest-Vertrag `defaultSkills` (`App._seedDefaultSkills()`), gilt nur für neu angelegte Charaktere, keine rückwirkende Änderung an Bestandscharakteren; MGT2/Universal deklarieren ihn nicht und bleiben unverändert.

---

## [3.40.0] – 2026-07-25

### Geändert
- **Delta Green: Ressourcen-Maximalwerte automatisch berechnet** — Trefferpunkte, Willenskraft, Sanity und Breaking Point werden jetzt direkt aus den Standardformeln eingetragen (kein manuelles Eingabefeld mehr, reine Anzeige wie beim x5-Feld der Charakteristiken), live aktualisiert bei jeder Attribut-Eingabe bzw. bei jeder Änderung des aktuellen Sanity-Werts. Luck bleibt manuell editierbar, da das Regelwerk dafür keine Formel vorsieht (wird gewürfelt).

---

## [3.39.2] – 2026-07-25

### Geändert
- **Delta Green: Fertigkeiten alphabetisch sortiert** — reine Anzeigesortierung (deutsches Locale), die gespeicherte Reihenfolge bleibt unverändert Einfüge-Reihenfolge.

### Behoben
- **Delta Green: „Abbrechen" im Fertigkeiten-Steigern-Dialog machte das Abhaken nicht rückgängig** — die Checkbox blieb unchecked stehen, obwohl der Dialog gerade durch das Abhaken ausgelöst wurde. Jetzt setzt „Abbrechen" das Häkchen wieder (Modell UND Checkbox), der Fertigkeitswert bleibt unverändert.

---

## [3.39.1] – 2026-07-25

### Behoben
- **Delta Green: Fertigkeiten-Dialog löste am falschen Häkchen-Übergang aus** — der Steigern-Dialog öffnete sich beim Ankreuzen statt beim Abhaken. Jetzt: Ankreuzen (Fehlschlag während der Sitzung) speichert direkt ohne Dialog, Abhaken (Auswertung nach der Sitzung) öffnet den Dialog.
- **Delta Green: Fertigkeitsnamen-Feld im Bearbeitungsmodus viel zu schmal** — eine globale Regel `input[type="number"], input[type="text"] { width: 100% }` (Element+Attribut, CSS-Spezifität 0-1-1) war spezifischer als die reinen Klassenselektoren `.dg-skill-name-input`/`.dg-skill-value-input` (0-1-0) und gewann deshalb unabhängig von der Reihenfolge in der Datei — Name- und Wert-Feld in derselben Zeile schrumpften sich dadurch gegenseitig auf unbrauchbare Breiten zusammen. Fix: Selektoren auf `input.dg-skill-name-input`/`input.dg-skill-value-input` (Element+Klasse, jetzt ebenfalls 0-1-1, aber später in der Datei) verschärft, zusätzlich Touch-Höhe auf 44px angehoben.

---

## [3.39.0] – 2026-07-25

### Neu
- **Delta Green: Fertigkeiten-Abschnitt überarbeitet** — dezenter Hinweistext unter der Überschrift ("Mach ein Kreuz, wenn eine Probe fehlschlägt. Addiere nach der Sitzung 1D4 auf jede angekreuzte Fertigkeit, lösche die Kreuze dann."), 3-spaltige Darstellung (Fertigkeiten möglichst gleichmäßig auf die Spalten verteilt), jeder Eintrag als Checkbox + Name + Wert. Die Checkbox ist bewusst in Lese- UND Bearbeitungsmodus aktiv: Ankreuzen öffnet einen Dialog (Zahleneingabe, Default 0, plus 🎲-Button für einen 1D4-Wurf) — „Übernehmen" addiert die Zahl zum Fertigkeitswert und entfernt das Kreuz, „Abbrechen" lässt Kreuz und Wert unverändert. Direktes Abhaken (ohne vorherigen Klick zum Ankreuzen) speichert ohne Dialog. Ersetzt das bisherige generische `CoreWidgets.renderValueList` für Fertigkeiten durch ein bespoke Rendering (Störungen nutzen weiterhin die generische Liste) — das Checkbox-Dialog-Verhalten ist eine zu spezifische Delta-Green-Hausregel für den Kern.

## [3.38.1] – 2026-07-25

### Geändert
- **Delta Green: Attribut-Beschreibungstext zentriert** — sowohl im Bearbeitungs- als auch im Lesemodus.
- **Delta Green: Ressourcen-Namen (Trefferpunkte, Willenskraft, …) besser erkennbar** — eigene, deutlich größere/dunklere Beschriftung statt des wiederverwendeten, für den kompakten Würfel-Stepper gedachten `.stepper-label`. Die Ableitungsformel bleibt bewusst dezent/grau.

---

## [3.38.0] – 2026-07-25

### Neu
- **Delta Green: Charakterdaten- und Werte-Erweiterungen** (User-Wunsch) — vier neue Textfelder auf der Charakterseite (Profession, Nationalität, Schulbildung/Ausbildung als einzeilige Felder wie die übrigen, Äußerliche Beschreibung als dreizeiliges Textfeld — neuer Kern-Feldtyp `textarea` für `metadataExtraFields`). Charakteristiken bekommen zwei abgeleitete Zeilen, bündig unter dem jeweiligen Attribut: ein automatisch berechnetes „x5"-Feld (Attributswert × 5, live bei jeder Eingabe) und ein frei editierbares Beschreibungsfeld je Attribut. Ressourcen zeigen jetzt einen abgeleiteten Richtwert in Klammern plus die kurze Ableitungsregel in Grau (Standard-Delta-Green-Formeln: Trefferpunkte = (STR+CON)/2 aufgerundet, Willenskraft = POW, Sanity = 99−POW, Breaking Point = aktuelle Sanity−POW; Luck nur mit Hinweistext, da laut Regelwerk gewürfelt statt hergeleitet) — reine Anzeigehilfe, der tatsächliche Maximalwert bleibt weiterhin frei editierbar.

### Behoben
- **Kritischer Datenverlust bei `metadataExtraFields`**: `character.metadata` wurde bei jeder Neukonstruktion (also bei jedem Laden/Reload) komplett aus einer festen Feldliste neu zusammengesetzt — jeder Schlüssel, der nicht explizit in dieser Liste stand, verschwand dabei stillschweigend. Betraf jedes über `metadataExtraFields` deklarierte Feld außer dem einzigen bisher existierenden Spezialfall `heroXp` (der separat hart verdrahtet ist) — bis jetzt nie aufgefallen, weil kein System zuvor ein zweites solches Feld hatte. Erstmals ausgelöst durch die neuen Delta-Green-Felder oben. Fix: `...data.metadata` wird jetzt zuerst gespreadet, die bekannten Felder überschreiben ihn gezielt danach (Reihenfolge). MGT2 unverändert (heroXp-Roundtrip separat verifiziert).

---

## [3.37.0] – 2026-07-24

### Neu
- **Delta Green: Störungen (Disorders)** — vierter Block auf der Werte-Seite, wie die Fertigkeiten eine freie Name+Wert-Liste (`CoreWidgets.renderValueList`) unter `character.systemData.disorders`; das Wert-Feld trägt hier Auslöser/Notiz statt eines Prozentwerts. `mergeSpec` um `systemData.disorders` ergänzt (granularer Merge wie bei den Fertigkeiten). Damit ist der Delta-Green-Integrationsplan (Phasen A–F) vollständig abgeschlossen — Bindungswerte zu Personen liefen dank des generischen `entityExtraFields`-Mechanismus bereits ohne zusätzlichen Code.

---

## [3.36.0] – 2026-07-24

### Neu
- **Delta Green als drittes Regelsystem (Grundgerüst)** — `systems/delta-green/`: Manifest (id `delta-green`, Banner 🕵️, Labels „Operation(en)"/„Einsatzbericht(e)"/„Wohnort"), natives Datumsfeld statt Imperialkalender, Werte-Seite mit Charakteristiken (STR/CON/DEX/INT/POW/CHA), Ressourcen-Zählern (Trefferpunkte/Willenskraft/Sanity + Breaking Point/Luck, über `CoreWidgets.attachCounter` — zweite unabhängige Erprobung des Widgets nach `combat.js`) und einer freien Fertigkeiten-Liste (`CoreWidgets.renderValueList`, wie beim Universal-Template — bewusst kein fester Skill-Katalog aus dem Regelwerk, um dessen geschütztes Fertigkeitsverzeichnis nicht zu übernehmen). Hintergrund-Tab ist ein dünner Wrapper um den Kern-Baustein `CareerBackground` (keine Karriere-Timeline, Delta-Green-Agenten starten fertig rekrutiert). Bindungswert zu Personen (`entityExtraFields.persons.bondScore`, 0–10) erscheint automatisch im bestehenden Personen-Formular. Maximalwerte der Ressourcen bewusst NICHT aus den Charakteristiken hergeleitet (kein eingebautes Formel-Wissen über ein fremdes Regelwerk) — reine manuelle Eingabe wie auf dem gedruckten Bogen. Weitere Phasen (Disorders, abschließende Verifikation) folgen.

### Behoben
- **Datenverlust beim Kombinieren von Struktur-Änderung und offenen Feldern**: auf der neuen Delta-Green-Werte-Seite wurden Charakteristiken/Maximalwerte nur beim Seitenwechsel gespeichert — ein Klick auf „+ Fertigkeit" währenddessen hat die ganze Seite neu gerendert und dabei noch nicht gespeicherte Eingaben in diesen Feldern verworfen. Behoben nach demselben Muster wie `career-background.js`: eigener Blur-Listener pro Feld speichert direkt ins Modell.

---

## [3.35.0] – 2026-07-24

### Geändert
- **„Heimatplanet"-Label über den `labels`-Vertrag konfigurierbar** (zweiter Fund aus der Delta-Green-Planung, Feld-Audit F3 nachgeholt) — `App._label('homeworld')` statt hart verdrahtetem Text in `metadata.js` (Lese- und Bearbeitungsmodus). Fallback ohne Manifest-Angabe bleibt „Heimatplanet" (MGT2 unverändert); ein Gegenwarts-System wie Delta Green kann es künftig z. B. auf „Wohnort" umbenennen.

---

## [3.34.0] – 2026-07-23

### Behoben
- **Kritischer Datenverlust-Fund aus der Delta-Green-Planung**: `App._backgroundPath()`/`_keyEventsPath()` fielen ohne eigene Manifest-Angabe auf die blanken Top-Level-Feldnamen `background`/`keyEvents` zurück statt auf `systemData.background`/`systemData.keyEvents`. Da diese Felder weder in `Character._KNOWN_KEYS` noch im Konstruktions-Passthrough stehen, wurde jede Eingabe in Hintergrund & Persönlichkeit/Prägenden Ereignissen bei einem künftigen System ohne eigenen Pfad-Override beim nächsten Speichern stillschweigend verworfen — derselbe Fehler wie der `systemData`-Bug aus Phase 4, nur bisher nie ausgelöst, weil Universal (das einzige bisherige neue System) keinen Werdegang-Tab hat. MGT2 ist unberührt (überschreibt seine Pfade ohnehin explizit auf `career.background`/`career.keyEvents`).

---

## [3.33.0] – 2026-07-22

### Geändert
- **Schiffs-Portrait deutlich größer** — statt fest 120×90px jetzt responsiv bis 400px, ähnlich groß wie das Charakter-Portrait (Seitenverhältnis bewusst 4:3 statt 3:4, passend für ein Schiffsfoto). Navigationspfeile und Bildzähler wurden proportional mitvergrößert (Touch-Target 44px). Die Spalten (Bild/Felder) stapeln sich jetzt auf schmalen Bildschirmen statt sich gegenseitig zu quetschen.

---

## [3.32.0] – 2026-07-22

### Neu
- **Würfel-Widget** — ein jederzeit erreichbarer 🎲-Button (unten rechts, über allen Tabs sichtbar) öffnet ein Würfel-Panel: Eingabe per Stepper (Anzahl · Seiten · Modifikator) oder Direkteingabe der Notation (`2D6+3`), ein „Würfeln"-Button mit kurzer Schüttel-Animation (respektiert `prefers-reduced-motion`), und eine Historie der letzten 5 Würfe (antippbar zum erneuten Laden). Letzte Eingabe und Verlauf sind pro Charakter gespeichert (`localStorage`, bewusst nicht im Charakter-Datenmodell — ein Wurf ist ein flüchtiges Tischereignis, kein sync-würdiger Blattinhalt). Standard-Notation kommt aus dem Manifest des aktiven Regelsystems (`diceDefault`, MGT2: „2D6"), mit Kern-Fallback für Systeme ohne eigene Angabe. `DiceRoller.openWith(notation)` ist als Hook für eine spätere Schadenswurf-Integration aus der Ausrüstung vorbereitet, aber noch nicht angebunden.

---

## [3.31.0] – 2026-07-22

### Neu
- **App-Kopfzeile zeigt jetzt Logo + Markenname des aktiven Regelsystems** statt fest "Traveller" — neuer Manifest-Schlüssel `banner: { label, icon }` (MGT2: die bisherige Kompassrosen-Grafik als SVG, Universal: ein einfaches 🎲-Emoji als Kopiervorlage für künftige Systeme). Wechselt automatisch bei Charakteranlage/-wechsel (`App._banner()`/`_updateHeaderBanner()`); ein Charakter mit unbekannter System-Kennung (siehe Unbekannt-Regel) zeigt statt eines falsch zugeordneten Logos neutral „Unbekannt" + ❓.

---

## [3.30.0] – 2026-07-22

### Geändert
- **combat.js auf die Kern-Zähler-Bibliothek umgestellt** — die Attribut-Karten (STR/DEX/END), der Helden-XP-Zähler sowie die transienten EW-DM/Taktik-DM-Zähler im Schiffskampf-Block nutzen jetzt `CoreWidgets.attachCounter()` statt vierfach duplizierter Klick-Verdrahtung. Reine Aufräum-Maßnahme ohne Verhaltensänderung — Markup, CSS und Klemmgrenzen bleiben exakt wie zuvor, nur die JS-Logik ist jetzt geteilt. Munitions-Zähler (Mehrfach-Dekrement, Nachladen) und der Trainings-Fortschritt (öffnet ein Modal, keine einfache ±1-Logik) passen nicht ins Zähler-Muster und bleiben bewusst System-Code.

---

## [3.29.0] – 2026-07-22

### Neu
- **Multi-System-Umbau, Phase 5 (letzte Plan-Phase): Kampagnen systemrein** — eine Kampagne übernimmt beim Erstellen einmalig das Regelsystem ihres Gründungscharakters (neue `system`-Spalte in der `campaigns`-Tabelle, wie bei Charakteren aus dem JSON-Blob extrahiert) und behält es dauerhaft. Beitritt mit einem Charakter eines anderen Systems lehnt der Server jetzt mit `409` ab (`PUT /campaign/:id/join`); der Beitritts-Dialog graut passend dazu Kampagnen anderer Systeme aus (mit Systemnamen als Hinweis) statt sie kommentarlos verschwinden zu lassen.
- **Generisches Kampagnen-Erweiterungs-API** (`GET`/`PUT /campaign/:id/ext/:key`, `CampaignSync.getExt`/`updateExt`) — ein künftiges System mit geteilten Kampagnen-Inhalten (z. B. gemeinsame Beweisstücke) braucht dafür keine eigene Backend-Route mehr, sondern nutzt denselben generischen Array-Merge (nach `id`/`updatedAt`, Tombstones), den `updateCampaignNotes` schon für den Kern-Teil (Journal/Personen/Orte/Quests) nutzt. MGT2s Schiffe bleiben aus Bestandsschutz-Gründen auf ihrer eigenen `/ships`-Route.

Damit sind alle fünf Phasen des Multi-System-Umbaus abgeschlossen (siehe Todo.txt CHARAKTERVERWALTUNG und `frontend/js/systems/README.md`). Phase 6 (freiwillige MGT2-Migration nach `systemData`) bleibt optional, nur bei tatsächlichem Bedarf.

---

## [3.28.0] – 2026-07-22

### Neu
- **Multi-System-Umbau, Phase 4: Universal-Template als Beweis** — ein zweites, echtes registriertes Regelsystem (`systems/universal/`), bewusst ohne konkretes Regelwerk: nur die Kern-Tabs Charakter/Werte/Ausrüstung/Log, eine generische „Werte"-Seite mit frei anlegbaren Attribut- und Fertigkeiten-Listen (Name+Wert), neutrale Währung, kein Kalender/Zusatzfelder/Schiff/Karte. Dient zugleich als Kopiervorlage für künftige konkrete Systeme.
  - Neue Kern-Widget-Bibliothek `core-widgets.js` (`CoreWidgets.renderValueList`/`attachValueList`) — eine editierbare Name+Wert-Liste, aus der die Werte-Seite komponiert statt eigene Zeilen-Logik zu bauen. Bewusst erst jetzt gebaut (nicht schon in Phase 2), da ohne einen zweiten echten Verwendungsfall die API nur geraten gewesen wäre; Zähler/Tracker folgen bei tatsächlichem Bedarf.
  - `character.systemData` ist jetzt ein bekanntes Character-Feld (nicht mehr nur Passthrough) — nötig, damit ein frisch angelegter Charakter eines neuen Systems seine Daten dort ablegen kann, ohne dass sie beim nächsten Speichern verschwinden.
  - Kleiner Begleitfix: `finances.js` zeigt bei einem System ohne Währung (wie Universal) den reinen Betrag statt eines führenden Leerzeichens vor der Zahl.

### Geändert
- **`sync-merge.js`-Vertrag erstmals mit einem echten zweiten System erprobt**: `mergeSpec.arrays` kann jetzt nachweislich auch Pfade unterhalb von `systemData` granular mergen (Challenge-Fund T2), nicht nur MGT2s flache Felder — neuer Regressionstest mit zwei simulierten Geräten, die unterschiedliche Attribute/Fertigkeiten anlegen.

---

## [3.27.0] – 2026-07-22

### Neu
- **Multi-System-Umbau, Phase 3: Mehrsystem-Betrieb** — die drei Berührungspunkte des Nutzers mit dem Regelsystem sind jetzt system-bewusst:
  - **Neuanlage**: Der „Neuer Charakter"-Dialog zeigt einen Systemwahl-Schritt, sobald mehr als ein System registriert ist (dynamisch aus `SystemRegistry.list()`, mit „Zurück"). Bei genau einem System (heute: MGT2) bleibt der Ablauf unverändert.
  - **Cloud-Charakterliste**: statt einer flachen Liste jetzt eine sortierbare Tabelle mit den Spalten Name und System (Klick auf Spaltenkopf sortiert, wie bei den Journal-Tabellen). `GET /chars` liefert dafür das `system`-Feld mit — der Server extrahiert es wie den Namen aus dem JSON-Blob (neue `system`-Spalte in der `characters`-Tabelle), ohne die Kennung selbst zu verstehen.
  - **Charakterwechsel**: der Charakter-Selector zeigt eine System-Kennzeichnung, sobald die lokalen Charaktere mehr als ein System umfassen. Der Wechsel baut die Tab-Leiste neu aus dem Manifest des Zielcharakters auf; existiert die gerade offene Seite dort nicht, landet man auf dem Charakter-Tab. Dafür läuft die Tab-Navigation jetzt über Event-Delegation auf dem Container statt über Listener an den einzelnen (bei einem Systemwechsel neu erzeugten) Buttons.
  - **Unbekannt-Regel**: ein Charakter mit einer System-Kennung, die diese Installation nicht registriert hat (Import aus neuerer Version, Sync von einem Gerät mit einem hier fehlenden System), wird strikt schreibgeschützt mit einem Hinweisbanner und nur den drei Kern-Tabs (Charakter/Ausrüstung/Log) angezeigt, statt MGT2-Tabs über fremde Regeldaten zu legen.

---

## [3.26.0] – 2026-07-22

### Geändert
- **Multi-System-Umbau, Phase 2 (Feld-Audit F1): career.js aufgeteilt** — die Karriere-Timeline (Dienst, Rang, Benefits, Musterung) ist MGT2-Regelwerk und bleibt in `systems/mgt2/pages/career.js`. Prägende Ereignisse, Hintergrund & Persönlichkeit (Aussehen/Persönlichkeit/Ziele/Motivation/Geheimnisse/Zitate) und Favoriten-Kontakte sind spielunabhängig und wandern in den neuen Kern-Baustein `pages/career-background.js` (`CareerBackground`, nach dem Muster von `NotesChronicle`: eigenständiges Objekt, explizit aus der System-Seite eingebunden, mit einer vom Aufrufer übergebenen `rerender`-Funktion statt fest verdrahteter Container-Id). Datenpfad bleibt für MGT2 unverändert `character.career.background`/`character.career.keyEvents` (Bestandsschutz) — neue Systeme ohne eigene Manifest-Angabe bekommen die Kern-Felder `character.background`/`character.keyEvents`. Neue Manifest-Schlüssel `backgroundPath`/`keyEventsPath`, neue App-Zugriffe `App._backgroundPath()`/`App._keyEventsPath()`. Reine Umbau-Maßnahme ohne Verhaltensänderung.

---

## [3.25.0] – 2026-07-21

### Geändert
- **Multi-System-Umbau, Phase 2f: `mergeSpec`-Vertrag** — `SyncMerge.mergeCharacter()` kannte bisher MGT2-Feldnamen hart (Skills-Merge nach „name", Training/Career-Termine/-Ereignisse, Schiffe mit Waffen-/Finanz-Sub-Merge). Kern-Arrays (Log-Paket, Finanzen, Ausrüstung) werden weiterhin immer gemergt — die MGT2-spezifischen Arrays kommen jetzt über einen `mergeSpec`, den `app.js` explizit aus dem aktiven Manifest übergibt (`arrays: { "pfad": true|"key" }` für einfache Key-Merges, `ships: true` für den bestehenden rekursiven Schiffs-Merge mit Waffen-/Finanz-Sub-Feldern). `sync-merge.js` selbst bleibt dadurch reines, umgebungsunabhängiges Plain-JS ohne Browser-Globals — wichtig, weil das Backend dieselbe Datei per `require()` für den Kampagnen-Merge nutzt (unverändert, nur die generischen Helfer). Eine subtile Falle beim Bauen des generischen Pfad-Mechanismus: Zwei mergeSpec-Einträge mit gemeinsamem Präfix (`career.terms` und `career.keyEvents`) dürfen das Zwischenobjekt `career` nur einmal pro Merge-Lauf neu aufbauen, sonst überschreibt der zweite Eintrag das Ergebnis des ersten — dagegen jetzt eine dedizierte Absicherung samt Regressionstest. 46 statt 42 Backend-Tests (4 neue Fälle, u.a. genau dieses Präfix-Szenario mit echten Zwei-Geräte-Daten). Verhalten für MGT2-Bestandscharaktere unverändert.

---

## [3.24.0] – 2026-07-21

### Geändert
- **Multi-System-Umbau, Phase 2e: `labels`-Vertrag für Quest/Session** — die Begriffe „Quest" und „Session" waren an rund zwanzig sichtbaren Textstellen im Kern-Log fest verdrahtet (Tab-Beschriftungen, Buttons, Platzhalter, Zwischenüberschriften, Popover-Link, @-Autocomplete-Badges/-Filterchips) — reines MGT2-Vokabular, ein künftiges System nennt es anders (z.B. „Operation"/„Einsatzbericht"). Neu: `App._label(key)` liest `quest`/`quests`/`session`/`sessions` aus dem Manifest, mit den MGT2-Begriffen als Fallback. Bewusst **nicht** angetastet: interne IDs, CSS-Klassen und Datenfeldnamen (`notes.sessions`, `notes.quests`, `#addQuestBtn`, `.session-link` usw.) — die sind Implementierungsdetail, kein UI-Text, und bleiben aus Bestandsschutz-Gründen unverändert. „Log" und „Journal" (die übergeordneten Seiten-/Abschnittstitel) bleiben ebenfalls fest, da sie genrefrei genug sind, um für jedes System zu funktionieren.

---

## [3.23.0] – 2026-07-21

### Geändert
- **Multi-System-Umbau, Phase 2d: `currency`- und `financeCategories`-Vertrag** — die Währung „Cr" und die Transaktions-Kategorien (Sold/Ausrüstung/Schiff/Handel/Sonstiges) waren an neun Stellen im Kern verdrahtet, inklusive zweier automatischer Buchungen (Schuldenrate → hart „ship", Abrechnung wiederkehrender Posten → hart „other") — Feld-Audit Fund F5. Neu: `App._currency()`, `App._financeCategories()`, `App._categoryMeta()`, `App._defaultDebtCategory()`/`_defaultSettleCategory()` lesen das aus dem Manifest; Kontostand, Transaktions-/Wiederkehrend-/Schulden-Formulare, die Kategorien-Badges im Log und die Filterleiste (`finances.js`), die Munitionskosten-Spalte (`equipment.js`) sowie die Belohnungs-Placeholder in Quest-Formular und -Popover nutzen jetzt alle denselben Vertrag statt eigener „Cr"-Strings. Eine bewusst erhaltene Feinheit: Zwischen Währung und Betrag steht weiterhin ein geschütztes Leerzeichen (U+00A0) statt eines normalen — verhindert einen Zeilenumbruch mitten im Betrag. CSS-Klassen der Kategorie-Badges (`cat-sold` usw.) werden deklarativ aus dem Kategorie-Key abgeleitet. Verhalten und Optik für MGT2 unverändert.

---

## [3.22.0] – 2026-07-21

### Geändert
- **Multi-System-Umbau, Phase 2c: `metadataExtraFields`- und `ageRange`-Vertrag** — Helden XP war ein MGT2-Hausregel-Feld fest verdrahtet auf der Kern-Charakterseite (Feld-Audit Fund F4), die Altersgrenzen 18–120 im selben Formular eine unausgesprochene MGT2-Annahme (Fund F3). Neu: `App._metadataExtraFields()`/`_renderMetadataExtraFields()`/`_renderMetadataExtraFieldsView()`/`_readMetadataExtraFields()` sowie `App._ageRange()` lesen beides aus dem Manifest; der generische Feld-Renderer (`_renderExtraFieldHtml`) ist jetzt der gemeinsame Baustein für Entitäts- **und** Metadata-Zusatzfelder (neu: Typ `number` mit min/max/step, inkl. serverseitigem Clamping ungültiger Werte beim Speichern). Das MGT2-Manifest deklariert `metadataExtraFields: [{ key: 'heroXp', … }]` und `ageRange: [18, 120]`; `character.metadata.heroXp` bleibt aus Bestandsschutz-Gründen unverändert an seinem Platz, der direkt editierbare Zähler im Kampf-Tab (reiner MGT2-Code) liest/schreibt weiterhin genau dasselbe Feld. Verhalten und Optik für MGT2 unverändert.

---

## [3.21.0] – 2026-07-21

### Geändert
- **Multi-System-Umbau, Phase 2b: Zusatzfelder-Vertrag (`entityExtraFields`)** — die Rassen-Auswahl im Personen-Formular war Traveller-Inventar mitten im Kern-Log (Feld-Audit Fund F2). Neu: `App._entityExtraFields()`/`_renderExtraFields()`/`_readExtraFields()`/`_extraFieldDefaults()`/`_nonDefaultExtraFields()` rendern, lesen und befüllen deklarativ definierte Zusatzfelder pro Log-Entitätstyp (Personen/Orte/Quests), ohne die Feldliste zu kennen. Das Notes-Detailformular, das Erwähnungs-Popover, die Tag-Picker-Schnellanlage und das @-Autocomplete nutzen jetzt alle denselben Vertrag statt eigener Rassen-Listen; Popover-Felder laufen unter einem eigenen `mp-extra-`-Präfix, damit gleichzeitig offene Formulare nie dieselbe Feld-id doppelt vergeben. MGT2 registriert seine Rassenliste (`persons: [{ key: 'race', … }]`) im Manifest; Systeme ohne Zusatzfelder rendern schlicht nichts. Verhalten und Optik für MGT2 unverändert (Select mit denselben acht Optionen, Default „Mensch", Badge in der Leseansicht nur bei Abweichung vom Default).

---

## [3.20.0] – 2026-07-18

### Geändert
- **Multi-System-Umbau, Phase 2a: Kalender-Vertrag** — der Imperialkalender ist aus dem Kern verschwunden. Neu: `systems/mgt2/calendar.js` implementiert den Kalender-Vertrag des Manifests (`label`, `placeholder`, `renderInput`/`attachInput`/`setInput` — das bekannte Jahr+Tag-Widget mit Wertfeld und Vorschau, zuvor doppelt in `notes.js`). Die Kern-Seiten rendern In-Game-Datumsfelder jetzt über `App._calendar()`: Journal-Eintrag, Orts-Besuchsdatum (inkl. der Vorbelegung vom aktiven Journal beim Umstellen auf „Besucht"), Finanz-Dialoge, Geburtsdatum und Orts-Popover kennen das Datumsformat nicht mehr. Systeme ohne eigenen Kalender bekommen automatisch ein schlichtes Textfeld (Fallback). Der alte `_attachTravDatePicker` im Travellermap-Mixin entfällt. Verhalten und Optik für MGT2 unverändert.

---

## [3.19.0] – 2026-07-18

### Geändert
- **Multi-System-Umbau, Phase 1: System-Registry und MGT2-Modul** — reiner Struktur-Umzug ohne Verhaltensänderung. Neu: `frontend/js/systems/registry.js` (der Kern fragt mit `character.system` nach dem Manifest des Regelsystems — der alte Todo-Punkt „Regel-System-Switch" ist damit erledigt) und `frontend/js/systems/mgt2/manifest.js` (Vertrag des MGT2-Moduls, registriert unter der historischen id `traveller`; Phase-1-Umfang: id, Name, Tab-Leiste). Die fünf MGT2-Seiten (`attributes`, `combat`, `career`, `ship`, `karte`) samt Travellermap-Mixin und Skill-Daten sind per `git mv` nach `systems/mgt2/` umgezogen; Kern-Seiten bleiben unter `pages/`. Tab-Leiste und Seiten-Container werden jetzt aus dem Manifest generiert (`App._buildTabs()`) statt hart in `index.html` zu stehen; `App.pages`/`_PAGE_LABELS` sind durch Manifest-Zugriffe ersetzt. Dazu `frontend/js/systems/README.md`: der Leitfaden zum Implementieren neuer Regelsysteme (Vertrag, Daten-Bauordnung, Seiten-Vertrag, Registrierung, Verifikation).

---

## [3.18.0] – 2026-07-18

### Neu
- **Multi-System-Umbau, Phase 0: tolerantes Charakter-Modell + Schutzmechanismen** — Fundament für die geplante Aufspaltung in Kern + Regelsystem-Module (siehe Todo.txt). Drei Bausteine: **(1) Passthrough** — `Character.fromJSON()/toJSON()` verwarf bisher alle unbekannten Top-Level-Felder; jetzt werden sie unverändert durchgereicht (`Character._KNOWN_KEYS` definiert die behandelten Felder). Damit gehen Felder neuerer App-Versionen (künftig z.B. `systemData` anderer Regelsysteme) beim Sync zwischen unterschiedlichen App-Ständen nicht mehr stillschweigend verloren. Für MGT2-Bestandscharaktere ändert sich nichts (Roundtrip byte-identisch). **(2) Server-Stolperdraht** — `PUT /char/:id` lehnt Pushes mit 409 ab, die die `system`-Kennung eines bestehenden Charakters ändern oder ein vorhandenes `systemData`-Feld weglassen (typische Signatur eines veralteten Clients, der diese Felder beim Laden verworfen hat); der Alt-Client endet in einem sichtbaren Sync-Fehler statt Daten zu zerstören, der Admin-Rollback läuft bewusst an der Route vorbei. **(3) Import-Versionswächter** — JSON-Exporte von Charakteren mit Fremdsystem-Feldern tragen ein `_minAppVersion`; der Import prüft es gegen die neue `APP_VERSION`-Konstante (wird von `bump-version.js` mitgepflegt) und lehnt zu neue Exporte mit klarer Meldung ab, statt sie kaputt zu importieren. Normale MGT2-Exporte bleiben ungestempelt und in beliebig alten Ständen importierbar.

---

## [3.17.1] – 2026-07-17

### Behoben
- **Schiffs-Notizen (Reiter Schiff → Übersicht) rendern jetzt Markdown** — die Leseansicht gab den Text bisher als reinen Text aus, während Krit- und Schulden-Notizen im selben Tab längst Markdown konnten. Jetzt läuft auch die Übersichts-Notiz durch den Markdown-Renderer: Fett/Kursiv, Überschriften, Listen, Tabellen und `@`-Erwähnungen (inkl. Popover) funktionieren. Unter dem Eingabefeld steht dazu der übliche Format-Hinweis.

---

## [3.17.0] – 2026-07-17

### Geändert
- **Feinschliff am Journal-Paket (nach erstem Praxistest)** — vier Ergänzungen: **(1)** Das Erwähnungs-Popover hat oben rechts einen Link **„Zur Personen-/Orts-/Quest-Seite ↗"**, der auf die volle Detailseite wechselt (ungespeicherte Popover-Felder wie bei Abbrechen, mit Rückfrage). **(2)** Das Quest-Popover enthält jetzt auch die **Beschreibung**. **(3)** Die Zusammenfassungs-Chips unten im Journal-Eintrag (Personen/Orte/Quests) öffnen im Lesemodus ebenfalls das **Popover** statt direkt zu springen — zur vollen Seite kommt man von dort über den neuen Link. **(4)** Die Zusammenfassung tritt optisch zurück: mehr Abstand zum Berichtstext (36 px statt 16 px) und dezente graue Chips mit gedämpften Labels statt der kräftigen Typ-Farben — die farbigen Erwähnungen im Fließtext bleiben unverändert.

---

## [3.16.0] – 2026-07-17

### Neu
- **Automatische Chronik auf Personen-, Orts- und Quest-Karten (Journal-Paket, Teil 3 von 3 — damit ist das Paket komplett)** — die Detailkarten zeigen unter dem kuratierten Steckbrief einen neuen Abschnitt **„Chronik"**: die vollständigen Absätze aller Journal-Einträge (eigene und geteilte Kampagnen-Sessions), in denen der Eintrag per `@`-Erwähnung vorkommt, chronologisch aufsteigend nach In-Game-Datum (Fallback: Session-Datum). Es wird nichts kopiert — die Absätze werden zur Renderzeit aus den Berichten eingesammelt (neues Mixin `frontend/js/pages/notes-chronicle.js`); die Beschreibung bleibt das von Hand gepflegte Destillat. Jeder Absatz erscheint nur einmal, auch bei Mehrfach-Erwähnung; die Quellzeile („Titel · Datum ↗") springt zur Originalstelle im Journal; Erwähnungen innerhalb der Chronik bleiben anklickbar und öffnen das Erwähnungs-Popover (3.14.0) — so hangelt man sich durchs Beziehungsgeflecht. Bewusste Grenze: Gefunden wird nur, was als Erwähnung geschrieben ist — reiner Namenstext ohne `@` erscheint nicht.

---

## [3.15.0] – 2026-07-17

### Neu
- **Überarbeitete @-Erwähnungsmechanik (Journal-Paket, Teil 2 von 3)** — die „@"-Autovervollständigung (Journal-Bericht und alle anderen Erwähnungsfelder) kann jetzt deutlich mehr: **Typ-Filter** per getipptem Kürzel `@p:`/`@o:`/`@q:` (Doppelpunkt macht die Absicht eindeutig — `@pearson` ohne Doppelpunkt bleibt eine normale Suche über alles) **oder** per antippbarer Filter-Chip-Zeile im Dropdown-Kopf (Alle | Personen | Orte | Quests) — beides setzt denselben Filter, das Kürzel wählt den Chip sichtbar an. **Sortierung:** im aktuellen Eintrag bereits verknüpfte Einträge (Erwähnung im Text oder Session-Tag, markiert mit „im Eintrag") stehen zuerst, danach kommen die zuletzt erstellten. **Neuanlage aus dem Schreibfluss:** unter den Treffern bieten farbcodierte Zeilen „✚ ‚X' als Person/Ort/Quest anlegen" an (bei aktivem Filter nur der passende Typ) — die Auswahl legt einen Eintrag mit den üblichen Defaults an, fügt die Erwähnung an der Schreibstelle ein und öffnet das Erwähnungs-Popover (3.14.0) direkt zum Befüllen; der Session-Tag kommt wie bei jeder Erwähnung automatisch beim Speichern dazu. Die Vorschlagsdaten werden zudem bei jedem Tastendruck frisch gelesen statt einmal beim Rendern — Neuanlagen und Umbenennungen erscheinen sofort. Die Volltextsuche (Substring, unabhängig von Groß-/Kleinschreibung) gilt unverändert.

---

## [3.14.0] – 2026-07-17

### Neu
- **Erwähnungs-Popover (Journal-Paket, Teil 1 von 3)** — Personen, Orte und Quests lassen sich jetzt direkt aus dem Journal heraus ansehen und bearbeiten, ohne die Seite zu wechseln (neue Komponente `frontend/js/notes-popover.js`). Eine kompakte, editierbare Karte öffnet sich auf drei Wegen: **Lesemodus** – Tipp auf eine `@`-Erwähnung im Fließtext (statt wie bisher zum Eintrag zu springen; Session-Erwähnungen und die freistehenden Rückverlink-Chips springen weiterhin); **Bearbeitungsmodus** – Tipp auf einen Tag-Chip (das × am Chip entfernt weiterhin nur die Verknüpfung); **automatisch nach einer Neuanlage** über das Tag-Picker-Formular (Name vorbefüllt, Fokus im ersten leeren Feld). Felder je Typ wie in den Detail-Formularen (Person: Name/Rasse/Rolle/Beziehung/Status/Beschreibung; Ort: Name/Sektor/UWP/Status/Besuchsdatum/Beschreibung, inkl. Datums-Vorbelegung vom aktiven Journal beim Umstellen auf „Besucht"; Quest: Titel/Ziel/Belohnung/Status). **Übernehmen** speichert und synct, **Abbrechen** verwirft; Tipp auf den Hintergrund bzw. Escape gilt als Abbrechen mit Rückfrage nur bei ungespeicherten Änderungen; nach einer Neuanlage verwirft Abbrechen nur die Feldeingaben, der Eintrag bleibt. Das Popover öffnet unter dem Anker und flippt nach oben, wenn unten zu wenig Platz ist; auf schmalen Screens (< 640 px) erscheint stattdessen ein Bottom-Sheet. Im Bearbeitungsmodus wird nach „Übernehmen" nichts neu gerendert (laufende Berichts-Eingaben bleiben unangetastet), nur Chip-Beschriftungen ziehen nach; Sync-Poll-Re-Renders pausieren, solange das Popover offen ist (`App._isBusyEditing()`).

---

## [3.13.2] – 2026-07-17

### Behoben
- **Grüne „✓ gesichert"-Anzeige trotz nicht hochgeladener Änderungen** — nach einem fehlgeschlagenen Push (z.B. offline gespielt) holte der nächste Sync-Poll den Serverstand, mergte die lokalen Änderungen korrekt hinein, meldete aber „ok", ohne das Merge-Ergebnis zurückzupushen. Der Server bekam die Änderungen erst beim nächsten zufälligen Edit; bis dahin sahen andere Geräte sie nicht, obwohl der Header „gesichert" zeigte. Jetzt wird nach dem Pull-Merge geprüft, ob das Ergebnis vom Serverstand abweicht (ohne `_syncMeta`-Zeitstempel) — wenn ja, folgt sofort ein Push, und erst dessen Erfolg macht die Anzeige grün.

---

## [3.13.1] – 2026-07-17

### Behoben
- **Erststart: Nach Server-Konfiguration + Login erschien die Cloud-Charakterliste nicht** — wählte man im Willkommen-Dialog „Aus Cloud laden", ohne dass die Cloud schon konfiguriert war, öffnete sich zwar das Konfigurations-/Anmelde-Modal, aber nach erfolgreichem Login endete der Ablauf im Nichts: Die Liste der ladbaren Charaktere wurde nie angezeigt. Jetzt wartet der Button auf den Abschluss der Konfiguration (`_awaitCloudConfig`, wie beim Aktivieren des Cloud-Syncs) und öffnet danach automatisch die Charakterliste. Zusätzlich zwei Sackgassen im Erststart entschärft: Wer die Konfiguration oder die Charakterliste schließt, ohne etwas zu laden, landet wieder im Willkommen-Dialog statt in einer leeren App.

---

## [3.13.0] – 2026-07-16

### Neu
- **Weiterbildungen bearbeiten** — im Bearbeitungsmodus hat jede Trainings-Karte (aktiv **und** abgeschlossen) jetzt einen **✎-Button** neben dem Löschen-Button. Er öffnet den bekannten Trainings-Dialog mit den vorhandenen Werten (Skill, Von-/Zu-Level, Methode, Dauer, Start-Datum, Notizen; bei abgeschlossenen zusätzlich das Abschluss-Datum). Beim Speichern wird der bestehende Eintrag aktualisiert — Fortschritt und Wochen-Historie bleiben unangetastet. Ein Skillname, der nicht in der Skill-Liste steht, wird als „Anderer Skill" mit Freitextfeld vorbelegt.

---

## [3.12.1] – 2026-07-16

### Geändert
- **„Synchronisiere …" nur noch bei echtem Datenaustausch** — der 15-s-Poll schaltete die Sync-Anzeige schon vor der Anfrage auf „Synchronisiere …", also auch wenn der Server nur mit 304 „unverändert" antwortet (seit 3.12.0 der Normalfall). Jetzt wird der Zustand erst gesetzt, wenn die Antwort tatsächlich einen Body liefert (neuer `onTransfer`-Callback in `CloudSync.pullCharacter()`, feuert bei HTTP 200 unmittelbar vor dem Download). Beim reinen Zeitstempel-Vergleich bleibt die Anzeige völlig ruhig — nur die Uhrzeit hinter dem grünen ✓ springt weiter. Uploads (`_pushToCloud`) zeigen „Synchronisiere …" unverändert, dort fließen immer Daten.

---

## [3.12.0] – 2026-07-16

### Geändert
- **Sync-Poll überträgt nur noch bei Änderungen (ETag/304)** — bisher holte der 15-s-Poll bei Cloud-Charakteren jedes Mal das komplette Charakter-JSON und (bei Kampagnen-Mitgliedern) das komplette Kampagnen-Dokument, auch wenn sich nichts geändert hatte. Jetzt schickt der Client den zuletzt gesehenen Stand als `If-None-Match` mit und der Server antwortet mit **304 ohne Body**, solange nichts Neues vorliegt. Token-Quelle je Endpunkt verschieden: `GET /char/:id` nutzt das vorhandene `updated_at` als ETag (opaker Versionsstring, kein Hash); `GET /campaign/:id` einen zusammengesetzten Token aus `updated_at` **plus den zur Lesezeit aufgelösten Mitgliedernamen** (base64url, exakt statt Hash) — sonst würde eine Charakter-Umbenennung, die den Kampagnen-Blob nicht berührt, vom 304 verschluckt. Der Kampagnen-Token wandert als `_etag` mit dem gecachten Kampagnen-Objekt durch den Storage. Im 304-Fall von `_syncCloud` gilt weiterhin die „Ungesichert"-Absicherung: liegen noch nicht hochgeladene lokale Änderungen an, wird gepusht statt fälschlich grün zu melden. CORS um `If-None-Match` (Request) und `ETag` (Response) erweitert.

---

## [3.11.0] – 2026-07-16

### Neu
- **Charakter-ID auf der Charakter-Seite sichtbar** — im Block „Charakterdaten" wird die ID des geladenen Charakters angezeigt (Lese- und Bearbeitungsmodus, monospace, nicht editierbar). Praktisch um die eigene ID mit der Kampagnen-Mitgliederliste abzugleichen.
- **Kampagnen-Mitglieder mit Namen** — die Mitgliederliste zeigt statt der nackten Charakter-ID jetzt `Name (Charakter-ID)`. Der Name wird serverseitig beim Lesen der Kampagne aus der `characters`-Tabelle aufgelöst (neuer Helfer `db.getCharacterName()`), bleibt also beim Umbenennen eines Charakters automatisch aktuell; er wird bewusst nicht im Kampagnen-Blob gespeichert. Fallback ohne auflösbaren Namen: weiterhin nur die ID.

---

## [3.10.0] – 2026-07-11

### Geändert
- **In-Game-Datumsfelder werden zentral vom aktiven Journal vorbelegt** — neuer Helfer `Character.activeJournalDate()` liefert das In-Game-Datum des aktiven Journal-Eintrags (leer wenn kein Eintrag aktiv oder ohne Datum → dann keine Vorbelegung). Eingesetzt bei: **Ort** (neuer Ort mit Status „Besucht" sowie Umstellen auf „Besucht", nur wenn das Datum noch leer ist), **Charakter-Finanzen** (neue Einnahme/Ausgabe, Abrechnung), **Schiffs-Finanzen** (neue Transaktion, Abrechnung), **Weiterbildung** (Start-Datum, „Wochen eintragen"-Von-Datum, „Abschließen"-Datum als Fallback ohne Startdatum) und **Erste Hilfe** (Prompt-Vorgabe). Beim Bearbeiten bestehender Einträge wird nie ein vorhandenes Datum überschrieben.
- Der Button „📖 Vom aktiven Journal übernehmen" im Orts-Formular (3.9.0) entfällt — die automatische Vorbelegung ersetzt ihn.

---

## [3.9.0] – 2026-07-11

### Neu
- **Besuchsdatum vom aktiven Journal übernehmen** — im Orts-Formular (Status „Besucht") gibt es unter dem Datumspicker jetzt einen Button „📖 Vom aktiven Journal übernehmen", der das In-Game-Datum des aktiven Journal-Eintrags in das Besuchsdatum kopiert. Erscheint nur, wenn ein aktiver Journal-Eintrag mit gesetztem In-Game-Datum existiert.

---

## [3.8.1] – 2026-07-11

### Behoben
- **Weiterbildung im Dark Mode schlecht lesbar** — Skill-Name (dunkelgrau auf dunkler Karte) und Wochen-Zähler waren kaum zu erkennen. Fehlende Dark-Mode-Overrides ergänzt, dabei auch die übrigen Lücken der Weiterbildungs-Sektion geschlossen: Level-Chip, Abschließen-/Löschen-Button, Erledigt-Liste (Trennlinien, Datum) und das „Training hinzufügen"-Modal (war komplett weiß).

---

## [3.8.0] – 2026-07-11

### Neu
- **Helden XP** — neues Zahlenfeld für den Charakter. Auf der Charakter-Seite unter „Heimatplanet" frei editierbar (Bearbeitungsmodus) bzw. sichtbar (Lesemodus). Zusätzlich im Kampf-Tab unterhalb von „Erste Hilfe" als eigene Zeile mit **+/−-Buttons** direkt veränderbar (min. 0, wird sofort gespeichert und synchronisiert).

---

## [3.7.7] – 2026-07-10

### Behoben
- **App hängte sich bei einer Markdown-Zeile mit `|` ohne gültige Tabelle auf** — z.B. eine Tabelle ohne Trennzeile (`| --- | --- |`). Eine `|`-Zeile galt im Renderer als Block-Element, wurde aber von keinem Block-Handler verarbeitet und vom Absatz-Sammler übersprungen → der Zeilenzähler stand still → Endlosschleife, die den ganzen UI-Thread blockierte (in Notizen, Schiffs-/Ausrüstungs-Notizen, überall wo Markdown gerendert wird). Der Absatz-Zweig verbraucht jetzt immer mindestens die aktuelle Zeile; eine ungültige Tabelle wird als normaler Text dargestellt statt einzufrieren. Gültige Tabellen (mit Trennzeile) funktionieren unverändert.

---

## [3.7.6] – 2026-07-10

### Behoben
- **Transaktions-Dialog schloss sich von selbst** — beim Anlegen einer Einnahme/Ausgabe (Schiff-Finanzen **und** Charakter-Ausrüstung/Finanzen) konnte sich der offene Dialog nach ein paar Sekunden von allein schließen. Ursache: Der Cloud-Sync-Poll rendert die Seite neu und baut dabei das inline im Seiten-HTML liegende Modal ohne die `.open`-Klasse wieder auf. Poll-getriebene Re-Renders werden jetzt nicht nur bei aktivem Texteingabefeld, sondern auch bei einem **offenen Modal** übersprungen (neuer Helfer `App._isBusyEditing()`, erweitert die bisherige `App._isEditingField()`-Prüfung um eine Modal-Erkennung). Der nächste Poll holt den Serverstand nach, sobald der Dialog geschlossen ist.

### Neu
- **Getätigte Transaktionen bearbeiten** — im Bearbeitungsmodus hat jede Transaktionszeile jetzt einen **✎-Button** (Schiff-Finanzen und Charakter-Ausrüstung/Finanzen). Ein Klick öffnet den Transaktions-Dialog mit den vorhandenen Werten (Betrag, In-Game-Datum, Beschreibung, bei Charakter-Finanzen auch Kategorie); beim Speichern wird die bestehende Transaktion aktualisiert und der Kassenstand um die **Differenz** korrigiert (keine Doppelbuchung).

---

## [3.7.5] – 2026-07-10

### Neu
- **Reservemagazine bei Fernkampfwaffen.** Neues Zahlenfeld „Reserve" pro Fernkampfwaffe (im Ausrüstung-Tab bearbeitbar, `reserveMags`) — wie viele Reservemagazine der Charakter dafür dabei hat. Die Anzahl ist auch im **Kampf-Tab** neben „Nachladen" sichtbar. Ein Klick auf **Nachladen** füllt die Munition auf das Magazin auf **und** verbraucht ein Reservemagazin (Reserve −1). Bei 0 Reservemagazinen ist „Nachladen" deaktiviert (man kann nicht aus dem Nichts nachladen).

---

## [3.7.4] – 2026-07-10

### Neu
- **Dauerhafte Sync-Anzeige im Header** — statt nur im Charakter-Tab zeigt eine Pille oben im Header jetzt auf jeder Seite den Cloud-Sync-Zustand, mit dem **Zeitpunkt der letzten erfolgreichen Sicherung** (`☁ ✓ HH:MM:SS`, grün). Man sieht damit auf einen Blick, dass alle Änderungen auf dem Server sind. Vier Zustände: **✓ gesichert** (grün, mit Uhrzeit), **● Ungesichert** (gelb – lokale Änderung liegt an, wird gleich hochgeladen), **Synchronisiere …** (Übertragung läuft), **⚠ Nicht gesichert** (rot – Sync-Fehler, Änderungen noch nicht auf dem Server). Bei rein lokalen Charakteren ausgeblendet. Neuer Zustand `App._pendingPush` unterscheidet „ausstehend" von „bestätigt"; die Anzeige wird sofort bei einer Änderung (`Storage.saveCharacter`), bei jedem Sync-Statuswechsel und nach jedem Render aktualisiert.

## [3.7.3] – 2026-07-10

### Behoben
- **Werdegang „Zitate & Phrasen" (und andere immer editierbare Felder): Text verschwand beim Tippen** — die Werdegang-Hintergrundfelder sind auch außerhalb des Bearbeitungsmodus beschreibbar. Der Cloud-Sync-Poll (alle 15 s bei Cloud-Charakteren) rendert die Seite aber neu, sobald `editMode` aus ist — und wischte dabei die gerade laufende Eingabe weg. Poll-getriebene Re-Renders (`_syncCloud`, `_pushToCloud`-Konflikt-Retry, Kampagnen-Sync) werden jetzt übersprungen, solange der Cursor in einem Eingabefeld steht (neuer Helfer `App._isEditingField()`); der nächste Poll holt den Serverstand nach, sobald das Feld verlassen wird.

## [3.7.2] – 2026-07-10

### Zurückgenommen
- **Alle heutigen Frontend-Änderungen (3.6.0–3.7.1) zurückgesetzt** — Schiff-Systemtabelle, Markdown-Notizen, größeres Schiffsbild, Sortierung/Summen und der Listen-Filter-Fix. Grund: Auf der Schiff-Seite trat beim Wechsel dorthin ein Hänger auf (im DOM-/Sync-Zusammenspiel, nicht im reinen Rendern nachstellbar). Frontend-Code auf den Stand von 3.5.1 zurückgesetzt; Version für sauberes Cache-Busting auf 3.7.2 angehoben. Die Features werden nach Ursachenanalyse gezielt neu aufgesetzt. Der Filter-Fix wird zeitnah separat wieder eingespielt.

---

## [3.7.1] – 2026-07-10

### Behoben
- **Listen-Filter wurden nach ein paar Sekunden zurückgesetzt** — der Filter „Personen nach Ort" (und ebenso die Such-/Status-/Beziehungs-Filter bei Personen, Orten und Journal-Sessions) arbeitete rein über die DOM-Sichtbarkeit, ohne den gewählten Filter zu merken. Beim nächsten Re-Render (Kampagnen-/Cloud-Poll alle 15 s, Autosave) wurde die Liste neu aufgebaut und der Filter fiel auf „alle" zurück — sichtbar als „kurz richtig, dann weg". Die aktiven Filter werden jetzt als Zustand gehalten (`_personFilter`/`_locationFilter`/`_sessionFilter`/`_questSearch`), nach jedem Render wiederhergestellt und sofort erneut angewandt. Analog zum bereits persistenten Quest-Status-Filter.

---

## [3.7.0] – 2026-07-09

### Neu
- **Schiff-Systemtabelle: Sortierung, Summen, Merkmale für neue Zeilen.** Die „Antriebe & Systeme"-Tabelle lässt sich in der Leseansicht per Klick auf die Spaltenköpfe sortieren (auf-/absteigend; Tons/Cost numerisch, Kategorie/Details alphabetisch). Unter Tons und Cost steht jetzt eine Summenzeile mit der Summe der eingetragenen Werte — in der Bearbeitungsansicht aktualisiert sie sich live beim Tippen. Neu hinzugefügte Zeilen haben sofort einen funktionierenden Merkmale-Button (Zeilen-Anker wird beim Klick aus der DOM-Position bzw. in der Leseansicht aus der stabilen id ermittelt, damit Sortierung/Hinzufügen/Entfernen ihn nicht durcheinanderbringen).

---

## [3.6.1] – 2026-07-09

### Geändert
- **Schiffsbild deutlich größer** — das Schiffsporträt im Übersichtstab war mit 120×90px sehr klein; es erscheint jetzt in vergleichbarer Größe zum Charakterporträt (bis 340px breit) im natürlichen Querformat (3:2), sodass der komplette Schiffs-Render sichtbar ist. Auf schmalen Bildschirmen bricht die Info-Spalte unter das Bild um.

---

## [3.6.0] – 2026-07-09

### Neu
- **Schiff „Antriebe & Systeme" als editierbare Tabelle.** Die bisherigen Einzelfelder (M-Antrieb, J-Antrieb, Kraftwerk, Computer, Sensoren) sind jetzt eine frei erweiterbare Tabelle mit den Spalten **Kategorie · Details · Tons · Cost · Merkmale**. Zeilen lassen sich hinzufügen und entfernen; die Merkmale-Spalte öffnet — analog zu den Waffen — ein Markdown-Modal für ausführlichere Notizen pro Eintrag. Altbestand mit den bisherigen Einzelfeldern wird beim Laden automatisch in Tabellenzeilen übernommen (`ship.systems[]`, neues Modellfeld; die alten Felder bleiben additiv erhalten). Treibstoff und Betriebskosten bleiben als eigene Felder darunter.

### Behoben
- **Schiffsnotizen unterstützen jetzt Markdown** — bisher wurde der Notiztext im Schiff-Übersichtstab als reiner Text ausgegeben (`_esc`), obwohl das Eingabefeld Markdown nahelegt. Wird jetzt wie alle anderen Notizen über `Md.render()` gerendert (Überschriften, Listen, Tabellen, `@`-Erwähnungen).
- **Schiffsnotizen im Dark Mode lesbar** — der Notiztext hatte keine Dark-Mode-Textfarbe und war auf dunklem Grund kaum sichtbar; erscheint jetzt hell (über die `md-content`-Dark-Mode-Regeln). Auch die neue Systeme-Tabelle hat einen Dark-Mode-Stil.

---

## [3.5.1] – 2026-07-08

### Geändert (Code-Qualität)
- **Erste Tests für die Merge-/Autorisierungs-Kernlogik** (`backend/test/authz.test.js`, `backend/test/sync-merge.test.js`, 23 neue Tests über `node --test`, weiterhin ohne neue Abhängigkeit). Genau dort lagen die letzten ernsten Bugs (Kampagnen-Autorisierungslücke, verlorene Mitspieler-Änderungen, Tombstone-Handling). Dabei einen latenten Fallstrick in `backend/authz.js` gefunden und behoben: `ownsCharacter()` gab bei einem besitzerlosen Charakter (`owner_id` NULL) und einem `null`-`userId` über `null === null` fälschlich `true` zurück — greift in der Praxis nicht (die `userId` kommt immer aus der Session), aber eine Zugriffskontroll-Funktion soll sich nicht darauf verlassen; jetzt mit expliziter Null-Prüfung.
- **`notes.js` verkleinert** (2.274 → 1.994 Zeilen): der in sich geschlossene Travellermap-/Imperialkalender-Cluster (Datums-Formatierung, UWP-Dekodierung, Ortssuche) liegt jetzt in `frontend/js/pages/notes-travellermap.js` und wird per `Object.assign` auf dasselbe `NotesPage`-Objekt gemischt — reine Verlagerung ohne Verhaltensänderung (über einen Byte-Vergleich des gerenderten HTML aller vier Tabs inkl. Detailansichten gegen den vorherigen Stand abgesichert). Ein Per-Sub-Tab-Split wäre kein sauberer Schnitt, weil `save()`/`attachListeners()` alle vier Tabs in je einem monolithischen Methodenkörper verweben — als offener Punkt in `Todo.txt` festgehalten.

---

## [3.5.0] – 2026-07-08

### Sicherheit
- **Backend-Härtung (Fortsetzung des Code-Reviews 2026-07-08).** Sieben Punkte aus dem Review umgesetzt, alle end-to-end gegen einen laufenden Server geprüft und durch eine erste Backend-Test-Suite abgesichert (`backend/test/`, 16 Tests über Nodes eingebautes `node --test`, kein neues Paket):
  - **Konto-Übernahmefenster geschlossen.** Bisher galt „hat ein Nutzer noch kein Passwort, wird das erste übermittelte einfach übernommen" — wer die E-Mail kannte und vor dem echten Nutzer da war, übernahm das Konto, und nach jedem Admin-Reset ging dieses Fenster erneut auf. Stattdessen vergibt der Admin (bzw. `create-admin.js`) jetzt einen einmaligen **Setup-Token**, mit dem sich der Nutzer genau einmal anmeldet und dabei sofort ein eigenes Passwort setzen muss (`must_change_password`, neue Middleware `requirePasswordSet` lässt eine solche Session nur an `/auth/me`, `/auth/password`, `/auth/logout`). Der Token steht nur einmalig in der Server-Antwort/im Log, gespeichert ist nur sein Hash.
  - **Passwort selbst ändern** (`POST /auth/password`) — gab es vorher gar nicht, nur den Admin-Reset. Deckt zugleich den Erst-Login-Fall ab.
  - **Login-Rate-Limit** (5 Fehlversuche pro E-Mail+IP, dann 15 Min. Sperre) + **`scrypt` asynchron** statt `scryptSync`, das bei jedem Login-Versuch den Event-Loop blockierte — zusammen war `/auth/login` der billigste DoS-Hebel und ein offenes Brute-Force-Ziel.
  - **Session-Ablauf**: `last_seen_at` wurde gepflegt, aber nie geprüft — eine Session galt ewig. Jetzt Idle-Ablauf nach `SESSION_IDLE_DAYS` (Default 90), Aufräumen beim Serverstart.
  - **Kampagnen-Beitritt braucht einen Beitritts-Code.** Vorher konnte jeder eingeloggte Nutzer jeder Kampagne beitreten und danach ihre Notizen/Schiffe/Dateien schreiben — die Mitgliedschaftsprüfungen aus 3.4.1 liefen damit ins Leere. Der Code wird serverseitig erzeugt, ist nur für Mitglieder sichtbar (Kampagnen-Panel) und zeitkonstant verglichen.
  - **Admin-Lockout verhindert**: der letzte Administrator kann sich die Admin-Rolle nicht entziehen und sich nicht löschen; das eigene Konto ist generell nicht löschbar.
  - **Speicher-Quota pro Nutzer** (Default 2 GiB, über `USER_QUOTA_BYTES` einstellbar, 0 = unbegrenzt) auf `PUT /char/:id` und `POST /files` — vorher konnte ein Nutzer unbegrenzt 100-MB-PDFs hochladen und die Platte des selbst gehosteten Servers füllen.
  - Nebenbei: `/admin/backup-snapshots` validiert `type`/`id`/`commit` jetzt streng (verhindert Pfad-Traversal ins Backup-Repo und als `git`-Optionen interpretierte Werte); Bestandsdaten (passwortlose Nutzer, Kampagnen ohne Code) werden beim ersten Start dieser Version automatisch migriert und die dabei erzeugten Tokens/Codes einmalig ins Server-Log geschrieben.

---

## [3.4.2] – 2026-07-08

### Sicherheit
- **Gespeichertes XSS über HTML-Attribute behoben** — der Fix aus 3.4.1 escapte Namen/Beschreibungen im Textinhalt, aber IDs, Enum-Felder (`status`, `relation`) und Datei-IDs wurden weiterhin ungeescaped in HTML-**Attribute** interpoliert (`data-id="${p.id}"`, `<img src="${...imageFileId}">`, `class="rel-${p.relation}"` u.a., allein ~40 Stellen in `notes.js`, dazu `ship.js`, `career.js`, `equipment.js`, `metadata.js`, `attributes.js`). Ein Eintrag mit `imageFileId: 'x" onerror="…'` brach aus dem `src`-Attribut aus und führte Code aus — nachgestellt und bestätigt: gegen den alten Stand feuern vier von vier Payloads, gegen den neuen keiner. Relevant, weil diese Felder nicht nur aus eigener Eingabe stammen, sondern über den Kampagnen-Pool von Mitspielern und über den JSON-Import ins Gerät kommen; der Session-Token liegt in `localStorage` und wäre damit auslesbar gewesen. Zusätzlich: `FileSync.getUrl()`/`.remove()` validieren die Datei-ID jetzt zentral gegen das Server-Format (Hex, 16–64 Zeichen) statt sie blind in eine URL zu setzen — eine manipulierte „ID" wie `../char/<id>` hätte sonst per Pfad-Traversal einen anderen Endpunkt getroffen. `KartePage._esc()` fehlte als einziger `_esc()`-Variante das `"`-Escaping und wurde angeglichen.

---

## [3.4.1] – 2026-07-07

### Sicherheit
- **Kampagnen-Autorisierungslücke behoben** — `PUT /campaign/:id/notes` und `PUT /campaign/:id/ships` prüften bisher nur, ob der jeweilige Charakter dem Aufrufer gehört, nicht aber, ob dieser überhaupt Mitglied der Ziel-Kampagne ist. Dadurch konnte jeder authentifizierte Nutzer beliebige Inhalte (NPCs, Orte, Schiffe) in **jede** Kampagne auf dem Server schreiben, solange er deren ID kannte — mit zwei echten Test-Accounts nachgestellt und bestätigt. Neue gemeinsame Helfer `ownsCharacter`/`isCampaignMember` (`backend/authz.js`, vorher lokal in `routes/campaigns.js` dupliziert) schließen die Lücke.
- **`POST /files` und `DELETE /files/:id` vertrauten der clientseitig angegebenen `ownerId` blind** — ein Nutzer konnte eine Datei behaupten lassen, sie gehöre zu einem fremden Charakter/einer fremden Kampagne (POST), bzw. jede Datei per bekannter ID löschen, ohne Zugriffsrecht auf deren Owner zu haben (DELETE). Beide Endpunkte prüfen jetzt über dieselben `authz.js`-Helfer, dass der Aufrufer den behaupteten/gespeicherten Owner tatsächlich besitzt bzw. Mitglied davon ist.
- **Gespeichertes XSS über benutzerdefinierte Skill-Namen behoben** (`frontend/js/pages/attributes.js`) — `skill.name` wurde in Bearbeitungs- und Leseansicht ungeescaped gerendert; ein per `prompt()` eingegebener Skill-Name mit HTML/JS wurde bei jedem Öffnen des Attribute-Tabs ausgeführt (auch nach Sync auf andere Geräte/Kampagnen-Mitglieder). Zusätzlich `App._esc()` (fehlte `"`-Escaping, anders als alle Seiten-`_esc()`) und eine unescapte Rollen-Anzeige in `admin.js` gehärtet.

---

## [3.4.0] – 2026-07-07

### Neu
- **Mehrfach-Verknüpfungen bei Personen/Quests + Event-Tag-Filter im Journal.** Personen können jetzt mehrere Aufenthaltsorte haben (`locationIds[]` statt einem einzelnen `locationId`), Quests können mehrere Auftraggeber (`questGiverIds[]`, ersetzt den bisherigen Einzel-Auftraggeber-Suchpicker) und neu auch mehrere Orte (`locationIds[]`) zugewiesen bekommen. Alle drei nutzen denselben, dafür generalisierten Tag-Picker (Chip-Liste + Such-Dropdown + Inline-„Neu anlegen"), der bisher nur für die Personen-/Orte-/Quests-Verknüpfungen einer Journal-Session verfügbar war. Zusätzlich: ein Filter-Dropdown für Event-Tags im Journal (bisher wurden die frei vergebenen Event-Tags einer Session nur in der Session selbst angezeigt, aber nirgends aggregiert durchsuchbar) — analog zu den bestehenden Personen-/Orte-Filtern der Session-Liste. Altbestand mit den vorherigen Einzel-Feldern (`locationId`, `questgiverId`) wird beim Laden automatisch in die neuen Mehrfach-Felder übernommen, ohne die alten Felder zu entfernen.

---

## [3.3.0] – 2026-07-07

### Neu
- **Server-Daten-Backup: Git-Versionierung + Medien-Wiederherstellung.** Bisher gab es keine echte Versionierung der Server-Inhalte — jetzt ein täglicher Snapshot aller Charaktere/Kampagnen als JSON in ein separates, privates GitHub-Repo (`backend/backup-to-git.js`, neuer LaunchAgent `com.traveller.backup.plist.example`), committed und gepusht per SSH-Deploy-Key. Medien-Dateien (Bilder, PDFs) werden beim Ersetzen/Entfernen nicht mehr sofort von Platte/DB gelöscht (`FileSync.remove()`-Aufrufe aus `metadata.js`, `equipment.js`, `ship.js`, `notes.js` entfernt) — stattdessen listet die Admin-Oberfläche verwaiste (nicht mehr referenzierte, mindestens 30 Tage alte) Dateien und erlaubt manuelles Löschen oder automatisches Wiederherstellen an die ursprüngliche Stelle im Charakter-JSON (`backend/orphan-scan.js`, neue Endpunkte in `backend/routes/admin.js`). Zusätzlich: gezielter Rollback eines einzelnen Charakters oder einer einzelnen Kampagne auf einen älteren Git-Snapshot direkt aus der Admin-Oberfläche.

---

## [3.2.2] – 2026-07-06

### Behoben
- **Schiffs-Bild/PDF-Upload bei Kampagnen-geteilten Schiffen konnte spurlos verloren gehen** — `shipImgUpload`/`shipAttachmentUpload` hielten das Schiff-Objekt in einer Variable fest, die vor dem (bei großen Dateien potenziell mehrere Sekunden dauernden) Upload ausgelesen wurde. Lief währenddessen ein Kampagnen-Poll (`App._mergeCampaignShipsBack`, alle 15s, seit 3.1.2), wurde das Objekt in `char.ships[]` durch eine frisch gemergte Kopie ersetzt — die alte Variable zeigte danach ins Leere, die neu hochgeladene Datei landete in einem nirgends mehr referenzierten Schiff-Objekt und verschwand beim nächsten Speichern. Betraf in der Praxis vor allem größere PDFs (siehe 3.2.1, 100-MB-Limit), die durch die Übertragungsdauer über Tailscale Funnel eher in dieses Zeitfenster fielen. Fix: Schiff-Objekt wird nach dem Upload frisch nachgeschlagen statt der vor dem Upload gefangenen Referenz.

---

## [3.2.1] – 2026-07-06

### Geändert
- **PDF-Größenlimit von 10 MB auf 100 MB angehoben** — betrifft Journal-Anhänge und Schiffs-Dokumente, serverseitig (`backend/routes/files.js`) und in den client-seitigen Vorab-Prüfungen. Der Upload-Timeout in `FileSync.upload()` wurde von 30s auf 5 Minuten erhöht, da 100-MB-Dateien auf langsameren Verbindungen (Tailscale Funnel, mobiles Netz) deutlich länger brauchen.

---

## [3.2.0] – 2026-07-06

### Neu
- **Schiffs-Übersicht: mehrere Bilder + mehrere PDF-Dokumente** — analog zum Charakter-Portrait können jetzt beliebig viele Bilder pro Schiff hochgeladen und per Pfeil-Navigation durchgeblättert werden (`ship.images[]` + `ship.imageIndex`, ersetzt das bisherige einzelne `ship.image`/`ship.imageFileId` — Altbestand wird beim Laden automatisch in die neue Liste übernommen). Bilder werden vor dem Hochladen client-seitig verkleinert/komprimiert wie beim Portrait. Zusätzlich: beliebig viele PDF-Dokumente pro Schiff (`ship.attachments[]`, gleiches Muster wie die bestehenden Journal-Anhänge), in der Leseansicht als anklickbare Links.

---

## [3.1.2] – 2026-07-06

### Behoben
- **Kampagne: bereits übernommene ("adoptierte") Schiffe/Einträge bekamen ein Zurücknehmen von „In Kampagne teilen" nie mit** — Ergänzung zu 3.1.1: dort wurde nur verhindert, dass ein unshare-tes Item für neu hinzukommende Mitspieler weiter sichtbar bleibt. Wer ein geteiltes Schiff aber bereits einmal aus der Kampagnen-Dropdown-Liste ausgewählt hatte, besaß ab dann eine eigene, komplett unabhängige lokale Kopie (`char.ships[]`) — die bekam von einem späteren Unshare/Löschen durch den ursprünglichen Besitzer nichts mit, weil es dafür (anders als bei Notiz-Einträgen) noch keinen Rückabgleich gab. Neue Funktion `App._mergeCampaignShipsBack()` (Pendant zu `_mergeCampaignNotesBack`) holt das nach. Dabei einen zweiten, durch den 3.1.1-Fix eingeschleppten Bug behoben: der Rückabgleich lief bisher nur im Speicher und wurde nie in `Storage` persistiert — ein Reload vor der nächsten Autosave-Aktion hätte sowohl diesen als auch den bestehenden Notizen-Rückabgleich (`_mergeCampaignNotesBack`) wieder verworfen. Zusätzlich bekamen beide Rückabgleich-Funktionen eine `isCampaign`-Bedingung: ohne die hätte der eigene, gerade erst auf privat gestellte Eintrag durch den kurz zuvor gepushten Unshare-Tombstone (minimal neuerer Zeitstempel) versehentlich überschrieben werden können.

---

## [3.1.1] – 2026-07-06

### Behoben
- **Kampagne: Zurücknehmen von „In Kampagne teilen" hatte serverseitig nie einen Effekt** — ein einmal geteilter Personen-/Orte-/Quest-/Journal-Eintrag oder ein einmal geteiltes Schiff blieb für andere Mitspieler dauerhaft sichtbar, selbst nachdem der Haken lokal wieder entfernt wurde (`isCampaign` zurück auf privat), weil der Push-Schritt (`App._syncMyCampaignEntries`/`_syncMyCampaignShips`) nicht mehr geteilte Einträge einfach aus dem Batch wegließ statt sie aktiv zu entfernen — der serverseitige Merge kennt aber nur „hinzufügen/aktualisieren", kein „fehlt jetzt, also löschen". Betraf z.B. neu angelegte Schiffe: die werden in einer Kampagne automatisch als geteilt angelegt, ein nachträgliches Umschalten auf „🔒 Privat" nahm die Freigabe serverseitig nie zurück. Fix: unshare-Fälle senden jetzt einen minimalen Tombstone mit, der die veraltete Pool-Kopie ersetzt, ohne den eigenen lokalen Eintrag anzutasten.

---

## [3.1.0] – 2026-07-06

### Neu
- **„@"-Erwähnungen auf viele weitere Felder ausgeweitet, Journal-Einträge als vierter Typ** — die bisher nur im Journal-Bericht verfügbare Erwähnungsfunktion gibt es jetzt auch bei Personen-/Orte-/Quest-Beschreibungen, Finanzen (Schulden-Notizen + Transaktionsbeschreibung, Charakter und Schiff), Werdegang (Ereignis-Beschreibung + Hintergrundfelder Aussehen/Persönlichkeit/Ziele/Motivation/Geheimnisse) und Schiffs-Krit.-Treffer-Notizen. Zusätzlich erwähnbar: Journal-Einträge selbst (`session`-Typ, rendert als derselbe Link wie die bestehenden Rückverlinkungen zu Sessions). Die Logik ist in ein neues, seitenunabhängiges Modul `frontend/js/mention-autocomplete.js` ausgelagert (vorher fest an das Journal-Textfeld gebunden), das eigene + in einer Kampagne geteilte Personen/Orte/Quests/Sessions durchsucht.
  - Nebenbei sichtbar gemacht: `debt.notes` (Schulden-Notizfeld, Charakter und Schiff) wurde bisher erfasst, aber nirgends angezeigt — erscheint jetzt in der Schulden-Karte, sonst wäre eine Erwähnung darin nie klickbar gewesen.
  - Die Werdegang-Hintergrundfelder haben keine eigene Lese-/Bearbeitungsunterscheidung (immer editierbar, unabhängig vom Bearbeitungsmodus) — bekommen deshalb eine immer sichtbare, kompakte Vorschau unter dem jeweiligen Textfeld, die bei „Geheimnisse" nur erscheint, wenn das Feld gerade nicht verdeckt ist.
- **Personenvorschlag bei Schiffs-Mannschaft** — beim Eintragen eines NPC-Mannschaftsmitglieds (`.sp-pos-person`) schlägt eine Tippen-→-Vorschlagsliste-→-Klick-Suche (wie bei der Orts-Suche) eigene und in der Kampagne geteilte Personen vor, analog zur „@"-Suche. Dabei einen Bug behoben: der „+ Weiteres Mitglied"-Button fügte eine neue Zeile per direkter DOM-Einfügung ein, ohne die Erwähnungs-/Vorschlags-Anhänge der bereits vorhandenen Zeilen zu duplizieren oder die neue Zeile selbst anzuschließen.

---

## [3.0.2] – 2026-07-06

### Neu
- **Versionsverlauf zeigt die Seite beim Verlassen des Bearbeitungsmodus** — Einträge, die durch „✓ Fertig" entstehen, tragen jetzt zusätzlich ein Tab-Label (z.B. „Kampf"), damit auf einen Blick erkennbar ist, wo bearbeitet wurde. Reine Tab-Wechsel-Einträge bleiben bewusst ohne dieses Label, um den Verlauf nicht zu überladen. Nebenbei behoben: die 30-Sekunden-Drossel (max. eine Version pro Zeitfenster) konnte eine getaggte „Fertig"-Version stillschweigend verschlucken, wenn kurz zuvor ein reiner Tab-Wechsel gespeichert hatte — die Drossel gilt jetzt nur noch für ungetaggte Versionen.

---

## [3.0.1] – 2026-07-06

### Neu
- **"@"-Erwähnungen im Journal-Bericht** — im Bericht-Textfeld einer Session öffnet die Eingabe von „@" gefolgt von Zeichen eine Trefferliste über Personen, Orte und Quests (Substring-Suche auf Name/Titel). Das Dropdown erscheint direkt unter der Eingabestelle statt pauschal unter dem ganzen Textfeld (Caret-Position wird über einen unsichtbaren Spiegel-`<div>` gemessen, da `<textarea>` selbst keine Cursor-Koordinaten liefert). Auswahl fügt an der Cursor-Position `@[Name](typ:id)` ein; der Markdown-Renderer (`frontend/js/markdown.js`) stellt das in der Leseansicht als anklickbaren, farblich nach Typ codierten Link ohne das „@"-Präfix dar, mit knappem statt dem für freistehende Chip-Listen gedachten großzügigen Padding, damit sich die Erwähnung in den Fließtext einfügt statt wie eine eigenständige Pille zu wirken (dieselbe Farbcodierung wie die bestehenden Verlinkungen unter „Personen/Orte/Quests" am Sessionende, die ihre größere Chip-Optik dort behalten) — ein Klick springt direkt zum jeweiligen Eintrag. Erwähnte Personen/Orte/Quests werden beim Speichern automatisch zusätzlich ins bestehende Tag-System der Session übernommen (erscheinen dadurch auch in der „Personen:/Orte:/Quests:"-Übersicht am Sessionende und in der Rückverlinkung bei der Person/dem Ort/der Quest selbst) — rein additiv, Entfernen einer Erwähnung aus dem Text entfernt einen zusätzlich manuell gesetzten Tag nicht wieder. Der Name wird beim Einfügen eingebettet statt live nachgeschlagen, damit der Renderer weiterhin ohne Abhängigkeit von den Notizdaten auskommt (wird z.B. auch für Schiffs-/Ausrüstungsnotizen ohne solche Daten genutzt) — spätere Umbenennungen der referenzierten Person/des Orts/der Quest spiegeln sich daher nicht rückwirkend in bereits geschriebenen Journal-Einträgen wider.
- **PDF-Anhänge bei Journal-Einträgen** — Sessions im Log-Tab können jetzt beliebig viele PDFs (Handouts, Karten, Briefe) anhängen, analog zu den bestehenden Bild-Uploads: echte Datei statt Base64-Einbettung (`session.attachments[]`, `field: 'sessionAttachment'`), sofortiger Upload beim Auswählen, Übernahme ins Charakter-JSON erst beim Speichern (wie beim Personenbild). In der Leseansicht erscheinen Anhänge als anklickbare Links, die die PDF in einem neuen Tab öffnen. Serverseitig akzeptiert `POST /files` jetzt zusätzlich zu Bildern `application/pdf`, geprüft anhand der tatsächlichen Magic Bytes (`%PDF-`) statt nur des vom Client behaupteten mimetype — eine als PDF getarnte, aber inhaltlich andere Datei wird abgelehnt. `GET /files/:id` sendet zusätzlich `X-Content-Type-Options: nosniff`, damit der Browser den deklarierten Content-Type nicht eigenmächtig umdeutet. Entfernte Anhänge werden beim Speichern serverseitig mitgelöscht (Abgleich alter/neuer Anhangsliste, analog zum Bild-Austausch bei Personen).

### Entfernt
- **Orte-Leiste am unteren Rand des Karten-Tabs** — zeigte bisher alle mit der Karte verknüpften Orte als Chip-Liste unterhalb der Travellermap-Ansicht. Redundant zur Verlinkung im Orte-Tab („📝 Log" → „🌍 Orte" → „Auf Karte zeigen") und wäre mit wachsender Orte-Zahl unübersichtlich geworden. Karte und Weltinfo-Panel füllen jetzt den freigewordenen Platz.

### Behoben
- **Abmelden ließ fremde Charaktere auf geteilten Geräten weiterhin lokal sichtbar/ladbar** — `Storage` (IndexedDB) ist ein einziger, gerätweiter Cache ohne jeden Nutzerbezug, unabhängig vom aktuell per Login angemeldeten Cloud-Account. Meldete sich auf demselben Gerät nach Nutzer A Nutzer B an, blieben As Cloud-Charaktere im Charakter-Selector sichtbar und über `Storage.loadCharacter()` vollständig lesbar/bearbeitbar — komplett am Server vorbei, also unabhängig von der eigentlich korrekten serverseitigen Zugriffskontrolle aus Phase 3. `AuthAPI.logout()` entfernt jetzt beim Abmelden alle lokal gecachten Cloud-Charaktere (`Storage.purgeCloudCharacters()`, inkl. Versionsverlauf) und die Kampagnen-Lokalkopie; rein lokale, nie synchronisierte Charaktere bleiben unangetastet, da sie an keinen Account gebunden sind. War der gerade aktive Charakter betroffen, wechselt die App automatisch zu einem verbleibenden lokalen Charakter oder zeigt den Willkommen-Dialog. Damit erneutes Einloggen nicht wieder lange dauert (Bilder sind oft der Großteil der Datenmenge): `GET /files/:id` sendet jetzt `Cache-Control: public, max-age=31536000, immutable` (Datei-IDs sind zufällig und werden nie wiederverwendet/überschrieben) — nur das kleine Charakter-JSON muss neu vom Server geholt werden, referenzierte Bilder liegen bereits unverändert im Browser-Cache.
- **Kampagnen-Besitzer in Admin-Übersicht falsch als „ohne zugeordneten Nutzer" geführt** — `db.updateCampaign()` (genutzt von Join/Leave/Kick, Notes-/Schiffs-Merge und dem `create-admin.js --claim-existing`-Migrationsscript) schrieb den neuen `ownerId` bisher nur in den JSON-Blob (`campaign.ownerId`, die tatsächlich für Zugriffskontrolle in `routes/campaigns.js` maßgebliche Quelle), nie aber in die separate SQL-Spalte `campaigns.owner_id` — die blieb dadurch nach der Phase-3-Migration auf ihrem alten Wert (einer Charakter-ID statt einer Nutzer-ID) stehen. Zugriffsrechte waren davon nicht betroffen, aber die neue Admin-Speicherübersicht (`getAdminOverview()`) liest genau diese SQL-Spalte für die schnelle Aggregation und zeigte die Kampagne deshalb fälschlich als besitzerlos. `UPDATE` schreibt die Spalte jetzt mit, bestehende Kampagnen wurden per Korrekturlauf einmalig nachgezogen.
- **Cloud-Einstellungen: „Weiter" ließ sich ohne Verbindungstest nicht anklicken** — sowohl im „Neuer Charakter"-Dialog als auch in den Cloud-Einstellungen war der „Weiter"-Button standardmäßig deaktiviert und wurde nur nach einem erfolgreichen „Verbindung testen" wieder freigegeben. Der Test bleibt als optionale Diagnose verfügbar, blockiert den Login-Schritt aber nicht mehr.

### Neu
- **Cloud-Einstellungen zeigen den angemeldeten Zustand** — beim Öffnen des Cloud-Menüs mit bereits aktiver Anmeldung erscheint statt der Login-Maske eine Übersicht: automatischer Verbindungstest (neuer Endpunkt `GET /auth/me`, dient gleichzeitig als Session-Check — ein 401 zeigt eine abgelaufene/vom Admin zurückgesetzte Sitzung und fällt automatisch auf die Login-Maske zurück), der angemeldete Nutzer mit Rollen-Badges, sowie ein „Abmelden"-Button (`AuthAPI.logout()`), der die Cloud-Verbindung trennt.
- **Admin-Seite: Besitz &amp; Speicher pro Nutzer** — neue Tabelle zeigt pro Nutzer, wie viele Charaktere/Kampagnen er angelegt hat (mit Name + Größe, aufklappbar über „Details") und wie viel Speicher das insgesamt belegt, aufgeschlüsselt in Charakter-Daten (JSON) und Medien (hochgeladene Bilder). Neuer Endpunkt `GET /admin/overview` (`db.getAdminOverview()`) löst dafür Datei-Uploads (die an einem Charakter/einer Kampagne hängen, nicht direkt am Nutzer) über deren `owner_id` auf den jeweiligen Nutzer auf. Inhalte ohne (mehr) existierenden Owner — z.B. nach Löschen eines Nutzers, dessen Charaktere/Kampagnen bewusst erhalten bleiben — erscheinen gesammelt unter „Ohne zugeordneten Nutzer" statt unsichtbar zu werden.

---

## [3.0.0] – 2026-07-06

### Neu
- **Phase 3 der Backend-Migration: Nutzerverwaltung mit Login statt geteiltem API-Key** — bisher teilten sich alle Geräte einen einzigen Bearer-Token ohne Identität, jede Route vertraute der `:id` im Pfad blind (jeder mit dem Schlüssel konnte jeden Charakter/jede Kampagne lesen/schreiben/löschen). Jetzt: E-Mail+Passwort-Login (`backend/routes/auth.js`, Session-Tokens in neuer `sessions`-Tabelle statt JWT, Passwort-Hashing via eingebautes `crypto.scrypt` — keine neue Abhängigkeit). Registrierung ist Admin-getrieben: Admin legt nur eine E-Mail an, der Nutzer setzt sein Passwort selbst beim ersten Login; ein Admin-Reset zwingt beim nächsten Login ein neues Passwort. Rollen sind additive Zusatzrechte auf einer gemeinsamen Basis (`users.roles`-JSON-Array): jeder eingeloggte Nutzer hat volle Rechte auf eigene Charaktere/Kampagnen, `gm` erlaubt zusätzlich lesenden (nicht schreibenden) Zugriff auf **alle** Charaktere aller Nutzer, `admin` erlaubt Nutzerverwaltung + Server-Statistiken (bewusst nicht automatisch mit `gm` kombiniert). `characters.owner_id`/`campaigns.owner_id` werden jetzt tatsächlich durchgesetzt statt nur vorbereitet zu sein. Kampagnen-Inhalte (Notizen, Personen, Orte, Quests) bleiben gemeinschaftlich: jedes Kampagnen-Mitglied darf jeden geteilten Eintrag bearbeiten/löschen, nicht nur seine eigenen (`frontend/js/pages/notes.js`, `App._mergeCampaignNotesBack()` gleicht fremd bearbeitete eigene Einträge nach dem Sync wieder lokal ab). Neue eigenständige Admin-Oberfläche (`frontend/admin.html`) für Nutzer anlegen/löschen, Rollen vergeben, Passwort zurücksetzen, Server-Übersicht (Charaktere, Dateien, Speicherplatz, Uptime). Sauberer Cutover: der alte geteilte `API_KEY` ist komplett abgeschaltet, jedes Gerät braucht einmalig den neuen Login.
- **Klick auf das Traveller-Logo lädt die Seite neu** — schneller manueller Reload, falls z.B. ein hartnäckiger Service-Worker-Cache umgangen werden soll
- **Phase 2 der Backend-Migration: echte Datei-Uploads statt eingebetteter Base64-Bilder** — Schiffsbild, Ausrüstungs-Merkmal-Bild, Charakter-Portraits und Notizen-Personenbild werden nicht mehr als Base64 im Charakter-JSON gespeichert, sondern als echte Dateien auf den Server hochgeladen (`backend/routes/files.js`, `backend/uploads/`) und nur per kurzer ID referenziert (`ship.imageFileId`, `details.imageFileId`, `metadata.portraits[]`-Einträge, `person.imageFileId`). Das hält das Charakter-JSON klein und behebt damit strukturell die hängenden Syncs bei großen Charakteren (siehe Timeout-Fix weiter unten). `GET /files/:id` ist öffentlich (nicht erratbare Zufalls-ID, da `<img src="...">` keinen Authorization-Header mitschicken kann), Hochladen/Löschen bleibt wie gewohnt durch den Bearer-Token geschützt. Additiv: bereits vorhandene, eingebettete Base64-Bilder bleiben unverändert anzeigbar, kein Zwangs-Migrationsschritt. Optionales Wartungsscript `backend/convert-embedded-images.js` (`--dry-run` zur Vorschau) wandelt vorhandene Base64-Bilder nachträglich in echte Dateien um — einmal gegen die echte Produktivdatenbank gefahren: der Charakter, der zuvor 5,4 MB groß war, liegt jetzt bei 32 KB.
- **Zuletzt geöffneter Charakter wird gemerkt** — App-Neustart bzw. Neuladen der Seite öffnet wieder den zuletzt aktiven Charakter statt immer den alphabetisch ersten (`localStorage`-Schlüssel `traveller_last_character_id`, aktualisiert bei jedem Charakterwechsel/-Anlegen). Die zuletzt gewählte Schiffs-Auswahl (`character.activeShipId`) war bereits Teil der Charakterdaten und blieb dadurch schon vorher über Neustarts erhalten
- **Geburtsdatum** im Metadaten-Tab neben dem Alter-Feld (Freitext, z.B. `1100-001` für Imperialkalender)
- **Weiterbildung: Wochen-Dialog** — `+` öffnet einen Dialog mit Anzahl Wochen + Von/Bis-Datum; Einträge erscheinen als Log unter der Fortschrittsleiste; `−` entfernt den letzten Eintrag
- **Schiff: Finanzen-Tab** — eigene Kasse pro Schiff (`ship.finances.cashCredits` + Transaktionsliste), getrennt vom persönlichen Geld des Charakters. Einnahmen/Ausgaben mit Betrag, Beschreibung und Ingame-Datum erfassen, Transaktionen löschbar mit automatischer Kassenstand-Korrektur
- **Schiff-Finanzen: Wiederkehrende Posten** — analog zum Charakter-Finanzen-Tab: Posten mit Intervall (monatlich, alle 2/6 Monate, wöchentlich, jährlich) anlegen, per Schalter aktivieren/deaktivieren, „📅 Abrechnen"-Dialog verbucht alle aktiven Posten gesammelt als Transaktionen und aktualisiert den Kassenstand (`ship.finances.recurringItems`)
- **Schiff-Finanzen: Schulden** — analog zum Charakter-Finanzen-Tab: Schulden mit Gesamtbetrag, Monatsrate und Gläubiger anlegen, Fortschrittsbalken, „Rate zahlen"-Button verbucht Zahlung als Transaktion und reduziert Kassenstand + Restschuld (`ship.finances.debts`)
- **Finanzen-Tabs: Layout & Reihenfolge vereinheitlicht** — Charakter- und Schiff-Finanzen zeigen die Blöcke jetzt in derselben Reihenfolge (Kontostand, Wiederkehrende Posten, Schulden, Transaktionen) und beide einspaltig untereinander statt der bisherigen 2-Spalten-Anordnung beim Charakter-Tab ab 1024px Breite
- **Kampagnen-Sync für Schiffe** — `isCampaign`-Schiffe werden jetzt tatsächlich per `PUT /campaign/:id/ships` hochgeladen (analog zur Notes-Sync): bei Schiff anlegen/löschen, Kampagnen-Toggle, Sub-Tab-Wechsel (Formularfelder), Status-Tracks, Krit. Treffer, Munition und Finanz-Transaktionen. Damit werden auch Schiffskasse und -Transaktionen mitsynchronisiert, sobald das Schiff als Kampagnen-geteilt markiert ist
- **Krit. Treffer: Notiz je System** — „Details"-Button (zentriert in eigener Spalte) pro System öffnet ein Markdown-Modal zum Festhalten defekter Teile (analog zu den Merkmalen bei Ausrüstung), Button zeigt einen Punkt „•", sobald eine Notiz hinterlegt ist (`ship.critNotes[system]`). Der Dialog hat einen eigenen „✎ Bearbeiten"-Button, unabhängig vom globalen Bearbeitungsmodus der Seite
- **Bewaffnung: Merkmale je Waffe** — analog zu den Krit-Treffer-Notizen jetzt auch bei Schiffswaffen ein „Merkmale"-Button (Markdown-Modal, `weapon.details`) für ausführliche Beschreibungen jenseits des kurzen Traits-Felds
- **Schiffsauswahl in Übersicht-Tab integriert** — der Selektor (Dropdown + Neu/Löschen/Kampagnen-Toggle) erscheint nicht mehr auf allen Sub-Tabs, sondern nur noch im Übersicht-Tab (analog zur Charakterauswahl auf dem Charakter-Tab). Der Schiffsname steht jetzt als Subtitel unter der „Schiff"-Überschrift, sichtbar auf allen Sub-Tabs
- **Geteilte Kampagnen-Schiffe auswählbar & automatische Mannschaft** — die Schiffsauswahl zeigt jetzt auch Kampagnen-Schiffe an, die man selbst noch nicht lokal hat („🏕 Name (Kampagne)"); Auswahl übernimmt eine Kopie zur eigenen Bearbeitung. Die Rollenwahl unter „Meine Rollen an Bord" lebt jetzt auf dem Schiff (`ship.crewRoles[charId]`) statt am Charakter und wird mitsynchronisiert. „Mannschaft" zeigt automatisch eine Zeile pro Rolle jedes Charakters der Kampagne, kombiniert mit weiterhin manuell eintragbaren NPC-Positionen. Beim Hochladen wird `crewRoles` gezielt pro Charakter gemergt, um gleichzeitige Rollenwahl mehrerer Spieler nicht gegenseitig zu überschreiben
- **Selbst gehostetes Sync-Backend (Phase 1, noch nicht scharf geschaltet)** — `backend/server.js` von leerem Grundgerüst zu vollständigem Ersatz für den Cloudflare Worker ausgebaut: SQLite (`node:sqlite`, kein natives Compile nötig) statt KV, 1:1 dieselben Endpunkte wie `cloudflare/worker.js` (Frontend braucht dadurch keine Code-Änderung, nur neue Server-URL/Key im Cloud-Config-Modal). Dazu `backend/migrate-from-kv.js` für die einmalige Datenübernahme, `backend/systemd/` und `backend/cloudflared/` als Vorlagen für den späteren Dauerbetrieb (PC → Raspberry Pi) hinter einem Cloudflare Tunnel statt offener Router-Ports. Datei-Uploads (Bilder/PDFs statt Base64-im-JSON) folgen als Phase 2

### Behoben
- **Kampagnen-geteilter Journal-Eintrag (Session/Person/Ort/Quest) wurde nicht synchronisiert** — `App._doSave()` synchronisierte Kampagnen-Schiffe (`ship.isCampaign`) bei jedem Speichern der Schiffs-Seite, hatte aber kein Äquivalent für die Notizen-Seite. `App._syncMyCampaignEntries()` wurde bisher ausschließlich aus expliziten Handlern in `frontend/js/pages/notes.js` aufgerufen (⁠„← Zurück", Speichern-Button, Löschen, Session aktiv setzen) — Autosave (1,5s-Debounce) und ein Tab-Wechsel über die obere Navigation (statt über den „← Zurück"-Button im Eintrag) liefen dagegen nur über `App._doSave()` und pushten den geteilten Eintrag dadurch nie zur Kampagne, obwohl er lokal korrekt gespeichert war. `_doSave()` synchronisiert Notizen-Seite jetzt nach demselben Muster wie die Schiffs-Seite.
- **E-Mail-/Passwort-Felder im Dark Mode kaum lesbar** — die neuen Login-Felder (Cloud-Konfiguration, „Neuer Charakter"-Dialog) waren weder in der Basis-Formularstyling-Regel noch im Dark-Mode-Override für `input[type="email"]`/`input[type="password"]` erfasst und fielen dadurch auf unstyled Browser-Vorgaben gegen den dunklen Modal-Hintergrund zurück.
- **Verwaiste Dateien beim Löschen eines Charakters/einer Kampagne** — `deleteCharacter()`/`deleteCampaign()` löschten bisher nur die `files`-DB-Zeilen, nicht die tatsächlichen Dateien auf der Platte (seit Anlage der `files`-Tabelle in Phase 1 unbenutzt, jetzt mit den echten Datei-Uploads relevant geworden).
- **Cloud-Sync konnte bei großen Charakteren lautlos für immer hängen bleiben** — `CloudSync.pullCharacter()`/`pushCharacter()` und die meisten `CampaignSync`-Aufrufe hatten (anders als `test()`/`listCharacters()`) kein Timeout. Charaktere mit mehreren eingebetteten Base64-Bildern können mehrere MB groß werden; ein PUT/GET dieser Größe über den Tailscale Funnel (öffentliches Internet, insbesondere von Cross-Origin-Zugriffen wie der GitHub-Page-Version) konnte hängen bleiben, ohne dass `fetch()` je resolved oder rejected — der Sync-Status blieb dauerhaft auf „syncing" stehen, ohne Fehlermeldung, und die Änderung kam nie beim Server an. Alle Cloud-/Kampagnen-Aufrufe haben jetzt ein Timeout (30s für Charakter/Kampagnen-Dokument-Transfers, 5s für kleine Aktionen wie Beitreten/Verlassen), damit ein Hänger wenigstens sichtbar fehlschlägt statt für immer stumm zu bleiben.
- **Kampagnen-Sync: last-write-wins konnte Mitspieler-Änderungen verlieren** — `_syncMyCampaignEntries()`/`_syncMyCampaignShips()` machten bisher ein Lesen-dann-Schreiben über zwei getrennte Requests (`GET /campaign/:id`, dann eigene Einträge anhängen und das komplette Ergebnis per `PUT` zurückschreiben) ohne jede Versionsprüfung — pushten zwei Spieler nah beieinander, konnte der zweite den ersten vollständig überschreiben. Merge läuft jetzt serverseitig atomar innerhalb derselben SQLite-Transaktion wie die bestehenden `/join`/`/leave`-Routen (`backend/db.js` `updateCampaignNotes`/`updateCampaignShips`, wiederverwendet `frontend/js/sync-merge.js` per `require()` aus dem Backend), dadurch entfällt das Race-Fenster komplett und der Client braucht vor dem Push kein `GET` mehr.
  - Nebenbei behoben: externe Kampagnen-Einträge/-Schiffe (`NotesPage._extEntries`, `ShipPage._externalShips`) blendeten gelöschte (`_deleted`) fremde Einträge nicht aus — eine Löschung durch einen Mitspieler blieb bei anderen Spielern dauerhaft sichtbar.
  - Pull-to-refresh aktualisiert jetzt zusätzlich zu den persönlichen Charakterdaten auch die Kampagne, falls der Charakter einer beigetreten ist. Kampagnen-Poll-Intervall von 30s auf 15s gesenkt (gleich wie beim persönlichen Sync).
- **Sync-Konflikt: Änderungen wurden von anderem Gerät zurückgesetzt** — Bei zwei gleichzeitig offenen Geräten mit aktivem Cloud-Sync pushte bisher jedes `_doSave()` (u.a. jeder Tab-Wechsel, auch im reinen Lese-Modus) den kompletten Charakter ungefragt und ohne Prüfung, ob sich wirklich etwas geändert hatte — ein Gerät mit veralteter Kopie im Speicher konnte so beim bloßen Tab-Wechsel die frische Änderung des anderen Geräts überschreiben. Jetzt:
  - **Dirty-Check** vor jedem Push (`Storage.saveCharacter`) — es wird nur noch gepusht, wenn sich der Charakter seit dem letzten Speichern inhaltlich tatsächlich geändert hat.
  - **Item-Level-Merge statt Last-Write-Wins** (`frontend/js/sync-merge.js`): Notizen, Ausrüstung, Finanzen, Werdegang, Training und Schiffe (inkl. Waffen/Schiffsfinanzen) bekommen `updatedAt`/`_deleted`/`deletedAt` pro Eintrag; unterschiedliche Änderungen auf beiden Geräten werden beim Sync zusammengeführt statt dass eine Seite komplett verworfen wird. Löschungen werden als Tombstone übertragen (propagieren korrekt, werden nach 90 Tagen aufgeräumt) statt Einträge einfach zu entfernen.
  - **Optimistische Sperre** zwischen Client und Backend (`If-Unmodified-Since-Version`-Header, `409`-Antwort bei Konflikt) löst bei einem echten Wettlauf automatisch einen Merge-Retry aus (bis zu 3 Versuche), statt stillschweigend zu überschreiben.
  - Nebenbei behoben: `Character.toJSON()` gab verschachtelte Objekte/Arrays bisher per Referenz zurück statt als Kopie — dadurch überschrieben spätere Mutationen des Charakters (z.B. eine neue Session) unbemerkt auch den im Sync-Cache gehaltenen „alten" Stand, wodurch der Dirty-Check nie einen Unterschied erkennen konnte. `toJSON()` liefert jetzt einen echten Deep-Clone (behebt nebenbei auch, dass die Undo-Historie bislang live mitmutierte statt echte Schnappschüsse zu sein).
  - Nebenbei behoben: Ausrüstungs- und Schiffswaffen-Tabellen setzten bei jedem Speichern (auch bei reiner Navigation im Bearbeitungsmodus ohne echte Änderung) einen frischen `updatedAt`-Zeitstempel auf jede Zeile — das hätte den neuen Dirty-Check ausgehebelt und ständig unnötige Pushes ausgelöst. Zeitstempel werden jetzt nur noch bei tatsächlicher Inhaltsänderung gebumpt.
- **Notizen-Bearbeitung: Text durch Sync gelöscht** — Drei Ursachen behoben:
  1. `_syncCloud()` ersetzte `this.currentCharacter` auch wenn `editMode` während des Push/Pull-Awaits auf `true` wechselte. Jetzt wird nach jedem `await` nochmals geprüft.
  2. `renderCurrentPage()` sichert beim Re-Render den aktuellen Formularstand (DOM → character) bevor der neue HTML-String gesetzt wird, sofern ein Notiz-Formular offen ist.
  3. Service Worker cachte alle GET-Anfragen inklusive CloudSync/CampaignSync-API — Cloud-Pull lieferte dadurch veraltete Charakterdaten. Jetzt werden nur noch Same-Origin-Requests (App-Assets) gecacht; API-Aufrufe laufen direkt ans Netz.
- Diverse Orte-/Personen-/Quest-Tabellenfixes aus der vorherigen Session (Spalten-Layout, iOS-Klick-Delegation, Legacy-ID-Koercion, DM-Styling)

---

## [2.0.0] – 2026-07-01

### Neu — Schiff-Feature (MGT2)
- Neuer Tab „Schiff" mit fünf Sub-Tabs: Übersicht, Status, Krit. Treffer, Bewaffnung, Crew & Rollen
- Datenmodell: `character.ships[]`, `character.activeShipId`, `character.shipRoles[shipId]`
- Schiff anlegen, wechseln, löschen — analog zur Charakterverwaltung
- Schiffsbild: Upload als Base64 (nur lokal, nicht in Kampagnen-Sync)
- **Übersicht**: Name, Klasse, TL, Tonnage, Antriebe (M/J/PP), Computer, Sensoren, Betriebskosten, Notizen
- **Status**: Hull und Struktur als Fortschrittsbalken mit +/−, Panzerung, Treibstoff — alles persistiert
- **Krit. Treffer**: 11 MGT2-Systeme × 6 Schadensstufen als interaktives Grid (kein Re-Render bei Toggle)
- **Bewaffnung**: Turrets/Bays/Barbettes mit Munitionszähler
- **Crew & Rollen**: Character wählt Rollen (Pilot, Schütze, Ingenieur, …) für dieses Schiff; Crew-Positionen editierbar
- **Kampf-Tab**: Schiffskampf-Sektion erscheint automatisch wenn `activeShipId` gesetzt und Rollen zugewiesen:
  - Pilot: Entfernungsband (7 Reichweiten)
  - Schütze: Waffenliste mit Munition
  - Ingenieur: Krit-Treffer-Mini-Grid direkt im Kampf-Tab bearbeitbar
  - Sensor-Operator: Sensor Lock Toggle, EW-DM
  - Kapitän: Taktik-DM
- **Kampagnen-Sync**: Worker-Endpunkte `GET/PUT /campaign/:id/ships` bereitgestellt (Bilder werden serverseitig gestripped)
- isCampaign-Flag pro Schiff (Toggle im Schiff-Tab wenn Kampagne aktiv)
- `_migrateShip()` für Rückwärtskompatibilität

---

## [1.9.0] – 2026-07-01

### Geändert
- Ausrüstung- und Finanzen-Tab zu einem gemeinsamen Tab „Ausrüstung" zusammengeführt
- Finanzen erscheinen als eigener Abschnitt unterhalb der Ausrüstungslisten auf derselben Seite
- Ein Tab-Slot wird damit für den kommenden Schiff-Tab frei

---

## [1.8.0] – 2026-07-01

### Geändert
- Kampagnen-Notizen: Sync auf geteilten Pool umgestellt (shared pool, last-write-wins)
- Alle Kampagnenmitglieder können geteilte Einträge jetzt sehen **und bearbeiten**
- Merge-Logik: Einträge werden per ID identifiziert statt per ownerId — einfacher
  und konsistent mit dem geplanten Schiffs-Sync
- `_extEntries()`: zeigt Kampagnen-Einträge die lokal noch nicht vorhanden sind
  (statt nur Einträge anderer anhand ownerId zu filtern)

---

## [1.7.0] – 2026-07-01

### Neu
- Update-Banner: Bei verfügbarer neuer Version erscheint ein Banner mit „Neu laden"-Button (keine automatischen Reloads am Spieltisch)

---

## [1.6.1] – 2026-07-01

### Fixes
- Karte auf iPhone unsichtbar: Container-Höhe für Karte-Seite auf `100dvh` gesetzt, damit die Flex-Höhenkette bis zum iframe-Slot durchgreift

---

## [1.6.0] – 2026-07-01

### Infrastruktur
- Lizenz von MIT auf Mongoose Publishing Traveller Fair Use Policy (2025) umgestellt
- GitHub Issue-Template für Feature Requests angelegt

---

## [1.5.0] – 2026-06-27

### Kampagnensystem
- Kampagne erstellen mit selbstgewählter kurzer ID (z.B. `spinward26`) und Name
- Kampagne beitreten: auswählbare Liste aller verfügbaren Kampagnen + manuelle ID-Eingabe
- Owner-Konzept: nur Ersteller kann Mitglieder entfernen oder Kampagne löschen
- Mitgliederverwaltung: Kick-Button pro Mitglied (nur für Owner sichtbar)
- Kampagne verlassen

### Kampagnen-Notizen (isCampaign-Flag)
- Alle Eintragstypen (Sessions, Personen, Orte, Quests) haben ein isCampaign-Flag
- Geteilte Einträge werden im Log-Tab für alle Kampagnenmitglieder angezeigt
- Camp-Share-Badge (🏕) kennzeichnet geteilte Einträge in der Übersicht
- Checkbox in allen Edit-Formularen; default `true` bei neuen Einträgen in Kampagnen-Chars
- Auto-Sync beim Speichern: eigene geteilten Einträge werden in Kampagnendaten gemergt
- Background-Poll für Kampagnendaten (analog zu Cloud-Sync-Poll)

### Fixes
- Begrüßungsdialog beim ersten Start statt automatischer Charaktererstellung
- Dark Mode: URL- und Passwort-Eingabefelder
- Verbesserte Fehlermeldung bei Cloud-Charakterliste (HTTP-Statuscode)
- URL-Validierung im Verbindungstest (verhindert false positives)
- ☁-Button für Cloud-Einstellungen immer im Header sichtbar

---

## [1.4.0] – 2026-06-26

### Neu
- Cloud-Sync-Toggle für bestehende Charaktere (local ↔ cloud umschalten)
- Laden-Dialog: Charakter aus JSON oder aus Cloud laden (ersetzt separaten Import-Button)
- Cloud-Einstellungen: Worker-URL und API-Key über ⚙-Button nachträglich ändern

### Fixes
- HTTP 405 bei Cloud-Sync behoben (Content-Type-Header aus GET/DELETE entfernt)
- Fehlermeldung beim Push zeigt HTTP-Statuscode

---

## [1.3.1] – 2026-06-26

### Neu
- App-Version im Header angezeigt
- Cache-Busting-Query-Strings auf alle Asset-Imports (verhindert veraltete Caches nach Deploy)

---

## [1.3.0] – 2026-06-26

### Cloud-Sync (Cloudflare)
- Cloudflare Worker: GET / PUT / DELETE für `char:{id}`, Auth via Bearer-Key
- CloudSync-Modul: push/pull, API-Key + Worker-URL in localStorage
- Neuer-Charakter-Dialog: Auswahl local oder cloud bei Erstellung
- Push / Pull im Metadaten-Tab, Sync-Badge mit letztem Sync-Zeitpunkt und Fehlerstatus
- Background-Poll alle 30 s wenn Cloud-Charakter aktiv
- Pull-to-Refresh auf Mobile
- Cloud-Charakterliste: Charaktere aus Cloud auf neues Gerät laden

---

## [1.0.0] – 2026-06-25

### Datenhaltung & Persistenz
- Autosave mit 1,5 s Debounce nach jeder Eingabe
- IndexedDB statt localStorage (kein Speicherlimit)
- JSON-Export / Import (Backup & Geräte-Transfer)

### Charakterverwaltung
- Undo / Versionsverlauf: In-Memory-Undo (↩ + Cmd/Strg+Z) + persistente Versionen in IndexedDB
- Mehrere Porträts mit Pfeil-Navigation (‹ ›), Upload, Löschen

### Kampf
- Physische Attribute und Aktive Rüstung als getrennte Kacheln
- 2×2-Grid: Initiative | Bewaffnung / Attribute | Rüstung / Strahlungsdosis
- Dark Mode für Statusanzeige, Initiative-Buttons, Munition, Erste Hilfe

### Notizen / Log
- Kreuzverweise Session ↔ Person / Ort / Quest (bidirektionale Link-Chips)
- Personen: Rasse-Feld, Status-Default „Lebend", Filter, Bearbeitungsflow
- Orte: Travellermap-Integration, UWP-Dekodierung, Imperialkalender (YYYY-DDD)
- Sessions: Markdown-Editor, Volltext-Suche, Filter, Aktiv-Markierung
- Zeitstempel (createdAt) überall; Sortierung nach Datum / Name / Besuchsdatum
- Fix: `_editTags` wurde nach Autosave genullt

### Karte
- Eigener Karte-Tab mit Travellermap-Iframe (persistent, Safari-kompatibel)
- Vollbild-Karte mit sichtbarer Seitenleisten-Navigation
- Orte direkt aus Log auf Karte verknüpfbar

### UI / UX
- Favicon (Traveller-Stern, Canvas-generiert, Safari-kompatibel)
- Responsives Layout: kompakter Header mobil, Sidebar-Navigation ≥ 1280 px
- Dark Mode (🌙/☀️ Toggle + automatische Erkennung via `prefers-color-scheme`)
- PWA: installierbar auf iOS / iPad / Mac, vollständig offline-fähig
- GitHub Pages: automatisches Deployment bei Push auf main

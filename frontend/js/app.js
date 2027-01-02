/**
 * Hauptanwendungs-Logik
 */
// Laufende App-Version — wird von scripts/bump-version.js mitgebumpt.
// Genutzt vom Import-Versionswächter (Multi-System Phase 0): JSON-Exporte
// können ein _minAppVersion tragen, das der Import hiergegen prüft.
const APP_VERSION = '3.77.1';

const App = {
  currentCharacter: null,
  currentPage: 'metadata',
  editMode: false,
  _autosaveTimer: null,
  _undoStack: [],      // JSON-Strings (nicht Objekte): billiger Gleichheitsvergleich, Groesse messbar
  _undoBytes: 0,
  _MAX_UNDO: 50,
  // Obergrenze fuer den ganzen Rueckgaengig-Stapel (~Zeichen ≈ Bytes). Jeder
  // Eintrag ist eine VOLLE Kopie des Charakters — bei einem Charakter mit
  // alten eingebetteten Base64-Bildern (5 MB) hielten 50 Eintraege rund
  // 270 MB im Speicher, und Safari auf dem iPad lud den Tab neu ("Webseite
  // benoetigt sehr viel Speicher"). Kleine Charaktere behalten 50 Schritte.
  _MAX_UNDO_BYTES: 20 * 1024 * 1024,
  _lastVersionSave: 0,
  _syncState: { status: 'idle', lastSync: null, error: null },
  _pendingPush: false, // lokale Änderung geplant, aber noch nicht auf dem Server bestätigt
  _syncTimer: null,
  _POLL_INTERVAL: 15000,
  _campaignData: null,
  _campaignTimer: null,
  _CAMPAIGN_POLL: 15000,
  _LAST_CHAR_KEY: 'traveller_last_character_id',
  // Read-only-Ansicht fuer Meister, die einen fremden Charakter ueber
  // showCloudCharList() laden (gm-Flag, kein Owner), ODER fuer einen
  // Charakter mit unbekannter System-Kennung (siehe _unknownSystem) - wird
  // bei jedem regulaeren loadCharacter() neu bestimmt.
  _readOnlyView: false,

  // Multi-System Phase 3, Unbekannt-Regel (Plan §3): true, wenn character.system
  // keinem registrierten Manifest entspricht (Import aus neuerer App-Version,
  // Sync von einem Geraet mit einem hier nicht installierten System). Erzwingt
  // read-only (siehe _readOnlyView) und schaltet _system() auf reine Kern-Tabs
  // um, statt MGT2-Tabs ueber fremde Regeldaten zu legen.
  _unknownSystem: false,

  // Minimal-Manifest fuer _unknownSystem: nur die Kern-Seiten, keine
  // System-spezifischen Zusatzvertraege (calendar/currency/labels/… fehlen
  // hier bewusst — jeder App._xxx()-Accessor hat dafuer schon einen
  // neutralen Fallback, siehe deren jeweilige Definition weiter unten).
  _KERN_ONLY_SYSTEM: {
    id: '_unknown', name: 'Unbekanntes System',
    banner: { label: 'Unbekannt', icon: '❓' },
    tabs: [
      { id: 'metadata',  icon: '👤', label: 'Charakter',  page: () => MetadataPage },
      { id: 'equipment', icon: '🎒', label: 'Ausrüstung', page: () => EquipmentPage },
      { id: 'notes',     icon: '📝', label: 'Log',        page: () => NotesPage },
    ],
  },

  // ── System-Manifest (Multi-System Phase 1) ────────────────────────────────
  // Tabs, Seiten und Labels kommen aus dem Manifest des aktiven Regelsystems
  // (SystemRegistry, siehe systems/README.md) statt aus harten Maps.
  // _system() wertet character.system aus — der frühere Todo-Punkt
  // "Regel-System-Switch"; ohne Charakter gilt das Default-System (MGT2).
  _system() {
    if (this._unknownSystem) return this._KERN_ONLY_SYSTEM;
    return SystemRegistry.get(this.currentCharacter?.system);
  },
  _tab(pageName)  { return this._system().tabs.find(t => t.id === pageName) || null; },
  _page(pageName) { return this._tab(pageName)?.page() || null; },
  _pageLabel(pageName) { return this._tab(pageName)?.label || pageName; },

  // Kalender-Vertrag des aktiven Systems (Phase 2): In-Game-Datumsfelder der
  // Kern-Seiten laufen hierüber. Systeme ohne eigenen Kalender bekommen den
  // Fallback: ein schlichtes Textfeld, der Wert bleibt ein sortierbarer String.
  _calendar() {
    return this._system().calendar || {
      label: '',
      placeholder: '',
      renderInput: (id, value) =>
        `<input type="text" id="${id}" value="${String(value ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')}">`,
      attachInput: () => {},
      setInput: (id, value) => {
        const el = document.getElementById(id);
        if (!el || el.value.trim()) return;
        el.value = String(value || '');
        el.dispatchEvent(new Event('input', { bubbles: true }));
      },
    };
  },

  // ── Entitäts-Zusatzfelder (Phase 2): entityExtraFields aus dem Manifest ────
  // Personen/Orte/Quests bekommen je System zusätzliche Felder (z.B. MGT2s
  // Rassen-Auswahl bei Personen) — Kern-Formulare (Notes-Detailformular,
  // Erwähnungs-Popover) und Kern-Neuanlage (Tag-Picker, @-Autocomplete) kennen
  // die Feldliste nicht, sondern rendern/lesen/befüllen sie generisch.
  // Feld-Definition: { key, label, type: 'select'|'text', options?, default? }.
  _entityExtraFields(pluralType) {
    return this._system().entityExtraFields?.[pluralType] || [];
  },

  // Attribut-Kürzel des aktiven Systems (key -> Anzeige-Label), z.B. MGT2s
  // { strength: 'STR', … } oder Delta Greens { str: 'STR', … } — genutzt von
  // der Waffen-Attribut-Auswahl in equipment.js (User-Fund 31.07.2026: dort
  // stand bis dahin MGT2s Liste hart verdrahtet, unabhängig vom aktiven
  // System, z.B. sichtbar bei Delta-Green-Charakteren). Kern-Fallback: leeres
  // Objekt -> Dropdown zeigt nur die "–"-Option (z.B. Universal-Template,
  // das keine feste Attributliste hat, sondern eine freie Name+Wert-Liste).
  _characteristicLabels() {
    return this._system().characteristicLabels || {};
  },

  _escExtra(s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  },

  // Rendert EIN Feld als .form-group (select/number/text) — Basis sowohl für
  // Entitäts- als auch für Metadata-Zusatzfelder (siehe unten).
  _renderExtraFieldHtml(field, value, idPrefix) {
    const id  = `${idPrefix}-${field.key}`;
    const val = value ?? field.default ?? '';
    if (field.type === 'select') {
      const opts = (field.options || []).map(o =>
        `<option value="${this._escExtra(o)}"${String(val) === String(o) ? ' selected' : ''}>${this._escExtra(o)}</option>`
      ).join('');
      return `<div class="form-group"><label>${this._escExtra(field.label)}</label><select id="${id}">${opts}</select></div>`;
    }
    if (field.type === 'number') {
      const attrs = ['min', 'max', 'step']
        .filter(k => field[k] !== undefined)
        .map(k => `${k}="${this._escExtra(field[k])}"`).join(' ');
      return `<div class="form-group"><label>${this._escExtra(field.label)}</label><input type="number" id="${id}" value="${this._escExtra(val)}" ${attrs}></div>`;
    }
    if (field.type === 'textarea') {
      return `<div class="form-group"><label>${this._escExtra(field.label)}</label><textarea id="${id}" rows="${field.rows || 3}">${this._escExtra(val)}</textarea></div>`;
    }
    return `<div class="form-group"><label>${this._escExtra(field.label)}</label><input type="text" id="${id}" value="${this._escExtra(val)}"></div>`;
  },

  // HTML aller Zusatzfelder eines Typs für ein Formular — je ein .form-group,
  // reiht sich also nahtlos in bestehende .detail-form-row/.mp-row ein.
  // idPrefix trennt z.B. das Notes-Detailformular ("extra-") vom gleichzeitig
  // möglichen Erwähnungs-Popover eines ANDEREN Eintrags ("mp-extra-") — beide
  // können pro Feld denselben key haben, dürfen aber nie dieselbe DOM-id
  // tragen (siehe bestehende mp*-Präfixe im Popover für dasselbe Muster).
  _renderExtraFields(pluralType, entity = {}, idPrefix = 'extra') {
    return this._entityExtraFields(pluralType).map(f => this._renderExtraFieldHtml(f, entity[f.key], idPrefix)).join('');
  },

  // Liest alle Zusatzfelder eines Typs aus dem DOM zurück (für save()).
  _readExtraFields(pluralType, idPrefix = 'extra') {
    const out = {};
    this._entityExtraFields(pluralType).forEach(f => {
      const el = document.getElementById(`${idPrefix}-${f.key}`);
      if (el) out[f.key] = el.value;
    });
    return out;
  },

  // Default-Werte aller Zusatzfelder eines Typs (für Neuanlage ohne Formular,
  // z.B. Tag-Picker-Schnellanlage oder @-Autocomplete).
  _extraFieldDefaults(pluralType) {
    const out = {};
    this._entityExtraFields(pluralType).forEach(f => {
      if (f.default !== undefined) out[f.key] = f.default;
    });
    return out;
  },

  // Zusatzfelder, deren Wert vom Default abweicht — für die kompakte
  // Leseansicht (z.B. Rassen-Zeile, nur wenn nicht "Mensch").
  _nonDefaultExtraFields(pluralType, entity = {}) {
    return this._entityExtraFields(pluralType).filter(f => {
      const val = entity[f.key];
      return val && val !== (f.default ?? '');
    });
  },

  // Alters-Grenzen des aktiven Systems fürs Alter-Feld der Kern-Charakterseite
  // (Phase 2, Feld-Audit Fund F3) — Fallback ohne Manifest-Angabe: keine Grenze.
  _ageRange() {
    return this._system().ageRange || [0, 999];
  },

  // ── Währung & Finanz-Kategorien (Phase 2, Feld-Audit Fund F5) ──────────────
  // "Cr" und die Kategorienliste (Sold/Schiff/Handel/…) sind Traveller-Realität,
  // kein Kern-Konzept — Kern-Seiten (finances.js, equipment.js, notes.js)
  // fragen stattdessen hier nach. Fallback ohne Manifest-Angabe: leere Währung
  // bzw. keine Kategorien (dann zeigt finances.js nur den Betrag, keine Badges).
  _currency() {
    return this._system().currency || '';
  },

  _financeCategories() {
    return this._system().financeCategories || [];
  },

  // Label + CSS-Klasse zu einem Kategorie-Key. Unbekannter/fehlender Key
  // fällt auf die letzte definierte Kategorie zurück (bei MGT2 "Sonstiges") —
  // dieselbe Fallback-Semantik wie das bisherige, jetzt ersetzte _catMeta().
  _categoryMeta(key) {
    const cats = this._financeCategories();
    if (!cats.length) return { label: key || '', cls: '' };
    const found = cats.find(c => c.key === key) || cats[cats.length - 1];
    return { label: found.label, cls: `cat-${found.key}` };
  },

  // Kategorie, die automatisch gebuchte Transaktionen bekommen (Schuldenrate,
  // Abrechnung wiederkehrender Posten) — je ein Manifest-Key, Fallback: erste
  // definierte Kategorie bzw. '' ohne jede Kategorienliste.
  _defaultDebtCategory() {
    return this._system().defaultDebtCategory ?? this._financeCategories()[0]?.key ?? '';
  },
  _defaultSettleCategory() {
    return this._system().defaultSettleCategory ?? this._financeCategories()[0]?.key ?? '';
  },

  // ── Begriffs-Labels (Phase 2): labels aus dem Manifest ──────────────────────
  // "Quest"/"Session" sind MGT2-Vokabular, kein Kern-Konzept — ein künftiges
  // System (z.B. Delta Green) nennt es "Operation"/"Einsatzbericht". Das
  // Log-Paket (notes.js, Popover, @-Autocomplete) baut seine Texte mit
  // App._label(key) statt harter deutscher Wörter. Fallback ohne
  // Manifest-Angabe: die MGT2-Begriffe, damit ein Kern-Grep nach neuen
  // Systemen nie auf einen leeren String trifft.
  //
  // homeworld ergänzt (Delta-Green-Planung, Feld-Audit F3 nachgeholt):
  // metadata.js zeigte "Heimatplanet" bisher hart verdrahtet, unpassend für
  // ein Gegenwarts-Setting ohne Planeten (z.B. Delta Green: "Wohnort").
  _LABEL_DEFAULTS: {
    quest: 'Quest', quests: 'Quests', session: 'Session', sessions: 'Sessions',
    homeworld: 'Heimatplanet',
  },
  _label(key) {
    return this._system().labels?.[key] || this._LABEL_DEFAULTS[key] || key;
  },

  // ── Charakter-Zusatzfelder (Phase 2): metadataExtraFields aus dem Manifest ─
  // Hausregel-Felder auf der Kern-Charakterseite (z.B. MGT2s Helden XP) —
  // liegen weiterhin unter character.metadata (Bestandsschutz, keine neue
  // Datenstruktur), aber die Kern-Seite kennt Feldliste/Label/Grenzen nicht.
  // Feld-Definition: { key, label, type: 'number'|'text', min?, max?, step?, default? }.
  _metadataExtraFields() {
    return this._system().metadataExtraFields || [];
  },

  _renderMetadataExtraFields(meta = {}) {
    return this._metadataExtraFields().map(f => this._renderExtraFieldHtml(f, meta[f.key], 'meta-extra')).join('');
  },

  // Leseansicht: gleiche "<strong>Label:</strong> Wert"-Zeile wie die
  // übrigen Kern-Felder auf der Charakterseite. textarea-Felder brechen
  // Label und mehrzeiligen Text stattdessen auf zwei Zeilen auf (sonst
  // liefe ein langer Fließtext direkt hinterm Label zusammen).
  _renderMetadataExtraFieldsView(meta = {}) {
    return this._metadataExtraFields().map(f => {
      const val = this._escExtra(meta[f.key] ?? f.default ?? '');
      if (f.type === 'textarea') {
        return `<div><strong>${this._escExtra(f.label)}:</strong><div class="meta-extra-textarea-view">${val || '–'}</div></div>`;
      }
      return `<div><strong>${this._escExtra(f.label)}:</strong> ${val}</div>`;
    }).join('');
  },

  // Liest alle Metadata-Zusatzfelder aus dem DOM (für save()); Zahlenfelder
  // werden auf min/max geklemmt, damit ein leeres/ungültiges Feld nie NaN
  // oder einen Wert außerhalb der Systemgrenzen speichert.
  _readMetadataExtraFields() {
    const out = {};
    this._metadataExtraFields().forEach(f => {
      const el = document.getElementById(`meta-extra-${f.key}`);
      if (!el) return;
      if (f.type === 'number') {
        let n = parseInt(el.value);
        if (isNaN(n)) n = f.default ?? 0;
        if (f.min !== undefined) n = Math.max(f.min, n);
        if (f.max !== undefined) n = Math.min(f.max, n);
        out[f.key] = n;
      } else {
        out[f.key] = el.value;
      }
    });
    return out;
  },

  // ── Kern-Baustein "career-background" (Phase 2, Feld-Audit Fund F1) ────────
  // Prägende Ereignisse / Hintergrund & Persönlichkeit / Favoriten-Kontakte
  // (siehe pages/career-background.js) sind spielunabhängig, ihr Datenpfad auf
  // character aber Bestandsschutz-abhängig: MGT2 hält sie weiterhin unter
  // career.background/career.keyEvents, ein künftiges System ohne eigene
  // Angabe bekommt die Namespace-Regel-konformen Kern-Felder
  // systemData.background/systemData.keyEvents.
  //
  // KRITISCHER FUND (Delta-Green-Planung, behoben 23.07.2026): der Fallback
  // zeigte bis hierher auf die BLANKEN Top-Level-Feldnamen 'background'/
  // 'keyEvents' statt auf systemData.* — nie getestet, weil Universal (das
  // einzige bisherige neue System) keinen Werdegang-Tab hat und
  // CareerBackground nie aufruft. Der Fehler: _pathEnsure() hätte
  // character.background als NEUE Top-Level-Eigenschaft direkt aufs Objekt
  // gesetzt, nicht über den Konstruktor — da 'background'/'keyEvents' weder
  // in Character._KNOWN_KEYS stehen noch im einmaligen Konstruktions-
  // Passthrough gelandet wären, hätte toJSON() jede Eingabe in diesen
  // Feldern beim nächsten Speichern stillschweigend verworfen. Exakt dieselbe
  // Fehlerklasse wie der systemData-Bug, der in Phase 4 zum bekannten Feld
  // gemacht wurde.
  _backgroundPath() {
    return this._system().backgroundPath || 'systemData.background';
  },
  _keyEventsPath() {
    return this._system().keyEventsPath || 'systemData.keyEvents';
  },

  // Baut Tab-Leiste und Seiten-Container aus dem Manifest — exakt das Markup,
  // das zuvor hart in index.html stand. Läuft vor setupEventListeners(),
  // damit die Tab-Klick-Listener die generierten Buttons finden.
  _buildTabs() {
    const sys = this._system();
    const nav = document.querySelector('.tab-navigation');
    nav.innerHTML = sys.tabs.map(t => `
      <button class="tab-btn${t.id === this.currentPage ? ' active' : ''}" data-page="${t.id}">
        <span class="tab-icon">${t.icon}</span>
        <span class="tab-label">${t.label}</span>
      </button>`).join('');
    const content = document.querySelector('main.content');
    content.querySelectorAll('.page-content').forEach(el => el.remove());
    sys.tabs.forEach(t => {
      const div = document.createElement('div');
      div.id = `${t.id}-page`;
      div.className = 'page-content' + (t.id === this.currentPage ? ' active' : '');
      content.appendChild(div);
    });
  },

  init() {
    this._buildTabs();
    this.initDarkMode();
    this.setupEventListeners();
    this._initPullToRefresh();
    DiceRoller.init();
    PdfExport.init();

    const characters = Storage.listCharacters();
    if (characters.length > 0) {
      const lastId = localStorage.getItem(this._LAST_CHAR_KEY);
      const stillExists = lastId && characters.some(c => c.id === lastId);
      this.loadCharacter(stillExists ? lastId : characters[0].id);
    } else {
      this.showLoadCharDialog(true);
    }

    this.updateEditButton();
  },

  setupEventListeners() {
    // Tab-Navigation. Delegiert auf den (statischen) Container statt auf die
    // einzelnen Buttons: _buildTabs() ersetzt deren innerHTML beim Wechsel auf
    // einen Charakter eines anderen Regelsystems (Multi-System Phase 3) — an
    // die alten Button-Elemente gebundene Listener wären damit weg.
    document.querySelector('.tab-navigation').addEventListener('click', (e) => {
      const target = e.target.closest('.tab-btn');
      if (target) this.switchPage(target.dataset.page);
    });

    // Globale Header-Buttons
    document.getElementById('headerBrand')?.addEventListener('click', () => location.reload());
    document.getElementById('toggleEditBtn').addEventListener('click', () => this.toggleEditMode());
    document.getElementById('undoBtn').addEventListener('click', () => this.undo());
    document.getElementById('historyBtn').addEventListener('click', () => this.showVersionHistory());
    document.getElementById('cloudConfigHeaderBtn').addEventListener('click', () => this.showCloudConfig());
    document.getElementById('darkModeBtn').addEventListener('click', () => this.toggleDarkMode());
    document.getElementById('closeVersionModal').addEventListener('click', () => {
      document.getElementById('versionModal').classList.remove('visible');
    });

    // Autosave: jede Eingabe im Content-Bereich mit Debounce speichern
    document.querySelector('.content').addEventListener('input',  () => this._scheduleAutosave());
    document.querySelector('.content').addEventListener('change', () => this._scheduleAutosave());

    // Undo keyboard shortcut (nur außerhalb von Eingabefeldern)
    document.addEventListener('keydown', e => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'z') {
        const tag = document.activeElement?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && !document.activeElement?.isContentEditable) {
          e.preventDefault();
          this.undo();
        }
      }
    });

    // Tastenkürzel Bearbeitungsmodus: E betritt ihn (nur außerhalb von
    // Eingabefeldern), Strg+E bzw. auf Apple-Geräten ⌘E verlässt ihn samt
    // Speichern – auch direkt aus einem Textfeld heraus. Ctrl+E bleibt auf
    // dem Mac bewusst frei (dort „ans Zeilenende“ in Textfeldern).
    document.addEventListener('keydown', e => this._onEditShortcut(e));

    // Kampagnen-Modal
    document.getElementById('campaignModalClose').addEventListener('click', () => {
      document.getElementById('campaignModal').classList.remove('visible');
    });
    document.getElementById('campaignCreateBtn').addEventListener('click', () => this.createCampaign());
    document.getElementById('campaignJoinBtn').addEventListener('click',   () => this.joinCampaign());

    // Laden-Modal schließen
    document.getElementById('loadCharClose').addEventListener('click', () => {
      document.getElementById('loadCharModal').classList.remove('visible');
    });

    // Neuer Charakter (nur im Willkommen-Modus sichtbar)
    document.getElementById('lcNewBtn').addEventListener('click', () => {
      document.getElementById('loadCharModal').classList.remove('visible');
      this.createNewCharacter();
    });

    // Laden aus JSON
    document.getElementById('lcJsonBtn').addEventListener('click', () => {
      document.getElementById('loadCharModal').classList.remove('visible');
      document.getElementById('importCharFile').click();
    });

    // Laden aus Cloud. Falls noch nicht konfiguriert (Erststart): erst das
    // Konfigurations-/Login-Modal durchlaufen und DANACH die Charakterliste
    // zeigen — vorher endete der Ablauf nach dem Login im Nichts und die
    // ladbaren Cloud-Charaktere erschienen nie.
    document.getElementById('lcCloudBtn').addEventListener('click', async () => {
      document.getElementById('loadCharModal').classList.remove('visible');
      if (!CloudSync.isConfigured()) {
        await this._awaitCloudConfig();
        if (!CloudSync.isConfigured()) {
          // Abgebrochen ohne Login: beim Erststart (noch kein Charakter)
          // zurück zum Willkommen-Dialog statt in einer leeren App zu enden.
          if (Storage.listCharacters().length === 0) this.showLoadCharDialog(true);
          return;
        }
      }
      this.showCloudCharList();
    });

    // JSON-Datei eingelesen
    document.getElementById('importCharFile').addEventListener('change', (e) => this._importJSON(e));

    // Cloud-Charakter-Modal schließen. Beim Erststart (noch kein Charakter
    // geladen) zurück zum Willkommen-Dialog statt in einer leeren App zu enden.
    document.getElementById('cloudCharClose').addEventListener('click', () => {
      document.getElementById('cloudCharModal').classList.remove('visible');
      if (!this.currentCharacter && Storage.listCharacters().length === 0) {
        this.showLoadCharDialog(true);
      }
    });

    // Cloud-Einstellungen-Modal schließen
    document.getElementById('cloudConfigClose').addEventListener('click', () => {
      document.getElementById('cloudConfigModal').classList.remove('visible');
    });

    // Charakter-Selector-Buttons leben jetzt in MetadataPage.attachListeners()
  },

  // ── Charakter laden/wechseln ────────────────────────────────────────────
  // readOnly: true fuer Meister, die einen fremden Charakter betrachten (siehe
  // showCloudCharList()). Muss hier gesetzt werden statt erst danach - diese
  // Funktion loest weiter unten synchron _syncCloud() aus, das bei einem noch
  // ausstehenden Push sofort _pushToCloud() aufruft; ein "danach" gesetztes
  // _readOnlyView wuerde dieses erste Flush-Push nicht mehr rechtzeitig stoppen.
  loadCharacter(id, readOnly = false) {
    const previousSystem = this.currentCharacter?.system;
    this.currentCharacter = Storage.loadCharacter(id);
    if (!this.currentCharacter) { console.error('Charakter nicht gefunden:', id); return; }
    window.currentCharacter = this.currentCharacter;
    localStorage.setItem(this._LAST_CHAR_KEY, id);
    // Unbekannt-Regel (Multi-System Phase 3, Plan §3): eine System-Kennung,
    // die diese Installation nicht registriert hat, erzwingt read-only —
    // dieselbe Sperre wie bei der Meister-Fremdansicht (readOnly-Parameter).
    this._unknownSystem = !SystemRegistry.has(this.currentCharacter.system);
    this._readOnlyView = readOnly || this._unknownSystem;
    this._loadSyncBase(id);
    this._updateUnknownSystemBanner();
    this.editMode = false;
    this._undoStack = [];
    this._undoBytes = 0;
    this._updateUndoBtn();
    this._updateHeaderName(); this._updateHeaderBanner(); DiceRoller.updateVisibility(); PdfExport.updateVisibility();
    this._syncState = { status: 'idle', lastSync: null, error: null };
    this._pendingPush = false;
    this._campaignData = null;

    // Multi-System Phase 3: wechselt der Charakter das Regelsystem (oder ist
    // dessen Kennung unbekannt), muss die Tab-Leiste neu aus dem passenden
    // Manifest aufgebaut werden — sonst zeigt sie noch die Tabs des vorherigen
    // Charakters. currentPage zuerst pruefen: existiert die gerade offene
    // Seite im Zielsystem nicht (z.B. Schiff), landet man auf dem Charakter-Tab.
    if (this.currentCharacter.system !== previousSystem || this._unknownSystem) {
      if (!this._tab(this.currentPage)) this.currentPage = 'metadata';
      this._buildTabs();
    }

    if (this.currentCharacter.syncMode === 'cloud') {
      this._startCloudPoll();
      this._syncCloud();
    } else {
      this._stopCloudPoll();
    }

    if (this.currentCharacter.campaignId) {
      this._loadCampaignData(this.currentCharacter.campaignId);
    } else {
      this._stopCampaignPoll();
    }

    this.renderCurrentPage();
    this.showStatus(`${this.currentCharacter.metadata.name || 'Charakter'} geladen`, 'success');
  },

  // Manifest-Vertrag "defaultSkills" (optional, string[]): Namen, mit denen
  // character.systemData.skills bei der Neuanlage vorbefüllt wird (User-
  // Wunsch 25.07.2026, Delta Green — Namen vom offiziellen Charakterbogen
  // übernommen, bewusst OHNE die dort abgedruckten Prozentwerte, siehe
  // delta-green/manifest.js). Nur für BRANDNEUE Charaktere, keine
  // rückwirkende Migration von Bestandscharakteren. Rein generischer
  // Kern-Mechanismus (wie entityExtraFields/metadataExtraFields) — jedes
  // System, das Fertigkeiten unter systemData.skills führt (aktuell
  // Universal und Delta Green), kann ihn nutzen; Werte starten immer bei 0,
  // wie ein manuell per "+ Fertigkeit" hinzugefügter Eintrag.
  _seedDefaultSkills(char, manifest) {
    const names = manifest?.defaultSkills;
    if (!names || !names.length) return;
    const now = new Date().toISOString();
    char.systemData.skills = names.map(name => ({
      id: CoreWidgets._uid(), name, value: 0, createdAt: now, updatedAt: now,
    }));
  },

  // Für Bestandscharaktere (vor Einführung von defaultSkills angelegt, oder
  // nach versehentlichem Löschen): DgStatsPage nutzt das für den
  // "Standard-Fertigkeiten ergänzen"-Knopf (nur fehlende Namen hinzufügen,
  // siehe pages/stats.js).
  _defaultSkills() {
    return this._system().defaultSkills || [];
  },

  // PDF-Export (pdf-export.js): Array von Tab-IDs, die exportiert werden
  // sollen (Reihenfolge = Druck-Reihenfolge). Ohne diesen Manifest-
  // Schlüssel bleibt der Druck-Knopf unsichtbar (siehe
  // PdfExport.updateVisibility()) — aktuell nur bei Delta Green gesetzt.
  _printTabs() {
    return this._system().printTabs || [];
  },

  async createNewCharacter() {
    const result = await this._showNewCharDialog();
    if (result === null) return;

    const char = new Character({ system: result.systemId, syncMode: result.syncMode });
    this._seedDefaultSkills(char, SystemRegistry.get(result.systemId));
    Storage.saveCharacter(char);
    this.currentCharacter = char;
    window.currentCharacter = char;
    localStorage.setItem(this._LAST_CHAR_KEY, char.id);
    this._undoStack = [];
    this._undoBytes = 0;
    this._updateUndoBtn();
    this.editMode = true;
    this._syncState = { status: 'idle', lastSync: null, error: null };
    // Neuanlage wählt immer ein registriertes System (siehe Systemwahl-Schritt
    // unten) — nie schreibgeschützt/unbekannt, unabhängig vom Vorzustand.
    this._unknownSystem = false;
    this._readOnlyView  = false;
    this._updateUnknownSystemBanner();
    this._updateHeaderName(); this._updateHeaderBanner(); DiceRoller.updateVisibility(); PdfExport.updateVisibility();
    // Tab-Leiste neu aufbauen: das neue System kann von dem des zuvor
    // offenen Charakters abweichen (Multi-System Phase 3).
    this._buildTabs();

    if (result.syncMode === 'cloud') {
      this._startCloudPoll();
      this._pushToCloud();
    } else {
      this._stopCloudPoll();
    }

    if (this.currentPage !== 'metadata') {
      this.switchPage('metadata');
    } else {
      this.renderCurrentPage();
    }
    this.showStatus('Neuer Charakter erstellt', 'success');
  },

  // Resolve-Wert: { syncMode: 'local'|'cloud', systemId } oder null bei Abbruch.
  _showNewCharDialog() {
    return new Promise(resolve => {
      const modal        = document.getElementById('newCharModal');
      const step0        = document.getElementById('ncStep0');
      const step1        = document.getElementById('ncStep1');
      const step2        = document.getElementById('ncStep2');
      const step3        = document.getElementById('ncStep3');
      const step1BackRow = document.getElementById('ncStep1BackRow');
      const testEl        = document.getElementById('ncTestResult');
      const loginEl       = document.getElementById('ncLoginResult');

      // Systemwahl (Multi-System Phase 3, Feld-Audit/Plan §4 Phase 3): nur
      // bei mehr als einem registrierten System ein eigener Schritt — mit
      // genau einem System (heute: nur MGT2) bleibt das Verhalten wie vorher.
      const systems  = SystemRegistry.list();
      const hasChoice = systems.length > 1;
      let systemId = systems[0]?.id || SystemRegistry.get().id;

      const showStep = n => {
        step0.style.display = n === 0 ? '' : 'none';
        step1.style.display = n === 1 ? '' : 'none';
        step2.style.display = n === 2 ? '' : 'none';
        step3.style.display = n === 3 ? '' : 'none';
      };

      if (hasChoice) {
        document.getElementById('ncSystemChoices').innerHTML = systems.map(s => `
          <button class="nc-choice-btn" data-system="${s.id}">
            <span class="nc-choice-icon">🎲</span>
            <span class="nc-choice-label">${s.name}</span>
          </button>`).join('');
        step1BackRow.style.display = '';
        showStep(0);
      } else {
        step1BackRow.style.display = 'none';
        showStep(1);
      }
      testEl.textContent  = '';
      testEl.className    = 'nc-test-result';
      loginEl.textContent = '';
      loginEl.className   = 'nc-test-result';
      if (CloudSync.getWorkerUrl()) document.getElementById('ncWorkerUrl').value = CloudSync.getWorkerUrl();

      modal.classList.add('visible');

      const close = syncMode => {
        modal.classList.remove('visible');
        resolve(syncMode === null ? null : { syncMode, systemId });
      };

      document.getElementById('ncCancelBtn').onclick = () => close(null);
      document.querySelectorAll('#ncSystemChoices .nc-choice-btn').forEach(btn => {
        btn.onclick = () => { systemId = btn.dataset.system; showStep(1); };
      });
      document.getElementById('ncBackBtn0').onclick = () => showStep(0);
      document.getElementById('ncLocalBtn').onclick  = () => close('local');
      document.getElementById('ncCloudBtn').onclick  = () => {
        if (CloudSync.isConfigured()) { close('cloud'); return; }
        showStep(2);
      };
      document.getElementById('ncBackBtn').onclick  = () => showStep(1);
      document.getElementById('ncBackBtn2').onclick = () => showStep(2);
      document.getElementById('ncTestBtn').onclick = async () => {
        const url = document.getElementById('ncWorkerUrl').value.trim();
        if (!url) { testEl.textContent = '⚠ URL angeben'; return; }
        const btn = document.getElementById('ncTestBtn');
        btn.disabled = true;
        testEl.textContent = '⏳ Teste …';
        testEl.className   = 'nc-test-result';
        const r = await CloudSync.test(url);
        btn.disabled = false;
        if (r.ok) {
          testEl.textContent = '✓ Verbindung OK';
          testEl.className   = 'nc-test-result nc-test-ok';
        } else {
          testEl.textContent = `✗ Fehler (${r.status || r.error || 'Timeout'})`;
          testEl.className   = 'nc-test-result nc-test-error';
        }
      };
      document.getElementById('ncNextBtn').onclick = () => showStep(3);
      document.getElementById('ncCreateBtn').onclick = async () => {
        const url      = document.getElementById('ncWorkerUrl').value.trim();
        const email    = document.getElementById('ncEmail').value.trim();
        const password = document.getElementById('ncPassword').value;
        if (!email || password.length < 8) { loginEl.textContent = '⚠ E-Mail und Passwort (min. 8 Zeichen) angeben'; return; }
        const btn = document.getElementById('ncCreateBtn');
        btn.disabled = true;
        loginEl.textContent = '⏳ Melde an …';
        loginEl.className   = 'nc-test-result';
        const r = await AuthAPI.login(url, email, password);
        btn.disabled = false;
        if (r.ok) { close('cloud'); return; }
        loginEl.textContent = `✗ ${r.error || 'Anmeldung fehlgeschlagen'}`;
        loginEl.className   = 'nc-test-result nc-test-error';
      };
    });
  },

  deleteCharacter() {
    if (!this.currentCharacter) return;
    const name    = this.currentCharacter.metadata.name || 'Charakter';
    const isCloud = this.currentCharacter.syncMode === 'cloud';
    const charId  = this.currentCharacter.id;
    if (!confirm(`„${name}" wirklich löschen?`)) return;

    Storage.deleteCharacter(charId);
    this._stopCloudPoll();
    if (isCloud) CloudSync.deleteCharacter(charId);
    this.currentCharacter = null;
    window.currentCharacter = null;

    const characters = Storage.listCharacters();
    if (characters.length > 0) {
      this.loadCharacter(characters[0].id);
    } else {
      this.createNewCharacter();
    }
    this.showStatus('Charakter gelöscht', 'success');
  },

  // ── Speichern ───────────────────────────────────────────────────────────
  _scheduleAutosave() {
    clearTimeout(this._autosaveTimer);
    this._autosaveTimer = setTimeout(() => this._doSave(), 1500);
  },

  saveCharacter() {
    this._doSave();
  },

  _doSave(saveVersion = false, versionMeta = null) {
    if (!this.currentCharacter) return;

    // Snapshot vor page.save(), damit undo den Pre-Save-Zustand wiederherstellt
    this._takeSnapshot();

    const page = this._page(this.currentPage);
    if (page && page.save) page.save(this.currentCharacter);

    if (Storage.saveCharacter(this.currentCharacter)) {
      this._updateHeaderName(); this._updateHeaderBanner(); DiceRoller.updateVisibility(); PdfExport.updateVisibility();
      if (saveVersion) this._saveVersion(versionMeta);
      // Kein direkter _pushToCloud()-Aufruf hier: Storage.saveCharacter() plant
      // selbst schon einen (dirty-geprüften) Push, sobald sich wirklich etwas
      // geändert hat. Ein zweiter, unconditional Push hier würde genau den
      // Bug zurückbringen, den der Dirty-Check beheben soll (siehe storage.js).
      if (this.currentPage === 'ship' && this.currentCharacter.campaignId) this._syncMyCampaignShips();
      if (this.currentPage === 'notes' && this.currentCharacter.campaignId) this._syncMyCampaignEntries();
    } else {
      const e = Storage.lastError;
      const isQuota = e instanceof DOMException &&
        (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED');
      this.showStatus(
        isQuota ? 'Speicher voll! Bilder entfernen oder Daten exportieren.' : 'Fehler beim Speichern',
        'error'
      );
    }
  },

  _takeSnapshot() {
    if (!this.currentCharacter) return;
    const snap = JSON.stringify(this.currentCharacter.toJSON());
    // Unveraenderter Stand (z.B. reiner Tabwechsel im Lesemodus) → keine
    // weitere identische Kopie. Vorher landete jeder Tabwechsel im Stapel,
    // und "Rueckgaengig" musste mehrfach gedrueckt werden, bis sich sichtbar
    // etwas tat.
    if (snap === this._undoStack[this._undoStack.length - 1]) return;
    this._undoStack.push(snap);
    this._undoBytes += snap.length;
    // Aelteste Eintraege verwerfen, bis Anzahl UND Gesamtgroesse passen —
    // den juengsten aber immer behalten, sonst ginge Rueckgaengig bei sehr
    // grossen Charakteren gar nicht mehr.
    while (this._undoStack.length > 1 &&
           (this._undoStack.length > this._MAX_UNDO || this._undoBytes > this._MAX_UNDO_BYTES)) {
      this._undoBytes -= this._undoStack.shift().length;
    }
    this._updateUndoBtn();
  },

  // Änderung auf alle Undo-Schritte anwenden (fn bearbeitet das JSON direkt)
  _replaceInUndo(fn) {
    this._undoStack = this._undoStack.map(s => { const json = JSON.parse(s); fn(json); return JSON.stringify(json); });
    this._undoBytes = this._undoStack.reduce((sum, s) => sum + s.length, 0);
  },

  _saveVersion(meta = null) {
    const now = Date.now();
    // Drossel gilt nur fuer ungetaggte (Tab-Wechsel-)Versionen - eine mit
    // Seite getaggte (Bearbeitungsmodus verlassen) soll nie stillschweigend
    // wegfallen, nur weil kurz zuvor ein reiner Tab-Wechsel gespeichert hat.
    if (!meta && now - this._lastVersionSave < 30000) return; // max. eine ungetaggte Version pro 30s
    this._lastVersionSave = now;
    Storage.saveVersion(this.currentCharacter.id, this.currentCharacter.toJSON(), meta);
  },

  // Schiffsfelder, deren aktueller Wert von einem Mitspieler stammt:
  // "schiffId|feld" bzw. "schiffId|liste|eintragId" → Zeitstempel (gefüllt in
  // _mergeCampaignShipsBack).
  _crewFields: new Map(),

  // Rückgängig betrifft nur eigene Änderungen: was Mitspieler seit dem
  // Snapshot am Schiff geändert haben, bleibt stehen. Zurückgesetzte Einträge
  // bekommen einen frischen Stempel und neu angelegte einen Tombstone, sonst
  // holt der nächste Abgleich den rückgängig gemachten Stand wieder aus der
  // Kampagne. keep = Protokollzeilen ohne eigenen Undo-Schritt (reine Würfe).
  _keepCrewChanges(before, after) {
    const now = new Date().toISOString();
    (after.ships || []).forEach(ship => {
      const cur = (before?.ships || []).find(s => s.id === ship.id);
      if (!cur) return;
      Object.entries(cur.fieldTs || {}).forEach(([path, ts]) => {
        if (this._crewFields.get(`${ship.id}|${path}`) !== ts) return;
        SyncMerge._setShipField(ship, path, SyncMerge._getShipField(cur, path));
        ship.fieldTs = { ...ship.fieldTs, [path]: ts };
      });
      SyncMerge._SHIP_LISTS.forEach(path => {
        const list = new Map((SyncMerge._getShipField(ship, path) || []).map(x => [x.id, x]));
        (SyncMerge._getShipField(cur, path) || []).forEach(item => {
          const old  = list.get(item.id);
          const crew = this._crewFields.get(`${ship.id}|${path}|${item.id}`) === item.updatedAt;
          if (crew || (!old && (item.keep || item._deleted))) list.set(item.id, item);
          else if (!old) list.set(item.id, { ...item, _deleted: true, deletedAt: now, updatedAt: now });
          else if (JSON.stringify(old) !== JSON.stringify(item)) old.updatedAt = now;
        });
        SyncMerge._setShipField(ship, path, [...list.values()]);
      });
      SyncMerge.recalcCash(ship);
    });
  },

  undo() {
    if (!this._undoStack.length) return;
    const snap = this._undoStack.pop();
    this._undoBytes -= snap.length;
    const before = this.currentCharacter;
    this.currentCharacter = Character.fromJSON(JSON.parse(snap));
    this._adoptRestored(before, this.currentCharacter);
    window.currentCharacter = this.currentCharacter;
    this._keepCrewChanges(before, this.currentCharacter);
    Storage.saveCharacter(this.currentCharacter);
    if (this.currentCharacter.campaignId) this._syncMyCampaignShips();
    this._updateHeaderName(); this._updateHeaderBanner(); DiceRoller.updateVisibility(); PdfExport.updateVisibility();
    this.renderCurrentPage();
    this._updateUndoBtn();
    this.showStatus('Rückgängig', 'success');
  },

  _updateUndoBtn() {
    const btn = document.getElementById('undoBtn');
    if (btn) btn.disabled = this._undoStack.length === 0;
  },

  async showVersionHistory() {
    if (!this.currentCharacter) return;
    const modal = document.getElementById('versionModal');
    const list  = document.getElementById('versionList');
    list.innerHTML = '<p class="vh-loading">Lade …</p>';
    modal.classList.add('visible');

    const versions = await Storage.listVersions(this.currentCharacter.id);
    if (!versions.length) {
      list.innerHTML = '<p class="vh-empty">Noch keine Versionen gespeichert.<br>Versionen werden beim Tab-Wechsel und nach dem Fertigstellen angelegt.</p>';
      return;
    }
    list.innerHTML = versions.map(v => `
      <button class="vh-item" data-vid="${v.id}">
        <span class="vh-time">${this._fmtVersionTime(v.timestamp)}</span>
        <span class="vh-name">${this._esc(v.name || 'Namenlos')}</span>
        ${v.page ? `<span class="vh-page">${this._esc(this._pageLabel(v.page))}</span>` : ''}
      </button>`).join('');

    list.querySelectorAll('.vh-item').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!confirm('Version wirklich wiederherstellen? Der aktuelle Stand wird als Undo-Schritt gespeichert.')) return;
        const version = await Storage.loadVersion(btn.dataset.vid);
        if (!version) return;
        this._takeSnapshot();
        const before = this.currentCharacter;
        this.currentCharacter = Character.fromJSON(version.data);
        this._adoptRestored(before, this.currentCharacter);
        window.currentCharacter = this.currentCharacter;
        Storage.saveCharacter(this.currentCharacter);
        this._updateHeaderName(); this._updateHeaderBanner(); DiceRoller.updateVisibility(); PdfExport.updateVisibility();
        this.renderCurrentPage();
        this._updateUndoBtn();
        modal.classList.remove('visible');
        this.showStatus('Version wiederhergestellt', 'success');
      });
    });
  },

  _fmtVersionTime(ts) {
    return new Date(ts).toLocaleString('de-DE', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
  },

  _esc(s) {
    return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  },

  // ── Seiten-Navigation ───────────────────────────────────────────────────
  switchPage(pageName) {
    if (!this._page(pageName)) return;

    clearTimeout(this._autosaveTimer);
    this._doSave(true);

    this.currentPage = pageName;

    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.page === pageName);
    });

    this.renderCurrentPage();
  },

  // Alarm-Farbschema: das Regelsystem entscheidet, wann es gilt (MGT2: Schiff
  // auf Gefechtsstation), siehe Manifest-Schlüssel isAlert.
  _updateAlert() {
    document.body.classList.toggle('red-alert', !!this._system().isAlert?.(this.currentCharacter));
  },

  renderCurrentPage() {
    TableFilter.close(); // offenes Filtermenü gehört zur alten Tabelle
    if (!this.currentCharacter) return;

    window.currentCharacter = this.currentCharacter;

    const page = this._page(this.currentPage);
    if (!page) return;

    // Beim Re-Render während einer aktiven Notiz-Bearbeitung den DOM-Stand zuerst
    // sichern, damit ungespeicherter Text nicht durch den Render überschrieben wird.
    // Nur wenn das passende Formular-Element auch wirklich im DOM existiert
    // (verhindert Datenverlust bei Tab-Wechseln, die _activeTab schon vorab setzen).
    if (this.editMode && this.currentPage === 'notes' &&
        typeof NotesPage !== 'undefined' && NotesPage._detailId && page.save) {
      const formAnchor = {
        sessions:  'sessionContent',
        persons:   'personName',
        locations: 'locName',
        quests:    'questTitle',
      }[NotesPage._activeTab];
      if (formAnchor && document.getElementById(formAnchor)) {
        page.save(this.currentCharacter);
      }
    }

    // Karten-iframe verstecken bevor innerHTML ersetzt wird (Safari-safe: kein DOM-Move)
    if (typeof KartePage !== 'undefined') KartePage.hideMapIframe();

    const container = document.getElementById(`${this.currentPage}-page`);
    container.innerHTML = page.render(this.currentCharacter);

    // active vor attachListeners setzen, damit getBoundingClientRect() korrekte Werte liefert
    document.querySelectorAll('.page-content').forEach(el => el.classList.remove('active'));
    container.classList.add('active');
    document.body.classList.toggle('page-karte', this.currentPage === 'karte');
    this._updateAlert();

    if (page.attachListeners) page.attachListeners();

    this.updateEditButton();
    this._updateUndoBtn();
    this._updateSyncIndicator();
  },

  // ── Edit-Modus ──────────────────────────────────────────────────────────
  toggleEditMode() {
    if (this._readOnlyView) return; // Meister-Ansicht eines fremden Charakters
    const page = this._page(this.currentPage);
    if (!page) return;

    if (this.editMode) {
      clearTimeout(this._autosaveTimer);
      // Seite mitgeben, auf der der Bearbeitungsmodus beendet wurde (siehe
      // Storage.saveVersion) - beim reinen Tab-Wechsel (switchPage) bewusst
      // nicht, um den Verlauf nicht mit dieser Zusatzinfo bei jedem Wechsel
      // vollzuschreiben.
      this._doSave(true, { page: this.currentPage });
    }

    this.editMode = !this.editMode;
    this.renderCurrentPage();
  },

  _isApple: /Mac|iPhone|iPad|iPod/.test(navigator.platform || '') ||
            navigator.userAgentData?.platform === 'macOS',

  _onEditShortcut(e) {
    if (e.isComposing || e.repeat || e.altKey || e.shiftKey) return;
    if ((e.key || '').toLowerCase() !== 'e') return;
    if (this._readOnlyView || !this.currentCharacter) return;
    // Offene App-Dialoge (Laden, Cloud, Versionen …) nicht überrumpeln
    if (document.querySelector('.vh-modal.visible') || TableFilter.isOpen()) return;

    const exitMod = this._isApple ? (e.metaKey && !e.ctrlKey) : (e.ctrlKey && !e.metaKey);
    if (exitMod) {
      if (!this.editMode) return;
      e.preventDefault();
      // Wie beim Klick auf „✓ Fertig“: Fokus lösen, damit change-Events und
      // offene Vorschlagslisten sauber abschließen, dann speichern.
      document.activeElement?.blur?.();
      this.toggleEditMode();
      return;
    }

    if (e.ctrlKey || e.metaKey || this.editMode) return;
    const el = e.target;
    const tag = el?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable) return;
    // Nicht, während ein Popup/Dialog offen ist (Popover, Finanzen, Würfel …)
    if (typeof Draggable !== 'undefined' &&
        [...document.querySelectorAll(Draggable.PANEL_SELECTOR)].some(p => p.getClientRects().length)) return;
    e.preventDefault();
    this.toggleEditMode();
  },

  updateEditButton() {
    const btn = document.getElementById('toggleEditBtn');
    if (!btn) return;

    if (this._readOnlyView) {
      btn.style.display = 'none';
      return;
    }
    btn.style.display = '';

    if (this.editMode) {
      btn.innerHTML = '<span class="btn-icon-sym">✓</span><span class="btn-label-text"> Fertig</span>';
      btn.setAttribute('aria-label', 'Fertig');
      btn.title = `Fertig – speichern (${this._isApple ? '⌘E' : 'Strg+E'})`;
      btn.classList.add('active');
    } else {
      btn.innerHTML = '<span class="btn-icon-sym">✎</span><span class="btn-label-text"> Bearbeiten</span>';
      btn.setAttribute('aria-label', 'Bearbeiten');
      btn.title = 'Bearbeiten (E)';
      btn.classList.remove('active');
    }
  },

  // ── Hilfsfunktionen ─────────────────────────────────────────────────────
  _updateHeaderName() {
    const el = document.getElementById('charNameDisplay');
    if (el) el.textContent = this.currentCharacter?.metadata?.name || '';
  },

  // App-Kopfzeile (Logo + Markenname) hängt jetzt vom aktiven Regelsystem ab
  // statt fest "Traveller" zu zeigen. Fallback fuer Systeme ohne eigenen
  // banner-Eintrag im Manifest: neutrales Würfel-Icon.
  _DEFAULT_BANNER: { label: 'Rollenspiel', icon: '🎲' },
  _banner() {
    return this._system().banner || this._DEFAULT_BANNER;
  },
  _updateHeaderBanner() {
    const banner = this._banner();
    const iconEl  = document.getElementById('headerBannerIcon');
    const labelEl = document.getElementById('headerBannerLabel');
    if (iconEl) {
      // icon darf rohes SVG-Markup (System-Manifest, vertrauenswürdig, keine
      // Nutzereingabe) oder ein einfaches Emoji sein.
      if (String(banner.icon).trim().startsWith('<')) iconEl.innerHTML = banner.icon;
      else iconEl.textContent = banner.icon;
    }
    if (labelEl) labelEl.textContent = banner.label;
  },

  // Unbekannt-Regel-Hinweisbanner (Multi-System Phase 3) — analog zum
  // bestehenden #update-banner, aber dauerhaft sichtbar statt einmalig.
  _updateUnknownSystemBanner() {
    const el = document.getElementById('unknown-system-banner');
    if (el) el.style.display = this._unknownSystem ? 'flex' : 'none';
  },

  // ── Dark Mode ───────────────────────────────────────────────────────────
  initDarkMode() {
    const saved = localStorage.getItem('theme');
    const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    const dark = saved === 'dark' || (saved === null && prefersDark);
    document.body.classList.toggle('dark-mode', dark);
    this._updateDarkModeBtn(dark);
  },

  toggleDarkMode() {
    const isDark = document.body.classList.toggle('dark-mode');
    localStorage.setItem('theme', isDark ? 'dark' : 'light');
    this._updateDarkModeBtn(isDark);
  },

  _updateDarkModeBtn(isDark) {
    const btn = document.getElementById('darkModeBtn');
    if (btn) btn.textContent = isDark ? '☀️' : '🌙';
  },

  showStatus(message, type = 'success') {
    const el = document.getElementById('status-message');
    el.textContent = message;
    el.className = `status ${type}`;
    setTimeout(() => { el.textContent = ''; el.className = 'status'; }, 3000);
  },

  // ── Cloud-Sync ──────────────────────────────────────────────────────────
  // retriesLeft begrenzt die Merge-und-erneut-Versuchen-Schleife bei 409-Konflikten
  // (siehe SyncMerge) auf max. 3 Versuche insgesamt, ohne Backoff — der Konfliktfall
  // ist menschen-zeitskaliert (zwei Geräte editieren im Sekundenbereich), keine
  // Serie von Retries mit Wartezeit nötig.
  // Pushes laufen streng nacheinander. Vorher konnte ein zweiter Push (500 ms
  // Debounce nach dem naechsten Autosave) starten, waehrend der erste ueber
  // den langsamen Tunnel noch unterwegs war — mit demselben, inzwischen
  // veralteten expectedUpdatedAt. Der Server meldete dann einen Konflikt
  // gegen den EIGENEN vorherigen Push, und der Konflikt-Zweig unten ersetzte
  // den Charakter. Folge u.a.: per @-Erwaehnung angelegte Quests gingen
  // verloren (Bug 02.12.2026). Kommt waehrend eines laufenden Pushs ein
  // weiterer Aufruf, wird genau ein Nach-Push vorgemerkt, der danach den
  // dann aktuellen Stand schickt.
  // Das zurueckgegebene Promise loest erst auf, wenn auch der vorgemerkte
  // Nach-Push durch ist — Aufrufer, die mit await auf "alles beim Server"
  // warten (z.B. vor einem Charakterwechsel), bekommen das weiterhin.
  _pushToCloud() {
    if (this._pushDrain) {
      this._pushQueued = true;
      return this._pushDrain;
    }
    this._pushDrain = (async () => {
      try {
        do {
          this._pushQueued = false;
          await this._pushToCloudOnce();
        } while (this._pushQueued);
      } finally {
        this._pushDrain = null;
      }
    })();
    return this._pushDrain;
  },

  // Ersetzt den Inhalt des aktuellen Charakters IN-PLACE statt das Objekt
  // auszutauschen. Offene Formulare/Widgets (z.B. die @-Autovervollstaendigung,
  // Listener-Closures mit `const char = App.currentCharacter`) halten eine
  // Referenz auf das Objekt vom letzten Render — im Bearbeitungsmodus wird
  // nach einem Konflikt-Merge bewusst NICHT neu gerendert, ein ausgetauschtes
  // Objekt liesse diese Referenzen ins Leere schreiben.
  _replaceCurrentCharacterData(json) {
    const target = this.currentCharacter;
    const fresh  = Character.fromJSON(json);
    for (const key of Object.keys(target)) {
      if (!(key in fresh)) delete target[key];
    }
    Object.assign(target, fresh);
    return target;
  },

  // ── Zuletzt abgeglichener Stand (SyncMerge.fingerprint) ──────────────────
  // Liegt je Gerät im localStorage, nicht im Charakter: „Rückgängig“ und
  // Versionen dürfen ihn nicht mit zurückdrehen.
  _SYNC_BASE_KEY: 'traveller_sync_base_',
  _syncBase: null,

  _loadSyncBase(id) {
    try { this._syncBase = JSON.parse(localStorage.getItem(this._SYNC_BASE_KEY + id)) || null; }
    catch { this._syncBase = null; }
  },

  _rememberSyncBase(json) {
    this._syncBase = SyncMerge.fingerprint(json, this._system().mergeSpec);
    try { localStorage.setItem(this._SYNC_BASE_KEY + json.id, JSON.stringify(this._syncBase)); }
    catch { /* Speicher voll: gilt dann nur für diese Sitzung */ }
  },

  // Rückgängig/Version: Zeitstempel und Sync-Stand so setzen, dass der alte
  // Stand als neue Änderung zählt
  _adoptRestored(before, restored) {
    SyncMerge.restamp(restored, before, this._system().mergeSpec);
    restored._syncMeta = { ...before._syncMeta };
  },

  async _pushToCloudOnce(retriesLeft = 3) {
    if (!this.currentCharacter || this.currentCharacter.syncMode !== 'cloud') return;
    if (this._readOnlyView) return; // Meister-Ansicht eines fremden Charakters - Server wuerde ohnehin 403 liefern
    this._setSyncState('syncing');

    const expected = this.currentCharacter._syncMeta?.updatedAt || null;
    const sent = this.currentCharacter.toJSON();
    const r = await CloudSync.pushCharacter(this.currentCharacter, expected);
    if (this.currentCharacter?.id !== sent.id) return; // inzwischen gewechselt

    if (r.ok) {
      this._rememberSyncBase(sent);
      this.currentCharacter._syncMeta.updatedAt = r.updatedAt;
      Storage._suppressPush = true;
      Storage.saveCharacter(this.currentCharacter);
      Storage._suppressPush = false;
      this._setSyncState('ok');
      return;
    }

    if (r.conflict && retriesLeft > 0) {
      // Jemand anderes hat zwischenzeitlich einen neueren Stand gespeichert –
      // lokal mergen (nicht blind überschreiben) und erneut versuchen.
      const mergedJson = SyncMerge.mergeCharacter(this.currentCharacter.toJSON(), r.serverData, this._system().mergeSpec, this._syncBase);
      this._rememberSyncBase(r.serverData);
      this._replaceCurrentCharacterData(mergedJson);
      this.currentCharacter._syncMeta.updatedAt = r.serverUpdatedAt;
      window.currentCharacter = this.currentCharacter;
      if (!this.editMode && !this._isBusyEditing()) this.renderCurrentPage();
      return this._pushToCloudOnce(retriesLeft - 1);
    }

    this._setSyncState('error', r.conflict ? 'Sync-Konflikt, bitte erneut versuchen' : (r.error || 'Push-Fehler'));
  },

  // True, wenn der Nutzer gerade in einem Eingabefeld tippt. Poll-getriebene
  // Re-Renders (Cloud-/Kampagnen-Sync) werden dann übersprungen, damit laufende
  // Eingaben nicht weggerendert werden. Betrifft besonders die immer
  // editierbaren Werdegang-Hintergrundfelder ("Zitate & Phrasen" usw.), die auch
  // außerhalb des Bearbeitungsmodus (editMode=false) beschreibbar sind.
  _isEditingField() {
    const el = document.activeElement;
    return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable === true);
  },

  // Poll-getriebene Re-Renders pausieren, solange der Nutzer aktiv etwas
  // bearbeitet: tippt gerade in einem Feld ODER es ist ein Dialog/Modal offen.
  // Sonst würde der Re-Render das offene Modal wegwerfen — das war der Grund,
  // warum sich der Ausgabe-Dialog (Schiff- und Charakter-Finanzen) "von selbst"
  // nach ~15 s schloss (Sync-Poll rendert die Seite neu).
  _isBusyEditing() {
    if (this._isEditingField()) return true;
    return !!document.querySelector('.fin-modal-overlay.open, .vh-modal.visible, .traits-modal-overlay, .mention-popover-backdrop, .dice-modal-overlay.open');
  },

  async _syncCloud() {
    if (!this.currentCharacter || this.currentCharacter.syncMode !== 'cloud') return;
    if (this.editMode || this._isBusyEditing()) return;
    if (Storage._pushTimer) {
      clearTimeout(Storage._pushTimer);
      Storage._pushTimer = null;
      await this._pushToCloud();
      if (this.editMode) return; // editMode kann sich während Push geändert haben
    } else if (this._pushDrain) {
      // Laufender Push: erst abwarten, sonst vergleicht der Pull gegen ein
      // _syncMeta.updatedAt, das der Push gleich ueberholt.
      await this._pushDrain;
      if (this.editMode) return;
    }
    // Kein "Synchronisiere …" vorab: ob ueberhaupt Daten fliessen, weiss erst
    // die Antwort. Der onTransfer-Callback schaltet die Anzeige genau dann um,
    // wenn wirklich ein Body kommt (200) — der reine 304-Vergleich laesst die
    // Anzeige voellig in Ruhe. Pushes zeigen ihren Zustand selbst (_pushToCloud).
    const r = await CloudSync.pullCharacter(
      this.currentCharacter.id,
      this.currentCharacter._syncMeta?.updatedAt,
      () => this._setSyncState('syncing'),
    );
    if (r.ok && r.notModified) {
      // Server unveraendert seit dem letzten gesehenen Stand (304, kein Body).
      // Liegen noch nicht hochgeladene lokale Aenderungen an (z.B. weil der
      // Flush oben fehlgeschlagen ist), jetzt pushen statt faelschlich "ok"
      // zu melden — sonst zeigte der Header gruen, obwohl der Server die
      // Aenderungen nie bekommen hat.
      // Ebenso Änderungen aus einer früheren Sitzung ohne Verbindung.
      const mine = SyncMerge.fingerprint(this.currentCharacter.toJSON(), this._system().mergeSpec);
      const unsent = this._syncBase && SyncMerge.canonical(mine) !== SyncMerge.canonical(this._syncBase);
      if (this._pendingPush || unsent) { await this._pushToCloud(); return; }
      if (!this._syncBase) this._rememberSyncBase(this.currentCharacter.toJSON());
      this._setSyncState('ok');
      return;
    }
    if (r.ok) {
      if (this.editMode || this._isBusyEditing()) {
        // editMode gesetzt oder Nutzer tippt gerade (kann sich während des
        // Pulls geändert haben) – Charakter nicht ersetzen/neu rendern, sonst
        // ginge die laufende Eingabe verloren. Nächster Poll holt es nach.
        this._setSyncState('ok');
        return;
      }
      // Gemergt statt blind ersetzt: falls hier noch nicht gepushte lokale
      // Änderungen liegen (z.B. der Flush oben ist fehlgeschlagen), gehen sie
      // nicht verloren, sondern werden mit dem frischen Server-Stand vereint.
      const localJson = this.currentCharacter.toJSON();
      const spec = this._system().mergeSpec;
      // Erster Abgleich seit dem Update: ohne eigene offene Änderung gilt der Server
      const base = this._syncBase || (this._pendingPush ? null : SyncMerge.fingerprint(localJson, spec));
      const mergedJson = SyncMerge.mergeCharacter(localJson, r.data, spec, base);
      this._rememberSyncBase(r.data);
      const cloudChar = Character.fromJSON(mergedJson);
      cloudChar._syncMeta.updatedAt = r.updatedAt;
      this.currentCharacter = cloudChar;
      window.currentCharacter = cloudChar;
      Storage._suppressPush = true;
      Storage.saveCharacter(cloudChar);
      Storage._suppressPush = false;
      this._updateHeaderName(); this._updateHeaderBanner(); DiceRoller.updateVisibility(); PdfExport.updateVisibility();
      this.renderCurrentPage();
      // Hat der Merge lokale, noch nicht gepushte Änderungen eingebracht,
      // weicht das Ergebnis vom Serverstand ab → direkt nachpushen statt
      // "ok" zu melden. Sonst zeigt der Header "✓ gesichert", obwohl der
      // Server die Änderungen nicht hat (z.B. nach Offline-Spiel oder
      // fehlgeschlagenem Push), bis zufällig der nächste Edit passiert.
      // _syncMeta wird für den Vergleich ausgeblendet: lokal und Server
      // tragen dort naturgemäß verschiedene Zeitstempel.
      const stripMeta = j => SyncMerge.canonical({ ...j, _syncMeta: undefined, syncMode: undefined });
      if (stripMeta(mergedJson) !== stripMeta(r.data)) {
        await this._pushToCloud();
        return;
      }
      this._setSyncState('ok');
    } else if (r.notFound) {
      await this._pushToCloud();
    } else {
      this._setSyncState('error', r.error || 'Pull-Fehler');
    }
  },

  _setSyncState(status, error = null) {
    this._syncState = {
      status,
      lastSync: status === 'ok' ? new Date() : this._syncState.lastSync,
      error,
    };
    // Ein erfolgreicher Push/Pull heißt: nichts mehr ausstehend. Fehler lässt
    // die ausstehende Markierung stehen (Änderungen sind noch nicht gesichert).
    if (status === 'ok') {
      this._pendingPush = false;
      setTimeout(() => EmbeddedImages.run(), 0);
    }
    this._updateSyncIndicator();
  },

  // Zeigt den Sync-Zustand DAUERHAFT im Header (und, falls sichtbar, im
  // Charakter-Tab-Badge). Unterscheidet ausdrücklich vier Fälle, damit man
  // sieht, ob wirklich alles auf dem Server ist:
  //   ✓ HH:MM:SS  – alle Änderungen erfolgreich gesichert (grün)
  //   ⭯ …         – Änderungen liegen an, werden gleich hochgeladen (gelb)
  //   Synchronisiere … – Übertragung läuft gerade
  //   ⚠ Nicht gesichert – Sync-Fehler, Änderungen noch NICHT auf dem Server (rot)
  _updateSyncIndicator() {
    const isCloud = this.currentCharacter?.syncMode === 'cloud';
    const { status, lastSync, error } = this._syncState;
    const pending = !!this._pendingPush;
    const t = lastSync
      ? lastSync.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      : '–';

    let cls, text, title;
    if (status === 'syncing') {
      cls = 'syncing'; text = '☁ Synchronisiere …'; title = 'Überträgt Änderungen zum Server …';
    } else if (status === 'error') {
      cls = 'error';   text = '☁ ⚠ Nicht gesichert';
      title = `Sync-Fehler: ${error || 'unbekannt'}${lastSync ? ` — zuletzt gesichert ${t}` : ''}`;
    } else if (pending) {
      cls = 'pending'; text = '☁ ● Ungesichert';    title = 'Änderungen werden gleich hochgeladen …';
    } else if (status === 'ok' && lastSync) {
      cls = 'ok';      text = `☁ ✓ ${t}`;           title = `Alle Änderungen gesichert um ${t}`;
    } else {
      cls = 'idle';    text = '☁ Cloud';            title = 'Cloud-Synchronisierung';
    }

    const header = document.getElementById('headerSyncStatus');
    if (header) {
      header.style.display = isCloud ? '' : 'none';
      if (isCloud) {
        header.className   = `header-sync-status header-sync-status--${cls}`;
        header.textContent = text;
        header.title       = title;
      }
    }

    // Der Badge im Charakter-Tab (nur dort im DOM) wird mitgeführt, falls sichtbar.
    const badge = document.getElementById('syncBadge');
    if (badge) {
      badge.className   = `sync-badge sync-badge--${cls === 'pending' ? 'syncing' : cls}`;
      badge.textContent = text;
    }
  },

  _startCloudPoll() {
    this._stopCloudPoll();
    if (!this.currentCharacter || this.currentCharacter.syncMode !== 'cloud') return;
    const pollId = this.currentCharacter.id;
    this._syncTimer = setInterval(() => {
      if (!this.currentCharacter || this.currentCharacter.id !== pollId) {
        this._stopCloudPoll(); return;
      }
      if (document.visibilityState !== 'visible') return;
      this._syncCloud();
    }, this._POLL_INTERVAL);
  },

  _stopCloudPoll() {
    if (this._syncTimer) { clearInterval(this._syncTimer); this._syncTimer = null; }
  },

  _initPullToRefresh() {
    const content   = document.querySelector('.content');
    const indicator = document.getElementById('ptrIndicator');
    if (!content || !indicator) return;

    const THRESHOLD = 80;
    let startY   = 0;
    let lastY    = 0;
    let pulling  = false;

    const textEl = indicator.querySelector('.ptr-text');

    const reset = () => {
      indicator.style.height = '0';
      indicator.classList.remove('ptr-loading', 'ptr-ready');
      pulling = false;
      startY = lastY = 0;
    };

    content.addEventListener('touchstart', e => {
      if (content.scrollTop > 0) return;
      startY  = e.touches[0].pageY;
      lastY   = startY;
      pulling = true;
    }, { passive: true });

    content.addEventListener('touchmove', e => {
      if (!pulling) return;
      lastY = e.touches[0].pageY;
      const delta = lastY - startY;
      if (delta <= 0) return;

      const h        = Math.min(delta * 0.45, 52);
      const progress = delta / THRESHOLD;
      indicator.style.height = `${h}px`;
      indicator.classList.toggle('ptr-ready', progress >= 1);
      textEl.textContent = progress >= 1
        ? 'Loslassen zum Aktualisieren'
        : 'Zum Aktualisieren ziehen';
    }, { passive: true });

    content.addEventListener('touchend', async () => {
      if (!pulling) return;
      const delta = lastY - startY;

      if (delta >= THRESHOLD && this.currentCharacter?.syncMode === 'cloud' && !this.editMode) {
        indicator.style.height = '50px';
        indicator.classList.add('ptr-loading');
        indicator.classList.remove('ptr-ready');
        textEl.textContent = 'Aktualisiere …';
        await this._syncCloud();
        if (this.currentCharacter?.campaignId) await this._syncCampaign();
      }
      reset();
    }, { passive: true });

    content.addEventListener('touchcancel', reset, { passive: true });
  },

  showCloudConfig() {
    const modal     = document.getElementById('cloudConfigModal');
    const step1     = document.getElementById('cfgStep1');
    const step2     = document.getElementById('cfgStep2');
    const stepConn  = document.getElementById('cfgStepConnected');
    const testEl    = document.getElementById('cfgTestResult');
    const loginEl   = document.getElementById('cfgLoginResult');
    const urlInput  = document.getElementById('cfgWorkerUrl');

    const stepSetPw = document.getElementById('cfgStepSetPw');
    const showStep = n => {
      step1.style.display     = n === 1 ? '' : 'none';
      step2.style.display     = n === 2 ? '' : 'none';
      stepSetPw.style.display = n === 'setpw' ? '' : 'none';
      stepConn.style.display  = n === 'connected' ? '' : 'none';
    };
    urlInput.value       = CloudSync.getWorkerUrl();
    testEl.textContent   = '';
    testEl.className     = 'nc-test-result';
    loginEl.textContent  = '';
    loginEl.className    = 'nc-test-result';
    modal.classList.add('visible');

    if (CloudSync.isConfigured()) {
      showStep('connected');
      this._refreshCloudConnectedState();
    } else {
      showStep(1);
    }

    document.getElementById('cfgTestBtn').onclick = async () => {
      const url = urlInput.value.trim();
      if (!url) { testEl.textContent = '⚠ URL angeben'; return; }
      const btn = document.getElementById('cfgTestBtn');
      btn.disabled = true;
      testEl.textContent = '⏳ Teste …';
      testEl.className   = 'nc-test-result';
      const r = await CloudSync.test(url);
      btn.disabled = false;
      if (r.ok) {
        testEl.textContent = '✓ Verbindung OK';
        testEl.className   = 'nc-test-result nc-test-ok';
      } else {
        testEl.textContent = `✗ Fehler (${r.status || r.error || 'Timeout'})`;
        testEl.className   = 'nc-test-result nc-test-error';
      }
    };

    document.getElementById('cfgNextBtn').onclick = () => showStep(2);
    document.getElementById('cfgBackBtn').onclick = () => showStep(1);

    document.getElementById('cfgLoginBtn').onclick = async () => {
      const url      = urlInput.value.trim();
      const email    = document.getElementById('cfgEmail').value.trim();
      const password = document.getElementById('cfgPassword').value;
      if (!email || password.length < 8) { loginEl.textContent = '⚠ E-Mail und Passwort (min. 8 Zeichen) angeben'; return; }
      const btn = document.getElementById('cfgLoginBtn');
      btn.disabled = true;
      loginEl.textContent = '⏳ Melde an …';
      loginEl.className   = 'nc-test-result';
      const r = await AuthAPI.login(url, email, password);
      btn.disabled = false;
      if (!r.ok) {
        loginEl.textContent = `✗ ${r.error || 'Anmeldung fehlgeschlagen'}`;
        loginEl.className   = 'nc-test-result nc-test-error';
        return;
      }
      // Erst-Login mit Setup-Token: der Server laesst diese Session an keine
      // andere Route, bis ein eigenes Passwort gesetzt ist (requirePasswordSet).
      if (r.mustChangePassword) {
        document.getElementById('cfgSetPw').value  = '';
        document.getElementById('cfgSetPw2').value = '';
        document.getElementById('cfgSetPwResult').textContent = '';
        this._pendingSetupToken = password;
        showStep('setpw');
        return;
      }
      modal.classList.remove('visible');
      this.showStatus('Angemeldet ✓', 'success');
      if (this.currentCharacter?.syncMode === 'cloud') this._pushToCloud();
      modal.dispatchEvent(new CustomEvent('configSaved'));
    };

    const finishConnected = () => {
      modal.classList.remove('visible');
      this.showStatus('Angemeldet ✓', 'success');
      if (this.currentCharacter?.syncMode === 'cloud') this._pushToCloud();
      modal.dispatchEvent(new CustomEvent('configSaved'));
    };

    document.getElementById('cfgSetPwBtn').onclick = async () => {
      const resultEl = document.getElementById('cfgSetPwResult');
      const pw  = document.getElementById('cfgSetPw').value;
      const pw2 = document.getElementById('cfgSetPw2').value;
      if (pw.length < 8)  { resultEl.textContent = '⚠ Mindestens 8 Zeichen'; resultEl.className = 'nc-test-result nc-test-error'; return; }
      if (pw !== pw2)     { resultEl.textContent = '⚠ Passwörter stimmen nicht überein'; resultEl.className = 'nc-test-result nc-test-error'; return; }
      const btn = document.getElementById('cfgSetPwBtn');
      btn.disabled = true;
      resultEl.textContent = '⏳ Setze Passwort …';
      resultEl.className   = 'nc-test-result';
      const r = await AuthAPI.changePassword(this._pendingSetupToken || '', pw);
      btn.disabled = false;
      if (!r.ok) {
        resultEl.textContent = `✗ ${r.error || 'Fehlgeschlagen'}`;
        resultEl.className   = 'nc-test-result nc-test-error';
        return;
      }
      this._pendingSetupToken = null;
      finishConnected();
    };

    document.getElementById('cfgChangePwBtn').onclick = async () => {
      const resultEl = document.getElementById('cfgPwResult');
      const cur = document.getElementById('cfgCurrentPw').value;
      const nw  = document.getElementById('cfgNewPw').value;
      if (nw.length < 8) { resultEl.textContent = '⚠ Neues Passwort min. 8 Zeichen'; resultEl.className = 'nc-test-result nc-test-error'; return; }
      const btn = document.getElementById('cfgChangePwBtn');
      btn.disabled = true;
      resultEl.textContent = '⏳ Ändere …';
      resultEl.className   = 'nc-test-result';
      const r = await AuthAPI.changePassword(cur, nw);
      btn.disabled = false;
      if (!r.ok) {
        resultEl.textContent = `✗ ${r.error || 'Fehlgeschlagen'}`;
        resultEl.className   = 'nc-test-result nc-test-error';
        return;
      }
      document.getElementById('cfgCurrentPw').value = '';
      document.getElementById('cfgNewPw').value     = '';
      resultEl.textContent = '✓ Passwort geändert';
      resultEl.className   = 'nc-test-result nc-test-ok';
    };

    document.getElementById('cfgLogoutBtn').onclick = async () => {
      const btn = document.getElementById('cfgLogoutBtn');
      btn.disabled = true;
      const { purgedIds } = await AuthAPI.logout();
      btn.disabled = false;
      this.showStatus('Abgemeldet - Cloud-Charaktere lokal entfernt', 'info');

      if (this.currentCharacter && purgedIds.includes(this.currentCharacter.id)) {
        // Der aktuell geladene Charakter gehoerte zum jetzt abgemeldeten
        // Account und wurde soeben aus IndexedDB entfernt - auf einen
        // verbleibenden (rein lokalen) Charakter wechseln oder den
        // Willkommen-Dialog zeigen, statt mit einer Karteileiche weiterzuarbeiten.
        this._stopCloudPoll();
        this._stopCampaignPoll();
        this.currentCharacter = null;
        this._campaignData = null;
        modal.classList.remove('visible');
        const remaining = Storage.listCharacters();
        if (remaining.length > 0) this.loadCharacter(remaining[0].id);
        else this.showLoadCharDialog(true);
      } else {
        urlInput.value = CloudSync.getWorkerUrl();
        showStep(1);
      }
    };
  },

  // Zeigt im bereits-verbunden-Zustand des Cloud-Dialogs automatisch das
  // Testergebnis + den angemeldeten Nutzer. GET /auth/me dient als
  // kombinierter Verbindungs-/Session-Test: 200 bestaetigt Erreichbarkeit
  // UND einen noch gueltigen Token in einem Aufruf; 401 zeigt eine
  // abgelaufene/widerrufene Session, alles andere einen Verbindungsfehler.
  async _refreshCloudConnectedState() {
    const connTestEl = document.getElementById('cfgConnTestResult');
    const roleLabels = { gm: 'Meister', admin: 'Administrator' };
    document.getElementById('cfgConnUrl').textContent = CloudSync.getWorkerUrl();
    connTestEl.textContent = '⏳ Teste …';
    connTestEl.className   = 'nc-test-result';

    const r = await AuthAPI.me();
    if (r.ok) {
      connTestEl.textContent = '✓ Verbindung OK';
      connTestEl.className   = 'nc-test-result nc-test-ok';
      document.getElementById('cfgConnEmail').textContent = r.email;
      document.getElementById('cfgConnRoles').innerHTML =
        r.roles.map(role => `<span class="role-badge">${roleLabels[role] || role}</span>`).join('');
    } else if (r.expired) {
      connTestEl.textContent = '✗ Sitzung abgelaufen - bitte erneut anmelden';
      connTestEl.className   = 'nc-test-result nc-test-error';
      CloudSync.setApiKey('');
      document.getElementById('cfgStep1').style.display    = '';
      document.getElementById('cfgStepConnected').style.display = 'none';
    } else {
      connTestEl.textContent = `✗ Fehler (${r.status || r.error || 'Timeout'})`;
      connTestEl.className   = 'nc-test-result nc-test-error';
      document.getElementById('cfgConnEmail').textContent = '(unbekannt, keine Verbindung)';
      document.getElementById('cfgConnRoles').innerHTML = '';
    }
  },

  showLoadCharDialog(firstLaunch = false) {
    const modal    = document.getElementById('loadCharModal');
    const closeBtn = document.getElementById('loadCharClose');
    const newBtn   = document.getElementById('lcNewBtn');
    const title    = document.getElementById('loadCharTitle');
    const hint     = document.getElementById('loadCharHint');
    if (firstLaunch) {
      closeBtn.style.display = 'none';
      newBtn.style.display   = '';
      title.textContent      = 'Willkommen';
      hint.textContent       = 'Wie möchtest du starten?';
    } else {
      closeBtn.style.display = '';
      newBtn.style.display   = 'none';
      title.textContent      = 'Charakter laden';
      hint.textContent       = 'Wie soll der Charakter geladen werden?';
    }
    modal.classList.add('visible');
  },

  async activateCloudSync() {
    if (!this.currentCharacter) return;
    if (!CloudSync.isConfigured()) {
      await this._awaitCloudConfig();
      if (!CloudSync.isConfigured()) return;
    }
    this.currentCharacter.syncMode = 'cloud';
    Storage.saveCharacter(this.currentCharacter);
    this._syncState = { status: 'idle', lastSync: null, error: null };
    this._startCloudPoll();
    this._pushToCloud();
    this.renderCurrentPage();
    this.showStatus('Cloud-Sync aktiviert ✓', 'success');
  },

  deactivateCloudSync() {
    if (!this.currentCharacter) return;
    if (!confirm('Cloud-Sync deaktivieren? Der Charakter bleibt in der Cloud gespeichert.')) return;
    this.currentCharacter.syncMode = 'local';
    Storage.saveCharacter(this.currentCharacter);
    this._stopCloudPoll();
    this._syncState = { status: 'idle', lastSync: null, error: null };
    this.renderCurrentPage();
    this.showStatus('Cloud-Sync deaktiviert', 'success');
  },

  _awaitCloudConfig() {
    return new Promise(resolve => {
      this.showCloudConfig();
      const modal = document.getElementById('cloudConfigModal');
      const onSave = () => {
        modal.removeEventListener('configSaved', onSave);
        modal.removeEventListener('close',       onSave);
        resolve();
      };
      modal.addEventListener('configSaved', onSave, { once: true });
      document.getElementById('cloudConfigClose').addEventListener('click', resolve, { once: true });
    });
  },

  // true wenn Version a kleiner als b ist (numerischer Vergleich je Punktteil,
  // fehlende Teile zählen als 0 — "3.18" < "3.18.1").
  _versionLt(a, b) {
    const pa = String(a).split('.').map(n => parseInt(n) || 0);
    const pb = String(b).split('.').map(n => parseInt(n) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const x = pa[i] || 0, y = pb[i] || 0;
      if (x !== y) return x < y;
    }
    return false;
  },

  _importJSON(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      let data;
      try { data = JSON.parse(event.target.result); }
      catch { this.showStatus('Ungültige JSON-Datei', 'error'); return; }
      if (!data.id || !data.metadata) { this.showStatus('Kein gültiger Traveller-Charakter', 'error'); return; }
      // Import-Versionswächter (Multi-System Phase 0): Exporte mit Feldern,
      // die ältere App-Stände beim Import verwerfen würden, tragen ein
      // _minAppVersion (siehe MetadataPage._exportJSON). Eine zu alte
      // Installation lehnt den Import ab, statt still Daten zu verlieren.
      if (data._minAppVersion && this._versionLt(APP_VERSION, data._minAppVersion)) {
        this.showStatus(`Import benötigt App-Version ${data._minAppVersion} (installiert: v${APP_VERSION}) — bitte erst aktualisieren`, 'error');
        return;
      }
      delete data._minAppVersion; // Export-Metadatum, gehört nicht in den Charakter
      const existing = Storage.listCharacters();
      const conflict = existing.find(c => c.id === data.id);
      if (conflict) {
        const overwrite = confirm(`„${conflict.name}" existiert bereits.\n\nÜberschreiben? (Abbrechen = als Kopie importieren)`);
        if (!overwrite) { data.id = 'char-' + Date.now(); data.metadata.name = (data.metadata.name || 'Charakter') + ' (Kopie)'; }
      }
      const character = Character.fromJSON(data);
      Storage.saveCharacter(character);
      this.loadCharacter(character.id);
      this.showStatus(`„${character.metadata.name || 'Charakter'}" importiert ✓`, 'success');
    };
    reader.onerror = () => this.showStatus('Datei konnte nicht gelesen werden', 'error');
    reader.readAsText(file);
  },

  // ── Kampagnen ─────────────────────────────────────────────────────────────

  async _loadCampaignData(campaignId) {
    const local = await Storage.loadCampaign(campaignId);
    if (local) {
      this._campaignData = local;
      if (!this.editMode && !this._isBusyEditing()) this.renderCurrentPage();
    }
    if (this.currentCharacter?.syncMode === 'cloud' && CloudSync.isConfigured()) {
      // _etag stammt aus der letzten Server-Antwort und liegt mit im
      // Storage-Cache — bei unveraendertem Server kommt 304 und der lokale
      // Stand bleibt einfach stehen.
      const r = await CampaignSync.getCampaign(campaignId, local?._etag);
      if (r.ok && !r.notModified) {
        this._campaignData = r.data;
        Storage.saveCampaign(r.data);
        if (!this.editMode && !this._isBusyEditing()) this.renderCurrentPage();
      }
      if (r.ok) this._startCampaignPoll(campaignId);
    }
  },

  async _syncCampaign() {
    if (!this.currentCharacter?.campaignId || !CloudSync.isConfigured()) return;
    const r = await CampaignSync.getCampaign(this.currentCharacter.campaignId, this._campaignData?._etag);
    // 304: Server unveraendert seit dem letzten Poll — Merge-Backs und
    // Re-Render entfallen komplett (haetten mit identischen Daten ohnehin
    // nichts getan). Eigene Aenderungen pushen ihre eigenen Flows.
    if (r.ok && r.notModified) return;
    if (r.ok) {
      this._campaignData = r.data;
      Storage.saveCampaign(r.data);
      this._mergeCampaignShipRoles();
      this._mergeCampaignShipsBack();
      this._mergeCampaignNotesBack();
      // Ohne dieses Speichern leben die Merge-Ergebnisse oben nur im Speicher:
      // ein Reload/Neustart der App vor der naechsten Autosave-Aktion wuerde
      // sie verwerfen (IndexedDB haette noch den alten Stand) und z.B. ein
      // bereits adoptiertes, inzwischen zurueckgenommenes Schiff waere nach
      // Reload wieder da. saveCharacter() hat einen eingebauten Dirty-Check,
      // ist also ein guenstiges No-Op, wenn sich nichts geaendert hat.
      if (this.currentCharacter) Storage.saveCharacter(this.currentCharacter);
      this._updateAlert();
      if (!this.editMode && !this._isBusyEditing() && (this.currentPage === 'notes' || this.currentPage === 'metadata' || this.currentPage === 'ship')) {
        this.renderCurrentPage();
      }
    }
  },

  // Kampagnen-Inhalte sind gemeinschaftlich (siehe NotesPage._findEntry): ein
  // Mitspieler kann einen von mir erstellten Eintrag bearbeitet haben. Ohne
  // diesen Schritt würde mein eigenes Gerät die fremde Änderung nie sehen,
  // weil der Poll bisher nur _campaignData aktualisiert hat (das steuert nur
  // die "externe", nie selbst berührte Anzeige) - eigene notes[]-Einträge
  // wurden dagegen als alleine von mir änderbar behandelt. Nur bereits lokal
  // vorhandene Einträge werden abgeglichen (per id, neuere updatedAt gewinnt);
  // rein fremde, nie von mir berührte Einträge bleiben bewusst nur in
  // _campaignData/_extEntries() sichtbar, nicht automatisch übernommen.
  //
  // Guard "local.isCampaign": ohne diesen wuerde ein gerade erst lokal auf
  // privat gestelltes Item (isCampaign=false) durch den eigenen, kurz danach
  // gepushten Unshare-Tombstone (siehe _syncMyCampaignEntries) beim naechsten
  // Poll wieder ueberschrieben - der Tombstone traegt einen minimal spaeteren
  // updatedAt-Stempel als das lokale Speichern selbst und wuerde _pickNewer()
  // sonst fuer sich entscheiden. isCampaign=false ist ein bewusstes "das ist
  // jetzt wieder meine private Kopie, vom Kampagnen-Pool nicht mehr anfassen".
  _mergeCampaignNotesBack() {
    const char        = this.currentCharacter;
    const remoteNotes = this._campaignData?.notes;
    if (!char?.notes || !remoteNotes) return;
    for (const tab of ['sessions', 'persons', 'locations', 'quests']) {
      const remoteList = remoteNotes[tab];
      if (!Array.isArray(remoteList) || !Array.isArray(char.notes[tab])) continue;
      char.notes[tab] = char.notes[tab].map(local => {
        if (!local.isCampaign) return local;
        const remote = remoteList.find(r => r.id === local.id);
        return remote ? SyncMerge._pickNewer(local, remote) : local;
      });
    }
  },

  // Übernimmt crewRoles anderer Charaktere aus dem Kampagnen-Stand in lokal bekannte Schiffe,
  // ohne den eigenen (noch nicht zwingend hochgeladenen) Eintrag zu überschreiben.
  _mergeCampaignShipRoles() {
    const char        = this.currentCharacter;
    const remoteShips = this._campaignData?.ships;
    if (!char?.ships?.length || !Array.isArray(remoteShips)) return;
    char.ships.forEach(local => {
      if (!local.isCampaign) return;
      const remote = remoteShips.find(r => r.id === local.id);
      if (!remote?.crewRoles) return;
      local.crewRoles = { ...remote.crewRoles, ...(local.crewRoles?.[char.id] ? { [char.id]: local.crewRoles[char.id] } : {}) };
    });
  },

  // Analog zu _mergeCampaignNotesBack, aber fuer Schiffe: ein per Dropdown
  // "adoptiertes" fremdes Schiff (siehe #shipSelect "ext:"-Handler) landet
  // sofort in char.ships und ist ab dann komplett unabhaengig vom Kampagnen-
  // Pool - ohne diesen Merge-Schritt wuerde die adoptierende Person nie
  // mitbekommen, wenn der urspruengliche Besitzer das Schiff wieder auf
  // privat stellt oder loescht (Bug: Schiff bleibt bei allen Mitspielern
  // sichtbar, obwohl "nicht mehr in der Kampagne"). _mergeShip() statt
  // _pickNewer(), weil Schiffe zusaetzlich Waffen/Finanzen feldweise
  // brauchen. Gleicher isCampaign-Guard wie bei den Notizen: eine bereits
  // lokal auf privat gestellte eigene Kopie bleibt unangetastet.
  _mergeCampaignShipsBack() {
    const char        = this.currentCharacter;
    const remoteShips = this._campaignData?.ships;
    if (!Array.isArray(char?.ships) || !Array.isArray(remoteShips)) return;
    char.ships = char.ships.map(local => {
      if (!local.isCampaign) return local;
      const remote = remoteShips.find(r => r.id === local.id);
      if (!remote) return local;
      const merged = SyncMerge._mergeShip(local, remote);
      Object.entries(merged.fieldTs || {}).forEach(([path, ts]) => {
        if (ts !== local.fieldTs?.[path]) this._crewFields.set(`${local.id}|${path}`, ts);
      });
      SyncMerge._SHIP_LISTS.forEach(path => {
        const own = new Map((SyncMerge._getShipField(local, path) || []).map(x => [x.id, x.updatedAt]));
        (SyncMerge._getShipField(merged, path) || []).forEach(x => {
          if (x.updatedAt !== own.get(x.id)) this._crewFields.set(`${local.id}|${path}|${x.id}`, x.updatedAt);
        });
      });
      return merged;
    });
  },

  // Push der eigenen Kampagnen-Eintraege. Der Server merged sie atomar gegen
  // den aktuellen Stand (siehe backend/db.js updateCampaignNotes) - kein
  // GET-vor-PUT mehr noetig, das war die Race-Luecke zwischen zwei Spielern.
  //
  // Eintraege, die lokal nicht (mehr) "In Kampagne teilen" gesetzt sind, aber
  // noch im Kampagnen-Pool stehen (weil sie frueher mal geteilt waren), werden
  // hier NICHT einfach weggelassen - sonst bleibt die veraltete geteilte Kopie
  // fuer alle anderen Mitglieder fuer immer sichtbar, das Zuruecknehmen von
  // "In Kampagne teilen" hat serverseitig nie einen Effekt (Bug: Eintrag als
  // privat markiert, taucht trotzdem bei anderen Spielern auf). Stattdessen
  // wird ein minimaler Tombstone gepusht, der die alte Pool-Kopie per
  // _pickNewer() (neueres updatedAt gewinnt) ersetzt, ohne den lokalen,
  // weiterhin vorhandenen Eintrag selbst zu loeschen.
  async _syncMyCampaignEntries() {
    const char = this.currentCharacter;
    if (!char?.campaignId || char.syncMode !== 'cloud' || !CloudSync.isConfigured()) return;
    const notes   = char.notes || {};
    const pool    = this._campaignData?.notes || {};
    const entries = {};
    const now     = new Date().toISOString();
    for (const tab of ['sessions', 'persons', 'locations', 'quests']) {
      const list     = notes[tab] || [];
      const shared   = list.filter(e => e.isCampaign);
      const poolIds  = new Set((pool[tab] || []).filter(e => !e._deleted).map(e => e.id));
      const unshared = list
        .filter(e => !e.isCampaign && poolIds.has(e.id))
        .map(e => ({ id: e.id, _deleted: true, deletedAt: now, updatedAt: now }));
      entries[tab] = [...shared, ...unshared];
    }
    const result = await CampaignSync.updateNotes(char.campaignId, entries);
    if (result.ok && this._campaignData) this._campaignData.notes = result.data;
  },

  // Push der eigenen Kampagnen-Schiffe. crewRoles-Merge (fremde Eintraege
  // behalten, nur den eigenen ueberschreiben) und Waffen/Finanzen-Merge
  // laufen jetzt serverseitig in derselben Transaktion (siehe
  // backend/db.js updateCampaignShips).
  //
  // Gleiches Unshare-Tombstone-Prinzip wie in _syncMyCampaignEntries oben.
  async _syncMyCampaignShips() {
    const char = this.currentCharacter;
    if (!char?.campaignId || char.syncMode !== 'cloud' || !CloudSync.isConfigured()) return;
    const now      = new Date().toISOString();
    const poolIds  = new Set((this._campaignData?.ships || []).filter(s => !s._deleted).map(s => s.id));
    const myShips  = (char.ships || []).filter(s => s.isCampaign);
    const unshared = (char.ships || [])
      .filter(s => !s.isCampaign && poolIds.has(s.id))
      .map(s => ({ id: s.id, _deleted: true, deletedAt: now, updatedAt: now }));
    const result  = await CampaignSync.updateShips(char.campaignId, char.id, [...myShips, ...unshared]);
    if (!result.ok) return;
    if (this._campaignData) this._campaignData.ships = result.data;

    // Gemergte crewRoles auch lokal übernehmen, statt auf den nächsten Poll zu warten
    result.data.forEach(s => {
      const local = char.ships.find(cs => cs.id === s.id);
      if (local) local.crewRoles = s.crewRoles;
    });
  },

  _startCampaignPoll(campaignId) {
    this._stopCampaignPoll();
    this._campaignTimer = setInterval(() => {
      if (!this.currentCharacter || this.currentCharacter.campaignId !== campaignId) {
        this._stopCampaignPoll(); return;
      }
      if (document.visibilityState !== 'visible') return;
      this._syncCampaign();
    }, this._CAMPAIGN_POLL);
  },

  _stopCampaignPoll() {
    if (this._campaignTimer) { clearInterval(this._campaignTimer); this._campaignTimer = null; }
  },

  showCampaignModal() {
    document.getElementById('campaignModal').classList.add('visible');
    this._loadCampaignList();
  },

  async _loadCampaignList() {
    const listEl = document.getElementById('campaignJoinList');
    listEl.innerHTML = '<p class="vh-loading">Lade Kampagnen …</p>';
    const r = await CampaignSync.listCampaigns();
    if (!r.ok) { listEl.innerHTML = '<p class="vh-empty">Laden fehlgeschlagen.</p>'; return; }
    const camps = r.data || [];
    if (!camps.length) { listEl.innerHTML = '<p class="vh-empty">Keine Kampagnen gefunden.</p>'; return; }

    // Multi-System Phase 5: Kampagnen eines anderen Systems als das aktuelle
    // Charakter-System sind ausgegraut (nicht klickbar) statt einfach
    // wegfiltert zu werden — der Beitritt würde ohnehin serverseitig mit
    // 409 abgelehnt, aber sichtbar zu machen "warum" ist hier hilfreicher
    // als sie kommentarlos verschwinden zu lassen. Leeres c.system =
    // Bestandskampagne von vor dieser Phase, kein Konflikt.
    const mySystem = this.currentCharacter?.system;
    listEl.innerHTML = camps.map(c => {
      const mismatch = c.system && mySystem && c.system !== mySystem;
      const sysName  = SystemRegistry.has(c.system) ? SystemRegistry.get(c.system).name : c.system;
      return `
      <button class="campaign-item${mismatch ? ' campaign-item-othersystem' : ''}" data-id="${this._esc(c.id)}" ${mismatch ? 'disabled' : ''}>
        <span class="campaign-item-name">${this._esc(c.name)}</span>
        <span class="campaign-item-meta">${this._esc(c.id)} · ${c.memberCount} Mitglied${c.memberCount !== 1 ? 'er' : ''}${mismatch ? ` · anderes System (${this._esc(sysName)})` : ''}</span>
      </button>`;
    }).join('');
    listEl.querySelectorAll('.campaign-item').forEach(btn => {
      btn.addEventListener('click', () => {
        document.getElementById('campaignJoinId').value = btn.dataset.id;
      });
    });
  },

  async createCampaign() {
    const char = this.currentCharacter;
    if (!char) return;
    const rawId = document.getElementById('campaignCreateId').value.trim().toLowerCase();
    const name  = document.getElementById('campaignCreateName').value.trim();
    if (!rawId || !name) { this.showStatus('ID und Name erforderlich', 'error'); return; }
    if (!/^[a-z0-9_-]{2,32}$/.test(rawId)) {
      this.showStatus('ID: nur Kleinbuchstaben, Zahlen, - und _ (2–32 Zeichen)', 'error'); return;
    }
    const btn = document.getElementById('campaignCreateBtn');
    btn.disabled = true;
    const r = await CampaignSync.createCampaign(rawId, name, char.id);
    btn.disabled = false;
    if (r.conflict) { this.showStatus('Kampagnen-ID bereits vergeben', 'error'); return; }
    if (!r.ok) { this.showStatus(`Fehler: ${r.error || 'HTTP ' + r.status}`, 'error'); return; }
    this._campaignData = r.data;
    Storage.saveCampaign(r.data);
    char.campaignId = rawId;
    Storage.saveCharacter(char);
    if (char.syncMode === 'cloud') this._pushToCloud();
    document.getElementById('campaignModal').classList.remove('visible');
    this._startCampaignPoll(rawId);
    this.renderCurrentPage();
    this.showStatus(`Kampagne „${name}" erstellt ✓`, 'success');
    // Der Beitritts-Code ist das einzige, was Mitspieler zum Beitreten
    // brauchen - er steht dauerhaft im Kampagnen-Panel (Charakter-Tab), hier
    // einmal prominent, damit der Ersteller ihn direkt weitergeben kann.
    if (r.data?.joinCode) {
      alert(`Kampagne „${name}" erstellt.\n\nBeitritts-Code für deine Mitspieler:\n\n    ${r.data.joinCode}\n\n(Später jederzeit im Kampagnen-Panel auf dem Charakter-Tab sichtbar.)`);
    }
  },

  async joinCampaign() {
    const char = this.currentCharacter;
    if (!char) return;
    const id = (document.getElementById('campaignJoinId').value.trim() || '').toLowerCase();
    const joinCode = document.getElementById('campaignJoinCode').value.trim();
    if (!id) { this.showStatus('Bitte Kampagnen-ID eingeben', 'error'); return; }
    if (!joinCode) { this.showStatus('Bitte Beitritts-Code eingeben', 'error'); return; }
    const btn = document.getElementById('campaignJoinBtn');
    btn.disabled = true;
    const r = await CampaignSync.join(id, char.id, joinCode);
    btn.disabled = false;
    if (r.notFound) { this.showStatus('Kampagne nicht gefunden', 'error'); return; }
    if (r.status === 403) { this.showStatus('Falscher oder fehlender Beitritts-Code', 'error'); return; }
    if (r.status === 409) { this.showStatus('Diese Kampagne gehört zu einem anderen Regelsystem', 'error'); return; }
    if (!r.ok) { this.showStatus(`Fehler: ${r.error || 'HTTP ' + r.status}`, 'error'); return; }
    const rGet = await CampaignSync.getCampaign(id);
    if (!rGet.ok) { this.showStatus('Kampagne beigetreten, Laden fehlgeschlagen', 'error'); return; }
    this._campaignData = rGet.data;
    Storage.saveCampaign(rGet.data);
    char.campaignId = id;
    Storage.saveCharacter(char);
    if (char.syncMode === 'cloud') this._pushToCloud();
    document.getElementById('campaignModal').classList.remove('visible');
    this._startCampaignPoll(id);
    this.renderCurrentPage();
    this.showStatus(`Kampagne „${rGet.data.name}" beigetreten ✓`, 'success');
  },

  async leaveCampaign() {
    const char = this.currentCharacter;
    if (!char?.campaignId) return;
    if (!confirm('Kampagne verlassen? Du kannst jederzeit wieder beitreten.')) return;
    if (char.syncMode === 'cloud' && CloudSync.isConfigured()) {
      await CampaignSync.leave(char.campaignId, char.id);
    }
    char.campaignId = null;
    Storage.saveCharacter(char);
    if (char.syncMode === 'cloud') this._pushToCloud();
    this._stopCampaignPoll();
    this._campaignData = null;
    NotesPage._activeTab = 'sessions';
    this.renderCurrentPage();
    this.showStatus('Kampagne verlassen', 'success');
  },

  async deleteCampaign() {
    const char = this.currentCharacter;
    if (!char?.campaignId || !this._campaignData) return;
    if (this._campaignData.ownerId !== char.id) {
      this.showStatus('Nur der Ersteller kann die Kampagne löschen', 'error'); return;
    }
    if (!confirm(`Kampagne „${this._campaignData.name}" wirklich löschen? Diese Aktion kann nicht rückgängig gemacht werden.`)) return;
    if (char.syncMode === 'cloud' && CloudSync.isConfigured()) {
      await CampaignSync.deleteCampaign(char.campaignId, char.id);
    }
    Storage.deleteCampaign(char.campaignId);
    char.campaignId = null;
    Storage.saveCharacter(char);
    if (char.syncMode === 'cloud') this._pushToCloud();
    this._stopCampaignPoll();
    this._campaignData = null;
    NotesPage._activeTab = 'sessions';
    this.renderCurrentPage();
    this.showStatus('Kampagne gelöscht', 'success');
  },

  async kickCampaignMember(charId) {
    const char = this.currentCharacter;
    if (!char?.campaignId || !this._campaignData) return;
    if (!confirm('Mitglied aus der Kampagne entfernen?')) return;
    const r = await CampaignSync.kickMember(char.campaignId, charId, char.id);
    if (!r.ok) { this.showStatus('Entfernen fehlgeschlagen', 'error'); return; }
    await this._syncCampaign();
    this.renderCurrentPage();
    this.showStatus('Mitglied entfernt', 'success');
  },

  async showCloudCharList() {
    const modal   = document.getElementById('cloudCharModal');
    const listEl  = document.getElementById('cloudCharList');
    listEl.innerHTML = '<p class="vh-loading">Lade Cloud-Charaktere …</p>';
    modal.classList.add('visible');

    const result = await CloudSync.listCharacters();
    if (!result.ok) {
      listEl.innerHTML = `<p class="vh-empty">Fehler: ${result.error || (result.status ? `HTTP ${result.status}` : 'Verbindung fehlgeschlagen')}</p>`;
      return;
    }

    const chars = result.data || [];
    if (!chars.length) {
      listEl.innerHTML = '<p class="vh-empty">Keine Cloud-Charaktere gefunden.<br>Speichere einen Charakter um ihn zu indexieren.</p>';
      return;
    }

    // Multi-System Phase 3: sortierbare Tabelle statt flacher Liste, Spalten
    // Name/System (Klick auf Spaltenkopf sortiert — gleiches Muster wie die
    // Journal-Tabellen in notes.js). Sortierstand lebt nur für die Dauer
    // dieses Modal-Aufrufs, kein Bedarf, ihn darüber hinaus zu merken.
    this._cloudCharSort = { key: 'name', dir: 'asc' };
    this._renderCloudCharList(modal, listEl, chars);
  },

  // Systemname zur Kennung; leer/unregistriert -> "–" statt Absturz (siehe
  // Versions-Skew-Fall, Plan-Fund T4: altes Backend liefert evtl. gar kein
  // system-Feld).
  _cloudCharSystemName(id) {
    return SystemRegistry.has(id) ? SystemRegistry.get(id).name : (id || '–');
  },

  _renderCloudCharList(modal, listEl, chars) {
    const localIds = new Set(Storage.listCharacters().map(c => c.id));
    const { key, dir } = this._cloudCharSort;
    const mul = dir === 'asc' ? 1 : -1;

    const sorted = [...chars].sort((a, b) => {
      const va = key === 'system' ? this._cloudCharSystemName(a.system) : (a.name || '');
      const vb = key === 'system' ? this._cloudCharSystemName(b.system) : (b.name || '');
      return va.localeCompare(vb) * mul;
    });

    const th = (k, label) => {
      const active = key === k;
      const arrow  = active ? (dir === 'asc' ? ' ↑' : ' ↓') : ' ↕';
      return `<th class="nt-col-head nt-sortable${active ? ' nt-sort-active' : ''}" data-sort="${k}" data-f="${k === 'name' ? 'text' : 'list'}">${label}${arrow}</th>`;
    };

    const rows = sorted.map(c => {
      const isLocal = localIds.has(c.id);
      const statusLabel = !c.mine ? '🔒 Nur lesen (Meister)' : (isLocal ? '✓ Lokal vorhanden' : '⬇ Laden');
      return `
        <tr class="notes-list-item cloud-char-row" data-id="${this._esc(c.id)}" data-mine="${c.mine}">
          <td class="cloud-char-name">${this._esc(c.name || 'Namenlos')}</td>
          <td>${this._esc(this._cloudCharSystemName(c.system))}</td>
          <td class="cloud-char-status">${statusLabel}</td>
        </tr>`;
    }).join('');

    listEl.innerHTML = `
      <div class="notes-table-wrap">
        <table class="notes-table">
          <thead><tr>${th('name', 'Name')}${th('system', 'System')}<th class="nt-col-head" data-f="list">Status</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;

    TableFilter.attach(listEl.querySelector('table'), { id: 'cloud-chars' });

    listEl.querySelectorAll('.nt-sortable').forEach(head => {
      head.addEventListener('click', () => {
        const k = head.dataset.sort;
        if (this._cloudCharSort.key === k) this._cloudCharSort.dir = this._cloudCharSort.dir === 'asc' ? 'desc' : 'asc';
        else this._cloudCharSort = { key: k, dir: 'asc' };
        this._renderCloudCharList(modal, listEl, chars);
      });
    });

    listEl.querySelectorAll('.cloud-char-row').forEach(row => {
      row.addEventListener('click', async () => {
        if (row.classList.contains('cloud-char-row-busy')) return;
        row.classList.add('cloud-char-row-busy');
        const statusCell = row.querySelector('.cloud-char-status');
        if (statusCell) statusCell.textContent = '⏳ …';

        const r = await CloudSync.pullCharacter(row.dataset.id);
        if (!r.ok) {
          if (statusCell) statusCell.textContent = '✗ Fehler';
          row.classList.remove('cloud-char-row-busy');
          return;
        }

        const isMine = row.dataset.mine === 'true';
        const char = Character.fromJSON(r.data);
        Storage.saveCharacter(char);
        modal.classList.remove('visible');
        this.loadCharacter(char.id, !isMine);
        this.updateEditButton();
        this.showStatus(`„${char.metadata.name || 'Charakter'}" geladen ✓${isMine ? '' : ' (nur lesen)'}`, 'success');
      });
    });
  },
};

document.addEventListener('DOMContentLoaded', async () => {
  await Storage.init();
  App.init();
});

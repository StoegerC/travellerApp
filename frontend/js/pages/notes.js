/**
 * Notizen – Session Journal · Personen · Orte · Quests
 *
 * Navigationsmodell:
 *   _activeTab   : 'sessions' | 'persons' | 'locations' | 'quests'
 *   _detailId    : null (Liste) | 'new' (Neu-Formular) | '<id>' (Detailansicht)
 *   _editTags    : { persons:[], locations:[], quests:[], events:[] }
 *                  temporärer Zustand während der Session-Bearbeitung
 */
const NotesPage = {
  _activeTab:       'sessions',
  _detailId:        null,
  _editTags:        null,
  _prefillLocation: null,
  _notesSort:       { sessions: 'createdAt', persons: 'name', locations: 'name', quests: 'createdAt' },
  _notesDir:        { sessions: 'desc', persons: 'asc', locations: 'asc', quests: 'desc' },
  _questFilterVal:  'active',
  _personFavOnly:   false,   // Personen-Filter „Nur Favoriten“
  _personActiveOnly: false,  // Personen-Filter „Nur aktive Session“
  // Spaltenfilter der Orte-Tabelle (Listen-Werte bzw. Suchtext, siehe _LOC_COLS)
  _locFilter: { linked: '', name: '', sector: '', status: '', date: '', uwp: '', camp: '', created: '' },
  _PCARD_COLS_KEY:   'traveller_person_cols', // Porträts pro Zeile (pro Gerät)
  _PCARD_COLS_MIN:   2,
  _PCARD_COLS_MAX:   8,      // Smartphone: höchstens 5 (siehe _personColsMax)

  // Wie in Metadata._portraitSrc: bevorzugt die hochgeladene Datei, faellt auf
  // ein altes eingebettetes Base64-Bild zurueck (Altbestand bleibt sichtbar).
  _personImgSrc(p) {
    if (p.imageFileId) return FileSync.getUrl(p.imageFileId);
    return p.image || null;
  },

  // Klick aufs Personen-Bild (Lesemodus .person-img-view UND Bearbeitungs-
  // Vorschau .person-img-edit, User-Wunsch 31.07.2026) zeigt es groß, im
  // Original-Seitenverhältnis (object-fit: contain, wie schon die Vorschau
  // selbst seit dem letzten Fix) statt auf die kleine Box beschränkt zu
  // bleiben. Imperativ erzeugt/angehängt statt Teil des deklarativen
  // render(), gleiches Muster wie equipment.js' _showTraits()/
  // background.js' _showMsDetails() — schließt per Klick auf den
  // Hintergrund oder Escape.
  _openImageLightbox(src) {
    if (!src) return;
    const overlay = document.createElement('div');
    overlay.className = 'img-lightbox-overlay';
    overlay.innerHTML = `<img src="${this._esc(src)}" class="img-lightbox-img" alt="">`;
    document.body.appendChild(overlay);

    const close = () => {
      overlay.remove();
      document.removeEventListener('keydown', onKey);
    };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    overlay.addEventListener('click', () => close());
    document.addEventListener('keydown', onKey);
  },

  // ─────────────────────────────── Datenzugriff ────────────────────────────
  // Roh-Zugriff (inkl. Tombstones) – nötig für save(), damit gelöschte
  // Einträge beim Zurückschreiben nicht aus character.notes verschwinden.
  _d(char) {
    const n = char.notes || {};
    return {
      sessions:  Array.isArray(n.sessions)  ? n.sessions  : [],
      persons:   Array.isArray(n.persons)   ? n.persons   : [],
      locations: Array.isArray(n.locations) ? n.locations : [],
      quests:    Array.isArray(n.quests)    ? n.quests    : []
    };
  },

  // Für die Anzeige: Tombstones (_deleted) ausgeblendet. Wird nur beim
  // Rendern verwendet, nie beim Schreiben.
  _dVisible(char) {
    const raw = this._d(char);
    return {
      sessions:  raw.sessions.filter(x => !x._deleted),
      persons:   raw.persons.filter(x => !x._deleted),
      locations: raw.locations.filter(x => !x._deleted),
      quests:    raw.quests.filter(x => !x._deleted),
    };
  },

  // Sucht einen Eintrag zuerst lokal, sonst im geteilten Kampagnen-Pool -
  // Kampagnen-Inhalte sind gemeinschaftlich: jedes Mitglied darf auch fremde
  // Einträge öffnen/bearbeiten/löschen (nicht nur seine eigenen). Beim
  // Speichern übernimmt save() den fremden Eintrag unter derselben id in die
  // eigene lokale Liste, siehe dortigen Kommentar.
  _findEntry(tab, id, data) {
    const local = (data[tab] || []).find(x => String(x.id) === String(id));
    if (local) return local;
    const campNotes = App._campaignData?.notes || {};
    return (campNotes[tab] || []).find(x => String(x.id) === String(id)) || null;
  },

  // Einträge aus dem geteilten Kampagnen-Pool die lokal noch nicht vorhanden sind
  _extEntries(tab) {
    const char = App.currentCharacter;
    if (!char?.campaignId || !App._campaignData) return [];
    const campNotes = App._campaignData.notes || {};
    const localIds  = new Set((char.notes?.[tab] || []).map(e => e.id));
    return (campNotes[tab] || [])
      .filter(e => !localIds.has(e.id) && !e._deleted)
      .map(e => ({ ...e, _fromCampaign: true }));
  },

  // Überschriften, die mit einem imperialen Datum beginnen ("1106-227 auf
  // Oghma"), werden zu Tagestrennern. Nur Darstellung — der gespeicherte
  // Markdown-Text bleibt unverändert.
  _logbookDays(html) {
    return html.replace(/<h([1-3]) class="md-h\1">(\d{3,4}-\d{3})(?=[\s<])([\s\S]*?)<\/h\1>/g,
      (_, lvl, date, rest) => `<h${lvl} class="md-h${lvl} md-day"><span class="md-day-date">${date}</span>${rest.trim() ? `<span class="md-day-rest">${rest.trim()}</span>` : ''}</h${lvl}>`);
  },

  // Personen/Orte/Quests eines Journal-Eintrags: per @ erwähnt (in Reihenfolge
  // des ersten Auftretens) plus getaggt. Inkl. geteilter Kampagnen-Einträge.
  _sessionRefs(s, data) {
    const out  = { persons: [], locations: [], quests: [] };
    const seen = new Set();
    const add = (type, id) => {
      const key = `${type}:${id}`;
      if (!out[type] || seen.has(key)) return;
      seen.add(key);
      const e = this._findEntry(type, id, data);
      if (e && !e._deleted) out[type].push(e);
    };
    const PLURAL = { person: 'persons', location: 'locations', quest: 'quests' };
    for (const m of String(s.content || '').matchAll(new RegExp(Md._MENTION_RE.source, 'g'))) {
      if (PLURAL[m[2]]) add(PLURAL[m[2]], m[3]);
    }
    for (const type of ['persons', 'locations', 'quests']) {
      (s.tags?.[type] || []).forEach(id => add(type, id));
    }
    return out;
  },

  // Seitenleiste "In diesem Eintrag" (nur auf breiten Screens sichtbar, sonst
  // übernimmt die Zusammenfassung unter dem Text). Einträge öffnen wie die
  // Chips das Popover (.link-chip.pop-chip, Handler in attachListeners).
  _logbookSideHtml(refs) {
    const e = v => this._esc(v);
    const item = (type, cls, id, avatar, name, meta) => `
      <li><button type="button" class="link-chip pop-chip lb-side-item ${cls}" data-tab="${type}" data-id="${e(id)}">
        <span class="lb-side-avatar">${avatar}</span>
        <span class="lb-side-text"><span class="lb-side-name">${e(name)}</span>${meta ? `<span class="lb-side-meta">${e(meta)}</span>` : ''}</span>
      </button></li>`;
    const section = (label, list, render) => list.length ? `
      <section class="lb-side-group">
        <h4 class="lb-side-heading">${label} <span class="lb-side-count">${list.length}</span></h4>
        <ul class="lb-side-list">${list.map(render).join('')}</ul>
      </section>` : '';
    return `<aside class="logbook-side" aria-label="In diesem Eintrag">
      <div class="lb-side-title">In diesem Eintrag</div>
      ${section('Personen', refs.persons, p => {
        const img = this._personImgSrc(p);
        return item('persons', 'person-link', p.id,
          img ? `<img src="${e(img)}" alt="">` : Icons.svg('user'),
          p.name || '(Kein Name)',
          [p.role, this._statusLabel(p.status)].filter(Boolean).join(' · '));
      })}
      ${section('Orte', refs.locations, l => item('locations', 'location-link', l.id, Icons.svg('map-pin'),
        l.name || '(Kein Name)', this._locStatusLabel(l.status)))}
      ${section(this._esc(App._label('quests')), refs.quests, q => item('quests', 'quest-link', q.id, Icons.svg('target'),
        q.title || '(Ohne Titel)', this._questStatusLabel(q.status)))}
    </aside>`;
  },

  _activeSession(data) {
    return data.sessions.find(s => s.isActive) || null;
  },

  // Porträts pro Zeile: gespeicherter Wert, sonst 4 (Smartphone: 3).
  _personColsMax() {
    return window.innerWidth < 640 ? 5 : this._PCARD_COLS_MAX;
  },

  _personCols() {
    const saved = parseInt(localStorage.getItem(this._PCARD_COLS_KEY), 10);
    if (saved >= this._PCARD_COLS_MIN) return Math.min(saved, this._personColsMax());
    return window.innerWidth < 640 ? 3 : 4;
  },

  // IDs aller Personen, die in einer Session getaggt oder im Text erwähnt sind.
  _sessionPersonIds(session) {
    const ids = new Set(session?.tags?.persons || []);
    const re = new RegExp(Md._MENTION_RE.source, 'g');
    for (const m of String(session?.content || '').matchAll(re)) {
      if (m[2] === 'person') ids.add(m[3]);
    }
    return ids;
  },

  _esc(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  },

  _fmtTs(iso) {
    if (!iso) return '';
    try { return new Date(iso).toLocaleString('de-AT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
    catch { return iso; }
  },

  _sortedList(items, tab) {
    const sort = this._notesSort[tab] || 'createdAt';
    const mul  = (this._notesDir[tab] || 'desc') === 'asc' ? 1 : -1;
    return [...items].sort((a, b) => {
      if (sort === 'name') {
        return (a.name || a.title || '').localeCompare(b.name || b.title || '') * mul;
      }
      if (sort === 'visitedDate') {
        const da = a.visitedDate || '', db = b.visitedDate || '';
        if (!da && !db) return 0;
        if (!da) return 1; if (!db) return -1;
        return da.localeCompare(db) * mul;
      }
      if (sort === 'title') return (a.title || a.name || '').localeCompare(b.title || b.name || '') * mul;
      if (sort === 'inGameDate') {
        const da = a.inGameDate || a.visitedDate || '', db = b.inGameDate || b.visitedDate || '';
        if (!da && !db) return 0; if (!da) return mul; if (!db) return -mul;
        return da.localeCompare(db) * mul;
      }
      if (sort === 'sessionDate') {
        const da = a.sessionDate || '', db = b.sessionDate || '';
        if (!da && !db) return 0; if (!da) return mul; if (!db) return -mul;
        return da.localeCompare(db) * mul;
      }
      if (sort === 'isCampaign') return ((a.isCampaign ? 1 : 0) - (b.isCampaign ? 1 : 0)) * mul;
      if (sort === 'sector') {
        const sa = this._locSector(a), sb = this._locSector(b);
        if (!sa && !sb) return 0; if (!sa) return 1; if (!sb) return -1;
        return sa.localeCompare(sb) * mul || (a.name || '').localeCompare(b.name || '');
      }
      if (sort === 'status') {
        const order = { visited: 0, known: 1, rumor: 2 };
        return ((order[a.status] ?? 1) - (order[b.status] ?? 1)) * mul || (a.name || '').localeCompare(b.name || '');
      }
      const ca = a.createdAt || a.id || '', cb = b.createdAt || b.id || '';
      return (ca > cb ? 1 : ca < cb ? -1 : 0) * mul;
    });
  },

  _sortChips(tab, options) {
    const cur = this._notesSort[tab] || options[0].value;
    const dir = this._notesDir[tab] || 'desc';
    return `<div class="sort-row">
      ${options.map(o =>
        `<button class="sort-chip${cur === o.value ? ' active' : ''}" data-tab="${tab}" data-sort="${o.value}">${o.label}</button>`
      ).join('')}
      <div class="sort-dir-btns">
        <button class="sort-dir-btn${dir === 'asc' ? ' active' : ''}" data-tab="${tab}" data-dir="asc" title="Aufsteigend">↑</button>
        <button class="sort-dir-btn${dir === 'desc' ? ' active' : ''}" data-tab="${tab}" data-dir="desc" title="Absteigend">↓</button>
      </div>
    </div>`;
  },

  _th(tab, sort, label, cls = '') {
    if (!sort) return `<th class="nt-col-head${cls ? ' '+cls : ''}">${label}</th>`;
    const active = this._notesSort[tab] === sort;
    const dir    = active ? (this._notesDir[tab] || 'asc') : '';
    const arrow  = active ? (dir === 'asc' ? ' ↑' : ' ↓') : ' ↕';
    return `<th class="nt-col-head nt-sortable${active ? ' nt-sort-active' : ''}${cls ? ' '+cls : ''}" data-tab="${tab}" data-sort="${sort}">${label}${arrow}</th>`;
  },

  // Spaltenkopf mit Sortierung UND Filter-Knopf (Trichter). Der Knopf öffnet
  // ein Auswahlmenü (_openColFilter); Tipp auf den Rest des Kopfs sortiert.
  // Ohne sort-Schlüssel (Verknüpfungsspalte) nur der Filter.
  _thFilter(tab, sort, label, cls, filterKey) {
    const name = this._LOC_COLS[filterKey].name;
    const th = sort
      ? this._th(tab, sort, label, (cls ? cls + ' ' : '') + 'nt-filter-head')
      : `<th class="nt-col-head nt-filter-head${cls ? ' ' + cls : ''}">${label}</th>`;
    const btn = `<button type="button" class="nt-filter-btn${this._locFilter[filterKey] ? ' is-active' : ''}" data-filter="${filterKey}"
        aria-label="${this._esc(name)} filtern" aria-haspopup="true" title="${this._esc(name)} filtern">${Icons.svg('funnel', 'nt-filter-icon')}</button>`;
    return th.replace(/<\/th>$/, btn + '</th>');
  },

  // Filterbare Spalten der Orte-Tabelle. attr = data-Attribut der Zeile.
  // list: feste Auswahl, text: „enthält …“ (presence: zusätzlich ausgefüllt/leer)
  _LOC_COLS: {
    linked:  { name: 'Kartenverknüpfung', type: 'list', attr: 'linked' },
    name:    { name: 'Name',      type: 'text', attr: 'name' },
    sector:  { name: 'Sektor',    type: 'list', attr: 'sector' },
    status:  { name: 'Status',    type: 'list', attr: 'locstatus' },
    date:    { name: 'In-Game',   type: 'text', attr: 'date', presence: true },
    uwp:     { name: 'UWP',       type: 'text', attr: 'uwp',  presence: true },
    camp:    { name: 'Kampagne',  type: 'list', attr: 'camp' },
    created: { name: 'Erstellt',  type: 'text', attr: 'created' },
  },
  _FILLED: '\u0001filled',
  _EMPTY:  '\u0001empty',

  // Optionen der Listen-Filter: [{ v, l }]
  _locFilterOptions(key) {
    if (key === 'linked') return [
      { v: '1', l: 'Mit Karte verknüpft' }, { v: '0', l: 'Nicht verknüpft' }];
    if (key === 'status') return [
      { v: 'visited', l: 'Besucht' }, { v: 'known', l: 'Bekannt' }, { v: 'rumor', l: 'Gerücht' }];
    if (key === 'camp') return [
      { v: '1', l: 'In der Kampagne' }, { v: '0', l: 'Nicht in der Kampagne' }];
    if (key === 'sector') {
      const data = this._dVisible(App.currentCharacter);
      const all  = [...data.locations, ...this._extEntries('locations')];
      return [...new Map(all.map(l => this._locSector(l)).filter(Boolean)
        .map(sec => [sec.toLowerCase(), sec])).values()]
        .sort((a, b) => a.localeCompare(b))
        .map(sec => ({ v: sec.toLowerCase(), l: sec }));
    }
    return [];
  },

  // Passt ein Zeilenwert zum Filter der Spalte?
  _locFilterMatch(key, value) {
    const f = this._locFilter[key];
    if (!f) return true;
    const v = value || '';
    if (this._LOC_COLS[key].type === 'list') return v === f;
    if (f === this._FILLED) return !!v;
    if (f === this._EMPTY)  return !v;
    return v.includes(f.toLowerCase());
  },

  // Anzeigetext eines aktiven Filters (für die Chips)
  _locFilterText(key) {
    const f = this._locFilter[key];
    if (this._LOC_COLS[key].type === 'list')
      return this._locFilterOptions(key).find(o => o.v === f)?.l || f;
    if (f === this._FILLED) return 'nur ausgefüllt';
    if (f === this._EMPTY)  return 'nur leer';
    return `„${f}“`;
  },

  _closeColFilter() {
    document.querySelector('.nt-filter-menu')?.remove();
    document.removeEventListener('pointerdown', this._colFilterOutside, true);
    document.removeEventListener('keydown', this._colFilterKey, true);
  },

  _openColFilter(btn, onChange) {
    const key = btn.dataset.filter;
    const col = this._LOC_COLS[key];
    const wasOpen = document.querySelector(`.nt-filter-menu[data-filter="${key}"]`);
    this._closeColFilter();
    if (wasOpen) return; // zweiter Tipp auf denselben Trichter schließt nur

    const cur = this._locFilter[key] || '';
    const optBtn = (o) => `<button type="button" role="menuitemradio" aria-checked="${o.v === cur}"
        class="nt-filter-opt${o.v === cur ? ' is-selected' : ''}" data-v="${this._esc(o.v)}">
        <span class="nt-filter-check">${o.v === cur ? '✓' : ''}</span>${this._esc(o.l)}</button>`;

    let body;
    if (col.type === 'text') {
      const isText = cur && cur !== this._FILLED && cur !== this._EMPTY;
      body = `<input type="search" class="nt-filter-input" placeholder="enthält …"
                aria-label="${this._esc(col.name)} enthält" value="${isText ? this._esc(cur) : ''}"
                autocomplete="off" autocapitalize="off" spellcheck="false">` +
        (col.presence ? [{ v: this._FILLED, l: 'Nur ausgefüllt' }, { v: this._EMPTY, l: 'Nur leer' }].map(optBtn).join('') : '') +
        optBtn({ v: '', l: cur ? 'Filter entfernen' : 'Alle anzeigen' });
    } else {
      body = [{ v: '', l: 'Alle anzeigen' }, ...this._locFilterOptions(key)].map(optBtn).join('');
    }

    const menu = document.createElement('div');
    menu.className = 'nt-filter-menu';
    menu.dataset.filter = key;
    menu.setAttribute('role', 'menu');
    menu.innerHTML = `<div class="nt-filter-menu-title">${this._esc(col.name)}</div>${body}`;
    document.body.appendChild(menu);

    // Unter dem Knopf platzieren, im Bildschirm halten. Erneut aufgerufen,
    // wenn die Filter-Chips erscheinen/verschwinden und die Tabelle verrutscht.
    const place = () => {
      const r = btn.getBoundingClientRect();
      const mw = menu.offsetWidth, mh = menu.offsetHeight;
      const left = Math.min(r.left, window.innerWidth - mw - 8);
      let top = r.bottom + 4;
      if (top + mh > window.innerHeight - 8) top = Math.max(8, r.top - mh - 4);
      menu.style.left = Math.max(8, left) + 'px';
      menu.style.top  = top + 'px';
    };
    place();

    menu.addEventListener('click', e => {
      const opt = e.target.closest('.nt-filter-opt');
      if (!opt) return;
      this._locFilter[key] = opt.dataset.v;
      this._closeColFilter();
      onChange();
    });
    const input = menu.querySelector('.nt-filter-input');
    if (input) {
      // Live filtern beim Tippen; Enter schließt
      input.addEventListener('input', () => {
        this._locFilter[key] = input.value.trim();
        menu.querySelectorAll('.nt-filter-opt').forEach(o => {
          const sel = !!o.dataset.v && o.dataset.v === this._locFilter[key];
          o.classList.toggle('is-selected', sel);
          o.querySelector('.nt-filter-check').textContent = sel ? '✓' : '';
        });
        const reset = menu.querySelector('.nt-filter-opt[data-v=""]');
        if (reset) reset.lastChild.textContent = this._locFilter[key] ? 'Filter entfernen' : 'Alle anzeigen';
        onChange();
        place();
      });
      input.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); this._closeColFilter(); }
      });
    }
    this._colFilterOutside = (e) => {
      if (!e.target.closest('.nt-filter-menu') && !e.target.closest('.nt-filter-btn')) this._closeColFilter();
    };
    this._colFilterKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); this._closeColFilter(); btn.focus(); } };
    document.addEventListener('pointerdown', this._colFilterOutside, true);
    document.addEventListener('keydown', this._colFilterKey, true);
    (input || menu.querySelector('.is-selected, .nt-filter-opt'))?.focus();
  },

  // ─────────────────────────────── Haupt-Render ────────────────────────────
  render(character) {
    const data = this._dVisible(character);
    let html = '<h2>Log</h2>';
    html += this._subTabs(data);

    switch (this._activeTab) {
      case 'sessions':
        html += this._detailId
          ? this._sessionDetail(this._detailId, data)
          : this._sessionList(data);
        break;
      case 'persons':
        html += this._detailId
          ? this._personDetail(this._detailId, data)
          : this._personList(data);
        break;
      case 'locations':
        html += this._detailId
          ? this._locationDetail(this._detailId, data)
          : this._locationList(data);
        break;
      case 'quests':
        html += this._detailId
          ? this._questDetail(this._detailId, data)
          : this._questList(data);
        break;
    }
    return html;
  },

  _subTabs(data) {
    const ic = name => Icons.svg(name, 'subtab-icon');
    const tabs = [
      { id: 'sessions',  label: `${ic('scroll-text')} Journal`,  count: data.sessions.length  },
      { id: 'persons',   label: `${ic('users')} Personen`, count: data.persons.length   },
      { id: 'locations', label: `${ic('map-pin')} Orte`,     count: data.locations.length },
      { id: 'quests',    label: `${ic('target')} ${this._esc(App._label('quests'))}`,   count: data.quests.length    },
    ];
    let html = '<div class="notes-subtabs notes-subtabs--icons">';
    tabs.forEach(t => {
      const active = this._activeTab === t.id ? ' active' : '';
      html += `<button class="notes-subtab-btn${active}" data-tab="${this._esc(t.id)}">
        ${t.label}${t.count !== null ? `<span class="subtab-count">${t.count}</span>` : ''}
      </button>`;
    });
    html += '</div>';
    return html;
  },

  // ─────────────────────────── SESSION JOURNAL ─────────────────────────────
  // Case-insensitiv dedupliziert (Map nach Kleinschreibung), erste gesehene
  // Schreibweise wird als Anzeigetext/Filterwert verwendet - sonst zaehlen
  // "Kampf" und "kampf" als zwei getrennte Filter-Optionen.
  _usedEventTags(data) {
    const map = new Map();
    data.sessions.flatMap(s => s.tags?.events || []).forEach(e => {
      const key = e.toLowerCase();
      if (!map.has(key)) map.set(key, e);
    });
    return [...map.values()];
  },

  _sessionList(data) {
    const usedPersonIds   = new Set(data.sessions.flatMap(s => s.tags?.persons   || []));
    const usedLocationIds = new Set(data.sessions.flatMap(s => s.tags?.locations || []));
    const filterPersons   = data.persons.filter(p => usedPersonIds.has(p.id));
    const filterLocations = data.locations.filter(l => usedLocationIds.has(l.id));
    const filterEvents    = this._usedEventTags(data);

    let html = `<div class="notes-list-header">
      <div class="person-search-row">
        <input type="text" id="sessionSearch" class="notes-search" placeholder="${App._label('sessions')} durchsuchen …">
        <button id="addSessionBtn" class="btn-success">+ ${App._label('session')}</button>
      </div>
      ${filterPersons.length || filterLocations.length || filterEvents.length ? `
      <div class="session-filter-group">
        <span class="session-filter-label">Filter</span>
        <div class="session-filter-fields">
          ${filterPersons.length ? `<select id="filterSessionPerson">
            <option value="">Alle Personen</option>
            ${filterPersons.map(p => `<option value="${this._esc(p.id)}">${this._esc(p.name)}</option>`).join('')}
          </select>` : ''}
          ${filterLocations.length ? `<select id="filterSessionLocation">
            <option value="">Alle Orte</option>
            ${filterLocations.map(l => `<option value="${this._esc(l.id)}">${this._esc(l.name)}</option>`).join('')}
          </select>` : ''}
          ${filterEvents.length ? `<select id="filterSessionEvent">
            <option value="">Alle Events</option>
            ${filterEvents.map(e => `<option value="${this._esc(e)}">${this._esc(e)}</option>`).join('')}
          </select>` : ''}
        </div>
      </div>` : ''}
    </div><div class="notes-table-wrap"><table class="notes-table" id="sessionList">
      <thead><tr>
        ${this._th('sessions','inGameDate','In-Game','nt-date-col')}
        ${this._th('sessions','title','Titel')}
        <th class="nt-col-head nt-detail-head">Detail</th>
        ${this._th('sessions','isCampaign','🏕','nt-camp-col')}
        ${this._th('sessions','sessionDate','Real','nt-date-col')}
        ${this._th('sessions','createdAt','Erstellt','nt-date-col')}
      </tr></thead>
      <tbody>`;

    if (data.sessions.length === 0 && this._extEntries('sessions').length === 0) {
      html += `<tr><td colspan="6" class="nt-empty">Noch keine ${App._label('session')} eingetragen. Tippe auf „+ ${App._label('session')}".</td></tr>`;
    } else {
      this._sortedList(data.sessions, 'sessions').forEach(s => {
        const events   = (s.tags?.events || []).join(', ');
        const tagCount = (s.tags?.persons?.length||0)+(s.tags?.locations?.length||0)+(s.tags?.quests?.length||0);
        const detail   = [events, tagCount ? `+${tagCount} Verknüpf.` : ''].filter(Boolean).join(' · ');
        const personIds   = (s.tags?.persons   || []).join(' ');
        const locationIds = (s.tags?.locations || []).join(' ');
        html += `<tr class="notes-list-item" data-id="${this._esc(s.id)}"
                  data-personids="${this._esc(personIds)}"
                  data-locationids="${this._esc(locationIds)}">
          <td class="nt-date-col">${this._esc(s.inGameDate || '')}</td>
          <td><span class="nli-title-inline">${this._esc(s.title || 'Ohne Titel')}</span>${s.isActive ? ' <span class="session-active-badge">Aktiv</span>' : ''}</td>
          <td class="nt-detail-col">${this._esc(detail)}</td>
          <td class="nt-camp-col">${s.isCampaign ? '🏕' : ''}</td>
          <td class="nt-date-col">${this._esc(s.sessionDate || '')}</td>
          <td class="nt-date-col nt-created">${(s.createdAt||'').slice(0,10)}</td>
        </tr>`;
      });
      this._extEntries('sessions').forEach(s => {
        html += `<tr class="camp-ext-row notes-list-item" data-id="${this._esc(s.id)}">
          <td class="nt-date-col">${this._esc(s.inGameDate || '')}</td>
          <td><span class="nli-title-inline">${this._esc(s.title || 'Ohne Titel')}</span></td>
          <td class="nt-detail-col"></td>
          <td class="nt-camp-col">🏕</td>
          <td class="nt-date-col">${this._esc(s.sessionDate || '')}</td>
          <td></td>
        </tr>`;
      });
    }
    html += '</tbody></table></div>';
    return html;
  },

  _sessionDetail(id, data) {
    const isNew = id === 'new';
    const s = isNew
      ? { id: 'new', title: '', sessionDate: '', inGameDate: '', content: '', tags: { persons: [], locations: [], quests: [], events: [] } }
      : this._findEntry('sessions', id, data);
    if (!s) return `<p class="notes-empty">${App._label('session')} nicht gefunden.</p>`;

    // Init edit tags when entering edit for first time
    if (App.editMode && !this._editTags) {
      this._editTags = JSON.parse(JSON.stringify(s.tags || { persons: [], locations: [], quests: [], events: [] }));
    }
    if (App.editMode && !this._editAttachments) {
      this._editAttachments = JSON.parse(JSON.stringify(s.attachments || []));
    }

    const tags = App.editMode ? this._editTags : (s.tags || {});
    const taggedPersons   = (tags.persons   || []).map(pid => data.persons.find(p => p.id === pid)).filter(Boolean);
    const taggedLocations = (tags.locations || []).map(lid => data.locations.find(l => l.id === lid)).filter(Boolean);
    const taggedQuests    = (tags.quests    || []).map(qid => data.quests.find(q => q.id === qid)).filter(Boolean);
    const taggedEvents    = tags.events || [];

    let html = `<div class="notes-detail">
      <div class="notes-detail-header">
        <button class="btn-back" id="backBtn">← Zurück</button>
        ${!isNew ? `<button type="button" class="session-active-switch${s.isActive ? ' is-on' : ''}" id="setActiveSessionBtn"
                 data-id="${this._esc(s.id)}" role="switch" aria-checked="${!!s.isActive}"
                 title="Die aktive Session bekommt neue Einträge, Tags und das In-Game-Datum vorbelegt">
          <span class="sas-track" aria-hidden="true"><span class="sas-knob"></span></span>
          <span class="sas-label">Aktive Session</span>
        </button>` : ''}
        ${!isNew && App.editMode ? `<button class="btn-danger btn-icon" id="deleteItemBtn" data-id="${this._esc(s.id)}">🗑</button>` : ''}
      </div>`;

    if (App.editMode) {
      // ── Edit-Formular ──
      html += `
        <div class="session-form">
          <div class="session-form-dates">
            <div class="form-group">
              <label>Datum der ${App._label('session')}</label>
              <input type="date" id="sessionDate" value="${this._esc(s.sessionDate)}">
            </div>
            <div class="form-group">
              <label>In-Game-Datum${App._calendar().label ? ` (${this._esc(App._calendar().label)})` : ''}</label>
              ${App._calendar().renderInput('sessionIngameDate', s.inGameDate || '')}
            </div>
            <div class="form-group">
              <label>Erstellt am</label>
              <input type="datetime-local" id="entryCreatedAt" value="${s.createdAt ? this._esc(s.createdAt.slice(0,16)) : new Date().toISOString().slice(0,16)}">
            </div>
          </div>
          <div class="form-group">
            <label>Titel</label>
            <input type="text" id="sessionTitle" value="${this._esc(s.title)}" placeholder="${App._label('session')}name">
          </div>

          <div class="form-group">
            <label>Bericht</label>
            <div class="loc-name-wrap">
              <textarea id="sessionContent" rows="14" placeholder="Bericht … ('@' verlinkt Personen/Orte/${App._label('quests')})">${this._esc(s.content || '')}</textarea>
              <div id="sessionMentionSuggestions" class="loc-suggestions mention-suggestions" style="display:none"></div>
            </div>
            ${MentionAutocomplete.insertBarHtml('sessionContent')}
            <span class="md-hint">**fett** · *kursiv* · # Überschrift · - Liste · | Tabelle | · @ verlinkt Personen/Orte/${App._label('quests')}</span>
          </div>

          <div class="form-group">
            <label>Anhänge (PDF)</label>
            <div id="sessionAttachmentsList" class="attachment-list">
              ${(this._editAttachments || []).length
                ? this._editAttachments.map(a => `
                    <span class="attachment-chip" data-id="${this._esc(a.id)}">
                      📄 ${this._esc(a.filename)}
                      <button class="attachment-rm-btn" data-id="${this._esc(a.id)}" title="Anhang entfernen">×</button>
                    </span>`).join('')
                : '<span class="attachments-empty-hint">Keine Anhänge</span>'}
            </div>
            <label for="sessionAttachmentUpload" class="btn-secondary attachment-upload-btn">+ PDF hinzufügen</label>
            <input type="file" id="sessionAttachmentUpload" accept="application/pdf" style="display:none;">
          </div>

          <div class="tag-section">
            <h4>Tags</h4>
            ${this._tagPicker('persons',   taggedPersons,   data.persons,   'Personen')}
            ${this._tagPicker('locations', taggedLocations, data.locations, 'Orte')}
            ${this._tagPicker('quests',    taggedQuests,    data.quests,    'Quests')}
            <div class="form-group" style="margin-top:10px;">
              <label>Ereignis-Tags</label>
              <div class="event-tags-chips" id="eventTagsChips">
                ${taggedEvents.map(e => `<span class="tag-chip event-chip">${this._esc(e)}<button class="chip-rm-event" data-event="${this._esc(e)}">×</button></span>`).join('')}
              </div>
              <div class="event-input-row">
                <input type="text" id="eventTagInput" placeholder="Tag eingeben + Enter (z.B. Kampf, Handel)">
                <button id="addEventTagBtn" class="btn-secondary">+</button>
              </div>
            </div>
          </div>

          ${App.currentCharacter?.campaignId ? `
          <div class="form-group">
            <label class="camp-share-label">
              <input type="checkbox" id="entryCampaignToggle" ${(isNew || s.isCampaign) ? 'checked' : ''}>
              <span>🏕 In Kampagne teilen</span>
            </label>
          </div>` : ''}
          <div class="detail-form-actions">
            <button id="saveDetailBtn" class="btn-primary">${isNew ? 'Erstellen' : 'Speichern'}</button>
            <button id="backBtn2" class="btn-secondary">Abbrechen</button>
          </div>
        </div>`;
    } else {
      // ── Leseansicht ──
      const sideRefs      = this._sessionRefs(s, data);
      const sideRefsCount = sideRefs.persons.length + sideRefs.locations.length + sideRefs.quests.length;
      html += `
        <div class="session-view logbook">
          <div class="logbook-layout${sideRefsCount ? ' has-side' : ''}">
          <div class="logbook-main">
          <header class="logbook-header">
            <div class="logbook-meta">
              ${s.inGameDate ? `<span class="logbook-stamp" title="In-Game-Datum">${this._esc(s.inGameDate)}</span>` : ''}
              ${s.isActive ? '<span class="session-status-badge">Aktiv</span>' : ''}
              ${s.sessionDate ? `<span class="logbook-realdate" title="Spieltermin">Spieltermin ${this._esc(s.sessionDate)}</span>` : ''}
            </div>
            <h3 class="logbook-title">${this._esc(s.title || 'Ohne Titel')}</h3>
          </header>
          <div class="md-content">${s.content ? this._logbookDays(Md.render(s.content)) : '<em>Kein Inhalt</em>'}</div>
          ${s.attachments?.length ? `
            <div class="attachment-list">
              ${s.attachments.map(a => `
                <a href="${this._esc(FileSync.getUrl(a.id))}" target="_blank" rel="noopener" class="attachment-chip attachment-link">
                  📄 ${this._esc(a.filename)}
                </a>`).join('')}
            </div>` : ''}
          ${taggedEvents.length ? `<div class="session-events">${taggedEvents.map(e => `<span class="tag-chip event-chip">${this._esc(e)}</span>`).join('')}</div>` : ''}
          ${taggedPersons.length || taggedLocations.length || taggedQuests.length ? `
            <div class="session-links">
              ${taggedPersons.length ? `<div class="session-link-group"><strong>Personen:</strong>
                ${taggedPersons.map(p => `<span class="link-chip pop-chip person-link" data-tab="persons" data-id="${this._esc(p.id)}">${this._esc(p.name)}</span>`).join('')}
              </div>` : ''}
              ${taggedLocations.length ? `<div class="session-link-group"><strong>Orte:</strong>
                ${taggedLocations.map(l => `<span class="link-chip pop-chip location-link" data-tab="locations" data-id="${this._esc(l.id)}">${this._esc(l.name)}</span>`).join('')}
              </div>` : ''}
              ${taggedQuests.length ? `<div class="session-link-group"><strong>${App._label('quests')}:</strong>
                ${taggedQuests.map(q => `<span class="link-chip pop-chip quest-link" data-tab="quests" data-id="${this._esc(q.id)}">${this._esc(q.title)}</span>`).join('')}
              </div>` : ''}
            </div>` : ''}
          </div>
          ${sideRefsCount ? this._logbookSideHtml(sideRefs) : ''}
          </div>
        </div>`;
    }

    html += '</div>';
    return html;
  },

  // ─────────────────────────── PERSONEN-DATENBANK ──────────────────────────
  _personList(data) {
    const locationOpts = [
      { v: '', l: 'Alle Orte' },
      ...data.locations.map(l => ({ v: l.id, l: l.name || '(Kein Name)' }))
    ];

    // Personen der aktiven Session: getaggt oder im Text per @ erwähnt.
    const activeSess = this._activeSession(data);
    const activeIds  = this._sessionPersonIds(activeSess);
    const favCount   = data.persons.filter(p => p.isFavorite).length;

    let html = `<div class="person-list-header">
      <div class="person-search-row">
        <input type="text" id="personSearch" class="notes-search" placeholder="Personen suchen …">
        <button id="addPersonBtn" class="btn-success">+ Person</button>
      </div>
      <div class="session-filter-group">
        <span class="session-filter-label">Filter</span>
        <div class="session-filter-fields">
          <select id="filterPersonRelation">
            <option value="">Alle Beziehungen</option>
            <option value="friendly">Freundlich</option>
            <option value="neutral">Neutral</option>
            <option value="hostile">Feindlich</option>
          </select>
          ${data.locations.length ? `<select id="filterLocation">
            ${locationOpts.map(o => `<option value="${this._esc(o.v)}">${this._esc(o.l)}</option>`).join('')}
          </select>` : ''}
        </div>
      </div>
      <div class="pf-row">
        <div class="pf-chip-group">
          <button type="button" class="pf-chip pf-fav${this._personFavOnly ? ' active' : ''}" id="filterPersonFav" aria-pressed="${this._personFavOnly}">⭐ Favoriten (${favCount})</button>
          ${activeSess ? `<button type="button" class="pf-chip pf-insession${this._personActiveOnly ? ' active' : ''}" id="filterPersonActive" aria-pressed="${this._personActiveOnly}"
                  title="${this._esc(activeSess.title || 'Aktive Session')}">● Aktive Session (${activeIds.size})</button>` : ''}
        </div>
        ${this._sortChips('persons', [{ value: 'name', label: 'Name' }, { value: 'createdAt', label: 'Erstellungsdatum' }])}
        <div class="pcard-zoom" role="group" aria-label="Porträtgröße">
          <button type="button" class="pcard-zoom-btn" id="personZoomOut" aria-label="Kleinere Porträts" title="Kleiner (mehr pro Zeile)"
                  ${this._personCols() >= this._personColsMax() ? 'disabled' : ''}>−</button>
          <button type="button" class="pcard-zoom-btn" id="personZoomIn" aria-label="Größere Porträts" title="Größer (weniger pro Zeile)"
                  ${this._personCols() <= this._PCARD_COLS_MIN ? 'disabled' : ''}>+</button>
        </div>
      </div>
    </div>`;

    if (data.persons.length === 0 && this._extEntries('persons').length === 0) {
      html += '<p class="notes-empty">Noch keine Personen eingetragen.</p>';
    } else {
      html += `<div class="person-card-grid cols-${this._personCols()}" id="personList">`;
      this._sortedList(data.persons, 'persons').forEach(p => {
        const sessCount = data.sessions.filter(s => s.tags?.persons?.includes(p.id)).length;
        const personLocs = (p.locationIds || []).map(lid => data.locations.find(l => l.id === lid)).filter(Boolean);
        const meta = [
          personLocs.length ? `📍 ${personLocs.map(l => this._esc(l.name)).join(', ')}` : '',
          sessCount ? `${sessCount} Session${sessCount !== 1 ? 's' : ''}` : ''
        ].filter(Boolean).join(' · ');

        html += `
          <div class="person-card notes-list-item person-list-item"
               data-id="${this._esc(p.id)}"
               data-name="${this._esc(p.name).toLowerCase()}"
               data-status="${this._esc(p.status || '')}"
               data-relation="${this._esc(p.relation || '')}"
               data-fav="${p.isFavorite ? '1' : ''}"
               data-insession="${activeIds.has(p.id) ? '1' : ''}"
               data-locationids="${this._esc((p.locationIds || []).join(' '))}">
            <button class="pcard-fav person-fav-btn${p.isFavorite ? ' active' : ''}" data-personid="${this._esc(p.id)}" title="Favorit">
              ${p.isFavorite ? '⭐' : '☆'}
            </button>
            <div class="pcard-img">
              ${this._personImgSrc(p)
                ? `<img src="${this._esc(this._personImgSrc(p))}" class="pcard-avatar-img">`
                : `<span class="pcard-avatar-ph">👤</span>`}
            </div>
            <div class="pcard-body">
              <div class="pcard-name">${this._esc(p.name || '(Kein Name)')}</div>
              ${p.role ? `<div class="pcard-role">${this._esc(p.role)}</div>` : ''}
              <div class="pcard-badges">
                <span class="status-badge status-${this._esc(p.status || 'unknown')}">${this._statusLabel(p.status)}</span>
                <span class="relation-badge rel-${this._esc(p.relation || 'neutral')}">${this._relationLabel(p.relation)}</span>
              </div>
              ${meta ? `<div class="pcard-meta">${meta}</div>` : ''}
              ${p.isCampaign ? '<div class="pcard-meta"><span class="camp-share-badge" title="In Kampagne geteilt">🏕 Kampagne</span></div>' : ''}
            </div>
          </div>`;
      });
      html += '</div>';
      html += '<p class="notes-empty" id="personFilterEmpty" hidden>Keine Personen für diesen Filter.</p>';
      const extPersons = this._extEntries('persons');
      if (extPersons.length) {
        html += `<div class="camp-ext-section"><span class="camp-ext-label">🏕 Von Mitspielern</span><div class="person-card-grid cols-${this._personCols()}">`;
        extPersons.forEach(p => {
          html += `<div class="camp-ext-entry pcard-ext person-card notes-list-item" data-id="${this._esc(p.id)}">
            <span class="pcard-name">${this._esc(p.name || '(Kein Name)')}</span>
            ${p.role ? `<span class="pcard-role">${this._esc(p.role)}</span>` : ''}
          </div>`;
        });
        html += '</div></div>';
      }
    }
    return html;
  },

  _personDetail(id, data) {
    const isNew = id === 'new';
    const p = isNew
      ? { id: 'new', name: '', role: '', description: '', status: 'alive', relation: 'neutral', image: null, locationIds: [],
          ...App._extraFieldDefaults('persons') }
      : this._findEntry('persons', id, data);
    if (!p) return '<p class="notes-empty">Person nicht gefunden.</p>';

    window._personCurrentImage       = undefined; // Altbestand-Bridge: undefined = unveraendert; null = entfernt; string = neu gesetzt (Base64, Fallback wenn Upload fehlschlaegt)
    window._personCurrentImageFileId = undefined; // gleiches Muster fuer die hochgeladene Datei-ID (Phase 2)

    // Init Orts-Verknuepfungs-Staging beim ersten Betreten des Bearbeitungsmodus
    if (App.editMode && !this._editPersonLinks) {
      this._editPersonLinks = { locations: [...(p.locationIds || [])] };
    }
    const linkedLocationIds = App.editMode ? (this._editPersonLinks?.locations || []) : (p.locationIds || []);
    const linkedLocationObjs = linkedLocationIds.map(lid => data.locations.find(l => l.id === lid)).filter(Boolean);

    const linkedSessions = data.sessions.filter(s => s.tags?.persons?.includes(p.id));

    let html = `<div class="notes-detail">
      <div class="notes-detail-header">
        <button class="btn-back" id="backBtn">← Zurück</button>
        ${!isNew && App.editMode ? `<button class="btn-danger btn-icon" id="deleteItemBtn" data-id="${this._esc(p.id)}">🗑</button>` : ''}
      </div>`;

    if (App.editMode) {
      html += `
        <div class="detail-form">
          <div class="person-edit-layout">
            <div class="person-edit-image">
              <div id="personImgPreview" class="person-img-wrap">
                ${this._personImgSrc(p)
                  ? `<img src="${this._esc(this._personImgSrc(p))}" class="person-img-edit">`
                  : `<div class="person-img-placeholder">👤</div>`}
              </div>
              <label for="personImgUpload" class="person-img-upload-btn">Bild wählen</label>
              <input type="file" id="personImgUpload" accept="image/*" style="display:none;">
              ${this._personImgSrc(p) ? `<button id="personImgRemove" class="person-img-remove-btn">Bild entfernen</button>` : ''}
            </div>
            <div class="person-edit-fields">
              <div class="form-group"><label>Name</label>
                <input type="text" id="personName" value="${this._esc(p.name)}" placeholder="Name der Person">
              </div>
              <div class="form-group"><label>Rolle / Beruf</label>
                <input type="text" id="personRole" value="${this._esc(p.role)}" placeholder="z.B. Händler, Offizier, Informant">
              </div>
              <div class="detail-form-row">
                <div class="form-group">
                  <label>Status</label>
                  <select id="personStatus">
                    <option value="alive"   ${p.status === 'alive'   ? 'selected' : ''}>Lebendig</option>
                    <option value="dead"    ${p.status === 'dead'    ? 'selected' : ''}>Tot</option>
                    <option value="unknown" ${p.status === 'unknown' ? 'selected' : ''}>Unbekannt</option>
                  </select>
                </div>
                <div class="form-group">
                  <label>Beziehung</label>
                  <select id="personRelation">
                    <option value="friendly" ${p.relation === 'friendly' ? 'selected' : ''}>Freundlich</option>
                    <option value="neutral"  ${p.relation === 'neutral'  ? 'selected' : ''}>Neutral</option>
                    <option value="hostile"  ${p.relation === 'hostile'  ? 'selected' : ''}>Feindlich</option>
                  </select>
                </div>
                ${App._renderExtraFields('persons', p)}
              </div>
            </div>
          </div>
          ${this._tagPicker('locations', linkedLocationObjs, data.locations, 'Aufenthaltsorte', '_editPersonLinks')}
          <div class="form-group"><label>Beschreibung</label>
            <div class="loc-name-wrap">
              <textarea id="personDescription" rows="5" placeholder="Aussehen, Eigenheiten, wichtige Infos …">${this._esc(p.description)}</textarea>
              <div id="personDescriptionSuggestions" class="loc-suggestions mention-suggestions" style="display:none"></div>
            </div>
            ${MentionAutocomplete.insertBarHtml('personDescription')}
            <span class="md-hint">**fett** · *kursiv* · # Überschrift · | Tabelle | · @ verlinkt Personen/Orte/${App._label('quests')}/Journal</span>
          </div>
          <div class="form-group form-group-ts">
            <label>Erstellt am</label>
            <input type="datetime-local" id="entryCreatedAt" value="${p.createdAt ? this._esc(p.createdAt.slice(0,16)) : new Date().toISOString().slice(0,16)}">
          </div>
          ${isNew ? (() => {
            const active = this._activeSession(data);
            return `<label class="link-session-row">
              <input type="checkbox" id="linkToSession"${active ? ' checked' : ' disabled'}>
              <span>Mit aktivem Journal verlinken${active
                ? ` <em class="link-session-name">${this._esc(active.title || `Aktuelle ${App._label('session')}`)}</em>`
                : ` <em class="link-session-none">(keine aktive ${App._label('session')})</em>`}</span>
            </label>`;
          })() : ''}
          ${App.currentCharacter?.campaignId ? `
          <div class="form-group">
            <label class="camp-share-label">
              <input type="checkbox" id="entryCampaignToggle" ${(isNew || p.isCampaign) ? 'checked' : ''}>
              <span>🏕 In Kampagne teilen</span>
            </label>
          </div>` : ''}
          <div class="detail-form-actions">
            <button id="saveDetailBtn" class="btn-primary">${isNew ? 'Erstellen' : 'Speichern'}</button>
            <button id="backBtn2" class="btn-secondary">Abbrechen</button>
          </div>
        </div>`;
    } else {
      html += `
        <div class="person-view">
          <div class="person-view-header">
            ${this._personImgSrc(p) ? `<img src="${this._esc(this._personImgSrc(p))}" class="person-img-view">` : ''}
            <div class="person-view-meta">
              <h3>${this._esc(p.name || '(Kein Name)')}</h3>
              <div class="person-view-badges">
                <span class="status-badge status-${this._esc(p.status || 'unknown')}">${this._statusLabel(p.status)}</span>
                <span class="relation-badge rel-${this._esc(p.relation || 'neutral')}">${this._relationLabel(p.relation)}</span>
                ${linkedLocationObjs.map(loc => `<span class="link-chip location-link" data-tab="locations" data-id="${this._esc(loc.id)}">📍 ${this._esc(loc.name)}</span>`).join('')}
              </div>
              ${p.role ? `<p class="person-role"><em>${this._esc(p.role)}</em></p>` : ''}
              ${App._nonDefaultExtraFields('persons', p).map(f =>
                `<p class="entity-extra-badge">${this._esc(p[f.key])}</p>`).join('')}
            </div>
          </div>
          ${p.description ? `<div class="detail-desc md-content">${Md.render(p.description)}</div>` : ''}
          ${linkedSessions.length ? `
            <h4>Erscheint in ${App._label('sessions')}</h4>
            <div class="linked-items">
              ${linkedSessions.map(s => `
                <span class="link-chip session-link" data-tab="sessions" data-id="${this._esc(s.id)}">
                  ${s.sessionDate ? this._esc(s.sessionDate) + ' – ' : ''}${this._esc(s.title || 'Ohne Titel')}
                </span>`).join('')}
            </div>` : ''}
          ${NotesChronicle.render('persons', p.id)}
        </div>`;
    }

    html += '</div>';
    return html;
  },

  // ─────────────────────────── ORTS-DATENBANK ──────────────────────────────
  // Sektor eines Orts: Freitextfeld, sonst der Sektor der Kartenverknüpfung
  _locSector(l) { return (l.sector || l.mapSector || '').trim(); },

  _locationList(data) {
    // Saved worlds index for quick "already saved?" check in Travellermap results
    const savedIndex = new Set(
      data.locations.filter(l => l.mapSector && l.mapHex).map(l => `${l.mapSector}|${l.mapHex}`)
    );

    const allLocs = [...data.locations, ...this._extEntries('locations')];
    const campaignActive = !!App.currentCharacter?.campaignId ||
      allLocs.some(l => l.isCampaign) || this._extEntries('locations').length > 0;

    let html = `<div class="notes-list-header">
      <div class="loc-toolbar">
        <span class="loc-toolbar-hint">Sortieren: Spaltenname antippen · Filtern: ${Icons.svg('funnel', 'loc-hint-icon')}</span>
        <button id="addLocationBtn" class="btn-success">+ Ort</button>
      </div>
      <div class="loc-active-filters" id="locActiveFilters" hidden></div>
    </div><div class="notes-table-wrap"><table class="notes-table loc-table" id="locationList">
      <thead><tr>
        ${this._thFilter('locations', null, '<span class="sr-only">Kartenverknüpfung</span>', 'nt-link-col', 'linked')}
        ${this._thFilter('locations','name','Name','nt-name-col','name')}
        ${this._thFilter('locations','sector','Sektor','nt-sector-col','sector')}
        ${this._thFilter('locations','status','Status','nt-status-col','status')}
        ${this._thFilter('locations','visitedDate','In-Game','nt-date-col','date')}
        ${this._thFilter('locations', null, 'UWP', 'nt-detail-head nt-uwp-col', 'uwp')}
        ${campaignActive ? this._thFilter('locations','isCampaign','🏕','nt-camp-col','camp') : ''}
        ${this._thFilter('locations','createdAt','Erstellt','nt-date-col nt-created-col','created')}
      </tr></thead>
      <tbody>`;

    const cols = campaignActive ? 8 : 7;
    const row = (l, ext) => {
      const sector = this._locSector(l);
      const inCamp = ext || !!l.isCampaign;
      const linked = l.mapX != null;
      return `<tr class="notes-list-item location-list-item${ext ? ' camp-ext-row' : ''}" data-id="${this._esc(l.id)}"
                 data-name="${this._esc((l.name||'').toLowerCase())}"
                 data-locstatus="${this._esc(l.status || 'known')}"
                 data-sector="${this._esc(sector.toLowerCase())}"
                 data-date="${this._esc((l.visitedDate || '').toLowerCase())}"
                 data-uwp="${this._esc((l.uwp || '').toLowerCase())}"
                 data-created="${ext ? '' : this._esc((l.createdAt || '').slice(0, 10))}"
                 data-linked="${linked ? '1' : '0'}"
                 data-camp="${inCamp ? '1' : '0'}">
        <td class="nt-link-col">${linked
          ? `<button type="button" class="loc-list-map-btn" data-locid="${this._esc(l.id)}" title="Mit der Karte verknüpft – auf Karte zeigen" aria-label="Auf Karte zeigen">${Icons.svg('link', 'loc-link-icon')}</button>`
          : ''}</td>
        <td><span class="nli-title-inline">${this._esc(l.name || '(Kein Name)')}</span></td>
        <td class="nt-sector-col">${this._esc(sector)}</td>
        <td class="nt-status-col"><span class="loc-status-badge loc-${this._esc(l.status||'known')}">${this._locStatusLabel(l.status)}</span></td>
        <td class="nt-date-col">${this._esc(l.visitedDate || '')}</td>
        <td class="nt-detail-col nt-uwp-col">${this._esc(l.uwp || '')}</td>
        ${campaignActive ? `<td class="nt-camp-col">${inCamp ? '🏕' : ''}</td>` : ''}
        <td class="nt-date-col nt-created nt-created-col">${ext ? '' : (l.createdAt||'').slice(0,10)}</td>
      </tr>`;
    };

    if (data.locations.length === 0 && this._extEntries('locations').length === 0) {
      html += `<tr><td colspan="${cols}" class="nt-empty">Noch keine Orte eingetragen.</td></tr>`;
    } else {
      this._sortedList(data.locations, 'locations').forEach(l => { html += row(l, false); });
      this._sortedList(this._extEntries('locations'), 'locations').forEach(l => { html += row(l, true); });
      html += `<tr class="loc-filter-empty" id="locFilterEmpty" hidden><td colspan="${cols}" class="nt-empty">Keine Orte für diesen Filter.</td></tr>`;
    }
    html += '</tbody></table></div>';
    return html;
  },

  _locationDetail(id, data) {
    const isNew = id === 'new';
    const prefill = isNew && this._prefillLocation ? this._prefillLocation : null;
    this._prefillLocation = null;
    const l = isNew
      ? { id: 'new', name: prefill?.name || '', sector: prefill?.sector || '', uwp: prefill?.uwp || '',
          // Neuer Ort startet als "Bekannt" (User-Wunsch 02.12.2026), wie
          // schon bei Tag-Picker/@-Neuanlage. Kein Besuchsdatum vorbelegen —
          // das Feld ist bei "Bekannt" ausgeblendet; beim Umstellen auf
          // "Besucht" belegt der change-Handler es aus dem aktiven Journal vor.
          description: '', notes: '', status: 'known',
          visitedDate: '',
          mapX: prefill?.mapX ?? null, mapY: prefill?.mapY ?? null,
          mapSector: prefill?.mapSector || null, mapHex: prefill?.mapHex || null }
      : this._findEntry('locations', id, data);
    if (!l) return '<p class="notes-empty">Ort nicht gefunden.</p>';

    const linkedSessions = data.sessions.filter(s => s.tags?.locations?.includes(l.id));
    const directPersons  = data.persons.filter(p => (p.locationIds || []).includes(l.id));
    const sessionPersonIds = data.sessions
      .filter(s => s.tags?.locations?.includes(l.id) && s.tags?.persons?.length)
      .flatMap(s => s.tags.persons)
      .filter((v, i, a) => a.indexOf(v) === i);
    const sessionPersons = sessionPersonIds
      .map(pid => data.persons.find(p => p.id === pid))
      .filter(Boolean)
      .filter(p => !directPersons.some(dp => dp.id === p.id));
    const linkedPersons = [...directPersons, ...sessionPersons];

    let html = `<div class="notes-detail">
      <div class="notes-detail-header">
        <button class="btn-back" id="backBtn">← Zurück</button>
        ${!isNew && App.editMode ? `<button class="btn-danger btn-icon" id="deleteItemBtn" data-id="${this._esc(l.id)}">🗑</button>` : ''}
      </div>`;

    if (App.editMode) {
      const isLinked = l.mapX != null;
      html += `
        <div class="detail-form">
          <div class="form-group">
            <label>Ort</label>
            <div class="loc-name-wrap">
              <input type="search" id="locName" value="${this._esc(l.name)}" placeholder="Systemname suchen …" autocomplete="off" spellcheck="false">
              <div id="locNameSuggestions" class="loc-suggestions"></div>
            </div>
            ${isLinked ? `
              <div class="loc-map-badge" id="locMapBadge">
                🗺 Verknüpft: ${this._esc(l.mapSector || '')} ${this._esc(l.mapHex || '')}
                <button id="locMapUnlink" class="loc-map-unlink">× Entfernen</button>
              </div>` : ''}
            <input type="hidden" id="locMapX"      value="${this._esc(String(l.mapX ?? ''))}">
            <input type="hidden" id="locMapY"      value="${this._esc(String(l.mapY ?? ''))}">
            <input type="hidden" id="locMapSector" value="${this._esc(l.mapSector || '')}">
            <input type="hidden" id="locMapHex"    value="${this._esc(l.mapHex    || '')}">
          </div>
          <div class="detail-form-row">
            <div class="form-group"><label>Sektor / Subsector</label>
              <input type="text" id="locSector" value="${this._esc(l.sector)}" placeholder="z.B. Spinward Marches / Regina">
            </div>
            <div class="form-group"><label>UWP</label>
              <input type="text" id="locUwp" value="${this._esc(l.uwp)}" placeholder="z.B. A867954-B" style="font-family: monospace;">
            </div>
          </div>
          <div class="detail-form-row">
            <div class="form-group"><label>Status</label>
              <select id="locStatus">
                <option value="visited" ${l.status === 'visited' ? 'selected' : ''}>Besucht</option>
                <option value="known"   ${l.status === 'known'   ? 'selected' : ''}>Bekannt</option>
                <option value="rumor"   ${l.status === 'rumor'   ? 'selected' : ''}>Gerücht</option>
              </select>
            </div>
            <div class="form-group" id="visitedDateGroup" style="${l.status !== 'visited' ? 'display:none' : ''}">
              <label>Besuchsdatum${App._calendar().label ? ` (${this._esc(App._calendar().label)})` : ''}</label>
              ${App._calendar().renderInput('locVisitedDate', l.visitedDate || '')}
            </div>
          </div>
          <div class="form-group"><label>Beschreibung</label>
            <div class="loc-name-wrap">
              <textarea id="locDescription" rows="4" placeholder="Atmosphäre, Regierung, wichtige Orte …">${this._esc(l.description)}</textarea>
              <div id="locDescriptionSuggestions" class="loc-suggestions mention-suggestions" style="display:none"></div>
            </div>
            ${MentionAutocomplete.insertBarHtml('locDescription')}
            <span class="md-hint">**fett** · *kursiv* · # Überschrift · | Tabelle | · @ verlinkt Personen/Orte/${App._label('quests')}/Journal</span>
          </div>
          <div class="form-group"><label>Notizen</label>
            <div class="loc-name-wrap">
              <textarea id="locNotes" rows="3" placeholder="Persönliche Anmerkungen, Gerüchte, Kontakte …">${this._esc(l.notes)}</textarea>
              <div id="locNotesSuggestions" class="loc-suggestions mention-suggestions" style="display:none"></div>
            </div>
            ${MentionAutocomplete.insertBarHtml('locNotes')}
            <span class="md-hint">**fett** · *kursiv* · # Überschrift · | Tabelle | · @ verlinkt Personen/Orte/${App._label('quests')}/Journal</span>
          </div>
          <div class="form-group form-group-ts">
            <label>Erstellt am</label>
            <input type="datetime-local" id="entryCreatedAt" value="${l.createdAt ? this._esc(l.createdAt.slice(0,16)) : new Date().toISOString().slice(0,16)}">
          </div>
          ${isNew ? (() => {
            const active = this._activeSession(data);
            return `<label class="link-session-row">
              <input type="checkbox" id="linkToSession"${active ? ' checked' : ' disabled'}>
              <span>Mit aktivem Journal verlinken${active
                ? ` <em class="link-session-name">${this._esc(active.title || `Aktuelle ${App._label('session')}`)}</em>`
                : ` <em class="link-session-none">(keine aktive ${App._label('session')})</em>`}</span>
            </label>`;
          })() : ''}
          ${App.currentCharacter?.campaignId ? `
          <div class="form-group">
            <label class="camp-share-label">
              <input type="checkbox" id="entryCampaignToggle" ${(isNew || l.isCampaign) ? 'checked' : ''}>
              <span>🏕 In Kampagne teilen</span>
            </label>
          </div>` : ''}
          <div class="detail-form-actions">
            <button id="saveDetailBtn" class="btn-primary">${isNew ? 'Erstellen' : 'Speichern'}</button>
            <button id="backBtn2" class="btn-secondary">Abbrechen</button>
          </div>
        </div>`;
    } else {
      html += `
        <div class="location-view">
          <div class="location-view-header">
            <h3>${this._esc(l.name || '(Kein Name)')}</h3>
            <span class="loc-status-badge loc-${this._esc(l.status || 'known')}">${this._locStatusLabel(l.status)}</span>
          </div>
          <div class="loc-meta">
            ${l.sector ? `<span>📍 ${this._esc(l.sector)}</span>` : ''}
            ${l.visitedDate ? `<span>📅 ${this._esc(l.visitedDate)}</span>` : ''}
            ${l.mapX != null
              ? `<button class="btn-map-show" id="showOnMapBtn" data-locid="${this._esc(l.id)}">🗺 Auf Karte zeigen</button>`
              : ''}
          </div>
          ${l.uwp ? (() => {
            const uwp = this._decodeUWP(l.uwp);
            return `<div class="loc-uwp-block">
              <div class="loc-uwp-header">
                <span class="loc-uwp-label">Universal World Profile</span>
                <code class="loc-uwp-code">${this._esc(l.uwp)}</code>
              </div>
              ${uwp ? `<div class="loc-uwp-stats">
                <div class="loc-uwp-stat"><span class="loc-uwp-icon">🚀</span><span class="loc-uwp-key">Raumhafen</span><span class="loc-uwp-val">${this._esc(uwp.starport)}</span></div>
                <div class="loc-uwp-stat"><span class="loc-uwp-icon">🌍</span><span class="loc-uwp-key">Größe</span><span class="loc-uwp-val">${this._esc(uwp.size)}</span></div>
                <div class="loc-uwp-stat"><span class="loc-uwp-icon">💨</span><span class="loc-uwp-key">Atmosphäre</span><span class="loc-uwp-val">${this._esc(uwp.atmosphere)}</span></div>
                <div class="loc-uwp-stat"><span class="loc-uwp-icon">💧</span><span class="loc-uwp-key">Hydrosphäre</span><span class="loc-uwp-val">${this._esc(uwp.hydrosphere)}</span></div>
                <div class="loc-uwp-stat"><span class="loc-uwp-icon">👥</span><span class="loc-uwp-key">Bevölkerung</span><span class="loc-uwp-val">${this._esc(uwp.population)}</span></div>
                <div class="loc-uwp-stat"><span class="loc-uwp-icon">🏛</span><span class="loc-uwp-key">Regierung</span><span class="loc-uwp-val">${this._esc(uwp.government)}</span></div>
                <div class="loc-uwp-stat"><span class="loc-uwp-icon">⚖️</span><span class="loc-uwp-key">Gesetzesstufe</span><span class="loc-uwp-val">${this._esc(uwp.lawLevel)}</span></div>
                <div class="loc-uwp-stat"><span class="loc-uwp-icon">🔧</span><span class="loc-uwp-key">Technologie</span><span class="loc-uwp-val">${this._esc(uwp.techLevel)}</span></div>
              </div>` : ''}
            </div>`;
          })() : ''}
          ${l.description ? `<div class="detail-desc md-content">${Md.render(l.description)}</div>` : ''}
          ${l.notes ? `<div class="detail-notes"><strong>Notizen</strong><div class="md-content">${Md.render(l.notes)}</div></div>` : ''}
          ${linkedSessions.length ? `
            <h4>Erwähnt in ${App._label('sessions')}</h4>
            <div class="linked-items">
              ${linkedSessions.map(s => `<span class="link-chip session-link" data-tab="sessions" data-id="${this._esc(s.id)}">${s.sessionDate ? this._esc(s.sessionDate) + ' – ' : ''}${this._esc(s.title || 'Ohne Titel')}</span>`).join('')}
            </div>` : ''}
          ${directPersons.length ? `
            <h4>Personen hier</h4>
            <div class="linked-items">
              ${directPersons.map(p => `<span class="link-chip person-link" data-tab="persons" data-id="${this._esc(p.id)}">📍 ${this._esc(p.name)}</span>`).join('')}
            </div>` : ''}
          ${sessionPersons.length ? `
            <h4>Aus ${App._label('sessions')} bekannt</h4>
            <div class="linked-items">
              ${sessionPersons.map(p => `<span class="link-chip person-link" data-tab="persons" data-id="${this._esc(p.id)}">${this._esc(p.name)}</span>`).join('')}
            </div>` : ''}
          ${NotesChronicle.render('locations', l.id)}
        </div>`;
    }

    html += '</div>';
    return html;
  },

  // ──────────────────────────── QUEST-TRACKER ──────────────────────────────
  _questList(data) {
    const counts = { active: 0, backlog: 0, completed: 0, failed: 0 };
    data.quests.forEach(q => { if (counts[q.status] !== undefined) counts[q.status]++; });

    const f = this._questFilterVal;
    let html = `<div class="notes-list-header">
      <div class="person-search-row">
        <input type="text" id="questSearch" class="notes-search" placeholder="${App._label('quests')} durchsuchen …">
        <button id="addQuestBtn" class="btn-success">+ ${App._label('quest')}</button>
      </div>
      <div class="session-filter-group">
        <span class="session-filter-label">Filter</span>
        <div class="session-filter-fields">
          <select id="filterQuestStatus">
            <option value="active"    ${f==='active'    ?'selected':''}>Aktiv (${counts.active})</option>
            <option value="backlog"   ${f==='backlog'   ?'selected':''}>Backlog (${counts.backlog})</option>
            <option value="completed" ${f==='completed' ?'selected':''}>Erledigt (${counts.completed})</option>
            <option value="failed"    ${f==='failed'    ?'selected':''}>Gescheitert (${counts.failed})</option>
            <option value=""          ${f===''          ?'selected':''}>Alle</option>
          </select>
        </div>
      </div>
    </div><div class="notes-table-wrap"><table class="notes-table" id="questList">
      <thead><tr>
        <th class="nt-col-head nt-date-col">In-Game</th>
        ${this._th('quests','title','Titel')}
        <th class="nt-col-head nt-detail-head">Auftraggeber / Belohnung</th>
        ${this._th('quests','isCampaign','🏕','nt-camp-col')}
        <th class="nt-col-head nt-date-col">Real</th>
        ${this._th('quests','createdAt','Erstellt','nt-date-col')}
      </tr></thead>
      <tbody>`;

    const filtered = this._sortedList(data.quests, 'quests')
      .filter(q => !f || (q.status || 'active') === f);

    if (data.quests.length === 0 && this._extEntries('quests').length === 0) {
      html += `<tr><td colspan="6" class="nt-empty">Noch keine ${App._label('quests')} eingetragen.</td></tr>`;
    } else if (filtered.length === 0) {
      html += `<tr><td colspan="6" class="nt-empty">Keine ${App._label('quests')} in dieser Kategorie.</td></tr>`;
    }

    filtered.forEach(q => {
      const giverNames = (q.questGiverIds || []).map(pid => data.persons.find(p => p.id === pid)).filter(Boolean).map(p => p.name).join(', ');
      const detail = [giverNames, q.reward].filter(Boolean).join(' · ');
      html += `<tr class="notes-list-item quest-list-item" data-id="${this._esc(q.id)}"
                  data-qstatus="${this._esc(q.status || 'active')}"
                  data-name="${this._esc((q.title||'').toLowerCase())}">
        <td class="nt-date-col"></td>
        <td>
          <span class="nli-title-inline">${this._esc(q.title || 'Ohne Titel')}</span>
          <span class="quest-status-badge qst-${this._esc(q.status||'active')}">${this._questStatusLabel(q.status)}</span>
        </td>
        <td class="nt-detail-col">${this._esc(detail)}</td>
        <td class="nt-camp-col">${q.isCampaign ? '🏕' : ''}</td>
        <td></td>
        <td class="nt-date-col nt-created">${(q.createdAt||'').slice(0,10)}</td>
      </tr>`;
    });

    this._extEntries('quests').forEach(q => {
      html += `<tr class="camp-ext-row notes-list-item" data-id="${this._esc(q.id)}">
        <td></td>
        <td><span class="nli-title-inline">${this._esc(q.title || 'Ohne Titel')}</span>
          <span class="quest-status-badge qst-${this._esc(q.status||'active')}">${this._questStatusLabel(q.status)}</span></td>
        <td class="nt-detail-col"></td>
        <td class="nt-camp-col">🏕</td>
        <td></td><td></td>
      </tr>`;
    });
    html += '</tbody></table></div>';
    return html;
  },

  _questDetail(id, data) {
    const isNew = id === 'new';
    const q = isNew
      ? { id: 'new', title: '', description: '', objective: '', reward: '', questGiverIds: [], locationIds: [], status: 'active' }
      : this._findEntry('quests', id, data);
    if (!q) return `<p class="notes-empty">${App._label('quest')} nicht gefunden.</p>`;

    // Init Auftraggeber-/Orts-Verknuepfungs-Staging beim ersten Betreten des Bearbeitungsmodus
    if (App.editMode && !this._editQuestLinks) {
      this._editQuestLinks = { persons: [...(q.questGiverIds || [])], locations: [...(q.locationIds || [])] };
    }
    const giverIds    = App.editMode ? (this._editQuestLinks?.persons   || []) : (q.questGiverIds || []);
    const questLocIds = App.editMode ? (this._editQuestLinks?.locations || []) : (q.locationIds   || []);
    const givers   = giverIds.map(pid => data.persons.find(p => p.id === pid)).filter(Boolean);
    const questLocs = questLocIds.map(lid => data.locations.find(l => l.id === lid)).filter(Boolean);
    const linkedSessions = data.sessions.filter(s => s.tags?.quests?.includes(q.id));

    let html = `<div class="notes-detail">
      <div class="notes-detail-header">
        <button class="btn-back" id="backBtn">← Zurück</button>
        ${!isNew && App.editMode ? `<button class="btn-danger btn-icon" id="deleteItemBtn" data-id="${this._esc(q.id)}">🗑</button>` : ''}
      </div>`;

    if (App.editMode) {
      html += `
        <div class="detail-form">
          <div class="form-group"><label>Titel</label>
            <input type="text" id="questTitle" value="${this._esc(q.title)}" placeholder="${App._label('quest')}name">
          </div>
          <div class="form-group"><label>Status</label>
            <select id="questStatus">
              <option value="active"    ${q.status === 'active'    ? 'selected' : ''}>Aktiv</option>
              <option value="backlog"   ${q.status === 'backlog'   ? 'selected' : ''}>Backlog</option>
              <option value="completed" ${q.status === 'completed' ? 'selected' : ''}>Abgeschlossen</option>
              <option value="failed"    ${q.status === 'failed'    ? 'selected' : ''}>Gescheitert</option>
            </select>
          </div>
          ${this._tagPicker('persons',   givers,    data.persons,   'Auftraggeber', '_editQuestLinks')}
          ${this._tagPicker('locations', questLocs, data.locations, 'Orte',         '_editQuestLinks')}
          <div class="form-group"><label>Ziel / Aufgabe</label>
            <div class="loc-name-wrap">
              <textarea id="questObjective" rows="3" placeholder="Was muss erreicht werden?">${this._esc(q.objective)}</textarea>
              <div id="questObjectiveSuggestions" class="loc-suggestions mention-suggestions" style="display:none"></div>
            </div>
            ${MentionAutocomplete.insertBarHtml('questObjective')}
            <span class="md-hint">**fett** · *kursiv* · - Liste · | Tabelle | · @ verlinkt Personen/Orte/${App._label('quests')}/Journal</span>
          </div>
          <div class="form-group"><label>Belohnung</label>
            <input type="text" id="questReward" value="${this._esc(q.reward)}" placeholder="z.B. 50.000 ${this._esc(App._currency())}, Passage, Information">
          </div>
          <div class="form-group"><label>Beschreibung / Hintergrund</label>
            <div class="loc-name-wrap">
              <textarea id="questDescription" rows="4" placeholder="Kontext, Hinweise, offene Fragen …">${this._esc(q.description)}</textarea>
              <div id="questDescriptionSuggestions" class="loc-suggestions mention-suggestions" style="display:none"></div>
            </div>
            ${MentionAutocomplete.insertBarHtml('questDescription')}
            <span class="md-hint">**fett** · *kursiv* · # Überschrift · | Tabelle | · @ verlinkt Personen/Orte/${App._label('quests')}/Journal</span>
          </div>
          <div class="form-group form-group-ts">
            <label>Erstellt am</label>
            <input type="datetime-local" id="entryCreatedAt" value="${q.createdAt ? this._esc(q.createdAt.slice(0,16)) : new Date().toISOString().slice(0,16)}">
          </div>
          ${App.currentCharacter?.campaignId ? `
          <div class="form-group">
            <label class="camp-share-label">
              <input type="checkbox" id="entryCampaignToggle" ${(isNew || q.isCampaign) ? 'checked' : ''}>
              <span>🏕 In Kampagne teilen</span>
            </label>
          </div>` : ''}
          <div class="detail-form-actions">
            <button id="saveDetailBtn" class="btn-primary">${isNew ? 'Erstellen' : 'Speichern'}</button>
            <button id="backBtn2" class="btn-secondary">Abbrechen</button>
          </div>
        </div>`;
    } else {
      html += `
        <div class="quest-view">
          <div class="quest-view-header">
            <h3>${this._esc(q.title || 'Ohne Titel')}</h3>
            <span class="quest-status-badge qst-${this._esc(q.status || 'active')}">${this._questStatusLabel(q.status)}</span>
          </div>
          ${givers.length ? `<p class="quest-giver">Auftraggeber: ${givers.map(g => `<span class="link-chip person-link" data-tab="persons" data-id="${this._esc(g.id)}">${this._esc(g.name)}</span>`).join(' ')}</p>` : ''}
          ${questLocs.length ? `<p class="quest-locations">Orte: ${questLocs.map(l => `<span class="link-chip location-link" data-tab="locations" data-id="${this._esc(l.id)}">${this._esc(l.name)}</span>`).join(' ')}</p>` : ''}
          ${q.objective ? `<div class="detail-section"><strong>Ziel</strong><div class="md-content">${Md.render(q.objective)}</div></div>` : ''}
          ${q.reward ? `<div class="detail-section"><strong>Belohnung:</strong> ${this._esc(q.reward)}</div>` : ''}
          ${q.description ? `<div class="detail-desc md-content">${Md.render(q.description)}</div>` : ''}
          ${linkedSessions.length ? `
            <h4>Erwähnt in ${App._label('sessions')}</h4>
            <div class="linked-items">
              ${linkedSessions.map(s => `<span class="link-chip session-link" data-tab="sessions" data-id="${this._esc(s.id)}">${s.sessionDate ? this._esc(s.sessionDate) + ' – ' : ''}${this._esc(s.title || 'Ohne Titel')}</span>`).join('')}
            </div>` : ''}
          ${NotesChronicle.render('quests', q.id)}
        </div>`;
    }

    html += '</div>';
    return html;
  },

  // ────────────────────────── TAG-PICKER HELPER ────────────────────────────
  // contextKey: Name der this[...]-Eigenschaft, in der die ausgewaehlten IDs pro
  // type gespeichert werden (this[contextKey][type] = string[]). Default
  // '_editTags' fuer den urspruenglichen Anwendungsfall (Session-Verknuepfungen).
  // Da pro gerenderter Seite immer nur EIN Detailformular aktiv ist, kollidiert
  // ein type (z.B. 'locations') nie zwischen zwei gleichzeitig sichtbaren
  // Pickern - deshalb reicht data-context neben dem bestehenden data-type,
  // ohne die IDs/Selektoren selbst um den Context erweitern zu muessen.
  _tagPicker(type, selected, all, label, contextKey = '_editTags') {
    const selectedIds = selected.map(x => x.id);
    const available   = all.filter(x => !selectedIds.includes(x.id));
    const nameKey     = type === 'quests' ? 'title' : 'name';

    return `
      <div class="tag-picker" data-type="${type}" data-context="${contextKey}">
        <label>${label}</label>
        <div class="tag-chips" id="chips-${type}">
          ${selected.map(x => `
            <span class="tag-chip tp-chip" data-type="${type}" data-id="${this._esc(x.id)}" data-context="${contextKey}">
              ${this._esc(x[nameKey])}
              <button class="chip-rm" data-type="${type}" data-id="${this._esc(x.id)}" data-context="${contextKey}">×</button>
            </span>`).join('')}
          <button class="chip-add-btn" data-type="${type}">+ ${label}</button>
        </div>
        <div class="tag-picker-dropdown" id="tpd-${type}" style="display:none">
          <input type="text" class="tp-search" data-type="${type}" placeholder="${label} suchen …">
          <button class="tp-create-btn" data-type="${type}">✚ ${this._newItemLabel(type)}</button>
          <div class="tp-create-form" id="tpcf-${type}" style="display:none">
            <input type="text" class="tp-create-input" data-type="${type}" data-context="${contextKey}" placeholder="Name …">
            <button class="tp-create-save btn-primary" data-type="${type}" data-context="${contextKey}">Erstellen</button>
          </div>
          <div class="tp-options" id="tpo-${type}">
            ${available.map(x => `
              <label class="tp-option">
                <input type="checkbox" data-type="${type}" data-id="${this._esc(x.id)}" data-context="${contextKey}">
                ${this._esc(x[nameKey])}
              </label>`).join('')}
            ${available.length === 0 ? '<p class="tp-empty">Keine weiteren Einträge</p>' : ''}
          </div>
        </div>
      </div>`;
  },

  // ───────────────────────────── LABEL HELPER ──────────────────────────────
  _statusLabel(s)      { return { alive: 'Lebendig', dead: 'Tot', unknown: 'Unbekannt' }[s] || 'Unbekannt'; },
  _relationLabel(r)    { return { friendly: 'Freundlich', neutral: 'Neutral', hostile: 'Feindlich' }[r] || 'Neutral'; },
  _locStatusLabel(s)   { return { visited: 'Besucht', known: 'Bekannt', rumor: 'Gerücht' }[s] || 'Bekannt'; },
  _questStatusLabel(s) { return { active: 'Aktiv', backlog: 'Backlog', completed: 'Abgeschlossen', failed: 'Gescheitert' }[s] || 'Aktiv'; },
  _newItemLabel(type)  { return { persons: 'Neue Person', locations: 'Neuen Ort', quests: `Neue ${App._label('quest')}` }[type] || 'Neu'; },

  // ──────────────────────────────── SAVE ───────────────────────────────────
  save(character) {
    const data = this._d(character);

    if (!this._detailId || !App.editMode) {
      character.notes = data;
      return;
    }

    const id = this._detailId;
    const isNew = id === 'new';

    const tsVal = document.getElementById('entryCreatedAt')?.value;
    const createdAt = tsVal ? new Date(tsVal).toISOString() : new Date().toISOString();

    if (this._activeTab === 'sessions') {
      const existing = isNew ? null : this._findEntry('sessions', id, data);
      const entry = {
        id:          isNew ? ('s' + Date.now()) : id,
        title:       document.getElementById('sessionTitle')?.value?.trim() || '',
        sessionDate: document.getElementById('sessionDate')?.value || '',
        inGameDate:  document.getElementById('sessionIngameDate')?.value || '',
        content:     document.getElementById('sessionContent')?.value || '',
        tags:        this._editTags || { persons: [], locations: [], quests: [], events: [] },
        attachments: this._editAttachments || existing?.attachments || [],
        isActive:    existing?.isActive || false,
        isCampaign:  !!(document.getElementById('entryCampaignToggle')?.checked ?? existing?.isCampaign),
        createdAt:   existing?.createdAt || createdAt,
        updatedAt:   new Date().toISOString(),
      };
      // "@"-Erwähnungen im Bericht verlinken die referenzierte Person/den Ort/
      // die Quest automatisch auch über das normale Tag-System (erscheint dann
      // z.B. in der "Personen:/Orte:/Quests:"-Übersicht am Sessionende und in
      // der Rückverlinkung bei der Person selbst). Rein additiv: Entfernen einer
      // Erwähnung aus dem Text entfernt den Tag nicht wieder automatisch, falls
      // er zusätzlich manuell über den Tag-Picker gesetzt wurde.
      for (const [, name, type, mentionId] of entry.content.matchAll(Md._MENTION_RE)) {
        const key = type + 's';
        if (!entry.tags[key].includes(mentionId)) entry.tags[key].push(mentionId);
      }
      if (isNew) {
        if (entry.title) { data.sessions.push(entry); this._detailId = entry.id; }
      } else {
        // Gemeinschaftliche Kampagnen-Eintraege: existiert die id lokal noch
        // nicht (fremder, gerade zum ersten Mal bearbeiteter Eintrag), unter
        // derselben id uebernehmen statt zu verwerfen - der naechste
        // _syncMyCampaignEntries()-Push schliesst sie dann automatisch mit ein.
        const idx = data.sessions.findIndex(s => String(s.id) === String(id));
        if (idx >= 0) data.sessions[idx] = entry;
        else data.sessions.push(entry);
      }
      // Kein FileSync.remove() mehr fuer beim Bearbeiten entfernte Anhaenge
      // (Chip-"×"-Klick nimmt sie nur aus _editAttachments, siehe
      // attachListeners) - siehe Plan "Server-Daten-Backup": still entfernen,
      // Aufraeumen nur noch ueber die Admin-Seite.
      // _editTags/_editAttachments intentionally NOT cleared here: autosave calls
      // save() without re-rendering, so clearing wuerde den Picker-/Anhang-Zustand
      // korrumpieren und Aenderungen beim naechsten manuellen Speichern verlieren.
      // Navigations-Handler clearen stattdessen.
      this._editTags = JSON.parse(JSON.stringify(entry.tags));
      this._editAttachments = JSON.parse(JSON.stringify(entry.attachments));

    } else if (this._activeTab === 'persons') {
      const existing = isNew ? null : this._findEntry('persons', id, data);
      const entry = {
        id:          isNew ? ('p' + Date.now()) : id,
        name:        document.getElementById('personName')?.value?.trim() || '',
        role:        document.getElementById('personRole')?.value?.trim() || '',
        ...App._readExtraFields('persons'),
        description: document.getElementById('personDescription')?.value || '',
        status:      document.getElementById('personStatus')?.value || 'alive',
        relation:    document.getElementById('personRelation')?.value || 'neutral',
        locationIds: this._editPersonLinks?.locations || existing?.locationIds || [],
        image:       window._personCurrentImage       !== undefined ? window._personCurrentImage       : (existing?.image ?? null),
        imageFileId: window._personCurrentImageFileId !== undefined ? window._personCurrentImageFileId : (existing?.imageFileId ?? null),
        isFavorite:  existing?.isFavorite || false,
        isCampaign:  !!(document.getElementById('entryCampaignToggle')?.checked ?? existing?.isCampaign),
        createdAt:   existing?.createdAt || createdAt,
        updatedAt:   new Date().toISOString(),
      };
      if (isNew) {
        if (entry.name) {
          data.persons.push(entry);
          this._detailId = entry.id;
          if (document.getElementById('linkToSession')?.checked) {
            const active = data.sessions.find(s => s.isActive);
            if (active) {
              if (!active.tags) active.tags = { persons: [], locations: [], quests: [], events: [] };
              if (!active.tags.persons) active.tags.persons = [];
              if (!active.tags.persons.includes(entry.id)) active.tags.persons.push(entry.id);
            }
          }
        }
      } else {
        const idx = data.persons.findIndex(p => String(p.id) === String(id));
        if (idx >= 0) data.persons[idx] = entry;
        else data.persons.push(entry); // fremder Eintrag, erstmalig uebernommen (siehe sessions-Kommentar oben)
      }
      // Kein FileSync.remove() mehr fuer das alte Personenbild - siehe Plan
      // "Server-Daten-Backup": still ersetzen, Aufraeumen nur noch ueber die
      // Admin-Seite.

    } else if (this._activeTab === 'locations') {
      const existing = isNew ? null : this._findEntry('locations', id, data);
      const rawX = document.getElementById('locMapX')?.value;
      const rawY = document.getElementById('locMapY')?.value;
      const entry = {
        id:          isNew ? ('l' + Date.now()) : id,
        name:        document.getElementById('locName')?.value?.trim() || '',
        sector:      document.getElementById('locSector')?.value?.trim() || '',
        uwp:         document.getElementById('locUwp')?.value?.trim() || '',
        status:      document.getElementById('locStatus')?.value || 'known',
        visitedDate: document.getElementById('locVisitedDate')?.value || '',
        description: document.getElementById('locDescription')?.value || '',
        notes:       document.getElementById('locNotes')?.value || '',
        mapX:        rawX !== '' && rawX != null ? parseInt(rawX) : null,
        mapY:        rawY !== '' && rawY != null ? parseInt(rawY) : null,
        mapSector:   document.getElementById('locMapSector')?.value || null,
        mapHex:      document.getElementById('locMapHex')?.value    || null,
        isCampaign:  !!(document.getElementById('entryCampaignToggle')?.checked ?? existing?.isCampaign),
        createdAt:   existing?.createdAt || createdAt,
        updatedAt:   new Date().toISOString(),
      };
      if (isNew) {
        if (entry.name) {
          data.locations.push(entry);
          this._detailId = entry.id;
          if (document.getElementById('linkToSession')?.checked) {
            const active = data.sessions.find(s => s.isActive);
            if (active) {
              if (!active.tags) active.tags = { persons: [], locations: [], quests: [], events: [] };
              if (!active.tags.locations) active.tags.locations = [];
              if (!active.tags.locations.includes(entry.id)) active.tags.locations.push(entry.id);
            }
          }
        }
      } else {
        const idx = data.locations.findIndex(l => String(l.id) === String(id));
        if (idx >= 0) data.locations[idx] = entry;
        else data.locations.push(entry); // fremder Eintrag, erstmalig uebernommen
      }

    } else if (this._activeTab === 'quests') {
      const existing = isNew ? null : this._findEntry('quests', id, data);
      const entry = {
        id:           isNew ? ('q' + Date.now()) : id,
        title:        document.getElementById('questTitle')?.value?.trim() || '',
        status:       document.getElementById('questStatus')?.value || 'active',
        questGiverIds: this._editQuestLinks?.persons   || existing?.questGiverIds || [],
        locationIds:   this._editQuestLinks?.locations || existing?.locationIds   || [],
        objective:    document.getElementById('questObjective')?.value || '',
        reward:       document.getElementById('questReward')?.value?.trim() || '',
        description:  document.getElementById('questDescription')?.value || '',
        isCampaign:   !!(document.getElementById('entryCampaignToggle')?.checked ?? existing?.isCampaign),
        createdAt:    existing?.createdAt || createdAt,
        updatedAt:    new Date().toISOString(),
      };
      if (isNew) {
        if (entry.title) { data.quests.push(entry); this._detailId = entry.id; }
      } else {
        const idx = data.quests.findIndex(q => String(q.id) === String(id));
        if (idx >= 0) data.quests[idx] = entry;
        else data.quests.push(entry); // fremder Eintrag, erstmalig uebernommen
      }
    }

    character.notes = data;
  },

  // Verwaiste @-Erwaehnung: der Text verweist auf eine id, zu der es weder
  // lokal noch im Kampagnen-Pool einen Eintrag gibt (auch keinen Tombstone —
  // bewusst geloeschte Eintraege bleiben geloescht). Entstand durch den
  // Push-Konflikt-Bug bis 3.53.2, bei dem frisch per @ angelegte Eintraege
  // verloren gingen. Nach Rueckfrage wird ein Stub unter DERSELBEN id
  // angelegt, damit Erwaehnung und Session-Tags wieder darauf zeigen.
  _restoreMissingMention(type, id, name) {
    const char = App.currentCharacter;
    if (!char || !id || !name) return false;
    const data = this._d(char);
    if (this._findEntry(type, id, data)) return false;
    const label = { persons: 'Person', locations: 'Ort', quests: App._label('quest') }[type];
    if (!confirm(`${label} „${name}" wurde nicht gefunden (ging vermutlich beim Synchronisieren verloren). Neu anlegen?`)) return false;
    const nameKey = type === 'quests' ? 'title' : 'name';
    const now  = new Date().toISOString();
    const item = { id, [nameKey]: name, createdAt: now, updatedAt: now };
    if (type === 'persons')   { item.status = 'alive'; item.relation = 'neutral'; }
    if (type === 'locations') { item.status = 'known'; }
    if (type === 'quests')    { item.status = 'active'; }
    Object.assign(item, App._extraFieldDefaults(type));
    data[type].push(item);
    char.notes = data;
    this._saveAndSync(char);
    return true;
  },

  _saveAndSync(char) {
    Storage.saveCharacter(char);
    if (char.campaignId) App._syncMyCampaignEntries();
  },

  // ─────────────────────────── EVENT LISTENER ──────────────────────────────
  attachListeners() {
    // Sub-Tab-Wechsel
    document.querySelectorAll('.notes-subtab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        if (App.currentCharacter) {
          this.save(App.currentCharacter);
          this._saveAndSync(App.currentCharacter);
        }
        this._activeTab = btn.dataset.tab;
        this._detailId  = null;
        this._editTags  = null;
        App.renderCurrentPage();
      });
    });

    // Sortierbare Tabellen-Header (Journal, Orte, Quests)
    document.querySelectorAll('.nt-sortable').forEach(th => {
      th.addEventListener('click', () => {
        const tab  = th.dataset.tab;
        const sort = th.dataset.sort;
        if (this._notesSort[tab] === sort) {
          this._notesDir[tab] = this._notesDir[tab] === 'asc' ? 'desc' : 'asc';
        } else {
          this._notesSort[tab] = sort;
          this._notesDir[tab]  = 'asc';
        }
        App.renderCurrentPage();
      });
    });

    // Sortier-Chips (Personen)
    document.querySelectorAll('.sort-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        this._notesSort[chip.dataset.tab] = chip.dataset.sort;
        App.renderCurrentPage();
      });
    });

    document.querySelectorAll('.sort-dir-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this._notesDir[btn.dataset.tab] = btn.dataset.dir;
        App.renderCurrentPage();
      });
    });

    // "← Zurück" und "Abbrechen"
    document.getElementById('backBtn')?.addEventListener('click', () => this._goBack());
    document.getElementById('backBtn2')?.addEventListener('click', () => this._goBack());

    // "Speichern / Erstellen" in Detail-Formularen
    document.getElementById('saveDetailBtn')?.addEventListener('click', () => {
      if (App.currentCharacter) {
        const wasNew = this._detailId === 'new';
        const tab    = this._activeTab;
        this.save(App.currentCharacter);
        this._saveAndSync(App.currentCharacter);
        if (tab === 'quests' || (wasNew && (tab === 'persons' || tab === 'sessions'))) App.editMode = false;
        App.renderCurrentPage();
      }
    });

    // Löschen (Tombstone statt Entfernen, damit die Löschung über Sync-Merge propagiert)
    document.getElementById('deleteItemBtn')?.addEventListener('click', (e) => {
      if (!confirm('Eintrag wirklich löschen?')) return;
      const id = e.currentTarget.dataset.id;
      const data = this._d(App.currentCharacter);
      const key = { sessions: 'sessions', persons: 'persons', locations: 'locations', quests: 'quests' }[this._activeTab];
      const item = data[key].find(x => String(x.id) === String(id));
      const now  = new Date().toISOString();
      if (item) {
        item._deleted  = true;
        item.deletedAt = now;
        item.updatedAt = now;
      } else {
        // Fremder, lokal noch nie uebernommener Eintrag - als Tombstone unter
        // derselben id neu anlegen, damit die Loeschung ueberhaupt gepusht
        // werden kann (gemeinschaftliche Kampagnen-Inhalte, siehe save()).
        const foreign = this._findEntry(key, id, data);
        if (foreign) data[key].push({ ...foreign, _deleted: true, deletedAt: now, updatedAt: now });
      }
      App.currentCharacter.notes = data;
      this._saveAndSync(App.currentCharacter);
      this._detailId = null;
      this._editTags = null;
      this._editAttachments = null;
      this._editPersonLinks = null;
      this._editQuestLinks = null;
      App.renderCurrentPage();
    });

    document.getElementById('showOnMapBtn')?.addEventListener('click', (e) => {
      KartePage._mapFocusId = e.currentTarget.dataset.locid;
      App.switchPage('karte');
    });

    document.querySelectorAll('.loc-list-map-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        KartePage._mapFocusId = btn.dataset.locid;
        App.switchPage('karte');
      });
    });

    this._attachLocAutocomplete();

    // Listen-Items → Detail-Ansicht (Event-Delegation für Tabellen-Rows)
    ['sessionList', 'locationList'].forEach(tableId => {
      document.getElementById(tableId)?.addEventListener('click', (e) => {
        const row = e.target.closest('tr.notes-list-item');
        if (row?.dataset.id) {
          this._detailId = row.dataset.id;
          this._editTags = null;
          this._editAttachments = null;
          App.renderCurrentPage();
        }
      });
    });
    // Quests: Klick öffnet direkt im Bearbeitungsmodus
    document.getElementById('questList')?.addEventListener('click', (e) => {
      const row = e.target.closest('tr.notes-list-item');
      if (row?.dataset.id) {
        if (!App.editMode) App.editMode = true;
        this._detailId = row.dataset.id;
        this._editTags = null;
        this._editAttachments = null;
        this._editQuestLinks = null;
        App.renderCurrentPage();
      }
    });
    // Personen-Karten (div-basiert, kein Table)
    document.querySelectorAll('.person-card.notes-list-item').forEach(item => {
      item.addEventListener('click', () => {
        this._detailId = item.dataset.id;
        this._editTags = null;
        this._editAttachments = null;
        this._editPersonLinks = null;
        App.renderCurrentPage();
      });
    });

    // Verlinkungen (Link-Chips) → zu dem betreffenden Tab + Eintrag springen.
    // Ausnahme: @-Erwähnungen im Fließtext (.mention-chip) öffnen für
    // Personen/Orte/Quests das editierbare Popover an Ort und Stelle, statt
    // die Leseposition zu verlassen (K2). Session-Erwähnungen und die
    // freistehenden Chip-Listen (Rückverlinkungen) springen weiterhin.
    // .chron-src: die Quellzeile eines Chronik-Absatzes — springt zur Session.
    document.querySelectorAll('.link-chip[data-tab], .chron-src[data-tab]').forEach(chip => {
      chip.addEventListener('click', () => {
        const tab = chip.dataset.tab;
        const id  = chip.dataset.id;
        // .pop-chip: die Zusammenfassungs-Chips unten im Journal-Eintrag —
        // öffnen ebenfalls das Popover; zur vollen Seite kommt man von dort
        // über dessen "Zur …-Seite ↗"-Link.
        if ((chip.classList.contains('mention-chip') || chip.classList.contains('pop-chip'))
            && ['persons', 'locations', 'quests'].includes(tab)) {
          if (chip.classList.contains('mention-chip') && this._restoreMissingMention(tab, id, chip.textContent.trim())) {
            MentionPopover.open({ type: tab, id, anchorEl: chip, isNew: true });
            return;
          }
          MentionPopover.open({ type: tab, id, anchorEl: chip });
          return;
        }
        if (tab && id) {
          if (App.currentCharacter) {
            this.save(App.currentCharacter);
          }
          this._activeTab = tab;
          this._detailId  = id;
          this._editTags  = null;
          this._editAttachments = null;
          this._editPersonLinks = null;
          this._editQuestLinks = null;
          App.renderCurrentPage();
        }
      });
    });

    // "+" Buttons für neue Einträge
    document.getElementById('addSessionBtn')?.addEventListener('click', () => {
      if (!App.editMode) App.editMode = true;
      this._detailId = 'new';
      this._editTags = { persons: [], locations: [], quests: [], events: [] };
      App.renderCurrentPage();
    });
    document.getElementById('addPersonBtn')?.addEventListener('click', () => {
      if (!App.editMode) App.editMode = true;
      this._detailId = 'new';
      this._editPersonLinks = null;
      App.renderCurrentPage();
    });
    document.getElementById('addLocationBtn')?.addEventListener('click', () => {
      if (!App.editMode) App.editMode = true;
      this._detailId = 'new';
      App.renderCurrentPage();
    });
    document.getElementById('addQuestBtn')?.addEventListener('click', () => {
      if (!App.editMode) App.editMode = true;
      this._detailId = 'new';
      this._editQuestLinks = null;
      App.renderCurrentPage();
    });

    // Klick aufs Personen-Bild (Lese- UND Bearbeitungsmodus) zeigt es groß,
    // siehe _openImageLightbox(). Deckt nur ab, was HIER schon im DOM steht —
    // ein per Upload frisch eingesetztes .person-img-edit (siehe weiter
    // unten) bekommt seinen eigenen Listener direkt an Ort und Stelle.
    document.querySelectorAll('.person-img-view, .person-img-edit').forEach(img => {
      img.addEventListener('click', () => this._openImageLightbox(img.src));
    });

    // Person-Bild Upload über den gemeinsamen Baustein (Verkleinern nach
    // Dateigröße/Pixelzahl, Fortschritt, Fehler im Formular) — vorher fest
    // auf 320 px verkleinert. Die Datei landet erst mit "Speichern" im
    // Eintrag (window._personCurrent*), wie bisher.
    FileSync.attachImageUpload({
      input:   document.getElementById('personImgUpload'),
      preview: document.getElementById('personImgPreview'),
      // refId ermoeglicht das automatische Wiederherstellen ueber die
      // Admin-Seite (siehe backend/orphan-scan.js).
      meta:    { ownerType: 'character', ownerId: App.currentCharacter?.id, field: 'personImage', refId: this._detailId },
      lockEls: [document.getElementById('personImgRemove'), document.getElementById('saveDetailBtn')],
      // 1 MP: reicht für die Vollbild-Ansicht, und viele Avatare in der
      // Personenliste bleiben speicherschonend (je ~4 MB statt bis zu 24 MB).
      maxPixels: 1_000_000,
      onUploaded: (fileId) => {
        window._personCurrentImage       = null;
        window._personCurrentImageFileId = fileId;
      },
      renderDone: (fileId, preview) => {
        preview.innerHTML = `<img src="${this._esc(FileSync.getUrl(fileId))}" class="person-img-edit">`;
        const newImg = preview.querySelector('.person-img-edit');
        newImg.addEventListener('click', () => this._openImageLightbox(newImg.src));
        if (!document.getElementById('personImgRemove')) {
          const uploadBtn = document.querySelector('.person-img-upload-btn');
          const btn = document.createElement('button');
          btn.id = 'personImgRemove';
          btn.className = 'person-img-remove-btn';
          btn.textContent = 'Bild entfernen';
          uploadBtn?.insertAdjacentElement('afterend', btn);
          btn.addEventListener('click', () => _removePersonImg(preview, btn));
        }
      },
    });

    const _removePersonImg = (preview, btn) => {
      window._personCurrentImage       = null;
      window._personCurrentImageFileId = null;
      if (preview) preview.innerHTML = '<div class="person-img-placeholder">👤</div>';
      btn?.remove();
    };
    document.getElementById('personImgRemove')?.addEventListener('click', () => {
      const preview = document.getElementById('personImgPreview');
      const btn     = document.getElementById('personImgRemove');
      _removePersonImg(preview, btn);
    });

    // Session-Anhänge (PDF) - Upload direkt beim Auswählen, Übernahme in
    // character.notes erst beim nächsten save() (siehe _editAttachments,
    // analog zum Personen-Bild-Upload oben).
    document.getElementById('sessionAttachmentUpload')?.addEventListener('change', async e => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      if (file.type !== 'application/pdf') { alert('Bitte eine PDF-Datei wählen'); return; }
      if (file.size > 100 * 1024 * 1024) { alert('Datei zu groß! Maximum 100 MB'); return; }
      const char = App.currentCharacter;
      App.showStatus('Lade PDF hoch …', 'info');
      const result = await FileSync.upload(file, { ownerType: 'character', ownerId: char.id, field: 'sessionAttachment', refId: this._detailId });
      if (!result.ok) { App.showStatus('PDF-Upload fehlgeschlagen', 'error'); return; }
      if (!this._editAttachments) this._editAttachments = [];
      this._editAttachments.push({ id: result.data.id, filename: file.name, size: file.size });
      App.showStatus('PDF hochgeladen', 'success');
      App.renderCurrentPage();
    });

    document.querySelectorAll('.attachment-rm-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.id;
        this._editAttachments = (this._editAttachments || []).filter(a => a.id !== id);
        App.renderCurrentPage();
      });
    });

    // "@"-Erwähnungen (No-op falls das jeweilige Feld gerade nicht im DOM ist -
    // immer alle aufzurufen ist einfacher als pro Sub-Tab zu unterscheiden).
    const char = App.currentCharacter;
    MentionAutocomplete.attach('sessionContent',      'sessionMentionSuggestions',      char);
    MentionAutocomplete.attach('personDescription',   'personDescriptionSuggestions',   char);
    MentionAutocomplete.attach('locDescription',       'locDescriptionSuggestions',      char);
    MentionAutocomplete.attach('locNotes',             'locNotesSuggestions',            char);
    MentionAutocomplete.attach('questObjective',       'questObjectiveSuggestions',      char);
    MentionAutocomplete.attach('questDescription',     'questDescriptionSuggestions',    char);
    MentionAutocomplete.attachInsertBars(char);

    // Tag-Picker
    this._attachTagPicker();

    // Event-Tags
    this._attachEventTags();

    // Person-Suche & Filter
    this._attachPersonFilter();

    // Location-Suche & Filter
    this._attachLocationFilter();

    // Session-Suche & Filter
    this._attachSessionFilter();

    // Quest-Filter-Tabs
    this._attachQuestFilter();

    // In-Game-Datum im Journal
    App._calendar().attachInput('sessionIngameDate');

    // Session aktiv schalten
    document.getElementById('setActiveSessionBtn')?.addEventListener('click', (e) => {
      const id   = e.currentTarget.dataset.id;
      const data = this._d(App.currentCharacter);
      const wasActive = data.sessions.find(s => s.id === id)?.isActive;
      data.sessions.forEach(s => { s.isActive = false; });
      if (!wasActive) {
        const session = data.sessions.find(s => s.id === id);
        if (session) session.isActive = true;
      }
      App.currentCharacter.notes = data;
      this._saveAndSync(App.currentCharacter);
      App.renderCurrentPage();
    });
  },

  _goBack() {
    if (App.currentCharacter) {
      this.save(App.currentCharacter);
      this._saveAndSync(App.currentCharacter);
    }
    this._detailId = null;
    this._editTags = null;
    this._editAttachments = null;
    this._editPersonLinks = null;
    this._editQuestLinks = null;
    App.renderCurrentPage();
  },

  // Tipp auf den Chip-Körper öffnet das editierbare Popover (K2) — das ×
  // (chip-rm) entfernt weiterhin nur die Verknüpfung und stoppt die
  // Propagation, die beiden Trefferflächen kommen sich nicht in die Quere.
  _attachChipPopover(chip) {
    chip.addEventListener('click', () => {
      MentionPopover.open({ type: chip.dataset.type, id: chip.dataset.id, anchorEl: chip });
    });
  },

  _attachTagPicker() {
    // Nicht mehr auf this._editTags pruefen - Tag-Picker koennen jetzt auch
    // von this._editPersonLinks/_editQuestLinks getrieben sein. Ob ueberhaupt
    // einer im aktuell gerenderten Formular vorkommt, zeigt sich direkt am DOM.
    if (!document.querySelector('.tag-picker')) return;

    document.querySelectorAll('.tp-chip').forEach(chip => this._attachChipPopover(chip));

    // Öffnen/Schließen der Dropdowns
    document.querySelectorAll('.chip-add-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const type    = btn.dataset.type;
        const dropdown = document.getElementById(`tpd-${type}`);
        if (!dropdown) return;
        const isOpen = dropdown.style.display !== 'none';
        // Alle Dropdowns schließen
        document.querySelectorAll('.tag-picker-dropdown').forEach(d => d.style.display = 'none');
        if (!isOpen) dropdown.style.display = 'block';
      });
    });

    // Suche innerhalb des Dropdowns
    document.querySelectorAll('.tp-search').forEach(input => {
      input.addEventListener('input', () => {
        const type = input.dataset.type;
        const term = input.value.toLowerCase();
        document.querySelectorAll(`#tpo-${type} .tp-option`).forEach(opt => {
          opt.style.display = opt.textContent.toLowerCase().includes(term) ? '' : 'none';
        });
      });
    });

    // Checkbox-Auswahl → Chip hinzufügen
    document.querySelectorAll('.tp-options input[type=checkbox]').forEach(cb => {
      cb.addEventListener('change', () => {
        if (!cb.checked) return;
        const type = cb.dataset.type;
        const id   = cb.dataset.id;
        const ctx  = cb.dataset.context || '_editTags';
        if (!this[ctx]) this[ctx] = {};
        if (!this[ctx][type]) this[ctx][type] = [];
        if (!this[ctx][type].includes(id)) {
          this[ctx][type].push(id);
        }
        document.getElementById(`tpd-${type}`).style.display = 'none';
        // Chip in DOM einfügen ohne Full-Rerender
        const data     = this._d(App.currentCharacter);
        const nameKey  = type === 'quests' ? 'title' : 'name';
        const allItems = data[type];
        const item     = allItems.find(x => x.id === id);
        if (!item) return;
        const chipsEl  = document.getElementById(`chips-${type}`);
        const addBtn   = chipsEl?.querySelector('.chip-add-btn');
        const chip     = document.createElement('span');
        chip.className = 'tag-chip tp-chip';
        chip.dataset.type = type;
        chip.dataset.id   = id;
        chip.dataset.context = ctx;
        chip.innerHTML = `${this._esc(item[nameKey])}<button class="chip-rm" data-type="${type}" data-id="${id}" data-context="${ctx}">×</button>`;
        chip.querySelector('.chip-rm').addEventListener('click', (e) => {
          e.stopPropagation();
          this._removeTag(type, id, chip, ctx);
        });
        this._attachChipPopover(chip);
        if (addBtn) chipsEl.insertBefore(chip, addBtn);
        // Option aus Dropdown entfernen
        cb.closest('.tp-option').remove();
      });
    });

    // "Neue Person / Neuen Ort / Neue Quest" — Formular ein-/ausblenden
    document.querySelectorAll('.tp-create-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const form = document.getElementById(`tpcf-${btn.dataset.type}`);
        if (!form) return;
        const open = form.style.display !== 'none';
        form.style.display = open ? 'none' : 'block';
        if (!open) form.querySelector('.tp-create-input')?.focus();
      });
    });

    // Neuen Eintrag anlegen und als Chip hinzufügen
    const doCreate = (type, ctx) => {
      const input = document.querySelector(`.tp-create-input[data-type="${type}"]`);
      const name  = input?.value?.trim();
      if (!name) return;

      const char    = App.currentCharacter;
      const data    = this._d(char);
      const nameKey = type === 'quests' ? 'title' : 'name';
      const prefix  = { persons: 'p', locations: 'l', quests: 'q' }[type] || 'x';
      const newItem = { id: prefix + Date.now(), [nameKey]: name, createdAt: new Date().toISOString() };

      if (type === 'persons')   { newItem.status = 'alive';   newItem.relation = 'neutral'; }
      if (type === 'locations') { newItem.status = 'known'; }
      if (type === 'quests')    { newItem.status = 'active'; newItem.title = name; }
      Object.assign(newItem, App._extraFieldDefaults(type));

      data[type].push(newItem);
      char.notes = data;

      if (!this[ctx]) this[ctx] = {};
      if (!this[ctx][type]) this[ctx][type] = [];
      this[ctx][type].push(newItem.id);

      // Chip in DOM einfügen
      const chipsEl = document.getElementById(`chips-${type}`);
      const addBtn  = chipsEl?.querySelector('.chip-add-btn');
      const chip    = document.createElement('span');
      chip.className = 'tag-chip tp-chip';
      chip.dataset.type = type;
      chip.dataset.id   = newItem.id;
      chip.dataset.context = ctx;
      chip.innerHTML = `${this._esc(name)}<button class="chip-rm" data-type="${type}" data-id="${newItem.id}" data-context="${ctx}">×</button>`;
      chip.querySelector('.chip-rm').addEventListener('click', (e) => {
        e.stopPropagation();
        this._removeTag(type, newItem.id, chip, ctx);
      });
      this._attachChipPopover(chip);
      if (addBtn) chipsEl.insertBefore(chip, addBtn);

      // Dropdown schließen, Formular zurücksetzen
      document.getElementById(`tpd-${type}`).style.display = 'none';
      document.getElementById(`tpcf-${type}`).style.display = 'none';
      if (input) input.value = '';

      this._saveAndSync(char);

      // K2: frisch angelegter Eintrag → Popover direkt zum Befüllen öffnen
      // (Name vorbefüllt, Fokus im ersten leeren Feld). Abbrechen verwirft
      // nur die Feldeingaben, der Eintrag samt Tag bleibt bestehen.
      MentionPopover.open({ type, id: newItem.id, anchorEl: chip, isNew: true });
    };

    document.querySelectorAll('.tp-create-save').forEach(btn => {
      btn.addEventListener('click', () => doCreate(btn.dataset.type, btn.dataset.context || '_editTags'));
    });

    document.querySelectorAll('.tp-create-input').forEach(input => {
      input.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); doCreate(input.dataset.type, input.dataset.context || '_editTags'); }
      });
    });

    // Bestehende Chips: Remove-Button
    document.querySelectorAll('.chip-rm').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const type = btn.dataset.type;
        const id   = btn.dataset.id;
        const ctx  = btn.dataset.context || '_editTags';
        const chip = btn.closest('.tp-chip');
        this._removeTag(type, id, chip, ctx);
      });
    });
  },

  _removeTag(type, id, chipEl, ctx = '_editTags') {
    if (!this[ctx] || !this[ctx][type]) return;
    this[ctx][type] = this[ctx][type].filter(x => x !== id);
    chipEl?.remove();
    // Option zurück ins Dropdown setzen
    const data    = this._d(App.currentCharacter);
    const nameKey = type === 'quests' ? 'title' : 'name';
    const item    = data[type].find(x => x.id === id);
    if (!item) return;
    const optList = document.getElementById(`tpo-${type}`);
    if (!optList) return;
    const opt = document.createElement('label');
    opt.className = 'tp-option';
    opt.innerHTML = `<input type="checkbox" data-type="${type}" data-id="${id}" data-context="${ctx}">${this._esc(item[nameKey])}`;
    opt.querySelector('input').addEventListener('change', (e) => {
      if (!e.target.checked) return;
      e.target.closest('label').style.display = 'none';
      if (!this[ctx]) this[ctx] = {};
      if (!this[ctx][type]) this[ctx][type] = [];
      this[ctx][type].push(id);
      const chipsEl = document.getElementById(`chips-${type}`);
      const addBtn  = chipsEl?.querySelector('.chip-add-btn');
      const chip    = document.createElement('span');
      chip.className = 'tag-chip tp-chip';
      chip.dataset.type = type; chip.dataset.id = id; chip.dataset.context = ctx;
      chip.innerHTML = `${this._esc(item[nameKey])}<button class="chip-rm" data-type="${type}" data-id="${id}" data-context="${ctx}">×</button>`;
      chip.querySelector('.chip-rm').addEventListener('click', (ev) => {
        ev.stopPropagation();
        this._removeTag(type, id, chip, ctx);
      });
      if (addBtn) chipsEl.insertBefore(chip, addBtn);
    });
    optList.appendChild(opt);
  },

  _attachEventTags() {
    const input  = document.getElementById('eventTagInput');
    const addBtn = document.getElementById('addEventTagBtn');
    if (!input || !this._editTags) return;

    const addTag = () => {
      const val = input.value.trim();
      if (!val) return;
      if (!this._editTags.events) this._editTags.events = [];
      if (this._editTags.events.includes(val)) { input.value = ''; return; }
      this._editTags.events.push(val);
      const chipsEl = document.getElementById('eventTagsChips');
      if (chipsEl) {
        const chip = document.createElement('span');
        chip.className = 'tag-chip event-chip';
        chip.innerHTML = `${this._esc(val)}<button class="chip-rm-event" data-event="${this._esc(val)}">×</button>`;
        chip.querySelector('.chip-rm-event').addEventListener('click', () => {
          this._editTags.events = this._editTags.events.filter(e => e !== val);
          chip.remove();
        });
        chipsEl.appendChild(chip);
      }
      input.value = '';
    };

    addBtn?.addEventListener('click', addTag);
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addTag(); } });

    // Bestehende Event-Chips
    document.querySelectorAll('.chip-rm-event').forEach(btn => {
      btn.addEventListener('click', () => {
        const ev = btn.dataset.event;
        if (this._editTags?.events) {
          this._editTags.events = this._editTags.events.filter(e => e !== ev);
        }
        btn.closest('.event-chip')?.remove();
      });
    });
  },

  _attachPersonFilter() {
    const search      = document.getElementById('personSearch');
    const locationSel = document.getElementById('filterLocation');
    const relationSel = document.getElementById('filterPersonRelation');
    if (!search) return;

    const favBtn    = document.getElementById('filterPersonFav');
    const activeBtn = document.getElementById('filterPersonActive');

    const applyFilter = () => {
      const term     = (search?.value || '').toLowerCase();
      const location = locationSel?.value || '';
      const relation = relationSel?.value || '';
      const favOnly    = this._personFavOnly;
      const activeOnly = this._personActiveOnly && !!activeBtn; // ohne aktive Session wirkungslos
      let visible = 0;
      document.querySelectorAll('.person-list-item').forEach(item => {
        const nameMatch     = (item.dataset.name || '').includes(term);
        const relationMatch = !relation || item.dataset.relation   === relation;
        const locationMatch = !location || (item.dataset.locationids || '').split(' ').includes(location);
        const favMatch      = !favOnly    || item.dataset.fav === '1';
        const activeMatch   = !activeOnly || item.dataset.insession === '1';
        const show = nameMatch && relationMatch && locationMatch && favMatch && activeMatch;
        item.style.display = show ? '' : 'none';
        if (show) visible++;
      });
      const empty = document.getElementById('personFilterEmpty');
      if (empty) empty.hidden = visible > 0;
    };

    const bindToggle = (btn, key) => btn?.addEventListener('click', () => {
      this[key] = !this[key];
      btn.classList.toggle('active', this[key]);
      btn.setAttribute('aria-pressed', String(this[key]));
      applyFilter();
    });
    // Zoom: Spaltenzahl ändern, ohne neu zu rendern (Suche/Filter bleiben).
    const zoomIn  = document.getElementById('personZoomIn');
    const zoomOut = document.getElementById('personZoomOut');
    const setCols = (cols) => {
      cols = Math.max(this._PCARD_COLS_MIN, Math.min(this._personColsMax(), cols));
      localStorage.setItem(this._PCARD_COLS_KEY, String(cols));
      document.querySelectorAll('.person-card-grid').forEach(g => {
        g.className = g.className.replace(/\bcols-\d+\b/, '').trim() + ` cols-${cols}`;
      });
      if (zoomIn)  zoomIn.disabled  = cols <= this._PCARD_COLS_MIN;
      if (zoomOut) zoomOut.disabled = cols >= this._personColsMax();
    };
    zoomIn?.addEventListener('click',  () => setCols(this._personCols() - 1));
    zoomOut?.addEventListener('click', () => setCols(this._personCols() + 1));

    bindToggle(favBtn, '_personFavOnly');
    bindToggle(activeBtn, '_personActiveOnly');

    search?.addEventListener('input', applyFilter);
    locationSel?.addEventListener('change', applyFilter);
    relationSel?.addEventListener('change', applyFilter);

    document.querySelectorAll('.person-fav-btn').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const char   = window.currentCharacter;
        const person = (char?.notes?.persons || []).find(p => p.id === btn.dataset.personid);
        if (!person) return;
        person.isFavorite = !person.isFavorite;
        btn.classList.toggle('active', person.isFavorite);
        btn.textContent = person.isFavorite ? '⭐' : '☆';
        const card = btn.closest('.person-list-item');
        if (card) card.dataset.fav = person.isFavorite ? '1' : '';
        if (favBtn) favBtn.textContent = `⭐ Favoriten (${(char.notes.persons || []).filter(p => p.isFavorite).length})`;
        applyFilter();
        this._saveAndSync(char);
      });
    });

    applyFilter(); // Filter-Zustand überlebt das Neu-Rendern
  },

  _attachLocationFilter() {
    // Datum-Feld ein-/ausblenden je nach Status-Auswahl. Beim Umstellen auf
    // "Besucht" wird ein noch leeres Datum mit dem In-Game-Datum des aktiven
    // Journal-Eintrags vorbelegt (nie ein vorhandenes Datum überschreiben).
    const locStatusSel = document.getElementById('locStatus');
    if (locStatusSel) {
      locStatusSel.addEventListener('change', () => {
        const dateGroup = document.getElementById('visitedDateGroup');
        if (dateGroup) dateGroup.style.display = locStatusSel.value === 'visited' ? '' : 'none';

        // Beim Umstellen auf "Besucht" ein noch leeres Datum mit dem aktiven
        // Journal vorbelegen (nie ein vorhandenes überschreiben) — über den
        // Kalender-Vertrag, das Format kennt nur das System.
        if (locStatusSel.value !== 'visited') return;
        if (document.getElementById('locVisitedDate')?.value.trim()) return;
        const d = App.currentCharacter?.activeJournalDate() || '';
        if (d) App._calendar().setInput('locVisitedDate', d);
      });
    }

    App._calendar().attachInput('locVisitedDate');
    this._attachLocTravSearch();

    if (!document.getElementById('locationList')) return;

    // Filterwerte, die es nicht (mehr) gibt, verwerfen – z.B. Sektor gelöscht
    // oder Charakter ohne Kampagne, deren Spalte fehlt
    const f = this._locFilter;
    if (f.sector && !this._locFilterOptions('sector').some(o => o.v === f.sector)) f.sector = '';
    Object.keys(f).forEach(k => {
      if (f[k] && !document.querySelector(`.nt-filter-btn[data-filter="${k}"]`)) f[k] = '';
    });

    const applyFilter = () => {
      let shown = 0, total = 0;
      document.querySelectorAll('.location-list-item').forEach(item => {
        total++;
        const match = Object.entries(this._LOC_COLS)
          .every(([k, col]) => this._locFilterMatch(k, item.dataset[col.attr]));
        item.hidden = !match;
        if (match) shown++;
      });
      const empty = document.getElementById('locFilterEmpty');
      if (empty) empty.hidden = !(total && !shown);

      // Trichter-Zustand + Chips der aktiven Filter
      document.querySelectorAll('.nt-filter-btn').forEach(b =>
        b.classList.toggle('is-active', !!f[b.dataset.filter]));
      const bar = document.getElementById('locActiveFilters');
      if (bar) {
        const chips = Object.keys(this._LOC_COLS).filter(k => f[k]).map(k => {
          const name = this._LOC_COLS[k].name;
          return `<button type="button" class="loc-filter-chip" data-clear="${k}"
              aria-label="Filter ${this._esc(name)} entfernen">
              ${this._esc(name)}: <strong>${this._esc(this._locFilterText(k))}</strong> <span aria-hidden="true">✕</span></button>`;
        });
        bar.innerHTML = chips.length
          ? `<span class="loc-filter-label">Filter</span>${chips.join('')}${chips.length > 1 ? '<button type="button" class="loc-filter-clear" data-clear="*">Alle entfernen</button>' : ''}`
          : '';
        bar.hidden = !chips.length;
      }
    };

    document.querySelectorAll('.nt-filter-btn').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation(); // nicht sortieren
        this._openColFilter(btn, applyFilter);
      });
    });
    document.getElementById('locActiveFilters')?.addEventListener('click', e => {
      const c = e.target.closest('[data-clear]');
      if (!c) return;
      if (c.dataset.clear === '*') Object.keys(f).forEach(k => { f[k] = ''; });
      else f[c.dataset.clear] = '';
      applyFilter();
    });
    applyFilter();
  },

  _attachSessionFilter() {
    const search     = document.getElementById('sessionSearch');
    const personSel  = document.getElementById('filterSessionPerson');
    const locationSel = document.getElementById('filterSessionLocation');
    const eventSel   = document.getElementById('filterSessionEvent');
    if (!search) return;

    const applyFilter = () => {
      const term       = search.value.toLowerCase();
      const personId   = personSel?.value   || '';
      const locationId = locationSel?.value || '';
      const event      = (eventSel?.value || '').toLowerCase();
      const sessions   = App.currentCharacter?.notes?.sessions || [];
      document.querySelectorAll('#sessionList .notes-list-item').forEach(item => {
        const s = sessions.find(x => x.id === item.dataset.id);
        if (!s) return;
        const textMatch     = !term ||
          (s.title   || '').toLowerCase().includes(term) ||
          (s.content || '').toLowerCase().includes(term);
        const personMatch   = !personId   || (s.tags?.persons   || []).includes(personId);
        const locationMatch = !locationId || (s.tags?.locations || []).includes(locationId);
        const eventMatch    = !event      || (s.tags?.events || []).some(e => e.toLowerCase() === event);
        item.style.display = (textMatch && personMatch && locationMatch && eventMatch) ? '' : 'none';
      });
    };

    search.addEventListener('input', applyFilter);
    personSel?.addEventListener('change', applyFilter);
    eventSel?.addEventListener('change', applyFilter);
    locationSel?.addEventListener('change', applyFilter);
  },

  _attachQuestFilter() {
    const search    = document.getElementById('questSearch');
    const statusSel = document.getElementById('filterQuestStatus');

    const applyFilter = () => {
      const term   = (search?.value || '').toLowerCase();
      const status = statusSel?.value || '';
      document.querySelectorAll('.quest-list-item').forEach(item => {
        const nameMatch   = (item.dataset.name || '').includes(term);
        const statusMatch = !status || item.dataset.qstatus === status;
        item.style.display = (nameMatch && statusMatch) ? '' : 'none';
      });
    };

    search?.addEventListener('input', applyFilter);
    statusSel?.addEventListener('change', e => {
      this._questFilterVal = e.target.value;
      App.renderCurrentPage();
    });
  },

};

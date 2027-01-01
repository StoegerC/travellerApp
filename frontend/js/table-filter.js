/**
 * TableFilter – einheitliche Spaltenfilter (und optional Sortierung) für alle
 * Listentabellen der App.
 *
 * Arbeitet rein auf dem gerenderten DOM: TableFilter.attach(table, { id }) in
 * attachListeners() aufrufen, konfiguriert wird über Attribute:
 *
 *   <th data-f="text|list|tags">  Filterart der Spalte
 *       data-fkey                 Schlüssel (Standard: Spaltentitel)
 *       data-fname                Anzeigename (Standard: Spaltentitel)
 *       data-fph                  Platzhalter des Textfelds
 *       data-fsort="text|num">    Sortierung durch dieses Modul (Seiten mit
 *                                 eigener Sortierung lassen das weg)
 *   <td data-fv>                  Filter-/Sortierwert (Standard: Zelltext)
 *       data-fl                   Anzeigetext der Auswahl (Standard: Zelltext)
 *       data-ft                   nur "tags": JSON [{ g: Gruppe, v: Wert, l: Text }]
 *
 * Smartphone (≤ 640px): Die Zeilen werden per CSS zu Karten (Klassen tf-c-…,
 * Rolle je Spalte siehe _ROLES), Filter und Sortierung stecken gesammelt in
 * einem Fenster von unten (_openSheet).
 *
 * Zeilen mit colspan (Leertext, Summenzeile) werden nie gefiltert oder
 * umsortiert. NICHT auf Tabellen anwenden, deren Zeilenreihenfolge beim
 * Speichern ausgelesen wird (Bearbeitungsmodus von Ausrüstung und Schiff).
 */
const TableFilter = {
  _FILLED: '\u0001filled',
  _EMPTY:  '\u0001empty',
  _state:  {},   // id → { f: { key: string | string[] }, sort: { key, dir } | null }
  _closeMenu: null,
  _reopenSheet: null, // Tabellen-id: Sheet nach seitengesteuertem Neu-Rendern wieder öffnen

  // Rolle einer Spalte in der Karten-Ansicht (Standard: Detail mit Beschriftung)
  _ROLES: {
    Titel: 'title', Name: 'title', Bezeichnung: 'title',
    Aktiv: 'lead',
    Status: 'badge', camp: 'badge', 'Kartenverknüpfung': 'badge',
    Sektor: 'plain', Detail: 'plain', 'Auftraggeber / Belohnung': 'plain',
    Traits: 'plain', Beschreibung: 'plain',
  },

  _esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  },

  hintHtml() {
    return `<span class="tf-hint">Sortieren: Spaltenname antippen · Filtern: ${Icons.svg('funnel', 'tf-hint-icon')}</span>`;
  },

  close() { this._closeMenu?.(); },

  isOpen() { return !!this._closeMenu; },

  // ── Zellwerte ─────────────────────────────────────────────────────────────
  _text(td) {
    const check = td.querySelector('input[type="checkbox"]');
    if (check) return check.checked ? 'Ja' : 'Nein';
    const t = (td.querySelector('.ammo-disp, .ship-ammo-disp') || td).textContent.trim();
    return t === '–' ? '' : t;
  },
  _value(td) { return td.dataset.fv ?? this._text(td); },
  _tags(td) {
    try { return JSON.parse(td.dataset.ft || '[]'); } catch { return []; }
  },

  // ── Einbau ────────────────────────────────────────────────────────────────
  attach(table, { id, defaults = {} }) {
    if (!table) return;
    const tbody = table.tBodies[0];
    const isFixed = tr => !!tr.querySelector('td[colspan]');
    const rows  = [...tbody.rows].filter(tr => !isFixed(tr));
    if (!rows.length) return;
    const fixed = [...tbody.rows].filter(isFixed);

    const st = this._state[id] = this._state[id] || { f: { ...defaults }, sort: null };
    const cols = [...table.tHead.rows[0].cells].filter(th => th.dataset.f).map(th => {
      const label = th.textContent.replace(/[↑↓↕]/g, '').trim();
      return { th, idx: th.cellIndex, type: th.dataset.f, key: th.dataset.fkey || label,
               name: th.dataset.fname || label, ph: th.dataset.fph || 'enthält …', sort: th.dataset.fsort };
    });

    table.classList.add('tf-table');
    // Viele Spalten: Trichter unter den Titel, damit die Tabelle nicht breiter wird
    table.classList.toggle('tf-dense', cols.length > 8);
    // Karten-Ansicht: Rolle, Beschriftung und Leer-Kennung an die Zellen
    const colAt = new Map(cols.map(c => [c.idx, c]));
    rows.forEach(tr => [...tr.cells].forEach((td, i) => {
      const col  = colAt.get(i);
      const role = col ? (this._ROLES[col.key] || 'meta') : 'action';
      td.classList.add('tf-c-' + role);
      if (role === 'meta') td.dataset.label = col.name;
      td.classList.toggle('tf-c-blank', !this._text(td) && !td.querySelector('button, input'));
    }));

    const bar = document.createElement('div');
    bar.className = 'tf-chips';
    table.parentElement.before(bar);
    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'tf-sheet-btn';
    openBtn.setAttribute('aria-haspopup', 'dialog');
    const toolbar = document.querySelector('.page-content.active .tf-toolbar');
    if (toolbar && toolbar.closest('.page-content') === table.closest('.page-content')) toolbar.prepend(openBtn);
    else bar.before(openBtn);
    const empty = document.createElement('tr');
    empty.hidden = true;
    empty.innerHTML = `<td colspan="${table.tHead.rows[0].cells.length}" class="nt-empty">Keine Einträge für diesen Filter.</td>`;
    tbody.append(empty);

    // Auswahl-Optionen aus den vorhandenen Zellen (Groß/Klein zusammengefasst)
    const options = (col) => {
      const map = new Map();
      rows.forEach(tr => {
        const td = tr.cells[col.idx];
        if (col.type === 'tags') this._tags(td).forEach(t => map.set(t.v, t));
        else {
          const v = this._value(td).toLowerCase();
          if (!map.has(v)) map.set(v, { v: v || this._EMPTY, l: td.dataset.fl || this._text(td) || '(leer)' });
        }
      });
      const coll = new Intl.Collator('de', { numeric: true });
      return [...map.values()].sort((a, b) =>
        (a.v === this._EMPTY) - (b.v === this._EMPTY) || coll.compare(a.l, b.l));
    };

    // Wirksamer Filter: Auswahlwerte, die in dieser Tabelle nicht vorkommen
    // (Eintrag gelöscht, anderer Charakter), werden ignoriert statt alles
    // auszublenden.
    const active = (col) => {
      const f = st.f[col.key];
      if (!f || !f.length) return '';
      if (col.type === 'text') return f;
      const known = new Set(options(col).map(o => o.v));
      if (col.type === 'tags') {
        const vals = f.filter(v => known.has(v));
        return vals.length ? vals : '';
      }
      return known.has(f) ? f : '';
    };

    const matches = (col, f, td) => {
      if (!f) return true;
      if (col.type === 'tags') {
        const has = new Set(this._tags(td).map(t => t.v));
        return f.every(v => has.has(v));
      }
      const v = this._value(td);
      if (f === this._EMPTY)  return !v;
      if (f === this._FILLED) return !!v;
      if (col.type === 'list') return v.toLowerCase() === f;
      return `${v}\n${this._text(td)}`.toLowerCase().includes(f.toLowerCase());
    };

    const describe = (col, f) => {
      if (col.type === 'text') {
        if (f === this._FILLED) return 'nur ausgefüllt';
        if (f === this._EMPTY)  return 'nur leer';
        return `„${f}“`;
      }
      const opts = options(col);
      return [].concat(f).map(v => opts.find(o => o.v === v)?.l || v).join(' + ');
    };

    const ctx = { id, st, cols, rows, options, active, describe, shown: rows.length };
    const apply = () => {
      const filters = cols.map(c => [c, active(c)]);
      let shown = 0;
      rows.forEach(tr => {
        tr.hidden = !filters.every(([c, f]) => matches(c, f, tr.cells[c.idx]));
        if (!tr.hidden) shown++;
      });
      empty.hidden = shown > 0;
      const on = filters.filter(([, f]) => f);
      openBtn.innerHTML = `${Icons.svg('funnel', 'tf-hint-icon')} Filtern & Sortieren${on.length ? ` <span class="tf-sheet-count">${on.length}</span>` : ''}`;
      openBtn.classList.toggle('is-active', on.length > 0);
      ctx.shown = shown;
      filters.forEach(([c, f]) => c.btn.classList.toggle('is-active', !!f));
      bar.hidden = !on.length;
      bar.innerHTML = on.length ? `<span class="tf-label">Filter</span>` +
        on.map(([c, f]) => `<button type="button" class="tf-chip" data-clear="${this._esc(c.key)}"
            aria-label="Filter ${this._esc(c.name)} entfernen">${this._esc(c.name)}:
            <strong>${this._esc(describe(c, f))}</strong> <span aria-hidden="true">✕</span></button>`).join('') +
        (on.length > 1 ? '<button type="button" class="tf-clear">Alle entfernen</button>' : '') : '';
    };

    const sortRows = () => {
      const col = st.sort && cols.find(c => c.key === st.sort.key && c.sort);
      cols.filter(c => c.sort).forEach(c => {
        const on = c === col;
        c.th.classList.toggle('tf-sort-active', on);
        c.arrow.textContent = on ? (st.sort.dir === 'asc' ? '↑' : '↓') : '↕';
        c.th.setAttribute('aria-sort', on ? (st.sort.dir === 'asc' ? 'ascending' : 'descending') : 'none');
      });
      let order = rows;
      if (col) {
        const mul  = st.sort.dir === 'asc' ? 1 : -1;
        const coll = new Intl.Collator('de', { numeric: true });
        const num  = col.sort === 'num';
        const val  = tr => {
          const v = this._value(tr.cells[col.idx]);
          if (!num) return v;
          const n = parseFloat(v);
          return isNaN(n) ? '' : n;
        };
        order = [...rows].sort((a, b) => {
          const va = val(a), vb = val(b);
          if (va === '' || vb === '') return (va === '') - (vb === ''); // leer immer unten
          return (num ? va - vb : coll.compare(va, vb)) * mul;
        });
      }
      tbody.append(...order, empty, ...fixed);
    };

    cols.forEach(col => {
      if (col.sort) {
        col.arrow = document.createElement('span');
        col.arrow.className = 'tf-arrow';
        col.th.append(' ', col.arrow);
        col.th.classList.add('tf-sortable');
        // auf → ab → ursprüngliche Reihenfolge
        col.th.addEventListener('click', () => {
          const cur = st.sort?.key === col.key ? st.sort.dir : null;
          st.sort = cur === 'desc' ? null : { key: col.key, dir: cur === 'asc' ? 'desc' : 'asc' };
          sortRows();
        });
      }
      col.btn = document.createElement('button');
      col.btn.type = 'button';
      col.btn.className = 'nt-filter-btn';
      col.btn.dataset.filter = col.key;
      col.btn.title = `${col.name} filtern`;
      col.btn.setAttribute('aria-label', col.btn.title);
      col.btn.setAttribute('aria-haspopup', 'true');
      col.btn.innerHTML = Icons.svg('funnel', 'nt-filter-icon');
      col.btn.addEventListener('click', e => {
        e.stopPropagation(); // nicht sortieren
        this._openMenu(col, st, options(col), rows, apply);
      });
      col.th.classList.add('nt-filter-head');
      col.th.append(col.btn);
    });

    bar.addEventListener('click', e => {
      const chip = e.target.closest('.tf-chip');
      if (chip) st.f[chip.dataset.clear] = '';
      else if (e.target.closest('.tf-clear')) st.f = {};
      else return;
      apply();
    });

    ctx.apply = apply;
    openBtn.addEventListener('click', () => this._openSheet(ctx));

    if (cols.some(c => c.sort)) sortRows();
    apply();
    if (this._reopenSheet === id) {
      this._reopenSheet = null;
      this._openSheet(ctx);
    }
  },

  // ── Filterinhalt (gemeinsam für Auswahlmenü und Smartphone-Sheet) ─────────
  // wire(root, onChange, onDone) verdrahtet das eingesetzte html und liefert
  // das Textfeld (falls vorhanden). onDone: Auswahl ist abgeschlossen.
  _filterBody(col, st, opts, rows) {
    const get   = () => st.f[col.key] || '';
    const isOn  = v => col.type === 'tags' ? get().includes(v) : get() === v;
    const optBtn = o => `<button type="button" class="nt-filter-opt" data-v="${this._esc(o.v)}">
      <span class="nt-filter-check"></span><span class="nt-filter-opt-label">${this._esc(o.l)}</span></button>`;

    let body = '';
    if (col.type === 'text') {
      const cur = get();
      const isText = cur && cur !== this._FILLED && cur !== this._EMPTY;
      body = `<input type="search" class="nt-filter-input" placeholder="${this._esc(col.ph)}"
        aria-label="${this._esc(col.name)} enthält" value="${isText ? this._esc(cur) : ''}"
        autocomplete="off" autocapitalize="off" spellcheck="false">`;
      const blank = rows.filter(tr => !this._value(tr.cells[col.idx])).length;
      if (blank && blank < rows.length) {
        body += optBtn({ v: this._FILLED, l: 'Nur ausgefüllt' }) + optBtn({ v: this._EMPTY, l: 'Nur leer' });
      }
    } else if (col.type === 'tags') {
      body = [...new Set(opts.map(o => o.g))].map(g =>
        `<div class="nt-filter-menu-title">${this._esc(g)}</div>` +
        opts.filter(o => o.g === g).map(optBtn).join('')).join('') ||
        '<p class="nt-filter-none">Nichts verknüpft.</p>';
    } else {
      body = opts.map(optBtn).join('');
    }

    const all  = optBtn({ v: '', l: '' });
    const html = col.type === 'text' ? body + all : all + body;

    const wire = (root, onChange, onDone) => {
      const refresh = () => root.querySelectorAll('.nt-filter-opt').forEach(b => {
        const v  = b.dataset.v;
        const on = v ? isOn(v) : !get().length;
        b.classList.toggle('is-selected', on);
        b.setAttribute('aria-pressed', on);
        b.querySelector('.nt-filter-check').textContent = on ? '✓' : '';
        if (!v) b.querySelector('.nt-filter-opt-label').textContent = on ? 'Alle anzeigen' : 'Filter entfernen';
      });
      const input = root.querySelector('.nt-filter-input');
      const set = v => { st.f[col.key] = v; refresh(); onChange(); };
      root.addEventListener('click', e => {
        const b = e.target.closest('.nt-filter-opt');
        if (!b) return;
        const v = b.dataset.v;
        if (col.type === 'tags' && v) { // Mehrfachauswahl: bleibt offen
          const cur = [].concat(get() || []);
          set(cur.includes(v) ? cur.filter(x => x !== v) : [...cur, v]);
          return;
        }
        if (input) input.value = '';
        set(v);
        onDone();
      });
      input?.addEventListener('input', () => set(input.value.trim()));
      input?.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); onDone(); }
      });
      refresh();
      return input;
    };
    return { html, wire };
  },

  // ── Smartphone: alle Filter + Sortierung in einem Fenster von unten ───────
  _openSheet(ctx) {
    this.close();
    const { st, cols } = ctx;
    const overlay = document.createElement('div');
    overlay.className = 'tf-sheet-overlay';
    overlay.innerHTML = `<div class="tf-sheet" role="dialog" aria-modal="true" aria-label="Filtern und Sortieren">
      <div class="tf-sheet-head"><strong>Filtern & Sortieren</strong>
        <button type="button" class="tf-sheet-close" aria-label="Schließen">✕</button></div>
      <div class="tf-sheet-body">
        <div class="nt-filter-menu-title">Sortieren nach</div>
        <div class="tf-sheet-sorts"></div>
        <div class="nt-filter-menu-title">Filtern</div>
        <div class="tf-sheet-filters"></div>
      </div>
      <div class="tf-sheet-foot">
        <button type="button" class="tf-sheet-reset">Filter zurücksetzen</button>
        <button type="button" class="tf-sheet-done"></button>
      </div></div>`;
    const $ = sel => overlay.querySelector(sel);

    // Sortierung: löst denselben Klick aus wie der Spaltenkopf am Tablet
    const sortable = cols.filter(c => c.sort || c.th.classList.contains('nt-sortable'));
    const drawSorts = () => {
      $('.tf-sheet-sorts').innerHTML = sortable.map((c, i) => {
        const on = c.th.matches('.nt-sort-active, .tf-sort-active');
        const arrow = on ? (c.th.textContent.includes('↑') ? ' ↑' : ' ↓') : '';
        return `<button type="button" class="tf-sheet-sort${on ? ' is-active' : ''}" data-i="${i}" aria-pressed="${on}">${this._esc(c.name)}${arrow}</button>`;
      }).join('');
    };
    $('.tf-sheet-sorts').addEventListener('click', e => {
      const b = e.target.closest('.tf-sheet-sort');
      if (!b) return;
      const col = sortable[b.dataset.i];
      if (col.sort) { col.th.click(); drawSorts(); return; }
      // Die Seite rendert sich beim Sortieren neu → attach() öffnet wieder
      this.close();
      this._reopenSheet = ctx.id;
      col.th.click();
    });

    const sections = [];
    const update = () => {
      ctx.apply();
      sections.forEach(({ col, val }) => {
        const f = ctx.active(col);
        val.textContent = f ? ctx.describe(col, f) : 'Alle';
        val.classList.toggle('is-active', !!f);
      });
      $('.tf-sheet-done').textContent = ctx.shown === 1 ? '1 Eintrag anzeigen' : `${ctx.shown} Einträge anzeigen`;
    };
    const drawFilters = () => {
      sections.length = 0;
      $('.tf-sheet-filters').replaceChildren(...cols.map(col => {
        const { html, wire } = this._filterBody(col, st, ctx.options(col), ctx.rows);
        const det = document.createElement('details');
        det.className = 'tf-sheet-filter';
        det.dataset.filter = col.key;
        det.innerHTML = `<summary><span>${this._esc(col.name)}</span><span class="tf-sheet-val"></span></summary><div>${html}</div>`;
        const input = wire(det.lastElementChild, update, () => { det.open = false; });
        det.addEventListener('toggle', () => {
          if (!det.open) return;
          sections.forEach(s => { if (s.det !== det) s.det.open = false; });
          input?.focus();
        });
        sections.push({ col, det, val: det.querySelector('.tf-sheet-val') });
        return det;
      }));
      update();
    };

    overlay.addEventListener('click', e => {
      if (e.target === overlay || e.target.closest('.tf-sheet-close, .tf-sheet-done')) this.close();
      else if (e.target.closest('.tf-sheet-reset')) { st.f = {}; drawFilters(); }
    });
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); this.close(); } };
    document.addEventListener('keydown', onKey, true);
    this._closeMenu = () => {
      overlay.remove();
      document.removeEventListener('keydown', onKey, true);
      this._closeMenu = null;
    };
    document.body.append(overlay);
    drawSorts();
    drawFilters();
    $('.tf-sheet-close').focus({ preventScroll: true });
  },

  // ── Auswahlmenü ───────────────────────────────────────────────────────────
  _openMenu(col, st, opts, rows, onChange) {
    const wasOpen = document.querySelector('.nt-filter-menu')?.dataset.filter === col.key;
    this.close();
    if (wasOpen) return; // zweiter Tipp auf denselben Trichter schließt nur

    const { html, wire } = this._filterBody(col, st, opts, rows);
    const menu = document.createElement('div');
    menu.className = 'nt-filter-menu';
    menu.dataset.filter = col.key;
    menu.setAttribute('role', 'dialog');
    menu.setAttribute('aria-label', `${col.name} filtern`);
    menu.innerHTML = (col.type === 'tags' && opts.length ? '' : `<div class="nt-filter-menu-title">${this._esc(col.name)}</div>`) + html;
    document.body.append(menu);

    // Im Bildschirm halten; erneut, wenn Chips oder Scrollen die Tabelle verschieben
    const place = () => {
      const r = col.btn.getBoundingClientRect();
      let top = r.bottom + 4;
      if (top + menu.offsetHeight > innerHeight - 8) top = Math.max(8, r.top - menu.offsetHeight - 4);
      menu.style.left = Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8)) + 'px';
      menu.style.top  = top + 'px';
    };
    const input = wire(menu, () => { onChange(); place(); }, () => this.close());
    place();

    const outside  = e => { if (!e.target.closest?.('.nt-filter-menu, .nt-filter-btn')) this.close(); };
    const onKey    = e => { if (e.key === 'Escape') { e.stopPropagation(); this.close(); col.btn.focus(); } };
    const onScroll = e => { if (e.target !== menu) place(); };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', onScroll, true);
    this._closeMenu = () => {
      menu.remove();
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('scroll', onScroll, true);
      this._closeMenu = null;
    };
    (input || menu.querySelector('.is-selected, .nt-filter-opt'))?.focus({ preventScroll: true });
  },
};

const EquipmentPage = {
  _activeTab: 'melee',
  _query: '',
  skillNames: typeof TravellerSkills !== 'undefined' ? TravellerSkills.getSkills() : [],

  _esc(s) {
    return String(s || '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  },

  // Normalize + migrate old 'weapon' type → 'ranged'. Tombstones (_deleted)
  // ausgeblendet — die einzige Roh-Quelle ist character.equipment selbst,
  // siehe save() für den Diff, der Löschungen in Tombstones umwandelt.
  _d(character) {
    const eq = (character.equipment || []).filter(e => !e._deleted);
    return {
      melee:  eq.filter(e => e.type === 'melee'),
      ranged: eq.filter(e => e.type === 'ranged' || e.type === 'weapon'),
      armor:  eq.filter(e => e.type === 'armor'),
      misc:   eq.filter(e => e.type === 'misc'),
    };
  },

  // Formular statt Bearbeitungstabelle (Manifest-Schlüssel equipmentForm)
  _formMode()  { return !!App._system().equipmentForm; },
  _tableEdit() { return App.editMode && !this._formMode(); },

  _byId(id) { return (window.currentCharacter?.equipment || []).find(e => String(e.id) === String(id) && !e._deleted); },

  // Altbestand ohne id: anhand der Position vergeben, damit mehrere Geräte
  // denselben Gegenstand gleich benennen.
  _ensureIds(character) {
    const ids = new Set((character.equipment || []).map(e => e.id));
    (character.equipment || []).forEach((e, i) => {
      if (e.id) return;
      let id = `eq-${e.type}-${i}`;
      while (ids.has(id)) id += 'x';
      ids.add(id);
      e.id = id;
    });
  },

  // Jede Aktion im Lesemodus ist ein eigener Undo-Schritt
  _change(fn) {
    const char = window.currentCharacter;
    if (!char) return;
    App._takeSnapshot();
    fn(char);
    Storage.saveCharacter(char);
  },

  // Anlegen/Ablegen: je Art eine Waffe, Rüstungen nur mit „Stapelbar“ zusammen
  _setEquipped(character, item, on) {
    const now = new Date().toISOString();
    const set = (e, v) => {
      if (!!e.equipped === v) return;
      e.equipped  = v;
      e.updatedAt = now;
      if (v && e.location) e.location = 'body'; // wer es benutzt, hat es dabei
    };
    if (on) {
      const tab = ['melee', 'ranged', 'armor'].find(t => this._tabOwns(t, item.type));
      this._d(character)[tab]?.forEach(e => {
        if (e !== item && (tab !== 'armor' || (!item.layerable && !e.layerable))) set(e, false);
      });
    }
    set(item, on);
  },

  _tabOwns(tab, type) {
    if (tab === 'melee')  return type === 'melee';
    if (tab === 'ranged') return type === 'ranged' || type === 'weapon';
    if (tab === 'armor')  return type === 'armor';
    return type === 'misc';
  },

  // Alles, was der Tab beim Zurückschreiben nicht selbst liefert: Gegenstände
  // anderer Tabs und sämtliche Tombstones (_d() blendet sie aus). Fehlen sie,
  // kommt Gelöschtes beim nächsten Abgleich von anderen Geräten zurück.
  _others(character, tab) {
    return (character.equipment || []).filter(e => e._deleted || !this._tabOwns(tab, e.type));
  },

  // ─── RENDER ─────────────────────────────────────────────────────────────
  render(character) {
    this._ensureIds(character);
    const data = this._d(character);
    const tabs = [
      { id: 'melee',    label: 'Nahkampf',  n: data.melee.length  },
      { id: 'ranged',   label: 'Fernkampf', n: data.ranged.length },
      { id: 'armor',    label: 'Rüstung',   n: data.armor.length  },
      { id: 'misc',     label: 'Sonstiges', n: data.misc.length   },
      { id: 'finances', label: 'Finanzen',  n: 0                  },
    ];

    let html = '<h2>Ausrüstung & Finanzen</h2>';
    if (this._formMode()) {
      html += `<input type="search" id="equipSearch" class="equip-search" placeholder="Ganze Ausrüstung durchsuchen" aria-label="Ganze Ausrüstung durchsuchen" value="${this._esc(this._query)}">
        <div id="equipLoad">${this._loadHtml(character)}</div>
        <div id="equipResults" hidden></div>`;
    }
    html += '<div id="equipTabs"><div class="equip-subtabs">';
    tabs.forEach(t => {
      html += `<button class="equip-subtab${this._activeTab === t.id ? ' active' : ''}" data-tab="${t.id}">
        ${t.label}${t.n ? ` <span class="subtab-count">${t.n}</span>` : ''}
      </button>`;
    });
    html += '</div>';

    if      (this._activeTab === 'melee')    html += this._meleeTab(data.melee, character);
    else if (this._activeTab === 'ranged')   html += this._rangedTab(data.ranged, character);
    else if (this._activeTab === 'armor')    html += this._armorTab(data.armor);
    else if (this._activeTab === 'finances') html += FinancesPage.render(character);
    else                                     html += this._miscTab(data.misc);

    return html + '</div>';
  },

  // Für den PDF-Export (siehe pdf-export.js): alle vier Kategorien
  // nacheinander statt nur des gerade aktiven Sub-Tabs (_activeTab) — ein
  // Export soll die komplette Ausrüstung zeigen, nicht nur das, was
  // zufällig zuletzt angeklickt war. Finanzen bewusst ausgeklammert
  // (User-Wunsch 31.07.2026: nur Agent, Werte, Ausrüstung).
  renderPrint(character) {
    const data = this._d(character);
    this._printing = true; // Lagerort als Text statt Auswahlfeld
    try {
      return `
      ${this._formMode() ? this._loadHtml(character) : ''}
      <h3>Nahkampf</h3>${this._meleeTab(data.melee, character)}
      <h3>Fernkampf</h3>${this._rangedTab(data.ranged, character)}
      <h3>Rüstung</h3>${this._armorTab(data.armor)}
      <h3>Sonstiges</h3>${this._miscTab(data.misc)}
    `;
    } finally { this._printing = false; }
  },

  // ─── TRAGLAST + LAGERORT (Manifest-Schlüssel encumbrance) ────────────────
  _load() { return this._formMode() ? App._system().encumbrance?.() : null; },
  _extraCols() { return this._load() ? 1 : 0; },
  _locationHead() { return this._load() ? '<th data-f="list" data-fsort="text">Ort</th>' : ''; },

  _locationOptions(item) {
    const enc = this._load(), now = enc.locationOf(item);
    return Object.entries(enc.LOCATIONS).map(([k, l]) => `<option value="${k}"${k === now ? ' selected' : ''}>${l}</option>`).join('');
  },

  _locationCell(item) {
    const enc = this._load();
    if (!enc) return '';
    const label = enc.LOCATIONS[enc.locationOf(item)];
    return `<td data-fv="${label}">${this._printing ? label
      : `<select class="eq-loc" data-id="${this._esc(item.id)}" aria-label="Ort von ${this._esc(item.name || 'Gegenstand')}">${this._locationOptions(item)}</select>`}</td>`;
  },

  // Was nicht am Körper ist, kann nicht aktiv sein
  _setLocation(item, location) {
    item.location = location;
    if (location !== 'body' && item.equipped) item.equipped = false;
    item.updatedAt = new Date().toISOString();
  },

  _kg(n) { return `${n.toLocaleString('de-AT', { maximumFractionDigits: 2 })} kg`; },

  _loadHtml(character) {
    const enc = this._load();
    if (!enc) return '';
    const { sums, parts, limit, level, unweighed } = enc.state(character);
    const text = {
      ok:   `Ohne Malus bis ${this._kg(limit)}`,
      over: `DM −2 auf alle körperlichen Aktionen, höchstens ${this._kg(limit * 2)}`,
      max:  `Zu schwer: mehr als ${this._kg(limit * 2)} kannst du nicht tragen`,
    }[level];
    const away = ['ship', 'storage'].filter(k => sums[k]).map(k => `${enc.LOCATIONS[k]} ${this._kg(sums[k])}`);
    return `<div class="eq-load eq-load-${level}">
      <div class="eq-load-head"><span>Traglast <b>${this._kg(sums.body)}</b></span><span>${text}</span></div>
      <div class="eq-load-bar"><span style="width:${limit ? Math.min(100, sums.body / limit * 50) : sums.body ? 100 : 0}%"></span></div>
      <div class="eq-load-info"><span>${parts.map(p => `${p[0]} ${p[1]}`).join(' + ')}</span>${away.map(a => `<span>${a}</span>`).join('')}${
        unweighed ? `<span>${unweighed} ${unweighed === 1 ? 'Gegenstand' : 'Gegenstände'} am Körper ohne Gewicht</span>` : ''}</div></div>`;
  },

  _refreshLoad() {
    const box = document.getElementById('equipLoad');
    if (box && window.currentCharacter) box.innerHTML = this._loadHtml(window.currentCharacter);
  },

  _wrap(tableHtml, addId) {
    return `<div class="equip-section">
      ${(this._tableEdit() || this._formMode()) && addId ? `<div class="equip-add-row"><button id="${addId}" class="btn-success">+ Hinzufügen</button></div>` : ''}
      <div class="equip-scroll">${tableHtml}</div>
    </div>`;
  },

  _skillSel(cls, current) {
    return `<select class="${cls}">
      <option value="">–</option>
      ${this.skillNames.map(s => `<option value="${this._esc(s)}"${current === s ? ' selected' : ''}>${this._esc(s)}</option>`).join('')}
    </select>`;
  },

  // Optionen kommen vom aktiven System (App._characteristicLabels(), User-
  // Fund 31.07.2026 — vorher hart MGT2s Attributliste, unabhängig vom
  // System). Systeme ohne feste Attributliste (z.B. Universal-Template)
  // zeigen dadurch automatisch nur die "–"-Option.
  _attrSel(cls, current) {
    return `<select class="${cls}">
      <option value="">–</option>
      ${Object.entries(App._characteristicLabels()).map(([k, l]) =>
        `<option value="${k}"${current === k ? ' selected' : ''}>${l}</option>`).join('')}
    </select>`;
  },

  // Berechnet Skill-Level + Attribut-DM für die Anzeige im Lesemodus
  _weaponMod(item, character) {
    let total = 0, hasValue = false;
    if (item.attribute && character.attributes?.[item.attribute]) {
      const dm = parseInt(character.attributes[item.attribute].dm);
      if (!isNaN(dm)) { total += dm; hasValue = true; }
    }
    if (item.skill) {
      const sk = (character.skills || []).find(s => s.name === item.skill && !s._deleted);
      const skillDm = App._system().skillDm;
      total += skillDm ? skillDm(character, item.skill) : sk ? parseInt(sk.level) || 0 : 0;
      hasValue = true;
    }
    if (!hasValue) return '–';
    total += App._system().weaponDm?.(character, item) || 0;
    return total >= 0 ? `+${total}` : `${total}`;
  },

  // Zeile der Bearbeitungstabelle, auch für neue (it = {})
  _editRow(type, it) {
    if (type === 'melee') return `<tr data-id="${this._esc(it.id)}">
        <td class="eq-chk"><input type="checkbox" class="eq-equipped" ${it.equipped ? 'checked' : ''}></td>
        <td><input class="m-name"   placeholder="Name" value="${this._esc(it.name)}"></td>
        <td class="weapon-mod-edit">
          ${this._attrSel('m-attr', it.attribute)}
          ${this._skillSel('m-skill', it.skill)}
        </td>
        <td><input class="m-dmg"    value="${this._esc(it.damage)}"     placeholder="2D6"></td>
        <td><input class="m-dtype"  value="${this._esc(it.damageType)}" placeholder="B/P/S"></td>
        <td><input class="m-tl"     value="${this._esc(it.tl)}"     type="number" min="0" max="20"></td>
        <td><input class="m-weight" value="${this._esc(it.weight)}" type="number" step="0.1"></td>
        <td><input class="m-traits" value="${this._esc(it.traits || '')}" placeholder="Auto 3, Bulky …"></td>
        <td><button class="btn-info eq-traits">Details</button></td>
        <td><button class="btn-danger eq-rm">✕</button></td>
      </tr>`;
    if (type === 'ranged') return `<tr data-id="${this._esc(it.id)}">
        <td class="eq-chk"><input type="checkbox" class="eq-equipped" ${it.equipped ? 'checked' : ''}></td>
        <td><input class="r-name"   placeholder="Name" value="${this._esc(it.name)}"></td>
        <td class="weapon-mod-edit">
          ${this._attrSel('r-attr', it.attribute)}
          ${this._skillSel('r-skill', it.skill)}
        </td>
        <td><input class="r-dmg"    value="${this._esc(it.damage)}"     placeholder="3D6"></td>
        <td><input class="r-dtype"  value="${this._esc(it.damageType)}" placeholder="P"></td>
        <td><input class="r-range"  value="${this._esc(it.range)}"      placeholder="50/200"></td>
        <td><input class="r-mag"    value="${this._esc(it.magazine)}"   type="number" min="0"></td>
        <td class="ammo-cell">
          <div class="ammo-ctrl">
            <button class="ammo-btn ammo-m">−</button>
            <input  class="r-ammo ammo-inp" value="${parseInt(it.ammo) || 0}" type="number" min="0">
            <button class="ammo-btn ammo-p">+</button>
          </div>
        </td>
        <td><input class="r-reservemags" value="${parseInt(it.reserveMags) || 0}" type="number" min="0" title="Reservemagazine"></td>
        <td><input class="r-acost"  value="${this._esc(it.ammoCost)}"   placeholder="${App._currency()}"></td>
        <td><input class="r-tl"     value="${this._esc(it.tl)}"         type="number" min="0" max="20"></td>
        <td><input class="r-weight" value="${this._esc(it.weight)}"     type="number" step="0.1"></td>
        <td><input class="r-traits" value="${this._esc(it.traits || '')}" placeholder="Auto 3, Bulky …"></td>
        <td><button class="btn-info eq-traits">Details</button></td>
        <td><button class="btn-danger eq-rm">✕</button></td>
      </tr>`;
    if (type === 'armor') return `<tr data-id="${this._esc(it.id)}">
        <td class="eq-chk"><input type="checkbox" class="eq-equipped" ${it.equipped ? 'checked' : ''}></td>
        <td><input class="a-name"   placeholder="Name" value="${this._esc(it.name)}"></td>
        <td><input class="a-prot"   value="${this._esc(it.protection)}" type="number" min="0"></td>
        <td><input class="a-tl"     value="${this._esc(it.tl)}"         type="number" min="0" max="20"></td>
        <td><input class="a-rad"    value="${this._esc(it.rad)}"        type="number" min="0"></td>
        <td><input class="a-weight" value="${this._esc(it.weight)}"     type="number" step="0.1"></td>
        <td>${this._skillSel('a-skill', it.requiredSkill)}</td>
        <td class="eq-chk"><input type="checkbox" class="a-sealed"    ${it.sealed    ? 'checked' : ''}></td>
        <td class="eq-chk"><input type="checkbox" class="a-layerable" ${it.layerable ? 'checked' : ''}></td>
        <td><button class="btn-info eq-traits">Details</button></td>
        <td><button class="btn-danger eq-rm">✕</button></td>
      </tr>`;
    return `<tr data-id="${this._esc(it.id)}">
        <td><input class="mi-name" placeholder="Name" value="${this._esc(it.name)}"></td>
        <td><input class="mi-qty"  value="${this._qty(it)}" type="number" min="0"></td>
        <td><input class="mi-tl"   value="${this._esc(it.tl)}"            type="number" min="0" max="20"></td>
        <td><input class="mi-wt"   value="${this._esc(it.weight)}"        type="number" step="0.1"></td>
        <td><input class="mi-desc" value="${this._esc(it.description)}"></td>
        <td><button class="btn-info eq-traits">Details</button></td>
        <td><button class="btn-danger eq-rm">✕</button></td>
      </tr>`;
  },

  _nameCell(it) {
    const name = this._esc(it.name || '–');
    return this._formMode() ? `<button class="eq-open" data-id="${this._esc(it.id)}">${name}</button>` : name;
  },

  // 0 ist eine gültige Menge (aufgebraucht), nur fehlend zählt als 1
  _qty(it) { const n = parseInt(it.quantity); return Number.isNaN(n) ? 1 : n; },

  // ─── TAB: NAHKAMPF ──────────────────────────────────────────────────────
  _meleeTab(items, character) {
    let rows = '';
    items.forEach(it => {
      if (this._tableEdit()) {
        rows += this._editRow('melee', it);
      } else {
        rows += `<tr${it.equipped ? ' class="item-equipped"' : ''}>
          <td class="eq-chk" data-fv="${it.equipped ? '0' : '1'}" data-fl="${it.equipped ? 'Aktiv' : 'Nicht aktiv'}"><button class="equip-toggle${it.equipped ? ' on' : ''}" data-id="${this._esc(it.id)}">${it.equipped ? '●' : '○'}</button></td>
          <td class="eq-nm">${this._nameCell(it)}</td>
          ${this._locationCell(it)}
          <td class="weapon-mod-val">${this._weaponMod(it, character)}</td>
          <td>${this._esc(it.damage || '–')}</td>
          <td>${this._esc(it.damageType || '–')}</td>
          <td>${this._esc(it.tl || '–')}</td>
          <td>${it.weight ? it.weight + ' kg' : '–'}</td>
          <td class="eq-traits-cell">${this._esc(it.traits || '–')}</td>
          <td><button class="btn-info eq-traits" data-id="${this._esc(it.id)}">Details</button></td>
        </tr>`;
      }
    });
    if (!items.length) {
      rows = `<tr><td colspan="${this._tableEdit() ? 10 : 9 + this._extraCols()}" class="eq-empty">Keine Nahkampfwaffen eingetragen.</td></tr>`;
    }
    return this._wrap(`<table class="equip-table">
      <thead><tr>
        <th class="eq-chk" data-f="list" data-fsort="text">Aktiv</th><th data-f="text" data-fsort="text">Name</th>${this._locationHead()}<th data-f="list" data-fkey="mod" data-fsort="num">${this._tableEdit() ? 'Attribut / Skill' : 'Mod'}</th>
        <th data-f="list" data-fsort="text">Schaden</th><th data-f="list" data-fsort="text">Art</th><th data-f="list" data-fsort="num">TL</th><th data-f="text" data-fsort="num">Kg</th><th data-f="text" data-fsort="text">Traits</th><th>Merkmale</th>
        ${this._tableEdit() ? '<th></th>' : ''}
      </tr></thead>
      <tbody id="meleeBody">${rows}</tbody>
    </table>`, 'addMeleeBtn');
  },

  // ─── TAB: FERNKAMPF ─────────────────────────────────────────────────────
  _rangedTab(items, character) {
    let rows = '';
    items.forEach(it => {
      if (this._tableEdit()) {
        rows += this._editRow('ranged', it);
      } else {
        rows += `<tr${it.equipped ? ' class="item-equipped"' : ''}>
          <td class="eq-chk" data-fv="${it.equipped ? '0' : '1'}" data-fl="${it.equipped ? 'Aktiv' : 'Nicht aktiv'}"><button class="equip-toggle${it.equipped ? ' on' : ''}" data-id="${this._esc(it.id)}">${it.equipped ? '●' : '○'}</button></td>
          <td class="eq-nm">${this._nameCell(it)}</td>
          ${this._locationCell(it)}
          <td class="weapon-mod-val">${this._weaponMod(it, character)}</td>
          <td>${this._esc(it.damage || '–')}</td>
          <td>${this._esc(it.damageType || '–')}</td>
          <td>${this._esc(it.range || '–')}</td>
          <td>${this._esc(it.magazine || '–')}</td>
          <td class="ammo-cell">
            <div class="ammo-ctrl">
              <button class="ammo-btn ammo-m" data-id="${this._esc(it.id)}">−</button>
              <span class="ammo-disp">${parseInt(it.ammo) || 0}</span>
              <button class="ammo-btn ammo-p" data-id="${this._esc(it.id)}">+</button>
            </div>
          </td>
          <td>${parseInt(it.reserveMags) || 0}</td>
          <td>${this._esc(it.ammoCost || '–')}</td>
          <td>${this._esc(it.tl || '–')}</td>
          <td>${it.weight ? it.weight + ' kg' : '–'}</td>
          <td class="eq-traits-cell">${this._esc(it.traits || '–')}</td>
          <td><button class="btn-info eq-traits" data-id="${this._esc(it.id)}">Details</button></td>
        </tr>`;
      }
    });
    if (!items.length) {
      rows = `<tr><td colspan="${this._tableEdit() ? 15 : 14 + this._extraCols()}" class="eq-empty">Keine Fernkampfwaffen eingetragen.</td></tr>`;
    }
    return this._wrap(`<table class="equip-table">
      <thead><tr>
        <th class="eq-chk" data-f="list" data-fsort="text">Aktiv</th><th data-f="text" data-fsort="text">Name</th>${this._locationHead()}<th data-f="list" data-fkey="mod" data-fsort="num">${this._tableEdit() ? 'Attribut / Skill' : 'Mod'}</th>
        <th data-f="list" data-fsort="text">Schaden</th><th data-f="list" data-fsort="text">Art</th>
        <th data-f="list" data-fsort="text">Reichweite</th><th data-f="list" data-fsort="num">Mag</th><th data-f="list" data-fsort="num">Munition</th><th title="Reservemagazine" data-f="list" data-fsort="num">Reserve</th>
        <th data-f="text" data-fsort="num">Preis/Mag</th><th data-f="list" data-fsort="num">TL</th><th data-f="text" data-fsort="num">Kg</th><th data-f="text" data-fsort="text">Traits</th><th>Merkmale</th>
        ${this._tableEdit() ? '<th></th>' : ''}
      </tr></thead>
      <tbody id="rangedBody">${rows}</tbody>
    </table>`, 'addRangedBtn');
  },

  // ─── TAB: RÜSTUNG ───────────────────────────────────────────────────────
  _armorTab(items) {
    const active     = items.filter(a => a.equipped);
    const totalProt  = active.reduce((s, a) => s + (parseInt(a.protection) || 0), 0);

    let rows = '';
    items.forEach(it => {
      if (this._tableEdit()) {
        rows += this._editRow('armor', it);
      } else {
        rows += `<tr${it.equipped ? ' class="armor-active item-equipped"' : ''}>
          <td class="eq-chk" data-fv="${it.equipped ? '0' : '1'}" data-fl="${it.equipped ? 'Aktiv' : 'Nicht aktiv'}"><button class="equip-toggle${it.equipped ? ' on' : ''}" data-id="${this._esc(it.id)}">${it.equipped ? '●' : '○'}</button></td>
          <td class="eq-nm">${this._nameCell(it)}</td>
          ${this._locationCell(it)}
          <td>${this._esc(it.protection || '–')}</td>
          <td>${this._esc(it.tl || '–')}</td>
          <td>${it.rad || '–'}</td>
          <td>${it.weight ? it.weight + ' kg' : '–'}</td>
          <td>${this._esc(it.requiredSkill || '–')}</td>
          <td data-fv="${it.sealed ? 'ja' : 'nein'}" data-fl="${it.sealed ? 'Ja' : 'Nein'}">${it.sealed ? '✓' : '–'}</td>
          <td data-fv="${it.layerable ? 'ja' : 'nein'}" data-fl="${it.layerable ? 'Ja' : 'Nein'}">${it.layerable ? '✓' : '–'}</td>
          <td><button class="btn-info eq-traits" data-id="${this._esc(it.id)}">Details</button></td>
        </tr>`;
      }
    });

    if (!items.length) {
      rows = `<tr><td colspan="${this._tableEdit() ? 11 : 10 + this._extraCols()}" class="eq-empty">Keine Rüstung eingetragen.</td></tr>`;
    }

    const totalRow = active.length ? `
      <tr class="armor-total">
        <td colspan="${this._tableEdit() ? 11 : 10 + this._extraCols()}">
          <strong>Schutzwert gesamt: ${totalProt}</strong>
          <span class="armor-total-names">${active.map(a => this._esc(a.name)).join(' + ')}</span>
        </td>
      </tr>` : '';

    return this._wrap(`<table class="equip-table">
      <thead><tr>
        <th class="eq-chk" data-f="list" data-fsort="text">Aktiv</th><th data-f="text" data-fsort="text">Name</th>${this._locationHead()}<th data-f="list" data-fsort="num">Schutz</th><th data-f="list" data-fsort="num">TL</th><th data-f="list" data-fsort="num">Rad</th><th data-f="text" data-fsort="num">Kg</th>
        <th data-f="list" data-fsort="text">Skill</th><th data-f="list" data-fsort="text">Sealed</th><th data-f="list" data-fsort="text">Stapelbar</th><th>Merkmale</th>
        ${this._tableEdit() ? '<th></th>' : ''}
      </tr></thead>
      <tbody id="armorBody">${rows}${totalRow}</tbody>
    </table>`, 'addArmorBtn');
  },

  // ─── TAB: SONSTIGES ─────────────────────────────────────────────────────
  _miscTab(items) {
    let rows = '';
    items.forEach(it => {
      if (this._tableEdit()) {
        rows += this._editRow('misc', it);
      } else {
        rows += `<tr>
          <td class="eq-nm">${this._nameCell(it)}</td>
          ${this._locationCell(it)}
          <td class="ammo-cell" data-fv="${this._qty(it)}">${this._formMode() ? `<div class="ammo-ctrl">
            <button class="qty-btn ammo-btn" data-id="${this._esc(it.id)}" data-delta="-1" aria-label="Menge verringern">−</button>
            <span class="ammo-disp">${this._qty(it)}</span>
            <button class="qty-btn ammo-btn" data-id="${this._esc(it.id)}" data-delta="1" aria-label="Menge erhöhen">+</button></div>` : this._qty(it)}</td>
          <td>${this._esc(it.tl || '–')}</td>
          <td>${it.weight ? it.weight + ' kg' : '–'}</td>
          <td>${this._esc(it.description || '–')}</td>
          <td><button class="btn-info eq-traits" data-id="${this._esc(it.id)}">Details</button></td>
        </tr>`;
      }
    });
    if (!items.length) {
      rows = `<tr><td colspan="${this._tableEdit() ? 7 : 6 + this._extraCols()}" class="eq-empty">Keine sonstigen Gegenstände eingetragen.</td></tr>`;
    }
    return this._wrap(`<table class="equip-table">
      <thead><tr>
        <th data-f="text" data-fsort="text">Name</th>${this._locationHead()}<th data-f="list" data-fsort="num">Menge</th><th data-f="list" data-fsort="num">TL</th><th data-f="text" data-fsort="num">Kg</th><th data-f="text" data-fsort="text">Beschreibung</th><th>Merkmale</th>
        ${this._tableEdit() ? '<th></th>' : ''}
      </tr></thead>
      <tbody id="miscBody">${rows}</tbody>
    </table>`, 'addMiscBtn');
  },

  // ─── SAVE ────────────────────────────────────────────────────────────────
  save(character) {
    const tab  = this._activeTab;
    const data = this._d(character);
    let updated;

    if      (tab === 'finances') return;
    else if (tab === 'melee')  updated = this._readMelee(data.melee);
    else if (tab === 'ranged') updated = this._readRanged(data.ranged);
    else if (tab === 'armor')  updated = this._readArmor(data.armor);
    else                       updated = this._readMisc(data.misc);

    if (updated === null) return;

    // Zeilen, die aus der Tabelle entfernt wurden (✕-Button), als Tombstone
    // erhalten statt komplett zu löschen, damit die Löschung über den
    // Sync-Merge zu anderen Geräten propagiert.
    const survivingIds = new Set(updated.map(u => u.id));
    const now = new Date().toISOString();
    const tombstoned = data[tab]
      .filter(item => !survivingIds.has(item.id))
      .map(item => ({ ...item, _deleted: true, deletedAt: now, updatedAt: now }));

    const others = this._others(character, tab).filter(e => !survivingIds.has(e.id));
    character.equipment = [...others, ...updated, ...tombstoned];
  },

  // Bumpt updatedAt nur, wenn sich der Inhalt gegenueber dem vorherigen Stand
  // wirklich geaendert hat. save() liest bei JEDEM _doSave() (auch reinen
  // Tab-Wechseln im Edit-Modus) die komplette Tabelle neu ein - ohne diesen
  // Vergleich wuerde jede Zeile bei jedem Aufruf einen frischen Zeitstempel
  // bekommen und den Dirty-Check dauerhaft "changed" melden.
  _stampUpdatedAt(item, existing) {
    if (!existing) return { ...item, updatedAt: new Date().toISOString() };
    const { updatedAt: _u1, _deleted: _d1, deletedAt: _da1, ...itemRest } = item;
    const { updatedAt: _u2, _deleted: _d2, deletedAt: _da2, ...existingRest } = existing;
    const changed = JSON.stringify(itemRest) !== JSON.stringify(existingRest);
    return { ...item, updatedAt: changed ? new Date().toISOString() : existing.updatedAt };
  },

  // Zuordnung Zeile → Gegenstand über die id an der Zeile, nicht über die
  // Position: nach dem Löschen einer Zeile würden sonst alle folgenden
  // Gegenstände id, Bild und Notiz des jeweils vorherigen erben.
  _readRows(type, existing, nameSel, read) {
    const body = document.getElementById(type + 'Body');
    if (!body || !this._tableEdit()) return null;
    // Mit Tombstones: ein kurz geleerter Name (Autosave dazwischen) darf beim
    // erneuten Eintippen nicht Bild und Notiz verlieren.
    const byId = new Map([...(window.currentCharacter?.equipment || []), ...existing].map(e => [String(e.id), e]));
    return Array.from(body.querySelectorAll('tr')).flatMap(tr => {
      const name = tr.querySelector(nameSel)?.value?.trim();
      if (!name) return [];
      // Neue Zeilen behalten ihre id auch über weitere Autosaves hinweg
      if (!tr.dataset.id) tr.dataset.id = this._newId(type);
      const old  = byId.get(tr.dataset.id);
      const val  = sel => tr.querySelector(sel)?.value || '';
      const on   = sel => tr.querySelector(sel)?.checked || false;
      const item = {
        type,
        id:        old?.id || tr.dataset.id,
        createdAt: old?.createdAt || new Date().toISOString(),
        _deleted:  false,
        deletedAt: null,
        ...(type === 'misc' ? {} : { equipped: on('.eq-equipped') }),
        name,
        ...read(val, on),
        details: old?.details ?? (typeof old?.traits === 'object' ? old.traits : {}),
      };
      return [this._stampUpdatedAt(item, old?._deleted ? null : old)];
    });
  },

  _newId(type) { return `${type}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`; },

  _readMelee(existing) {
    return this._readRows('melee', existing, '.m-name', val => ({
      attribute:  val('.m-attr'),
      skill:      val('.m-skill'),
      damage:     val('.m-dmg'),
      damageType: val('.m-dtype'),
      tl:         val('.m-tl'),
      weight:     val('.m-weight'),
      traits:     val('.m-traits').trim(),
    }));
  },

  _readRanged(existing) {
    return this._readRows('ranged', existing, '.r-name', val => ({
      attribute:   val('.r-attr'),
      skill:       val('.r-skill'),
      damage:      val('.r-dmg'),
      damageType:  val('.r-dtype'),
      range:       val('.r-range'),
      magazine:    val('.r-mag'),
      ammo:        parseInt(val('.r-ammo')) || 0,
      reserveMags: parseInt(val('.r-reservemags')) || 0,
      ammoCost:    val('.r-acost'),
      tl:          val('.r-tl'),
      weight:      val('.r-weight'),
      traits:      val('.r-traits').trim(),
    }));
  },

  _readArmor(existing) {
    return this._readRows('armor', existing, '.a-name', (val, on) => ({
      protection:    val('.a-prot'),
      tl:            val('.a-tl'),
      rad:           val('.a-rad'),
      weight:        val('.a-weight'),
      requiredSkill: val('.a-skill'),
      sealed:        on('.a-sealed'),
      layerable:     on('.a-layerable'),
    }));
  },

  _readMisc(existing) {
    return this._readRows('misc', existing, '.mi-name', val => ({
      quantity:    this._qty({ quantity: val('.mi-qty') }),
      tl:          val('.mi-tl'),
      weight:      val('.mi-wt'),
      description: val('.mi-desc'),
    }));
  },

  // ─── LISTENERS ──────────────────────────────────────────────────────────
  attachListeners() {
    // Sub-tab switching
    document.querySelectorAll('.equip-subtab').forEach(btn => {
      btn.addEventListener('click', () => {
        if (window.currentCharacter) {
          this.save(window.currentCharacter);
          Storage.saveCharacter(window.currentCharacter);
        }
        this._activeTab = btn.dataset.tab;
        App.renderCurrentPage();
      });
    });

    // Spaltenfilter/-sortierung nur im Lesemodus: im Edit-Modus ordnet save()
    // die Zeilen über ihre Position den gespeicherten Einträgen zu.
    if (!this._tableEdit()) {
      TableFilter.attach(document.querySelector('.equip-scroll .equip-table'), { id: 'equip-' + this._activeTab });
    }

    // Add-row buttons
    document.getElementById('addMeleeBtn')?.addEventListener('click',  () => this._addRow('melee'));
    document.getElementById('addRangedBtn')?.addEventListener('click', () => this._addRow('ranged'));
    document.getElementById('addArmorBtn')?.addEventListener('click',  () => this._addRow('armor'));
    document.getElementById('addMiscBtn')?.addEventListener('click',   () => this._addRow('misc'));

    // Delegated: remove + traits
    document.querySelector('.equip-scroll')?.addEventListener('click', e => {
      const rm = e.target.closest('.eq-rm');
      if (rm) { rm.closest('tr').remove(); return; }
      const tr = e.target.closest('.eq-traits');
      if (tr) this._openTraits(tr);
      const open = e.target.closest('.eq-open');
      if (open) this._showForm(this._byId(open.dataset.id));
      const qty = e.target.closest('.qty-btn');
      if (qty) {
        const item = this._byId(qty.dataset.id);
        if (!item) return;
        this._change(() => {
          item.quantity  = Math.max(0, this._qty(item) + parseInt(qty.dataset.delta));
          item.updatedAt = new Date().toISOString();
        });
        qty.parentElement.querySelector('.ammo-disp').textContent = item.quantity;
        this._refreshLoad();
      }
    });

    // Ammo buttons
    document.querySelectorAll('.ammo-btn:not(.qty-btn)').forEach(btn => this._bindAmmoBtn(btn));

    // Ausgerüstet-Toggle (view mode)
    document.querySelectorAll('.equip-toggle').forEach(btn => {
      btn.addEventListener('click', () => {
        const item = this._byId(btn.dataset.id);
        if (!item) return;
        this._change(c => this._setEquipped(c, item, !item.equipped));
        App.renderCurrentPage();
      });
    });

    document.querySelectorAll('.eq-loc').forEach(sel => {
      sel.addEventListener('change', () => {
        const item = this._byId(sel.dataset.id);
        if (!item) return;
        this._change(() => this._setLocation(item, sel.value));
        App.renderCurrentPage();
        document.querySelector(`.eq-loc[data-id="${CSS.escape(String(item.id))}"]`)?.focus({ preventScroll: true });
      });
    });

    // Ausgerüstet-Checkbox (edit mode) – exklusiv
    document.querySelectorAll('.eq-equipped').forEach(cb => this._bindEquippedCb(cb));

    // Schmale Geräte: aktiven Reiter in der scrollbaren Leiste ins Bild holen
    const active = document.querySelector('.equip-subtab.active');
    if (active) active.parentElement.scrollLeft = active.offsetLeft - 40;

    const search = document.getElementById('equipSearch');
    search?.addEventListener('input', () => { this._query = search.value; this._renderResults(); });
    document.getElementById('equipResults')?.addEventListener('click', e => {
      const hit = e.target.closest('[data-id]');
      if (hit) this._showTraits(hit.dataset.id);
    });
    if (this._query) this._renderResults();

    if (this._activeTab === 'finances') FinancesPage.attachListeners();
  },

  _bindAmmoBtn(btn) {
    btn.addEventListener('click', () => {
      const delta = btn.classList.contains('ammo-p') ? 1 : -1;
      const tr    = btn.closest('tr');

      // Edit mode: input field
      const inp = tr?.querySelector('.ammo-inp');
      if (inp) { inp.value = Math.max(0, (parseInt(inp.value) || 0) + delta); return; }

      // View mode: span + persist
      const disp = tr?.querySelector('.ammo-disp');
      if (disp) {
        const item = this._byId(btn.dataset.id);
        if (!item) return;
        this._change(() => {
          item.ammo      = Math.max(0, (parseInt(item.ammo) || 0) + delta);
          item.updatedAt = new Date().toISOString();
        });
        disp.textContent = item.ammo;
      }
    });
  },

  _bindEquippedCb(cb) {
    cb.addEventListener('change', () => {
      if (!cb.checked) return;
      const tbody = cb.closest('tbody');
      if (tbody?.id === 'armorBody') {
        const myTr = cb.closest('tr');
        const isLayerable = myTr.querySelector('.a-layerable')?.checked;
        if (isLayerable) return; // layerbar: darf zusätzlich aktiv sein
        tbody.querySelectorAll('tr').forEach(tr => {
          if (tr === myTr) return;
          if (!tr.querySelector('.a-layerable')?.checked) {
            const other = tr.querySelector('.eq-equipped');
            if (other) other.checked = false;
          }
        });
      } else {
        // Waffen: exklusiv
        tbody?.querySelectorAll('.eq-equipped').forEach(other => {
          if (other !== cb) other.checked = false;
        });
      }
    });
  },

  _addRow(type) {
    if (this._formMode()) { this._showForm(null, type); return; }
    const ids = { melee: 'meleeBody', ranged: 'rangedBody', armor: 'armorBody', misc: 'miscBody' };
    const body = document.getElementById(ids[type]);
    if (!body) return;
    body.querySelector('.eq-empty')?.closest('tr')?.remove();

    body.insertAdjacentHTML('beforeend', this._editRow(type, {}));
    const newTr = body.lastElementChild;
    newTr.querySelectorAll('.ammo-btn').forEach(b => this._bindAmmoBtn(b));
    newTr.querySelectorAll('.eq-equipped').forEach(cb => this._bindEquippedCb(cb));
  },

  // ─── TRAITS MODAL ───────────────────────────────────────────────────────
  // Eine gerade angelegte Zeile ist noch kein Gegenstand: erst speichern
  _openTraits(btn) {
    const tr = btn.closest('tr');
    if (this._tableEdit() && !this._byId(tr?.dataset.id)) {
      const name = tr.querySelector('input:not([type="checkbox"])');
      if (!name.value.trim()) { name.focus(); App.showStatus('Zuerst einen Namen eingeben', 'error'); return; }
      App._doSave();
    }
    this._showTraits(btn.dataset.id || tr?.dataset.id);
  },

  _showTraits(id) {
    const item = this._byId(id);
    if (!item) return;
    const traits = item.details || {};

    const modal = document.createElement('div');
    modal.className = 'traits-modal-overlay';
    modal.innerHTML = `
      <div class="traits-modal">
        <h3>${this._esc(item.name || 'Gegenstand')} – Details</h3>
        ${this._formMode() ? this._valueList(item) : ''}
        ${this._tableEdit() ? `<label class="traits-label">Bild</label>
          <input type="file" id="traitsImg" accept="image/*">` : ''}
        <div id="traitsImgPreview" class="traits-img-preview">
          ${(traits.imageFileId || traits.image) ? `<img src="${this._esc(traits.imageFileId ? FileSync.getUrl(traits.imageFileId) : traits.image)}">` : ''}
        </div>
        ${this._tableEdit()
          ? `<label class="traits-label">Beschreibung / Merkmale</label>
             <textarea id="traitsDesc" class="traits-textarea">${this._esc(traits.description || '')}</textarea>
             <span class="md-hint">**fett** · *kursiv* · # Überschrift · | Tabelle |</span>
             <div class="form-group form-group-ts" style="margin-top:12px">
               <label>Erstellt am</label>
               <span class="ts-display">${item.createdAt ? new Date(item.createdAt).toLocaleString('de-AT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '–'}</span>
             </div>`
          : `<div class="traits-desc-view md-content">${Md.render(traits.description || '') || '<p class="md-p" style="color:#999">Keine Beschreibung.</p>'}</div>`}
        <div class="traits-actions">
          <button id="traitsCancelBtn" class="btn-secondary">Schließen</button>
          ${this._tableEdit() ? '<button id="traitsSaveBtn" class="btn-primary">Speichern</button>' : ''}
          ${this._canBuyMore(item) ? `<button class="btn-secondary" data-trade="buy">${this._typeOf(item) === 'ranged' ? 'Magazine kaufen' : 'Nachkaufen'}</button>` : ''}
          ${this._trades() && (this._typeOf(item) !== 'misc' || this._qty(item) > 0) ? '<button class="btn-secondary" data-trade="sell">Verkaufen</button>' : ''}
          ${this._formMode() ? '<button id="traitsEditBtn" class="btn-primary">Bearbeiten</button>' : ''}
        </div>
      </div>`;
    document.body.appendChild(modal);

    document.getElementById('traitsCancelBtn').addEventListener('click', () => modal.remove());
    document.getElementById('traitsEditBtn')?.addEventListener('click', () => { modal.remove(); this._showForm(item); });
    modal.querySelectorAll('[data-trade]').forEach(b => b.addEventListener('click', () => { modal.remove(); this._showTrade(id, b.dataset.trade); }));
    modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });

    if (this._tableEdit()) {
      const charId = window.currentCharacter.id;
      const persist = () => {
        // Charakter seit dem Öffnen gewechselt (Upload läuft weiter, auch
        // wenn der Dialog zu ist) → nicht in einen fremden Charakter schreiben.
        if (window.currentCharacter?.id !== charId) return;
        // Frisch nachschlagen: ein Autosave kann das Objekt ersetzt haben
        const target = this._byId(item.id);
        if (!target) return;
        target.details = traits;
        target.updatedAt = new Date().toISOString();
        Storage.saveCharacter(window.currentCharacter);
      };

      FileSync.attachImageUpload({
        input:   document.getElementById('traitsImg'),
        preview: document.getElementById('traitsImgPreview'),
        meta:    { ownerType: 'character', ownerId: charId, field: 'equipmentImage', refId: item.id },
        lockEls: [document.getElementById('traitsSaveBtn')],
        onUploaded: (fileId) => {
          // Kein FileSync.remove() fuer das alte Bild - siehe Plan
          // "Server-Daten-Backup": still ersetzen, Aufraeumen nur noch ueber
          // die Admin-Seite (Verlauf-Rueckwaerts-Kompatibilitaet).
          traits.image = null;
          traits.imageFileId = fileId;
          // Sofort sichern: ein "Schließen" nach dem Upload verwarf das Bild
          // bisher, weil nur "Speichern" persistierte. Nur diesen einen
          // Gegenstand anfassen (nicht die ganze Liste zurückschreiben wie
          // persist()) — waehrend des Uploads kann sich die Liste geaendert
          // haben, und der Upload endet ggf. erst nach dem Schließen.
          const char = window.currentCharacter;
          if (char?.id !== charId) return;
          const target = (char.equipment || []).find(e => e === item)
                      || (item.id != null && (char.equipment || []).find(e => e.id === item.id));
          if (!target) return;
          target.details = { ...(target.details || {}), image: null, imageFileId: fileId };
          target.updatedAt = new Date().toISOString();
          Storage.saveCharacter(char);
        },
      });

      document.getElementById('traitsSaveBtn').addEventListener('click', () => {
        traits.description = document.getElementById('traitsDesc').value;
        persist();
        modal.remove();
      });
    }
  },

  // ─── FORMULAR + SUCHE (Manifest-Schlüssel equipmentForm) ─────────────────
  _CATEGORY: { melee: 'Nahkampf', ranged: 'Fernkampf', armor: 'Rüstung', misc: 'Sonstiges' },

  _typeOf(item) { return item.type === 'weapon' ? 'ranged' : item.type; },

  // Felder je Art: [Schlüssel, Beschriftung, Eingabeart, Platzhalter]
  _fields(type) {
    const common = [['tl', 'TL', 'number'], ['weight', type === 'misc' && this._load() ? 'Gewicht je Stück (kg)' : 'Gewicht (kg)', 'decimal'],
      ...(this._load() ? [['location', 'Ort', 'location']] : []),
      ...(this._trades() ? [['price', `${type === 'misc' ? 'Preis je Stück' : 'Preis'} (${App._currency()})`, 'decimal']] : [])];
    const weapon = [
      ['attribute', 'Attribut', 'attribute'], ['skill', 'Skill', 'skill'],
      ['damage', 'Schaden', 'text', '3D6'], ['damageType', 'Art', 'text', 'P'],
    ];
    return {
      melee:  [...weapon, ...common, ['traits', 'Traits', 'wide', 'AP 2, Bulky']],
      ranged: [...weapon, ['range', 'Reichweite', 'text', '50/200'], ['magazine', 'Magazin', 'number'],
        ['ammo', 'Munition', 'number'], ['reserveMags', 'Reservemagazine', 'number'],
        ['ammoCost', `Preis je Magazin (${App._currency()})`, 'text'], ...common, ['traits', 'Traits', 'wide', 'Auto 3, AP 5']],
      armor:  [['protection', 'Schutz', 'number'], ['rad', 'Rad', 'number'], ...common, ['requiredSkill', 'Skill', 'skill'],
        ['sealed', 'Sealed', 'check'], ['layerable', 'Stapelbar', 'check']],
      misc:   [['quantity', 'Menge', 'number'], ...common, ['description', 'Kurzbeschreibung', 'wide']],
    }[type];
  },

  _fieldText(item, [key, , kind]) {
    const v = key === 'quantity' ? this._qty(item) : item[key];
    if (kind === 'check') return v ? 'Ja' : '';
    if (kind === 'location') return this._load().LOCATIONS[this._load().locationOf(item)];
    if (kind === 'attribute') return App._characteristicLabels()[v] || '';
    return v === undefined || v === null ? '' : String(v);
  },

  _valueList(item) {
    const rows = this._fields(this._typeOf(item)).map(f => [f[1], this._fieldText(item, f)]).filter(r => r[1]);
    return rows.length ? `<dl class="eq-values">${rows.map(r => `<div><dt>${this._esc(r[0])}</dt><dd>${this._esc(r[1])}</dd></div>`).join('')}</dl>` : '';
  },

  _fieldHtml(item, [key, label, kind, placeholder = '']) {
    const v = key === 'quantity' ? String(this._qty(item)) : String(item[key] ?? '');
    if (kind === 'check') return `<label class="eq-check"><input type="checkbox" name="${key}"${item[key] ? ' checked' : ''}>${label}</label>`;
    let input;
    if (kind === 'attribute')  input = this._attrSel('', v).replace('class=""', `name="${key}"`);
    else if (kind === 'location') input = `<select name="${key}">${this._locationOptions(item)}</select>`;
    else if (kind === 'skill') input = this._skillSel('', v).replace('class=""', `name="${key}"`);
    else {
      const num = kind === 'number' ? 'type="number" inputmode="numeric" min="0"' : kind === 'decimal' ? 'type="number" inputmode="decimal" min="0" step="any"' : 'type="text"';
      input = `<input ${num} name="${key}" value="${this._esc(v)}" placeholder="${placeholder}">`;
    }
    return `<label${kind === 'wide' ? ' class="eq-wide"' : ''}>${label}${input}</label>`;
  },

  // item = null legt einen neuen Gegenstand der Art type an
  _showForm(item, type = item && this._typeOf(item)) {
    if (!type) return;
    const isNew  = !item;
    const id     = item?.id || this._newId(type);
    const charId = window.currentCharacter.id;
    const source = item || {};
    const details = { ...(source.details || {}) };
    const img = details.imageFileId ? FileSync.getUrl(details.imageFileId) : details.image;

    const modal = document.createElement('div');
    modal.className = 'traits-modal-overlay';
    modal.innerHTML = `<form class="traits-modal eq-form" novalidate>
      <h3>${isNew ? `${this._CATEGORY[type]}: neuer Gegenstand` : this._esc(item.name || 'Gegenstand')}</h3>
      <div class="eq-grid">
        <label class="eq-wide">Name<input type="text" name="name" value="${this._esc(source.name)}"></label>
        ${this._fields(type).map(f => this._fieldHtml(source, f)).join('')}
        ${type === 'misc' ? '' : `<label class="eq-check"><input type="checkbox" name="equipped"${source.equipped ? ' checked' : ''}>Aktiv</label>`}
        <label class="eq-wide">Beschreibung / Merkmale<textarea name="detailsText" rows="5">${this._esc(details.description || '')}</textarea>
          <span class="md-hint">**fett** · *kursiv* · # Überschrift · | Tabelle |</span></label>
        <label class="eq-wide">Bild<input type="file" class="eq-file" accept="image/*"></label>
      </div>
      <div class="traits-img-preview">${img ? `<img src="${this._esc(img)}" alt="">` : ''}</div>
      <div class="traits-actions">
        ${isNew && this._trades() ? '<p class="eq-balance" aria-live="polite"></p>' : ''}
        ${isNew ? '' : '<button type="button" class="btn-danger eq-form-del">Löschen</button>'}
        <button type="button" class="btn-secondary eq-form-cancel">Abbrechen</button>
        <button type="submit" class="btn-primary">${isNew && this._trades() ? 'Nur eintragen' : 'Speichern'}</button>
        ${isNew && this._trades() ? '<button type="button" class="btn-success eq-form-buy"></button>' : ''}
      </div></form>`;
    document.body.appendChild(modal);

    const form  = modal.querySelector('form');
    const state = () => JSON.stringify([...form.elements].filter(e => e.name).map(e => e.type === 'checkbox' ? e.checked : e.value));
    const before = state();
    let uploaded = false; // neues Bild an einem noch nicht angelegten Gegenstand
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); cancel(); } };
    const close = () => { document.removeEventListener('keydown', onKey, true); modal.remove(); };
    const cancel = () => {
      if ((state() !== before || uploaded) && !confirm('Änderungen verwerfen?')) return;
      close();
    };
    const sameChar = () => window.currentCharacter?.id === charId;

    document.addEventListener('keydown', onKey, true);
    modal.addEventListener('click', e => { if (e.target === modal) cancel(); });
    modal.querySelector('.eq-form-cancel').addEventListener('click', cancel);
    if (isNew) form.elements.name.focus();
    // „Aktiv“ und ein Ort abseits des Körpers schließen sich aus
    const { location: place, equipped } = form.elements;
    if (place && equipped) {
      place.addEventListener('change', () => { if (place.value !== 'body') equipped.checked = false; });
      equipped.addEventListener('change', () => { if (equipped.checked) place.value = 'body'; });
    }

    FileSync.attachImageUpload({
      input:   modal.querySelector('.eq-file'),
      preview: modal.querySelector('.traits-img-preview'),
      meta:    { ownerType: 'character', ownerId: charId, field: 'equipmentImage', refId: id },
      lockEls: [modal.querySelector('[type="submit"]')],
      onUploaded: fileId => {
        details.image = null;
        details.imageFileId = fileId;
        if (isNew) { uploaded = true; return; }
        // Sofort sichern, auch wenn der Dialog inzwischen zu ist
        const target = sameChar() && this._byId(id);
        if (!target) return;
        target.details   = { ...(target.details || {}), image: null, imageFileId: fileId };
        target.updatedAt = new Date().toISOString();
        Storage.saveCharacter(window.currentCharacter);
      },
    });

    modal.querySelector('.eq-form-del')?.addEventListener('click', () => {
      if (!sameChar() || !confirm(`„${item.name}“ löschen?`)) return;
      this._change(() => {
        const target = this._byId(id);
        const now    = new Date().toISOString();
        if (target) Object.assign(target, { _deleted: true, deletedAt: now, updatedAt: now });
      });
      close();
      App.renderCurrentPage();
    });

    // Neu + Preis: wahlweise gleich bezahlen
    const buyBtn = modal.querySelector('.eq-form-buy');
    const cost   = () => this._amount(form.elements.price?.value) * (type === 'misc' ? this._qty({ quantity: form.elements.quantity.value }) : 1);
    const showCost = () => {
      const total = Math.round(cost());
      buyBtn.disabled    = total <= 0;
      buyBtn.textContent = total > 0 ? `Kaufen für ${FinancesPage._fmt(total)}` : 'Kaufen';
      modal.querySelector('.eq-balance').innerHTML = this._balanceHtml(-total);
    };
    if (buyBtn) {
      form.addEventListener('input', showCost);
      buyBtn.addEventListener('click', () => {
        // Gesperrt, solange noch ein Bild hochlädt
        if (!form.querySelector('[type="submit"]').disabled && cost() >= 0.5) submit(Math.round(cost()));
      });
      showCost();
    }

    form.addEventListener('submit', e => { e.preventDefault(); submit(0); });
    const submit = paid => {
      if (!modal.isConnected) return;
      const name = form.elements.name.value.trim();
      if (!name) { form.elements.name.focus(); App.showStatus('Zuerst einen Namen eingeben', 'error'); return; }
      if (!sameChar()) { close(); return; }
      const values = { name };
      this._fields(type).forEach(([key, , kind]) => {
        const el = form.elements[key];
        values[key] = kind === 'check' ? el.checked : el.value.trim();
      });
      if (type === 'ranged') ['ammo', 'reserveMags'].forEach(k => { values[k] = parseInt(values[k]) || 0; });
      if (type === 'misc') values.quantity = this._qty(values);
      details.description = form.elements.detailsText.value;
      this._change(c => {
        let target = this._byId(id);
        if (!target) {
          target = { type, id, createdAt: new Date().toISOString(), _deleted: false, deletedAt: null };
          c.equipment.push(target);
        }
        Object.assign(target, values, { details, updatedAt: new Date().toISOString() });
        if (type !== 'misc') this._setEquipped(c, target, form.elements.equipped.checked);
        if (paid > 0) this._book(c, -paid, this._countName(name, type === 'misc' ? values.quantity : 1));
      });
      close();
      this._activeTab = type;
      App.renderCurrentPage();
      if (paid > 0) this._tradeStatus('Gekauft');
    };
  },

  // ─── KAUF / VERKAUF (Manifest-Schlüssel tradeCategory) ───────────────────
  _trades() { return this._formMode() && !!App._system().tradeCategory; },

  // Einzelstücke kauft man neu; nachkaufen lassen sich Mengen und Magazine
  _canBuyMore(item) { return this._trades() && ['misc', 'ranged'].includes(this._typeOf(item)); },

  // Auch Freitext wie „Cr 1.500“ (Preis je Magazin): Punkt/Komma vor genau
  // drei Ziffern ist ein Tausendertrennzeichen, sonst ein Dezimalzeichen.
  _amount(text) {
    const m = String(text ?? '').match(/\d[\d.,]*/);
    if (!m) return 0;
    return parseFloat(m[0].replace(/[.,](?=\d{3}(?!\d))/g, '').replace(',', '.')) || 0;
  },

  _countName(name, n) { return n === 1 ? name : `${n}× ${name}`; },

  _book(character, amount, what) {
    FinancesPage.book(character, { amount, description: `${amount < 0 ? 'Kauf' : 'Verkauf'}: ${what}`, category: App._system().tradeCategory });
  },

  _money(n) { return (n < 0 ? '−' : '') + FinancesPage._fmt(n); },

  _balanceHtml(change) {
    const now = FinancesPage._f(window.currentCharacter).cashCredits;
    const after = now + change;
    return `Guthaben ${this._money(now)}${change ? `, danach <b${after < 0 ? ' class="fin-neg"' : ''}>${this._money(after)}</b>` : ''}`;
  },

  _tradeStatus(verb) {
    App.showStatus(`${verb}, Guthaben ${this._money(FinancesPage._f(window.currentCharacter).cashCredits)}`, 'success');
  },

  // mode: 'buy' (Nachschub für einen vorhandenen Gegenstand) | 'sell'
  _showTrade(id, mode) {
    const item = this._byId(id);
    if (!item) return;
    const charId = window.currentCharacter.id;
    const buy    = mode === 'buy';
    const type   = this._typeOf(item);
    const mags   = buy && type === 'ranged';
    const have   = type === 'misc' ? this._qty(item) : 1;
    const unit   = this._amount(mags ? item.ammoCost : item.price);
    const counts = buy || have > 1;

    const modal = document.createElement('div');
    modal.className = 'traits-modal-overlay';
    modal.innerHTML = `<form class="traits-modal eq-form eq-trade" novalidate>
      <h3>${this._esc(item.name || 'Gegenstand')} ${mags ? '– Magazine kaufen' : buy ? 'nachkaufen' : 'verkaufen'}</h3>
      <div class="eq-grid eq-trade-grid">
        ${counts ? `<label>${mags ? 'Magazine' : buy ? 'Menge' : `Menge (von ${have})`}<input type="number" inputmode="numeric" min="1"${buy ? '' : ` max="${have}"`} name="count" value="1"></label>` : ''}
        <label>${buy ? 'Preis gesamt' : 'Erlös gesamt'} (${App._currency()})<input type="number" inputmode="decimal" min="0" step="any" name="total" value="${buy && unit ? Math.round(unit) : ''}"></label>
      </div>
      ${unit ? `<p class="eq-trade-hint">${mags ? 'Preis je Magazin' : type === 'misc' ? 'Eingetragener Preis je Stück' : 'Eingetragener Preis'}: ${FinancesPage._fmt(unit)}</p>` : ''}
      <p class="eq-balance" aria-live="polite"></p>
      <div class="traits-actions">
        <button type="button" class="btn-secondary eq-form-cancel">Abbrechen</button>
        <button type="submit" class="btn-success">${buy ? 'Kaufen' : 'Verkaufen'}</button>
      </div></form>`;
    document.body.appendChild(modal);

    const form  = modal.querySelector('form');
    const { count, total } = form.elements;
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    const close = () => { document.removeEventListener('keydown', onKey, true); modal.remove(); };
    const num   = () => count ? parseInt(count.value) || 0 : 1;
    const sum   = () => Math.round(parseFloat(total.value) || 0);
    const valid = () => num() >= 1 && (buy || num() <= have) && sum() > 0;
    const update = () => {
      form.querySelector('[type="submit"]').disabled = !valid();
      form.querySelector('.eq-balance').innerHTML = this._balanceHtml(buy ? -sum() : sum());
    };
    let typed = false; // selbst eingegebener Betrag bleibt beim Ändern der Menge stehen
    total.addEventListener('input', () => { typed = true; });
    count?.addEventListener('input', () => { if (buy && unit && !typed) total.value = Math.round(unit * num()) || ''; });
    form.addEventListener('input', update);
    document.addEventListener('keydown', onKey, true);
    modal.addEventListener('click', e => { if (e.target === modal) close(); });
    form.querySelector('.eq-form-cancel').addEventListener('click', close);
    update();
    total.focus();

    form.addEventListener('submit', e => {
      e.preventDefault();
      if (!modal.isConnected || !valid()) return;
      const target = window.currentCharacter?.id === charId && this._byId(id);
      const n = num(), amount = sum();
      close();
      // Inzwischen auf einem anderen Gerät gelöscht, verkauft oder verbraucht
      if (!target || (!buy && type === 'misc' && this._qty(target) < n)) {
        App.showStatus('Der Gegenstand hat sich inzwischen geändert', 'error');
        App.renderCurrentPage();
        return;
      }
      this._change(c => {
        const now = new Date().toISOString();
        if (mags)     target.reserveMags = (parseInt(target.reserveMags) || 0) + n;
        else if (buy) target.quantity = this._qty(target) + n;
        else if (type === 'misc' && this._qty(target) > n) target.quantity = this._qty(target) - n;
        else Object.assign(target, { _deleted: true, deletedAt: now });
        target.updatedAt = now;
        this._book(c, buy ? -amount : amount, mags ? `${n} ${n === 1 ? 'Magazin' : 'Magazine'} ${target.name}` : this._countName(target.name, n));
      });
      App.renderCurrentPage();
      this._tradeStatus(buy ? 'Gekauft' : 'Verkauft');
    });
  },

  _renderResults() {
    const box  = document.getElementById('equipResults');
    const tabs = document.getElementById('equipTabs');
    if (!box || !tabs) return;
    const q = this._query.trim().toLowerCase();
    box.hidden  = !q;
    tabs.hidden = !!q;
    if (!q) { box.innerHTML = ''; return; }
    const hits = (window.currentCharacter?.equipment || []).filter(e => !e._deleted &&
      [e.name, e.description, typeof e.traits === 'string' ? e.traits : '', e.details?.description].join(' ').toLowerCase().includes(q));
    box.innerHTML = hits.length ? hits.map(e => {
      const type = this._typeOf(e);
      const info = [e.damage, e.protection && `Schutz ${e.protection}`, type === 'misc' && `Menge ${this._qty(e)}`, e.equipped && 'Aktiv',
        this._load() && this._load().locationOf(e) !== 'body' && this._load().LOCATIONS[e.location]].filter(Boolean).join(', ');
      return `<button class="eq-hit" data-id="${this._esc(e.id)}"><b>${this._esc(e.name || '–')}</b><span>${this._CATEGORY[type]}${info ? `, ${this._esc(info)}` : ''}</span></button>`;
    }).join('') : '<p class="eq-empty">Nichts gefunden.</p>';
  },

  reset() {
    document.getElementById('equipment-page').innerHTML = '';
  }
};

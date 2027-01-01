/**
 * Gefechtsstand – Sub-Tab der Schiff-Seite für den Raumkampf (nur die eigene
 * Seite: Gegner führt der Spielleiter, Würfe werden nicht bewertet).
 *
 * Arbeitet auf denselben Feldern wie Status/Krit. Treffer/Bewaffnung
 * (hullCurrent, critHits, weapons[]), eigene Daten liegen in ship.battle:
 *   { range: 0–6, rangeDm: number[7] | fehlt = Vorgabe }
 */
const ShipBattle = {
  _RANGES: ['Anliegend', 'Nah', 'Kurz', 'Mittel', 'Weit', 'Sehr weit', 'Entfernt'],
  // Vorgabewerte, noch nicht mit dem Regelbuch abgeglichen → im Tab anpassbar
  _RANGE_DM: [0, 0, 1, 0, -2, -4, -6],
  _CRIT_LOCATION: {
    2: 'sensors', 3: 'power-plant', 4: 'fuel', 5: 'weapons', 6: 'armour', 7: 'hull',
    8: 'm-drive', 9: 'cargo', 10: 'j-drive', 11: 'crew', 12: 'bridge',
  },
  // Flächen der Schiffszeichnung: Pfad + Textmitte
  _SHAPES: {
    'm-drive':     ['M36 84L168 66V274L36 256Z', 102, 177],
    fuel:          ['M176 82L206 26H400L460 82Z', 312, 62],
    'power-plant': ['M176 90H314V166H176Z', 245, 135],
    'j-drive':     ['M176 174H314V250H176Z', 245, 219],
    cargo:         ['M322 90H460V166H322Z', 391, 135],
    weapons:       ['M322 174H460V250H322Z', 391, 219],
    crew:          ['M176 258L206 314H400L460 258Z', 312, 290],
    bridge:        ['M468 72L560 78Q628 102 644 166H468Z', 540, 128],
    sensors:       ['M468 174H644Q628 238 560 262L468 268Z', 546, 222],
  },

  _otherDm: 0,        // flüchtig: Hilfe von Pilot/Kapitän usw.
  _bonusDie: false,   // flüchtig: Zusatzwürfel, z.B. durch Sensor Lock
  _roll: null,        // { key, dice, drop, dm, total, label, rolling }

  _esc(s) { return ShipPage._esc(s); },
  _fmt(n) { return (n < 0 ? '−' : '+') + Math.abs(n); },
  _d6() { return 1 + Math.floor(Math.random() * 6); },
  _sysLabel(key) { return ShipPage._CRIT_SYSTEMS.find(s => s.key === key)?.label || key; },

  // ── Ableitungen ──────────────────────────────────────────────────────────

  _critLevel(ship, key) { return (ship.critHits?.[key] || []).lastIndexOf(true) + 1; },

  _setCritLevel(ship, key, level) {
    if (!ship.critHits) ship.critHits = {};
    ship.critHits[key] = Array.from({ length: 6 }, (_, i) => i < level);
  },

  _range(ship) {
    const r = ship.battle?.range;
    return Number.isInteger(r) && this._RANGES[r] ? r : 3;
  },

  _rangeDm(ship) {
    const own = ship.battle?.rangeDm;
    return Array.isArray(own) && own.length === 7 ? own : this._RANGE_DM;
  },

  _attackParts(ship, w, char) {
    const skillName = ['bay', 'spinal'].includes(w.type) ? 'Gunner: Capital' : 'Gunner: Turret';
    const skill = (char.skills || []).find(s => s.name === skillName && !s._deleted);
    const parts = [
      [skillName, skill ? parseInt(skill.level) || 0 : -3],
      ['GES', CombatPage._getAttr(char, 'dexterity').dm],
    ];
    if (parseInt(w.dm)) parts.push(['Waffe', parseInt(w.dm)]);
    // Waffen mit Reichweite „Spezial“ (z.B. Raketen) kennen keinen Entfernungs-DM
    if (!/spe[zc]ial/i.test(w.range || '')) parts.push(['Entfernung', this._rangeDm(ship)[this._range(ship)]]);
    if (this._otherDm) parts.push(['Weitere', this._otherDm]);
    return parts;
  },

  // „2D6+3“, „2D“, „4W6“, „1Dx10“ → { count, mod, mult }; null wenn nicht würfelbar
  _parseDamage(text) {
    const m = String(text || '').trim()
      .match(/^(\d*)\s*[DW]\s*6?\s*([+\-−]\s*\d+)?\s*(?:[x×*]\s*(\d+))?$/i);
    if (!m) return null;
    return {
      count: Math.min(50, Math.max(1, parseInt(m[1] || '1'))),
      mod:   m[2] ? parseInt(m[2].replace('−', '-').replace(/\s+/g, '')) : 0,
      mult:  m[3] ? parseInt(m[3]) : 1,
    };
  },

  // Panzerung abziehen, Rest auf Rumpf, Überschuss auf Struktur. crits = Anzahl
  // neu unterschrittener 10-%-Marken des Rumpfs.
  _calcHit(ship, damage, ap) {
    const hull = parseInt(ship.hullCurrent) || 0;
    const max  = parseInt(ship.hullMax) || 0;
    const str  = parseInt(ship.structureCurrent) || 0;
    const armor   = Math.max(0, (parseInt(ship.armor) || 0) - ap);
    const net     = Math.max(0, damage - armor);
    const newHull = Math.max(0, hull - net);
    const newStr  = Math.max(0, str - Math.max(0, net - hull));
    const marks   = h => max ? Math.floor((max - h) * 10 / max) : 0;
    return { armor, net, hull: newHull, structure: newStr, crits: Math.max(0, marks(newHull) - marks(hull)) };
  },

  // ── Render ───────────────────────────────────────────────────────────────

  render(ship, char) {
    return `<div class="gb">
      <div class="gb-col">
        <div class="gb-panel">
          <div class="gb-head"><h3>Zustand</h3><span class="gb-hint">System antippen, um Schaden zu setzen</span></div>
          ${this._renderShip(ship)}
          ${this._renderBars(ship)}
          ${this._renderHitRow(ship)}
        </div>
      </div>
      <div class="gb-col">
        <div class="gb-panel">
          <div class="gb-head"><h3>Entfernung zum Ziel</h3><button class="gb-link" data-act="range-edit">DM anpassen</button></div>
          <div class="gb-ranges">${this._RANGES.map((r, i) => `
            <button class="gb-range${i === this._range(ship) ? ' active' : ''}" data-act="range:${i}" aria-pressed="${i === this._range(ship)}">
              ${r}<small>${this._fmt(this._rangeDm(ship)[i])}</small></button>`).join('')}</div>
        </div>
        <div class="gb-panel">${this._renderGunner(ship, char)}</div>
      </div>
    </div>`;
  },

  _renderShip(ship) {
    const shape = key => {
      const [path, x, y] = this._SHAPES[key];
      const lvl   = this._critLevel(ship, key);
      const label = this._sysLabel(key);
      const text  = lvl
        ? `<tspan x="${x}" dy="-10">${label}</tspan><tspan x="${x}" dy="25">Stufe ${lvl}</tspan>`
        : label;
      return `<g class="gb-sys${lvl ? ` gb-dmg-${Math.min(3, lvl)}` : ''}" data-act="sys:${key}" tabindex="0" role="button"
        aria-label="${label}, ${lvl ? `Schadensstufe ${lvl}` : 'unbeschädigt'}"><path d="${path}"/><text x="${x}" y="${y}">${text}</text></g>`;
    };
    return `<svg class="gb-ship" viewBox="0 0 680 340" role="group" aria-label="Schiff von oben">
      <path class="gb-engine" d="M36 100L8 112V150L36 156ZM36 184L8 190V228L36 240Z"/>
      <path class="gb-hull${this._critLevel(ship, 'armour') || this._critLevel(ship, 'hull') ? ' gb-hull-dmg' : ''}"
        d="M28 76L170 56L200 16H404L468 62L564 68Q640 92 656 170Q640 250 564 272L468 278L404 324H200L170 284L28 264Z"/>
      ${Object.keys(this._SHAPES).map(shape).join('')}
    </svg>`;
  },

  _renderBars(ship) {
    const bar = (label, cur, max, fixedCls) => {
      cur = parseInt(cur) || 0; max = parseInt(max) || 0;
      if (!max) return '';
      const pct = Math.min(100, Math.round(cur / max * 100));
      const cls = fixedCls || (cur === 0 || pct < 30 ? 'ship-track-red' : cur < max ? 'ship-track-yellow' : 'ship-track-green');
      return `<div class="gb-bar"><span class="gb-bar-label">${label}</span>
        <span class="gb-bar-val">${cur} <small>/ ${max}</small></span>
        <div class="ship-track-bar"><div class="ship-track-fill ${cls}" style="width:${pct}%"></div></div></div>`;
    };
    return `<div class="gb-bars">
      ${bar('Rumpf', ship.hullCurrent, ship.hullMax)}
      ${bar('Struktur', ship.structureCurrent, ship.structureMax)}
      ${bar('Treibstoff', ship.fuelCurrent, ship.fuelMax, 'ship-track-blue')}
    </div>`;
  },

  _renderHitRow(ship) {
    const hasHull = (parseInt(ship.hullMax) || 0) > 0;
    const chip = (key, text) => {
      const lvl = this._critLevel(ship, key);
      return `<button class="gb-btn${lvl ? ' gb-btn-dmg' : ''}" data-act="sys:${key}">${text}${lvl ? `, Stufe ${lvl}` : ''}</button>`;
    };
    return `<div class="gb-row">
        <button class="gb-btn gb-btn-hit" data-act="hit"${hasHull ? '' : ' disabled'}>Treffer einstecken</button>
        ${chip('armour', `Panzerung ${parseInt(ship.armor) || 0}`)}${chip('hull', 'Rumpf')}
      </div>
      ${hasHull ? '' : '<p class="gb-hint">Trage zuerst im Reiter Status den maximalen Rumpf ein.</p>'}`;
  },

  _renderGunner(ship, char) {
    const weapons = (ship.weapons || []).filter(w => !w._deleted);
    const head = `<div class="gb-head"><h3>Schütze</h3></div>`;
    if (!weapons.length) {
      return head + `<p class="gb-hint">Keine Waffen eingetragen.</p>
        <button class="gb-btn" data-act="tab:weapons">Zur Bewaffnung</button>`;
    }
    return head + `<div class="gb-row gb-mods">
        <span class="gb-step"><span>Weitere DM</span>
          <button class="gb-btn" data-act="other:-1" aria-label="Weitere DM verringern">−</button>
          <b>${this._fmt(this._otherDm)}</b>
          <button class="gb-btn" data-act="other:1" aria-label="Weitere DM erhöhen">+</button></span>
        <button class="gb-btn${this._bonusDie ? ' active' : ''}" data-act="bonus" aria-pressed="${this._bonusDie}">Bonuswürfel</button>
      </div>` + weapons.map(w => this._renderWeapon(ship, w, char)).join('');
  },

  _renderWeapon(ship, w, char) {
    const parts  = this._attackParts(ship, w, char);
    const dmg    = this._parseDamage(w.damage);
    const hasMag = w.ammoMax != null && w.ammoMax !== '';
    const ammo   = parseInt(w.ammo) || 0;
    const id     = this._esc(w.id);
    return `<div class="gb-weapon">
      <div class="gb-head"><h4>${this._esc(w.name || '–')}</h4><span class="gb-dm">DM ${this._fmt(parts.reduce((s, p) => s + p[1], 0))}</span></div>
      <div class="gb-parts">${parts.map(p => `<span>${this._esc(p[0])} <b>${this._fmt(p[1])}</b></span>`).join('')}
        ${this._bonusDie ? '<span>3 Würfel, beste 2</span>' : ''}${w.range ? `<span>Reichweite ${this._esc(w.range)}</span>` : ''}${w.traits ? `<span>${this._esc(w.traits)}</span>` : ''}</div>
      <div class="gb-row">
        <button class="gb-btn gb-btn-primary" data-act="attack:${id}"${hasMag && ammo < 1 ? ' disabled' : ''}>Angriff würfeln</button>
        <button class="gb-btn" data-act="damage:${id}"${dmg ? '' : ' disabled'}>Schaden ${this._esc(w.damage || '–')}</button>
        ${hasMag ? `<span class="gb-step"><span>Munition</span>
          <button class="gb-btn" data-act="ammo:${id}:-1" aria-label="Munition verringern">−</button>
          <b>${ammo}</b><small>/ ${this._esc(w.ammoMax)}</small>
          <button class="gb-btn" data-act="ammo:${id}:1" aria-label="Munition erhöhen">+</button></span>` : ''}
      </div>
      ${this._renderRoll(w.id)}
    </div>`;
  },

  _renderRoll(key) {
    const r = this._roll;
    if (!r || r.key !== key) return '';
    const dice = r.dice.map((d, i) =>
      `<span class="die-chip${r.rolling ? ' rolling' : ''}${!r.rolling && i === r.drop ? ' gb-die-drop' : ''}">${d}</span>`).join('');
    return `<div class="gb-roll" aria-live="polite">${dice}${r.rolling ? '' :
      `${r.dm ? `<span>${this._fmt(r.dm)}</span>` : ''}${r.mult > 1 ? `<span>× ${r.mult}</span>` : ''}
       <strong>= ${r.total}</strong><span class="gb-hint">${r.label}</span>`}</div>`;
  },

  // ── Aktionen ─────────────────────────────────────────────────────────────

  _isOpen() { return App.currentPage === 'ship' && ShipPage._activeTab === 'battle'; },

  // Neu rendern und den Tastaturfokus auf demselben Bedienelement halten
  _refresh() {
    if (!this._isOpen()) return;
    const act = document.activeElement?.closest?.('.gb [data-act]')?.dataset.act;
    App.renderCurrentPage();
    if (act) document.querySelector(`.gb [data-act="${CSS.escape(act)}"]`)?.focus({ preventScroll: true });
  },

  // Schiff bei jeder Aktion frisch nachschlagen: der Kampagnen-Poll ersetzt die
  // Objekte in char.ships. Der Snapshot macht jede Aktion einzeln rückgängig.
  _change(fn) {
    const char = window.currentCharacter;
    const ship = char && ShipPage._ship(char);
    if (!ship) return;
    App._takeSnapshot();
    fn(ship);
    ship.updatedAt = new Date().toISOString();
    ShipPage._saveAndSync(char);
  },

  _weapon(ship, id) { return (ship.weapons || []).find(w => w.id === id && !w._deleted); },

  _startRoll(key, count, { dm = 0, mult = 1, dropLowest = false, label }) {
    if (this._roll?.rolling) return;
    const dice  = Array.from({ length: count }, () => this._d6());
    const drop  = dropLowest ? dice.indexOf(Math.min(...dice)) : -1;
    const sum   = dice.reduce((s, d, i) => s + (i === drop ? 0 : d), 0);
    const roll  = { key, dice, drop, dm, mult, total: (sum + dm) * mult, label, rolling: false };
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      this._roll = roll;
      this._refresh();
      return;
    }
    this._roll = { ...roll, dice: dice.map(() => this._d6()), rolling: true };
    this._refresh();
    const flicker = setInterval(() => {
      document.querySelectorAll('.gb-roll .die-chip').forEach(c => { c.textContent = this._d6(); });
    }, 70);
    setTimeout(() => {
      clearInterval(flicker);
      this._roll = roll;
      this._refresh();
    }, 550);
  },

  _run(action) {
    const char = window.currentCharacter;
    const ship = char && ShipPage._ship(char);
    if (!ship) return;
    const [name, a, b] = action.split(':');
    switch (name) {
      case 'hit':        this._showHit(ship); break;
      case 'sys':        this._showSystem(ship, a); break;
      case 'range-edit': this._showRangeDm(ship); break;
      case 'tab':        ShipPage._activeTab = a; App.renderCurrentPage(); break;
      case 'other':      this._otherDm = Math.max(-20, Math.min(20, this._otherDm + parseInt(a))); this._refresh(); break;
      case 'bonus':      this._bonusDie = !this._bonusDie; this._refresh(); break;
      case 'range':
        if (parseInt(a) === this._range(ship)) break;
        this._change(s => { s.battle = { ...s.battle, range: parseInt(a) }; });
        this._refresh();
        break;
      case 'ammo':
        this._changeAmmo(a, parseInt(b));
        this._refresh();
        break;
      case 'attack': {
        const w = this._weapon(ship, a);
        if (!w || this._roll?.rolling) break;
        const dm = this._attackParts(ship, w, char).reduce((s, p) => s + p[1], 0);
        if (w.ammoMax != null && w.ammoMax !== '') this._changeAmmo(a, -1);
        this._startRoll(a, this._bonusDie ? 3 : 2, { dm, dropLowest: this._bonusDie, label: 'Angriff' });
        break;
      }
      case 'damage': {
        const dmg = this._parseDamage(this._weapon(ship, a)?.damage);
        if (dmg) this._startRoll(a, dmg.count, { dm: dmg.mod, mult: dmg.mult, label: 'Schaden' });
        break;
      }
    }
  },

  _changeAmmo(id, delta) {
    this._change(s => {
      const w = this._weapon(s, id);
      if (!w) return;
      w.ammo = Math.max(0, Math.min(parseInt(w.ammoMax) || Infinity, (parseInt(w.ammo) || 0) + delta));
      w.updatedAt = new Date().toISOString();
    });
  },

  // ── Dialoge ──────────────────────────────────────────────────────────────

  // render() liefert das HTML, onAct(name, overlay) behandelt [data-dlg]-Buttons.
  _dialog(title, html, onAct, onInput) {
    this._closeDialog();
    const opener  = document.activeElement?.closest?.('.gb [data-act]')?.dataset.act;
    const overlay = document.createElement('div');
    overlay.className = 'traits-modal-overlay gb-dialog';
    overlay.innerHTML = `<div class="traits-modal" role="dialog" aria-modal="true" aria-label="${this._esc(title)}">
      <h3>${this._esc(title)}</h3>${html}</div>`;
    const onKey = e => {
      if (e.key === 'Escape') { e.stopPropagation(); close(); }
      if (e.key === 'Enter' && e.target.tagName === 'INPUT') overlay.querySelector('.gb-btn-default')?.click();
    };
    const close = () => {
      overlay.remove();
      document.removeEventListener('keydown', onKey, true);
      this._closeDialog = () => {};
      if (opener) document.querySelector(`.gb [data-act="${CSS.escape(opener)}"]`)?.focus({ preventScroll: true });
    };
    this._closeDialog = close;
    overlay.addEventListener('click', e => {
      if (e.target === overlay) { close(); return; }
      const btn = e.target.closest('[data-dlg]');
      if (!btn) return;
      if (btn.dataset.dlg === 'close') close();
      else onAct?.(btn.dataset.dlg, overlay);
    });
    if (onInput) overlay.addEventListener('input', () => onInput(overlay));
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(overlay);
    onInput?.(overlay);
    (overlay.querySelector('input') || overlay.querySelector('button'))?.focus();
  },
  _closeDialog() {},

  _showHit() {
    const num  = (o, id) => Math.max(0, parseInt(o.querySelector(id).value) || 0);
    const calc = o => {
      const ship = ShipPage._ship(window.currentCharacter);
      const dmg  = num(o, '#gbHitDamage');
      return { ship, dmg, ...this._calcHit(ship, dmg, num(o, '#gbHitAp')) };
    };
    this._dialog('Treffer einstecken', `
      <div class="gb-fields">
        <label>Schaden<input id="gbHitDamage" type="number" inputmode="numeric" min="0" placeholder="0"></label>
        <label>AP<input id="gbHitAp" type="number" inputmode="numeric" min="0" placeholder="0"></label>
        <label>Krit-Stufe<input id="gbHitCrit" type="number" inputmode="numeric" min="0" max="6" placeholder="0"></label>
      </div>
      <p class="gb-hint">Krit-Stufe nur eintragen, wenn der Spielleiter einen kritischen Treffer ansagt.</p>
      <div class="gb-calc" aria-live="polite"></div>
      <div class="traits-actions">
        <button class="btn-secondary" data-dlg="close">Abbrechen</button>
        <button class="btn-danger gb-btn-default" data-dlg="apply">Verbuchen</button>
      </div>`,
    (act, o) => {
      const { ship, dmg, hull, structure, crits } = calc(o);
      const announced = Math.min(6, num(o, '#gbHitCrit'));
      if (!dmg && !announced) { o.querySelector('#gbHitDamage').focus(); return; }
      if (hull !== ship.hullCurrent || structure !== ship.structureCurrent) {
        this._change(s => { s.hullCurrent = hull; s.structureCurrent = structure; });
      }
      this._closeDialog();
      this._refresh();
      const queue = [...(announced ? [announced] : []), ...Array(crits).fill(1)];
      if (queue.length) this._showCrit(queue, crits);
    },
    o => {
      const { ship, dmg, armor, net, hull, structure, crits } = calc(o);
      o.querySelector('.gb-calc').innerHTML = `${dmg} Schaden − ${armor} Panzerung = <b>${net}</b><br>
        Rumpf ${ship.hullCurrent} → <b>${hull}</b>
        ${structure !== ship.structureCurrent ? `<br>Struktur ${ship.structureCurrent} → <b>${structure}</b>` : ''}
        ${crits ? `<br>${crits === 1 ? '1 kritischer Treffer' : `${crits} kritische Treffer`} durch Rumpfverlust (je 10 %)` : ''}`;
    });
  },

  // queue: Stufen der noch offenen kritischen Treffer
  _showCrit(queue, fromHull) {
    const severity = queue[0];
    const key = this._d6Location;
    const ship = ShipPage._ship(window.currentCharacter);
    if (!ship) return;
    // Erneuter Treffer auf ein beschädigtes System: mindestens eine Stufe höher
    const before = key ? this._critLevel(ship, key) : 0;
    const after  = Math.min(6, Math.max(severity, before + 1));
    const title  = queue.length > 1 ? `${queue.length} kritische Treffer` : 'Kritischer Treffer';
    this._dialog(title, `
      ${key ? `<div class="gb-roll">${this._critDice.map(d => `<span class="die-chip landed">${d}</span>`).join('')}<strong>= ${this._critDice[0] + this._critDice[1]}</strong></div>
        <div class="gb-calc">Getroffen: <b>${this._sysLabel(key)}</b><br>Stufe ${before} → <b>${after}</b></div>`
      : `<p>${fromHull && queue.length <= fromHull ? 'Der Rumpf ist unter eine 10-%-Marke gefallen.' : `Angesagt mit Stufe ${severity}.`}
         Würfle aus, welches System getroffen ist.</p>`}
      <div class="traits-actions">
        <button class="btn-secondary" data-dlg="skip">Überspringen</button>
        <button class="${key ? 'btn-secondary' : 'btn-primary gb-btn-default'}" data-dlg="roll">${key ? 'Neu würfeln' : 'System auswürfeln'}</button>
        ${key ? '<button class="btn-primary gb-btn-default" data-dlg="apply">Übernehmen</button>' : ''}
      </div>`,
    act => {
      if (act === 'roll') {
        this._critDice   = [this._d6(), this._d6()];
        this._d6Location = this._CRIT_LOCATION[this._critDice[0] + this._critDice[1]];
        this._showCrit(queue, fromHull);
        return;
      }
      if (act === 'apply') this._change(s => this._setCritLevel(s, key, after));
      this._d6Location = null;
      this._closeDialog();
      this._refresh();
      if (queue.length > 1) this._showCrit(queue.slice(1), fromHull);
    });
  },
  _d6Location: null,
  _critDice: null,

  _showSystem(ship, key) {
    const level = this._critLevel(ship, key);
    const note  = ship.critNotes?.[key];
    this._dialog(this._sysLabel(key), `
      <p class="gb-hint">Schadensstufe antippen</p>
      <div class="gb-levels">${[0, 1, 2, 3, 4, 5, 6].map(i =>
        `<button class="gb-btn${i === level ? ' active' : ''}" data-dlg="${i}" aria-pressed="${i === level}" aria-label="${i ? `Stufe ${i}` : 'Unbeschädigt'}">${i || 'OK'}</button>`).join('')}</div>
      ${note?.trim() ? `<div class="gb-calc md-content">${Md.render(note)}</div>` : ''}
      <div class="traits-actions">
        <button class="btn-secondary" data-dlg="close">Schließen</button>
        <button class="btn-secondary" data-dlg="note">Notiz</button>
      </div>`,
    act => {
      this._closeDialog();
      if (act === 'note') { ShipPage._showCritNote(key); return; }
      if (parseInt(act) !== level) this._change(s => this._setCritLevel(s, key, parseInt(act)));
      this._refresh();
    });
  },

  _showRangeDm(ship) {
    const dms = this._rangeDm(ship);
    this._dialog('Angriffs-DM je Entfernung', `
      <p class="gb-hint">Gilt für dieses Schiff. Passe die Werte an, wenn euer Regelbuch andere nennt.</p>
      <div class="gb-fields gb-fields-range">${this._RANGES.map((r, i) =>
        `<label>${r}<input type="number" class="gb-range-dm" value="${dms[i]}"></label>`).join('')}</div>
      <div class="traits-actions">
        <button class="btn-secondary" data-dlg="reset">Vorgabe</button>
        <button class="btn-secondary" data-dlg="close">Abbrechen</button>
        <button class="btn-primary gb-btn-default" data-dlg="save">Speichern</button>
      </div>`,
    (act, o) => {
      const inputs = [...o.querySelectorAll('.gb-range-dm')];
      if (act === 'reset') { inputs.forEach((el, i) => { el.value = this._RANGE_DM[i]; }); return; }
      const values = inputs.map(el => parseInt(el.value) || 0);
      this._change(s => {
        s.battle = { ...s.battle, rangeDm: values };
        if (values.every((v, i) => v === this._RANGE_DM[i])) delete s.battle.rangeDm;
      });
      this._closeDialog();
      this._refresh();
    });
  },

  // ── Listener ─────────────────────────────────────────────────────────────

  attachListeners() {
    const root = document.querySelector('#ship-page .gb');
    if (!root) return;
    root.addEventListener('click', e => {
      const el = e.target.closest('[data-act]');
      if (el && !el.disabled) this._run(el.dataset.act);
    });
    root.addEventListener('keydown', e => {
      const el = e.target.closest('g[data-act]');
      if (el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); this._run(el.dataset.act); }
    });
  },
};

/**
 * Kampf (Combat) Seite – Mongoose Traveller 2e
 *
 * Bedienung über [data-act]-Elemente (siehe _run), jede Änderung läuft über
 * _change() und ist damit ein eigener Undo-Schritt. Würfeldarstellung und
 * Dialog teilt sich die Seite mit dem Gefechtsstand (ShipBattle).
 */
const CombatPage = {
  _ATTRS: { strength: 'STR', dexterity: 'DEX', endurance: 'END' },
  _KINDS: [
    { id: 'ranged', label: 'Fernkampf', owns: e => e.type === 'ranged' || e.type === 'weapon' },
    { id: 'melee',  label: 'Nahkampf',  owns: e => e.type === 'melee' },
  ],

  _roll: null,     // { key, dice, drop, dm, total, label, rolling }
  _otherDm: 0,     // flüchtig: sonstige Umstände für den Angriff
  _reactions: 0,   // flüchtig: Reaktionen seit dem letzten eigenen Zug, je DM −1
  _burst: false,   // flüchtig: Feuerstoß statt Einzelschuss
  _effect: null,   // { key, value } des letzten Angriffs, geht in den nächsten Schadenswurf

  _renderRoll(key)        { return ShipBattle._renderRoll.call(this, key); },
  _rollDice(key, n, opts) { return ShipBattle._rollDice.call(this, key, n, opts); },
  _animate(roll)          { ShipBattle._animate.call(this, roll); },
  _effectPart(key)        { return ShipBattle._effectPart.call(this, key); },
  _d6()                   { return ShipBattle._d6(); },
  _fmt(n)                 { return ShipBattle._fmt(n); },

  _esc(s) {
    return String(s || '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  },

  _calcDM(value) {
    value = parseInt(value) || 0;
    if (value === 0) return -3;
    if (value <= 2)  return -2;
    if (value <= 5)  return -1;
    if (value <= 8)  return  0;
    if (value <= 11) return  1;
    if (value <= 14) return  2;
    return 3;
  },

  _fmtDM(dm) { return dm >= 0 ? `+${dm}` : `${dm}`; },

  _getAttr(character, key) {
    const a   = character.attributes[key] || { value: 6, current: 6 };
    const max     = typeof a === 'number' ? a : (a.value   ?? 6);
    const current = typeof a === 'number' ? a : (a.current ?? max);
    return { max, current, dm: this._calcDM(current) };
  },

  _cardColor(a) {
    if (a.current === 0)      return 'red';
    if (a.current < a.max)    return 'yellow';
    return 'green';
  },

  _items(character) { return (character.equipment || []).filter(e => !e._deleted); },
  _key(item)        { return String(item.id ?? item.name); },
  _item(character, key) { return this._items(character).find(e => this._key(e) === key); },
  _initiative(character) {
    const v = character.systemData?.initiative;
    return Number.isInteger(v) ? v : null;
  },

  // Bestandteile des Angriffs-DM: [Bezeichnung, Wert]
  _attackParts(item, character) {
    const parts = [];
    if (item.skill) {
      parts.push(...TravellerSkills.dmParts(character, item.skill));
    }
    if (item.attribute && character.attributes?.[item.attribute]) {
      parts.push([Mgt2System.characteristicLabels[item.attribute] || item.attribute, this._getAttr(character, item.attribute).dm]);
    }
    const bulky = this._bulkyDm(item, character);
    if (bulky) parts.push(['Bulky', bulky]);
    if (this._reactions) parts.push(['Reaktionen', -this._reactions]);
    if (this._otherDm) parts.push(['Weitere', this._otherDm]);
    return parts;
  },

  _armor(character) {
    return this._items(character).filter(e => e.type === 'armor' && e.equipped);
  },
  _protection(character) {
    return this._armor(character).reduce((sum, a) => sum + (parseInt(a.protection) || 0), 0);
  },

  // Schuss je Angriff und Schadensbonus; Feuerstoß nur mit Auto-Merkmal
  _fire(item) {
    const auto = this._parseAuto(item.traits);
    return auto && this._burst ? { auto, shots: auto, bonus: auto } : { auto, shots: 1, bonus: 0 };
  },

  // Zuschläge zum Schadenswurf: [Bezeichnung, Wert]
  _damageExtras(item, character) {
    const fire = item.type === 'melee' ? 0 : this._fire(item).bonus;
    const str  = item.type === 'melee' ? this._getAttr(character, 'strength').dm : 0;
    return [...this._effectPart(this._key(item)), ['STR', str], ['Feuerstoß', fire]].filter(p => p[1]);
  },

  // Initiative ist der Effekt einer DEX- oder INT-Probe; der bessere Wert zählt
  _initAttr(character) {
    const dex = this._getAttr(character, 'dexterity').dm, int = this._getAttr(character, 'intelligence').dm;
    return int > dex ? ['INT', int] : ['DEX', dex];
  },

  // Schaden nach Abzug der Rüstung: zuerst END, der Rest ganz auf STR oder DEX
  // (target, Wahl des Spielers). Erst was dort nicht mehr passt, trifft das andere.
  _calcWound(character, damage, ap, target) {
    const cur   = key => this._getAttr(character, key).current;
    const armor = Math.max(0, this._protection(character) - ap);
    const net   = Math.max(0, damage - armor);
    const end   = Math.min(net, cur('endurance'));
    const rest  = net - end;
    // Vorgabe: der höhere Wert hält am meisten aus
    const first  = target || (cur('dexterity') > cur('strength') ? 'dexterity' : 'strength');
    const second = first === 'strength' ? 'dexterity' : 'strength';
    const a = Math.min(rest, cur(first));
    return { armor, net, rest, target: first, loss: { endurance: end, [first]: a, [second]: Math.min(rest - a, cur(second)) } };
  },

  _parseAuto(traits) {
    const m = String(traits || '').match(/Auto\s+(\d+)/i);
    return m ? parseInt(m[1]) : null;
  },

  // Bulky: unter STR 9 zählt die Differenz zwischen STR-DM und +1 als Malus
  _bulkyDm(item, character) {
    if (!/\bbulky\b/i.test(item.traits || '')) return 0;
    return Math.min(0, this._getAttr(character, 'strength').dm - 1);
  },

  // ── Zustand ──────────────────────────────────────────────────────────────

  _attrCard(key, a) {
    const label = this._ATTRS[key];
    return `<div class="combat-attr-card combat-attr-${this._cardColor(a)}">
      <div class="combat-attr-label">${label} <span class="combat-attr-dm">${this._fmtDM(a.dm)}</span></div>
      <div class="combat-attr-values">
        <span class="combat-attr-current">${a.current}</span><span class="combat-attr-sep">/</span><span class="combat-attr-max">${a.max}</span>
      </div>
      <div class="combat-attr-btns">
        <button class="combat-attr-btn" data-act="attr:${key}:-1" aria-label="${label} verringern"${a.current <= 0 ? ' disabled' : ''}>−</button>
        <button class="combat-attr-btn" data-act="attr:${key}:1" aria-label="${label} erhöhen"${a.current >= a.max ? ' disabled' : ''}>+</button>
      </div>
    </div>`;
  },

  _statusBanner(str, dex, end) {
    const zeros   = [str, dex, end].filter(a => a.current === 0).length;
    const wounded  = [str, dex, end].some(a => a.current < a.max);
    if (zeros >= 3) return { cls: 'dead',         icon: '💀', text: 'Tot'         };
    if (!str.current || !dex.current) return { cls: 'unconscious',   icon: '🔴', text: 'Bewusstlos' };
    if (wounded)    return { cls: 'wounded',        icon: '🟡', text: 'Verwundet'  };
    return             { cls: 'fit',            icon: '🟢', text: 'Fit'        };
  },

  // ── Erste Hilfe ──────────────────────────────────────────────────────────

  _renderFirstAid(character) {
    const log     = Array.isArray(character.firstAidLog) ? character.firstAidLog : [];
    const last    = log.length ? log[log.length - 1].ts : null;
    const tooSoon = last && (Date.now() - last) < 10 * 60 * 1000;

    const entries = log.slice().reverse().map((entry, i) => {
      const realIdx = log.length - 1 - i;
      return `<div class="combat-fa-entry">
        <span class="combat-fa-label">${this._esc(entry.inGameTime || '–')}</span>
        <button class="combat-fa-del" data-act="aid-del:${realIdx}" aria-label="Eintrag löschen">✕</button>
      </div>`;
    }).join('');

    return `<div class="combat-fa">
      <button data-act="aid" class="combat-fa-btn">＋ Erste Hilfe anwenden</button>
      ${tooSoon ? `<div class="combat-fa-warn">⚠ Erste Hilfe bereits angewendet – kein weiterer Bonus</div>` : ''}
      ${entries ? `<div class="combat-fa-log">${entries}</div>` : ''}
    </div>`;
  },

  // ── Waffen ───────────────────────────────────────────────────────────────

  _renderWeapons(character) {
    const all = this._items(character);
    const groups = this._KINDS.map(k => ({ ...k, items: all.filter(k.owns) })).filter(g => g.items.length);
    if (!groups.length) {
      return `<div class="gb-panel"><h3 class="gb-title">Waffen</h3><p class="gb-hint">Noch keine Waffen in der Ausrüstung.</p>
        <button class="gb-btn" data-act="equipment">Zur Ausrüstung</button></div>`;
    }
    return `<div class="gb-panel">
      <div class="gb-head"><h3>Waffen</h3>
        <span class="gb-step"><span>Weitere DM</span>
          <button class="gb-btn" data-act="other:-1" aria-label="Weitere DM verringern">−</button>
          <b>${this._fmt(this._otherDm)}</b>
          <button class="gb-btn" data-act="other:1" aria-label="Weitere DM erhöhen">+</button></span></div>
      ${groups.map(g => this._renderWeapon(g, character)).join('')}</div>`;
  },

  _renderWeapon(group, character) {
    const item   = group.items.find(e => e.equipped);
    const select = `<select class="kb-select" data-kind="${group.id}" aria-label="${group.label}swaffe">
      <option value="">${item ? 'Keine Waffe' : `${group.label}: Waffe wählen`}</option>
      ${group.items.map(e => `<option value="${this._esc(this._key(e))}"${e === item ? ' selected' : ''}>${this._esc(e.name || '–')}</option>`).join('')}</select>`;
    if (!item) return `<div class="gb-weapon">${select}</div>`;

    const key    = this._esc(this._key(item));
    const parts  = this._attackParts(item, character);
    const fire   = group.id === 'ranged' ? this._fire(item) : { shots: 0, bonus: 0 };
    const mag    = parseInt(item.magazine) || 0;
    const ammo   = parseInt(item.ammo) || 0;
    const dmg    = ShipBattle._parseDamage(item.damage);
    const extra  = ShipBattle._sum(this._damageExtras(item, character));
    return `<div class="gb-weapon">
      <div class="gb-head">${select}<span class="gb-dm">DM ${this._fmt(ShipBattle._sum(parts))}</span></div>
      <div class="gb-parts">${parts.map(p => `<span>${this._esc(p[0])} <b>${this._fmt(p[1])}</b></span>`).join('')}
        ${item.skill ? '' : '<span>Kein Skill hinterlegt</span>'}
        ${item.range && group.id === 'ranged' ? `<span>Reichweite ${this._esc(item.range)}</span>` : ''}${item.traits ? `<span>${this._esc(item.traits)}</span>` : ''}</div>
      <div class="gb-row">
        ${fire.auto ? `<button class="gb-btn${this._burst ? '' : ' active'}" data-act="burst:0" aria-pressed="${!this._burst}">Einzel</button>
        <button class="gb-btn${this._burst ? ' active' : ''}" data-act="burst:1" aria-pressed="${this._burst}">Feuerstoß ${fire.auto}</button>` : ''}
        <button class="gb-btn gb-btn-primary" data-act="attack:${key}"${mag && ammo < fire.shots ? ' disabled' : ''}>Angriff würfeln</button>
        <button class="gb-btn" data-act="damage:${key}"${dmg ? '' : ' disabled'}>Schaden ${this._esc(item.damage || '–')}${dmg && extra ? ` ${this._fmt(extra)}` : ''}</button>
      </div>
      ${this._renderRoll(this._key(item))}
      ${group.id === 'ranged' ? this._renderAmmo(item, key, ammo, mag) : ''}
    </div>`;
  },

  _renderAmmo(item, key, ammo, mag) {
    const reserve = parseInt(item.reserveMags) || 0;
    return `<div class="gb-row kb-ammo">
      <span class="gb-step"><span>Munition</span>
        <button class="gb-btn" data-act="ammo:${key}:-1" aria-label="Munition verringern"${ammo <= 0 ? ' disabled' : ''}>−</button>
        <b>${ammo}</b><small>/ ${mag || '∞'}</small>
        <button class="gb-btn" data-act="ammo:${key}:1" aria-label="Munition erhöhen"${mag && ammo >= mag ? ' disabled' : ''}>+</button></span>
      <button class="gb-btn" data-act="reload:${key}"${reserve <= 0 || !mag ? ' disabled' : ''}>Nachladen (${reserve} in Reserve)</button></div>`;
  },

  // ── Strahlung + Helden XP ────────────────────────────────────────────────

  _radLevel(dose) {
    if (dose > 800) return { cls: 'rad-red',    end: 4, label: 'END dauerhaft −4' };
    if (dose > 500) return { cls: 'rad-red',    end: 3, label: 'END dauerhaft −3' };
    if (dose > 300) return { cls: 'rad-orange', end: 2, label: 'END dauerhaft −2' };
    if (dose > 150) return { cls: 'rad-yellow', end: 1, label: 'END dauerhaft −1' };
    return                 { cls: 'rad-green',  end: 0, label: 'keine Dauerfolgen' };
  },

  // Sofortige Wirkung einer einzelnen Dosis
  _radImmediate(dose) {
    if (dose > 800) return '8W6 Schaden, innere Blutungen';
    if (dose > 500) return '6W6 Schaden, Unfruchtbarkeit';
    if (dose > 300) return '4W6 Schaden, Haarausfall';
    if (dose > 150) return '2W6 Schaden';
    if (dose > 50)  return '1W6 Schaden, Übelkeit (−1 auf alle Proben bis zur Behandlung)';
    return 'keine Wirkung';
  },

  _renderExtras(character) {
    const dose  = typeof character.radiationDose === 'number' ? character.radiationDose : 0;
    const level = this._radLevel(dose);
    const xp    = typeof character.metadata?.heroXp === 'number' ? character.metadata.heroXp : 0;
    return `<div class="gb-panel kb-extra"><div class="gb-row kb-line">
        <h3 class="gb-title">Strahlung</h3>
        <span class="kb-rad ${level.cls}"><b>${dose}</b> Rad, ${level.label}</span>
        <button class="gb-btn" data-act="rad">Dosis eintragen</button></div></div>
      <div class="gb-panel kb-extra"><div class="gb-row kb-line">
        <h3 class="gb-title">Helden XP</h3>
        <span class="gb-step">
          <button class="gb-btn" data-act="xp:-1" aria-label="Helden XP verringern"${xp <= 0 ? ' disabled' : ''}>−</button>
          <b>${xp}</b>
          <button class="gb-btn" data-act="xp:1" aria-label="Helden XP erhöhen">+</button></span></div></div>`;
  },

  // ── Hauptrender ───────────────────────────────────────────────────────────

  render(character) {
    const [str, dex, end] = Object.keys(this._ATTRS).map(k => this._getAttr(character, k));
    const status = this._statusBanner(str, dex, end);
    const armors = this._armor(character);
    const init   = this._initiative(character);
    const [initLabel, initDm] = this._initAttr(character);

    return `<div class="gb-page kb-page">
      <div class="kb-init">
        <label class="kb-init-label" for="combatInitVal">Initiative</label>
        <input type="number" class="kb-init-val" id="combatInitVal" value="${init ?? ''}" placeholder="–">
        <button class="gb-btn gb-btn-primary" data-act="init-roll">Würfeln (${initLabel} ${this._fmt(initDm)})</button>
        <button class="gb-btn" data-act="init:-1" aria-label="Initiative verringern">−</button>
        <button class="gb-btn" data-act="init:1" aria-label="Initiative erhöhen">+</button>
        <span class="combat-status combat-status-${status.cls}">${status.text}</span>
      </div>
      <div class="kb-init">
        <button class="gb-btn" data-act="react">Reaktion</button>
        <span class="gb-hint" aria-live="polite">${this._reactions
          ? `<b>DM −${this._reactions}</b> auf alle Aktionen in deinem nächsten Zug`
          : 'Ausweichen oder Parieren: je DM −1 auf deine nächsten Aktionen'}</span>
        ${this._reactions ? '<button class="gb-btn" data-act="react-end">Zug beendet</button>' : ''}
      </div>
      <div class="gb">
        <div class="gb-col"><div class="gb-panel">
          <h3 class="gb-title">Zustand</h3>
          <div class="combat-attrs">
            ${this._attrCard('strength', str)}${this._attrCard('dexterity', dex)}${this._attrCard('endurance', end)}
          </div>
          <div class="kb-armor"><span class="kb-armor-val">${this._protection(character)}</span>
            <span><b>Schutz</b><br><span class="gb-hint">${armors.length
              ? armors.map(a => `${this._esc(a.name)} +${parseInt(a.protection) || 0}${a.rad ? ` (Rad ${this._esc(a.rad)})` : ''}`).join(', ')
              : 'Keine Rüstung angelegt'}</span></span></div>
          <div class="gb-row"><button class="gb-btn gb-btn-hit" data-act="wound">Treffer einstecken</button></div>
          ${this._renderFirstAid(character)}
        </div>${this._renderExtras(character)}</div>
        <div class="gb-col">${this._renderWeapons(character)}</div>
      </div>
      ${this._renderShipCombat(character)}
    </div>`;
  },

  // ── Schiffskampf ──────────────────────────────────────────────────────────

  _renderShipCombat(character) {
    const ship = ShipPage._ship(character);
    if (!ship) return '';

    const roles = (ship.crewRoles || {})[character.id]?.roles || [];
    if (!roles.length) return '';

    const hCur = parseInt(ship.hullCurrent)      ?? ship.hullMax ?? 0;
    const sCur = parseInt(ship.structureCurrent) ?? ship.structureMax ?? 0;
    const aCur = parseInt(ship.armor)            || 0;

    return `<div class="combat-col-span">
      <div class="ship-combat-section">
        <div class="ship-combat-header">
          <span class="ship-combat-icon">🚀</span>
          <span class="ship-combat-name">${this._esc(ship.name)}</span>
          <div class="ship-combat-status">
            <span class="${hCur === 0 ? 'scstat-red' : hCur < (ship.hullMax||0) ? 'scstat-yellow' : ''}">H: ${hCur}/${ship.hullMax||0}</span>
            <span class="${sCur === 0 ? 'scstat-red' : sCur < (ship.structureMax||0) ? 'scstat-yellow' : ''}">S: ${sCur}/${ship.structureMax||0}</span>
            <span>Pz: ${aCur}</span>
          </div>
          <button class="gb-btn" id="openShipBattleBtn" data-act="ship">Gefechtsstand</button>
        </div>
      </div>
    </div>`;
  },

  save(character) {
    // Werte werden sofort beim Ändern gespeichert
  },

  // ── Aktionen ─────────────────────────────────────────────────────────────

  _refresh() {
    if (App.currentPage !== 'combat') return;
    const act = document.activeElement?.closest?.('.kb-page [data-act]')?.dataset.act;
    App.renderCurrentPage();
    if (act) document.querySelector(`.kb-page [data-act="${CSS.escape(act)}"]`)?.focus({ preventScroll: true });
  },

  // Snapshot vor jeder Aktion, damit „Rückgängig“ genau einen Schritt zurückgeht
  _change(fn) {
    const char = window.currentCharacter;
    if (!char) return;
    App._takeSnapshot();
    fn(char);
    Storage.saveCharacter(char);
    this._refresh();
  },

  _changeItem(key, fn) {
    this._change(c => {
      const item = this._item(c, key);
      if (!item) return;
      fn(item);
      item.updatedAt = new Date().toISOString();
    });
  },

  _setAttr(character, key, value) {
    const max  = this._getAttr(character, key).max;
    const next = Math.max(0, Math.min(max, value));
    const old  = character.attributes[key];
    character.attributes[key] = { ...(typeof old === 'object' ? old : {}), value: max, current: next, dm: this._calcDM(next) };
  },

  _setInitiative(value) {
    this._change(c => { c.systemData = { ...c.systemData, initiative: value }; });
  },

  // Wechsel wie im Ausrüstungs-Tab: je Art ist höchstens eine Waffe aktiv
  _equip(kindId, key) {
    const kind = this._KINDS.find(k => k.id === kindId);
    const now  = new Date().toISOString();
    this._change(c => this._items(c).filter(kind.owns).forEach(e => {
      const on = this._key(e) === key;
      if (!!e.equipped !== on) { e.equipped = on; e.updatedAt = now; }
    }));
  },

  _run(action) {
    const char = window.currentCharacter;
    if (!char) return;
    // Der Gegenstands-Schlüssel darf selbst Doppelpunkte enthalten
    const name = action.split(':')[0], rest = action.slice(name.length + 1);
    const [a, b] = rest.split(':');
    switch (name) {
      case 'attr':      this._change(c => this._setAttr(c, a, this._getAttr(c, a).current + parseInt(b))); break;
      case 'wound':     this._showWound(); break;
      case 'init':      this._setInitiative((this._initiative(char) ?? 0) + parseInt(a)); break;
      case 'init-roll': {
        const dice = this._d6() + this._d6(), [label, dm] = this._initAttr(char);
        this._reactions = 0; // neuer Kampf
        this._setInitiative(dice + dm - ShipBattle._TARGET);
        App.showStatus(`Wurf ${dice}, ${label} ${this._fmt(dm)}, minus ${ShipBattle._TARGET}`, 'success');
        break;
      }
      case 'react':     this._reactions++; this._refresh(); break;
      case 'react-end': this._reactions = 0; this._refresh(); break;
      case 'other':     this._otherDm = Math.max(-20, Math.min(20, this._otherDm + parseInt(a))); this._refresh(); break;
      case 'burst':     this._burst = a === '1'; this._refresh(); break;
      case 'attack': {
        const item = this._item(char, rest);
        if (!item || this._roll?.rolling) break;
        const roll = this._rollDice(rest, 2, { dm: ShipBattle._sum(this._attackParts(item, char)), label: 'Angriff', attack: true });
        this._effect = { key: rest, value: roll.effect };
        if (item.type !== 'melee' && parseInt(item.ammo) > 0) {
          const shots = this._fire(item).shots;
          this._changeItem(rest, i => { i.ammo = Math.max(0, parseInt(i.ammo) - shots); });
        }
        this._animate(roll);
        break;
      }
      case 'damage': {
        const item = this._item(char, rest);
        const dmg  = ShipBattle._parseDamage(item?.damage);
        if (!dmg || this._roll?.rolling) break;
        const roll = this._rollDice(rest, dmg.count, { dm: dmg.mod, mult: dmg.mult, plus: this._damageExtras(item, char), label: 'Schaden' });
        this._effect = null; // gilt nur für einen Schadenswurf
        this._animate(roll);
        break;
      }
      case 'ammo': {
        const cut = rest.lastIndexOf(':'), delta = parseInt(rest.slice(cut + 1));
        this._changeItem(rest.slice(0, cut), i => {
          i.ammo = Math.max(0, Math.min(parseInt(i.magazine) || Infinity, (parseInt(i.ammo) || 0) + delta));
        });
        break;
      }
      case 'reload':
        this._changeItem(rest, i => {
          const reserve = parseInt(i.reserveMags) || 0;
          if (reserve <= 0) return;
          i.ammo = parseInt(i.magazine) || 0;
          i.reserveMags = reserve - 1;
        });
        break;
      case 'aid': {
        const time = window.prompt('Ingame-Datum / Uhrzeit:', char.activeJournalDate());
        if (time === null) break;
        this._change(c => { c.firstAidLog = [...(c.firstAidLog || []), { ts: Date.now(), inGameTime: time.trim() }]; });
        break;
      }
      case 'aid-del': this._change(c => { c.firstAidLog = (c.firstAidLog || []).filter((_, i) => i !== parseInt(a)); }); break;
      case 'xp':      this._change(c => { c.metadata.heroXp = Math.max(0, (c.metadata.heroXp || 0) + parseInt(a)); }); break;
      case 'rad':     this._showRadiation(); break;
      case 'equipment': App.switchPage('equipment'); break;
      case 'ship':
        ShipPage._activeTab = 'battle';
        App.switchPage('ship');
        break;
    }
  },

  // ── Dialoge ──────────────────────────────────────────────────────────────

  _showWound() {
    let target = null; // gewähltes Attribut für den Überschuss, null = Vorgabe
    const num  = (o, id) => Math.max(0, parseInt(o.querySelector(id).value) || 0);
    const calc = o => this._calcWound(window.currentCharacter, num(o, '#kbDamage'), num(o, '#kbAp'), target);
    const show = o => {
      const char = window.currentCharacter;
      const c    = calc(o);
      const row  = key => {
        const cur = this._getAttr(char, key).current;
        return `${this._ATTRS[key]} ${cur} → <b>${cur - c.loss[key]}</b>`;
      };
      const after = key => ({ current: this._getAttr(char, key).current - c.loss[key], max: this._getAttr(char, key).max });
      const state = this._statusBanner(after('strength'), after('dexterity'), after('endurance'));
      o.querySelector('.gb-calc').innerHTML = `${num(o, '#kbDamage')} Schaden − ${c.armor} Schutz = <b>${c.net}</b><br>
        ${row('endurance')}${c.rest ? `, ${row('strength')}, ${row('dexterity')}` : ''}<br>Danach: <b>${state.text}</b>`;
      const split = o.querySelector('.kb-split');
      split.hidden = !c.rest;
      split.querySelectorAll('[data-dlg]').forEach(b => {
        const on = b.dataset.dlg === c.target;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', on);
      });
    };
    ShipBattle._dialog('Treffer einstecken', `
      <div class="gb-fields gb-fields-2">
        <label>Schaden<input id="kbDamage" type="number" inputmode="numeric" min="0" placeholder="0"></label>
        <label>AP<input id="kbAp" type="number" inputmode="numeric" min="0" placeholder="0"></label>
      </div>
      <div class="gb-calc" aria-live="polite"></div>
      <div class="kb-split" hidden><span class="gb-hint">END ist aufgebraucht. Der Rest geht auf:</span>
        <div class="gb-row"><button class="gb-btn" data-dlg="strength">STR</button><button class="gb-btn" data-dlg="dexterity">DEX</button></div></div>
      <div class="traits-actions">
        <button class="btn-secondary" data-dlg="close">Abbrechen</button>
        <button class="btn-danger gb-btn-default" data-dlg="apply">Verbuchen</button>
      </div>`,
    (act, o) => {
      const c = calc(o);
      if (act !== 'apply') {
        target = act;
        show(o);
        return;
      }
      if (!num(o, '#kbDamage')) { o.querySelector('#kbDamage').focus(); return; }
      ShipBattle._closeDialog();
      if (!c.net) { App.showStatus('Die Rüstung hat alles abgefangen', 'success'); return; }
      this._change(ch => Object.entries(c.loss).forEach(([key, loss]) => {
        if (loss) this._setAttr(ch, key, this._getAttr(ch, key).current - loss);
      }));
    }, show);
  },

  _showRadiation() {
    const armor = Math.max(0, ...this._armor(window.currentCharacter).map(a => parseInt(a.rad) || 0));
    const num   = (o, id) => Math.max(0, parseInt(o.querySelector(id).value) || 0);
    const net   = o => Math.max(0, num(o, '#kbRad') - num(o, '#kbRadArmor'));
    ShipBattle._dialog('Strahlungsdosis', `
      <div class="gb-fields gb-fields-2">
        <label>Neue Dosis (Rad)<input id="kbRad" type="number" inputmode="numeric" min="0" placeholder="0"></label>
        <label>Schutz (Rad)<input id="kbRadArmor" type="number" inputmode="numeric" min="0" value="${armor}"></label>
      </div>
      <div class="gb-calc" aria-live="polite"></div>
      <div class="traits-actions">
        <button class="btn-secondary" data-dlg="reset">Auf 0 setzen</button>
        <button class="btn-secondary" data-dlg="close">Abbrechen</button>
        <button class="btn-primary gb-btn-default" data-dlg="add">Hinzufügen</button>
      </div>`,
    (act, o) => {
      const val = net(o);
      if (act === 'add' && !num(o, '#kbRad')) { o.querySelector('#kbRad').focus(); return; }
      if (act === 'reset' && !confirm('Strahlungsdosis wirklich auf 0 zurücksetzen?')) return;
      ShipBattle._closeDialog();
      if (act === 'add' && !val) { App.showStatus('Der Schutz hat alles abgefangen', 'success'); return; }
      this._change(c => { c.radiationDose = act === 'reset' ? 0 : (c.radiationDose || 0) + val; });
    },
    o => {
      const old  = window.currentCharacter.radiationDose || 0, dose = net(o);
      const more = this._radLevel(old + dose).end - this._radLevel(old).end;
      o.querySelector('.gb-calc').innerHTML = `Dosis ${old} → <b>${old + dose}</b> Rad<br>Sofort: ${this._radImmediate(dose)}
        ${more ? `<br>Dauerhaft: END −${more}. Trage das im Reiter Attribute beim Wert ein.` : ''}`;
    });
  },

  // ── Listener ─────────────────────────────────────────────────────────────

  attachListeners() {
    const root = document.querySelector('#combat-page .kb-page');
    if (!root) return;
    root.addEventListener('click', e => {
      const el = e.target.closest('[data-act]');
      if (el && !el.disabled) this._run(el.dataset.act);
    });
    root.querySelectorAll('.kb-select').forEach(sel =>
      sel.addEventListener('change', () => this._equip(sel.dataset.kind, sel.value)));
    document.getElementById('combatInitVal')?.addEventListener('change', e => {
      const v = parseInt(e.target.value);
      this._setInitiative(isNaN(v) ? null : v);
    });
  },
};

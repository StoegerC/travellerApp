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
  _mode: 'single', // flüchtig: single | burst | full
  _mods: null,     // flüchtig: Umstände beim Fernkampf, siehe _freshMods
  _volley: null,   // { key, shots: [{ dice, dm, total, effect, damage }] } der letzten Vollautomatik
  _charId: null,   // zu wem die flüchtigen Werte gehören
  _effect: null,   // { key, value } des letzten Angriffs, geht in den nächsten Schadenswurf

  _RANGES: [
    { id: 'short',   label: 'Kurz',   dm: 1,  factor: 0.25 },
    { id: 'normal',  label: 'Normal', dm: 0,  factor: 1 },
    { id: 'long',    label: 'Lang',   dm: -2, factor: 2 },
    { id: 'extreme', label: 'Extrem', dm: -4, factor: 4 },
  ],
  _MAX_AIM: 6,
  _MEDIKITS: [['TL8', 0], ['TL10', 1], ['TL12', 2], ['TL14', 3]],

  _freshMods() { return { range: 'normal', aim: 0, laser: false, cover: false, prone: false, fast: 0 }; },

  // Flüchtige Werte gehören zu einem Charakter und gelten nach einem Wechsel nicht weiter
  _resetFor(character) {
    if (this._charId === character.id && this._mods) return;
    Object.assign(this, { _charId: character.id, _mods: this._freshMods(), _mode: 'single', _volley: null,
      _otherDm: 0, _reactions: 0, _effect: null, _roll: null });
  },

  _renderRoll(key) {
    // Vollautomatik zeigt nach dem Rollen die Liste der Angriffe statt einer Summe
    return this._roll?.volley && !this._roll.rolling ? '' : ShipBattle._renderRoll.call(this, key);
  },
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
    if (item.type !== 'melee') parts.push(...this._rangedParts(item));
    const bulky = this._bulkyDm(item, character);
    if (bulky) parts.push(['Bulky', bulky]);
    const load = Encumbrance.dm(character);
    if (load) parts.push(['Traglast', load]);
    if (this._reactions) parts.push(['Reaktionen', -this._reactions]);
    if (this._otherDm) parts.push(['Weitere', this._otherDm]);
    return parts;
  },

  // Umstände beim Fernkampf. Automatikfeuer verliert den Bonus fürs Zielen.
  _rangedParts(item) {
    const m = this._mods, range = this._RANGES.find(r => r.id === m.range);
    const aim = this._fire(item).mode === 'single' ? m.aim : 0;
    return [[range.label, range.dm], ['Zielen', aim], ['Laser', aim && m.laser ? 1 : 0], ['Deckung', m.cover ? -2 : 0],
      ['Liegend', m.prone ? -1 : 0], ['Schnell', -m.fast]].filter(p => p[1]);
  },

  _armor(character) {
    return this._items(character).filter(e => e.type === 'armor' && e.equipped);
  },
  _protection(character) {
    return this._armor(character).reduce((sum, a) => sum + (parseInt(a.protection) || 0), 0);
  },

  // Munition, Schadensbonus und Zahl der Angriffe; Feuerstoß und Vollautomatik nur mit Auto-Merkmal
  _fire(item) {
    const auto = this._parseAuto(item.traits), mode = auto ? this._mode : 'single';
    return { auto, mode, shots: { single: 1, burst: auto, full: auto * 3 }[mode],
      bonus: mode === 'burst' ? auto : 0, attacks: mode === 'full' ? auto : 1 };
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
    const used    = character.systemData?.firstAidUsed && this._wounds(character).length;

    const entries = log.slice().reverse().map((entry, i) => {
      const realIdx = log.length - 1 - i;
      return `<div class="combat-fa-entry">
        <span class="combat-fa-label">${this._esc(entry.inGameTime || '–')}${entry.healed ? `, ${this._healText(entry.healed)}` : ''}</span>
        <button class="combat-fa-del" data-act="aid-del:${realIdx}" aria-label="Eintrag löschen">✕</button>
      </div>`;
    }).join('');

    return `<div class="combat-fa">
      <button data-act="aid" class="combat-fa-btn">＋ Erste Hilfe</button>
      ${used ? `<div class="combat-fa-warn">⚠ Diese Verletzung wurde schon mit Erster Hilfe versorgt</div>` : ''}
      ${entries ? `<div class="combat-fa-log">${entries}</div>` : ''}
    </div>`;
  },

  // Verletzte körperliche Attribute: [Schlüssel, fehlende Punkte]
  _wounds(character) {
    return Object.keys(this._ATTRS)
      .map(key => { const a = this._getAttr(character, key); return [key, a.max - a.current]; })
      .filter(w => w[1] > 0);
  },
  _healText(healed) {
    return Object.entries(healed).filter(h => h[1] && this._ATTRS[h[0]]).map(([key, n]) => `${this._ATTRS[key]} +${parseInt(n) || 0}`).join(', ') || 'keine Heilung';
  },

  // Medic + EDU, ohne das Medikit
  _medicParts(character) {
    return [...TravellerSkills.dmParts(character, 'Medic'), ['EDU', this._getAttr(character, 'education').dm],
      ...(this._reactions ? [['Reaktionen', -this._reactions]] : [])];
  },
  // Bestes Medikit in der Ausrüstung als Vorgabe
  _medikitDm(character) {
    const tls = this._items(character).filter(e => /medi[\s-]?kit/i.test(e.name || '')).map(e => parseInt(e.tl) || 0);
    const tl  = Math.max(0, ...tls);
    return tl >= 14 ? 3 : tl >= 12 ? 2 : tl >= 10 ? 1 : 0;
  },

  // Vorschlag: zuerst STR/DEX von 0 weg (bewusstlos), dann immer der größte Verlust
  _spreadHeal(character, points) {
    const left = Object.fromEntries(this._wounds(character)), heal = {};
    for (; points > 0; points--) {
      const open = Object.keys(left).filter(k => left[k] > 0);
      if (!open.length) break;
      const down = open.find(k => k !== 'endurance' && !heal[k] && !this._getAttr(character, k).current);
      const key  = down || open.reduce((a, b) => (left[b] > left[a] ? b : a));
      heal[key] = (heal[key] || 0) + 1;
      left[key]--;
    }
    return heal;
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

  _partsHtml(parts) { return parts.map(p => `<span>${this._esc(p[0])} <b>${this._fmt(p[1])}</b></span>`).join(''); },

  _renderMods(item, fire) {
    const m      = this._mods;
    const metres = parseInt(String(item.range || '').match(/^\s*(\d+)\s*m?\s*$/i)?.[1]) || 0;
    const range  = this._RANGES.find(r => r.id === m.range);
    const auto   = fire.mode !== 'single';
    const scope  = /\bscope\b/i.test(item.traits || '') && !auto;
    const far    = m.range !== 'extreme' && metres * range.factor > 100 && !(scope && m.aim);
    const toggle = (key, label) =>
      `<button class="gb-btn${m[key] ? ' active' : ''}" data-act="mod:${key}" aria-pressed="${m[key]}">${label}</button>`;
    const step   = (key, label, value, max, off) => `<span class="gb-step"><span>${label}</span>
      <button class="gb-btn" data-act="mod:${key}:-1" aria-label="${label} verringern"${off || m[key] <= 0 ? ' disabled' : ''}>−</button>
      <b>${value}</b>
      <button class="gb-btn" data-act="mod:${key}:1" aria-label="${label} erhöhen"${off || m[key] >= max ? ' disabled' : ''}>+</button></span>`;
    return `<div class="gb-ranges kb-ranges" role="group" aria-label="Entfernung">${this._RANGES.map(r =>
        `<button class="gb-range${r === range ? ' active' : ''}" data-act="range:${r.id}" aria-pressed="${r === range}">${r.label} ${this._fmt(r.dm)}${
          metres ? `<small>bis ${Math.floor(metres * r.factor)} m</small>` : ''}</button>`).join('')}</div>
      ${far ? `<p class="gb-hint">Über 100 m zählt als Extrem${scope ? ', außer du zielst vorher (Scope)' : ''}.</p>` : ''}
      <div class="gb-row kb-mods">
        ${step('aim', 'Zielen', this._fmt(auto ? 0 : m.aim), this._MAX_AIM, auto)}
        <button class="gb-btn${m.laser ? ' active' : ''}" data-act="mod:laser" aria-pressed="${m.laser}">Laservisier</button>
        ${toggle('cover', 'Deckung −2')}${toggle('prone', 'Ziel liegt −1')}
        ${step('fast', 'Ziel bewegt sich', `${m.fast * 10} m`, 20)}
      </div>`;
  },

  _renderVolley(item, character) {
    if (this._volley?.key !== this._key(item) || (this._roll?.volley && this._roll.rolling)) return '';
    const dmg = ShipBattle._parseDamage(item.damage);
    return `<ol class="kb-volley" aria-label="Angriffe der Vollautomatik">${this._volley.shots.map((s, i) => `<li>
      <span>${i + 1}. <b>${s.total}</b>, Effekt ${this._fmt(s.effect)}</span>
      <button class="gb-btn" data-act="volley:${i}"${dmg ? '' : ' disabled'}>${s.damage === undefined
        ? `Schaden ${this._esc(item.damage || '–')}${s.effect > 0 ? ` ${this._fmt(s.effect)}` : ''}` : `Schaden: ${s.damage}`}</button></li>`).join('')}</ol>`;
  },

  _renderWeapon(group, character) {
    const item   = group.items.find(e => e.equipped);
    const select = `<select class="kb-select" data-kind="${group.id}" aria-label="${group.label}swaffe">
      <option value="">${item ? 'Keine Waffe' : `${group.label}: Waffe wählen`}</option>
      ${group.items.map(e => `<option value="${this._esc(this._key(e))}"${e === item ? ' selected' : ''}>${this._esc(e.name || '–')}${Encumbrance.locationOf(e) === 'body' ? '' : ` (${Encumbrance.LOCATIONS[e.location]})`}</option>`).join('')}</select>`;
    if (!item) return `<div class="gb-weapon">${select}</div>`;

    const key    = this._esc(this._key(item));
    const parts  = this._attackParts(item, character);
    const fire   = group.id === 'ranged' ? this._fire(item) : { shots: 0, attacks: 1 };
    const mode   = (id, label) => `<button class="gb-btn${fire.mode === id ? ' active' : ''}" data-act="mode:${id}" aria-pressed="${fire.mode === id}">${label}</button>`;
    const mag    = parseInt(item.magazine) || 0;
    const ammo   = parseInt(item.ammo) || 0;
    const dmg    = ShipBattle._parseDamage(item.damage);
    const extra  = ShipBattle._sum(this._damageExtras(item, character));
    return `<div class="gb-weapon">
      <div class="gb-head">${select}<span class="gb-dm">DM ${this._fmt(ShipBattle._sum(parts))}</span></div>
      <div class="gb-parts">${this._partsHtml(parts)}
        ${item.skill ? '' : '<span>Kein Skill hinterlegt</span>'}
        ${item.range && group.id === 'ranged' ? `<span>Reichweite ${this._esc(item.range)}</span>` : ''}${item.traits ? `<span>${this._esc(item.traits)}</span>` : ''}</div>
      ${group.id === 'ranged' ? this._renderMods(item, fire) : ''}
      ${fire.auto ? `<div class="gb-row">${mode('single', 'Einzel')}${mode('burst', `Feuerstoß ${fire.auto}`)}${mode('full', 'Vollauto')}
        <span class="gb-hint">${fire.attacks > 1 ? `${fire.attacks} Angriffe, ` : ''}${fire.shots} Schuss</span></div>` : ''}
      <div class="gb-row">
        <button class="gb-btn gb-btn-primary" data-act="attack:${key}"${mag && ammo < fire.shots ? ' disabled' : ''}>${fire.attacks > 1 ? `${fire.attacks} Angriffe` : 'Angriff'} würfeln</button>
        ${fire.attacks > 1 ? '' : `<button class="gb-btn" data-act="damage:${key}"${dmg ? '' : ' disabled'}>Schaden ${this._esc(item.damage || '–')}${dmg && extra ? ` ${this._fmt(extra)}` : ''}</button>`}
      </div>
      ${fire.attacks > 1 ? this._renderVolley(item, character) : ''}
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
    this._resetFor(character);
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
      if (!!e.equipped === on) return;
      e.equipped  = on;
      e.updatedAt = now;
      if (on && e.location) e.location = 'body'; // wer sie benutzt, hat sie dabei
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
      case 'mode':
        this._mode = a;
        if (a !== 'single') this._mods.aim = 0;
        this._volley = null;
        this._refresh();
        break;
      case 'range':     this._mods.range = a; this._refresh(); break;
      case 'mod':
        this._mods[a] = b ? Math.max(0, this._mods[a] + parseInt(b)) : !this._mods[a];
        this._refresh();
        break;
      case 'attack': {
        const item = this._item(char, rest);
        if (!item || this._roll?.rolling) break;
        const fire = item.type === 'melee' ? { attacks: 1 } : this._fire(item);
        const opts = { dm: ShipBattle._sum(this._attackParts(item, char)), label: 'Angriff', attack: true };
        let roll   = this._rollDice(rest, 2, opts);
        this._volley = null;
        if (fire.attacks > 1) {
          const shots = [roll, ...Array.from({ length: fire.attacks - 1 }, () => this._rollDice(rest, 2, opts))];
          this._volley = { key: rest, shots };
          roll = { ...roll, dice: shots.flatMap(s => s.dice), volley: true };
        }
        this._effect = roll.volley ? null : { key: rest, value: roll.effect };
        this._mods.aim = 0; // gilt nur für den nächsten Angriff
        if (item.type !== 'melee' && parseInt(item.ammo) > 0) {
          const shots = fire.shots;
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
      case 'volley': {
        const shot = this._volley?.shots[parseInt(a)], item = shot && this._item(char, this._volley.key);
        const dmg  = ShipBattle._parseDamage(item?.damage);
        if (!dmg || this._roll?.rolling) break;
        const plus = [['Effekt', Math.max(0, shot.effect)]].filter(p => p[1]);
        const roll = this._rollDice(this._volley.key, dmg.count, { dm: dmg.mod, mult: dmg.mult, plus, label: `Schaden, Angriff ${parseInt(a) + 1}` });
        shot.damage = roll.total;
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
      case 'aid':     this._showFirstAid(); break;
      case 'aid-del':
        this._change(c => {
          const log = c.firstAidLog || [];
          if (parseInt(a) === log.length - 1) c.systemData = { ...c.systemData, firstAidUsed: false };
          c.firstAidLog = log.filter((_, i) => i !== parseInt(a));
        });
        break;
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
      this._change(ch => {
        ch.systemData = { ...ch.systemData, firstAidUsed: false }; // neue Verletzung
        Object.entries(c.loss).forEach(([key, loss]) => {
          if (loss) this._setAttr(ch, key, this._getAttr(ch, key).current - loss);
        });
      });
    }, show);
  },

  // Probe und Heilung in einem Dialog. Behandelt ein Mitspieler, trägt man nur seinen Effekt ein.
  _showFirstAid() {
    const char   = window.currentCharacter;
    const parts  = this._medicParts(char);
    const wounds = this._wounds(char);
    let kit = this._medikitDm(char), heal = {}, lastEffect = '';
    const effect = o => parseInt(o.querySelector('#kbAidEffect')?.value);
    const points = o => (effect(o) >= 0 ? Math.max(1, effect(o)) : 0);
    const spent  = () => Object.values(heal).reduce((s, n) => s + n, 0);
    const show = o => {
      o.querySelector('.kb-aid-parts').innerHTML = this._partsHtml([...parts, ['Medikit', kit]]);
      o.querySelectorAll('[data-dlg^="kit:"]').forEach(b => {
        const on = b.dataset.dlg === `kit:${kit}`;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', on);
      });
      if (!wounds.length) return;
      const value = o.querySelector('#kbAidEffect').value;
      if (value !== lastEffect) { lastEffect = value; heal = this._spreadHeal(char, points(o)); }
      const left = points(o) - spent();
      wounds.forEach(([key, loss]) => {
        const n = heal[key] || 0, cur = this._getAttr(char, key).current;
        o.querySelector(`[data-heal="${key}"]`).innerHTML = `${cur} → <b>${cur + n}</b>`;
        o.querySelector(`[data-dlg="heal:${key}:-1"]`).disabled = n <= 0;
        o.querySelector(`[data-dlg="heal:${key}:1"]`).disabled = left <= 0 || n >= loss;
      });
      const room = wounds.reduce((s, [key, loss]) => s + loss - (heal[key] || 0), 0);
      o.querySelector('.kb-aid-left').textContent = isNaN(effect(o)) ? 'Würfle oder trage den Effekt ein.'
        : effect(o) < 0 ? 'Keine Heilung. Ein neuer Versuch ist möglich.'
        : left > 0 && room ? `Noch ${left} von ${points(o)} Punkten zu verteilen.` : `Heilt ${spent()} ${spent() === 1 ? 'Punkt' : 'Punkte'}.`;
      o.querySelector('[data-dlg="apply"]').disabled = !spent();
    };
    ShipBattle._dialog('Erste Hilfe', `
      <p class="gb-hint">Innerhalb einer Minute nach der Verletzung, nur einmal erfolgreich.${wounds.length ? ' Behandelt dich jemand anderes, trage den Effekt seiner Probe ein.' : ''}</p>
      <div class="gb-parts kb-aid-parts"></div>
      <div class="gb-row kb-aid-kits" role="group" aria-label="Medikit">${this._MEDIKITS.map(([tl, dm]) =>
        `<button class="gb-btn" data-dlg="kit:${dm}">${tl} ${this._fmt(dm)}</button>`).join('')}</div>
      <div class="gb-row"><button class="gb-btn gb-btn-primary" data-dlg="roll">Medic würfeln</button>
        <div class="gb-roll" aria-live="polite"></div></div>
      ${wounds.length ? `<div class="gb-fields gb-fields-2">
        <label>Effekt der Probe<input id="kbAidEffect" type="number" placeholder="–"></label>
        <label>Ingame-Zeit<input id="kbAidTime" type="text" value="${this._esc(char.activeJournalDate())}"></label>
      </div>
      ${wounds.map(([key]) => `<div class="kb-heal"><b>${this._ATTRS[key]}</b><span data-heal="${key}"></span>
        <button class="gb-btn" data-dlg="heal:${key}:-1" aria-label="${this._ATTRS[key]} weniger heilen">−</button>
        <button class="gb-btn" data-dlg="heal:${key}:1" aria-label="${this._ATTRS[key]} mehr heilen">+</button></div>`).join('')}
      <p class="gb-hint kb-aid-left" aria-live="polite"></p>`
      : '<p class="gb-hint">Du bist nicht verletzt. Behandelst du jemand anderen, sag ihm den Effekt deiner Probe.</p>'}
      <div class="traits-actions">
        <button class="btn-secondary" data-dlg="close">${wounds.length ? 'Abbrechen' : 'Schließen'}</button>
        ${wounds.length ? '<button class="btn-primary gb-btn-default" data-dlg="apply">Heilung verbuchen</button>' : ''}
      </div>`,
    (act, o) => {
      const [name, a, b] = act.split(':');
      if (name === 'kit')  { kit = parseInt(a); show(o); return; }
      if (name === 'heal') { heal[a] = (heal[a] || 0) + parseInt(b); show(o); return; }
      if (name === 'roll') {
        const r = this._rollDice('aid', 2, { dm: ShipBattle._sum(parts) + kit, attack: true });
        o.querySelector('.gb-roll').innerHTML = `${r.dice.map(d => `<span class="die-chip">${d}</span>`).join('')}
          <span>${this._fmt(r.dm)}</span><strong>= ${r.total}</strong><span class="gb-hint">Effekt ${this._fmt(r.effect)}</span>`;
        if (wounds.length) { o.querySelector('#kbAidEffect').value = r.effect; lastEffect = null; }
        show(o);
        return;
      }
      if (!spent()) return;
      const healed = { ...heal }, entry = { ts: Date.now(), inGameTime: o.querySelector('#kbAidTime').value.trim(), effect: effect(o), healed };
      ShipBattle._closeDialog();
      this._change(c => {
        Object.entries(healed).forEach(([key, n]) => this._setAttr(c, key, this._getAttr(c, key).current + n));
        c.firstAidLog = [...(c.firstAidLog || []), entry];
        c.systemData  = { ...c.systemData, firstAidUsed: true };
      });
    }, show);
    // Nicht ins Zahlenfeld: am Tablet ginge sonst sofort die Tastatur auf
    document.querySelector('.gb-dialog [data-dlg="roll"]')?.focus();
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

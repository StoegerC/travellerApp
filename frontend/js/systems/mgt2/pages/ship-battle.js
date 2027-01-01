/**
 * Gefechtsstand – Sub-Tab der Schiff-Seite für den Raumkampf (nur die eigene
 * Seite: Gegner führt der Spielleiter, Würfe werden nicht bewertet).
 *
 * Arbeitet auf denselben Feldern wie Status/Krit. Treffer/Bewaffnung
 * (hullCurrent, critHits, weapons[]), eigene Daten liegen in ship.battle:
 *   turn       { id, round, phase } | fehlt = kein Gefecht
 *   range      0–6, rangeDm number[7] | fehlt = Vorgabe
 *   thrustMove, thrustEvade, aidDm, leadDm, ewDm   gelten für die laufende Runde
 *   sensorLock boolean, repair { [System]: { level, rounds, last } }
 * ship.salvos[] sind Raketen im Flug (impact = Runde des Einschlags),
 * ship.battleLog[] das Protokoll; beide tragen die battleId aus turn.id.
 * Jeder Schlüssel wird beim Abgleich einzeln gemerged (SyncMerge.stampShip),
 * darum können mehrere Spieler gleichzeitig ihre Station bedienen.
 */
const ShipBattle = {
  _RANGES: ['Anliegend', 'Nah', 'Kurz', 'Mittel', 'Weit', 'Sehr weit', 'Entfernt'],
  // Vorgabe nach Explorer's Edition S. 53, im Tab anpassbar
  _RANGE_DM: [0, 0, 1, 0, -2, -4, -6],
  // Flugzeit von Raketen in Runden je Entfernung, noch nicht mit dem Regelbuch abgeglichen
  _FLIGHT: [1, 1, 1, 1, 2, 4, 8],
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

  _PHASES: ['Manöver', 'Angriff', 'Aktionen'],
  _STATIONS: [
    { id: 'pilot',   label: 'Pilot',     roles: ['Pilot', 'Co-Pilot'], phase: 0 },
    { id: 'gunner',  label: 'Schütze',   roles: ['Schütze'],           phase: 1 },
    { id: 'engineer', label: 'Ingenieur', roles: ['Ingenieur'],        phase: 2 },
    { id: 'sensors', label: 'Sensoren',  roles: ['Sensor-Operator'],   phase: 2 },
    { id: 'captain', label: 'Kapitän',   roles: ['Kapitän'],           phase: 2 },
  ],
  _ROUND_KEYS: ['thrustMove', 'thrustEvade', 'aidDm', 'leadDm', 'ewDm'],
  _POLL_MS: 4000,
  _TARGET: 8,         // Zielwert einer normalen Probe, Effekt = Ergebnis − 8
  _LOCK_DM: 2,        // Sensor Lock

  _station: null,     // gerade angezeigte Station (nur dieses Gerät)
  _seenTurn: null,    // zuletzt gerenderte Runde/Phase, erkennt Wechsel
  _pollTimer: null,
  _otherDm: 0,        // flüchtig: sonstige Umstände
  _bonusDie: false,   // flüchtig: Zusatzwürfel
  _effect: null,      // { key, value } des letzten Angriffs, geht in den nächsten Schadenswurf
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

  _isLauncher(w) { return /rakete|missile|torpedo/i.test(`${w.name || ''} ${w.traits || ''}`); },
  _hasMag(w) { return w.ammoMax != null && w.ammoMax !== ''; },

  // Protokoll/Salven des laufenden Gefechts
  _current(ship, list) {
    const id = ship.battle?.turn?.id || '';
    return ship.battle?.turn ? (ship[list] || []).filter(e => !e._deleted && (e.battleId || '') === id) : [];
  },

  _attackParts(ship, w, char) {
    const skillName = ['bay', 'spinal'].includes(w.type) ? 'Gunner: Capital' : 'Gunner: Turret';
    const parts = [
      ...TravellerSkills.dmParts(char, skillName),
      this._attrPart(char, 'dexterity'),
    ];
    if (parseInt(w.dm)) parts.push(['Waffe', parseInt(w.dm)]);
    // Waffen mit Reichweite „Spezial“ (z.B. Raketen) kennen keinen Entfernungs-DM
    if (!this._isLauncher(w) && !/spe[zc]ial/i.test(w.range || '')) parts.push(['Entfernung', this._rangeDm(ship)[this._range(ship)]]);
    if (this._val(ship, 'aidDm'))  parts.push(['Pilot', this._val(ship, 'aidDm')]);
    if (this._val(ship, 'leadDm')) parts.push(['Führung', this._val(ship, 'leadDm')]);
    if (ship.battle?.sensorLock)   parts.push(['Sensor Lock', this._LOCK_DM]);
    if (this._otherDm) parts.push(['Weitere', this._otherDm]);
    return parts;
  },

  _val(ship, key) { return ship.battle?.[key] || 0; },
  _sum(parts) { return parts.reduce((s, p) => s + p[1], 0); },

  // Effekt des letzten Angriffs mit dieser Waffe. Ein Fehlschlag zieht nichts ab:
  // dann trifft der Angriff nur, wenn der Spielleiter ihn leichter macht.
  _effectPart(key) {
    return this._effect?.key === key && !this._roll?.rolling ? [['Effekt', Math.max(0, this._effect.value)]] : [];
  },

  _attrPart(char, key) { return [Mgt2System.characteristicLabels[key], CombatPage._getAttr(char, key).dm]; },

  // Schub aus dem Freitext „M-Antrieb“ („2G“, „Thrust 4“); null = unbekannt
  _thrust(ship) {
    const m = String(ship.mDrive || '').match(/\d+/);
    return m ? parseInt(m[0]) : null;
  },

  _checks(ship, char) {
    const tons  = parseFloat(ship.tonnage) || 0;
    const pilot = tons > 5000 ? 'Pilot: Capital Ships' : tons && tons < 100 ? 'Pilot: Small Craft' : 'Pilot: Spacecraft';
    const ew    = this._val(ship, 'ewDm');
    return {
      pilot:      { label: 'Pilotenprobe', parts: [...TravellerSkills.dmParts(char, pilot), this._attrPart(char, 'dexterity')] },
      sensors:    { label: 'Sensorprobe',  parts: [...TravellerSkills.dmParts(char, 'Electronics: Sensors'), this._attrPart(char, 'intelligence'), ...(ew ? [['EW', ew]] : [])] },
      tactics:    { label: 'Taktikprobe',  parts: [...TravellerSkills.dmParts(char, 'Tactics: Naval'), this._attrPart(char, 'intelligence')] },
      leadership: { label: 'Führungsprobe', parts: [...TravellerSkills.dmParts(char, 'Leadership'), this._attrPart(char, 'socialStatus')] },
    };
  },

  // Engineer + INT oder EDU, minus Schwere, +1 je weiterer Runde am selben Schaden.
  // Für Systeme ohne eigene Spezialisierung zählt die beste vorhandene.
  _ENGINEER: {
    'm-drive': 'Engineer: M-Drive', 'j-drive': 'Engineer: J-Drive',
    'power-plant': 'Engineer: Power Plant', crew: 'Engineer: Life Support',
  },
  _repairCheck(ship, char, key) {
    const skill  = this._ENGINEER[key] || Object.values(this._ENGINEER)
      .reduce((a, b) => TravellerSkills.dm(char, b) > TravellerSkills.dm(char, a) ? b : a);
    const int    = this._attrPart(char, 'intelligence'), edu = this._attrPart(char, 'education');
    const worked = this._repairRounds(ship, key);
    return { label: 'Reparatur', parts: [
      ...TravellerSkills.dmParts(char, skill), int[1] > edu[1] ? int : edu,
      ['Schwere', -this._critLevel(ship, key)], ...(worked ? [['Vorarbeit', worked]] : []),
    ] };
  },

  // Runden, in denen schon an diesem Schaden gearbeitet wurde. Ein neuer Treffer
  // auf das System ändert die Stufe, dann beginnt die Arbeit von vorn.
  _repairRounds(ship, key) {
    const r = ship.battle?.repair?.[key], turn = ship.battle?.turn;
    if (!r || r.level !== this._critLevel(ship, key)) return 0;
    return r.rounds - (turn && r.last === turn.round ? 1 : 0);
  },

  _countRepair(ship, key) {
    const entry = { level: this._critLevel(ship, key), rounds: this._repairRounds(ship, key) + 1, last: ship.battle?.turn?.round ?? null };
    ship.battle = { ...ship.battle, repair: { ...ship.battle?.repair, [key]: entry } };
  },

  _myRoles(ship, char) { return ship.crewRoles?.[char.id]?.roles || []; },

  isActive(char) {
    const ship = char && ShipPage._ship(char);
    return !!ship?.battle?.turn;
  },

  // Beim Phasenwechsel zur eigenen Station springen, die jetzt dran ist;
  // sonst die gewählte behalten.
  _pickStation(ship, char) {
    const mine = this._STATIONS.filter(s => s.roles.some(r => this._myRoles(ship, char).includes(r)));
    const turn = ship.battle?.turn;
    const seen = turn ? `${ship.id}|${turn.round}|${turn.phase}` : ship.id;
    if (seen !== this._seenTurn) {
      this._seenTurn = seen;
      const due = turn && mine.find(s => s.phase === turn.phase);
      if (due) this._station = due.id;
    }
    if (!this._station) this._station = (mine[0] || this._STATIONS[1]).id;
    return this._station;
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
    return `<div class="gb-page">${this._renderTurn(ship)}<div class="gb">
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
        ${this._renderSalvos(ship)}
        <div class="gb-panel">${this._renderStations(ship, char)}</div>
      </div>
    </div>${this._renderLog(ship)}</div>`;
  },

  _renderSalvos(ship) {
    const salvos = this._current(ship, 'salvos').sort((a, b) => a.impact - b.impact);
    if (!salvos.length) return '';
    return `<div class="gb-panel"><h3 class="gb-title">Raketen im Flug</h3>${salvos.map(s => {
      const left = s.impact - ship.battle.turn.round;
      const w    = this._weapon(ship, s.weaponId);
      const id   = this._esc(s.id);
      return `<div class="gb-weapon${left <= 0 ? ' gb-impact' : ''}">
        <div class="gb-head"><h4>${s.count} × ${this._esc(s.name)}</h4>
          <b class="gb-eta">${left <= 0 ? 'Einschlag jetzt' : left === 1 ? 'Einschlag nächste Runde' : `Einschlag in ${left} Runden`}</b></div>
        <div class="gb-row">
          ${left <= 0 && w ? `<button class="gb-btn gb-btn-primary" data-act="salvo-attack:${id}">Angriff würfeln</button>
            <button class="gb-btn" data-act="salvo-damage:${id}"${this._parseDamage(w.damage) ? '' : ' disabled'}>Schaden ${this._esc(w.damage || '–')}</button>` : ''}
          <button class="gb-btn" data-act="salvo-done:${id}">${left <= 0 ? 'Erledigt' : 'Entfernen'}</button>
        </div>${this._renderRoll(s.id)}</div>`;
    }).join('')}</div>`;
  },

  _logSorted(ship) { return this._current(ship, 'battleLog').sort((a, b) => a.createdAt - b.createdAt); },

  _renderLog(ship) {
    if (!ship.battle?.turn) return '';
    // Das Ergebnis eines laufenden Wurfs nicht vor den Würfeln verraten
    const log = this._logSorted(ship).filter(e => !(this._roll?.rolling && e.id === this._lastLogId)).reverse();
    return `<div class="gb-panel"><h3 class="gb-title">Gefechtsprotokoll</h3>
      ${log.length ? `<ol class="gb-log">${log.map(e => `<li><span class="gb-log-when">R${e.round} ${this._PHASES[e.phase] || ''}</span>
        <span>${this._esc(e.text)}</span><span class="gb-hint">${this._esc(e.by)}</span></li>`).join('')}</ol>`
      : '<p class="gb-hint">Treffer, Würfe und Manöver erscheinen hier von selbst.</p>'}</div>`;
  },

  _renderTurn(ship) {
    const turn = ship.battle?.turn;
    if (!turn) {
      return `<div class="gb-turn"><button class="gb-btn gb-btn-hit" data-act="start">Auf Gefechtsstation!</button></div>`;
    }
    return `<div class="gb-turn">
      <span class="gb-round">Runde ${turn.round}</span>
      <ol class="gb-phases">${this._PHASES.map((p, i) =>
        `<li class="${i === turn.phase ? 'active' : ''}"${i === turn.phase ? ' aria-current="step"' : ''}>${p}</li>`).join('')}</ol>
      <button class="gb-btn gb-btn-primary" data-act="next">${turn.phase < 2 ? `Weiter: ${this._PHASES[turn.phase + 1]}` : `Runde ${turn.round + 1} starten`}</button>
      <button class="gb-btn" data-act="end">Gefecht beenden</button>
    </div>`;
  },

  _renderStations(ship, char) {
    const current = this._pickStation(ship, char);
    const crew    = ship.crewRoles || {};
    const holder  = st => Object.entries(crew)
      .filter(([, c]) => st.roles.some(r => (c.roles || []).includes(r)))
      .map(([id, c]) => id === char.id ? 'Du' : c.name).join(', ');
    const view = { pilot: '_renderPilot', gunner: '_renderGunner', engineer: '_renderEngineer', sensors: '_renderSensors', captain: '_renderCaptain' }[current];
    return `<div class="gb-stations">${this._STATIONS.map(st => `
        <button class="gb-station${st.id === current ? ' active' : ''}${ship.battle?.turn?.phase === st.phase ? ' due' : ''}"
          data-act="station:${st.id}" aria-pressed="${st.id === current}">${st.label}<small>${this._esc(holder(st)) || 'frei'}</small></button>`).join('')}</div>
      ${this._myRoles(ship, char).length ? '' : `<div class="gb-head"><span class="gb-hint">Du hast noch keine Rolle an Bord.</span>
        <button class="gb-link" data-act="tab:crew">Rolle wählen</button></div>`}
      ${this[view](ship, char)}`;
  },

  _renderStep(ship, key, title, hint, signed) {
    const v = this._val(ship, key);
    return `<div class="gb-item"><div><b>${title}</b><br><span class="gb-hint">${hint}</span></div>
      <span class="gb-step">
        <button class="gb-btn" data-act="step:${key}:-1" aria-label="${title} verringern">−</button>
        <b>${signed ? this._fmt(v) : v}</b>
        <button class="gb-btn" data-act="step:${key}:1" aria-label="${title} erhöhen">+</button></span></div>`;
  },

  _renderCheck(key, check, extra = '') {
    return `<div class="gb-weapon">
      <div class="gb-head"><h4>${check.title || check.label}</h4><span class="gb-dm">DM ${this._fmt(this._sum(check.parts))}</span></div>
      <div class="gb-parts">${check.parts.map(p => `<span>${this._esc(p[0])} <b>${this._fmt(p[1])}</b></span>`).join('')}</div>
      <div class="gb-row"><button class="gb-btn gb-btn-primary" data-act="check:${key}">${check.label} würfeln</button>${extra}</div>
      ${this._renderRoll(key)}</div>`;
  },

  _renderPilot(ship, char) {
    const max  = this._thrust(ship);
    const used = this._val(ship, 'thrustMove') + this._val(ship, 'thrustEvade');
    return `<div class="gb-head"><h3>Schub</h3><b>${max === null ? `${used} eingesetzt` : `${Math.max(0, max - used)} von ${max} frei`}</b></div>
      ${max === null ? '<p class="gb-hint">Trage in der Übersicht den M-Antrieb ein (z.B. 2G), dann zählt die App den freien Schub mit.</p>' : ''}
      ${this._renderStep(ship, 'thrustMove', 'Entfernung ändern', 'Schub für Annähern oder Absetzen')}
      ${this._renderStep(ship, 'thrustEvade', 'Ausweichen', 'Schub für Ausweichmanöver')}
      ${this._renderStep(ship, 'aidDm', 'Schützen helfen', 'Geht direkt in den Angriffs-DM', true)}
      ${this._renderCheck('pilot', this._checks(ship, char).pilot)}`;
  },

  _renderEngineer(ship, char) {
    const broken = ShipPage._CRIT_SYSTEMS.filter(s => this._critLevel(ship, s.key));
    if (!broken.length) {
      return '<h3 class="gb-title">Beschädigte Systeme</h3><p class="gb-hint">Alles in Ordnung. Beschädigte Systeme erscheinen hier von selbst.</p>';
    }
    return '<h3 class="gb-title">Beschädigte Systeme</h3>' + broken.map(s => this._renderCheck(`repair-${s.key}`,
      { ...this._repairCheck(ship, char, s.key), title: `${s.label}, Stufe ${this._critLevel(ship, s.key)}` },
      `<button class="gb-btn" data-act="fixed:${s.key}">Ist repariert</button>`)).join('');
  },

  _renderSensors(ship, char) {
    const lock = !!ship.battle?.sensorLock;
    return `<div class="gb-item"><div><b>Sensor Lock</b><br><span class="gb-hint">Gibt Angriffen auf das Ziel DM +${this._LOCK_DM}</span></div>
        <button class="gb-btn${lock ? ' active' : ''}" data-act="lock" aria-pressed="${lock}">${lock ? 'Aktiv' : 'Inaktiv'}</button></div>
      ${this._renderStep(ship, 'ewDm', 'EW-DM', 'Elektronische Kriegsführung, geht in die Sensorprobe', true)}
      ${this._renderCheck('sensors', this._checks(ship, char).sensors)}`;
  },

  _renderCaptain(ship, char) {
    const c = this._checks(ship, char);
    return this._renderStep(ship, 'leadDm', 'Führung', 'Geht direkt in den Angriffs-DM des Schützen', true)
      + this._renderCheck('leadership', c.leadership) + this._renderCheck('tactics', c.tactics);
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
    if (!weapons.length) {
      return `<p class="gb-hint">Keine Waffen eingetragen.</p>
        <button class="gb-btn" data-act="tab:weapons">Zur Bewaffnung</button>`;
    }
    return `<div class="gb-row gb-mods">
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
    const hasMag = this._hasMag(w);
    const ammo   = parseInt(w.ammo) || 0;
    const id     = this._esc(w.id);
    const launch = this._isLauncher(w) && !!ship.battle?.turn;
    const extra  = this._sum(this._effectPart(w.id));
    return `<div class="gb-weapon">
      <div class="gb-head"><h4>${this._esc(w.name || '–')}</h4><span class="gb-dm">DM ${this._fmt(this._sum(parts))}</span></div>
      <div class="gb-parts">${parts.map(p => `<span>${this._esc(p[0])} <b>${this._fmt(p[1])}</b></span>`).join('')}
        ${this._bonusDie ? '<span>3 Würfel, beste 2</span>' : ''}${w.range ? `<span>Reichweite ${this._esc(w.range)}</span>` : ''}${w.traits ? `<span>${this._esc(w.traits)}</span>` : ''}</div>
      <div class="gb-row">
        <button class="gb-btn gb-btn-primary" data-act="${launch ? 'launch' : 'attack'}:${id}"${hasMag && ammo < 1 ? ' disabled' : ''}>${launch ? 'Salve starten' : 'Angriff würfeln'}</button>
        ${launch ? '' : `<button class="gb-btn" data-act="damage:${id}"${dmg ? '' : ' disabled'}>Schaden ${this._esc(w.damage || '–')}${dmg && extra ? ` ${this._fmt(extra)}` : ''}</button>`}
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
      `${r.dm ? `<span>${this._fmt(r.dm)}</span>` : ''}${r.mult > 1 ? `<span>× ${r.mult}</span>` : ''}${r.plus.map(p => `<span>${p[0]} ${this._fmt(p[1])}</span>`).join('')}
       <strong>= ${r.total}</strong><span class="gb-hint">${r.label}${r.effect === null ? '' : `, Effekt ${this._fmt(r.effect)}`}</span>`}</div>`;
  },

  // ── Aktionen ─────────────────────────────────────────────────────────────

  _isOpen() { return App.currentPage === 'ship' && ShipPage._activeTab === 'battle'; },

  // Neu rendern und den Tastaturfokus auf demselben Bedienelement halten
  _refresh() {
    if (!this._isOpen()) return;
    const act = document.activeElement?.closest?.('.gb-page [data-act]')?.dataset.act;
    App.renderCurrentPage();
    if (act) document.querySelector(`.gb-page [data-act="${CSS.escape(act)}"]`)?.focus({ preventScroll: true });
  },

  // Schiff bei jeder Aktion frisch nachschlagen: der Kampagnen-Poll ersetzt die
  // Objekte in char.ships. Der Snapshot macht jede Aktion einzeln rückgängig.
  _change(fn, undoable = true) {
    const char = window.currentCharacter;
    const ship = char && ShipPage._ship(char);
    if (!ship) return;
    if (undoable) App._takeSnapshot();
    fn(ship, char);
    ship.updatedAt = new Date().toISOString();
    ShipPage._saveAndSync(char);
  },

  // Protokollzeile, nur während eines Gefechts. keep: überlebt „Rückgängig“
  // einer früheren Aktion (siehe App._keepCrewChanges).
  _log(ship, text, keep = false) {
    const turn = ship.battle?.turn;
    if (!turn) return;
    const now = Date.now();
    this._lastLogId = `bl-${now}-${Math.floor(Math.random() * 1e6)}`;
    ship.battleLog = [...(ship.battleLog || []), {
      id: this._lastLogId, battleId: turn.id || '', round: turn.round, phase: turn.phase, text,
      by: window.currentCharacter?.metadata?.name || 'Unbenannt', ...(keep ? { keep: true } : {}),
      createdAt: now, updatedAt: new Date(now).toISOString(), _deleted: false, deletedAt: null,
    }];
  },
  _lastLogId: null,

  // Protokoll und Salven leeren; nur ein knapper Tombstone bleibt für den Abgleich
  _clearBattleLists(ship) {
    const now = new Date().toISOString();
    ['battleLog', 'salvos'].forEach(k => {
      ship[k] = (ship[k] || []).map(e => e._deleted ? e : { id: e.id, _deleted: true, deletedAt: now, updatedAt: now });
    });
  },

  _logCrit(ship, key, before, after) {
    if (before !== after) this._log(ship, `${this._sysLabel(key)}: ${after ? `Schadensstufe ${after}` : 'repariert'}`);
  },

  _weapon(ship, id) { return (ship.weapons || []).find(w => w.id === id && !w._deleted); },

  _startRoll(key, count, { what, change = null, ...opts }) {
    if (this._roll?.rolling) return;
    const roll = this._rollDice(key, count, opts);
    if (opts.attack) this._effect = { key, value: roll.effect };
    else if (opts.plus) this._effect = null; // gilt nur für einen Schadenswurf
    // Ergebnis steht schon fest: Protokoll (und z.B. Munition) in einem Schritt
    // speichern. Reine Würfe sind kein eigener Undo-Schritt.
    if (change || window.currentCharacter && this.isActive(window.currentCharacter)) {
      this._change(s => { change?.(s); this._log(s, `${what || opts.label}: ${roll.total}`, !change); }, !!change);
    }
    this._animate(roll);
  },

  // Auch von CombatPage genutzt (dort als eigene Methoden eingehängt)
  // plus: Zuschläge nach dem Multiplikator; attack: Effekt mit ausweisen
  _rollDice(key, count, { dm = 0, mult = 1, plus = [], dropLowest = false, label, attack = false }) {
    const dice  = Array.from({ length: count }, () => this._d6());
    const drop  = dropLowest ? dice.indexOf(Math.min(...dice)) : -1;
    const sum   = dice.reduce((s, d, i) => s + (i === drop ? 0 : d), 0);
    const raw   = (sum + dm) * mult + ShipBattle._sum(plus);
    return { key, dice, drop, dm, mult, plus, total: raw, effect: attack ? raw - ShipBattle._TARGET : null, label, rolling: false };
  },

  _animate(roll) {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      this._roll = roll;
      this._refresh();
      return;
    }
    this._roll = { ...roll, dice: roll.dice.map(() => this._d6()), rolling: true };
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
      case 'station':    this._station = a; this._refresh(); break;
      case 'start':
        this._change(s => { s.battle = { ...s.battle, turn: { id: `gb-${Date.now()}-${Math.floor(Math.random() * 1e6)}`, round: 1, phase: 0 } }; this._clearBattleLists(s); });
        this._refresh();
        break;
      case 'next':
        this._change(s => {
          const t = s.battle.turn;
          s.battle = t.phase < 2
            ? { ...s.battle, turn: { ...t, phase: t.phase + 1 } }
            : { ...this._resetRound(s.battle), turn: { ...t, round: t.round + 1, phase: 0 } };
        });
        this._roll = null;
        this._refresh();
        break;
      case 'end':
        this._showEnd(ship);
        break;
      case 'step': {
        const next = this._val(ship, a) + parseInt(b);
        const max  = this._thrust(ship);
        if (a.startsWith('thrust')) {
          const used = this._val(ship, 'thrustMove') + this._val(ship, 'thrustEvade');
          if (next < 0 || (parseInt(b) > 0 && max !== null && used >= max)) break;
        }
        this._change(s => { s.battle = { ...s.battle, [a]: Math.max(-20, Math.min(99, next)) }; });
        this._refresh();
        break;
      }
      case 'lock':
        this._change(s => { s.battle = { ...s.battle, sensorLock: !s.battle?.sensorLock }; this._log(s, `Sensor Lock ${s.battle.sensorLock ? 'hergestellt' : 'verloren'}`); });
        this._refresh();
        break;
      case 'fixed':
        this._change(s => { this._logCrit(s, a, this._critLevel(s, a), 0); this._setCritLevel(s, a, 0); });
        this._refresh();
        break;
      case 'check': {
        const check = a.startsWith('repair-') ? this._repairCheck(ship, char, a.slice(7)) : this._checks(ship, char)[a];
        if (check) this._startRoll(a, 2, { dm: this._sum(check.parts), label: check.label,
          ...(a.startsWith('repair-') && { what: `Reparaturversuch ${this._sysLabel(a.slice(7))}`, change: s => this._countRepair(s, a.slice(7)) }) });
        break;
      }
      case 'other':      this._otherDm = Math.max(-20, Math.min(20, this._otherDm + parseInt(a))); this._refresh(); break;
      case 'bonus':      this._bonusDie = !this._bonusDie; this._refresh(); break;
      case 'range':
        if (parseInt(a) === this._range(ship)) break;
        this._change(s => { s.battle = { ...s.battle, range: parseInt(a) }; this._log(s, `Entfernung: ${this._RANGES[a]}`); });
        this._refresh();
        break;
      case 'ammo':
        this._changeAmmo(a, parseInt(b));
        this._refresh();
        break;
      case 'attack': {
        const w = this._weapon(ship, a);
        if (!w || this._roll?.rolling) break;
        const dm    = this._sum(this._attackParts(ship, w, char));
        const bonus = this._bonusDie;
        this._startRoll(a, bonus ? 3 : 2, { dm, dropLowest: bonus, attack: true, label: 'Angriff', what: `Angriff mit ${w.name}`,
          change: this._hasMag(w) ? s => this._addAmmo(s, a, -1) : null });
        break;
      }
      case 'damage': {
        const w   = this._weapon(ship, a);
        const dmg = this._parseDamage(w?.damage);
        if (dmg) this._startRoll(a, dmg.count, { dm: dmg.mod, mult: dmg.mult, plus: this._effectPart(a).filter(p => p[1]), label: 'Schaden', what: `Schaden mit ${w.name}` });
        break;
      }
      case 'launch':     this._showLaunch(ship, a); break;
      case 'salvo-attack':
      case 'salvo-damage': {
        const salvo = this._current(ship, 'salvos').find(x => x.id === a);
        const w     = salvo && this._weapon(ship, salvo.weaponId);
        if (!w) break;
        const what = `${salvo.count} × ${salvo.name}`;
        if (name === 'salvo-attack') {
          const bonus = this._bonusDie;
          this._startRoll(a, bonus ? 3 : 2, { dm: this._sum(this._attackParts(ship, w, char)), dropLowest: bonus, label: 'Angriff', what: `Angriff ${what}` });
        } else {
          const dmg = this._parseDamage(w.damage);
          if (dmg) this._startRoll(a, dmg.count, { dm: dmg.mod, mult: dmg.mult, label: 'Schaden je Rakete', what: `Schaden je Rakete, ${what}` });
        }
        break;
      }
      case 'salvo-done':
        this._change(s => {
          const now = new Date().toISOString();
          s.salvos = (s.salvos || []).map(x => x.id === a ? { id: x.id, _deleted: true, deletedAt: now, updatedAt: now } : x);
        });
        this._refresh();
        break;
    }
  },

  _resetRound(battle) {
    const next = { ...battle };
    this._ROUND_KEYS.forEach(k => delete next[k]);
    return next;
  },

  // Solange der Gefechtsstand offen ist, öfter als der normale Kampagnen-Poll
  // abgleichen (304 ohne Änderung, daher günstig).
  _startPoll() {
    if (this._pollTimer || !window.currentCharacter?.campaignId) return;
    let busy = false;
    this._pollTimer = setInterval(async () => {
      if (!this._isOpen()) { clearInterval(this._pollTimer); this._pollTimer = null; return; }
      if (busy || document.visibilityState !== 'visible') return;
      busy = true;
      try { await App._syncCampaign(); } finally { busy = false; }
    }, this._POLL_MS);
  },

  _changeAmmo(id, delta) { this._change(s => this._addAmmo(s, id, delta)); },

  _addAmmo(ship, id, delta) {
    const w = this._weapon(ship, id);
    if (!w) return;
    w.ammo = Math.max(0, Math.min(parseInt(w.ammoMax) || Infinity, (parseInt(w.ammo) || 0) + delta));
    w.updatedAt = new Date().toISOString();
  },

  // ── Dialoge ──────────────────────────────────────────────────────────────

  // render() liefert das HTML, onAct(name, overlay) behandelt [data-dlg]-Buttons.
  _dialog(title, html, onAct, onInput) {
    this._closeDialog();
    const opener  = document.activeElement?.closest?.('.gb-page [data-act]')?.dataset.act;
    const overlay = document.createElement('div');
    overlay.className = 'traits-modal-overlay gb-dialog';
    overlay.innerHTML = `<div class="traits-modal" role="dialog" aria-modal="true" aria-label="${this._esc(title)}">
      <h3>${this._esc(title)}</h3>${html}</div>`;
    const onKey = e => {
      if (e.key === 'Escape') { e.stopPropagation(); close(); }
      if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
        // Sonst löst dasselbe Enter den Knopf aus, der nach dem Schließen den Fokus bekommt
        e.preventDefault();
        overlay.querySelector('.gb-btn-default')?.click();
      }
    };
    const close = () => {
      overlay.remove();
      document.removeEventListener('keydown', onKey, true);
      this._closeDialog = () => {};
      if (opener) document.querySelector(`.gb-page [data-act="${CSS.escape(opener)}"]`)?.focus({ preventScroll: true });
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

  _showLaunch(ship, id) {
    const w = this._weapon(ship, id);
    if (!w) return;
    const max = this._hasMag(w) ? parseInt(w.ammo) || 0 : 99;
    this._dialog('Salve starten', `
      <div class="gb-fields gb-fields-2">
        <label>Anzahl Raketen<input id="gbSalvoCount" type="number" inputmode="numeric" min="1" max="${max}" value="1"></label>
        <label>Flugzeit in Runden<input id="gbSalvoFlight" type="number" inputmode="numeric" min="0" max="99" value="${this._FLIGHT[this._range(ship)]}"></label>
      </div>
      <p class="gb-hint">Entfernung: ${this._RANGES[this._range(ship)]}. Die Flugzeit ist ein Vorschlag, passe sie an euer Regelbuch an.${this._hasMag(w) ? ` Munition: ${max}.` : ''}</p>
      <div class="traits-actions">
        <button class="btn-secondary" data-dlg="close">Abbrechen</button>
        <button class="btn-primary gb-btn-default" data-dlg="launch">Starten</button>
      </div>`,
    (act, o) => {
      const val = (sel, lo, hi) => Math.min(hi, Math.max(lo, parseInt(o.querySelector(sel).value) || 0));
      const wanted = val('#gbSalvoCount', 1, 99), flight = val('#gbSalvoFlight', 0, 99);
      this._change(s => {
        // Waffe und Munition frisch lesen: ein Mitspieler kann inzwischen geschossen haben
        const weapon = this._weapon(s, id), turn = s.battle?.turn;
        if (!weapon || !turn) return;
        const count = this._hasMag(weapon) ? Math.min(wanted, parseInt(weapon.ammo) || 0) : wanted;
        if (!count) return;
        if (this._hasMag(weapon)) this._addAmmo(s, id, -count);
        const now = Date.now();
        s.salvos = [...(s.salvos || []), {
          id: `sv-${now}-${Math.floor(Math.random() * 1e6)}`, battleId: turn.id || '', weaponId: id, name: weapon.name,
          count, impact: turn.round + flight, updatedAt: new Date(now).toISOString(), _deleted: false, deletedAt: null,
        }];
        this._log(s, `Salve gestartet: ${count} × ${weapon.name}, Einschlag in Runde ${turn.round + flight}`);
      });
      this._closeDialog();
      this._refresh();
    });
  },

  // ── Gefecht beenden ──────────────────────────────────────────────────────

  _showEnd(ship) {
    const active  = this._activeSession(window.currentCharacter);
    const entries = this._current(ship, 'battleLog').length;
    this._dialog('Gefecht beenden', `
      <p>Das Gefecht endet für die ganze Crew. Schäden am Schiff bleiben bestehen.</p>
      <p class="gb-hint">${!entries ? 'Das Protokoll ist leer.' : active
        ? `Das Protokoll (${entries === 1 ? '1 Zeile' : `${entries} Zeilen`}) kommt ans Ende deines aktiven Journal-Eintrags „${this._esc(active.title || 'Ohne Titel')}“.`
        : `Das Protokoll (${entries === 1 ? '1 Zeile' : `${entries} Zeilen`}) wird ein neuer Journal-Eintrag, weil keiner aktiv ist.`}</p>
      <div class="traits-actions">
        <button class="btn-secondary" data-dlg="close">Abbrechen</button>
        <button class="btn-secondary${entries ? '' : ' gb-btn-default'}" data-dlg="plain">Ohne Eintrag beenden</button>
        ${entries ? '<button class="btn-primary gb-btn-default" data-dlg="journal">Ins Journal übernehmen</button>' : ''}
      </div>`,
    act => {
      const char  = window.currentCharacter;
      this._change((s, c) => {
        if (act === 'journal') this._writeJournal(s, c);
        s.battle = this._resetRound(s.battle || {});
        delete s.battle.turn;
        delete s.battle.sensorLock;
        delete s.battle.repair;
        this._clearBattleLists(s);
      });
      if (act === 'journal') {
        if (char.campaignId) App._syncMyCampaignEntries();
        App.showStatus('Protokoll ins Journal übernommen', 'success');
      }
      this._roll = null;
      this._closeDialog();
      this._refresh();
    });
  },

  _activeSession(char) { return (char?.notes?.sessions || []).find(s => s.isActive && !s._deleted); },

  _journalText(ship) {
    const lines = [];
    let round = null;
    this._logSorted(ship).forEach(e => {
      if (e.round !== round) { round = e.round; lines.push(...(lines.length ? [''] : []), `**Runde ${round}**`, ''); }
      lines.push(`- ${e.by}: ${e.text}`);
    });
    const val = (label, cur, max) => parseInt(max) ? [`${label} ${parseInt(cur) || 0}/${parseInt(max)}`] : [];
    const damaged = ShipPage._CRIT_SYSTEMS.filter(x => this._critLevel(ship, x.key))
      .map(x => `${x.label} Stufe ${this._critLevel(ship, x.key)}`);
    const state = [...val('Rumpf', ship.hullCurrent, ship.hullMax), ...val('Struktur', ship.structureCurrent, ship.structureMax), ...damaged];
    if (state.length) lines.push('', `**Zustand danach:** ${state.join(', ')}`);
    return lines.join('\n');
  },

  _writeJournal(ship, char) {
    const text = this._journalText(ship);
    const now  = new Date();
    const iso  = now.toISOString();
    const active = this._activeSession(char);
    if (active) {
      const before = active.content?.trim() ? `${active.content.trimEnd()}\n\n` : '';
      active.content   = `${before}## Raumgefecht: ${ship.name}\n\n${text}`;
      active.updatedAt = iso;
      return;
    }
    const pad = n => String(n).padStart(2, '0');
    char.notes.sessions.push({
      id: 's' + now.getTime(), title: `Raumgefecht: ${ship.name}`,
      sessionDate: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`, inGameDate: '', content: text,
      tags: { persons: [], locations: [], quests: [], events: [] }, attachments: [],
      isActive: false, isCampaign: false, createdAt: iso, updatedAt: iso, _deleted: false, deletedAt: null,
    });
  },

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
      const { ship, dmg, net, hull, structure, crits } = calc(o);
      const announced = Math.min(6, num(o, '#gbHitCrit'));
      if (!dmg && !announced) { o.querySelector('#gbHitDamage').focus(); return; }
      if (hull !== ship.hullCurrent || structure !== ship.structureCurrent) {
        this._change(s => {
          this._log(s, `Treffer: ${dmg} Schaden, nach Panzerung ${net}, Rumpf ${s.hullCurrent} → ${hull}${structure !== s.structureCurrent ? `, Struktur ${s.structureCurrent} → ${structure}` : ''}`);
          s.hullCurrent = hull; s.structureCurrent = structure;
        });
      } else if (dmg && ship.battle?.turn) {
        this._change(s => this._log(s, `Treffer: ${dmg} Schaden, von der Panzerung abgefangen`));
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
      if (act === 'apply') this._change(s => { this._log(s, `Kritischer Treffer: ${this._sysLabel(key)}, Stufe ${after}`); this._setCritLevel(s, key, after); });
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
      if (parseInt(act) !== level) this._change(s => { this._logCrit(s, key, level, parseInt(act)); this._setCritLevel(s, key, parseInt(act)); });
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
    const root = document.querySelector('#ship-page .gb-page');
    if (!root) return;
    this._startPoll();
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

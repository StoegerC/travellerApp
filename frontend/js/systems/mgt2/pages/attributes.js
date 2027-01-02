/**
 * Attribute-Reiter (Traveller): Attribute, Skills und Weiterbildung.
 *
 * Lesemodus: Attribute und Skills antippen öffnet die Probe (2W6 + DM).
 * Bearbeitungsmodus: geänderte Felder tragen data-dirty; save() schreibt nur
 * diese und findet Skills über den Namen, nie über die Listenposition. Ein
 * Konflikt-Merge tauscht die Liste aus, ohne neu zu rendern.
 * Sofort-Aktionen (Training, eigene Skills) laufen über _change() und sind
 * damit ein eigener Undo-Schritt. Dialog und Würfel kommen aus ShipBattle.
 */
const AttributesPage = {
  _filter:        '',
  _showUnlearned: false,
  _roll:          null,
  _check:         null, // offene Probe: { skill, attr, mod }
  _checkAttr:     {},   // zuletzt gewähltes Attribut je Skill

  attributeLabels: {
    strength: 'Stärke',
    dexterity: 'Geschick',
    endurance: 'Ausdauer',
    intelligence: 'Intelligenz',
    education: 'Bildung',
    socialStatus: 'Soziale Stellung',
    psi: 'Psi'
  },

  _SHORT: {
    strength: 'STR', dexterity: 'DEX', endurance: 'END', intelligence: 'INT',
    education: 'EDU', socialStatus: 'SOZ', psi: 'PSI'
  },

  // Nur Vorbelegung der Probe – je nach Aufgabe gilt ein anderes Attribut
  _DEFAULT_ATTR: [
    [/^Athletics: Str/, 'strength'],
    [/^Athletics: End/, 'endurance'],
    [/^(Athletics|Drive|Flyer|Gun|Heavy|Melee|Pilot|Seafarer|Stealth|Vacc)/, 'dexterity'],
    [/^(Admin|Advocate|Astrogation|Electronics|Engineer|Explosives|Language|Mechanic|Medic|Navigation|Profession|Science)/, 'education'],
    [/^(Broker|Carouse|Deception|Diplomat|Leadership|Persuade|Steward|Streetwise)/, 'socialStatus'],
  ],

  _UNTRAINED: TravellerSkills.UNTRAINED,

  _esc(s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  },

  _d6() { return ShipBattle._d6(); },
  _fmt(n) { return n === 0 ? '±0' : ShipBattle._fmt(n); },

  /**
   * Berechnet den DM-Wert basierend auf dem Attribut-Wert
   */
  calculateDM(value) { return CombatPage._calcDM(value); },

  // ── Ableitungen ──────────────────────────────────────────────────────────

  _attr(character, key) {
    const a = CombatPage._getAttr(character, key);
    if (!character.attributes[key] && key === 'psi') return { max: -1, current: -1, dm: 0, usable: false };
    return { ...a, usable: key !== 'psi' || a.current > 0 };
  },

  // Alphabetisch statt in Speicherreihenfolge: eigene Skills hängen dort hinten an
  _skills(character) {
    return (character.skills || []).filter(s => !s._deleted)
      .sort((a, b) => a.name.localeCompare(b.name));
  },

  _findSkill(character, name) {
    const n = String(name).trim().toLowerCase();
    return this._skills(character).find(s => s.name.toLowerCase() === n);
  },

  _level(skill) {
    const n = parseInt(skill?.level);
    return isNaN(n) || n < 0 ? this._UNTRAINED : n;
  },

  _isCustom(name) { return !TravellerSkills.getSkills().includes(name); },

  _limitHtml(used, edu, int) {
    const max = 3 * (Math.max(0, edu) + Math.max(0, int));
    return `<b class="${used > max ? 'at-over' : ''}">${used} von ${max} Leveln</b>
      <span class="gb-hint">Maximum: 3 × (INT ${int} + EDU ${edu})</span>`;
  },

  // ── Render ───────────────────────────────────────────────────────────────

  render(character) {
    return `<div class="gb-page at-page">
      <h2>Attribute & Skills</h2>
      <div class="at-attrs${App.editMode ? ' at-attrs-edit' : ''}">
        ${Object.keys(this.attributeLabels).map(k => App.editMode ? this._attrEdit(character, k) : this._attrTile(character, k)).join('')}
      </div>
      <div class="at-cols">
        ${this._renderSkills(character)}
        ${this._renderTraining(character)}
      </div>
    </div>`;
  },

  _attrTile(character, key) {
    const a = this._attr(character, key), label = this.attributeLabels[key];
    if (!a.usable) {
      return `<div class="at-tile at-tile-off"><span class="at-tile-name">${label}</span>
        <b>–</b><span class="at-tile-val">${a.max > 0 ? `${a.current} / ${a.max}` : 'keine'}</span></div>`;
    }
    const state = a.current <= 0 ? ' at-tile-zero' : a.current < a.max ? ' at-tile-low' : '';
    return `<button class="at-tile${state}" data-act="attr:${key}"
        aria-label="${label} ${a.current} von ${a.max}, DM ${this._fmt(a.dm)}, würfeln">
      <span class="at-tile-name">${label}</span><b>${this._fmt(a.dm)}</b>
      <span class="at-tile-val">${a.current === a.max ? a.max : `${a.current} / ${a.max}`}</span></button>`;
  },

  _attrEdit(character, key) {
    const a = this._attr(character, key), psi = key === 'psi';
    const v = n => psi && n < 0 ? '' : n;
    const field = (kind, label, n) => `<label>${label}
      <input type="number" inputmode="numeric" min="0" max="30" class="at-${kind}" data-attr="${key}" value="${v(n)}"${psi ? ' placeholder="–"' : ''}></label>`;
    return `<div class="at-tile"><span class="at-tile-name">${this.attributeLabels[key]}</span>
      ${field('value', 'Wert', a.max)}${field('current', 'Aktuell', a.current)}
      <span class="at-tile-val">DM <b class="at-dm" data-dm="${key}">${a.usable ? this._fmt(a.dm) : '–'}</b></span></div>`;
  },

  _renderSkills(character) {
    const skills = this._skills(character);
    const used   = skills.reduce((s, k) => s + Math.max(0, this._level(k)), 0);
    const val    = k => this._attr(character, k).max;
    const learned = skills.filter(s => this._level(s) >= 0), rest = skills.filter(s => this._level(s) < 0);
    const grid    = items => `<div class="at-skills${App.editMode ? ' at-skills-edit' : ''}">
      ${items.map(s => App.editMode ? this._skillEdit(s) : this._skillBtn(character, s)).join('')}</div>`;
    return `<section class="gb-panel">
      <div class="gb-head"><h3>Skills</h3><span class="at-limit">${this._limitHtml(used, val('education'), val('intelligence'))}</span></div>
      <div class="gb-row at-search">
        <input type="text" id="skillFilter" placeholder="Skill suchen…" aria-label="Skill suchen" value="${this._esc(this._filter)}">
        ${App.editMode ? '<button class="gb-btn" data-act="skill-new">+ Skill</button>' : ''}
      </div>
      ${learned.length ? grid(learned) : `<p class="gb-hint">Noch keine Skills gelernt.${App.editMode ? '' : ' Trage sie über „Bearbeiten“ ein.'}</p>`}
      <details class="at-rest"${this._showUnlearned ? ' open' : ''}>
        <summary>Ungelernt (${rest.length})</summary>${grid(rest)}
      </details>
      <p class="gb-hint at-nohit" hidden>Kein Skill gefunden.</p>
    </section>`;
  },

  // Ungelernte Spezialisierungen einer gelernten Gruppe zeigen ihre 0
  _skillBtn(character, s) {
    const lvl = this._level(s), used = TravellerSkills.level(character, s.name);
    return `<button class="at-skill${lvl < 0 ? ' at-skill-off' : ''}" data-act="skill:${this._esc(s.name)}" data-name="${this._esc(s.name.toLowerCase())}">
      <span>${this._esc(s.name)}</span>${used < 0 ? '' : `<b>${used}</b>`}</button>`;
  },

  _skillEdit(s) {
    const n = this._esc(s.name), lvl = this._level(s);
    return `<div class="at-skill${lvl < 0 ? ' at-skill-off' : ''}" data-name="${this._esc(s.name.toLowerCase())}">
      ${this._isCustom(s.name) ? `<button class="at-rename" data-act="skill-edit:${n}" aria-label="${n} umbenennen oder löschen">${n} ✎</button>` : `<span>${n}</span>`}
      <span class="gb-step">
        <button class="gb-btn" data-act="lvl:-1" aria-label="${n} senken"${lvl < 0 ? ' disabled' : ''}>−</button>
        <b data-skill="${n}" data-level="${lvl}" aria-live="polite">${lvl < 0 ? '–' : lvl}</b>
        <button class="gb-btn" data-act="lvl:1" aria-label="${n} erhöhen"${lvl >= 9 ? ' disabled' : ''}>+</button>
      </span></div>`;
  },

  // ── Weiterbildung ────────────────────────────────────────────────────────

  _METHODS: { self: 'Selbststudium', teacher: 'Mit Lehrer', course: 'Kurs/Schule' },

  _methodLabel(m) { return this._METHODS[m] || this._esc(m); },

  _addTrainingWeeks(dateStr, weeks) {
    if (!dateStr || !weeks) return '';
    const parts = String(dateStr).split('-');
    if (parts.length < 2) return '';
    let year = parseInt(parts[0]), month = parseInt(parts[1]);
    if (isNaN(year) || isNaN(month)) return '';
    month += Math.round((parseInt(weeks) || 0) / 4);
    while (month > 12) { month -= 12; year++; }
    return `${year}-${String(month).padStart(2, '0')}`;
  },

  // Altdaten zählen in Monaten
  _progress(t) { return Math.max(0, t.progressWeeks ?? ((t.progressMonths || 0) * 4)); },
  _duration(t) { return Math.max(1, t.durationWeeks ?? ((t.durationMonths || 1) * 4)); },
  _training(character, id) { return (character.training || []).find(t => t.id === id && !t._deleted); },

  _renderTraining(character) {
    const all    = (character.training || []).filter(t => !t._deleted);
    const active = all.filter(t => !t.completed), done = all.filter(t => t.completed).reverse();
    const e      = s => this._esc(s);
    const levels = t => `<span class="training-levels">${e(t.fromLevel ?? 0)} → ${e(t.toLevel ?? 1)}</span>`;
    const tools  = t => App.editMode ? `<span class="at-tools">
      <button class="gb-btn" data-act="train-edit:${e(t.id)}" aria-label="Training bearbeiten">✎</button>
      <button class="gb-btn" data-act="train-del:${e(t.id)}" aria-label="Training löschen">🗑</button></span>` : '';

    const card = t => {
      const progress = this._progress(t), total = this._duration(t), ready = progress >= total;
      const sessions = t.sessions || [];
      return `
        <div class="training-card${ready ? ' training-card--ready' : ''}">
          <div class="training-card-top">
            <span class="training-skill-name">${e(t.skillName)}</span>${levels(t)}
            <span class="train-method-badge train-method-${e(t.method)}">${this._methodLabel(t.method)}</span>${tools(t)}
          </div>
          <div class="training-card-counter">
            <button class="gb-btn" data-act="week-sub:${e(t.id)}" aria-label="Eine Woche weniger"${progress ? '' : ' disabled'}>−</button>
            <span class="training-counter">${progress} / ${total} Wochen</span>
            <button class="gb-btn" data-act="week-add:${e(t.id)}" aria-label="Wochen eintragen">+</button>
            <button class="gb-btn training-complete-btn${ready ? ' training-complete-ready' : ''}" data-act="train-done:${e(t.id)}">✓ Abschließen</button>
          </div>
          <progress class="at-progress${ready ? ' at-progress-done' : ''}" max="${total}" value="${Math.min(progress, total)}" aria-label="Fortschritt"></progress>
          ${sessions.length ? `<div class="training-sessions">${sessions.map((s, i) => `
            <div class="training-session-item">
              <span class="training-session-weeks">${e(s.weeks)} Wo.</span>
              ${(s.from || s.to) ? `<span class="training-session-range">${e(s.from || '?')}${s.to ? ` – ${e(s.to)}` : ''}</span>` : ''}
              ${App.editMode ? `<button class="gb-btn at-session-del" data-act="session-del:${i}:${e(t.id)}" aria-label="Eintrag löschen">×</button>` : ''}
            </div>`).join('')}</div>` : ''}
          ${t.notes ? `<div class="training-card-notes md-content">${Md.render(t.notes)}</div>` : ''}
        </div>`;
    };

    return `<section class="gb-panel">
      <div class="gb-head"><h3>Weiterbildung</h3><button class="gb-btn" data-act="train-new">+ Training</button></div>
      ${active.length ? active.map(card).join('') : '<p class="gb-hint">Kein aktives Training eingetragen.</p>'}
      ${done.length ? `
        <details class="training-done-details">
          <summary class="training-done-summary">✓ Abgeschlossen (${done.length})</summary>
          ${done.map(t => `<div class="training-done-item">
            <span class="training-skill-name">${e(t.skillName)}</span>${levels(t)}
            <span class="train-method-small">${this._methodLabel(t.method)}</span>
            ${t.completedDate ? `<span class="training-done-date">${e(t.completedDate)}</span>` : ''}${tools(t)}
          </div>`).join('')}
        </details>` : ''}
    </section>`;
  },

  // ── Probe ────────────────────────────────────────────────────────────────

  // DM-Anteile als [Beschriftung, Wert]
  _checkParts(character) {
    const { skill, attr, mod } = this._check;
    const parts = [[this._SHORT[attr], this._attr(character, attr).dm]];
    if (skill) parts.unshift(...TravellerSkills.dmParts(character, skill));
    const load = Encumbrance.PHYSICAL.includes(attr) ? Encumbrance.dm(character) : 0;
    if (load) parts.push(['Traglast', load]);
    if (mod) parts.push(['Modifikator', mod]);
    return parts;
  },

  _renderRoll(key)        { return ShipBattle._renderRoll.call(this, key); },
  _rollDice(key, n, opts) { return ShipBattle._rollDice.call(this, key, n, opts); },
  _animate(roll)          { ShipBattle._animate.call(this, roll); },

  // _animate() ruft das nach jedem Würfelschritt auf
  _refresh() {
    const box = document.getElementById('atCheck');
    if (!box || !this._check) return;
    const act   = document.activeElement?.closest?.('#atCheck [data-dlg]')?.dataset.dlg;
    const char  = window.currentCharacter;
    const parts = this._checkParts(char);
    const attrs = Object.keys(this._SHORT).filter(k => this._attr(char, k).usable);
    box.innerHTML = `
      <div class="at-pick" role="group" aria-label="Attribut">${attrs.map(k =>
        `<button class="gb-btn${k === this._check.attr ? ' active' : ''}" data-dlg="attr:${k}" aria-pressed="${k === this._check.attr}">${this._SHORT[k]}<small>${this._fmt(this._attr(char, k).dm)}</small></button>`).join('')}</div>
      <div class="gb-step">Modifikator
        <button class="gb-btn" data-dlg="mod:-1" aria-label="Modifikator senken">−</button><b>${this._fmt(this._check.mod)}</b>
        <button class="gb-btn" data-dlg="mod:1" aria-label="Modifikator erhöhen">+</button></div>
      <div class="gb-calc"><div class="gb-parts">${parts.map(([l, n]) => `<span>${this._esc(l)} <b>${this._fmt(n)}</b></span>`).join('')}</div>
        DM <b>${this._fmt(ShipBattle._sum(parts))}</b></div>
      ${this._renderRoll('check')}`;
    if (act) box.querySelector(`[data-dlg="${act}"]`)?.focus({ preventScroll: true });
  },

  _showCheck(skill, attr) {
    const char = window.currentCharacter;
    const pick = attr || this._checkAttr[skill] || this._DEFAULT_ATTR.find(([re]) => re.test(skill))?.[1] || 'intelligence';
    this._check = { skill, attr: pick, mod: 0 };
    this._roll  = null;
    ShipBattle._dialog(skill || this.attributeLabels[attr], `
      <div id="atCheck" class="at-check"></div>
      <div class="traits-actions">
        <button class="btn-secondary" data-dlg="close">Schließen</button>
        <button class="btn-primary gb-btn-default" data-dlg="roll">2W6 würfeln</button>
      </div>`,
    act => {
      if (this._roll?.rolling) return;
      const [name, a] = act.split(':');
      if (name === 'roll') {
        this._animate(this._rollDice('check', 2, { dm: ShipBattle._sum(this._checkParts(window.currentCharacter)), label: 'Ergebnis' }));
        return;
      }
      if (name === 'attr') { this._check.attr = a; if (skill) this._checkAttr[skill] = a; }
      if (name === 'mod')  this._check.mod = Math.max(-20, Math.min(20, this._check.mod + parseInt(a)));
      this._roll = null; // altes Ergebnis passt nicht mehr zum DM
      this._refresh();
    });
    this._refresh();
    document.querySelector('.gb-dialog [data-dlg="roll"]')?.focus();
  },

  // ── Aktionen ─────────────────────────────────────────────────────────────

  _change(fn) {
    const char = window.currentCharacter;
    if (!char) return;
    App._takeSnapshot();
    this.save(char); // offene Eingaben vor dem Neu-Rendern sichern
    fn(char);
    Storage.saveCharacter(char);
    App.renderCurrentPage();
  },

  _changeTraining(id, fn) {
    this._change(c => {
      const t = this._training(c, id);
      if (!t) return;
      fn(t, c);
      t.updatedAt = new Date().toISOString();
    });
  },

  // Legt den Skill an oder holt einen gelöschten zurück
  _setSkill(character, name, level) {
    const now = new Date().toISOString(), n = name.trim();
    const old = this._findSkill(character, n) || character.skills.find(s => s.name === n);
    if (old) Object.assign(old, { level, updatedAt: now, _deleted: false, deletedAt: null });
    else character.skills.push({ name: n, level, updatedAt: now, _deleted: false, deletedAt: null });
  },

  _removeSkill(character, name) {
    const now = new Date().toISOString(), s = this._findSkill(character, name);
    if (s) Object.assign(s, { _deleted: true, deletedAt: now, updatedAt: now });
  },

  _run(action, el) {
    const char = window.currentCharacter;
    if (!char) return;
    // Skill-Namen und IDs dürfen selbst Doppelpunkte enthalten
    const name = action.split(':')[0], rest = action.slice(name.length + 1);
    switch (name) {
      case 'attr':       this._showCheck(null, rest); break;
      case 'skill':      this._showCheck(rest); break;
      case 'lvl':        this._step(el, parseInt(rest)); break;
      case 'skill-new':  this._showSkill(); break;
      case 'skill-edit': this._showSkill(rest); break;
      case 'train-new':  this._showTraining(); break;
      case 'train-edit': this._showTraining(rest); break;
      case 'train-done': this._showComplete(rest); break;
      case 'week-add':   this._showWeeks(rest); break;
      case 'week-sub':
        this._changeTraining(rest, t => {
          t.progressWeeks = Math.max(0, this._progress(t) - 1);
          const last = t.sessions?.[t.sessions.length - 1];
          if (!last) return;
          last.weeks = (parseInt(last.weeks) || 0) - 1;
          if (last.weeks <= 0) t.sessions.pop();
        });
        break;
      case 'session-del': {
        const cut = rest.indexOf(':');
        this._changeTraining(rest.slice(cut + 1), t => {
          const removed = t.sessions?.splice(parseInt(rest.slice(0, cut)), 1)[0];
          t.progressWeeks = Math.max(0, this._progress(t) - (parseInt(removed?.weeks) || 0));
        });
        break;
      }
      case 'train-del':
        if (!confirm('Eintrag löschen?')) break;
        this._changeTraining(rest, t => { t._deleted = true; t.deletedAt = new Date().toISOString(); });
        break;
    }
  },

  // Bearbeitungsmodus: nur die Anzeige ändern, gespeichert wird per Autosave.
  // So bleibt die Liste beim schnellen Tippen stehen.
  _step(btn, delta) {
    const row = btn.closest('.at-skill'), out = row.querySelector('[data-skill]');
    const old = parseInt(out.dataset.level);
    const lvl = delta > 0 ? Math.min(9, Math.max(-1, old) + 1) : old > 0 ? old - 1 : this._UNTRAINED;
    out.dataset.level = lvl;
    out.dataset.dirty = '1';
    out.textContent   = lvl < 0 ? '–' : lvl;
    row.classList.toggle('at-skill-off', lvl < 0);
    row.querySelector('[data-act="lvl:-1"]').disabled = lvl < 0;
    row.querySelector('[data-act="lvl:1"]').disabled  = lvl >= 9;
    this._updateLimit();
    out.dispatchEvent(new Event('input', { bubbles: true }));
  },

  _updateLimit() {
    const box = document.querySelector('.at-limit');
    if (!box || !App.editMode) return;
    const used = [...document.querySelectorAll('.at-page [data-skill]')].reduce((s, o) => s + Math.max(0, parseInt(o.dataset.level)), 0);
    const val  = k => {
      const n = parseInt(document.querySelector(`.at-value[data-attr="${k}"]`)?.value);
      return isNaN(n) ? this._attr(window.currentCharacter, k).max : n;
    };
    box.innerHTML = this._limitHtml(used, val('education'), val('intelligence'));
  },

  // ── Dialoge ──────────────────────────────────────────────────────────────

  _actions(act, label, extra = '') {
    return `<p class="at-error" role="alert"></p><div class="traits-actions">${extra}
      <button class="btn-secondary" data-dlg="close">Abbrechen</button>
      <button class="btn-primary gb-btn-default" data-dlg="${act}">${label}</button></div>`;
  },

  _error(overlay, text, field) {
    overlay.querySelector('.at-error').textContent = text;
    overlay.querySelector(field)?.focus();
  },

  _showSkill(name = '') {
    ShipBattle._dialog(name ? 'Skill ändern' : 'Skill hinzufügen', `
      <div class="gb-fields gb-fields-1"><label>Name<input id="atSkillName" type="text" maxlength="60" value="${this._esc(name)}"></label></div>
      ${this._actions('ok', name ? 'Umbenennen' : 'Hinzufügen', name ? '<button class="btn-danger eq-form-del" data-dlg="del">Löschen</button>' : '')}`,
    (act, o) => {
      if (act === 'del') {
        ShipBattle._closeDialog();
        this._change(c => this._removeSkill(c, name));
        App.showStatus(`„${name}“ gelöscht`, 'success');
        return;
      }
      const next = o.querySelector('#atSkillName').value.trim();
      if (!next) { this._error(o, 'Bitte einen Namen eingeben.', '#atSkillName'); return; }
      const hit = this._findSkill(window.currentCharacter, next);
      if (hit && hit.name !== name) { this._error(o, `„${hit.name}“ gibt es schon.`, '#atSkillName'); return; }
      ShipBattle._closeDialog();
      if (next === name) return;
      this._change(c => {
        const old = name && this._findSkill(c, name);
        // Der Sync führt Skills über den Namen: umbenennen heißt alt löschen, neu anlegen
        if (old) {
          const level = this._level(old);
          this._removeSkill(c, name);
          this._setSkill(c, next, level);
          (c.training || []).filter(t => t.skillName === name).forEach(t => {
            t.skillName = next;
            t.updatedAt = new Date().toISOString();
          });
        } else this._setSkill(c, next, 0);
      });
    });
  },

  _showWeeks(id) {
    const t = this._training(window.currentCharacter, id);
    if (!t) return;
    ShipBattle._dialog('Wochen eintragen', `
      <p class="gb-hint">${this._esc(t.skillName)}: ${this._progress(t)} / ${this._duration(t)} Wochen</p>
      <div class="gb-fields gb-fields-1"><label>Anzahl Wochen<input id="awWeeks" type="number" inputmode="numeric" min="1" max="260" value="1"></label></div>
      <div class="gb-fields gb-fields-2">
        <label>Von (In-Game)<input id="awFrom" type="text" value="${this._esc(window.currentCharacter.activeJournalDate())}" placeholder="1105-03"></label>
        <label>Bis (In-Game)<input id="awTo" type="text" placeholder="1105-04"></label>
      </div>${this._actions('ok', 'Eintragen')}`,
    (_, o) => {
      const val = sel => o.querySelector(sel).value.trim();
      const weeks = parseInt(val('#awWeeks')), from = val('#awFrom'), to = val('#awTo');
      if (!(weeks > 0)) { this._error(o, 'Bitte mindestens eine Woche eintragen.', '#awWeeks'); return; }
      ShipBattle._closeDialog();
      this._changeTraining(id, x => {
        x.progressWeeks = this._progress(x) + weeks;
        x.sessions = [...(x.sessions || []), { id: this._newId('ts'), weeks, from, to }];
      });
    });
    document.getElementById('awWeeks').select();
  },

  _newId(prefix) { return `${prefix}_${Date.now()}_${Math.floor(Math.random() * 1e6)}`; },

  // Ohne id: neues Training. Mit id: bearbeiten, Fortschritt und Wochen bleiben.
  _showTraining(id = null) {
    const char = window.currentCharacter;
    const t    = id ? this._training(char, id) : null;
    if (id && !t) return;
    const e      = s => this._esc(s);
    const skills = this._skills(char);
    const custom = t && !skills.some(s => s.name === t.skillName);
    ShipBattle._dialog(t ? 'Training bearbeiten' : 'Training hinzufügen', `
      <div class="eq-grid at-form">
        <label class="eq-wide">Skill<select id="tmSkill">
          <option value="">– Skill wählen –</option>
          ${skills.map(s => `<option value="${e(s.name)}" data-level="${this._level(s)}"${t?.skillName === s.name ? ' selected' : ''}>${e(s.name)} (${this._level(s) < 0 ? 'ungelernt' : this._level(s)})</option>`).join('')}
          <option value="__custom"${custom ? ' selected' : ''}>Anderer Skill …</option></select></label>
        <label class="eq-wide" id="tmCustomRow"${custom ? '' : ' hidden'}>Name des Skills<input id="tmCustom" type="text" maxlength="60" value="${custom ? e(t.skillName) : ''}"></label>
        <label>Von Level<input id="tmFrom" type="number" inputmode="numeric" min="0" max="8" value="${e(t?.fromLevel ?? 0)}"></label>
        <label>Zu Level<input id="tmTo" type="number" inputmode="numeric" min="0" max="9" value="${e(t?.toLevel ?? 1)}"></label>
        <label>Dauer (Wochen)<input id="tmDuration" type="number" inputmode="numeric" min="1" max="520" value="${t ? this._duration(t) : 8}"></label>
        <label>Methode<select id="tmMethod">${Object.entries(this._METHODS).map(([k, l]) => `<option value="${k}"${t?.method === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
        <label>Start (In-Game)<input id="tmStart" type="text" placeholder="1105-03" value="${e(t ? t.startDate : char.activeJournalDate())}"></label>
        ${t?.completed ? `<label>Abgeschlossen am<input id="tmDone" type="text" placeholder="1105-07" value="${e(t.completedDate)}"></label>` : ''}
        <label class="eq-wide">Notizen<input id="tmNotes" type="text" placeholder="Optional" value="${e(t?.notes)}"></label>
      </div>${this._actions('ok', t ? 'Speichern' : 'Hinzufügen')}`,
    (_, o) => {
      const val = sel => o.querySelector(sel).value.trim();
      const picked = val('#tmSkill');
      let skillName = picked === '__custom' ? val('#tmCustom') : picked;
      if (!skillName) { this._error(o, 'Bitte einen Skill wählen.', picked ? '#tmCustom' : '#tmSkill'); return; }
      skillName = this._findSkill(window.currentCharacter, skillName)?.name || skillName;
      const num = (sel, text) => {
        const n = parseInt(val(sel));
        if (isNaN(n) || n < (sel === '#tmDuration' ? 1 : 0)) { this._error(o, text, sel); return null; }
        return n;
      };
      // Alte Einträge können mit -3 (ungelernt) beginnen
      const fromLevel = t && val('#tmFrom') === String(t.fromLevel) ? t.fromLevel : num('#tmFrom', 'Bitte das Start-Level eintragen.');
      if (fromLevel === null) return;
      const toLevel = num('#tmTo', 'Bitte das Ziel-Level eintragen.');
      if (toLevel === null) return;
      const durationWeeks = num('#tmDuration', 'Bitte die Dauer eintragen.');
      if (durationWeeks === null) return;
      const values = { skillName, fromLevel, toLevel, durationWeeks, method: val('#tmMethod'), startDate: val('#tmStart'), notes: val('#tmNotes') };
      if (t?.completed) values.completedDate = val('#tmDone');
      ShipBattle._closeDialog();
      if (t) { this._changeTraining(id, x => Object.assign(x, values)); return; }
      this._change(c => {
        c.training = [...(c.training || []), {
          id: this._newId('tr'), ...values, progressWeeks: 0, completed: false, completedDate: '',
          updatedAt: new Date().toISOString(), _deleted: false, deletedAt: null,
        }];
      });
    });
    document.getElementById('tmSkill').addEventListener('change', e2 => {
      const opt = e2.target.selectedOptions[0];
      document.getElementById('tmCustomRow').hidden = opt.value !== '__custom';
      if (opt.value === '__custom') document.getElementById('tmCustom').focus();
      if (!opt.dataset.level) return;
      const lvl = parseInt(opt.dataset.level);
      document.getElementById('tmFrom').value = Math.max(0, lvl);
      document.getElementById('tmTo').value   = lvl + 1 > 0 ? lvl + 1 : 0;
    });
  },

  _showComplete(id) {
    const char = window.currentCharacter, t = this._training(char, id);
    if (!t) return;
    const known = this._findSkill(char, t.skillName), now = this._level(known);
    const to    = parseInt(t.toLevel) || 0;
    const label = !known ? `„${this._esc(t.skillName)}“ mit Level ${to} anlegen`
      : `Skill-Level auf ${to} setzen (jetzt ${now < 0 ? 'ungelernt' : now})`;
    ShipBattle._dialog('Training abschließen', `
      <p class="gb-hint">${this._esc(t.skillName)} ${this._esc(t.fromLevel)} → ${to}, ${this._methodLabel(t.method)}</p>
      <div class="gb-fields gb-fields-1"><label>Abgeschlossen am (In-Game)<input id="tcDate" type="text" placeholder="1105-07"
        value="${this._esc(this._addTrainingWeeks(t.startDate, this._duration(t)) || char.activeJournalDate())}"></label></div>
      <label class="at-check-row"><input id="tcSkill" type="checkbox"${now < to ? ' checked' : ''}> ${label}</label>
      ${this._actions('ok', 'Abschließen')}`,
    (_, o) => {
      const date = o.querySelector('#tcDate').value.trim(), setSkill = o.querySelector('#tcSkill').checked;
      ShipBattle._closeDialog();
      this._changeTraining(id, (x, c) => {
        x.completed = true;
        x.completedDate = date;
        if (setSkill) this._setSkill(c, x.skillName, to);
      });
    });
  },

  // ── Speichern ────────────────────────────────────────────────────────────

  save(character) {
    const root = document.querySelector('#attributes-page .at-page');
    if (!App.editMode || !root) return;

    const num = el => { const n = parseInt(el.value); return isNaN(n) ? null : Math.max(0, n); };
    new Set([...root.querySelectorAll('input[data-dirty][data-attr]')].map(i => i.dataset.attr)).forEach(key => {
      const a   = this._attr(character, key), psi = key === 'psi';
      const val = num(root.querySelector(`.at-value[data-attr="${key}"]`));
      const cur = num(root.querySelector(`.at-current[data-attr="${key}"]`));
      // Leeres Feld: Psi heißt „keine“, sonst bleibt der bisherige Wert
      const value   = val ?? (psi ? -1 : a.max);
      const current = psi && val === null ? -1 : cur ?? (a.current < 0 ? value : a.current);
      const old     = character.attributes[key];
      character.attributes[key] = {
        ...(typeof old === 'object' ? old : {}), value, current,
        dm: psi && current === 0 ? 0 : this.calculateDM(current),
      };
    });

    root.querySelectorAll('[data-skill][data-dirty]').forEach(out => {
      const level = parseInt(out.dataset.level), skill = character.skills.find(s => s.name === out.dataset.skill);
      if (skill && !skill._deleted && this._level(skill) !== level) {
        skill.level     = level;
        skill.updatedAt = new Date().toISOString();
      }
      delete out.dataset.dirty;
    });
  },

  reset() {
    document.getElementById('attributes-page').innerHTML = '';
  },

  _applyFilter(root) {
    const term = this._filter.trim().toLowerCase();
    let hits = 0;
    root.querySelectorAll('.at-skill').forEach(row => {
      row.hidden = !row.dataset.name.includes(term);
      if (!row.hidden) hits++;
    });
    root.querySelector('.at-nohit').hidden = hits > 0;
    const rest = root.querySelector('.at-rest');
    if (rest) rest.open = term ? true : this._showUnlearned;
  },

  attachListeners() {
    const root = document.querySelector('#attributes-page .at-page');
    if (!root) return;

    root.addEventListener('click', e => {
      const el = e.target.closest('[data-act]');
      if (el && !el.disabled) this._run(el.dataset.act, el);
      // Nur ein Tipp des Nutzers zählt, nicht das Aufklappen durch die Suche
      const sum = e.target.closest('.at-rest > summary');
      if (sum && !this._filter.trim()) this._showUnlearned = !sum.parentElement.open;
    });

    const filter = document.getElementById('skillFilter');
    filter.addEventListener('input', () => { this._filter = filter.value; this._applyFilter(root); });
    if (this._filter) this._applyFilter(root);

    root.querySelectorAll('input[data-attr]').forEach(input => {
      input.addEventListener('input', () => {
        input.dataset.dirty = '1';
        const key = input.dataset.attr, cur = root.querySelector(`.at-current[data-attr="${key}"]`);
        // Ein unverletztes Attribut zieht „Aktuell“ mit
        if (input !== cur) {
          if (cur.dataset.follow) cur.value = input.value;
          this._updateLimit();
        } else delete cur.dataset.follow;
        const n = parseInt(cur.value);
        root.querySelector(`[data-dm="${key}"]`).textContent =
          isNaN(n) || (key === 'psi' && n <= 0) ? '–' : this._fmt(this.calculateDM(n));
      });
    });
    root.querySelectorAll('.at-current').forEach(cur => {
      if (cur.value === root.querySelector(`.at-value[data-attr="${cur.dataset.attr}"]`).value) cur.dataset.follow = '1';
    });
  }
};

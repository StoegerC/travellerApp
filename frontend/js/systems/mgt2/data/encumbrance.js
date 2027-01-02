/**
 * Traglast und Lagerort – Mongoose Traveller 2e (Explorer's Edition, S. 33)
 *
 * Ohne Malus trägt man STR + END + Athletics (Strength und Endurance) in kg,
 * bis zum Doppelten mit DM −2 auf alle körperlichen Aktionen.
 * Gegenstände ohne item.location gelten als am Körper getragen.
 */
const Encumbrance = {
  LOCATIONS: { body: 'Am Körper', ship: 'Schiff', storage: 'Lager' },
  PENALTY: -2,
  PHYSICAL: ['strength', 'dexterity', 'endurance'],

  locationOf(item) { return this.LOCATIONS[item.location] ? item.location : 'body'; },

  // Sonstiges zählt je Stück, auch „1,5“ ist eine gültige Angabe
  _weight(item) {
    const kg = Math.max(0, parseFloat(String(item.weight ?? '').replace(',', '.')) || 0);
    const n  = parseInt(item.quantity);
    return item.type === 'misc' ? kg * (Number.isNaN(n) ? 1 : Math.max(0, n)) : kg;
  },

  // Anteile der Grenze als [Beschriftung, Wert]; Verletzungen senken STR und END
  limitParts(character) {
    const athletics = ['Athletics: Strength', 'Athletics: Endurance']
      .reduce((sum, name) => sum + Math.max(0, TravellerSkills.ownLevel(character, name)), 0);
    return [
      ['STR', CombatPage._getAttr(character, 'strength').current],
      ['END', CombatPage._getAttr(character, 'endurance').current],
      ...(athletics ? [['Athletics', athletics]] : []),
    ];
  },

  state(character) {
    const sums = { body: 0, ship: 0, storage: 0 };
    let unweighed = 0;
    (character.equipment || []).filter(e => !e._deleted).forEach(e => {
      const kg = this._weight(e), loc = this.locationOf(e);
      sums[loc] += kg;
      if (loc === 'body' && !(parseFloat(String(e.weight ?? '').replace(',', '.')) >= 0)) unweighed++;
    });
    Object.keys(sums).forEach(k => { sums[k] = Math.round(sums[k] * 100) / 100; }); // 0.1 + 0.2
    const parts = this.limitParts(character);
    const limit = parts.reduce((s, p) => s + p[1], 0);
    const level = sums.body > limit * 2 ? 'max' : sums.body > limit ? 'over' : 'ok';
    return { sums, parts, limit, level, unweighed };
  },

  dm(character) { return this.state(character).level === 'ok' ? 0 : this.PENALTY; },
};

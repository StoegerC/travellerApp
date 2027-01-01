/**
 * Traveller Skills Daten
 */
const TravellerSkills = {
  skills: [
    "Admin",
    "Advocate",
    "Animals: Handling",
    "Animals: Training",
    "Animals: Veterinary",
    "Art",
    "Astrogation",
    "Athletics: Dexterity",
    "Athletics: Endurance",
    "Athletics: Strength",
    "Broker",
    "Carouse",
    "Deception",
    "Diplomat",
    "Drive: Hovercraft",
    "Drive: Mole",
    "Drive: Tracked",
    "Drive: Walker",
    "Drive: Wheeled",
    "Electronics: Comms",
    "Electronics: Computers",
    "Electronics: Remote Ops",
    "Electronics: Sensors",
    "Engineer: J-Drive",
    "Engineer: Life Support",
    "Engineer: M-Drive",
    "Engineer: Power Plant",
    "Explosives",
    "Flyer: Airship",
    "Flyer: Grav",
    "Flyer: Ornithopter",
    "Flyer: Rotor",
    "Flyer: Wing",
    "Gambler",
    "Gunner: Capital",
    "Gunner: Ortillery",
    "Gunner: Screen",
    "Gunner: Turret",
    "Gun Cbt: Archaic",
    "Gun Cbt: Energy",
    "Gun Cbt: Slug",
    "Heavy Wpns: Artillery",
    "Heavy Wpns: Man-Port.",
    "Heavy Wpns: Vehicle",
    "Investigate",
    "Jack-of-All-Trades",
    "Language",
    "Leadership",
    "Mechanic",
    "Medic",
    "Melee: Blade",
    "Melee: Bludgeon",
    "Melee: Natural",
    "Melee: Unarmed",
    "Navigation",
    "Persuade",
    "Pilot: Capital Ships",
    "Pilot: Small Craft",
    "Pilot: Spacecraft",
    "Profession",
    "Recon",
    "Science",
    "Seafarer: Ocean Ships",
    "Seafarer: Personal",
    "Seafarer: Sail",
    "Seafarer: Submarine",
    "Stealth",
    "Steward",
    "Streetwise",
    "Survival",
    "Tactics: Military",
    "Tactics: Naval",
    "Vacc Suit"
  ],

  getSkills() {
    return this.skills;
  },

  hasSkill(skillName) {
    return this.skills.includes(skillName);
  },

  UNTRAINED: -3,
  JACK: 'Jack-of-All-Trades',

  // Eigenes Level laut Liste, -3 = ungelernt
  ownLevel(character, name) {
    const s = (character.skills || []).find(k => k.name === name && !k._deleted);
    const n = parseInt(s?.level);
    return isNaN(n) || n < 0 ? this.UNTRAINED : n;
  },

  // Wer eine Spezialisierung gelernt hat, kann die übrigen derselben Gruppe auf
  // Level 0. Ausnahme Profession: dort zählt jede einzeln.
  level(character, name) {
    const own   = this.ownLevel(character, name);
    const group = n => n.split(':')[0].trim();
    if (own >= 0 || group(name) === 'Profession') return own;
    return (character.skills || []).some(s => group(s.name) === group(name) && this.ownLevel(character, s.name) >= 0)
      ? 0 : own;
  },

  // DM-Anteile für eine Probe als [Beschriftung, Wert]
  dmParts(character, name) {
    const level = this.level(character, name);
    if (level >= 0) return [[name, level]];
    const jack = Math.min(-level, this.ownLevel(character, this.JACK));
    return [[`${name} (ungelernt)`, level], ...(jack > 0 && name !== this.JACK ? [[this.JACK, jack]] : [])];
  },

  dm(character, name) {
    return this.dmParts(character, name).reduce((sum, p) => sum + p[1], 0);
  }
};

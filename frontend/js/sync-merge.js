/**
 * SyncMerge – Client-seitiges Merging für den persönlichen Charakter-Sync.
 *
 * Server bleibt bewusst opak (kennt nur den JSON-Blob + updated_at für die
 * optimistische Sperre, siehe backend/db.js) — der komplette Merge läuft hier.
 *
 * Granularität ist Item-Ebene, nicht Feld-Ebene: bearbeiten zwei Geräte
 * unterschiedliche Felder DESSELBEN Items, gewinnt die zeitlich spätere
 * Version komplett. Das ist eine bewusst akzeptierte Grenze (siehe Plan).
 *
 * Werte außerhalb von Listen (Attribute, Metadaten, systemData …) tragen
 * keinen Zeitstempel. Für sie merkt sich jedes Gerät den Fingerabdruck des
 * zuletzt abgeglichenen Stands (fingerprint()/base): hat nur die andere Seite
 * einen Wert geändert, gewinnt sie; sonst das eigene Gerät.
 */
const SyncMerge = {

  _EPOCH: '1970-01-01T00:00:00.000Z',

  _ts(item) {
    return Date.parse(item?.updatedAt || this._EPOCH) || 0;
  },

  _pickNewer(a, b) {
    return this._ts(a) >= this._ts(b) ? a : b;
  },

  /**
   * Merged zwei Arrays von Items mit `id`-Feld. Items, die nur auf einer
   * Seite existieren, werden übernommen. Items auf beiden Seiten: die
   * zeitlich spätere `updatedAt`-Version gewinnt komplett (deckt sowohl
   * Edit-vs-Edit als auch Tombstone-vs-Edit ab, da Löschen updatedAt auch
   * bumpt).
   */
  mergeArray(local, remote) {
    return this._mergeByKey(local, remote, 'id');
  },

  // unchanged(item): true, wenn der lokale Eintrag dem letzten Abgleich
  // entspricht. Entscheidet nur bei gleichem Zeitstempel (Altbestand).
  _mergeByKey(local, remote, key, unchanged = null) {
    local  = Array.isArray(local)  ? local  : [];
    remote = Array.isArray(remote) ? remote : [];

    const byKey = new Map();
    for (const item of remote) byKey.set(item[key], item);
    for (const item of local) {
      const other = byKey.get(item[key]);
      if (other && unchanged && this._ts(item) === this._ts(other) && unchanged(item)) continue;
      byKey.set(item[key], other ? this._pickNewer(item, other) : item);
    }
    return [...byKey.values()];
  },

  /**
   * Entfernt Tombstones, die älter als maxAgeDays sind. Läuft nebenbei bei
   * jedem Merge mit statt als eigener Cronjob (siehe Plan: akzeptiertes
   * Risiko, dass ein >90 Tage inaktives Gerät ein gelöschtes Item einmalig
   * wiederbeleben könnte).
   */
  purgeTombstones(items, maxAgeDays = 90) {
    if (!Array.isArray(items)) return items;
    const cutoff = Date.now() - maxAgeDays * 86400000;
    return items.filter(item => !(item?._deleted && Date.parse(item.deletedAt || 0) < cutoff));
  },

  _mergeArrayField(local, remote, unchanged = null) {
    return this.purgeTombstones(this._mergeByKey(local, remote, 'id', unchanged));
  },

  // ── Fingerabdruck des letzten Abgleichs ─────────────────────────────────

  _SEP: '\x1f',
  _NOTE_LISTS: ['sessions', 'persons', 'locations', 'quests'],

  // Alle Listen, die je Eintrag gemerged werden: [Pfad, Schlüsselfeld]
  _itemLists(mergeSpec) {
    return [
      ['equipment', 'id'],
      ...this._NOTE_LISTS.map(k => [`notes.${k}`, 'id']),
      ...['transactions', 'recurringItems', 'debts'].map(k => [`finances.${k}`, 'id']),
      ...Object.entries(mergeSpec?.arrays || {}).map(([p, k]) => [p, k === true ? 'id' : k]),
    ];
  },

  _at(data, path) { return path.split('.').reduce((o, k) => o?.[k], data); },

  // JSON mit sortierten Schlüsseln und ohne leere Objekte: weder die
  // Reihenfolge noch ein übrig gebliebenes {} ist eine Änderung
  canonical(value) {
    const clean = v => {
      if (Array.isArray(v)) return v.map(clean);
      if (!v || typeof v !== 'object') return v;
      const entries = Object.keys(v).sort().map(k => [k, clean(v[k])]).filter(([, x]) => x !== undefined);
      return entries.length ? Object.fromEntries(entries) : undefined;
    };
    return JSON.stringify(clean(value)) ?? '';
  },

  _hash(value) {
    const s = this.canonical(value);
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      a = Math.imul(a ^ c, 2654435761);
      b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  },

  // Guthaben ohne Buchung, siehe _mergedCash()
  _cashOffset(finances) {
    const sum = (finances?.transactions || []).reduce((s, t) => s + (t._deleted ? 0 : Number(t.amount) || 0), 0);
    return Math.round(((Number(finances?.cashCredits) || 0) - sum) * 100) / 100;
  },

  /**
   * Alle Einzelwerte ohne eigenen Zeitstempel: Map Pfad → Wert. Arrays, die
   * nicht je Eintrag gemerged werden, zählen als ein Wert. Bei Schiffen nur
   * das, was _mergeShip nicht über fieldTs oder je Eintrag regelt.
   */
  _values(data, mergeSpec) {
    const values = new Map();
    const skip = new Set([...this._itemLists(mergeSpec).map(([p]) => p),
      'finances.cashCredits', 'id', 'system', 'syncMode', '_syncMeta', ...(mergeSpec?.ships ? ['ships'] : [])]
      .map(p => p.split('.').join(this._SEP)));
    const visit = (node, prefix) => {
      for (const [k, v] of Object.entries(node)) {
        const path = prefix + k;
        if (v === undefined || skip.has(path)) continue;
        if (v && typeof v === 'object' && !Array.isArray(v)) visit(v, path + this._SEP);
        else values.set(path, v);
      }
    };
    visit(data || {}, '');
    if (typeof data?.finances?.cashCredits === 'number') {
      values.set(['finances', 'cashCredits'].join(this._SEP), this._cashOffset(data.finances));
    }
    if (mergeSpec?.ships) {
      const own = new Set([...this._SHIP_FIELDS, ...this._SHIP_MAPS, ...this._SHIP_LISTS.map(p => p.split('.')[0]),
        'fieldTs', 'id', '_deleted', 'deletedAt']);
      for (const ship of data?.ships || []) {
        if (ship._deleted) continue;
        visit(Object.fromEntries(Object.entries(ship).filter(([k]) => !own.has(k))), ['ships', ship.id, ''].join(this._SEP));
      }
    }
    return values;
  },

  /** Merkzettel des abgeglichenen Stands: Pfad bzw. Listeneintrag → Hash. */
  fingerprint(data, mergeSpec = {}) {
    const print = {};
    for (const [path, value] of this._values(data, mergeSpec)) print[path] = this._hash(value);
    for (const [path, key] of this._itemLists(mergeSpec)) {
      for (const item of this._at(data, path) || []) print[`#${path}${this._SEP}${item[key]}`] = this._hash(item);
    }
    return print;
  },

  _unchangedIn(base, path, key) {
    return base ? item => base[`#${path}${this._SEP}${item[key]}`] === this._hash(item) : null;
  },

  // Übernimmt fremde Werte, die hier seit dem letzten Abgleich unverändert sind
  _mergeValues(merged, local, remote, mergeSpec, base) {
    const lv = this._values(local, mergeSpec), rv = this._values(remote, mergeSpec);
    const offsetPath = ['finances', 'cashCredits'].join(this._SEP);
    for (const path of new Set([...rv.keys(), ...lv.keys()])) {
      const l = lv.get(path), r = rv.get(path);
      const hash = l === undefined ? undefined : this._hash(l);
      if (r !== undefined && hash === this._hash(r)) continue;
      const value = hash === base[path] ? r : l;
      if (path === offsetPath) {
        if (value !== undefined) merged.finances.cashCredits += value - (l ?? 0);
        continue;
      }
      let parts = path.split(this._SEP), node = merged;
      if (parts[0] === 'ships' && mergeSpec?.ships) {
        node = (merged.ships || []).find(s => String(s.id) === parts[1]);
        if (!node || node._deleted) continue;
        parts = parts.slice(2);
      }
      const last = parts.pop();
      for (const k of parts) {
        if (!node[k] || typeof node[k] !== 'object' || Array.isArray(node[k])) node[k] = {};
        node = node[k];
      }
      if (value === undefined) delete node[last];
      else node[last] = value;
    }
  },

  /**
   * Nach „Rückgängig“ bzw. dem Wiederherstellen einer Version: alles, was sich
   * gegenüber before unterscheidet, bekommt einen frischen Zeitstempel, und was
   * im alten Stand noch fehlte, einen Lösch-Vermerk. Sonst hält der nächste
   * Abgleich den alten Stand für veraltet und holt den neueren zurück.
   */
  restamp(restored, before, mergeSpec = {}, now = new Date().toISOString()) {
    const content = item => this.canonical({ ...item, updatedAt: undefined });
    const list = (after, prev, key) => {
      if (!Array.isArray(after) || !Array.isArray(prev)) return;
      const old = new Map(prev.map(i => [i[key], i]));
      for (const item of after) {
        const o = old.get(item[key]);
        old.delete(item[key]);
        if (!o || content(o) !== content(item)) item.updatedAt = now;
      }
      for (const o of old.values()) after.push(o._deleted ? o : { ...o, _deleted: true, deletedAt: now, updatedAt: now });
    };
    for (const [path, key] of this._itemLists(mergeSpec)) list(this._at(restored, path), this._at(before, path), key);
    if (!mergeSpec?.ships) return;
    const ships = new Map((before.ships || []).map(s => [s.id, s]));
    for (const ship of restored.ships || []) {
      const o = ships.get(ship.id);
      ships.delete(ship.id);
      if (!o) continue;
      if (!!o._deleted !== !!ship._deleted) ship.updatedAt = now;
      for (const path of this._SHIP_LISTS) list(this._at(ship, path), this._at(o, path), 'id');
    }
    for (const o of ships.values()) restored.ships.push(o._deleted ? o : { ...o, _deleted: true, deletedAt: now, updatedAt: now });
  },

  // Schiffsdaten, die mehrere Spieler ändern: werden feldweise nach fieldTs
  // gemerged statt „lokal gewinnt“. Die _SHIP_MAPS werden je Schlüssel
  // verglichen (z.B. "critHits.sensors"), die _SHIP_LISTS je Eintrag.
  // Bewusst nicht dabei: isCampaign und imageIndex (gelten nur lokal).
  _SHIP_FIELDS: ['hullCurrent', 'hullMax', 'structureCurrent', 'structureMax',
                 'armor', 'armorBase', 'fuelCurrent', 'fuelMax',
                 'name', 'class', 'tl', 'tonnage', 'owner', 'mDrive', 'jDrive', 'powerPlant',
                 'computer', 'sensors', 'cargoCapacity', 'operatingCost', 'notes',
                 'images', 'attachments', 'crewPositions'],
  _SHIP_MAPS:   ['critHits', 'critNotes', 'battle'],
  _SHIP_LISTS:  ['weapons', 'cargo', 'battleLog', 'salvos',
                 'finances.transactions', 'finances.recurringItems', 'finances.debts'],

  _shipPaths(...ships) {
    const paths = new Set(this._SHIP_FIELDS);
    for (const s of ships) {
      for (const m of this._SHIP_MAPS) Object.keys(s?.[m] || {}).forEach(k => paths.add(`${m}.${k}`));
      Object.keys(s?.fieldTs || {}).forEach(p => paths.add(p));
    }
    return [...paths];
  },

  _getShipField(ship, path) {
    const [a, b] = path.split('.');
    return b === undefined ? ship?.[a] : ship?.[a]?.[b];
  },

  _setShipField(ship, path, value) {
    const [a, b] = path.split('.');
    if (b === undefined) { ship[a] = value; return; }
    ship[a] = { ...ship[a] };
    if (value === undefined) delete ship[a][b];
    else ship[a][b] = value;
  },

  // Der spätere Zeitstempel gewinnt, bei Gleichstand (auch: beide ohne) lokal
  _mergeShipFields(merged, local, remote) {
    const lt = local.fieldTs || {}, rt = remote.fieldTs || {};
    for (const path of this._shipPaths(remote)) {
      if ((rt[path] || '') > (lt[path] || '')) {
        this._setShipField(merged, path, this._getShipField(remote, path));
      }
    }
    merged.fieldTs = { ...lt };
    for (const [path, ts] of Object.entries(rt)) {
      if (ts > (merged.fieldTs[path] || '')) merged.fieldTs[path] = ts;
    }
  },

  /**
   * Stempelt geänderte Zustandsfelder gegenüber dem zuletzt gespeicherten
   * Stand. Ein Feld mit bereits neuerem Stempel kam aus einem Merge und
   * behält ihn. Liefert true, wenn etwas gestempelt wurde.
   */
  stampShip(ship, prev, now = new Date().toISOString()) {
    if (!prev) return false;
    let stamped = false;
    for (const path of this._shipPaths(ship, prev)) {
      const a = JSON.stringify(this._getShipField(ship, path));
      const b = JSON.stringify(this._getShipField(prev, path));
      if (a === b || (ship.fieldTs?.[path] || '') > (prev.fieldTs?.[path] || '')) continue;
      ship.fieldTs = { ...ship.fieldTs, [path]: now };
      stamped = true;
    }
    return stamped;
  },

  /**
   * Merged ein einzelnes Schiff. Wird eines auf einer Seite gelöscht,
   * entscheidet _pickNewer über das ganze Schiff (keine Feld-Rekursion bei
   * Löschung). Sonst: _SHIP_FIELDS feldweise nach Zeitstempel, _SHIP_LISTS
   * je Eintrag, übrige Felder lokal-gewinnt. crewRoles wird hier NICHT angefasst — das übernimmt
   * bereits App._syncMyCampaignShips() separat.
   */
  _mergeShip(local, remote) {
    if (local?._deleted || remote?._deleted) return this._pickNewer(local, remote);

    const merged = { ...remote, ...local };
    this._mergeShipFields(merged, local, remote);
    merged.finances = { ...local.finances };
    for (const path of this._SHIP_LISTS) {
      this._setShipField(merged, path, this._mergeArrayField(this._getShipField(local, path), this._getShipField(remote, path)));
    }
    this.recalcCash(merged);
    return merged;
  },

  /**
   * Kassenstand = Summe der Buchungen. Jede Änderung am Kassenstand legt eine
   * Buchung an, darum reicht es, die Buchungen zu mergen; zwei gleichzeitige
   * Buchungen zählen so beide.
   */
  recalcCash(ship) {
    const tx = ship.finances?.transactions || [];
    if (tx.length) ship.finances.cashCredits = tx.reduce((sum, t) => sum + (t._deleted ? 0 : Number(t.amount) || 0), 0);
  },

  /**
   * Persönliches Guthaben: anders als beim Schiff kann es einen Anteil ohne
   * Buchung enthalten (Altbestand). Darum nur die Buchungen verrechnen, die
   * durch den Merge dazugekommen, geändert oder weggefallen sind.
   */
  _mergedCash(local, mergedTransactions) {
    const sum = list => (list || []).reduce((s, t) => s + (t._deleted ? 0 : Number(t.amount) || 0), 0);
    return (Number(local.cashCredits) || 0) + sum(mergedTransactions) - sum(local.transactions);
  },

  _mergeShips(local, remote) {
    local  = Array.isArray(local)  ? local  : [];
    remote = Array.isArray(remote) ? remote : [];

    const byId = new Map();
    for (const s of remote) byId.set(s.id, s);
    for (const s of local) {
      const other = byId.get(s.id);
      byId.set(s.id, other ? this._mergeShip(s, other) : s);
    }
    return this.purgeTombstones([...byId.values()]);
  },

  /**
   * Setzt merged[...path] auf das Array-Merge-Ergebnis von
   * local[...path]/remote[...path] (Punkt-Pfad, z.B. "career.terms").
   * keyField: true -> Merge-Key "id" (Standardfall, inkl. Tombstones);
   * String -> anderer Merge-Key (z.B. "name" bei MGT2-Skills).
   *
   * materialized verhindert einen stillen Datenverlust bei mehreren
   * Pfaden mit gemeinsamem Präfix (z.B. "career.terms" UND
   * "career.keyEvents"): das Zwischenobjekt "career" darf pro Merge-Lauf
   * nur EINMAL frisch aufgebaut werden, sonst würde der zweite Pfad das
   * bereits gemergte Ergebnis des ersten wieder überschreiben.
   */
  _mergeSpecPath(merged, local, remote, path, keyField, materialized, base = null) {
    const parts   = path.split('.');
    const lastKey = parts.pop();
    let mLocal = local, mRemote = remote, mMerged = merged, prefix = '';
    for (const k of parts) {
      prefix  = prefix ? `${prefix}.${k}` : k;
      mLocal  = mLocal?.[k]  || {};
      mRemote = mRemote?.[k] || {};
      if (!materialized.has(prefix)) {
        mMerged[k] = { ...mRemote, ...mLocal };
        materialized.add(prefix);
      }
      mMerged = mMerged[k];
    }
    const key = keyField === true ? 'id' : keyField;
    mMerged[lastKey] = this.purgeTombstones(this._mergeByKey(mLocal[lastKey], mRemote[lastKey], key, this._unchangedIn(base, path, key)));
  },

  /**
   * Merged zwei komplette Character.toJSON()-Objekte. localJson gewinnt als
   * Default für alle Skalar-Felder (metadata, attributes, radiationDose,
   * firstAidLog, activeShipId, campaignId, shipRoles, syncMode, system, id).
   *
   * Kern-Arrays (Log-Paket, Finanzen, Ausrüstung) sind für jedes Regelsystem
   * identisch und werden immer gemergt. System-spezifische Arrays (bei MGT2:
   * skills/training/career.*, Schiffe) kommen über den mergeSpec-Parameter —
   * der Kern kennt ihre Feldnamen nicht mehr. mergeSpec wird bewusst als
   * Parameter übergeben statt hier selbst z.B. über SystemRegistry
   * nachzuschlagen: diese Datei bleibt damit reines, umgebungsunabhängiges
   * Plain-JS (siehe Datei-Kopfkommentar) und lässt sich ohne Browser-Globals
   * testen. Der Aufrufer (app.js) übergibt App._system().mergeSpec.
   *
   * arrays: { "punkt.pfad": true | "keyName" } — true = Merge-Key "id",
   * String = anderer Key (z.B. "name" bei MGT2-Skills). ships: boolean —
   * eigenes Flag statt Pfad-Eintrag, weil Schiffe Sub-Merges für
   * weapons[]/finances.*[] brauchen (_mergeShips) statt eines einfachen
   * Array-Merges nach Key.
   *
   * base: fingerprint() des letzten gemeinsamen Stands. Ohne base gewinnt bei
   * Werten ohne Zeitstempel das eigene Gerät.
   */
  mergeCharacter(localJson, remoteJson, mergeSpec = {}, base = null) {
    // Kopie: _mergeValues schreibt in verschachtelte Objekte
    const local  = base ? JSON.parse(JSON.stringify(localJson || {})) : localJson || {};
    const remote = remoteJson || {};
    const merged = { ...remote, ...local };

    merged.equipment = this._mergeArrayField(local.equipment, remote.equipment, this._unchangedIn(base, 'equipment', 'id'));

    // Porträts haben keinen Zeitstempel, sonst gewinnt lokal. Ausnahme: ein
    // anderes Gerät hat die eingebetteten Bilder schon als Dateien ausgelagert
    // (EmbeddedImages) – dann nicht wieder zurückschreiben.
    const embedded = list => list.some(p => typeof p === 'string' && p.startsWith('data:'));
    const lp = local.metadata?.portraits, rp = remote.metadata?.portraits;
    if (Array.isArray(lp) && Array.isArray(rp) && lp.length === rp.length && embedded(lp) && !embedded(rp)) {
      merged.metadata = { ...local.metadata, portraits: rp };
    }

    const ln = local.notes  || {};
    const rn = remote.notes || {};
    merged.notes = { ...ln };
    for (const k of this._NOTE_LISTS) {
      merged.notes[k] = this._mergeArrayField(ln[k], rn[k], this._unchangedIn(base, `notes.${k}`, 'id'));
    }

    const lfi = local.finances  || {};
    const rfi = remote.finances || {};
    merged.finances = { ...lfi };
    merged.finances.transactions   = this._mergeArrayField(lfi.transactions,   rfi.transactions);
    if (typeof lfi.cashCredits === 'number') {
      merged.finances.cashCredits  = this._mergedCash(lfi, merged.finances.transactions);
    }
    merged.finances.recurringItems = this._mergeArrayField(lfi.recurringItems, rfi.recurringItems);
    merged.finances.debts          = this._mergeArrayField(lfi.debts,          rfi.debts);

    const spec = mergeSpec || {};
    const materialized = new Set();
    for (const [path, keyField] of Object.entries(spec.arrays || {})) {
      this._mergeSpecPath(merged, local, remote, path, keyField, materialized, base);
    }
    if (spec.ships) {
      merged.ships = this._mergeShips(local.ships, remote.ships);
    }
    if (base) this._mergeValues(merged, local, remote, spec, base);

    return merged;
  },
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = SyncMerge;
}

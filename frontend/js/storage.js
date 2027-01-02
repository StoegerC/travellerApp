/**
 * Storage – IndexedDB-Backend mit synchronem In-Memory-Cache.
 *
 * Öffentliche API bleibt vollständig synchron (saveCharacter, loadCharacter,
 * listCharacters, deleteCharacter). Einzig Storage.init() ist async und muss
 * einmalig beim App-Start awaited werden.
 *
 * Später auf einen Cloud-Provider wechseln:
 *   1. SyncProvider implementieren (push/pull/list mit gleicher Signatur)
 *   2. Storage._persist / Storage._delete gegen den Provider tauschen
 *   → Kein weiterer Code muss angefasst werden.
 */
const Storage = {
  _DB_NAME:        'traveller_charsheet',
  _DB_VERSION:     3,
  _STORE:          'characters',
  _VERSION_STORE:  'character_versions',
  _CAMPAIGN_STORE: 'campaigns',
  _LS_KEY:         'traveller_characters', // nur für Migration
  _MAX_VERSIONS:   30,
  lastError:       null,
  _db:             null,
  _cache:          [], // rohe JSON-Objekte aller Charaktere
  _suppressPush:   false, // gesetzt während _syncCloud()-Pull, um Ping-Pong zu verhindern
  _pushTimer:      null,

  // ── Initialisierung ────────────────────────────────────────────────────
  async init() {
    this._db    = await this._openDB();
    this._cache = await this._loadAllFromDB();
    await this._migrateFromLocalStorage();
  },

  _openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(this._DB_NAME, this._DB_VERSION);
      req.onupgradeneeded = e => {
        const db = e.target.result;
        const oldVer = e.oldVersion;
        if (oldVer < 1) db.createObjectStore(this._STORE, { keyPath: 'id' });
        if (oldVer < 2) db.createObjectStore(this._VERSION_STORE, { keyPath: 'id' });
        if (oldVer < 3) db.createObjectStore(this._CAMPAIGN_STORE, { keyPath: 'id' });
      };
      req.onsuccess = e => resolve(e.target.result);
      req.onerror   = e => reject(e.target.error);
    });
  },

  _loadAllFromDB() {
    return new Promise((resolve, reject) => {
      const req = this._db
        .transaction(this._STORE)
        .objectStore(this._STORE)
        .getAll();
      req.onsuccess = e => resolve(e.target.result || []);
      req.onerror   = e => reject(e.target.error);
    });
  },

  async _migrateFromLocalStorage() {
    const raw = localStorage.getItem(this._LS_KEY);
    if (!raw) return;
    try {
      const chars = JSON.parse(raw);
      for (const c of chars) {
        if (!this._cache.find(x => x.id === c.id)) {
          this._cache.push(c);
          await this._writeToDB(c);
        }
      }
      localStorage.removeItem(this._LS_KEY);
      console.info('Migration von localStorage nach IndexedDB abgeschlossen.');
    } catch (e) {
      console.error('Migration fehlgeschlagen:', e);
    }
  },

  // ── Interne DB-Operationen (async, fire-and-forget von außen) ──────────
  _writeToDB(json) {
    return new Promise((resolve, reject) => {
      const tx = this._db.transaction(this._STORE, 'readwrite');
      tx.objectStore(this._STORE).put(json);
      tx.oncomplete = resolve;
      tx.onerror    = e => reject(e.target.error);
    });
  },

  _deleteFromDB(id) {
    return new Promise((resolve, reject) => {
      const tx = this._db.transaction(this._STORE, 'readwrite');
      tx.objectStore(this._STORE).delete(id);
      tx.oncomplete = resolve;
      tx.onerror    = e => reject(e.target.error);
    });
  },

  // ── Öffentliche API (synchron via Cache) ───────────────────────────────
  saveCharacter(character) {
    this.lastError = null;
    try {
      const idx      = this._cache.findIndex(c => c.id === character.id);
      const prevJson = idx >= 0 ? this._cache[idx] : null;
      // Feld-Zeitstempel für gemeinsam geführte Schiffe (siehe SyncMerge)
      (character.ships || []).forEach(s =>
        SyncMerge.stampShip(s, prevJson?.ships?.find(p => p.id === s.id)));
      const json     = character.toJSON();
      // Dirty-Check: nur pushen wenn sich wirklich was geändert hat. Zentraler
      // Ort, weil praktisch jede Mutation im Code (auch Button-Klicks ohne
      // input/change-Event) über diese Funktion läuft. Verhindert u.a., dass
      // ein bloßer Tab-Wechsel im Lese-Modus eine veraltete lokale Kopie
      // ungefragt hochlädt und frischere Änderungen anderer Geräte überschreibt.
      const changed  = !prevJson || JSON.stringify(prevJson) !== JSON.stringify(json);
      if (idx >= 0) this._cache[idx] = json;
      else          this._cache.push(json);

      this._writeToDB(json).catch(e => {
        console.error('IndexedDB Schreibfehler:', e);
        this.lastError = e;
      });
      if (changed && !this._suppressPush && character.syncMode === 'cloud' && typeof App !== 'undefined') {
        clearTimeout(this._pushTimer);
        this._pushTimer = setTimeout(() => App._pushToCloud(), 500);
        // Ab jetzt gibt es eine noch nicht bestätigte Änderung -> Header-Anzeige
        // sofort auf "ungesichert" stellen (wird nach erfolgreichem Push grün).
        App._pendingPush = true;
        App._updateSyncIndicator?.();
      }
      return true;
    } catch (e) {
      console.error('Fehler beim Speichern:', e);
      this.lastError = e;
      return false;
    }
  },

  loadCharacter(id) {
    const data = this._cache.find(c => c.id === id);
    return data ? Character.fromJSON(data) : null;
  },

  getAllCharacters() {
    return this._cache.map(c => Character.fromJSON(c));
  },

  listCharacters() {
    return this._cache
      .map(c => ({ id: c.id, name: c.metadata?.name || 'Namenlos', system: c.system }))
      .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  },

  deleteCharacter(id) {
    this._cache = this._cache.filter(c => c.id !== id);
    this._deleteFromDB(id).catch(e => console.error('IndexedDB Löschfehler:', e));
    this.deleteVersionsForChar(id);
    localStorage.removeItem(`traveller_sync_base_${id}`);
  },

  // Entfernt beim Abmelden alle Cloud-synchronisierten Charaktere (+ deren
  // Versionsverlauf) und die komplette Kampagnen-Lokalkopie aus IndexedDB.
  // Rein lokale Charaktere (nie synchronisiert, an keinen Account gebunden)
  // bleiben unangetastet. Sicher, weil Cloud-Charaktere jederzeit vom Server
  // neu geladen werden koennen, sobald sich ihr Besitzer wieder anmeldet -
  // verhindert, dass auf einem geteilten Geraet nach einem Nutzerwechsel
  // fremde Charaktere weiterhin sichtbar/ladbar bleiben (siehe checkAuth/
  // owner_id-Durchsetzung im Backend, die diese Lokalkopie bisher umging).
  purgeCloudCharacters() {
    const cloudIds = this._cache.filter(c => c.syncMode === 'cloud').map(c => c.id);
    cloudIds.forEach(id => this.deleteCharacter(id));
    if (this._db) {
      const tx = this._db.transaction(this._CAMPAIGN_STORE, 'readwrite');
      tx.objectStore(this._CAMPAIGN_STORE).clear();
    }
    return cloudIds;
  },

  // ── Kampagnen ──────────────────────────────────────────────────────────
  saveCampaign(campaign) {
    if (!this._db || !campaign?.id) return;
    const tx = this._db.transaction(this._CAMPAIGN_STORE, 'readwrite');
    tx.objectStore(this._CAMPAIGN_STORE).put(campaign);
  },

  loadCampaign(id) {
    if (!this._db) return Promise.resolve(null);
    return new Promise((resolve, reject) => {
      const req = this._db.transaction(this._CAMPAIGN_STORE)
        .objectStore(this._CAMPAIGN_STORE).get(id);
      req.onsuccess = e => resolve(e.target.result || null);
      req.onerror   = e => reject(e.target.error);
    });
  },

  deleteCampaign(id) {
    if (!this._db) return;
    const tx = this._db.transaction(this._CAMPAIGN_STORE, 'readwrite');
    tx.objectStore(this._CAMPAIGN_STORE).delete(id);
  },

  // ── Versionsverlauf ────────────────────────────────────────────────────
  // meta.page: aktuell nur beim Beenden des Bearbeitungsmodus gesetzt (siehe
  // App.toggleEditMode) - hält fest, auf welcher Seite bearbeitet wurde.
  saveVersion(charId, json, meta = null) {
    if (!this._db) return;
    const version = { id: `${charId}_${Date.now()}`, charId, timestamp: Date.now(), data: json, page: meta?.page || null };
    const tx = this._db.transaction(this._VERSION_STORE, 'readwrite');
    tx.objectStore(this._VERSION_STORE).put(version);
    tx.oncomplete = () => this._pruneVersions(charId);
  },

  // Versions-IDs sind `${charId}_${timestamp}`, siehe saveVersion().
  _versionRange(charId) { return IDBKeyRange.bound(`${charId}_`, `${charId}_\uffff`); },
  _isVersionOf(charId, key) { return /^\d+$/.test(String(key).slice(charId.length + 1)); },

  // Nur die Schlüssel, neueste zuerst. Aufräumen und Löschen brauchen keine
  // Inhalte: 30 Versionen mit eingebetteten Bildern waren über 160 MB, die
  // früher bei jeder neuen Version komplett in den Speicher geladen wurden.
  _versionKeys(charId) {
    if (!this._db) return Promise.resolve([]);
    return new Promise((resolve, reject) => {
      const req = this._db.transaction(this._VERSION_STORE)
        .objectStore(this._VERSION_STORE).getAllKeys(this._versionRange(charId));
      req.onsuccess = e => {
        const time = key => Number(key.slice(charId.length + 1));
        resolve((e.target.result || []).filter(k => this._isVersionOf(charId, k)).sort((a, b) => time(b) - time(a)));
      };
      req.onerror = e => reject(e.target.error);
    });
  },

  // Für die Verlaufsliste: Kopfdaten ohne Inhalt, Eintrag für Eintrag gelesen
  listVersions(charId) {
    if (!this._db) return Promise.resolve([]);
    return new Promise((resolve, reject) => {
      const list = [];
      const req = this._db.transaction(this._VERSION_STORE)
        .objectStore(this._VERSION_STORE).openCursor(this._versionRange(charId));
      req.onsuccess = e => {
        const cursor = e.target.result;
        if (!cursor) { resolve(list.sort((a, b) => b.timestamp - a.timestamp)); return; }
        if (this._isVersionOf(charId, cursor.key)) {
          const { id, timestamp, page, data } = cursor.value;
          list.push({ id, timestamp, page, name: data?.metadata?.name || '' });
        }
        cursor.continue();
      };
      req.onerror = e => reject(e.target.error);
    });
  },

  loadVersion(versionId) {
    if (!this._db) return Promise.resolve(null);
    return new Promise((resolve, reject) => {
      const req = this._db.transaction(this._VERSION_STORE)
        .objectStore(this._VERSION_STORE).get(versionId);
      req.onsuccess = e => resolve(e.target.result || null);
      req.onerror   = e => reject(e.target.error);
    });
  },

  async _pruneVersions(charId) {
    this._deleteVersions((await this._versionKeys(charId)).slice(this._MAX_VERSIONS));
  },

  async deleteVersionsForChar(charId) {
    this._deleteVersions(await this._versionKeys(charId));
  },

  _deleteVersions(keys) {
    if (!keys.length) return;
    const store = this._db.transaction(this._VERSION_STORE, 'readwrite').objectStore(this._VERSION_STORE);
    keys.forEach(k => store.delete(k));
  },
};

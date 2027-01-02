/**
 * EmbeddedImages – lagert alte, direkt im Charakter eingebettete Bilder
 * (data:image/…;base64) einmalig als Dateien auf den Server aus.
 *
 * Grund (Messung 02.01.2027): ein Charakter mit 5,5 MB eingebetteten Bildern
 * wird bei jedem Speichern/Tabwechsel mehrfach kopiert und liegt zusätzlich in
 * jeder Version. Safari wuchs dadurch in 90 Sekunden auf über 2 GB und lud die
 * Seite neu.
 *
 * Ablauf: erst alle Bilder hochladen und zurücklesen, dann in einem Schritt
 * die Verweise setzen und speichern. Ohne bestätigten Upload bleibt das
 * eingebettete Bild unverändert stehen. Läuft nur nach erfolgreichem Abgleich
 * (siehe App._setSyncState), damit ein Gerät nicht auf einem alten Stand
 * arbeitet.
 */
const EmbeddedImages = {
  _RE: /^data:(image\/(?:jpeg|png|webp|gif));base64,/,
  _RETRY_MS: 10 * 60 * 1000, // nach einem Fehler nicht bei jedem Poll neu versuchen
  _running: false,
  _nextTry: 0,

  isEmbedded(v) { return typeof v === 'string' && this._RE.test(v); },

  /**
   * Besucht jedes eingebettete Bild: `image`-Felder (→ imageFileId) und
   * Bilderlisten portraits[]/images[], deren Einträge Datei-ID oder Bild sind.
   * visit(bild, { root, owner }) gibt die Datei-ID zurück oder nichts.
   * owner = nächster umgebender Eintrag mit id (dessen updatedAt zählt beim Merge).
   */
  _walk(node, visit, ctx = { root: null, owner: null }) {
    if (!node || typeof node !== 'object') return;
    if (!Array.isArray(node) && node.id && ctx.root) ctx = { ...ctx, owner: node };
    for (const [key, value] of Object.entries(node)) {
      const here = { ...ctx, root: ctx.root || key };
      if (key === 'image' && this.isEmbedded(value)) {
        if (node.imageFileId) continue;
        const id = visit(value, here);
        if (id) { node.imageFileId = id; node.image = null; }
      } else if ((key === 'portraits' || key === 'images') && Array.isArray(value)) {
        value.forEach((entry, i) => {
          const id = this.isEmbedded(entry) && visit(entry, here);
          if (id) value[i] = id;
        });
      } else {
        this._walk(value, visit, here);
      }
    }
  },

  // Gleiches Bild an mehreren Stellen → nur einmal
  find(data) {
    const found = new Map();
    this._walk(data, (image, { root, owner }) => { if (!found.has(image)) found.set(image, { root, refId: owner?.id }); });
    return found;
  },

  // ids: Map Bild → Datei-ID. Gibt die Anzahl ersetzter Bilder zurück.
  replace(data, ids, touch = false) {
    let n = 0;
    const now = new Date().toISOString();
    this._walk(data, (image, { owner }) => {
      const id = ids.get(image);
      if (!id) return null;
      n++;
      if (touch && owner) owner.updatedAt = now;
      return id;
    });
    return n;
  },

  _blob(image) {
    const type  = image.match(this._RE)[1];
    const bytes = Uint8Array.from(atob(image.slice(image.indexOf(',') + 1)), c => c.charCodeAt(0));
    return new Blob([bytes], { type });
  },

  async _upload(image, charId, { root, refId }) {
    const field = { metadata: 'portrait', equipment: 'equipmentImage', notes: 'personImage', ships: 'shipImage' }[root] || 'image';
    const blob  = this._blob(image);
    const r = await FileSync.upload(blob, { ownerType: 'character', ownerId: charId, field, refId });
    if (!r.ok) return null;
    // Erst wenn der Server die Datei vollständig zurückliefert, gilt sie als gesichert
    const res = await fetch(FileSync.getUrl(r.data.id), { signal: AbortSignal.timeout(60000) });
    return res.ok && (await res.blob()).size === blob.size ? r.data.id : null;
  },

  _blocked(charId) {
    const c = App.currentCharacter;
    return !c || c.id !== charId || c.syncMode !== 'cloud' || App._readOnlyView;
  },

  async run() {
    const charId = App.currentCharacter?.id;
    if (this._running || Date.now() < this._nextTry || this._blocked(charId) || App.editMode || !FileSync.getUrl('0'.repeat(32))) return;
    const found = this.find(App.currentCharacter);
    if (!found.size) return;
    this._running = true;
    try {
      const ids = new Map();
      for (const [image, where] of found) {
        if (this._blocked(charId)) return;
        const id = await this._upload(image, charId, where).catch(() => null);
        if (!id) { this._nextTry = Date.now() + this._RETRY_MS; break; }
        ids.set(image, id);
      }
      if (!ids.size) return;
      // Nicht unter einem offenen Formular austauschen
      while (!this._blocked(charId) && (App.editMode || App._isBusyEditing() || App._pushDrain)) {
        await new Promise(r => setTimeout(r, 1000));
      }
      if (this._blocked(charId)) return;
      const n = this.replace(App.currentCharacter, ids, true);
      if (!n) return;
      App._replaceInUndo(json => this.replace(json, ids));
      Storage.saveCharacter(App.currentCharacter);
      App.renderCurrentPage();
      App.showStatus(`${n} ${n === 1 ? 'Bild' : 'Bilder'} ausgelagert`, 'success');
    } finally {
      this._running = false;
    }
  },
};

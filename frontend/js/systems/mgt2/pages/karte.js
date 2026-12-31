/**
 * Karte – Travellermap-Integration als eigener Tab
 */
const KartePage = {
  _mapFocusId:       null,
  _mapScrollHandler: null,
  _mapResizeHandler: null,
  _slotObserver:     null,
  // Zuletzt angesteuerte Kartenposition — damit das Overlay beim Ein-/
  // Ausschalten bzw. nach Datenänderungen an derselben Stelle neu laden kann
  // (die Position nach eigenem Verschieben im iframe kennen wir nicht:
  // fremde Seite, Travellermap meldet sie nicht).
  _lastNav:          { sector: 'Spinward Marches', hex: '1910', scale: 32 },
  _appliedOverlay:   null,   // or=-String des aktuell geladenen iframes (Ersatzmodus)
  // Kartenmodus: 'native' = eigene Kartenseite (map-frame.html, exakte Hexe,
  // Overlay ohne Neuladen), 'fallback' = eingebettete Travellermap-Seite mit
  // URL-Overlay. Fällt nur zurück, wenn die eigene Seite scheitert.
  _mapMode:          'native',
  _frameReady:       false,
  _frameTimer:       null,
  _fallbackReason:   null,   // 'incompatible' | 'network' | 'timeout'
  _messageHandler:   null,
  _coordCache:       {},     // "Sektor|Hex" → {sx, sy} für Orte ohne gespeicherte Sektor-Koordinaten
  _OVERLAY_KEY:      'traveller_map_overlay',

  render(character) {
    return `<h2>Karte</h2>
    <div class="map-view">
      <div class="map-search-bar">
        <div class="map-search-wrap">
          <span class="map-search-icon">🔍</span>
          <input type="search" id="mapSearch" class="map-search-input"
                 placeholder="Planet oder System suchen …"
                 autocomplete="off" spellcheck="false">
          <div id="mapSearchSuggestions" class="map-suggestions"></div>
        </div>
      </div>
      ${this._overlayBarHtml(character)}
      <div id="mapIframeSlot" class="traveller-map-iframe"></div>
      <div id="mapWorldInfo" class="map-world-info" style="display:none"></div>
    </div>`;
  },

  save() {},

  attachListeners() {
    this._attachMapSearch();
    this._attachOverlayBar();
    this._initMapIframe();
  },

  // ── iframe-Lifecycle ─────────────────────────────────────────────────────

  hideMapIframe() {
    const host = document.getElementById('map-iframe-host');
    if (host) host.style.display = 'none';
    this._slotObserver?.disconnect();
    this._slotObserver = null;
    const content = document.querySelector('.content');
    if (this._mapScrollHandler) {
      content?.removeEventListener('scroll', this._mapScrollHandler);
      window.removeEventListener('resize', this._mapResizeHandler);
      this._mapScrollHandler = null;
      this._mapResizeHandler = null;
    }
  },

  _syncMapPos() {
    const slot = document.getElementById('mapIframeSlot');
    const host = document.getElementById('map-iframe-host');
    if (!slot || !host) { this.hideMapIframe(); return; }
    const r = slot.getBoundingClientRect();
    Object.assign(host.style, {
      display: 'block',
      top:    Math.round(r.top)    + 'px',
      left:   Math.round(r.left)   + 'px',
      width:  Math.round(r.width)  + 'px',
      height: Math.round(r.height) + 'px',
    });
  },

  _initMapIframe() {
    const iframe = document.getElementById('travellerMapFrame');
    if (!iframe) return;

    if (this._mapFocusId) {
      const focus = this._allLocations().find(l => l.id === this._mapFocusId);
      this._mapFocusId = null;
      if (focus?.mapSector && focus?.mapHex) {
        this._navigate({ sector: focus.mapSector, hex: focus.mapHex, scale: 64 });
      }
    } else if (!iframe.src || iframe.src === 'about:blank') {
      this._navigate(this._lastNav);
    } else {
      // Orte/Quests können sich seit dem letzten Besuch geändert haben.
      this._applyOverlay();
    }
    this._resolveMissingCoords();

    // Höhe des Karten-Slots ändert sich, wenn die Welteninfo unten auf-/
    // zugeht — der fixierte iframe-Host muss dann mitziehen.
    this._slotObserver?.disconnect();
    const slot = document.getElementById('mapIframeSlot');
    if (slot && typeof ResizeObserver !== 'undefined') {
      this._slotObserver = new ResizeObserver(() => this._syncMapPos());
      this._slotObserver.observe(slot);
    }

    const content = document.querySelector('.content');
    if (this._mapScrollHandler) {
      content?.removeEventListener('scroll', this._mapScrollHandler);
      window.removeEventListener('resize', this._mapResizeHandler);
    }
    const sync = () => this._syncMapPos();
    this._mapScrollHandler = sync;
    this._mapResizeHandler = sync;
    content?.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync, { passive: true });
    sync();
  },

  // ── Suche & Welteninfo ───────────────────────────────────────────────────

  _attachMapSearch() {
    const input     = document.getElementById('mapSearch');
    const suggestEl = document.getElementById('mapSearchSuggestions');
    if (!input || !suggestEl) return;
    let timer = null;

    const selectResult = (result) => {
      input.value = result.name;
      suggestEl.innerHTML = '';
      if (result.sector) {
        this._navigate({ sector: result.sector, hex: result.hex || null, scale: result.navScale });
      }
      this._showMapWorldInfo(result);
      document.querySelectorAll('.map-loc-chip').forEach(c => c.classList.remove('active'));
    };

    input.addEventListener('input', () => {
      const q = input.value.trim();
      clearTimeout(timer);
      suggestEl.innerHTML = '';
      if (q.length < 2) return;
      suggestEl.innerHTML = '<div class="loc-suggest-loading">⏳ Suche in Travellermap …</div>';
      timer = setTimeout(async () => {
        try {
          const res  = await fetch(`https://travellermap.com/api/search?q=${encodeURIComponent(q)}`, { mode: 'cors' });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const json = await res.json();
          const raw  = json.Results?.Items || [];
          const hits = raw.map(i => this._parseTravellermapHit(i)).filter(Boolean).slice(0, 10);
          if (!hits.length) {
            suggestEl.innerHTML = '<div class="loc-suggest-empty">Kein Treffer</div>';
            return;
          }
          suggestEl.innerHTML = hits.map((h, i) => `
            <div class="loc-suggest-item map-suggest-item" data-idx="${i}">
              <strong>${h.icon} ${this._esc(h.name)}</strong>
              <span>${this._esc(h.sublabel)}</span>
            </div>`).join('');
          suggestEl._hits = hits;
          suggestEl.querySelectorAll('.map-suggest-item').forEach(item => {
            item.addEventListener('mousedown', (e) => {
              e.preventDefault();
              const hit = suggestEl._hits?.[parseInt(item.dataset.idx)];
              if (hit) selectResult(hit);
            });
          });
        } catch {
          suggestEl.innerHTML = '<div class="loc-suggest-empty">⚠️ Travellermap nicht erreichbar</div>';
        }
      }, 320);
    });

    input.addEventListener('blur', () => setTimeout(() => { suggestEl.innerHTML = ''; }, 200));
  },

  _showMapWorldInfo(result) {
    const el = document.getElementById('mapWorldInfo');
    if (!el) return;
    const uwp        = result.type === 'world' ? this._decodeUWP(result.uwp) : null;
    const TYPE_LABEL = { world: 'System', sector: 'Sektor', subsector: 'Teilsektor' };
    const typeLabel  = TYPE_LABEL[result.type] || '';
    const locParts   = [typeLabel];
    if (result.sector && result.type !== 'sector') locParts.push(this._esc(result.sector));
    if (result.hex)    locParts.push(this._esc(result.hex));

    el.style.display = 'block';
    el.innerHTML = `
      <div class="map-wi-header">
        <div class="map-wi-name">
          <strong>${result.icon || ''} ${this._esc(result.name)}</strong>
          <span class="map-wi-loc">${locParts.join(' · ')}</span>
        </div>
        ${result.uwp ? `<code class="map-wi-uwp">${this._esc(result.uwp)}</code>` : ''}
        <button class="map-wi-close" id="mapWiClose">✕</button>
      </div>
      ${uwp ? `<div class="map-wi-stats">
        <span title="Raumhafen">🚀 ${this._esc(uwp.starport)}</span>
        <span title="Planetengröße">🌍 ${this._esc(uwp.size)}</span>
        <span title="Atmosphäre">💨 ${this._esc(uwp.atmosphere)}</span>
        <span title="Hydrosphäre">💧 ${this._esc(uwp.hydrosphere)}</span>
        <span title="Bevölkerung">👥 ${this._esc(uwp.population)}</span>
        <span title="Regierung">🏛 ${this._esc(uwp.government)}</span>
        <span title="Gesetzesstufe">⚖️ Gesetz ${this._esc(uwp.lawLevel)}</span>
        <span title="Technologiestufe">🔧 ${this._esc(uwp.techLevel)}</span>
      </div>` : ''}
      ${this._worldNotesHtml(result)}`;
    document.getElementById('mapWiClose')?.addEventListener('click', () => {
      el.style.display = 'none';
      document.querySelectorAll('.map-loc-chip').forEach(c => c.classList.remove('active'));
    });
    // Quests/Ort im Infofeld → Erwähnungs-Popover (wie im Journal)
    el.querySelectorAll('[data-pop-type]').forEach(btn => {
      btn.addEventListener('click', () => MentionPopover.open({ type: btn.dataset.popType, id: btn.dataset.popId, anchorEl: btn }));
    });
  },

  // ── Overlay: Orte & offene Quests ────────────────────────────────────────
  //
  // Normalfall: eigene Kartenseite (map-frame.html) mit Travellermaps
  // Kartenbibliothek — exakte Hexe, Overlay per Nachricht ohne Neuladen.
  // Alles Folgende beschreibt den ERSATZMODUS (eingebettete Travellermap-Seite),
  // der nur greift, wenn die eigene Kartenseite scheitert:
  // Travellermap ist eine fremde Seite im iframe — hineinzeichnen kann die
  // App nicht. Die Karte nimmt aber Rechteck-Overlays per URL entgegen
  // (or=x!y!w!h!farbe~…, Karten-Koordinaten, siehe travellermap.com/doc/api).
  // Pro eingetragenem System ein halbtransparent gefülltes Hex (grün =
  // besucht, blau = bekannt/Gerücht), Systeme mit offenen Quests zusätzlich
  // ein oranger Hex-Rahmen. Die Hexe sind aus Streifen zusammengesetzt; weil
  // Travellermap lange URLs ablehnt, kommen die Systeme nach Nähe zur
  // angesteuerten Position dran, bis das Budget voll ist.
  // Beschriftungen kann Travellermap nicht — Namen und Quests stehen
  // deshalb in der Leiste über der Karte bzw. im Infofeld darunter.
  // Nachteil: Overlay ändern = iframe neu laden (springt zur letzten
  // angesteuerten Position zurück).

  _overlayOn() {
    return localStorage.getItem(this._OVERLAY_KEY) !== '0';
  },

  _allLocations() {
    const char = window.currentCharacter;
    if (!char) return [];
    return [...NotesPage._dVisible(char).locations, ...NotesPage._extEntries('locations')];
  },

  _openQuestsFor(locId) {
    const char = window.currentCharacter;
    if (!char) return [];
    const quests = [...NotesPage._dVisible(char).quests, ...NotesPage._extEntries('quests')];
    return quests.filter(q => ['active', 'backlog'].includes(q.status || 'active')
                            && (q.locationIds || []).includes(locId));
  },

  // Sektor-Koordinaten (SectorX/Y) + Hex → Kartenkoordinaten, nach den
  // Formeln aus der Travellermap-API-Doku (Y-Achse zeigt nach oben).
  _mapXY(sx, sy, hex) {
    const hx = parseInt(String(hex).slice(0, 2), 10);
    const hy = parseInt(String(hex).slice(2, 4), 10);
    if ([sx, sy, hx, hy].some(v => !Number.isFinite(v))) return null;
    const wx = sx * 32 + (hx - 1);
    const wy = sy * 40 + (hy - 40);
    const ix = wx - 0.5;
    const iy = (wx % 2 === 0) ? wy - 0.5 : wy;
    return { x: ix * Math.cos(Math.PI / 6), y: -iy };
  },

  _sectorCoords(loc) {
    if (loc.mapX != null && loc.mapY != null && loc.mapX !== '' && loc.mapY !== '') {
      return { sx: Number(loc.mapX), sy: Number(loc.mapY) };
    }
    return this._coordCache[`${loc.mapSector}|${loc.mapHex}`] || null;
  },

  // Für die Karte relevante Orte, gruppiert nach System (Sektor+Hex) —
  // mehrere Orte im selben System ergeben einen Eintrag.
  _overlaySystems() {
    const bySys = new Map();
    for (const loc of this._allLocations()) {
      if (!loc.mapSector || !loc.mapHex) continue;
      const key = `${loc.mapSector}|${loc.mapHex}`;
      if (!bySys.has(key)) bySys.set(key, { key, sector: loc.mapSector, hex: loc.mapHex, locations: [], quests: [] });
      const sys = bySys.get(key);
      sys.locations.push(loc);
      for (const q of this._openQuestsFor(loc.id)) {
        if (!sys.quests.some(x => x.id === q.id)) sys.quests.push(q);
      }
    }
    for (const sys of bySys.values()) {
      sys.visited = sys.locations.some(l => l.status === 'visited');
      const c = sys.locations.map(l => this._sectorCoords(l)).find(Boolean);
      sys.pos = c ? this._mapXY(c.sx, c.sy, sys.hex) : null;
      sys.name = sys.locations.map(l => l.name).filter(Boolean).join(' / ') || `${sys.sector} ${sys.hex}`;
    }
    return [...bySys.values()].sort((a, b) =>
      (b.quests.length - a.quests.length) || (Number(b.visited) - Number(a.visited)) || a.name.localeCompare(b.name, 'de'));
  },

  // Travellermap kann im Overlay nur Kreise und Rechtecke zeichnen. Ein
  // Hex wird deshalb aus senkrechten Streifen zusammengesetzt (flache
  // Ober-/Unterkante, Höhe 1 Parsec). Rechtecke: x!y!w!h!farbe, wobei y die
  // OBERKANTE ist (Map-Y zeigt nach oben, das Rechteck wächst nach unten).
  _HEX_R: 1 / Math.sqrt(3),        // Eckradius eines Hex mit Höhe 1
  // Kurze #RGBA-Farben sparen URL-Länge.
  _OV_FILL_VISITED: '%230c56', // grün, ~40 % deckend
  _OV_FILL_KNOWN:   '%2327f7', // blau, ~47 % deckend
  _OV_QUEST:        '%23f60',  // orange, voll deckend
  // Travellermap lehnt URLs ab etwa 2 KB ab (HTTP 404; gemessen: 1940
  // Zeichen gehen, 2120 nicht). Gilt für die gesamte URL.
  _OV_MAX_URL: 1980,

  _hexHalfHeight(d) {
    const R = this._HEX_R;
    return Math.min(0.5, (R - Math.abs(d)) / R);
  },

  _ovRect(x, y, w, h, color) {
    const f = n => String(+n.toFixed(2));
    return `${f(x)}!${f(y)}!${f(w)}!${f(h)}!${color}`;
  },

  // Gefülltes Hex: Mittelteil + je n Streifen pro Seite.
  _hexFillRects(cx, cy, color, n = 3) {
    const R = this._HEX_R, w = (R / 2) / n;
    const out = [this._ovRect(cx - R / 2, cy + 0.5, R, 1, color)];
    for (let i = 0; i < n; i++) {
      const h = this._hexHalfHeight(R / 2 + (i + 0.5) * w);
      out.push(this._ovRect(cx + R / 2 + i * w, cy + h, w, 2 * h, color));
      out.push(this._ovRect(cx - R / 2 - (i + 1) * w, cy + h, w, 2 * h, color));
    }
    return out;
  },

  // Hex-Rahmen der Stärke t: Ober-/Unterkante + Stufen an den Schrägen.
  _hexRingRects(cx, cy, color, n = 4, t = 0.08) {
    const R = this._HEX_R, w = (R / 2) / n;
    const out = [
      this._ovRect(cx - R / 2, cy + 0.5, R, t, color),
      this._ovRect(cx - R / 2, cy - 0.5 + t, R, t, color),
    ];
    for (let i = 0; i < n; i++) {
      const d0 = R / 2 + i * w;
      const hOut = this._hexHalfHeight(d0);
      const hIn  = Math.max(0, this._hexHalfHeight(d0 + w) - t * 1.15);
      for (const x of [cx + d0, cx - d0 - w]) {
        if (hIn <= 0) { out.push(this._ovRect(x, cy + hOut, w, 2 * hOut, color)); continue; }
        out.push(this._ovRect(x, cy + hOut, w, hOut - hIn, color));
        out.push(this._ovRect(x, cy - hIn, w, hOut - hIn, color));
      }
    }
    return out;
  },

  // Kartenposition, um die herum die Markierungen priorisiert werden: das
  // zuletzt angesteuerte Hex, sofern dessen Sektor-Koordinaten bekannt sind.
  _navCenter(systems) {
    const nav = this._lastNav || {};
    const sameSector = systems.find(s => s.pos && s.sector === nav.sector);
    let c = null;
    if (sameSector) {
      const loc = sameSector.locations.find(l => this._sectorCoords(l));
      c = loc && this._sectorCoords(loc);
    }
    c = c || this._coordCache[`${nav.sector}|${nav.hex || '1620'}`] || null;
    return c ? this._mapXY(c.sx, c.sy, nav.hex || '1620') : null;
  },

  // Ergebnis: { param, shown, total } — param ist der or=-Parameter.
  _overlayData() {
    if (!this._overlayOn()) return { param: '', shown: 0, total: 0 };
    const systems = this._overlaySystems().filter(s => s.pos);
    const base = this._mapUrl(this._lastNav).length;
    const center = this._navCenter(systems);
    if (center) {
      const dist = s => Math.hypot(s.pos.x - center.x, s.pos.y - center.y);
      systems.sort((a, b) => dist(a) - dist(b));
    }
    // Erst feine Stufung versuchen; passt nicht alles in die URL, eine
    // gröbere (weniger Rechtecke pro Hex). Ferne Systeme fallen weg, wenn auch
    // die nicht reicht. Noch gröbere Rahmen sähen nur noch eckig aus.
    let best = null;
    for (const [fillN, ringN] of [[3, 4], [2, 3]]) {
      const parts = [];
      let len = base + 4, shown = 0; // "&or="
      for (const sys of systems) {
        const rects = this._hexFillRects(sys.pos.x, sys.pos.y, sys.visited ? this._OV_FILL_VISITED : this._OV_FILL_KNOWN, fillN);
        if (sys.quests.length) rects.push(...this._hexRingRects(sys.pos.x, sys.pos.y, this._OV_QUEST, ringN));
        const add = rects.join('~');
        if (len + add.length + 1 > this._OV_MAX_URL) continue; // evtl. passt ein kleineres
        parts.push(add);
        len += add.length + 1;
        shown++;
      }
      const res = { param: parts.length ? `or=${parts.join('~')}` : '', shown, total: systems.length };
      if (!best || res.shown > best.shown) best = res; // gleichstand → feinere Stufe behalten
      if (shown === systems.length) break;
    }
    return best;
  },

  _overlayParam() {
    return this._overlayData().param;
  },

  _mapUrl({ sector, hex, scale }) {
    let url = `https://travellermap.com/?sector=${encodeURIComponent(sector || '')}&scale=${scale || 32}&style=poster&options=87046`;
    if (hex) url += `&hex=${encodeURIComponent(hex)}`;
    return url;
  },

  _navigate({ sector, hex, scale }) {
    const iframe = document.getElementById('travellerMapFrame');
    if (!iframe || !sector) return;
    this._lastNav = { sector, hex: hex || null, scale: scale || 32 };
    if (this._mapMode === 'native') {
      if (!this._frameLoaded(iframe)) { this._loadNativeFrame(iframe); return; } // navigiert nach "ready"
      if (this._frameReady) this._postToFrame({ cmd: 'navigate', ...this._lastNav });
      return;
    }
    let url = this._mapUrl(this._lastNav);
    const oc = this._overlayParam();
    if (oc) url += `&${oc}`;
    this._appliedOverlay = oc;
    iframe.removeAttribute('sandbox');
    iframe.src = url;
  },

  // Overlay nach Daten-/Schalteränderung auffrischen: eigene Kartenseite
  // bekommt die Systeme per Nachricht (Position bleibt), im Ersatzmodus muss
  // die Travellermap-Seite mit neuer URL neu laden.
  _applyOverlay() {
    if (this._mapMode === 'native') {
      if (this._frameReady) this._postToFrame({ cmd: 'overlay', systems: this._nativeOverlaySystems() });
    } else if (this._overlayParam() !== this._appliedOverlay) {
      this._navigate(this._lastNav);
    }
  },

  _nativeOverlaySystems() {
    if (!this._overlayOn()) return [];
    return this._overlaySystems().filter(s => s.pos)
      .map(s => ({ x: s.pos.x, y: s.pos.y, visited: s.visited, quest: s.quests.length > 0 }));
  },

  _frameLoaded(iframe) {
    return !!iframe.src && iframe.src !== 'about:blank';
  },

  _postToFrame(msg) {
    document.getElementById('travellerMapFrame')?.contentWindow?.postMessage(msg, '*');
  },

  _loadNativeFrame(iframe) {
    this._frameReady = false;
    if (!this._messageHandler) {
      this._messageHandler = e => this._onFrameMessage(e);
      window.addEventListener('message', this._messageHandler);
    }
    // Eigener, undurchsichtiger Ursprung: fremder Code ohne Zugriff auf App-Daten.
    iframe.setAttribute('sandbox', 'allow-scripts');
    iframe.src = `map-frame.html?v=${encodeURIComponent(typeof APP_VERSION !== 'undefined' ? APP_VERSION : '')}`;
    clearTimeout(this._frameTimer);
    this._frameTimer = setTimeout(() => {
      if (!this._frameReady && this._mapMode === 'native') this._switchToFallback('timeout', 'Keine Antwort der Kartenseite');
    }, 20000);
  },

  _onFrameMessage(e) {
    const iframe = document.getElementById('travellerMapFrame');
    if (!iframe || e.source !== iframe.contentWindow) return;
    const d = e.data || {};
    if (d.source !== 'tm-frame' || this._mapMode !== 'native') return;
    if (d.type === 'ready') {
      clearTimeout(this._frameTimer);
      this._frameReady = true;
      this._postToFrame({ cmd: 'navigate', ...this._lastNav });
      this._postToFrame({ cmd: 'overlay', systems: this._nativeOverlaySystems() });
    } else if (d.type === 'error') {
      clearTimeout(this._frameTimer);
      this._switchToFallback(d.kind, d.message);
    } else if (d.type === 'navError') {
      console.warn('Karte: Position nicht gefunden', this._lastNav, d.message);
    }
  },

  _switchToFallback(reason, message) {
    console.warn(`Karte: Ersatzmodus (${reason})`, message || '');
    this._mapMode = 'fallback';
    this._fallbackReason = reason;
    this._frameReady = false;
    this._navigate(this._lastNav);
    if (App.currentPage === 'karte') this._refreshOverlayBar();
  },

  // Orte, die per Sternenkarte angelegt wurden, haben evtl. nur Sektorname +
  // Hex (keine SectorX/Y). Die fehlenden Koordinaten einmal bei Travellermap
  // nachschlagen (nur im Speicher gecacht) und dann das Overlay auffrischen.
  async _resolveMissingCoords() {
    const missing = this._allLocations().filter(l =>
      l.mapSector && l.mapHex && !this._sectorCoords(l) && !this._coordCache[`${l.mapSector}|${l.mapHex}`]);
    if (!missing.length) return;
    let found = false;
    for (const l of missing) {
      const key = `${l.mapSector}|${l.mapHex}`;
      if (this._coordCache[key] !== undefined) continue;
      this._coordCache[key] = null; // läuft/fehlgeschlagen → nicht erneut anfragen
      try {
        const res = await fetch(`https://travellermap.com/api/coordinates?sector=${encodeURIComponent(l.mapSector)}&hex=${encodeURIComponent(l.mapHex)}`, { mode: 'cors' });
        if (!res.ok) continue;
        const j = await res.json();
        const sx = j.sx ?? j.Sx ?? j.SX, sy = j.sy ?? j.Sy ?? j.SY;
        if (Number.isFinite(sx) && Number.isFinite(sy)) { this._coordCache[key] = { sx, sy }; found = true; }
      } catch { /* offline: Ort bleibt ohne Markierung, steht aber in der Liste */ }
    }
    if (found && App.currentPage === 'karte') {
      this._refreshOverlayBar();
      this._applyOverlay();
    }
  },

  _overlayBarHtml() {
    const systems = this._overlaySystems();
    const on = this._overlayOn();
    // Nur im Ersatzmodus begrenzt die URL-Länge die Zahl der Markierungen.
    const ov = on && this._mapMode === 'fallback' ? this._overlayData() : null;
    const chips = systems.map(sys => `
      <button type="button" class="map-sys-chip${sys.visited ? ' is-visited' : ''}" data-sys="${this._esc(sys.key)}"
              title="${this._esc(`${sys.sector} ${sys.hex}`)}">
        <span class="map-sys-dot"></span>${this._esc(sys.name)}${sys.quests.length ? `<span class="map-sys-quests">🎯 ${sys.quests.length}</span>` : ''}${sys.pos ? '' : '<span class="map-sys-nopos" title="Position wird ermittelt / unbekannt">?</span>'}
      </button>`).join('');
    return `<div class="map-overlay-bar" id="mapOverlayBar">
      <button type="button" id="mapOverlayToggle" class="map-overlay-toggle${on ? ' is-on' : ''}" aria-pressed="${on}">
        ${on ? '◉' : '○'} Overlay
      </button>
      ${on ? `<span class="map-legend">
        <span class="map-legend-item"><span class="map-sys-dot is-visited"></span>Besucht</span>
        <span class="map-legend-item"><span class="map-sys-dot"></span>Eingetragen</span>
        <span class="map-legend-item"><span class="map-sys-dot is-quest"></span>Offene ${this._esc(App._label('quests'))}</span>
      </span>
      <div class="map-sys-list">${chips || `<span class="map-sys-empty">Noch keine Orte mit Kartenverknüpfung</span>`}</div>
      ${ov && ov.shown < ov.total ? `<span class="map-ov-hint">${ov.total - ov.shown} weiter entfernte Systeme sind nicht markiert – zum Anzeigen oben antippen.</span>` : ''}` : ''}
      ${this._fallbackReason === 'incompatible' ? `<div class="map-ov-warn" role="status">
        ⚠️ <strong>Karte im Ersatzmodus – App-Update nötig.</strong>
        Travellermap hat seine Kartenbibliothek geändert, die App kann sie nicht mehr direkt nutzen.
        Die Karte funktioniert weiter, Markierungen werden aber nur vereinfacht (gestuft, begrenzte Anzahl) gezeigt.
      </div>` : ''}
    </div>`;
  },

  _refreshOverlayBar() {
    const bar = document.getElementById('mapOverlayBar');
    if (!bar) return;
    bar.outerHTML = this._overlayBarHtml();
    this._attachOverlayBar();
    this._syncMapPos();
  },

  _attachOverlayBar() {
    document.getElementById('mapOverlayToggle')?.addEventListener('click', () => {
      localStorage.setItem(this._OVERLAY_KEY, this._overlayOn() ? '0' : '1');
      this._refreshOverlayBar();
      this._applyOverlay();
    });
    document.querySelectorAll('.map-sys-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        const sys = this._overlaySystems().find(s => s.key === chip.dataset.sys);
        if (!sys) return;
        document.querySelectorAll('.map-sys-chip').forEach(c => c.classList.toggle('active', c === chip));
        this._navigate({ sector: sys.sector, hex: sys.hex, scale: 64 });
        const loc = sys.locations[0];
        this._showMapWorldInfo({
          type: 'world', icon: '🌐', name: sys.name, sector: sys.sector, hex: sys.hex, uwp: loc.uwp || '',
        });
      });
    });
  },

  // Zusatz fürs Infofeld: passt das gezeigte System zu eingetragenen Orten,
  // deren Status und die offenen Quests dort anzeigen.
  _worldNotesHtml(result) {
    if (result.type !== 'world' || !result.sector || !result.hex) return '';
    const sys = this._overlaySystems().find(s =>
      s.hex === result.hex && s.sector.toLowerCase() === String(result.sector).toLowerCase());
    if (!sys) return '';
    const locs = sys.locations.map(l => `
      <button type="button" class="map-wi-chip" data-pop-type="locations" data-pop-id="${this._esc(l.id)}">
        ${l.status === 'visited' ? '🟢' : '🔵'} ${this._esc(l.name || 'Ort')} · ${this._esc(NotesPage._locStatusLabel(l.status))}
      </button>`).join('');
    const quests = sys.quests.length
      ? sys.quests.map(q => `
        <button type="button" class="map-wi-chip map-wi-quest" data-pop-type="quests" data-pop-id="${this._esc(q.id)}">
          🎯 ${this._esc(q.title || 'Ohne Titel')}${q.status === 'backlog' ? ' <em>(Backlog)</em>' : ''}
        </button>`).join('')
      : `<span class="map-wi-none">Keine offenen ${this._esc(App._label('quests'))}</span>`;
    return `<div class="map-wi-notes">
      <div class="map-wi-row">${locs}</div>
      <div class="map-wi-row">${quests}</div>
    </div>`;
  },

  // ── Hilfsmethoden ────────────────────────────────────────────────────────

  _parseTravellermapHit(item) {
    if (item.World) {
      const w   = item.World;
      const hex = String(w.HexX).padStart(2,'0') + String(w.HexY).padStart(2,'0');
      return { type: 'world',     icon: '🌐', name: w.Name, sector: w.Sector || '', hex, uwp: w.Uwp || '',
               sublabel: `${w.Sector || ''} · ${hex}${w.Uwp ? ' · ' + w.Uwp : ''}`,
               navScale: 64 };
    }
    if (item.Sector) {
      const s    = item.Sector;
      const name = s.Names?.[0]?.Text || s.Name || '(Unbekannter Sektor)';
      return { type: 'sector',    icon: '🗺️', name, sector: name, hex: null, uwp: null,
               sublabel: 'Sektor', navScale: 8 };
    }
    if (item.Subsector) {
      const ss   = item.Subsector;
      const name = ss.Names?.[0]?.Text || ss.Name || '(Unbekannter Teilsektor)';
      return { type: 'subsector', icon: '📍', name, sector: ss.Sector || '', hex: null, uwp: null,
               sublabel: `Teilsektor · ${ss.Sector || ''}`, navScale: 16 };
    }
    return null;
  },

  _decodeUWP(uwp) {
    if (!uwp || uwp.length < 7) return null;
    const STARPORT = { A: 'Exzellent (A)', B: 'Gut (B)', C: 'Standard (C)', D: 'Gering (D)', E: 'Grenze (E)', X: 'Kein Raumhafen' };
    const ATMO = ['Keine', 'Spur', 'Sehr dünn (verg.)', 'Sehr dünn', 'Dünn (verg.)', 'Dünn', 'Standard', 'Standard (verg.)', 'Dicht', 'Dicht (verg.)', 'Exotisch', 'Korrosiv', 'Tödlich', 'Tödlich', 'Tödlich', 'Sonderform'];
    const GOV = ['Keine Reg.', 'Firmenherrschaft', 'Partizip. Demo.', 'Selbstverwaltung', 'Repräsent. Demo.', 'Feudal-Technokr.', 'Gefangenenwelt', 'Balkanisiert', 'Bürokratie', 'Imperialer Gouv.', 'Charismat. Dikt.', 'Charismat. Olig.', 'Totemist. Dikt.', 'Religiöse Dikt.', 'Religiöse Autokr.', 'Totalitäre Olig.'];
    const POP = ['Unbewohnt', 'Dutzende', 'Hunderte', 'Tausende', 'Zehntausende', 'Hunderttausende', 'Millionen', 'Zehnmillionen', 'Hundertmillionen', 'Milliarden+', 'Zig-Milliarden+'];
    const sp = uwp[0];
    const sz = parseInt(uwp[1], 16);
    const at = parseInt(uwp[2], 16);
    const hy = parseInt(uwp[3], 16);
    const pp = parseInt(uwp[4], 16);
    const gv = parseInt(uwp[5], 16);
    const ll = parseInt(uwp[6], 16);
    const tech = uwp.split('-')[1] || '';
    return {
      starport:    STARPORT[sp] || `Typ ${sp}`,
      size:        (isNaN(sz) || sz === 0) ? 'Asteroid' : `~${(sz * 1600).toLocaleString('de')} km Ø`,
      atmosphere:  ATMO[at] ?? `Code ${uwp[2]}`,
      hydrosphere: hy === 0 ? 'Wüste (0%)' : hy >= 10 ? 'Wasserreich (100%)' : `${hy * 10}% Wasser`,
      population:  POP[pp] || `Code ${uwp[4]}`,
      government:  GOV[gv] || `Code ${uwp[5]}`,
      lawLevel:    `${ll} / 9`,
      techLevel:   `TL-${parseInt(tech, 16) || tech}`,
    };
  },

  _esc(s) {
    return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  },
};

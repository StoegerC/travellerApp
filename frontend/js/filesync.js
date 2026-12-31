/**
 * FileSync – Upload/Download/Löschen echter Dateien (Phase 2), ersetzt
 * eingebettete Base64-Bilder im Charakter-/Kampagnen-JSON durch eine kurze
 * Datei-ID. Nutzt dieselben Zugangsdaten wie CloudSync (Worker-URL + API-Key).
 *
 * getUrl() liefert einen oeffentlichen Link ohne Authorization-Header, weil
 * <img src="..."> keinen Header mitschicken kann - die ID selbst ist eine
 * lange Zufallszeichenkette (siehe backend/routes/files.js).
 */
const FileSync = {

  // meta = { ownerType: 'character'|'campaign', ownerId, field, refId }
  // onProgress(anteil 0..1) optional: dann per XMLHttpRequest, weil fetch()
  // keinen Upload-Fortschritt meldet.
  async upload(file, meta, onProgress = null) {
    if (!CloudSync.isConfigured()) return { ok: false, error: 'Nicht konfiguriert' };
    if (onProgress) return this._uploadXhr(file, meta, onProgress);
    try {
      const form = new FormData();
      form.append('file', file);
      for (const [k, v] of Object.entries(meta || {})) {
        if (v != null) form.append(k, v);
      }
      const res = await fetch(`${CloudSync.getWorkerUrl()}/files`, {
        method:  'POST',
        headers: CloudSync._headers(), // kein Content-Type - Browser setzt die Multipart-Boundary selbst
        body:    form,
        // 100-MB-PDFs (siehe backend/routes/files.js Limit) brauchen auf
        // langsameren Verbindungen (Tailscale Funnel, mobiles Netz) deutlich
        // laenger als die vorherigen 30s - siehe auch das 30s-Timeout bei
        // CampaignSync.getCampaign fuer dieselbe Klasse Problem bei grossen Payloads.
        signal:  AbortSignal.timeout(300000),
      });
      if (!res.ok) return { ok: false, status: res.status };
      return { ok: true, data: await res.json() };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  },

  _uploadXhr(file, meta, onProgress) {
    return new Promise(resolve => {
      const form = new FormData();
      form.append('file', file);
      for (const [k, v] of Object.entries(meta || {})) {
        if (v != null) form.append(k, v);
      }
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${CloudSync.getWorkerUrl()}/files`);
      for (const [k, v] of Object.entries(CloudSync._headers())) xhr.setRequestHeader(k, v);
      xhr.timeout = 300000; // wie upload(), siehe Begruendung dort
      xhr.upload.onprogress = e => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
      xhr.onload = () => {
        if (xhr.status < 200 || xhr.status >= 300) { resolve({ ok: false, status: xhr.status }); return; }
        try { resolve({ ok: true, data: JSON.parse(xhr.responseText) }); }
        catch (e) { resolve({ ok: false, error: 'Ungültige Server-Antwort' }); }
      };
      xhr.onerror   = () => resolve({ ok: false, error: 'Netzwerkfehler' });
      xhr.ontimeout = () => resolve({ ok: false, error: 'Zeitüberschreitung' });
      xhr.send(form);
    });
  },

  // Verkleinert ein Bild vor dem Hochladen — aber nur, wenn es sich lohnt
  // (User-Wunsch 31.12.2026: Bilder mit viel Text sollen scharf bleiben).
  //
  // Kriterien:
  //   - Dateigröße > 1 MB  → Übertragung über den langsamen Tunnel spürbar
  //   - Pixelanzahl > 6 MP → Arbeitsspeicher beim Anzeigen (Breite × Höhe ×
  //     4 Byte, unabhängig von der Dateigröße: 6 MP ≈ 24 MB im iPad-Safari)
  // Bewusst Pixelanzahl statt längster Kante: ein langes, schmales Bild hat
  // wenige Pixel und bleibt unangetastet. 6 MP liegt knapp über dem
  // iPad-Pro-Bildschirm (2732 × 2048 ≈ 5,6 MP) — mehr wird nie sichtbar.
  //
  // Wenn verkleinert wird: Seitenverhältnis bleibt, Ziel höchstens 6 MP,
  // PNG bleibt PNG (Text/Screenshots ohne JPEG-Unschärfen), sonst JPEG 90 %.
  // Das Ergebnis wird nur genommen, wenn es kleiner ist; schlägt das
  // Dekodieren fehl, geht das Original hoch.
  _MAX_UPLOAD_BYTES:  1024 * 1024,
  _MAX_UPLOAD_PIXELS: 6_000_000,

  // maxPixels: Obergrenze je Upload-Stelle. Standard 6 MP für Bilder, die
  // einzeln groß angezeigt werden (Schiff, Ausrüstung). Bilder, die in
  // Listen zu vielen gleichzeitig erscheinen (Personen-Avatare), bekommen
  // eine niedrigere Grenze — der Browser dekodiert jedes angezeigte Bild in
  // voller Auflösung, auch als kleiner Avatar.
  async compressImage(file, quality = 0.9, maxPixels = this._MAX_UPLOAD_PIXELS) {
    if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type) && file.type !== '') return file;
    let url;
    try {
      url = URL.createObjectURL(file);
      const img = await new Promise((res, rej) => {
        const i = new Image();
        i.onload = () => res(i);
        i.onerror = rej;
        i.src = url;
      });
      const pixels  = img.naturalWidth * img.naturalHeight;
      const tooBig  = file.size > this._MAX_UPLOAD_BYTES;
      const tooMany = pixels > maxPixels;
      if (!tooBig && !tooMany) return file;

      const scale = tooMany ? Math.sqrt(maxPixels / pixels) : 1;
      const isPng = /png/i.test(file.type);
      // PNG ohne nötige Verkleinerung: neu kodieren bringt praktisch nichts.
      if (isPng && scale === 1) return file;

      const canvas = document.createElement('canvas');
      canvas.width  = Math.max(1, Math.round(img.naturalWidth  * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext('2d');
      if (!isPng) {
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise(res =>
        isPng ? canvas.toBlob(res, 'image/png') : canvas.toBlob(res, 'image/jpeg', quality));
      // Pixel-Reduktion immer übernehmen (Speicher), reine Neukodierung nur,
      // wenn sie die Datei wirklich kleiner macht.
      if (!blob) return file;
      return (tooMany || blob.size < file.size) ? blob : file;
    } catch (e) {
      return file;
    } finally {
      if (url) URL.revokeObjectURL(url);
    }
  },

  /**
   * Einheitlicher Bild-Upload mit sichtbarem Ablauf (User-Wunsch 31.12.2026:
   * der Upload lief bisher unsichtbar, und jede Upload-Stelle hatte eigene,
   * teils sehr harte Verkleinerungs-Grenzen). Hängt sich an ein
   * <input type=file>; legt sich ÜBER den preview-Container, statt ihn zu
   * ersetzen (Navigation/Knöpfe darin bleiben intakt):
   *   1. sofort die gewählte Datei (abgedunkelt) + "Wird vorbereitet …"
   *   2. "Wird hochgeladen … NN %" mit Fortschrittsbalken (compressImage-Regel)
   *   3. Erfolg: onUploaded(fileId) speichert. Ohne renderDone zeigt der
   *      Baustein selbst das Server-Bild im preview (Detail-Dialoge); mit
   *      renderDone(fileId, preview) übernimmt der Aufrufer die Anzeige,
   *      z.B. per Seiten-Rerender (Schiff, Portrait) oder eigenem Markup.
   *   4. Fehler: Overlay weg, Grund steht direkt unter der Vorschau.
   * lockEls (Speichern/Entfernen …) sind während des Uploads gesperrt.
   */
  _MAX_PICK_BYTES: 30 * 1024 * 1024,

  attachImageUpload({ input, preview, meta, onUploaded, renderDone = null, lockEls = [], maxPixels }) {
    if (!input || !preview) return;
    const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    input.addEventListener('change', async () => {
      const file = input.files[0];
      input.value = '';
      if (!file) return;
      preview._uplError?.remove(); // Meldung eines frueheren Versuchs
      preview._uplError = null;
      const showError = (msg) => {
        const p = document.createElement('p');
        p.className = 'upl-error';
        p.setAttribute('role', 'alert');
        p.textContent = `Upload fehlgeschlagen: ${msg}`;
        preview.insertAdjacentElement('afterend', p);
        preview._uplError = p;
        App.showStatus('Bild-Upload fehlgeschlagen', 'error');
      };
      if (file.size > this._MAX_PICK_BYTES) { showError('Datei größer als 30 MB.'); return; }

      const setLock = on => [input, ...lockEls].forEach(el => { if (el) el.disabled = on; });
      const localUrl = URL.createObjectURL(file);
      // Schmale Vorschau (Personenbild, 100 px) → nur Prozent statt Langtext
      const compact = preview.clientWidth > 0 && preview.clientWidth < 180;
      preview.classList.add('upl-host');
      preview.classList.toggle('upl-host-filled', preview.children.length > 0);
      const overlay = document.createElement('div');
      overlay.className = 'upl-overlay';
      overlay.innerHTML = `
        <img src="${esc(localUrl)}" class="upl-img is-pending" alt="">
        <div class="upl-status${compact ? ' is-compact' : ''}" role="status">
          <span class="upl-text">${compact ? '…' : 'Wird vorbereitet …'}</span>
          <span class="upl-bar"><span class="upl-bar-fill"></span></span>
        </div>`;
      preview.appendChild(overlay);
      const text = overlay.querySelector('.upl-text');
      const fill = overlay.querySelector('.upl-bar-fill');
      const cleanup = () => {
        overlay.remove();
        preview.classList.remove('upl-host', 'upl-host-filled');
      };
      setLock(true);
      try {
        const blob = await this.compressImage(file, 0.9, maxPixels || this._MAX_UPLOAD_PIXELS);
        const kb = Math.max(1, Math.round(blob.size / 1024));
        const sizeLabel = kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`;
        const label = pct => compact ? `${pct} %` : `Wird hochgeladen … ${pct} % (${sizeLabel})`;
        text.textContent = label(0);
        const result = await this.upload(blob, meta, p => {
          const pct = Math.round(p * 100);
          text.textContent = label(pct);
          fill.style.width = `${pct}%`;
        });
        if (!result.ok) {
          cleanup();
          showError(result.error === 'Nicht konfiguriert'
            ? 'Bilder brauchen Cloud-Sync (lokaler Charakter).'
            : (result.status === 401 || result.status === 403) ? 'Anmeldung abgelaufen – bitte neu anmelden.'
            : result.status === 413 ? 'Speicherplatz-Kontingent erschöpft.'
            : `Bitte erneut versuchen${result.error ? ` (${result.error})` : result.status ? ` (Fehler ${result.status})` : ''}.`);
          return;
        }
        onUploaded?.(result.data.id);
        cleanup();
        if (renderDone) { renderDone(result.data.id, preview); return; }
        preview.innerHTML = `
          <div class="upl-overlay upl-done">
            <img src="${esc(this.getUrl(result.data.id))}" class="upl-img" alt="">
            <div class="upl-status is-done" role="status"><span class="upl-text">✓ Bild gespeichert</span></div>
          </div>`;
        setTimeout(() => preview.querySelector('.upl-status.is-done')?.remove(), 2500);
      } catch (e) {
        cleanup();
        showError(e?.message || 'Unbekannter Fehler.');
      } finally {
        URL.revokeObjectURL(localUrl);
        setLock(false);
      }
    });
  },

  // Datei-IDs kommen ausschliesslich vom Server (crypto.randomBytes(16) als
  // Hex, siehe backend/routes/files.js) - alles andere ist manipulierter
  // Datenbestand (JSON-Import, Kampagnen-Sync von Mitspielern) und wird hier
  // zentral abgewiesen, bevor die ID in ein src/href-Attribut interpoliert wird.
  _ID_RE: /^[a-f0-9]{16,64}$/i,

  getUrl(fileId) {
    if (!fileId || !this._ID_RE.test(String(fileId))) return null;
    return `${CloudSync.getWorkerUrl()}/files/${fileId}`;
  },

  async remove(fileId) {
    // Gleiche ID-Validierung wie getUrl(): verhindert, dass eine manipulierte
    // "Datei-ID" wie "../char/<id>" per Pfad-Traversal einen ganz anderen
    // DELETE-Endpunkt trifft.
    if (!fileId || !this._ID_RE.test(String(fileId)) || !CloudSync.isConfigured()) return { ok: false };
    try {
      const res = await fetch(`${CloudSync.getWorkerUrl()}/files/${fileId}`, {
        method:  'DELETE',
        headers: CloudSync._headers(),
        signal:  AbortSignal.timeout(5000),
      });
      return { ok: res.ok };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  },
};

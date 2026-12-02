/**
 * Draggable – verschiebbare Popups/Dialoge (User-Wunsch 02.12.2026).
 *
 * Ein Popup (z.B. das Erwähnungs-Popover im Journal) verdeckt oft genau den
 * Text, den man gerade liest. Jedes Panel aus PANEL_SELECTOR bekommt deshalb
 * oben einen Ziehgriff (.drag-handle), über den es sich mit Finger oder Maus
 * verschieben lässt.
 *
 * Bewusst zentral statt an jeder Erzeugungsstelle: die Panels entstehen an
 * vielen Orten (imperativ per createElement, als Teil von page.render(), oder
 * per innerHTML-Neuaufbau innerhalb eines offenen Dialogs). Ein
 * MutationObserver erkennt jedes neu erscheinende Panel und rüstet den Griff
 * nach — neue Dialoge mit einer dieser Klassen sind automatisch verschiebbar.
 *
 * Bewusst NICHT verschiebbar: die App-Dialoge (.vh-modal: Laden, Cloud-
 * Einstellungen, Kampagne, Versionen), die Bild-Lightbox (Vollbild) und
 * Autocomplete-/Auswahllisten (hängen an ihrem Eingabefeld).
 *
 * Verschoben wird über die CSS-Eigenschaft `translate` — sie addiert sich zu
 * der bestehenden Positionierung (left/top des Popovers, Flex-Zentrierung der
 * Overlays, transform), ohne sie zu überschreiben. Die Verschiebung hängt am
 * Panel-Element und zusätzlich an dessen Overlay: baut ein Dialog seinen
 * Inhalt per innerHTML neu auf (z.B. Notiz-Modal Lesen → Bearbeiten), bleibt
 * er an der verschobenen Stelle.
 */
const Draggable = {
  PANEL_SELECTOR: [
    '.mention-popover',   // Journal: Personen/Orte/Quests (notes-popover.js)
    '.traits-modal',      // Ausrüstungs-Details, Schiffs-Notizen, DG-Details
    '.fin-modal',         // Finanzen: Buchung/Wiederkehrend/Schulden, Fracht
    '.fin-settle',        // Finanzen: Abrechnung wiederkehrender Posten
    '.training-modal',    // Werte: Training anlegen/abschließen
    '.cr-modal',          // Werdegang: Term bearbeiten
    '.dice-modal',        // Würfel-Widget
  ].join(', '),

  // Mindestens so viel vom Panel bleibt horizontal sichtbar, und der Griff
  // selbst bleibt immer im Bildschirm — sonst bekäme man es nicht zurück.
  _MIN_VISIBLE_X: 80,
  _HANDLE_H:      44,

  init() {
    if (this._observer) return;
    this._scan(document.body);
    this._observer = new MutationObserver(mutations => {
      for (const m of mutations) {
        // Kinder eines Panels ersetzt (innerHTML-Neuaufbau) → Griff fehlt evtl.
        if (m.target.nodeType === 1 && m.target.matches(this.PANEL_SELECTOR)) {
          this._enhance(m.target);
        }
        m.addedNodes.forEach(node => { if (node.nodeType === 1) this._scan(node); });
      }
    });
    this._observer.observe(document.body, { childList: true, subtree: true });
  },

  _scan(root) {
    if (root.matches?.(this.PANEL_SELECTOR)) this._enhance(root);
    root.querySelectorAll?.(this.PANEL_SELECTOR).forEach(p => this._enhance(p));
  },

  _enhance(panel) {
    if (panel.querySelector(':scope > .drag-handle')) return;
    const handle = document.createElement('div');
    handle.className = 'drag-handle';
    handle.title = 'Verschieben';
    handle.setAttribute('aria-hidden', 'true');
    handle.innerHTML = '<span class="drag-grip"></span>';
    panel.prepend(handle);

    const saved = panel._dragOffset || panel.parentElement?._dragOffset;
    if (saved) this._apply(panel, saved.x, saved.y);

    handle.addEventListener('pointerdown', (e) => this._start(e, panel, handle));
  },

  _apply(panel, x, y) {
    panel.style.translate = (x || y) ? `${x}px ${y}px` : '';
    panel._dragOffset = { x, y };
    if (panel.parentElement && panel.parentElement !== document.body) {
      panel.parentElement._dragOffset = { x, y };
    }
    panel.classList.toggle('is-dragged', !!(x || y));
  },

  _start(e, panel, handle) {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    handle.setPointerCapture?.(e.pointerId);

    const start = panel._dragOffset || { x: 0, y: 0 };
    const rect  = panel.getBoundingClientRect();
    // Lage des Panels OHNE Verschiebung — Basis für das Begrenzen.
    const base  = { left: rect.left - start.x, right: rect.right - start.x, top: rect.top - start.y };
    const sx = e.clientX, sy = e.clientY;
    let moved = false;
    panel.classList.add('is-dragging');

    const onMove = (ev) => {
      let x = start.x + (ev.clientX - sx);
      let y = start.y + (ev.clientY - sy);
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 3) moved = true;
      const vw = window.innerWidth, vh = window.innerHeight;
      x = Math.min(x, vw - this._MIN_VISIBLE_X - base.left);
      x = Math.max(x, this._MIN_VISIBLE_X - base.right);
      y = Math.max(y, -base.top);
      y = Math.min(y, vh - this._HANDLE_H - base.top);
      this._apply(panel, Math.round(x), Math.round(y));
    };
    const onEnd = () => {
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onEnd);
      handle.removeEventListener('pointercancel', onEnd);
      panel.classList.remove('is-dragging');
      // Ein Ziehen, das über dem abgedunkelten Hintergrund endet, darf nicht
      // als "Tipp auf den Hintergrund" (= Popup schließen) zählen.
      if (moved) {
        const swallow = (ce) => { ce.stopPropagation(); ce.preventDefault(); };
        window.addEventListener('click', swallow, { capture: true, once: true });
        setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
      }
    };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onEnd);
    handle.addEventListener('pointercancel', onEnd);
  },
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => Draggable.init());
} else {
  Draggable.init();
}

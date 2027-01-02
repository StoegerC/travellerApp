/**
 * Ladesymbol für Bilder vom Server
 *
 * Beobachtet das ganze Dokument, damit keine Seite daran denken muss: jedes
 * <img> mit einer Server-Adresse bekommt .img-loading, bis es da ist, und
 * .img-failed, wenn es nicht geladen werden konnte. Lokale Bilder (data:,
 * blob:) sind sofort da und bleiben unberührt.
 */
const ImageLoading = {
  _DELAY: 120, // Bilder aus dem Browser-Cache sollen nicht aufblitzen

  init() {
    const done = (e, failed) => {
      const img = e.target;
      if (img?.tagName !== 'IMG') return;
      img.classList.remove('img-loading', 'img-unsized');
      if (failed && this._isRemote(img)) this._mark(img, 'img-failed');
      else img.classList.remove('img-failed');
    };
    // load/error steigen nicht auf, sind in der Capture-Phase aber sichtbar
    document.addEventListener('load',  e => done(e, false), true);
    document.addEventListener('error', e => done(e, true),  true);
    new MutationObserver(list => list.forEach(m => {
      if (m.type === 'attributes') this._watch(m.target);
      else m.addedNodes.forEach(n => {
        if (n.nodeType !== 1) return;
        this._watch(n);
        n.querySelectorAll('img').forEach(i => this._watch(i));
      });
    })).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
    document.querySelectorAll('img').forEach(i => this._watch(i));
  },

  _isRemote(img) { return /\/files\/[a-f0-9]+$/i.test(img.getAttribute('src') || ''); },

  _watch(img) {
    if (img.tagName !== 'IMG' || !this._isRemote(img) || img.complete) return;
    setTimeout(() => { if (img.isConnected && !img.complete) this._mark(img, 'img-loading'); }, this._DELAY);
  },

  _mark(img, cls) {
    img.classList.add(cls);
    // Ohne feste Größe im Layout (offsetParent: gerade sichtbar) wäre das Symbol unsichtbar
    if (img.offsetParent && (img.offsetWidth < 40 || img.offsetHeight < 40)) img.classList.add('img-unsized');
  },
};

if (document.body) ImageLoading.init();
else document.addEventListener('DOMContentLoaded', () => ImageLoading.init());

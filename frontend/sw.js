const CACHE = 'traveller-v3.77.0';

const ASSETS = [
  './',
  './index.html',
  './map-frame.html',
  './styles.css',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './js/cloudsync.js',
  './js/auth.js',
  './js/campaign.js',
  './js/dice-roller.js',
  './js/pdf-export.js',
  './js/filesync.js',
  './js/image-loading.js',
  './js/embedded-images.js',
  './js/markdown.js',
  './js/icons.js',
  './js/table-filter.js',
  './fonts/chakra-petch-500-latin.woff2',
  './fonts/chakra-petch-600-latin.woff2',
  './js/mention-autocomplete.js',
  './js/notes-popover.js',
  './js/draggable.js',
  './js/models/character.js',
  './js/sync-merge.js',
  './js/storage.js',
  './js/core-widgets.js',
  './js/pages/metadata.js',
  './js/pages/equipment.js',
  './js/pages/notes.js',
  './js/pages/notes-chronicle.js',
  './js/pages/career-background.js',
  './js/pages/finances.js',
  './js/systems/registry.js',
  './js/systems/mgt2/calendar.js',
  './js/systems/mgt2/manifest.js',
  './js/systems/mgt2/data/skills.js',
  './js/systems/mgt2/data/encumbrance.js',
  './js/systems/mgt2/pages/attributes.js',
  './js/systems/mgt2/pages/ship.js',
  './js/systems/mgt2/pages/ship-battle.js',
  './js/systems/mgt2/pages/career.js',
  './js/systems/mgt2/pages/notes-travellermap.js',
  './js/systems/mgt2/pages/karte.js',
  './js/systems/mgt2/pages/combat.js',
  './js/systems/universal/manifest.js',
  './js/systems/universal/pages/values.js',
  './js/systems/delta-green/manifest.js',
  './js/systems/delta-green/calendar.js',
  './js/systems/delta-green/pages/stats.js',
  './js/systems/delta-green/pages/combat.js',
  './js/systems/delta-green/pages/background.js',
  './js/app.js',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  // Nur Same-Origin-Requests cachen (App-Assets).
  // API-Aufrufe (CloudSync, CampaignSync, Travellermap) laufen direkt ums Netz –
  // sonst liefert der Cache veraltete Charakterdaten zurück.
  if (new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(
    caches.match(e.request).then(cached => cached || fetch(e.request))
  );
});

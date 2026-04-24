/* === SERVICE WORKER - Synchro-Link PWA ===
   Strategie:
   - App shell (HTML/CSS/JS/manifest): cache-first (aby hra běžela offline)
   - API requesty: network-only (žebříček a ukládání vyžadují aktuální data)
*/

const CACHE_VERSION = 'synchro-link-v1';
const APP_SHELL = [
    './',
    './index.html',
    './style.css',
    './game.js',
    './manifest.json'
];

// Instalace - nacachuj app shell
self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_VERSION)
            .then(cache => cache.addAll(APP_SHELL))
            .then(() => self.skipWaiting())
    );
});

// Aktivace - smazat staré cache
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then(keys =>
            Promise.all(
                keys.filter(k => k !== CACHE_VERSION).map(k => caches.delete(k))
            )
        ).then(() => self.clients.claim())
    );
});

// Fetch - rozhodnutí podle URL
self.addEventListener('fetch', (event) => {
    const url = new URL(event.request.url);

    // API requesty - necháme projít přímo (network-only)
    // Pokud selžou (offline), frontend je uloží do localStorage
    if (url.pathname.endsWith('.php')) {
        return; // nechte default fetch chování
    }

    // App shell - cache-first, fallback network
    event.respondWith(
        caches.match(event.request).then(cached => {
            if (cached) return cached;
            return fetch(event.request).then(response => {
                // Cachujeme pouze úspěšné GET odpovědi stejného originu
                if (event.request.method === 'GET' && response.ok && url.origin === self.location.origin) {
                    const clone = response.clone();
                    caches.open(CACHE_VERSION).then(cache => cache.put(event.request, clone));
                }
                return response;
            }).catch(() => {
                // Offline a není v cache - pokud HTML, vrátíme index.html
                if (event.request.mode === 'navigate') {
                    return caches.match('./index.html');
                }
            });
        })
    );
});

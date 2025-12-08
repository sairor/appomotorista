const APP_VERSION = '1.2.8';
const CACHE_NAME = `direcao-certa-v${APP_VERSION}`;
const ASSETS_TO_CACHE = [
    '/',
    '/index.html',
    '/css/style.css',
    '/js/app.js',
    '/manifest.json',
    '/icons/icon-192.png',
    '/icons/icon-512.png',
    '/lc.png',
    '/pix.jpeg',
    'https://cdn.jsdelivr.net/npm/chart.js',
    'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;700&display=swap'
];

self.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'GET_VERSION') {
        event.source.postMessage({
            type: 'VERSION',
            version: APP_VERSION
        });
    }
});

self.addEventListener('install', (event) => {
    self.skipWaiting();
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then((cache) => {
                return cache.addAll(ASSETS_TO_CACHE);
            })
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((cacheNames) => {
            return Promise.all(
                cacheNames.map((cacheName) => {
                    if (cacheName !== CACHE_NAME) {
                        return caches.delete(cacheName);
                    }
                })
            );
        }).then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    // 1. Filtro de segurança: Ignora requests que não começam com http (ex: chrome-extension://)
    if (!event.request.url.startsWith('http')) {
        return;
    }

    // 2. Filtro de APIs: Não cacheia chamadas ao Firebase/Google APIs
    if (event.request.url.includes('firebase') ||
        event.request.url.includes('googleapis.com') ||
        event.request.url.includes('firestore')) {
        return;
    }

    // 3. Estratégia de Cache: Stale-while-revalidate / Cache First falling back to Network
    event.respondWith(
        caches.match(event.request)
            .then((response) => {
                // Se achou no cache, retorna
                if (response) {
                    return response;
                }

                // Se não, busca na rede
                return fetch(event.request).then(
                    (networkResponse) => {
                        // Verifica se a resposta é válida antes de cachear
                        if (!networkResponse || networkResponse.status !== 200 || networkResponse.type !== 'basic') {
                            return networkResponse;
                        }

                        // Clona e salva no cache
                        const responseToCache = networkResponse.clone();
                        caches.open(CACHE_NAME)
                            .then((cache) => {
                                cache.put(event.request, responseToCache);
                            });

                        return networkResponse;
                    }
                );
            })
    );
});

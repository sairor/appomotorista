// ARQUIVO: sw.js
// ======================================================
// SERVICE WORKER (sw.js)
// Responsável pela funcionalidade offline (PWA)
// ======================================================

importScripts('js/version.js');

const CACHE_NAME = 'diario-de-bordo-v' + APP_VERSION;
const urlsToCache = [
    '/',
    'index.html',
    'css/style.css',
    'js/app.js',
    'js/version.js',
    'manifest.json',
    'icons/icon-192.png',
    'icons/icon-512.png',
    'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;700&display=swap',
    'https://fonts.gstatic.com/s/inter/v13/UcC73FwrK3iLTeHuS_fvQtMwCp50KnMa1ZL7W0Q5nw.woff2',
    'https://cdn.jsdelivr.net/npm/chart.js@3.7.0/dist/chart.min.js' // Chart.js para offline
];

// 1. Instalação
self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => {
                return cache.addAll(urlsToCache);
            })
            .catch(err => {
                console.error('Falha ao adicionar URLs ao cache:', err);
            })
    );
    self.skipWaiting();
});

// 2. Ativação (Limpa caches antigos)
self.addEventListener('activate', event => {
    const cacheWhitelist = [CACHE_NAME];
    event.waitUntil(
        caches.keys().then(cacheNames => {
            return Promise.all(
                cacheNames.map(cacheName => {
                    if (!cacheWhitelist.includes(cacheName)) {
                        console.log('Limpando cache antigo:', cacheName);
                        return caches.delete(cacheName);
                    }
                })
            );
        })
    );
    return self.clients.claim();
});

// 3. Fetch (Estratégia Cache-First, caindo para Network)
self.addEventListener('fetch', event => {
    // Ignora requisições que não são GET
    if (event.request.method !== 'GET') {
        return;
    }

    event.respondWith(
        caches.match(event.request)
            .then(cachedResponse => {
                // 1. Se tiver no cache, retorna do cache
                if (cachedResponse) {
                    return cachedResponse;
                }

                // 2. Se não, busca na rede
                return fetch(event.request)
                    .then(networkResponse => {
                        // 3. (Opcional) Salva a nova resposta no cache para a próxima vez
                        // Clona a resposta, pois ela só pode ser consumida uma vez
                        const responseToCache = networkResponse.clone();
                        
                        // Verifica se a resposta é válida e se o esquema da requisição é http ou https antes de cachear
                        if (networkResponse.ok && event.request.url.startsWith('http')) {
                            caches.open(CACHE_NAME)
                                .then(cache => {
                                    cache.put(event.request, responseToCache);
                                });
                        }
                        
                        return networkResponse;
                    })
                    .catch(() => {
                        // Em caso de falha na rede e sem cache, pode-se retornar uma página offline padrão
                        // return caches.match('offline.html');
                    });
            })
    );
});

// 4. Listener para a ação 'skipWaiting'
self.addEventListener('message', event => {
    if (event.data && event.data.action === 'skipWaiting') {
        self.skipWaiting();
    }
});
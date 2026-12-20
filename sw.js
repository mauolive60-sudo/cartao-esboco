/*
 * sw.js — Service Worker do Cartão de Esboço
 * Estratégia: cache-first (offline-first / 100% offline depois do primeiro acesso).
 * Cacheia todos os assets na instalação e atualiza em background quando há rede.
 * Nenhuma dependência externa: tudo servido da mesma pasta.
 */
const CACHE_NAME = 'cartao-esboco-cache-v2';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon.svg',
  './css/style.css',
  './js/storage.js',
  './js/timer.js',
  './js/app.js'
];

// Instalação: prepara o cache com todos os assets do app.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting()) // toma controle imediato
  );
});

// Ativação: limpa caches antigos de versões anteriores.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
    )).then(() => self.clients.claim())
  );
});

// Fetch: cache-first. Serve do cache mesmo offline; atualiza em background.
self.addEventListener('fetch', (event) => {
  // Só intercepta requisições GET do próprio escopo (mesma origem).
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) {
        // Atualização em background (sem bloquear): rede primeiro em segundo plano.
        fetch(event.request).then((res) => {
          if (res && res.ok) {
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, res));
          }
        }).catch(() => { /* offline: cache já respondeu */ });
        return cached;
      }
      // Não cacheado ainda: busca na rede e guarda, ou falha offline.
      return fetch(event.request).then((res) => {
        const copy = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        return res;
      }).catch(() => caches.match('./index.html')); // fallback offline total
    })
  );
});

/**
 * sw.js — Service Worker do FinControl
 * Permite instalação como PWA e cache dos arquivos principais.
 */

const CACHE_NAME = 'fincontrol-v9';

// arquivos que serão salvos no cache para funcionar offline
const ASSETS = [
  './',
  './index.html',
  './style.css',
  './utils.js',
  './storage.js',
  './virtualize.js',
  './dashboard.js',
  './accounts.js',
  './transactions.js',
  './reports.js',
  './export.js',
  './audit.js',
  './tools.js',
  './notifications.js',
  './app.js',
  './manifest.json',
  './icon-192.svg',
  './icon-512.svg',
];

// instala o service worker e faz cache dos arquivos
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

// ativa e limpa caches antigos
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// responde requisições: tenta rede primeiro, usa cache se offline
self.addEventListener('fetch', event => {
  // ignora requisições do Firebase (precisam de internet)
  if (event.request.url.includes('firestore.googleapis.com') ||
      event.request.url.includes('firebase') ||
      event.request.url.includes('gstatic.com')) {
    return;
  }

  event.respondWith(
    fetch(event.request)
      .then(response => {
        // atualiza cache com versão mais recente
        const clone = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});

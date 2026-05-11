/**
 * SERVICE WORKER – gestisce la cache per i file locali.
 * Le richieste a Firebase, TMDB e altri domini esterni vengono ignorate,
 * così da non rompere gli streaming in tempo reale.
 */

const CACHE_NAME = 'sebas-reviews-v7';

// Elenco dei file locali da mettere in cache.

const ASSETS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './firebase.js',
  './tmdb.js',
  './utils.js',
  './ui.js',
  './stats.js',
  './manifest.json'
];

// Installazione: salva i file nella cache
self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

// Attivazione: pulisce le vecchie cache
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

// Gestione delle richieste
self.addEventListener('fetch', (event) => {
  // 1. Gestiamo SOLO richieste GET verso il nostro stesso dominio.
  // Tutto il resto (Firebase, TMDB, POST, ecc.) passa invariato.
  if (event.request.method !== 'GET' || !event.request.url.startsWith(self.location.origin)) {
    return; // Non intercettiamo la richiesta → nessun errore
  }

  event.respondWith(
    caches.match(event.request).then((response) => {
      // Se troviamo il file in cache, lo restituiamo
      if (response) return response;

      // Altrimenti lo prendiamo dalla rete
      return fetch(event.request).then((res) => {
        // Mettiamo in cache solo risposte valide e locali
        if (!res || res.status !== 200 || res.type !== 'basic') {
          return res;
        }

        const responseToCache = res.clone();
        caches.open(CACHE_NAME).then((cache) => {
          cache.put(event.request, responseToCache);
        });
        return res;
      });
    }).catch(() => {
      // Se la rete non è disponibile e la richiesta è una navigazione,
      // mostriamo index.html (fallback offline)
      if (event.request.mode === 'navigate') {
        return caches.match('./index.html');
      }
    })
  );
});

// Messaggi (per skip waiting immediato)
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
/* ALFIERI SCIENCE PRO — Service Worker
 * Versione: v1.4.0
 * Strategia: cache-first per file locali, stale-while-revalidate per CDN,
 *            network-first per navigazione, fallback offline.html
 */

const VERSION = 'v1.4.0';
const CACHE_STATIC  = 'alfieri-static-'  + VERSION;
const CACHE_RUNTIME = 'alfieri-runtime-' + VERSION;

/* File locali da pre-cacheare all'installazione */
const STATIC_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './offline.html',
  './favicon.ico',
  './favicon.png',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-192-maskable.png',
  './icons/icon-512-maskable.png'
];

/* Host CDN da cachare a runtime (stale-while-revalidate) */
const CDN_HOSTS = [
  'cdn.jsdelivr.net'
];

/* -------------------------------------------------------------
   INSTALL — pre-cache statico + skipWaiting
   ------------------------------------------------------------- */
self.addEventListener('install', function(event){
  event.waitUntil(
    caches.open(CACHE_STATIC).then(function(cache){
      /* addAll fallisce se un solo asset manca; usiamo add singoli
         per essere resilienti a icone/favicon mancanti */
      return Promise.all(STATIC_ASSETS.map(function(url){
        return cache.add(url).catch(function(err){
          console.warn('[SW] Asset non cachato:', url, err && err.message);
          return null;
        });
      }));
    }).then(function(){
      return self.skipWaiting();
    })
  );
});

/* -------------------------------------------------------------
   ACTIVATE — pulizia cache vecchie + clients.claim
   ------------------------------------------------------------- */
self.addEventListener('activate', function(event){
  event.waitUntil(
    caches.keys().then(function(keys){
      return Promise.all(
        keys
          .filter(function(k){ return k !== CACHE_STATIC && k !== CACHE_RUNTIME; })
          .map(function(k){
            console.log('[SW] Cache eliminata:', k);
            return caches.delete(k);
          })
      );
    }).then(function(){
      return self.clients.claim();
    })
  );
});

/* -------------------------------------------------------------
   FETCH — strategia mista
   ------------------------------------------------------------- */
self.addEventListener('fetch', function(event){
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  /* 1. Navigazione: network-first → cache → index.html → offline.html */
  if (req.mode === 'navigate'){
    event.respondWith(
      fetch(req)
        .then(function(res){
          const copy = res.clone();
          caches.open(CACHE_RUNTIME).then(function(c){ c.put(req, copy); }).catch(function(){});
          return res;
        })
        .catch(function(){
          return caches.match(req)
            .then(function(r){ return r || caches.match('./index.html'); })
            .catch(function(){ return caches.match('./offline.html'); });
        })
    );
    return;
  }

  /* 2. CDN (MathJax, nerdamer): stale-while-revalidate */
  if (CDN_HOSTS.indexOf(url.hostname) >= 0){
    event.respondWith(
      caches.open(CACHE_RUNTIME).then(function(cache){
        return cache.match(req).then(function(cached){
          const network = fetch(req)
            .then(function(res){
              if (res && res.status === 200){
                cache.put(req, res.clone()).catch(function(){});
              }
              return res;
            })
            .catch(function(){ return cached; });
          return cached || network;
        });
      })
    );
    return;
  }

  /* 3. Stessa origine: cache-first → network → offline.html */
  if (url.origin === self.location.origin){
    event.respondWith(
      caches.match(req).then(function(cached){
        if (cached) return cached;
        return fetch(req)
          .then(function(res){
            if (res && res.status === 200){
              const copy = res.clone();
              caches.open(CACHE_RUNTIME).then(function(c){ c.put(req, copy); }).catch(function(){});
            }
            return res;
          })
          .catch(function(){ return caches.match('./offline.html'); });
      })
    );
    return;
  }

  /* 4. Altre origini: network-first → cache */
  event.respondWith(
    fetch(req).catch(function(){ return caches.match(req); })
  );
});

/* -------------------------------------------------------------
   MESSAGE — skipWaiting / clear cache
   ------------------------------------------------------------- */
self.addEventListener('message', function(event){
  if (!event.data) return;

  if (event.data.type === 'SKIP_WAITING'){
    self.skipWaiting();
  }

  if (event.data.type === 'CLEAR_CACHE'){
    event.waitUntil(
      caches.keys().then(function(keys){
        return Promise.all(keys.map(function(k){ return caches.delete(k); }));
      }).then(function(){
        return self.registration.unregister();
      })
    );
  }

  if (event.data.type === 'GET_VERSION'){
    event.ports[0] && event.ports[0].postMessage({ version: VERSION });
  }
});
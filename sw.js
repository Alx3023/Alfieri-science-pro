/* ALFIERI SCIENCE PRO — Service Worker */
const VERSION = 'v1.3.0';
const CACHE_STATIC = 'alfieri-static-' + VERSION;
const CACHE_RUNTIME = 'alfieri-runtime-' + VERSION;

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

const CDN_HOSTS = ['cdn.jsdelivr.net'];

self.addEventListener('install', function(event){
  event.waitUntil(
    caches.open(CACHE_STATIC).then(function(cache){
      return Promise.all(STATIC_ASSETS.map(function(url){
        return cache.add(url).catch(function(){ return null; });
      }));
    }).then(function(){ return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function(event){
  event.waitUntil(
    caches.keys().then(function(keys){
      return Promise.all(keys.filter(function(k){ return k !== CACHE_STATIC && k !== CACHE_RUNTIME; }).map(function(k){ return caches.delete(k); }));
    }).then(function(){ return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function(event){
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);

  if (req.mode === 'navigate'){
    event.respondWith(
      fetch(req).then(function(res){
        var copy = res.clone();
        caches.open(CACHE_RUNTIME).then(function(c){ c.put(req, copy); }).catch(function(){});
        return res;
      }).catch(function(){
        return caches.match(req).then(function(r){ return r || caches.match('./index.html'); });
      }).catch(function(){
        return caches.match('./offline.html');
      })
    );
    return;
  }

  if (CDN_HOSTS.indexOf(url.hostname) >= 0){
    event.respondWith(
      caches.open(CACHE_RUNTIME).then(function(cache){
        return cache.match(req).then(function(cached){
          var network = fetch(req).then(function(res){
            if (res && res.status === 200) cache.put(req, res.clone());
            return res;
          }).catch(function(){ return cached; });
          return cached || network;
        });
      })
    );
    return;
  }

  if (url.origin === self.location.origin){
    event.respondWith(
      caches.match(req).then(function(cached){
        if (cached) return cached;
        return fetch(req).then(function(res){
          if (res && res.status === 200){
            var copy = res.clone();
            caches.open(CACHE_RUNTIME).then(function(c){ c.put(req, copy); }).catch(function(){});
          }
          return res;
        }).catch(function(){ return caches.match('./offline.html'); });
      })
    );
    return;
  }

  event.respondWith(fetch(req).catch(function(){ return caches.match(req); }));
});
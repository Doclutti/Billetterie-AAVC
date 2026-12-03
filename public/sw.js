// public/sw.js
// Service worker de l'application de contrôle des billets (scope : /scanner).
// Il ne met en cache que les ressources statiques (JS/CSS/icônes) pour accélérer le démarrage.
// Les pages, les API et toute donnée de billet passent TOUJOURS par le réseau : aucune donnée
// personnelle n'est stockée sur le téléphone de l'ouvreur.

// Changer ce numéro purge les anciens caches des téléphones et navigateurs déjà installés
const CACHE_NAME = "scanner-statique-v2";

// En développement (localhost), les fichiers _next/static ne sont pas versionnés : on ne les met jamais en cache,
// sinon une ancienne version de l'application resterait affichée après une modification du code.
const EN_LOCAL = ["localhost", "127.0.0.1", "[::1]"].includes(self.location.hostname);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(["/icons/scanner-192.png", "/icons/scanner-512.png", "/zxing/zxing_reader.wasm"]))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cles) => Promise.all(cles.filter((c) => c !== CACHE_NAME).map((c) => caches.delete(c))))
      .then(() => self.clients.claim())
  );
});

function estStatique(url) {
  if (EN_LOCAL && url.pathname.startsWith("/_next/")) return false;
  return url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || url.pathname.startsWith("/zxing/");
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || !estStatique(url)) return;

  // Cache d'abord (les fichiers _next/static sont versionnés par leur nom), puis réseau
  event.respondWith(
    caches.match(request).then(
      (enCache) =>
        enCache ||
        fetch(request).then((reponse) => {
          if (reponse.ok) {
            const copie = reponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copie));
          }
          return reponse;
        })
    )
  );
});

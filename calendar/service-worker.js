"use strict";

const CACHE_VERSION = "j-live-pwa-v120-20261226-collapse";
const APP_SHELL = [
  "/calendar/",
  "/calendar/index.html",
  "/calendar/offline.html",
  "/calendar/styles.css?v=20261226p1",
  "/calendar/styles.css?v=20261226collapse1",
  "/calendar/site-config.js?v=20260808ea",
  "/calendar/site.js?v=20260925noavatarfallback1",
  "/calendar/analytics.js",
  "/calendar/favorites.js",
  "/calendar/favorites.js?v=20260729",
  "/calendar/visitor-utils.js?v=20261226p1",
  "/calendar/calendar-export.js?v=20261226p1",
  "/calendar/attendance.js?v=20260813",
  "/calendar/alerts.js",
  "/calendar/email-alerts.js?v=20260825conversion1",
  "/calendar/alerts/",
  "/calendar/alerts/index.html",
  "/calendar/search-utils.js?v=20260825conversion1",
  "/calendar/upcoming-spotlight.js?v=20261204",
  "/calendar/event-data.js?v=20261226p1",
  "/calendar/app.js?v=20261226collapse1",
  "/calendar/content.js",
  "/calendar/event.js?v=20261226p1meta1",
  "/calendar/data/events.json",
  "/calendar/data/historical-events.json",
  "/calendar/data/historical-events-2023.json",
  "/calendar/data/artist-aliases.json",
  "/calendar/data/festival-lineups.json",
  "/calendar/data/festival-artist-profiles.json",
  "/calendar/data/updates.json",
  "/calendar/artists/index.html",
  "/calendar/festivals/wonderlivet-2026.html",
  "/calendar/festivals/wonderlivet.js?v=20260827profiles1",
  "/calendar/assets/festivals/wonderlivet-2026-mark.png",
  "/calendar/assets/festivals/wonderlivet-2026-lineup.png",
  "/calendar/fanclubs/index.html",
  "/calendar/fanclubs/fanclubs.js",
  "/calendar/updates.html",
  "/calendar/weekly/index.html",
  "/calendar/weekly/archive",
  "/calendar/assets/brand/j-live-app-logo.png",
  "/calendar/about.html",
  "/calendar/contact.html",
  "/calendar/corrections.html",
  "/calendar/privacy.html",
  "/calendar/terms.html",
  "/calendar/guides/venues/",
  "/calendar/guides/verification.html"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("push", event => {
  let payload = {};
  try { payload = event.data?.json() || {}; } catch { payload = { body: event.data?.text() || "" }; }
  event.waitUntil(self.registration.showNotification(payload.title || "J-LIVE 예매 알림", {
    body: payload.body || "저장한 공연에 새로운 일정이 있습니다.",
    icon: "/calendar/assets/brand/j-live-app-logo.png",
    badge: "/calendar/assets/brand/j-live-app-logo.png",
    data: { url: payload.url || "/calendar/" }
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const url = event.notification.data?.url || "/calendar/";
  event.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(windows => {
    const existing = windows.find(client => "focus" in client);
    return existing ? existing.navigate(url).then(client => client.focus()) : clients.openWindow(url);
  }));
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE_VERSION).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== location.origin || (!url.pathname.startsWith("/calendar/") && url.pathname !== "/api/events")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then(response => {
          const copy = response.clone();
          caches.open(CACHE_VERSION).then(cache => cache.put(request, copy));
          return response;
        })
        .catch(() => caches.match(request).then(response => response || caches.match("/calendar/offline.html")))
    );
    return;
  }

  if (url.pathname === "/calendar/data/events.json" || url.pathname === "/api/events") {
    event.respondWith(
      fetch(request)
        .then(response => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then(cache => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(cached => {
      const network = fetch(request)
        .then(response => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then(cache => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});

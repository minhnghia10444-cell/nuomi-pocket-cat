"use strict";

const cacheName = "nuomi-nest-v7";
const assets = ["./", "./style.css?v=7", "./pet-state.js?v=7", "./pet.js?v=7", "./sync.js?v=7", "./lookup.js?v=7", "./voice.js?v=7", "./float.js?v=7", "./shortcut-setup.js?v=7", "./nuomi.png", "./manifest.webmanifest", "./apple-touch-icon.png", "./icon-192.png", "./icon-512.png"];
const assetUrls = new Set(assets.map((asset) => new URL(asset, self.registration.scope).href));

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(assets.map((asset) => new Request(new URL(asset, self.registration.scope), {
      cache: "reload",
      redirect: "error"
    })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith("nuomi-nest-") && name !== cacheName).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const page = request.mode === "navigate" && new URL(request.url).pathname === new URL(self.registration.scope).pathname;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  if (page) {
    event.respondWith(fetch(request).catch(() => caches.match(self.registration.scope)));
  } else if (assetUrls.has(request.url)) {
    event.respondWith(caches.match(request).then((saved) => saved || fetch(request)));
  }
});

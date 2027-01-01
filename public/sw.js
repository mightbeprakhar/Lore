// The service worker: keeps a copy of the app's own pages so Lore opens offline.
// Those pages hold no diary text. The text is loaded afterwards, in the browser.

const VERSION = new URL(self.location.href).searchParams.get("v");
const CACHE = `lore-${VERSION}`;
const PAGES = ["/", "/login", "/lore", "/write", "/letters", "/letters/write", "/letters/read", "/settings", "/your-data"];
const PATIENCE_MS = 4000;

self.addEventListener("install", (event) => {
  event.waitUntil(Promise.all(PAGES.map(storePage)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(removeOldCopies().then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate") event.respondWith(openPage(request, url));
  else if (url.pathname.startsWith("/_next/static/")) event.respondWith(openFile(request));
});

self.addEventListener("push", (event) => {
  const { title, body, path, tag } = event.data.json();
  event.waitUntil(self.registration.showNotification(title, { body, tag, icon: "/icon-192.png", data: { path } }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(openApp(event.notification.data.path));
});

async function openApp(path) {
  const windows = await self.clients.matchAll({ type: "window" });
  if (windows.length === 0) return self.clients.openWindow(path);
  await windows[0].focus();
  return windows[0].navigate(path);
}

async function storePage(path) {
  const cache = await caches.open(CACHE);
  const response = await fetch(path, { cache: "reload" });
  if (!response.ok) throw new Error(`Could not store ${path}`);
  const html = await response.clone().text();
  await cache.put(path, response);
  const files = new Set(html.match(/\/_next\/static\/[^"'\\\s<>)]+/g));
  await Promise.all([...files].map(async (file) => (await cache.match(file)) || cache.add(file)));
}

async function openPage(request, url) {
  const stored = await (await caches.open(CACHE)).match(url.pathname);
  if (!stored) return fetch(request);
  try {
    return await fetch(request, { signal: AbortSignal.timeout(PATIENCE_MS) });
  } catch {
    return stored;
  }
}

async function openFile(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put(request, response.clone());
    return response;
  } catch (error) {
    const stored = await cache.match(request);
    if (stored) return stored;
    throw error;
  }
}

async function removeOldCopies() {
  const names = await caches.keys();
  await Promise.all(names.filter((name) => name.startsWith("lore-") && name !== CACHE).map((name) => caches.delete(name)));
}

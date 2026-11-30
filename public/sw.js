self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", () => {
  // Сеть по умолчанию. Обработчик нужен, чтобы экран «Домой» мог поставить приложение.
});

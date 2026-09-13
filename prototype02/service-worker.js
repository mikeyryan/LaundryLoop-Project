"use strict";

self.addEventListener("push", event => {
  let message = { title: "LaundryLoop", body: "Your laundry status changed.", url: "/" };
  if (event.data) {
    try { message = { ...message, ...event.data.json() }; }
    catch { message.body = event.data.text(); }
  }

  event.waitUntil(self.registration.showNotification(message.title, {
    body: message.body,
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-96.png",
    tag: "laundryloop-session",
    renotify: true,
    data: { url: message.url || "/" }
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const targetUrl = new URL(event.notification.data?.url || "/", self.location.origin).href;

  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(windows => {
    const existing = windows.find(client => new URL(client.url).origin === self.location.origin);
    if (existing) return existing.navigate(targetUrl).then(client => client.focus());
    return self.clients.openWindow(targetUrl);
  }));
});

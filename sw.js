// 알림 표시와 누르면 해당 회의실 열기
self.addEventListener('push', e => {
  let m = {};
  try { m = e.data.json(); } catch {}
  if (m.badge && self.navigator.setAppBadge) e.waitUntil(self.navigator.setAppBadge(m.badge).catch(() => {}));
  e.waitUntil(self.registration.showNotification(m.title || 'AI 회의실', { body: m.body || '새 글이 있어요', tag: 'room-' + (m.room || 1), icon: 'icon.png', data: { room: m.room || 1 } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const room = e.notification.data.room, base = self.registration.scope.replace(/\/$/, '');
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const open = list.find(c => c.url.startsWith(base));
    if (open) { open.postMessage({ room }); return open.focus(); }
    return clients.openWindow(base + '#room=' + room);
  }));
});

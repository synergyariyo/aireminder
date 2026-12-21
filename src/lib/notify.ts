export type NotifyPermission = NotificationPermission | 'unsupported';

export function notificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function notifyPermission(): NotifyPermission {
  if (!notificationSupported()) return 'unsupported';
  return Notification.permission;
}

export async function requestNotifyPermission(): Promise<NotifyPermission> {
  if (!notificationSupported()) return 'unsupported';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function showNotification(title: string, body: string, tag = 'ai-reminder'): void {
 if (!notificationSupported() || Notification.permission !== 'granted') return;
 const opts: NotificationOptions & { vibrate?: number[] } = {
 body: body.slice(0, 240),
 icon: '/icon.png',
 badge: '/icon.png',
 tag,
 renotify: true,
 vibrate: [160, 80, 160],
 } as NotificationOptions & { vibrate?: number[] };
 // On phones, the service worker path is the reliable one. It also keeps its own tag,
 // so a goal reminder is not replaced by another notification.
 if ('serviceWorker' in navigator) {
 navigator.serviceWorker.ready
 .then((reg) => reg.showNotification(title, opts))
 .then(() => undefined)
 .catch(() => {
 try {
 const n = new Notification(title, opts);
 n.onclick = () => {
 window.focus();
 n.close();
 };
 } catch {
 /* ignore */
 }
 });
 return;
 }
 try {
 const n = new Notification(title, opts);
 n.onclick = () => {
 window.focus();
 n.close();
 };
 } catch {
 /* ignore */
 }
}

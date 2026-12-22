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

/** Save this device for push notifications, so reminders arrive even when the app is closed.
 * Call after the user allows notifications. Returns true when this device is saved. */
export async function savePushSubscription(): Promise<boolean> {
 try {
 if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return false;
 if (Notification.permission !== 'granted') return false;
 const reg = await navigator.serviceWorker.getRegistration();
 if (!reg) return false;
 const keyRes = await fetch('/api/push/key');
 if (!keyRes.ok) return false;
 const { key } = (await keyRes.json()) as { key?: string };
 if (!key) return false;
 const keyBytes = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
 let sub = await reg.pushManager.getSubscription();
 if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes });
 const res = await fetch('/api/push', {
 method: 'POST',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify({ subscription: sub.toJSON() }),
 });
 return res.ok;
 } catch {
 return false;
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

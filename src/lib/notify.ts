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

export function showNotification(title: string, body: string): void {
  if (!notificationSupported() || Notification.permission !== 'granted') return;
  const opts: NotificationOptions = {
    body: body.slice(0, 240),
    icon: '/icon.png',
    tag: 'ai-reminder',
  };
  try {
    const n = new Notification(title, opts);
    n.onclick = () => {
      window.focus();
      n.close();
    };
  } catch {
    // Some phones only allow notifications through the service worker.
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then((reg) => reg.showNotification(title, opts))
        .catch(() => undefined);
    }
  }
}

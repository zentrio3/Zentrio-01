import { apiFetch } from './api';

const urlBase64ToUint8Array = (base64String: string) => {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
};

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!isPushSupported()) return 'unsupported';
  return Notification.permission;
}

/**
 * Ensures the Service Worker is registered, asks native browser/OS notification permission,
 * subscribes via Web Push (VAPID), and persists the subscription on the server so alerts arrive
 * even when the tab/PWA is closed (just like web.whatsapp.com).
 */
export async function enableRealPushNotifications(): Promise<{ ok: boolean; message: string; permission?: NotificationPermission }> {
  if (!isPushSupported()) {
    return { ok: false, message: 'Push notifications are not supported in this browser.' };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return { ok: false, permission, message: 'Allow notifications in your browser settings to receive real-time alerts.' };
  }

  const keyRes = await apiFetch<{ publicKey: string; enabled: boolean }>('/api/notifications/push/vapid-public-key');
  if (!keyRes.ok || !keyRes.data?.publicKey) {
    return { ok: false, permission, message: 'Push notifications are not configured on the server yet.' };
  }

  try {
    // Register SW even on localhost when user explicitly clicks "Enable Alerts"
    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
    await navigator.serviceWorker.ready;

    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyRes.data.publicKey),
      });
    }

    const saveRes = await apiFetch('/api/notifications/push/subscribe', {
      method: 'POST',
      body: JSON.stringify({ subscription: sub.toJSON() }),
    });
    if (!saveRes.ok) {
      return { ok: false, permission, message: saveRes.data?.message || 'Could not register this device for push alerts.' };
    }

    return { ok: true, permission, message: 'Real push notifications enabled on this device!' };
  } catch (err: any) {
    return { ok: false, permission, message: err?.message || 'Could not activate push subscription (requires HTTPS or localhost).' };
  }
}

export async function disableRealPushNotifications(): Promise<void> {
  if (!isPushSupported()) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub) {
      await apiFetch('/api/notifications/push/unsubscribe', {
        method: 'POST',
        body: JSON.stringify({ endpoint: sub.endpoint }),
      });
      await sub.unsubscribe();
    }
  } catch {}
}

export async function sendTestPush(): Promise<boolean> {
  const res = await apiFetch<{ sent: number }>('/api/notifications/push/test', { method: 'POST' });
  return Boolean(res.ok && res.data?.success);
}

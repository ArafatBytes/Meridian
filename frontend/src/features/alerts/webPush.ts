/**
 * Web push, browser side. Phase 7 of the web build.
 *
 * Everything that touches the browser's Push and Notification APIs lives here, so
 * `notification.service.web.ts` and the Alerts screen share one implementation.
 * Nothing runs at import time and every function is safe to call on native (they
 * report "unsupported"), because the Alerts screen is shared between platforms.
 *
 * ## Why the VAPID key comes from the API and not from an EXPO_PUBLIC_ variable
 *
 * `GET /notifications/web-push/key` answers `{ enabled, public_key }`. A bundle
 * variable would be baked in at build time, so rotating the key (or switching web
 * push on after the app was built) would need a rebuild and a redeploy, and a
 * mismatch between the key in the bundle and the key on the server fails
 * silently: the push service accepts the subscription and then rejects every send.
 * Asking the server also gives us "web push is off" for free.
 *
 * ## Permission is only ever asked from a button
 *
 * `enableWebPush` is called from a tap. Browsers (Safari especially) ignore or
 * penalise a prompt that is not tied to a user gesture, and a prompt at page load
 * is how sites get blocked for good. Nothing else in the app calls it.
 */

import { Platform } from 'react-native';

import apiService from '../../services/api.service';
import type { AlertTap } from '../../services/notification.service';

export type WebPermission = 'granted' | 'denied' | 'default' | 'unsupported';

export interface WebPushSupport {
  /** The browser has service workers, Push and Notification. */
  supported: boolean;
  isIos: boolean;
  /** Running as an installed app (home screen), not in a browser tab. */
  standalone: boolean;
  /** iPhone/iPad in a tab: notifications only exist once added to the Home Screen. */
  needsInstall: boolean;
  permission: WebPermission;
}

export type EnableResult =
  | { ok: true }
  | {
      ok: false;
      reason: 'unsupported' | 'needs-install' | 'denied' | 'dismissed' | 'server-off' | 'failed';
      message: string;
    };

const IS_WEB = Platform.OS === 'web' && typeof window !== 'undefined';

export function webPushSupport(): WebPushSupport {
  if (!IS_WEB) {
    return { supported: false, isIos: false, standalone: false, needsInstall: false, permission: 'unsupported' };
  }
  const ua = navigator.userAgent || '';
  // iPadOS reports itself as a Mac with a touch screen.
  const isIos =
    /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone =
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as unknown as { standalone?: boolean }).standalone === true;
  const hasApis = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  // On iOS the Push API only exists inside an installed web app, so "no
  // PushManager" in a Safari tab means "install first", not "unsupported".
  const needsInstall = isIos && !standalone && !hasApis;
  return {
    supported: hasApis,
    isIos,
    standalone,
    needsInstall,
    permission: 'Notification' in window ? (Notification.permission as WebPermission) : 'unsupported',
  };
}

/** VAPID keys are base64url; `subscribe` wants bytes. */
export function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob(padded.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

function sameBytes(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a || a.byteLength !== b.length) return false;
  const view = new Uint8Array(a);
  return view.every((v, i) => v === b[i]);
}

/**
 * Where a notification should take the user. Mirrors `urlFor` in `public/sw.js`
 * (a service worker cannot import this file): change both together. Paths are the
 * ones in `navigation/linking.ts`.
 */
export function alertPathFor(tap: Pick<AlertTap, 'type' | 'flagId'>): string {
  switch (tap.type) {
    case 'risk_alert':
      return tap.flagId ? `/map?flagId=${encodeURIComponent(tap.flagId)}` : '/map';
    case 'journey_check_in':
      return '/map/journey';
    case 'sos_alert':
      return '/profile/sos-history';
    default:
      return '/profile/alerts';
  }
}

/** What the service worker sends the page (or puts in `?n=`) after a click. */
export interface ClickMessage {
  data?: Record<string, unknown>;
  action?: string;
}

export function tapFromClick(message: ClickMessage): AlertTap {
  const data = message.data ?? {};
  return {
    type: String(data.type ?? 'unknown'),
    flagId: typeof data.flagId === 'string' ? data.flagId : undefined,
    lat: typeof data.lat === 'number' ? data.lat : undefined,
    lon: typeof data.lon === 'number' ? data.lon : undefined,
    category: typeof data.category === 'string' ? data.category : undefined,
    journeyId: typeof data.journeyId === 'string' ? data.journeyId : undefined,
    // The default click has no action: `isCheckInAnswer` treats that as an answer,
    // same as the default tap on Android.
    actionIdentifier: message.action || undefined,
  };
}

/** Register `/sw.js`. Resolves null where there is no service worker support. */
export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!IS_WEB || !('serviceWorker' in navigator)) return null;
  try {
    // `updateViaCache: 'none'` so a deploy's new sw.js is seen at once.
    return await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
  } catch (error) {
    console.warn('Service worker registration failed:', error);
    return null;
  }
}

async function readyRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!webPushSupport().supported) return null;
  await registerServiceWorker();
  return navigator.serviceWorker.ready;
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  try {
    const reg = await readyRegistration();
    return reg ? await reg.pushManager.getSubscription() : null;
  } catch {
    return null;
  }
}

async function fetchVapidKey(): Promise<string | null> {
  const body = (await apiService.get('/notifications/web-push/key')) as unknown as {
    enabled?: boolean;
    public_key?: string | null;
  };
  return body?.enabled && body.public_key ? body.public_key : null;
}

async function sendToServer(sub: PushSubscription, position?: { lat: number; lon: number }): Promise<void> {
  const json = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
  await apiService.post('/notifications/web-push', {
    endpoint: json.endpoint,
    keys: json.keys,
    lat: position?.lat ?? null,
    lon: position?.lon ?? null,
  });
}

/** Subscribe (or reuse the subscription) and tell the server. Permission must already be granted. */
async function subscribeAndRegister(position?: { lat: number; lon: number }): Promise<EnableResult> {
  const key = await fetchVapidKey();
  if (!key) {
    return { ok: false, reason: 'server-off', message: 'Browser notifications are not switched on for this server yet.' };
  }
  const reg = await readyRegistration();
  if (!reg) {
    return { ok: false, reason: 'unsupported', message: 'This browser cannot receive notifications.' };
  }
  const keyBytes = urlBase64ToUint8Array(key);
  let sub = await reg.pushManager.getSubscription();
  // A subscription made with a different server key can never be sent to again.
  if (sub && !sameBytes(sub.options?.applicationServerKey, keyBytes)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: keyBytes as BufferSource,
  });
  await sendToServer(sub, position);
  return { ok: true };
}

/**
 * The button handler. Asks for permission first (while the click is still a user
 * gesture), then subscribes and registers.
 */
export async function enableWebPush(position?: { lat: number; lon: number }): Promise<EnableResult> {
  const support = webPushSupport();
  if (support.needsInstall) {
    return {
      ok: false,
      reason: 'needs-install',
      message: 'On iPhone, add Meridian to your Home Screen first, then open it from there.',
    };
  }
  if (!support.supported) {
    return { ok: false, reason: 'unsupported', message: 'This browser cannot receive notifications.' };
  }
  try {
    const permission = await Notification.requestPermission();
    if (permission === 'denied') {
      return {
        ok: false,
        reason: 'denied',
        message: 'Notifications are blocked for this site. Allow them in your browser’s site settings, then try again.',
      };
    }
    if (permission !== 'granted') {
      return { ok: false, reason: 'dismissed', message: 'No problem. You can turn notifications on any time.' };
    }
    const result = await subscribeAndRegister(position);
    if (result.ok) setOptOut(false);
    return result;
  } catch (error: any) {
    console.warn('Enabling web push failed:', error);
    return { ok: false, reason: 'failed', message: error?.message ?? 'Could not turn notifications on.' };
  }
}

const OPT_OUT_KEY = 'meridian.webpush.optout';

/** "Turn off" in the Alerts screen. Remembered, because the browser permission stays granted. */
function optedOut(): boolean {
  try {
    return window.localStorage.getItem(OPT_OUT_KEY) === '1';
  } catch {
    return false;
  }
}

function setOptOut(value: boolean): void {
  try {
    if (value) window.localStorage.setItem(OPT_OUT_KEY, '1');
    else window.localStorage.removeItem(OPT_OUT_KEY);
  } catch {
    /* private mode: the opt-out just lasts until the next visit */
  }
}

/**
 * Keep an existing grant current (called on startup and foreground). Never
 * prompts, and never re-subscribes someone who turned notifications off here.
 */
export async function refreshWebPush(position?: { lat: number; lon: number }): Promise<boolean> {
  const support = webPushSupport();
  if (!support.supported || support.permission !== 'granted' || optedOut()) return false;
  try {
    return (await subscribeAndRegister(position)).ok;
  } catch (error) {
    console.warn('Web push registration failed:', error);
    return false;
  }
}

/**
 * Stop notifications in this browser: tell the server, then drop the subscription.
 * `remember` is true for the user's own "Turn off" and false for sign-out, which
 * should not stop the next person to sign in here from getting notifications.
 */
export async function disableWebPush(remember = false): Promise<void> {
  if (remember) setOptOut(true);
  const sub = await currentSubscription();
  if (!sub) return;
  try {
    await apiService.delete('/notifications/web-push', { data: { endpoint: sub.endpoint } });
  } catch (error) {
    console.warn('Web push de-registration failed:', error);
  }
  try {
    await sub.unsubscribe();
  } catch {
    /* already gone */
  }
}

/** The one sentence to show when web notifications can't work yet, or null. */
export function webPushProblem(args: {
  support: WebPushSupport;
  subscribed: boolean;
  serverEnabled: boolean | null;
}): string | null {
  const { support, subscribed, serverEnabled } = args;
  if (support.needsInstall) {
    return 'On iPhone and iPad, notifications work once Meridian is added to your Home Screen. Tap Share, then Add to Home Screen, and open Meridian from there.';
  }
  if (!support.supported) return 'This browser cannot show notifications from Meridian. Try Chrome, Edge, Firefox or Safari.';
  if (serverEnabled === false) return 'Browser notifications are not switched on for this server yet.';
  if (support.permission === 'denied') {
    return 'Notifications are blocked for this site. Allow them in your browser’s site settings.';
  }
  if (support.permission === 'default') return 'Turn on notifications to hear about roads near you.';
  if (!subscribed) return 'This browser is not registered for alerts yet. Turn notifications on below.';
  return null;
}

/**
 * Notifications in the browser. Metro picks this file on web instead of
 * `notification.service.ts`, which stays exactly as it is for Android.
 *
 * Same shape as the native service so `App.tsx`, `register.ts` and the Alerts
 * screen call it unchanged, but nothing here touches `expo-notifications` (its web
 * build warns `UnavailabilityError` for most calls) and there is no Expo push
 * token on web. A browser gets a Web Push subscription instead; see
 * `features/alerts/webPush.ts` for how that is made and why.
 *
 * `initialize()` never asks for permission. It registers the service worker and
 * starts listening for notification clicks; the permission prompt is behind a
 * button on the Alerts screen.
 */

import apiService from './api.service';
import type { AlertTap } from './notification.service';
import {
  alertPathFor,
  currentSubscription,
  disableWebPush,
  refreshWebPush,
  registerServiceWorker,
  tapFromClick,
  webPushSupport,
  type ClickMessage,
} from '../features/alerts/webPush';
import type {
  AlertHistoryEntry,
  AlertPreferences,
  NotificationConfig,
  PushDiagnosis,
} from '../types/contracts/notifications';

export type { AlertTap };

type TapHandler = (tap: AlertTap) => void;

/** Take the browser to a path without a reload; the router listens for popstate. */
function openPath(path: string): void {
  if (typeof window === 'undefined') return;
  window.history.pushState(null, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

class NotificationService {
  private tapHandler?: TapHandler;
  private pendingTaps: AlertTap[] = [];
  private listening = false;
  private onMessage = (event: MessageEvent) => {
    const message = event.data as { type?: string } & ClickMessage;
    if (message?.type === 'meridian:notification-click') this.handleClick(message);
  };

  /** Service worker, click listener, and a click that launched this tab. Idempotent, never throws. */
  async initialize(): Promise<void> {
    try {
      await registerServiceWorker();
      if (!this.listening && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.addEventListener('message', this.onMessage);
        this.listening = true;
      }
      this.consumeLaunchClick();
    } catch (error) {
      console.warn('NotificationService.initialize failed:', error);
    }
  }

  /**
   * A click while no tab was open starts the app at `/<path>?n=<click>`. Read it
   * once and take it out of the address bar so a refresh doesn't replay it.
   */
  private consumeLaunchClick(): void {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    const raw = url.searchParams.get('n');
    if (!raw) return;
    url.searchParams.delete('n');
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    try {
      const bytes = Uint8Array.from(atob(raw.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
      const message = JSON.parse(new TextDecoder().decode(bytes)) as ClickMessage;
      this.handleClick(message, { navigate: false });
    } catch {
      /* a malformed link is just ignored */
    }
  }

  private handleClick(message: ClickMessage, options: { navigate: boolean } = { navigate: true }): void {
    const tap = tapFromClick(message);
    // The "I'm fine" button answers in the background; everything else opens the
    // screen the alert is about.
    if (options.navigate && !message.action) openPath(alertPathFor(tap));
    if (this.tapHandler) this.tapHandler(tap);
    else this.pendingTaps.push(tap);
  }

  /** Must be called from a click. See `enableWebPush` for the full flow. */
  async requestPermission(): Promise<boolean> {
    if (!webPushSupport().supported) return false;
    return (await Notification.requestPermission()) === 'granted';
  }

  /** Browsers have no Expo token. */
  async getExpoPushToken(): Promise<string | null> {
    return null;
  }

  /**
   * Keep an existing browser grant registered, with a coarse position. Never
   * prompts: with no permission yet it returns false and the Alerts screen's
   * button is how the user turns notifications on.
   */
  async registerDevice(position?: { lat: number; lon: number }): Promise<boolean> {
    return refreshWebPush(position);
  }

  /** Sign-out: tell the server and drop this browser's subscription. */
  async unregisterDevice(): Promise<void> {
    await disableWebPush();
  }

  // The four calls below are the same HTTP as on native. See the notes in
  // `notification.service.ts` for why the double cast.

  async getPreferences(): Promise<{
    preferences: AlertPreferences;
    systemMaxPerHour: number;
    locationMaxAgeHours: number;
    hasExplicitRow: boolean;
  }> {
    const body = (await apiService.get('/notifications/preferences')) as unknown as {
      preferences: AlertPreferences;
      system_max_per_hour: number;
      location_max_age_hours: number;
      has_explicit_row: boolean;
    };
    return {
      preferences: body.preferences,
      systemMaxPerHour: body.system_max_per_hour,
      locationMaxAgeHours: body.location_max_age_hours,
      hasExplicitRow: body.has_explicit_row,
    };
  }

  async savePreferences(preferences: AlertPreferences): Promise<AlertPreferences> {
    const body = (await apiService.put('/notifications/preferences', preferences)) as unknown as {
      preferences: AlertPreferences;
    };
    return body.preferences;
  }

  async sendTestAlert(): Promise<{ sent: number; devices: number; detail: string }> {
    return (await apiService.post('/notifications/test')) as unknown as {
      sent: number;
      devices: number;
      detail: string;
    };
  }

  async getHistory(limit = 50): Promise<AlertHistoryEntry[]> {
    const body = (await apiService.get(`/notifications/history?limit=${limit}`)) as unknown as {
      alerts: AlertHistoryEntry[];
    };
    return body.alerts ?? [];
  }

  /**
   * What is true of this browser and of the server's web push, reported plainly.
   * The Expo-specific fields (project id, Expo Go, physical device) don't apply, so
   * they are set to values that never block; `web` carries the real answers.
   */
  async diagnose(): Promise<PushDiagnosis> {
    const support = webPushSupport();
    const subscription = await currentSubscription();

    let config: NotificationConfig | null = null;
    try {
      config = (await apiService.get('/notifications/config')) as unknown as NotificationConfig;
    } catch (error) {
      console.warn('Could not read notification config:', error);
    }

    return {
      isPhysicalDevice: true,
      isExpoGo: false,
      permissionGranted: support.permission === 'granted',
      canAskAgain: support.permission === 'default',
      hasProjectId: true,
      projectId: null,
      tokenObtained: Boolean(subscription),
      serverPushEnabled: config ? (config.web_push_enabled ?? false) : null,
      serverProjectId: null,
      registeredDevices: config ? (config.web_subscriptions ?? 0) : null,
      locatedDevices: null,
      lastRejection: config?.last_rejection ?? null,
      maxAlertsPerHour: config?.max_alerts_per_hour ?? null,
      alertRadiusM: config?.alert_radius_m ?? null,
      batteryOptimized: null,
      web: {
        supported: support.supported,
        isIos: support.isIos,
        standalone: support.standalone,
        needsInstall: support.needsInstall,
        permission: support.permission,
        subscribed: Boolean(subscription),
      },
    };
  }

  onAlertTap(handler: TapHandler): void {
    this.tapHandler = handler;
    for (const tap of this.pendingTaps.splice(0)) handler(tap);
  }

  /**
   * A notification from the page itself (SOS confirmation). Shown through the
   * service worker so it looks and behaves like a pushed one; skipped quietly
   * when permission has not been given.
   */
  async present(options: {
    title: string;
    body: string;
    type: 'sos_alert' | 'system';
    data?: Record<string, unknown>;
  }): Promise<void> {
    try {
      if (webPushSupport().permission !== 'granted') return;
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification(options.title, {
        body: options.body,
        icon: '/icons/icon-192.png',
        badge: '/icons/badge-96.png',
        data: { type: options.type, ...options.data },
      });
    } catch (error) {
      console.warn('Could not show a notification:', error);
    }
  }

  async cancelAll(): Promise<void> {
    try {
      const reg = await navigator.serviceWorker.ready;
      (await reg.getNotifications()).forEach(n => n.close());
    } catch {
      /* nothing to cancel */
    }
  }

  cleanup(): void {
    if (this.listening) navigator.serviceWorker.removeEventListener('message', this.onMessage);
    this.listening = false;
    this.tapHandler = undefined;
  }
}

export default new NotificationService();

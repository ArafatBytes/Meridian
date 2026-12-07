/**
 * Where an SOS sends from when the browser cannot give a fresh fix. Web only.
 *
 * A phone nearly always has a position; a browser tab often does not (the user
 * said no, the laptop has no GPS and Wi-Fi lookup timed out). The alert's whole
 * job is to say where you are, so the order is: a fresh fix, the last position
 * we saw, then a place the user types. Never an error screen.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'meridian.sos.lastKnownLocation.v1';

/** A remembered position older than this is still offered, but flagged as old. */
export const STALE_AFTER_MS = 6 * 60 * 60 * 1000;

export interface RememberedLocation {
  latitude: number;
  longitude: number;
  savedAt: number;
}

export async function rememberLocation(latitude: number, longitude: number): Promise<void> {
  try {
    const value: RememberedLocation = { latitude, longitude, savedAt: Date.now() };
    await AsyncStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    // Remembering is a bonus; never let it break a send.
  }
}

export function parseRemembered(raw: string | null): RememberedLocation | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    if (
      typeof v?.latitude === 'number' && typeof v?.longitude === 'number' &&
      typeof v?.savedAt === 'number' &&
      Math.abs(v.latitude) <= 90 && Math.abs(v.longitude) <= 180
    ) {
      return v as RememberedLocation;
    }
  } catch {
    // fall through
  }
  return null;
}

export async function recallLocation(): Promise<RememberedLocation | null> {
  try {
    return parseRemembered(await AsyncStorage.getItem(KEY));
  } catch {
    return null;
  }
}

/** "5 minutes ago", "3 hours ago": how old the position being sent is. */
export function describeAge(savedAt: number, now: number = Date.now()): string {
  const minutes = Math.max(0, Math.round((now - savedAt) / 60000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

export type GeoPermission = 'granted' | 'prompt' | 'denied' | 'unsupported';

/** The browser's current answer about location, without triggering a prompt. */
export async function geolocationPermission(): Promise<GeoPermission> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return 'unsupported';
  try {
    const status = await (navigator as any).permissions?.query({ name: 'geolocation' });
    if (status?.state) return status.state as GeoPermission;
  } catch {
    // Safari older versions: no Permissions API for geolocation.
  }
  return 'prompt';
}

/** One fix from the browser, rejecting after `timeoutMs` so SOS never waits forever. */
export function browserFix(timeoutMs = 10000): Promise<{ latitude: number; longitude: number; accuracy?: number }> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('This browser cannot share a location.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      p => resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy }),
      e => reject(new Error(e.code === 1 ? 'Location permission was denied.' : 'Your position could not be found.')),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 60000 },
    );
  });
}

/**
 * Zone alerts in a browser tab.
 *
 * Android registers the zones with the OS, which wakes the app with it closed. A
 * browser cannot do that, so on the web the same zones are checked against
 * `navigator.geolocation.watchPosition` and only fire while the tab is open.
 * Everything else (which zones, the six hour debounce, the wording, the log) is
 * the native code path's.
 */
import { ZONE_REALERT_AFTER_MS, composeZoneAlert, presentZoneAlert } from './alert';
import { appendZoneEvent, claimZoneAlert } from './storage';
import { distanceM, type ZoneSelection } from './zones';

let watchId: number | null = null;
// Zones the last fix was inside, so a crossing fires once on the way in.
let inside = new Set<string>();

export const isWebZoneWatching = (): boolean => watchId !== null;

export function stopWebZoneWatch(): void {
  if (watchId !== null && typeof navigator !== 'undefined') {
    navigator.geolocation.clearWatch(watchId);
  }
  watchId = null;
  inside = new Set();
}

export function startWebZoneWatch(selection: ZoneSelection): void {
  stopWebZoneWatch();
  if (typeof navigator === 'undefined' || !navigator.geolocation) return;
  if (selection.regions.length === 0) return;

  watchId = navigator.geolocation.watchPosition(
    position => {
      const here = { lat: position.coords.latitude, lon: position.coords.longitude };
      const now = new Set<string>();
      for (const region of selection.regions) {
        const away = distanceM(here, { lat: region.latitude, lon: region.longitude });
        if (away > region.radius) continue;
        now.add(region.identifier);
        if (inside.has(region.identifier)) continue;
        const meta = selection.meta[region.identifier];
        if (meta) void alertFor(meta);
      }
      inside = now;
    },
    () => {},
    { enableHighAccuracy: true, maximumAge: 15000, timeout: 30000 },
  );
}

async function alertFor(meta: ZoneSelection['meta'][string]): Promise<void> {
  const at = Date.now();
  const text = composeZoneAlert(meta);
  const allowed = await claimZoneAlert(meta.flagId, at, ZONE_REALERT_AFTER_MS);
  if (allowed) await presentZoneAlert(meta);
  await appendZoneEvent({
    flagId: meta.flagId,
    statement: meta.statement,
    title: text.title,
    body: text.body,
    at: new Date(at).toISOString(),
    notified: allowed,
    ...(allowed ? {} : { reason: 'already alerted in the last 6 hours' }),
  });
}

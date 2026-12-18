/**
 * Risk-zone checks for the browser, while the Guardian page is open.
 *
 * The phone registers zones with the operating system, which keeps watching with
 * the app closed. A browser can't: this reads the same live risk flags, picks the
 * same watchable zones (`selectZones`), and measures the distance from the
 * user's position, once on demand or continuously while the page stays open.
 * Nothing here runs in the background or after the tab closes, and the screen says so.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { riskService } from '../../services/risk.service';
import { distanceM, selectZones, type ZoneMeta } from '../geofence/zones';
import { browserFix } from '../sos/sosLocation';

/** Same fetch window the phone uses (about 19 km across). */
const FETCH_SPAN_DEGREES = 0.35;
/** Flags decay and appear; refetch after this long even if the user hasn't moved. */
const REFETCH_AFTER_MS = 5 * 60 * 1000;

export interface NearbyZone {
  id: string;
  statement: string;
  severity: number;
  distanceM: number;
  /** Inside the radius the phone would alert on. */
  inside: boolean;
}

export interface WebZoneState {
  phase: 'idle' | 'locating' | 'ready' | 'error';
  error: string | null;
  watchedCount: number;
  zones: NearbyZone[];
  checkedAt: number | null;
}

const IDLE: WebZoneState = { phase: 'idle', error: null, watchedCount: 0, zones: [], checkedAt: null };

export function measure(
  position: { lat: number; lon: number },
  regions: { identifier: string; latitude: number; longitude: number; radius: number }[],
  meta: Record<string, ZoneMeta>,
): NearbyZone[] {
  return regions
    .map(region => {
      const d = distanceM(position, { lat: region.latitude, lon: region.longitude });
      const m = meta[region.identifier];
      return {
        id: region.identifier,
        statement: m?.statement ?? 'Risk zone',
        severity: m?.severity ?? 0,
        distanceM: Math.round(d),
        inside: d <= region.radius,
      };
    })
    .sort((a, b) => a.distanceM - b.distanceM);
}

export function useWebZoneCheck() {
  const [state, setState] = useState<WebZoneState>(IDLE);
  const [watching, setWatching] = useState(false);
  const selection = useRef<ReturnType<typeof selectZones> | null>(null);
  const fetchedAt = useRef(0);
  const fetching = useRef(false);

  const evaluate = useCallback(async (lat: number, lon: number) => {
    const stale = Date.now() - fetchedAt.current > REFETCH_AFTER_MS;
    if ((!selection.current || stale) && !fetching.current) {
      fetching.current = true;
      try {
        const half = FETCH_SPAN_DEGREES / 2;
        const { flags } = await riskService.getFlagsInRegion({
          latitude: lat, longitude: lon, latitudeDelta: half * 2, longitudeDelta: half * 2,
        });
        selection.current = selectZones(flags, { from: { lat, lon }, limit: 100 });
        fetchedAt.current = Date.now();
      } finally {
        fetching.current = false;
      }
    }
    const sel = selection.current;
    if (!sel) return;
    setState({
      phase: 'ready',
      error: null,
      watchedCount: sel.regions.length,
      zones: measure({ lat, lon }, sel.regions, sel.meta),
      checkedAt: Date.now(),
    });
  }, []);

  const checkNow = useCallback(async () => {
    setState(s => ({ ...s, phase: 'locating', error: null }));
    try {
      const fix = await browserFix();
      await evaluate(fix.latitude, fix.longitude);
    } catch (problem: any) {
      setState(s => ({ ...s, phase: 'error', error: problem?.message ?? 'Could not check your zones.' }));
    }
  }, [evaluate]);

  useEffect(() => {
    if (!watching || typeof navigator === 'undefined' || !navigator.geolocation) return;
    setState(s => ({ ...s, phase: s.phase === 'ready' ? 'ready' : 'locating', error: null }));
    const id = navigator.geolocation.watchPosition(
      p => { evaluate(p.coords.latitude, p.coords.longitude).catch(() => {}); },
      e => {
        setState(s => ({ ...s, phase: 'error', error: e.code === 1 ? 'Location permission was denied.' : 'Your position could not be found.' }));
        setWatching(false);
      },
      { enableHighAccuracy: false, maximumAge: 30000, timeout: 20000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [watching, evaluate]);

  return { state, watching, setWatching, checkNow };
}

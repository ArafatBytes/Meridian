/**
 * The last risk layer that loaded, kept so the map has something honest to draw
 * offline. B18.
 *
 * ## The problem, stated precisely
 *
 * `MapScreen` fetches three layers around the map centre — risk flags,
 * community clusters, news crime — and each failure path is locally sensible:
 * the flag fetch records a one-line error, and the other two set an empty array
 * and log a warning, because an empty cluster layer genuinely *is* the normal
 * state for most of Dhaka.
 *
 * Put together with no connection, the screen renders an empty map with a badge
 * reading `0 risk flags`. That is not a degraded screen, it is a **wrong
 * answer**: the app is telling somebody standing on a street that nothing near
 * them is flagged, when what happened is that it could not ask.
 *
 * ## Why a cache has to be region-aware, or it makes things worse
 *
 * The naive version of this feature is strictly more dangerous than no cache at
 * all. The layers are fetched for a bounding box around the map centre, so a
 * snapshot is an answer to the question *"what is near Dhanmondi"*. Replaying it
 * while the user is in Uttara would draw Dhanmondi's flags on Uttara's streets —
 * inventing danger in one place and, far worse, implying safety in another.
 *
 * So the snapshot carries the region it was taken for, and `readRiskLayer`
 * refuses to serve it to a different one. "Offline, and nothing saved for where
 * you are" is a fine thing for a screen to say. It is the only honest thing to
 * say when that is the case.
 *
 * ## Why the `as of` instant is stored and not recomputed
 *
 * Severity decays, and the decay is server arithmetic evaluated against an
 * `as of` instant — the device deliberately holds none of it (see
 * `types/contracts/risk.ts`). A cached flag's `severityNow` is therefore a
 * reading taken at a moment that has passed, and the only correct thing to do
 * with it is show it with that moment attached. The six-hour ceiling in
 * `MaxAge.riskLayer` is what stops the error growing past the point where the
 * number means anything.
 */
import { CacheKey, MaxAge, readSnapshot, saveSnapshot, type Snapshot } from './cache';

/** Just the fields of a map region this module needs. */
export interface CachedRegion {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
}

/**
 * What a snapshot holds.
 *
 * The three layers are stored together rather than under three keys because
 * they are one answer to one question — "what is around here, as of when" — and
 * three keys could go stale at different rates, leaving the map to draw
 * yesterday's clusters beside this morning's flags with one timestamp for both.
 *
 * Generic over the layer types so this file does not import the risk contracts
 * and the risk screen does not import a cache that knows its shapes. The caller
 * supplies the types; the cache only promises to give back what it was handed.
 */
export interface RiskLayerSnapshot<Flag, Cluster, News> {
  region: CachedRegion;
  flags: Flag[];
  clusters: Cluster[];
  newsCrime: News[];
  /** The server's `as of`, echoed from the flags response. */
  asOf: string | null;
}

/**
 * How far the map centre may have moved and still be served this snapshot.
 *
 * 2 km, which is roughly the radius the fetch itself covers: the flag request
 * pads the viewport out to `RISK_FETCH_MIN_SPAN_DEGREES`, so a snapshot taken
 * 2 km away genuinely did include where the user now is. Past that it is
 * answering about somewhere else.
 *
 * Deliberately not generous. The cost of being too strict is a screen that says
 * "nothing saved for here", which is true and harmless. The cost of being too
 * loose is a safety claim about the wrong neighbourhood.
 */
export const MAX_DRIFT_METRES = 2000;

/**
 * How much the zoom may differ, as a ratio of `latitudeDelta`.
 *
 * A snapshot taken zoomed out to the whole city, replayed at street level, has
 * the right flags for the wrong question — it would be missing everything the
 * server declined to send at city scale. A factor of three either way keeps the
 * two views comparable.
 */
export const MAX_ZOOM_RATIO = 3;

/**
 * Great-circle distance in metres.
 *
 * Haversine, on a spherical earth. The error against WGS84 is a few parts in a
 * thousand, which over 2 km is single-digit metres — irrelevant to a decision
 * whose threshold is itself a judgement call.
 */
export function distanceMetres(a: CachedRegion, b: CachedRegion): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);

  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Is a snapshot taken for `saved` a valid answer about `current`?
 *
 * Both tests have to pass. Exported because this predicate is the whole safety
 * argument for the feature, and it deserves its own assertions rather than
 * being checked only through a mocked AsyncStorage.
 */
export function regionMatches(saved: CachedRegion, current: CachedRegion): boolean {
  if (distanceMetres(saved, current) > MAX_DRIFT_METRES) return false;

  // Guard the division: a zero or negative delta is not a region, and it would
  // otherwise produce Infinity or NaN — and `NaN > MAX_ZOOM_RATIO` is false, so
  // a malformed snapshot would quietly pass this check.
  if (!(saved.latitudeDelta > 0) || !(current.latitudeDelta > 0)) return false;

  const ratio = saved.latitudeDelta / current.latitudeDelta;
  return ratio <= MAX_ZOOM_RATIO && ratio >= 1 / MAX_ZOOM_RATIO;
}

/** Write the layer. Never throws; a failed cache write must not fail a good load. */
export async function saveRiskLayer<Flag, Cluster, News>(
  snapshot: RiskLayerSnapshot<Flag, Cluster, News>,
): Promise<void> {
  await saveSnapshot(CacheKey.riskLayer, snapshot);
}

/**
 * Read the layer back, but only if it answers about where the map is now.
 *
 * Returns null for every unusable case — nothing stored, too old, wrong place,
 * wrong zoom, unparseable — because the screen does the same thing in all of
 * them: say it has nothing for here.
 */
export async function readRiskLayer<Flag, Cluster, News>(
  current: CachedRegion,
  now: number = Date.now(),
): Promise<Snapshot<RiskLayerSnapshot<Flag, Cluster, News>> | null> {
  const stored = await readSnapshot<RiskLayerSnapshot<Flag, Cluster, News>>(
    CacheKey.riskLayer,
    MaxAge.riskLayer,
    now,
  );
  if (!stored) return null;

  const saved = stored.value?.region;
  if (
    !saved ||
    typeof saved.latitude !== 'number' ||
    typeof saved.longitude !== 'number' ||
    !regionMatches(saved, current)
  ) {
    return null;
  }

  return stored;
}

/**
 * Last-known-good snapshots, for the screens that have nothing to show offline.
 * B18.
 *
 * ## The rule this file exists to enforce
 *
 * **A cached answer must never be presentable as a current one.** Every read
 * returns the time it was written, and the caller is expected to put that time
 * on screen. There is no API here for "just give me the value" — `readSnapshot`
 * returns a `{ value, savedAt }` pair or null, so a caller cannot accidentally
 * render yesterday's risk layer as today's without passing `savedAt` through
 * something.
 *
 * That is a deliberate inconvenience. The alternative — a cache that hands back
 * a bare value — is how a safety app ends up telling somebody a road is clear
 * because it was clear on Tuesday.
 *
 * ## Why there is a staleness ceiling
 *
 * Risk flags decay on the server: severity is a function of how long ago the
 * incident was, computed per request against an `as of` instant, which is why
 * the device deliberately holds no decay arithmetic at all (see
 * `types/contracts/risk.ts`). A snapshot is therefore a *photograph of a
 * severity that has since changed*, and the older it is the more it overstates
 * — or understates — what is there now.
 *
 * So each caller declares a `maxAgeMs`, and a snapshot older than that is
 * treated as absent. "Offline, and nothing recent saved" is an honest screen.
 * "Offline, here is a three-day-old danger map" is not, and the difference
 * cannot be left to whoever writes the next screen.
 *
 * ## Why not React Query's persistence, or MMKV
 *
 * React Query is already in the tree and does have a persister, but its cache
 * is keyed by query key and expires on a policy, and what is needed here is the
 * opposite: a small number of named snapshots that survive deliberately, each
 * read back with its age. Wiring a persister to get four keys would mean every
 * query in the app gained a disk lifecycle nobody asked for.
 *
 * AsyncStorage is already a dependency and already holds the theme preference
 * and the guardian thresholds. These payloads are a few kilobytes and are read
 * once per screen mount, so its performance is not the constraint it is
 * sometimes made out to be.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

/** A value, and when it was written. Never one without the other. */
export interface Snapshot<T> {
  value: T;
  /** `Date.now()` at the moment of writing. */
  savedAt: number;
}

/**
 * The keys in use, in one place.
 *
 * Namespaced and versioned. The version is not ceremony: these payloads are
 * typed API shapes, and a snapshot written by an older build whose fields have
 * since been renamed would deserialise into an object that type-checks at
 * compile time and is wrong at runtime. Bumping the suffix orphans the old
 * blob, which is the cheapest correct answer — this is a cache, so losing it
 * costs one network request.
 */
export const CacheKey = {
  /** The risk layer around a map region: flags, clusters and news crime. */
  riskLayer: 'meridian.cache.riskLayer.v1',
  /** Emergency contacts, so the SMS fallback has numbers with no network. */
  emergencyContacts: 'meridian.cache.emergencyContacts.v1',
} as const;

export type CacheKeyName = (typeof CacheKey)[keyof typeof CacheKey];

/** Common ceilings, named so a call site reads as a decision. */
export const MaxAge = {
  /**
   * Six hours for the risk layer.
   *
   * Chosen against the decay the server actually applies rather than picked
   * round: flags carry a half-life in hours and the news-crime layer is on a
   * five-day half-life, so six hours is roughly the window in which a cached
   * severity is still the right order of magnitude. Past it, the numbers on the
   * pins would be confidently wrong, and a confidently wrong danger map is
   * worse than an empty one that says why it is empty.
   */
  riskLayer: 6 * 60 * 60 * 1000,
  /**
   * Thirty days for emergency contacts.
   *
   * A different kind of data: a phone number does not decay, and the failure
   * mode of a stale one (ringing somebody who has moved) is survivable, while
   * the failure mode of having none (no way to raise an alarm by SMS) is not.
   * Long, therefore, and bounded only so that a contact deleted a year ago
   * cannot reappear.
   */
  emergencyContacts: 30 * 24 * 60 * 60 * 1000,
} as const;

/**
 * Write a snapshot. Never throws.
 *
 * Fire-and-forget at every call site: a failed cache write must not fail the
 * network request that succeeded. The caller already has the live data.
 */
export async function saveSnapshot<T>(key: CacheKeyName, value: T): Promise<void> {
  try {
    const snapshot: Snapshot<T> = { value, savedAt: Date.now() };
    await AsyncStorage.setItem(key, JSON.stringify(snapshot));
  } catch (error) {
    // Warned, not thrown. A full disk is a real condition on a cheap handset,
    // and it is not a reason to break the screen that just loaded fine.
    console.warn(`offline cache: could not write ${key}`, error);
  }
}

/**
 * Read a snapshot, or null if there is none, it is unreadable, or it is older
 * than `maxAgeMs`.
 *
 * The three null cases are deliberately indistinguishable to the caller,
 * because the screen does the same thing in all three: say it has nothing
 * recent. Distinguishing them would invite a UI that explains a cache miss to a
 * person who is trying to find out whether a road is safe.
 */
export async function readSnapshot<T>(
  key: CacheKeyName,
  maxAgeMs: number,
  now: number = Date.now(),
): Promise<Snapshot<T> | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (raw === null) return null;

    const parsed = JSON.parse(raw) as Partial<Snapshot<T>>;
    // Guarding the shape rather than trusting it. This blob may have been
    // written by a previous build of the app, and `JSON.parse` will happily
    // hand back something that satisfies no interface.
    if (typeof parsed?.savedAt !== 'number' || parsed.value === undefined) {
      return null;
    }

    // A `savedAt` in the future means the phone's clock moved — a timezone
    // change, a manual correction, a reboot on a handset with a dead RTC. Age
    // arithmetic on it would come out negative and pass every ceiling, so the
    // snapshot would be treated as brand new forever. Discard instead.
    const age = now - parsed.savedAt;
    if (age < 0 || age > maxAgeMs) return null;

    return { value: parsed.value as T, savedAt: parsed.savedAt };
  } catch (error) {
    console.warn(`offline cache: could not read ${key}`, error);
    return null;
  }
}

/** Drop a snapshot. For sign-out, which must not leave one user's data for the next. */
export async function clearSnapshot(key: CacheKeyName): Promise<void> {
  try {
    await AsyncStorage.removeItem(key);
  } catch (error) {
    console.warn(`offline cache: could not clear ${key}`, error);
  }
}

/**
 * Every snapshot, dropped. Called on sign-out.
 *
 * `emergencyContacts` is the one that makes this non-optional: it holds another
 * person's name and phone number, and leaving it behind would mean the next
 * account to sign in on this handset could raise an SMS alarm to the previous
 * user's family.
 */
export async function clearAllSnapshots(): Promise<void> {
  await Promise.all(Object.values(CacheKey).map(clearSnapshot));
}

/**
 * "4 minutes ago", for putting a snapshot's age on screen.
 *
 * Deliberately coarse, and deliberately not `date-fns`'
 * `formatDistanceToNow` — which says "about 1 hour" and "less than a minute",
 * both of which read as hedging in a context where the honest claim is a plain
 * one. Rounds **down**, so a snapshot is never described as fresher than it is.
 */
export function describeAge(savedAt: number, now: number = Date.now()): string {
  const seconds = Math.max(0, Math.floor((now - savedAt) / 1000));

  if (seconds < 45) return 'just now';

  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${Math.max(1, minutes)} min ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? '1 hour ago' : `${hours} hours ago`;

  const days = Math.floor(hours / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

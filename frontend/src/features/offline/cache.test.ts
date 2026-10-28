/**
 * The offline cache's promises, asserted. B18.
 *
 * The only reason this cache is safe to have in a safety app is the set of
 * things it **refuses** to return, so that is what most of these are about: a
 * snapshot past its ceiling, a snapshot from the future, a snapshot written by
 * a build whose shape has since changed. Each one, served, would put a stale
 * danger reading on screen as though it were current.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  CacheKey,
  MaxAge,
  clearAllSnapshots,
  clearSnapshot,
  describeAge,
  readSnapshot,
  saveSnapshot,
} from './cache';

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.restoreAllMocks();
});

describe('saveSnapshot / readSnapshot', () => {
  it('round-trips a value with the time it was written', async () => {
    const before = Date.now();
    await saveSnapshot(CacheKey.riskLayer, { flags: [1, 2, 3] });
    const after = Date.now();

    const snapshot = await readSnapshot<{ flags: number[] }>(
      CacheKey.riskLayer,
      MaxAge.riskLayer,
    );

    expect(snapshot?.value).toEqual({ flags: [1, 2, 3] });
    expect(snapshot!.savedAt).toBeGreaterThanOrEqual(before);
    expect(snapshot!.savedAt).toBeLessThanOrEqual(after);
  });

  it('returns null when nothing was ever written', async () => {
    expect(await readSnapshot(CacheKey.riskLayer, MaxAge.riskLayer)).toBeNull();
  });

  it('refuses a snapshot older than the ceiling the caller named', async () => {
    const savedAt = 1_000_000;
    await AsyncStorage.setItem(
      CacheKey.riskLayer,
      JSON.stringify({ value: 'stale', savedAt }),
    );

    // One millisecond inside the window, then one outside it. The boundary is
    // asserted on both sides because an off-by-one here is the difference
    // between a six-hour ceiling and no ceiling at all.
    const inside = savedAt + MaxAge.riskLayer;
    expect(await readSnapshot(CacheKey.riskLayer, MaxAge.riskLayer, inside)).not.toBeNull();
    expect(await readSnapshot(CacheKey.riskLayer, MaxAge.riskLayer, inside + 1)).toBeNull();
  });

  it('refuses a snapshot written in the future', async () => {
    // Not hypothetical. A timezone change, a manual clock correction, or a
    // reboot on a cheap handset with a dead RTC all produce this. The bug it
    // would cause is unbounded: a negative age passes every ceiling, so the
    // snapshot would be treated as brand new for as long as the clock is wrong.
    await AsyncStorage.setItem(
      CacheKey.riskLayer,
      JSON.stringify({ value: 'tomorrow', savedAt: 2_000_000 }),
    );
    expect(await readSnapshot(CacheKey.riskLayer, MaxAge.riskLayer, 1_000_000)).toBeNull();
  });

  it('refuses a blob that does not have the shape it should', async () => {
    // These are typed API payloads written by a previous build. `JSON.parse`
    // hands back whatever is there, and TypeScript cannot check a value that
    // came off a disk — so the guard has to be a runtime one.
    //
    // The warning is expected here and silenced, so a passing run stays quiet.
    // A test that fills the output with the errors it provoked trains people to
    // skim past the ones they did not.
    jest.spyOn(console, 'warn').mockImplementation(() => {});

    const cases = ['not json at all', '{}', '{"value":1}', '{"savedAt":123}', 'null'];
    for (const blob of cases) {
      await AsyncStorage.setItem(CacheKey.riskLayer, blob);
      expect(await readSnapshot(CacheKey.riskLayer, MaxAge.riskLayer)).toBeNull();
    }
  });

  it('stores `null` as a value distinctly from "nothing stored"', async () => {
    // `value === undefined` is the absence check, so a legitimately null value
    // has to survive. Otherwise a caller caching "the server says there is
    // nothing here" would read it back as a cache miss and never trust it.
    await saveSnapshot<string | null>(CacheKey.riskLayer, null);
    const snapshot = await readSnapshot<string | null>(CacheKey.riskLayer, MaxAge.riskLayer);
    expect(snapshot).not.toBeNull();
    expect(snapshot!.value).toBeNull();
  });

  it('does not throw when the disk refuses a write', async () => {
    // A full disk is an ordinary condition on a cheap phone, and it is not a
    // reason to fail the network request that had just succeeded.
    jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('disk full'));
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(saveSnapshot(CacheKey.riskLayer, 'x')).resolves.toBeUndefined();
  });

  it('does not throw when the read itself fails', async () => {
    jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('io error'));
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await readSnapshot(CacheKey.riskLayer, MaxAge.riskLayer)).toBeNull();
  });
});

describe('clearing', () => {
  it('drops one snapshot', async () => {
    await saveSnapshot(CacheKey.riskLayer, 'a');
    await saveSnapshot(CacheKey.emergencyContacts, 'b');
    await clearSnapshot(CacheKey.riskLayer);

    expect(await readSnapshot(CacheKey.riskLayer, MaxAge.riskLayer)).toBeNull();
    expect(
      await readSnapshot(CacheKey.emergencyContacts, MaxAge.emergencyContacts),
    ).not.toBeNull();
  });

  it('drops every snapshot, which sign-out depends on', async () => {
    // `emergencyContacts` is why this is not optional: it holds another
    // person's name and phone number, and leaving it behind would let the next
    // account on this handset raise an SMS alarm to the previous user's family.
    await saveSnapshot(CacheKey.riskLayer, 'a');
    await saveSnapshot(CacheKey.emergencyContacts, 'b');
    await clearAllSnapshots();

    for (const key of Object.values(CacheKey)) {
      expect(await AsyncStorage.getItem(key)).toBeNull();
    }
  });
});

describe('describeAge', () => {
  const now = Date.parse('2026-10-26T12:00:00Z');
  const ago = (ms: number) => now - ms;
  const sec = 1000;
  const min = 60 * sec;
  const hour = 60 * min;
  const day = 24 * hour;

  it.each([
    [0, 'just now'],
    [44 * sec, 'just now'],
    [45 * sec, '1 min ago'],
    [90 * sec, '1 min ago'],
    [5 * min, '5 min ago'],
    [59 * min, '59 min ago'],
    [hour, '1 hour ago'],
    [3 * hour, '3 hours ago'],
    [23 * hour, '23 hours ago'],
    [day, 'yesterday'],
    [3 * day, '3 days ago'],
  ])('describes %d ms ago as "%s"', (age, expected) => {
    expect(describeAge(ago(age), now)).toBe(expected);
  });

  it('rounds down, never up', () => {
    // A snapshot must never be described as fresher than it is, and 119 minutes
    // is "1 hour ago" rather than "2 hours ago". Understating an age is the one
    // direction of error that matters here: it would present a reading as more
    // current than it is, which is the whole thing this cache has to not do.
    expect(describeAge(ago(119 * min), now)).toBe('1 hour ago');
    expect(describeAge(ago(47 * hour), now)).toBe('yesterday');
  });

  it('never says "0 min ago", which would read as "just now"', () => {
    // The gap between the 45-second cutoff and a full minute floors to zero
    // minutes. Clamped to 1, because "0 min ago" is both ungrammatical and a
    // claim of freshness the value does not support.
    expect(describeAge(ago(50 * sec), now)).toBe('1 min ago');
  });

  it('does not produce a negative age from a clock that moved', () => {
    // `readSnapshot` already rejects a future `savedAt`, but this function is
    // also called on values held in memory, and "-3 min ago" on screen would
    // be worse than useless.
    expect(describeAge(now + 10 * min, now)).toBe('just now');
  });
});

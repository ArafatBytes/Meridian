/**
 * The region check, which is the entire safety argument for caching the risk
 * layer. B18.
 *
 * Without it this feature is strictly worse than no cache: the layers are
 * fetched for a box around the map centre, so a snapshot answers "what is near
 * Dhanmondi". Replaying it in Uttara would draw Dhanmondi's flags on Uttara's
 * streets — inventing danger in one place and, far worse, implying safety in
 * another.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { CacheKey } from './cache';
import {
  MAX_DRIFT_METRES,
  MAX_ZOOM_RATIO,
  distanceMetres,
  readRiskLayer,
  regionMatches,
  saveRiskLayer,
  type CachedRegion,
} from './riskLayerCache';

/** Shahbagh, roughly. The map's default centre is a few hundred metres away. */
const SHAHBAGH: CachedRegion = {
  latitude: 23.7383,
  longitude: 90.3954,
  latitudeDelta: 0.0922,
  longitudeDelta: 0.0421,
};

/** Uttara, about 15 km north. A different part of the city by any measure. */
const UTTARA: CachedRegion = {
  latitude: 23.8759,
  longitude: 90.3795,
  latitudeDelta: 0.0922,
  longitudeDelta: 0.0421,
};

/** Shift a region north by a number of metres. 1 degree of latitude ≈ 111 km. */
const northBy = (region: CachedRegion, metres: number): CachedRegion => ({
  ...region,
  latitude: region.latitude + metres / 111_320,
});

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe('distanceMetres', () => {
  it('is zero for the same point', () => {
    expect(distanceMetres(SHAHBAGH, SHAHBAGH)).toBeCloseTo(0, 6);
  });

  it('matches the known distance across Dhaka', () => {
    // Shahbagh to Uttara is about 15.3 km. Asserted loosely, because the point
    // is that the function is not off by a factor or a unit — the threshold it
    // feeds is itself a judgement call, so metre precision would be false rigour.
    const d = distanceMetres(SHAHBAGH, UTTARA);
    expect(d).toBeGreaterThan(15_000);
    expect(d).toBeLessThan(16_000);
  });

  it('is symmetric', () => {
    expect(distanceMetres(SHAHBAGH, UTTARA)).toBeCloseTo(distanceMetres(UTTARA, SHAHBAGH), 6);
  });
});

describe('regionMatches', () => {
  it('accepts the same place', () => {
    expect(regionMatches(SHAHBAGH, SHAHBAGH)).toBe(true);
  });

  it('accepts a centre that has drifted less than the threshold', () => {
    expect(regionMatches(northBy(SHAHBAGH, MAX_DRIFT_METRES - 50), SHAHBAGH)).toBe(true);
  });

  it('rejects a centre that has drifted past it', () => {
    expect(regionMatches(northBy(SHAHBAGH, MAX_DRIFT_METRES + 50), SHAHBAGH)).toBe(false);
  });

  it('rejects a different part of the city outright', () => {
    // The case the whole check exists for.
    expect(regionMatches(UTTARA, SHAHBAGH)).toBe(false);
  });

  it('rejects a snapshot taken at a very different zoom', () => {
    // A city-wide snapshot replayed at street level has the right flags for the
    // wrong question: it is missing everything the server declined to send at
    // city scale.
    const cityWide = { ...SHAHBAGH, latitudeDelta: SHAHBAGH.latitudeDelta * (MAX_ZOOM_RATIO + 1) };
    const streetLevel = { ...SHAHBAGH, latitudeDelta: SHAHBAGH.latitudeDelta / (MAX_ZOOM_RATIO + 1) };
    expect(regionMatches(cityWide, SHAHBAGH)).toBe(false);
    expect(regionMatches(streetLevel, SHAHBAGH)).toBe(false);
  });

  it('accepts a zoom difference inside the ratio, in both directions', () => {
    const inner = { ...SHAHBAGH, latitudeDelta: SHAHBAGH.latitudeDelta * (MAX_ZOOM_RATIO - 0.5) };
    const outer = { ...SHAHBAGH, latitudeDelta: SHAHBAGH.latitudeDelta / (MAX_ZOOM_RATIO - 0.5) };
    expect(regionMatches(inner, SHAHBAGH)).toBe(true);
    expect(regionMatches(outer, SHAHBAGH)).toBe(true);
  });

  it('rejects a zero or negative delta rather than dividing by it', () => {
    // A malformed snapshot would otherwise produce Infinity or NaN, and
    // `NaN > MAX_ZOOM_RATIO` is false — so the comparison would silently pass
    // and the snapshot would be served.
    expect(regionMatches({ ...SHAHBAGH, latitudeDelta: 0 }, SHAHBAGH)).toBe(false);
    expect(regionMatches(SHAHBAGH, { ...SHAHBAGH, latitudeDelta: 0 })).toBe(false);
    expect(regionMatches({ ...SHAHBAGH, latitudeDelta: -1 }, SHAHBAGH)).toBe(false);
  });
});

describe('saveRiskLayer / readRiskLayer', () => {
  const layer = {
    region: SHAHBAGH,
    flags: [{ id: 'f1' }],
    clusters: [{ id: 'c1' }],
    newsCrime: [{ id: 'n1' }],
    asOf: '2026-10-26T12:00:00Z',
  };

  it('serves a snapshot back for the region it was taken in', async () => {
    await saveRiskLayer(layer);
    const read = await readRiskLayer(SHAHBAGH);
    expect(read?.value.flags).toEqual([{ id: 'f1' }]);
    expect(read?.value.asOf).toBe('2026-10-26T12:00:00Z');
  });

  it('refuses to serve it for somewhere else', async () => {
    await saveRiskLayer(layer);
    expect(await readRiskLayer(UTTARA)).toBeNull();
  });

  it('refuses a snapshot whose region is missing or malformed', async () => {
    // This blob may have been written by an older build. A snapshot with no
    // region cannot be checked against anywhere, so it cannot be served.
    await AsyncStorage.setItem(
      CacheKey.riskLayer,
      JSON.stringify({ value: { flags: [], clusters: [], newsCrime: [] }, savedAt: Date.now() }),
    );
    expect(await readRiskLayer(SHAHBAGH)).toBeNull();

    await AsyncStorage.setItem(
      CacheKey.riskLayer,
      JSON.stringify({
        value: { region: { latitude: 'nope' }, flags: [] },
        savedAt: Date.now(),
      }),
    );
    expect(await readRiskLayer(SHAHBAGH)).toBeNull();
  });

  it('refuses one past the six-hour ceiling even in the right place', async () => {
    await saveRiskLayer(layer);
    const sevenHoursOn = Date.now() + 7 * 60 * 60 * 1000;
    expect(await readRiskLayer(SHAHBAGH, sevenHoursOn)).toBeNull();
  });
});

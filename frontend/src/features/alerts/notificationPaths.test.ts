/**
 * A notification click is routed in three places: `alertPathFor` (page),
 * `urlFor` in public/sw.js (service worker, plain JS) and the route table in
 * navigation/linking.ts. This fails when they drift apart.
 */
jest.mock('../../services/api.service', () => ({ __esModule: true, default: {} }));

import fs from 'fs';
import path from 'path';
import { getStateFromPath } from '@react-navigation/native';

import { linkingConfig } from '../../navigation/linking';
import { alertPathFor } from './webPush';

const TAPS = [
  { type: 'risk_alert' },
  { type: 'risk_alert', flagId: 'abc 1/2' },
  { type: 'journey_check_in' },
  { type: 'sos_alert' },
  { type: 'something_new' },
  { type: 'unknown' },
] as const;

/** The leaf route name a path resolves to, or null when linking.ts does not know it. */
function leaf(p: string): string | null {
  const state: any = getStateFromPath(p, linkingConfig as any);
  if (!state) return null;
  let route = state.routes?.[state.routes.length - 1];
  const names: string[] = [];
  while (route) {
    names.push(route.name);
    route = route.state?.routes?.[route.state.routes.length - 1];
  }
  return names.join('/');
}

describe('notification click paths', () => {
  it.each(TAPS.map(t => [JSON.stringify(t), t] as const))('alertPathFor %s is a route in linking.ts', (_n, tap) => {
    const target = alertPathFor(tap as any);
    const resolved = leaf(target.split('?')[0]);
    expect(resolved).not.toBeNull();
    expect(resolved).toMatch(/^Main\//);
  });

  it('maps each alert type to a distinct, expected screen', () => {
    expect(leaf('/map')).toBe('Main/Map/MapView');
    expect(leaf(alertPathFor({ type: 'journey_check_in' }))).toBe('Main/Map/Journey');
    expect(leaf(alertPathFor({ type: 'sos_alert' }))).toBe('Main/Profile/SOSHistory');
    expect(leaf(alertPathFor({ type: 'other' }))).toBe('Main/Profile/AlertPreferences');
  });

  it('public/sw.js urlFor returns the same path as alertPathFor', () => {
    const src = fs.readFileSync(path.join(__dirname, '../../../public/sw.js'), 'utf8');
    const match = src.match(/function urlFor\(data\) \{[\s\S]*?\r?\n\}\r?\n/);
    expect(match).not.toBeNull();
    // eslint-disable-next-line no-new-func
    const urlFor = new Function(`${match![0]}; return urlFor;`)() as (d: unknown) => string;
    for (const tap of TAPS) {
      expect(urlFor(tap)).toBe(alertPathFor(tap as any));
    }
    expect(urlFor(undefined)).toBe(alertPathFor({ type: 'unknown' }));
  });
});

import { measure } from './webZones';
import type { ZoneMeta } from '../geofence/zones';

const meta = (id: string, statement: string): ZoneMeta => ({
  flagId: id, statement, kind: 'acute', status: 'confirmed', sourceCount: 1, severity: 60,
  lat: 0, lon: 0, flagRadiusM: 200, geofenceRadiusM: 400,
});

describe('measure', () => {
  const regions = [
    { identifier: 'far', latitude: 23.80, longitude: 90.40, radius: 300 },
    { identifier: 'near', latitude: 23.7809, longitude: 90.4075, radius: 300 },
  ];
  const result = measure({ lat: 23.7808, lon: 90.4074 }, regions, {
    far: meta('far', 'Far zone'), near: meta('near', 'Near zone'),
  });

  it('sorts nearest first and marks the one we are inside', () => {
    expect(result.map(z => z.id)).toEqual(['near', 'far']);
    expect(result[0].inside).toBe(true);
    expect(result[1].inside).toBe(false);
  });
  it('carries the server statement through unchanged', () => {
    expect(result[0].statement).toBe('Near zone');
  });
});

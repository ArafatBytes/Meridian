import { titleForRoute } from './titles';

describe('titleForRoute', () => {
  it('names known screens', () => {
    expect(titleForRoute('MapView')).toBe('Map · Meridian');
    expect(titleForRoute('SOSHistory')).toBe('SOS history · Meridian');
  });
  it('falls back to the app name', () => {
    expect(titleForRoute('Nope')).toBe('Meridian');
    expect(titleForRoute(undefined)).toBe('Meridian');
  });
});

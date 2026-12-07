import { describeAge, parseRemembered } from './sosLocation';

describe('describeAge', () => {
  const now = 1_000_000_000_000;
  it('speaks in minutes, hours and days', () => {
    expect(describeAge(now - 20_000, now)).toBe('just now');
    expect(describeAge(now - 60_000, now)).toBe('1 minute ago');
    expect(describeAge(now - 5 * 60_000, now)).toBe('5 minutes ago');
    expect(describeAge(now - 3 * 3600_000, now)).toBe('3 hours ago');
    expect(describeAge(now - 72 * 3600_000, now)).toBe('3 days ago');
  });
});

describe('parseRemembered', () => {
  it('accepts a saved position', () => {
    const raw = JSON.stringify({ latitude: 23.7, longitude: 90.4, savedAt: 5 });
    expect(parseRemembered(raw)).toEqual({ latitude: 23.7, longitude: 90.4, savedAt: 5 });
  });
  it('rejects junk and out-of-range values', () => {
    expect(parseRemembered(null)).toBeNull();
    expect(parseRemembered('nope')).toBeNull();
    expect(parseRemembered(JSON.stringify({ latitude: 123, longitude: 1, savedAt: 1 }))).toBeNull();
  });
});

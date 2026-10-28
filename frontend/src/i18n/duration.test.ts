/**
 * Quantities, in both languages. B20.
 *
 * ## Why the English assertions are the point
 *
 * The first four cases arrived here from `features/navigation/progress.test.ts`
 * along with `formatDistance` and `formatDuration`, and they are deliberately
 * unchanged. Routing a number through the catalogue is the kind of change that
 * is easy to make and easy to get subtly wrong — a stray space, a lost `<`,
 * `1.5 km` becoming `1.5km` — and none of that shows on a screenshot. So the
 * expectations still spell out the exact strings the banner used to print.
 *
 * ## Why Bangla is asserted too
 *
 * Not for the wording, which needs a native speaker (see the review notes in
 * `strings.ts`), but for the shape: that the number survives, that the unit is
 * attached, and that the two languages never return the same string for a
 * quantity that has a Bangla unit — which would mean the key fell back to
 * English without anything failing.
 */
import { compactAgo, compactRemaining, distance, duration, spelledAge } from './duration';
import { translate, type StringKey } from './index';

/** The real catalogue, not a stub: the catalogue's values are the assertion. */
const tr = (key: StringKey, values?: Record<string, string | number>) =>
  translate('en', key, values);
const trBn = (key: StringKey, values?: Record<string, string | number>) =>
  translate('bn', key, values);

describe('distance', () => {
  it('rounds metres to ten, because a phone cannot tell you 237', () => {
    expect(distance(tr, 237)).toBe('240 m');
    expect(distance(tr, 4)).toBe('0 m');
  });

  it('switches to kilometres with one decimal, then none', () => {
    expect(distance(tr, 1500)).toBe('1.5 km');
    expect(distance(tr, 12_400)).toBe('12 km');
  });

  it('never prints a negative distance', () => {
    // GPS noise near the end of a route can push the remaining distance below
    // zero, and "-10 m to go" reads as a bug rather than as an arrival.
    expect(distance(tr, -40)).toBe('0 m');
  });

  it('keeps the number and changes the unit in Bangla', () => {
    expect(distance(trBn, 240)).toContain('240');
    expect(distance(trBn, 240)).not.toBe(distance(tr, 240));
    expect(distance(trBn, 1500)).toContain('1.5');
  });
});

describe('duration', () => {
  it('never prints a zero-minute duration', () => {
    // "0 min" reads as broken rather than as nearly there.
    expect(duration(tr, 0)).toBe('<1 min');
    expect(duration(tr, 30)).toBe('<1 min');
  });

  it('prints minutes, then hours and minutes', () => {
    expect(duration(tr, 600)).toBe('10 min');
    expect(duration(tr, 4500)).toBe('1 h 15 min');
  });

  it('says the under-a-minute case in words in Bangla', () => {
    // `<1 min` is the one place the English leans on a mathematical symbol.
    // Bangla spells it, so this is the assertion that it was not copied.
    expect(duration(trBn, 30)).not.toContain('<');
    expect(duration(trBn, 4500)).toContain('1');
  });
});

describe('compactRemaining', () => {
  it('coarsens as the number grows', () => {
    expect(compactRemaining(tr, 18)).toBe('18m');
    expect(compactRemaining(tr, 200)).toBe('3h 20m');
    expect(compactRemaining(tr, 180)).toBe('3h');
    expect(compactRemaining(tr, 60 * 24 * 6)).toBe('6 days');
  });

  it('says one day without a count', () => {
    // "1 days" is the characteristic machine-translation tell, and Bangla
    // cannot fix it by dropping a letter, so the singular is its own key.
    expect(compactRemaining(tr, 60 * 24)).toBe('1 day');
  });

  it('returns null once it has expired, rather than printing 0m', () => {
    expect(compactRemaining(tr, 0)).toBeNull();
    expect(compactRemaining(tr, -5)).toBeNull();
    expect(compactRemaining(tr, Number.NaN)).toBeNull();
  });
});

describe('compactAgo', () => {
  it('reads in minutes, then hours, then days', () => {
    expect(compactAgo(tr, 40)).toBe('40 min ago');
    expect(compactAgo(tr, 180)).toBe('3 h ago');
    expect(compactAgo(tr, 60 * 24 * 6)).toBe('6 days ago');
  });

  it('rejects a negative age instead of saying it is in the future', () => {
    // A handset clock running fast is the usual cause; "-3 min ago" is not a
    // thing a reader can act on.
    expect(compactAgo(tr, -3)).toBeNull();
  });
});

describe('spelledAge', () => {
  it('has a sentence for never having run', () => {
    expect(spelledAge(tr, null)).toBe('never run');
  });

  it('treats the first minute as just now', () => {
    expect(spelledAge(tr, 0)).toBe('just now');
    expect(spelledAge(tr, 59)).toBe('just now');
  });

  it('spells singular and plural from separate keys', () => {
    expect(spelledAge(tr, 60)).toBe('1 minute ago');
    expect(spelledAge(tr, 240)).toBe('4 minutes ago');
    expect(spelledAge(tr, 3600)).toBe('1 hour ago');
    expect(spelledAge(tr, 3600 * 5)).toBe('5 hours ago');
    expect(spelledAge(tr, 86_400)).toBe('1 day ago');
    expect(spelledAge(tr, 86_400 * 3)).toBe('3 days ago');
  });

  it('clamps a negative age to just now rather than reading it as the future', () => {
    // The server measures these, but a cached response and a skewed clock can
    // still produce a negative; "in 20 minutes" for a past run is worse than
    // a rounded-off "just now".
    expect(spelledAge(tr, -1200)).toBe('just now');
  });

  it('translates every branch', () => {
    for (const seconds of [null, 0, 60, 240, 3600, 3600 * 5, 86_400, 86_400 * 3]) {
      expect(spelledAge(trBn, seconds)).not.toBe(spelledAge(tr, seconds));
    }
  });
});

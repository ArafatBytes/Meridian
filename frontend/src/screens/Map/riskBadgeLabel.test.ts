/**
 * What the map's status badge says, in each of the states it can be in. B18.
 *
 * This is the regression test for the bug B18 exists to fix. The badge read
 * `0 risk flags` when the app had not managed to ask anything, and that
 * sentence is read by a person standing on a street as *nothing near me is
 * flagged*. The assertion that matters most in this file is the one that says a
 * count never appears for a layer that did not load.
 */
import { translate } from '../../i18n';
import { riskBadge, type LayerSource } from './riskBadgeLabel';

/** Fixed, so the wording is asserted rather than the clock. */
const describeAge = () => '12 min ago';

/**
 * The real English catalogue, not a stub.
 *
 * A stub translator would let this file keep passing while the catalogue said
 * something else -- and the catalogue is now where the sentence lives, so it is
 * the catalogue that has to be asserted. The expected strings below are
 * therefore unchanged from before B20 wired this badge up, which is the point:
 * going through `translate` did not alter a single word of English.
 */
const tr = (key: Parameters<typeof translate>[1], values?: Record<string, string | number>) =>
  translate('en', key, values);

const badge = (source: LayerSource, over: Partial<Parameters<typeof riskBadge>[0]> = {}) =>
  riskBadge({
    source,
    offline: false,
    flagCount: 0,
    clusterCount: 0,
    news: null,
    asOfOffsetHours: 0,
    describeAge,
    tr,
    ...over,
  });

describe('a live layer', () => {
  it('reads as it always did', () => {
    expect(
      badge({ kind: 'live' }, { flagCount: 7, clusterCount: 2, news: 'news 4 min ago' }).text,
    ).toBe('7 risk flags · 2 report areas · news 4 min ago');
  });

  it('says zero flags when zero is the answer the server gave', () => {
    // This is the one state in which a bare zero is correct and must stay: the
    // request succeeded and there is genuinely nothing in range. The whole
    // point of `layerSource` is that this sentence now means only this.
    expect(badge({ kind: 'live' }).text).toBe('0 risk flags');
  });

  it('omits the report-areas clause when there are none', () => {
    // An empty cluster layer is the normal state for most of Dhaka —
    // publishing one needs two independent people to have filed within 200 m —
    // so a permanent "0 report areas" would be noise, not information.
    expect(badge({ kind: 'live' }, { flagCount: 3 }).text).toBe('3 risk flags');
  });

  it('is green live and blue under the time control', () => {
    expect(badge({ kind: 'live' }).tone).toBe('ok');
    expect(badge({ kind: 'live' }, { asOfOffsetHours: 6 }).tone).toBe('info');
  });
});

describe('nothing loaded', () => {
  it('never prints a count', () => {
    // The regression this file exists for. Even with stale counts still sitting
    // in the component's state, the badge must not present them.
    const text = badge({ kind: 'unavailable' }, { flagCount: 9, clusterCount: 4 }).text;
    expect(text).not.toMatch(/\d/);
  });

  it('blames the connection when that is the cause', () => {
    // "Offline" is actionable. "Risk layer unavailable" — the old wording —
    // reads as *a feature of the app is broken*, which invites exactly the
    // wrong inference about the street the person is standing on.
    expect(badge({ kind: 'unavailable' }, { offline: true }).text).toBe(
      'Offline — no warnings for here',
    );
  });

  it('blames the load when the phone is online', () => {
    expect(badge({ kind: 'unavailable' }, { offline: false }).text).toBe(
      'Warnings could not load',
    );
  });

  it('is red', () => {
    expect(badge({ kind: 'unavailable' }).tone).toBe('danger');
  });
});

describe('a cached layer', () => {
  it('leads with the age, before any count', () => {
    // The counts are real — they came from the server, for this area — but they
    // are a reading from a past instant, and severity decays continuously on
    // the server. Leading with the age is what stops a number being read as
    // current.
    const text = badge({ kind: 'cached', savedAt: 1 }, { offline: true, flagCount: 5 }).text;
    expect(text).toBe('Offline — saved 12 min ago · 5 risk flags');
    expect(text.indexOf('12 min ago')).toBeLessThan(text.indexOf('5 risk flags'));
  });

  it('says "not updating" rather than "offline" when the phone has a connection', () => {
    // A reachable phone and a failed request is a different fact from no
    // connection, and telling somebody they are offline when they are not sends
    // them to fix the wrong thing.
    expect(
      badge({ kind: 'cached', savedAt: 1 }, { offline: false, flagCount: 5 }).text,
    ).toBe('Not updating — saved 12 min ago · 5 risk flags');
  });

  it('includes report areas when the snapshot had some', () => {
    expect(
      badge({ kind: 'cached', savedAt: 1 }, { offline: true, flagCount: 5, clusterCount: 2 })
        .text,
    ).toBe('Offline — saved 12 min ago · 5 risk flags · 2 report areas');
  });

  it('leaves the news clause out', () => {
    // The news label describes when the *server* last read the news, which is
    // unknowable offline — the status endpoint is one of the requests that
    // failed. Repeating the last value would be the badge asserting something
    // it cannot know.
    expect(
      badge({ kind: 'cached', savedAt: 1 }, { offline: true, news: 'news 4 min ago' }).text,
    ).not.toContain('news');
  });

  it('is amber — dated, not absent', () => {
    // Four tones rather than a boolean: "showing you something an hour old" and
    // "showing you nothing" are different enough that one colour for both would
    // waste the only pre-attentive channel this badge has.
    expect(badge({ kind: 'cached', savedAt: 1 }).tone).toBe('warn');
  });
});

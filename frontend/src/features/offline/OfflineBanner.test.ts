/**
 * Which sentence the offline banner shows. B18 / B20.
 *
 * The wording is the whole feature here, so it gets a test. The distinction
 * that matters is between *no connection* and *a connection that reaches
 * nothing*: a phone joined to a wifi network with a dead backhaul, or sitting
 * behind a captive portal, reports `isConnected: true` and can reach nothing —
 * and in Dhaka that is an ordinary Tuesday rather than an exotic case.
 *
 * Telling that person "No internet connection" sends them to look at a wifi
 * icon which is lit, and they conclude the app is broken. "This network has no
 * internet" sends them somewhere useful.
 */
import { offlineMessageKey } from './OfflineBanner';
import { bn, en } from '../../i18n';

describe('offlineMessageKey', () => {
  it('blames the network, not the internet, on a connected link', () => {
    for (const type of ['wifi', 'ethernet', 'wimax', 'vpn']) {
      expect(offlineMessageKey(type)).toBe('offline.networkHasNoInternet');
    }
  });

  it('names mobile data when that is what is missing', () => {
    expect(offlineMessageKey('cellular')).toBe('offline.noMobileData');
  });

  it('falls back to the general sentence when there is no link at all', () => {
    // Airplane mode, and the unknown case. "No internet connection" is exactly
    // right here and wrong for wifi, which is the reason this function exists.
    expect(offlineMessageKey('none')).toBe('offline.noInternet');
    expect(offlineMessageKey('unknown')).toBe('offline.noInternet');
    expect(offlineMessageKey(null)).toBe('offline.noInternet');
    expect(offlineMessageKey('bluetooth')).toBe('offline.noInternet');
  });

  it('returns a key that exists in both languages', () => {
    // The banner is on the emergency path, so it is one of the screens that is
    // translated. A key this function can return but the catalogue does not
    // have would render as the key itself.
    for (const type of ['wifi', 'cellular', 'none', null, 'nonsense']) {
      const key = offlineMessageKey(type);
      expect(en[key]).toBeDefined();
      expect(bn[key]).toBeDefined();
    }
  });
});

describe('what the banner promises about SOS', () => {
  it('says SOS will *offer* to text, not that it texts', () => {
    // Google Play will not grant this app `SEND_SMS` (see
    // `features/sos/smsFallback.ts`), so the fallback opens the phone's
    // messaging app with the message written and the person presses send.
    //
    // Any wording stronger than "will offer to" is a promise the app cannot
    // keep, on a banner that appears at exactly the moment somebody is deciding
    // whether they can rely on it.
    expect(en['offline.consequence']).toMatch(/will offer to text/i);
    expect(en['offline.consequence']).not.toMatch(/\bsends?\b|\bwill text\b/i);
    expect(en['offline.ariaSuffix']).toMatch(/will offer to text/i);
  });

  it('says what being offline costs, not just that it happened', () => {
    // "Offline" alone leaves the person to work out what it means for the map
    // in front of them, and getting that inference wrong in the reassuring
    // direction is the bug B18 exists to fix.
    expect(en['offline.consequence']).toMatch(/warnings/i);
    expect(bn['offline.consequence']).toContain('সতর্কতা');
  });
});
